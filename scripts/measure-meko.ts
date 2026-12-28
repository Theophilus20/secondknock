/**
 * Measures how well the real Meko finds the right repair, on the same made-up faults as the evaluation.
 *
 *   npm run measure:meko
 *
 * It saves 16 private notes, one per fault, and searches with the two other wordings of each fault, plus
 * six complaints in other languages. That is 38 searches from your allowance. The notes are deleted at
 * the end. Every answer goes to results/meko-raw.json, so limits can be tuned without searching again.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { memoryText } from "../src/lib/fixes";
import { newRef } from "../src/lib/ids";
import { connectMeko, readReply } from "../src/lib/memory/mcp";
import type { Category } from "../src/lib/safety";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
const { MEKO_API_KEY: apiKey, MEKO_DATAPACK_ID: datapackId, MEKO_MCP_URL: url } = process.env;
if (!apiKey || !datapackId) {
  console.error("Set MEKO_API_KEY and MEKO_DATAPACK_ID in .env first.");
  process.exit(1);
}
interface Fault { id: string; category: Category; brand: string; model: string; cause: string; lasts: string }
const read = <T>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
const { faults, actions } = read<{ faults: Fault[]; actions: Record<Category, Record<string, string>> }>("data/faults.json");
const { tickets } = read<{ tickets: { id: string; fault: string; text: string }[] }>("data/tickets.json");
const OTHER = [
  { id: "es", fault: "F11", text: "El inversor pita y se apaga cuando arranca la nevera" },
  { id: "fr", fault: "F07", text: "Les lampes du kit s'éteignent tôt le soir et le connecteur du panneau est vert" },
  { id: "pt", fault: "F14", text: "O telefone só carrega se segurar o cabo de lado" },
  { id: "sw", fault: "F11", text: "Inveta inalia na kuzima friji ikiwaka" },
  { id: "ar", fault: "F14", text: "الهاتف لا يشحن إلا إذا أمسكت الكابل بزاوية" },
  { id: "hi", fault: "F11", text: "फ्रिज चालू होते ही इन्वर्टर बीप करके बंद हो जाता है" },
];

const { memory, call } = await connectMeko({ apiKey, datapackId, url });
const conversationId = await memory.conversationCreate({ sessionId: `measure-${randomUUID()}`, title: "Secondknock search measurement" });
const seen = new Set<string>();
const first = tickets.filter((t) => !seen.has(t.fault) && seen.add(t.fault));
const asked = [...tickets.filter((t) => !first.includes(t)), ...OTHER];
const saved: { fault: string; ref: string; id: string; category: Category; text: string }[] = [];
const rows: unknown[] = [];

/** Three at a time. The client itself stays inside Meko's 60 requests a minute. */
async function each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all([1, 2, 3].map(async () => { for (let x = queue.shift(); x; x = queue.shift()) await work(x); }));
}

try {
  await each(first, async (t) => {
    const f = faults.find((x) => x.id === t.fault)!;
    const ref = newRef();
    const text = memoryText({ ref, brand: f.brand, model: f.model, category: f.category, symptom: t.text, cause: f.cause, steps: actions[f.category][f.lasts]!, parts: "" });
    saved.push({ fault: f.id, ref, category: f.category, text, id: await memory.memoryAdd({ conversationId, text, metadata: { ref } }) });
  });
  console.log(`Saved ${saved.length} private notes. Searching ${asked.length} times.`);
  await each(asked, async (t) => {
    const started = Date.now();
    const reply = readReply(await call("context_search", { conversation_id: conversationId, query: t.text, limit: 20, agent_id: "secondknock", datapack_id: datapackId }));
    const r = (reply.results ?? reply) as { memory?: Record<string, unknown>[]; knowledge_base?: Record<string, unknown>[] };
    rows.push({
      id: t.id, fault: t.fault, category: faults.find((f) => f.id === t.fault)!.category, query: t.text, ms: Date.now() - started,
      memory: r.memory?.map((m) => ({ fault: saved.find((s) => String(m.memory).includes(s.ref))?.fault ?? null, score: m.score, similarity: m.raw_similarity_score })) ?? null,
      guides: r.knowledge_base?.map((k) => ({ section: String(k.chunk_text).split("\n")[0], distance: k.distance, rerank: k.rerank_score, match: k.match_type })) ?? null,
    });
  });
} finally {
  writeFileSync("results/meko-raw.json", `${JSON.stringify({ measured: new Date().toISOString(), notes: saved.map(({ id: _, ...s }) => s), rows }, null, 1)}\n`);
  await each(saved, async (s) => void readReply(await call("memory_delete_by_id", { memory_id: s.id, conversation_id: conversationId, agent_id: "secondknock", datapack_id: datapackId })));
  await memory.close();
}
console.log(`${rows.length} searches saved to results/meko-raw.json. The ${saved.length} notes were deleted.`);
