import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { forgetKey, keySince, moveNotes, ownKey, saveKey, tryKey } from "../src/lib/accounts";
import { bench as runBench, rulesReasoner, type BenchReply } from "../src/lib/agents/bench";
import { sweep } from "../src/lib/agents/foreman";
import { open, seal } from "../src/lib/crypto";
import { answerFollowup, decide, getFix } from "../src/lib/fixes";
import { LocalMemory } from "../src/lib/memory/local";
import { OwnMemory } from "../src/lib/memory/own";
import { MemoryError, type Memory } from "../src/lib/memory/types";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);
const advice = (r: BenchReply) => { assert.equal(r.kind, "advice"); return r as Extract<BenchReply, { kind: "advice" }>; };
const ask = { jobId: null, category: "solar_lamp" as const, model: "d.light S30", said: "Lamp will not charge from its panel" };

/** Three technicians with an account each, beside the workshop's. */
async function team() {
  const { db, memory: workshop } = await bench();
  const own = async (id: string) => new OwnMemory(await LocalMemory.open(db, id), workshop);
  return { db, workshop, amara: await own("amara"), luis: await own("luis") };
}
const accountOf = async (db: Awaited<ReturnType<typeof bench>>["db"], text: string) =>
  (await db.query<{ account: string; bucket: string }>("SELECT account, bucket FROM local_memory WHERE position($1 IN body) > 0 AND bucket <> 'conversation' ORDER BY account", [text])).map((r) => `${r.account}/${r.bucket}`);

test("an unproven fix is kept in its author's own account, and only there", async () => {
  const { db, workshop, amara, luis } = await team();
  const mine = await logRepair(db, amara, repair({ cause: "Secret cause", steps: "Only its author may read this step" }));
  assert.ok(mine.savedToMemory);
  assert.deepEqual(await accountOf(db, mine.ref), ["amara/memory"]);
  // Asked of the memory itself, with none of the app's own rules in between.
  for (const m of [luis, workshop]) {
    const c = await m.conversationCreate({ sessionId: `raw-${Math.random()}`, title: "raw" });
    assert.ok(!JSON.stringify(await m.contextSearch({ conversationId: c, query: ask.said, limit: 10 })).includes(mine.ref), "nobody else's key finds it");
  }
  const reply = advice(await runBench(db, amara, rulesReasoner, { ...ask, technicianId: "amara" }));
  assert.equal(reply.fixes[0]?.ref, mine.ref, "its author does");
  const turns = await db.query<{ body: string }>("SELECT body FROM local_memory WHERE bucket = 'conversation'");
  assert.ok(turns.some((t) => t.body.includes(mine.ref)) && !turns.some((t) => t.body.includes("Only its author")), "and its steps are not written where everyone can read");
});

test("once shared, everyone's own memory finds it, and new wordings go to the workshop", async () => {
  const { db, workshop, amara, luis } = await team();
  const mine = await logRepair(db, amara, repair());
  await later(db, 15);
  await answerFollowup(db, await followupOf(db, mine.repairId), { held: true, by: "customer" });
  // Sharing is the workshop's to do. It takes the note from its author's account.
  const promote = workshop.memoryPromote.bind(workshop);
  const chats: string[] = [];
  workshop.memoryPromote = async (i) => { chats.push(i.conversationId); await db.query("UPDATE local_memory SET account = '' WHERE id = $1", [i.memoryId]); return promote(i); };
  try {
    const done = await decide(db, luis, { fixId: mine.fixId, approver: "luis", approve: true });
    assert.ok("fix" in done, JSON.stringify(done));
    assert.ok("fix" in done && done.fix.shared);
    assert.deepEqual(chats, [await workshop.conversationCreate({ sessionId: "secondknock-workshop" })], "in a conversation of the workshop's own");
  } finally {
    workshop.memoryPromote = promote;
  }
  assert.equal(advice(await runBench(db, luis, rulesReasoner, { ...ask, technicianId: "luis" })).fixes[0]?.ref, mine.ref);
  await logRepair(db, luis, repair({ technicianId: "luis", fixId: mine.fixId, symptom: "plug wobbles after it was dropped on concrete" }));
  assert.deepEqual(await accountOf(db, "dropped on concrete"), ["/memory"], "the wording is the workshop's");
  assert.equal(advice(await runBench(db, amara, rulesReasoner, { ...ask, technicianId: "amara", said: "it was dropped on concrete and the plug wobbles" })).fixes[0]?.ref, mine.ref, "so a third person finds the fix by it");
});

test("logging someone else's unproven repair again leaves a note in your own account too", async () => {
  const { db, amara, luis } = await team();
  const first = await logRepair(db, amara, repair());
  const second = await logRepair(db, luis, repair({ technicianId: "luis" }));
  assert.equal(second.fixId, first.fixId, "one fix, one record");
  assert.deepEqual(await accountOf(db, first.ref), ["amara/memory", "luis/memory"]);
  assert.equal(advice(await runBench(db, luis, rulesReasoner, { ...ask, technicianId: "luis" })).fixes[0]?.ref, first.ref);
});

test("when a key stops working, shared fixes still show and the reply says private ones were not searched", async () => {
  const { db, workshop } = await team();
  const dead = new Proxy({} as Memory, { get: (_, name) => (name === "kind" ? "meko" : name === "scale" ? workshop.scale : async () => { throw new MemoryError("own_key_failed", "no"); }) });
  const shared = await logRepair(db, workshop, repair({ technicianId: "luis" }));
  await later(db, 15);
  await answerFollowup(db, await followupOf(db, shared.repairId), { held: true, by: "customer" });
  assert.ok("fix" in (await decide(db, workshop, { fixId: shared.fixId, approver: "chipo", approve: true })));
  const amara = new OwnMemory(dead, workshop);
  const c = await workshop.conversationCreate({ sessionId: "s" });
  const found = await amara.contextSearch({ conversationId: c, query: ask.said, limit: 10 });
  assert.equal(found.status.memory, "failed");
  assert.ok(found.hits.some((h) => h.text.includes(shared.ref)));
});

test("the daily run saves what was missed into the right account", async () => {
  const { db, workshop, amara } = await team();
  const down = new Proxy(amara, { get: (t, n) => (n === "memoryAdd" ? async () => { throw new Error("down"); } : Reflect.get(t, n)) });
  const missed = await logRepair(db, down, repair());
  assert.equal(missed.savedToMemory, false);
  assert.equal((await sweep(db, async (id) => (id === "amara" ? amara : workshop))).saved, 1);
  assert.deepEqual(await accountOf(db, missed.ref), ["amara/memory"]);
});

test("connecting moves private notes to the new account, and disconnecting brings them back", async () => {
  const { db, workshop, amara } = await team();
  const fix = await logRepair(db, workshop, repair());
  const other = await logRepair(db, workshop, repair({ technicianId: "luis", cause: "Broken switch", symptom: "Will not turn on", steps: "Replace the switch" }));
  assert.equal(await moveNotes(db, "amara", workshop, amara), 1);
  assert.deepEqual(await accountOf(db, fix.ref), ["amara/memory"]);
  assert.deepEqual(await accountOf(db, other.ref), ["/memory"], "other people's notes stay where they are");
  await moveNotes(db, "amara", amara, workshop);
  assert.deepEqual(await accountOf(db, fix.ref), ["/memory"]);
  assert.ok((await getFix(db, fix.fixId))!.memoryId);
});

test("a key is sealed before it is stored, and opens only with the same secret", async () => {
  const { db } = await bench();
  await saveKey(db, "amara", "mk_test_123");
  const stored = JSON.stringify(await db.query("SELECT * FROM meko_key"));
  assert.ok(!stored.includes("mk_test_123"));
  assert.equal(await ownKey(db, "amara"), "mk_test_123");
  assert.equal(await ownKey(db, "luis"), null);
  assert.ok(await keySince(db, "amara"));
  await forgetKey(db, "amara");
  assert.equal(await ownKey(db, "amara"), null);
  const s = seal("a".repeat(32), "meko-key", "hello");
  assert.notEqual(s, seal("a".repeat(32), "meko-key", "hello"));
  assert.equal(open("a".repeat(32), "meko-key", s), "hello");
  for (const bad of [open("b".repeat(32), "meko-key", s), open("a".repeat(32), "other", s), open("a".repeat(32), "meko-key", `${s.slice(0, -2)}AA`), open("a".repeat(32), "meko-key", "x")]) assert.equal(bad, null);
});

/** Answers like Meko for one person's key: "owner", "contributor", "viewer", "stranger", or a wrong key. */
let server: Server, url = "";
before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const who = String(req.headers["authorization"] ?? req.headers["x-api-key"] ?? "").replace(/^Bearer /, "");
      if (who === "wrong") return void res.writeHead(401).end();
      const m = body ? (JSON.parse(body) as { id?: number; method: string; params?: { name?: string } }) : { method: req.method! };
      const reply = (result: unknown) => res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
      if (m.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } });
      if (m.method !== "tools/call") return void res.writeHead(req.method === "GET" ? 405 : 202).end();
      const say = (o: unknown) => reply({ content: [{ type: "text", text: JSON.stringify(o) }] });
      if (m.params?.name === "conversation_create") return say(who === "stranger" ? { error: "datapack_not_found" } : who === "viewer" ? { error: "read_only_access" } : { id: "c1" });
      if (m.params?.name === "datapack_describe") return say({ id: "d", grant: who });
      say({ status: "ok" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;
});
after(() => { server.closeAllConnections(); server.close(); });

test("a key is tried on the workshop's datapack before it is kept", async () => {
  const got = await Promise.all(["contributor", "owner", "viewer", "stranger", "wrong"].map((k) => tryKey(k, "d", url)));
  assert.deepEqual(got, [null, "set.same", "set.viewer", "set.outside", "set.bad"]);
  assert.equal(await tryKey("contributor", "d", "http://127.0.0.1:1/mcp"), "advice.failed");
});
