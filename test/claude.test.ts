import assert from "node:assert/strict";
import { after, test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { bench as runBench, type BenchReply } from "../src/lib/agents/bench";
import { claudeReasoner, type CreateMessage } from "../src/lib/agents/claude";
import { answerFollowup, decide } from "../src/lib/fixes";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);

type Turn = { tool: string; input: Record<string, unknown> } | { stop: string };

/** Plays a fixed list of model turns and keeps what it was sent. */
function script(turns: Turn[]) {
  const sent: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const create: CreateMessage = async (params) => {
    sent.push(structuredClone(params));
    const turn = turns[sent.length - 1];
    if (!turn) throw new Error("the loop asked for more turns than scripted");
    return {
      stop_reason: "tool" in turn ? "tool_use" : turn.stop,
      content: "tool" in turn ? [{ type: "tool_use", id: `t${sent.length}`, name: turn.tool, input: turn.input }] : [],
      usage: { input_tokens: 100, output_tokens: 10 },
    } as unknown as Anthropic.Beta.BetaMessage;
  };
  return { create, sent };
}

const lastResult = (p: Anthropic.Beta.MessageCreateParamsNonStreaming) => {
  const content = p.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
  return content[0]!;
};

async function withProvenFix() {
  const { db, memory } = await bench();
  const bad = await logRepair(db, memory, repair({ cause: "Dirty charging port", steps: "Clean the charging port contacts", parts: "" }));
  await answerFollowup(db, await followupOf(db, bad.repairId), { held: false, by: "customer" });
  const good = await logRepair(db, memory, repair());
  await later(db, 14);
  await answerFollowup(db, await followupOf(db, good.repairId), { held: true, by: "customer" });
  await decide(db, memory, { fixId: good.fixId, approver: "luis", approve: true });
  return { db, memory, good, bad };
}

const input = { technicianId: "chipo", jobId: null, category: "solar_lamp" as const, model: "S30", said: "will not charge from the panel" };
const search: Turn = { tool: "search_fixes", input: { query: "lamp will not charge from panel", category: "solar_lamp" } };

test("a question pauses the job and the answer continues the same conversation", async () => {
  const { db, memory, good } = await withProvenFix();
  const first = script([{ tool: "ask_technician", input: { question: "Does the charge light come on?" } }]);
  const q = await runBench(db, memory, claudeReasoner(first.create), input);
  assert.equal(q.kind, "question");
  const jobId = (q as { jobId: string }).jobId;

  const second = script([search, { tool: "advise", input: { lead: "fix", ref: good.ref, note: "Wiggle the plug first." } }]);
  const a = (await runBench(db, memory, claudeReasoner(second.create), { ...input, jobId, said: "No light at all" })) as Extract<BenchReply, { kind: "advice" }>;
  assert.equal(lastResult(second.sent[0]!).content, "No light at all");
  assert.equal(lastResult(second.sent[0]!).tool_use_id, "t1");
  assert.equal(a.lead, "shared");
  assert.equal(a.fixes[0]?.ref, good.ref);
  assert.equal(a.note, "Wiggle the plug first.");
  const used = await db.query<{ input_tokens: number }>("SELECT input_tokens FROM model_usage ORDER BY input_tokens");
  assert.deepEqual(used.map((u) => u.input_tokens), [100, 200]);
});

test("the model can't lead with a failed fix, invent one, or claim proof", async () => {
  const { db, memory, good, bad } = await withProvenFix();
  const s = script([
    { tool: "advise", input: { lead: "fix", ref: good.ref, note: "" } },
    search,
    { tool: "advise", input: { lead: "fix", ref: bad.ref, note: "" } },
    { tool: "advise", input: { lead: "fix", ref: "SK-ZZZZZZ", note: "" } },
    { tool: "advise", input: { lead: "fix", ref: good.ref, note: "This one is proven, held 9 of 11." } },
    { tool: "advise", input: { lead: "fix", ref: good.ref, note: "Test the port first." } },
  ]);
  const a = (await runBench(db, memory, claudeReasoner(s.create), input)) as Extract<BenchReply, { kind: "advice" }>;
  const errors = [1, 3, 4, 5].map((i) => lastResult(s.sent[i]!));
  assert.ok(errors.every((e) => e.is_error));
  assert.match(String(errors[0]!.content), /search_fixes before/);
  assert.match(String(errors[1]!.content), /came back/);
  assert.match(String(errors[2]!.content), /not in the search results/);
  assert.match(String(errors[3]!.content), /Rewrite/);
  assert.equal(a.fixes[0]?.ref, good.ref);
});

test("only three questions, and a refusal falls back to the plain rules", async () => {
  const { db, memory, good } = await withProvenFix();
  let jobId: string | null = null;
  for (let i = 0; i < 3; i++) {
    const r: BenchReply = await runBench(db, memory, claudeReasoner(script([{ tool: "ask_technician", input: { question: "?" } }]).create), { ...input, jobId });
    assert.equal(r.kind, "question");
    jobId = r.jobId;
  }
  const s = script([{ tool: "ask_technician", input: { question: "?" } }, { stop: "refusal" }]);
  const a = (await runBench(db, memory, claudeReasoner(s.create), { ...input, jobId })) as Extract<BenchReply, { kind: "advice" }>;
  assert.match(String(lastResult(s.sent[1]!).content), /No questions left/);
  assert.equal(a.fixes[0]?.ref, good.ref);
  assert.ok(a.trace.steps.includes("fallback_rules"));
});

test("danger is caught before the model is called", async () => {
  const { db, memory } = await bench();
  const s = script([]);
  const r = await runBench(db, memory, claudeReasoner(s.create), { ...input, said: "The battery is swollen" });
  assert.equal(r.kind, "stop");
  assert.equal(s.sent.length, 0);
});
