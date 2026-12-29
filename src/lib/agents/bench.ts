import { now } from "../clock";
import type { Db } from "../db";
import { isMine, type Fix, type FixText } from "../fixes";
import type { Lang } from "../i18n";
import { newId } from "../ids";
import { lookup, type Lookup, type Passage, type Rejected, NOTHING_FOUND } from "../lookup";
import type { Memory } from "../memory/types";
import { terms } from "../memory/lexicon";
import { bestPhoto, photosOf, type PhotoView } from "../photos";
import { scrub } from "../privacy";
import { stopReason, warningsFor, type Category, type StopReason, type Warning } from "../safety";
import type { FixState, HeldRecord } from "../trust";

/** Bench talks to the technician: it asks at most three questions, searches, then advises. */

export const MAX_QUESTIONS = 3;

export interface FixView extends FixText {
  id: string;
  ref: string;
  state: FixState;
  record: HeldRecord;
  lang: Lang;
  translations: Partial<Record<Lang, FixText>>;
  /** A real one, taken during a repair with this fix. */
  photo: PhotoView | null;
  cost: number | null;
  device: { brand: string; model: string; category: Category };
  loggedByName: string;
  shared: boolean;
  mine: boolean;
  isSample: boolean;
}

export type Lead = "shared" | "own" | "manual" | "conversation" | "none";

export interface Trace {
  id: string;
  query: string;
  category: Category | null;
  agent: string;
  memory: "meko" | "local";
  status: Lookup["status"];
  error: string | null;
  place: Lookup["place"];
  found: number;
  considered: { ref: string; state: FixState; record: HeldRecord; floor: number; relevance: number }[];
  rejected: Rejected[];
  lead: Lead;
  chosenRef: string | null;
  steps: string[];
}

export type BenchReply =
  | { kind: "stop"; jobId: string | null; reason: StopReason }
  | { kind: "question"; jobId: string; question: string; asked: number }
  | {
      kind: "advice";
      jobId: string;
      category: Category;
      lead: Lead;
      fixes: FixView[];
      avoid: FixView[];
      manuals: Passage[];
      conversations: string[];
      warnings: Warning[];
      /** Written by the model, if one is in use. Never carries a record or a claim of proof. */
      note: string;
      trace: Trace;
    };

export interface Job {
  id: string;
  technicianId: string;
  conversationId: string;
  category: Category | null;
  model: string;
  complaint: string;
  questionsAsked: number;
  transcript: unknown[];
}

export interface Ruling {
  type: "advise";
  lead: Lead;
  ref: string | null;
  note: string;
  lookup: Lookup;
  category: Category;
  steps: string[];
}
export type Decision = { type: "ask"; question: string } | { type: "stop"; reason: StopReason } | Ruling;

export interface Usage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  steps: number;
  ms: number;
}

/** The part a model can replace. Everything around it is fixed code. */
export interface Reasoner {
  name: string;
  decide(job: Job, said: string, search: Search): Promise<{ decision: Decision; usage: Usage | null }>;
}
export type Search = (query: string, category: Category | null) => Promise<Lookup>;

export function defaultLead(l: Lookup): { lead: Lead; ref: string | null } {
  const top = l.candidates[0];
  if (top) return { lead: top.fix.shared ? "shared" : "own", ref: top.fix.ref };
  if (l.manuals.length > 0) return { lead: "manual", ref: null };
  if (l.conversations.length > 0) return { lead: "conversation", ref: null };
  return { lead: "none", ref: null };
}

/** Works without a model key: fixed questions, one search, best record first. */
export const rulesReasoner: Reasoner = {
  name: "rules",
  async decide(job, _said, search) {
    if (!job.category) return { decision: { type: "ask", question: "q.category" }, usage: null };
    if (terms(job.complaint).size < 2 && job.questionsAsked < MAX_QUESTIONS) {
      return { decision: { type: "ask", question: job.questionsAsked === 0 ? "q.symptom" : "q.more" }, usage: null };
    }
    const found = await search(job.complaint, job.category);
    return {
      decision: { type: "advise", ...defaultLead(found), note: "", lookup: found, category: job.category, steps: ["context_search", "join_records"] },
      usage: null,
    };
  },
};

export function toView(f: Fix, viewerId: string, photo: PhotoView | null = null): FixView {
  return {
    id: f.id,
    ref: f.ref,
    state: f.state,
    record: f.record,
    lang: f.lang,
    translations: f.translations,
    photo,
    symptom: f.symptom,
    cause: f.cause,
    steps: f.steps,
    parts: f.parts,
    cost: f.cost,
    device: { brand: f.brand, model: f.model, category: f.category },
    loggedByName: f.loggedByName,
    shared: f.shared,
    mine: isMine(f, viewerId),
    isSample: f.isSample,
  };
}

interface JobRow {
  id: string;
  technician_id: string;
  conversation_id: string;
  category: Category | null;
  model: string;
  complaint: string;
  questions_asked: number;
  status: string;
  transcript: string;
}

export async function loadJob(db: Db, id: string, technicianId: string): Promise<Job | null> {
  const rows = await db.query<JobRow>("SELECT * FROM job WHERE id = $1 AND technician_id = $2", [id, technicianId]);
  const r = rows[0];
  return r
    ? {
        id: r.id,
        technicianId: r.technician_id,
        conversationId: r.conversation_id,
        category: r.category,
        model: r.model,
        complaint: r.complaint,
        questionsAsked: r.questions_asked,
        transcript: JSON.parse(r.transcript) as unknown[],
      }
    : null;
}

export interface BenchInput {
  technicianId: string;
  jobId: string | null;
  said: string;
  category: Category | null;
  model: string;
  /** Runs work after the reply has gone out. Without it, the reply waits for the work. */
  later?: (work: () => Promise<void>) => void;
}

export async function bench(db: Db, memory: Memory, reasoner: Reasoner, input: BenchInput): Promise<BenchReply> {
  const said = scrub(input.said).slice(0, 1500);
  let job = input.jobId ? await loadJob(db, input.jobId, input.technicianId) : null;
  // "Battery", then "leaking" in answer to a question, is as dangerous as both at once.
  const danger = stopReason(said) ?? (job && stopReason(`${job.complaint.replace(/[\s.;!?।؟]+$/, "")} ${said}`));
  if (danger) {
    if (job) await db.query("UPDATE job SET status = 'stopped' WHERE id = $1", [job.id]);
    return { kind: "stop", jobId: job?.id ?? null, reason: danger };
  }

  const at = await now(db);
  if (!job) {
    const id = newId("job");
    let conversationId = "";
    try {
      conversationId = await memory.conversationCreate({ sessionId: id, title: said.slice(0, 80) || "Repair job" });
    } catch (err) {
      // The search below will fail too, and the reply says so. The job is still worth keeping.
      console.error("Could not open a conversation:", err instanceof Error ? err.message : err);
    }
    job = {
      id,
      technicianId: input.technicianId,
      conversationId,
      category: input.category,
      model: scrub(input.model),
      complaint: said,
      questionsAsked: 0,
      transcript: [],
    };
    await db.query(
      `INSERT INTO job (id, technician_id, conversation_id, category, model, complaint, opened_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, job.technicianId, conversationId, job.category, job.model, job.complaint, at],
    );
  } else {
    job.category = input.category ?? job.category;
    job.complaint = [job.complaint, said].filter(Boolean).join(". ");
  }

  const activeJob = job;
  const search: Search = (query, category) =>
    lookup(db, memory, {
      conversationId: activeJob.conversationId,
      technicianId: activeJob.technicianId,
      query: scrub(query),
      category,
      model: activeJob.model,
    });
  const { decision, usage } = await reasoner.decide(activeJob, said, search);

  const save = (status: string, asked: number) =>
    db.query(
      "UPDATE job SET category = $2, complaint = $3, questions_asked = $4, transcript = $5, status = $6 WHERE id = $1",
      [activeJob.id, activeJob.category, activeJob.complaint, asked, JSON.stringify(activeJob.transcript), status],
    );

  if (usage) await recordUsage(db, memory, activeJob, usage, decision, at);

  if (decision.type === "stop") {
    await save("stopped", activeJob.questionsAsked);
    return { kind: "stop", jobId: activeJob.id, reason: decision.reason };
  }
  if (decision.type === "ask") {
    const asked = activeJob.questionsAsked + 1;
    await save("open", asked);
    return { kind: "question", jobId: activeJob.id, question: decision.question, asked };
  }

  activeJob.category = decision.category;
  await save("advised", activeJob.questionsAsked);
  const l = decision.lookup;
  const trace: Trace = {
    id: newId("trc"),
    query: l.query,
    category: l.category,
    agent: reasoner.name,
    memory: memory.kind,
    status: l.status,
    error: l.error,
    place: l.place,
    found: l.found,
    considered: l.candidates.map((c) => ({
      ref: c.fix.ref,
      state: c.fix.state,
      record: c.fix.record,
      floor: c.floor,
      relevance: c.relevance,
    })),
    rejected: l.rejected,
    lead: decision.lead,
    chosenRef: decision.ref,
    steps: decision.steps,
  };
  await db.query("INSERT INTO trace (id, job_id, payload, created_at) VALUES ($1, $2, $3, $4)", [
    trace.id,
    activeJob.id,
    JSON.stringify(trace),
    at,
  ]);
  // Meko files the turn for next time. Nobody at a bench should wait for that.
  const file = () => saveTurn(memory, activeJob, trace, l);
  if (input.later) input.later(file);
  else await file();

  // The chosen fix comes first. The rest keep the order their records earned.
  const ordered = [...l.candidates].sort(
    (a, b) => Number(b.fix.ref === decision.ref) - Number(a.fix.ref === decision.ref),
  ).slice(0, 3);
  const photos = await photosOf(db, ordered.map((c) => c.fix.id), input.technicianId);
  return {
    kind: "advice",
    jobId: activeJob.id,
    category: decision.category,
    lead: decision.lead,
    fixes: ordered.map((c) => toView(c.fix, input.technicianId, bestPhoto(photos.get(c.fix.id), activeJob.model))),
    avoid: l.avoid.slice(0, 3).map((c) => toView(c.fix, input.technicianId)),
    manuals: l.manuals,
    conversations: l.conversations.map((h) => h.text.slice(0, 400)),
    warnings: warningsFor(decision.category),
    note: decision.note,
    trace,
  };
}

/**
 * Meko keeps the turn with its reasoning, so the decision can be read back there too. Everyone on a
 * datapack can read its conversations, so a fix that isn't shared is named but never described.
 */
async function saveTurn(memory: Memory, job: Job, trace: Trace, l: Lookup): Promise<void> {
  if (!job.conversationId) return;
  const chosen = l.candidates.find((c) => c.fix.ref === trace.chosenRef);
  // Marked like the guides, so a note about a lamp is never offered for a phone.
  const mark = job.category ? ` [${job.category}]` : "";
  const record = chosen ? `Held ${chosen.fix.record.held} of ${chosen.fix.record.held + chosen.fix.record.failed}.` : "";
  try {
    await memory.conversationAddMessage({
      conversationId: job.conversationId,
      input: job.complaint,
      output: `${chosen ? `Suggested ${chosen.fix.ref}${chosen.fix.shared ? `: ${chosen.fix.steps}` : ", which is not shared yet."}` : `${NOTHING_FOUND} Lead: ${trace.lead}.`}${mark}`,
      reasoning: chosen
        ? `${chosen.fix.ref} is ${chosen.fix.state}. ${record}`
        : "No fix with a usable record matched this fault.",
      plan: [
        `Searched for: ${trace.query}`,
        `Compared ${trace.considered.length} fixes by their follow-up record`,
        `Rejected ${trace.rejected.length}: ${[...new Set(trace.rejected.map((r) => r.reason))].join(", ") || "none"}`,
      ],
      seed: trace.id,
    });
  } catch (err) {
    console.error("Could not save the turn to memory:", err instanceof Error ? err.message : err);
  }
}

async function recordUsage(db: Db, memory: Memory, job: Job, u: Usage, d: Decision, at: Date): Promise<void> {
  const usedMemory = d.type === "advise" && d.ref !== null;
  await db.query(
    `INSERT INTO model_usage (id, job_id, model, input_tokens, output_tokens, steps, ms, used_memory, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [newId("use"), job.id, u.model, u.inputTokens, u.outputTokens, u.steps, u.ms, usedMemory, at],
  );
  if (!job.conversationId) return;
  try {
    await memory.trackTokenUsage({
      conversationId: job.conversationId,
      name: usedMemory ? "bench.repeat" : "bench.first_time",
      model: u.model,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
    });
  } catch (err) {
    console.error("Could not record token use:", err instanceof Error ? err.message : err);
  }
}
