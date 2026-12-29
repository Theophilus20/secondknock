import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { lookup } from "../src/lib/lookup";
import type { Db } from "../src/lib/db";
import { fillWithSample, resetDemo } from "../src/lib/demo";
import { answerFollowup, decide, getFix, listFixes } from "../src/lib/fixes";
import { DemoMemory } from "../src/lib/memory/demo";
import type { LocalMemory } from "../src/lib/memory/local";
import { MemoryError, type Hit, type Memory } from "../src/lib/memory/types";
import { seedMekoForDemo } from "../src/lib/seed";
import { SAMPLE_REFS } from "../src/lib/seed-refs";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);

/** Stands where Meko would, and writes down everything it was asked to do. */
class PretendMeko {
  kind = "meko" as const;
  scale = { ask: 20, floor: 0.5, words: 0.3, english: true };
  notes = new Map<string, { text: string; shared: boolean }>();
  calls: string[] = [];
  down = false;
  private n = 0;
  private did(name: string) {
    this.calls.push(name);
    if (this.down) throw new MemoryError("unreachable", "");
  }
  async conversationCreate() { this.did("conversationCreate"); return "talk"; }
  async conversationAddMessage() { this.did("conversationAddMessage"); }
  async memoryAdd(m: { text: string }) { this.did("memoryAdd"); this.notes.set(`meko-${++this.n}`, { text: m.text, shared: false }); return `meko-${this.n}`; }
  async memoryRemove(m: { memoryId: string }) { this.did("memoryRemove"); if (!this.notes.delete(m.memoryId)) throw new MemoryError("not_found", ""); }
  async memoryPromote(m: { memoryId: string }) { this.did("memoryPromote"); this.notes.get(m.memoryId)!.shared = true; return "promoted" as const; }
  async contextSearch({ query }: { query: string }) {
    this.did("contextSearch");
    const wordsOf = (s: string) => s.toLowerCase().replaceAll("d.light", "").split(/\W+/).filter((w) => w.length > 4);
    const asked = wordsOf(query);
    const hits: Hit[] = [...this.notes].map(([id, n]) => ({ source: n.shared ? "shared" : "own", id, text: n.text, relevance: asked.some((w) => wordsOf(n.text).includes(w)) ? 0.6 : 0.1 }));
    return { hits, status: { memory: "searched", knowledge: "searched", conversation: "searched" } as const };
  }
  count = (name: string) => this.calls.filter((c) => c === name).length;
}

let db: Db, hosted: Db, copy: LocalMemory, meko: PretendMeko, visitor: DemoMemory;
beforeEach(async () => {
  ({ db, memory: copy } = await bench());
  hosted = Object.assign(Object.create(db) as Db, { kind: "postgres" });
  await db.query("DELETE FROM technician");
  process.env.SECONDKNOCK_DEMO = "1";
  delete process.env.DEMO_MEKO_PER_DAY;
  delete process.env.DEMO_MEKO_IN_ALL;
  await fillWithSample(hosted);
  meko = new PretendMeko();
  await seedMekoForDemo(meko as unknown as Memory, { share: false });
  meko.calls = [];
  visitor = new DemoMemory(db, copy, async () => meko as unknown as Memory);
});
const ask = (memory: Memory, technicianId: string, query: string) => lookup(db, memory, { conversationId: "", technicianId, query, category: "solar_lamp" });
const dim = { technicianId: "sample_chipo", symptom: "Light is dim", cause: "Cracked solder joint", steps: "Resolder the LED wires", model: "Pro" };

test("the sample goes into Meko once, with the references the demo's database uses", async () => {
  assert.deepEqual((await listFixes(db)).map((f) => f.ref).sort(), [...SAMPLE_REFS].sort());
  assert.deepEqual([meko.notes.size, [...meko.notes.values()].filter((n) => n.shared).length], [6, 0], "nothing is shared unless asked");
  assert.deepEqual(await seedMekoForDemo(meko as unknown as Memory, { share: false }), { added: 0, shared: 0 }, "a second run adds nothing");
  assert.deepEqual(await seedMekoForDemo(meko as unknown as Memory, { share: true }), { added: 0, shared: 4 });
  assert.deepEqual(await seedMekoForDemo(meko as unknown as Memory, { share: true }), { added: 0, shared: 0 });
  for (const f of await listFixes(db)) {
    const there = [...meko.notes.values()].find((n) => n.text.includes(f.ref));
    assert.equal(there?.shared, f.shared, f.ref);
  }
});

test("a visitor's repair is saved in Meko, shared only here, and taken back out at night", async () => {
  const known = await ask(visitor, "sample_chipo", "Lamp does not charge from its panel");
  assert.equal(known.place, "meko");
  assert.equal(known.candidates[0]?.fix.ref, SAMPLE_REFS[0]);

  const saved = await logRepair(db, visitor, repair(dim));
  assert.equal(meko.notes.size, 7);
  assert.equal((await ask(visitor, "sample_amara", "Light is dim")).candidates.some((c) => c.fix.id === saved.fixId), false, "still private");
  await later(db, 15);
  await answerFollowup(db, await followupOf(db, saved.repairId), { held: true, by: "customer" });
  assert.ok("fix" in (await decide(db, visitor, { fixId: saved.fixId, approver: "sample_luis", approve: true })));
  assert.equal((await getFix(db, saved.fixId))?.state, "proven");
  assert.equal(meko.count("memoryPromote"), 0, "nothing a visitor does is permanent");
  assert.equal(meko.count("conversationAddMessage"), 0);

  const third = await ask(visitor, "sample_amara", "Light is dim");
  assert.equal(third.place, "meko");
  assert.equal(third.candidates[0]?.fix.id, saved.fixId, "found through Meko by somebody else");

  assert.equal(await resetDemo(hosted, async () => meko as unknown as Memory), true);
  assert.equal(meko.notes.size, 6);
  assert.equal((await db.query("SELECT 1 FROM demo_note")).length, 0);
  assert.equal((await ask(visitor, "sample_chipo", "Lamp does not charge from its panel")).candidates[0]?.fix.ref, SAMPLE_REFS[0], "the sample still matches the next day");
});

test("the copy answers when today's searches, or all of them, are used up", async () => {
  process.env.DEMO_MEKO_PER_DAY = "2";
  const places = [];
  for (let i = 0; i < 4; i++) places.push((await ask(visitor, "sample_chipo", "Lamp does not charge from its panel, even in full sun")).place);
  assert.deepEqual(places, ["meko", "meko", "copy", "copy"]);
  assert.equal(meko.count("contextSearch"), 2);
  await resetDemo(hosted, async () => meko as unknown as Memory);
  assert.equal((await db.query<{ n: number }>("SELECT n FROM demo_ask"))[0]!.n, 2, "clearing the demo doesn't refill it");
  await db.query("UPDATE demo_ask SET day = '2026-01-01'");
  process.env.DEMO_MEKO_IN_ALL = "2";
  const spent = await ask(visitor, "sample_chipo", "Lamp does not charge from its panel, even in full sun");
  assert.equal(spent.place, "copy");
  assert.equal(spent.error, null);
  assert.equal(spent.candidates[0]?.fix.ref, SAMPLE_REFS[0]);
});

test("nothing is lost while Meko is down", async () => {
  meko.down = true;
  const saved = await logRepair(db, visitor, repair(dim));
  assert.equal(saved.savedToMemory, true);
  meko.down = false;
  const mine = await ask(visitor, "sample_chipo", "Light is dim");
  assert.equal(mine.place, "copy", "Meko doesn't have this note, so it isn't the one to ask");
  assert.ok(mine.candidates.some((c) => c.fix.id === saved.fixId));

  await resetDemo(hosted, async () => meko as unknown as Memory);
  await logRepair(db, visitor, repair(dim));
  meko.down = true;
  await resetDemo(hosted, async () => meko as unknown as Memory);
  assert.equal((await db.query("SELECT 1 FROM demo_note")).length, 1, "kept for the next night");
  meko.down = false;
  await resetDemo(hosted, async () => meko as unknown as Memory);
  assert.equal(meko.notes.size, 6);
});

test("a past conversation about a fix with no record is not repeated", async () => {
  const id = await copy.conversationCreate({ sessionId: "old" });
  await copy.conversationAddMessage({ conversationId: id, input: "Zebra stripes on the casing", output: "Suggested SK-ZZZZZZ: Paint it", reasoning: "", plan: [], seed: "1" });
  const l = await ask(copy, "sample_chipo", "Zebra stripes on the casing");
  assert.deepEqual([l.conversations.length, l.rejected[0]?.reason], [0, "no_record"]);
});

test("a demo filled by an older version is filled again", async () => {
  await db.query("UPDATE fix SET ref = 'SK-AAAAAA' WHERE ref = $1", [SAMPLE_REFS[0]]);
  assert.equal(await fillWithSample(hosted), true);
  assert.deepEqual((await listFixes(db)).map((f) => f.ref).sort(), [...SAMPLE_REFS].sort());
});
