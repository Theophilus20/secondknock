import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { logRepair } from "../src/lib/fixes";
import { lookup } from "../src/lib/lookup";
import { sharedWords } from "../src/lib/memory/lexicon";
import { MekoMemory } from "../src/lib/memory/mcp";
import type { Hit, Memory, Scale } from "../src/lib/memory/types";
import { bench, closeBench, repair } from "./helpers";

after(closeBench);

interface Row { id: string; fault: string; category: string; query: string; memory: { fault: string | null; similarity: number }[] }
const raw = JSON.parse(readFileSync("results/meko-raw.json", "utf8")) as { notes: { fault: string; category: string; text: string }[]; rows: Row[] };
const note = new Map(raw.notes.map((n) => [n.fault, n]));
const meko = new MekoMemory(async () => ({}), "dp1").scale;

/** What the app would offer for each reworded complaint, from Meko's saved scores. */
function tally(scale: Pick<Scale, "floor" | "words">) {
  const out = { right: 0, wrong: 0, nothing: 0, wrongIfRightIsMissing: 0 };
  for (const row of raw.rows.filter((r) => r.id.startsWith("T"))) {
    const offered = row.memory
      .filter((m) => m.fault && note.get(m.fault)!.category === row.category)
      .map((m) => {
        const shared = sharedWords(row.query, note.get(m.fault!)!.text.replace(/^.*?Fault: /, "").replace(/(Cause|Fix|Parts): /g, ""));
        return { fault: m.fault, shared, score: m.similarity + scale.words * shared };
      })
      .filter((m) => m.score >= scale.floor && (scale.words === 0 || m.shared > 0))
      .sort((a, b) => b.score - a.score);
    out[offered.length === 0 ? "nothing" : offered[0]!.fault === row.fault ? "right" : "wrong"]++;
    if (offered.some((m) => m.fault !== row.fault)) out.wrongIfRightIsMissing++;
  }
  return out;
}

test("the figures in docs/EVALUATION.md follow from Meko's saved answers", () => {
  assert.deepEqual(tally({ floor: 0.3, words: 0 }), { right: 26, wrong: 4, nothing: 2, wrongIfRightIsMissing: 26 });
  assert.deepEqual(tally(meko), { right: 22, wrong: 2, nothing: 8, wrongIfRightIsMissing: 6 });
});

test("on Meko, a middling match needs words in common as well", async () => {
  const { db, memory } = await bench();
  const { ref } = await logRepair(db, memory, repair());
  let asked = 0;
  const near = (relevance: number): Memory => Object.assign(Object.create(memory) as Memory, {
    scale: meko,
    contextSearch: async (q: { limit: number }) => {
      asked = q.limit;
      const hit: Hit = { source: "own", id: "m1", text: `[${ref}] note`, relevance };
      return { hits: [hit], status: { memory: "searched", knowledge: "searched", conversation: "searched" } };
    },
  });
  const ask = (m: Memory, query: string) => lookup(db, m, { conversationId: "c1", technicianId: "amara", query, category: "solar_lamp" });

  const same = await ask(near(0.4), "lamp will not charge from its panel");
  assert.equal(asked, meko.ask);
  assert.deepEqual(same.candidates.map((c) => c.fix.ref), [ref]);
  const other = await ask(near(0.4), "it flickers when I shake it");
  assert.deepEqual([other.candidates.length, other.rejected[0]?.reason], [0, "weak_match"]);
  const lampToo = await ask(near(0.55), "lamp light is very dim");
  assert.equal(lampToo.candidates.length, 0, "both are about a lamp, and that is all they share");
});

test("on Meko, the guides are asked once more by the device's name before the app says there is nothing", async () => {
  const { db, memory } = await bench();
  const asked: string[] = [];
  const page = "Section: Small solar lamp: fault-finding sheet > Lamp runs for a short time [solar_lamp]\nTest the cell.";
  const shy: Memory = Object.assign(Object.create(memory) as Memory, {
    kind: "meko",
    scale: meko,
    contextSearch: async (q: { query: string; only?: string }) => {
      asked.push(`${q.only ?? "all"} ${q.query}`);
      const hits: Hit[] = q.query.startsWith("Solar lamp: ") ? [{ source: "manual", id: "p1", text: page, relevance: 0.99 }] : [];
      return { hits, status: { memory: "searched", knowledge: "searched", conversation: "searched" } };
    },
  });
  const l = await lookup(db, shy, { conversationId: "c1", technicianId: "amara", query: "goes off early", category: "solar_lamp" });
  assert.deepEqual(asked, ["all goes off early", "knowledge_base Solar lamp: goes off early"]);
  assert.equal(l.manuals.length, 1);
});
