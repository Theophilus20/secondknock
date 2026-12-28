/**
 * Proves the Meko calls this app depends on, against your real datapack.
 *
 *   npm run check:meko                 with only a key set, lists your datapacks and their IDs
 *                                      with both set, saves one private test note and finds it again
 *   npm run check:meko -- --promote    also shares it, which can't be undone. Use a test datapack.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { newRef } from "../src/lib/ids";
import { connectMeko, MekoMemory, readReply } from "../src/lib/memory/mcp";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
const { MEKO_API_KEY: apiKey, MEKO_DATAPACK_ID: datapackId, MEKO_MCP_URL: url } = process.env;
if (!apiKey) {
  console.error("Set MEKO_API_KEY in .env first.");
  process.exit(1);
}
const connect: typeof connectMeko = async (opts) => {
  try {
    return await connectMeko(opts);
  } catch (err) {
    const refused = (err as { code?: unknown }).code === 401;
    console.error(refused ? "Meko did not accept this key. Copy the whole key again, starting with mko_tkn_." : err instanceof Error ? err.message : err);
    process.exit(1);
  }
};
if (!datapackId) {
  // The key alone is enough to look the ID up, so nobody has to hunt for it in the portal.
  const { client } = await connect({ apiKey, datapackId: "", url });
  try {
    const ask = async (name: string, args: Record<string, unknown>) => readReply(await client.callTool({ name, arguments: args }));
    // Meko refuses to list datapacks outside a conversation, though its docs mark that as optional.
    const chat = await ask("conversation_create", { agent_id: "secondknock", session_id: "secondknock-setup", title: "Secondknock setup" });
    const { datapacks } = (await ask("datapack_search", { conversation_id: chat.id })) as { datapacks?: { datapack_id: string; datapack_name: string }[] };
    console.log("The key works. Put the ID of the datapack to use in MEKO_DATAPACK_ID in .env:");
    for (const d of datapacks ?? []) console.log(`  ${d.datapack_id}  ${d.datapack_name}`);
    if (!datapacks?.length) console.log("  This account has no datapack yet. Create one in Meko under Datapacks.");
  } finally {
    await client.close();
  }
  process.exit(1);
}

/** Runs every method against a recorder, to learn exactly which arguments the app sends. */
async function whatWeSend(): Promise<Map<string, string[]>> {
  const sent = new Map<string, string[]>();
  const m = new MekoMemory(async (name, args) => {
    sent.set(name, Object.keys(args));
    throw new Error("recorded");
  }, "x");
  const c = { conversationId: "x" };
  await Promise.allSettled([
    m.conversationCreate({ sessionId: "x", title: "x" }),
    m.conversationAddMessage({ ...c, input: "x", output: "x", reasoning: "x", plan: ["x"], seed: "x" }),
    m.contextSearch({ ...c, query: "x", limit: 1 }),
    m.memoryAdd({ ...c, text: "x", metadata: {} }),
    m.memoryPromote({ ...c, memoryId: "x" }),
    m.uploadManual({ ...c, filename: "x.md", body: "x" }),
    m.artifactPut({ ...c, filename: "x.md", contentType: "text/markdown", body: "x" }),
    m.trackTokenUsage({ ...c, name: "x", model: "x", inputTokens: 1, outputTokens: 1 }),
  ]);
  return sent;
}

let failures = 0;
const say = (ok: boolean, what: string) => {
  if (!ok) failures++;
  console.log(`${ok ? "ok    " : "FAILED"} ${what}`);
};

const { memory, client } = await connect({ apiKey, datapackId, url });
try {
  const { tools } = await client.listTools();
  say(tools.length > 0, `Connected. The server offers ${tools.length} tools.`);
  for (const [name, args] of await whatWeSend()) {
    const schema = tools.find((x) => x.name === name)?.inputSchema as { properties?: object; required?: string[] } | undefined;
    if (!schema) { say(false, `${name} is not offered by this server`); continue; }
    const known = Object.keys(schema.properties ?? {});
    const unknown = args.filter((a) => !known.includes(a));
    const missing = (schema.required ?? []).filter((r) => !args.includes(r));
    say(unknown.length + missing.length === 0, `${name}${unknown.length ? `: does not take ${unknown.join(", ")}` : ""}${missing.length ? `: also needs ${missing.join(", ")}` : ""}`);
  }

  const ref = newRef();
  const query = "test note: lantern hums when the lid is shut";
  const conversationId = await memory.conversationCreate({ sessionId: `check-${randomUUID()}`, title: "Secondknock check" });
  const id = await memory.memoryAdd({ conversationId, text: `[${ref}] Test note. Fault: lantern hums when the lid is shut. Fix: none, this is a test.`, metadata: { ref } });
  say(true, `memory_add saved ${ref}`);

  const waitFor = async (source: "own" | "shared") => {
    const started = Date.now();
    // Every four seconds for a minute, which stays well inside 60 requests a minute.
    while (Date.now() - started < 60_000) {
      const { hits } = await memory.contextSearch({ conversationId, query, limit: 5 });
      const same = hits.filter((h) => h.source === source);
      const at = same.findIndex((h) => h.text.includes(ref));
      if (at >= 0) return { seconds: (Date.now() - started) / 1000, at: at + 1, scores: same.map((h) => h.relevance.toFixed(2)).join(", ") };
      await new Promise((r) => setTimeout(r, 4000));
    }
    return null;
  };
  const own = await waitFor("own");
  say(own !== null, own ? `context_search found it in private memory, place ${own.at}, after ${own.seconds.toFixed(1)} s. Relevance, best first: ${own.scores}` : "context_search did not find it within a minute");
  if (process.argv.includes("--promote")) {
    say((await memory.memoryPromote({ conversationId, memoryId: id })) === "promoted", "memory_promote moved it to shared memory");
    const shared = await waitFor("shared");
    say(shared !== null, shared ? `context_search found it as shared, place ${shared.at}, after ${shared.seconds.toFixed(1)} s, reference intact` : "The shared note was not found within a minute");
  }
} catch (err) {
  say(false, err instanceof Error ? err.message : String(err));
} finally {
  await memory.close();
}
console.log(failures ? `${failures} problems.` : "Everything the app needs works.");
process.exitCode = failures ? 1 : 0;
