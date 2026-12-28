import type { Db } from "./db";
import { findFixes, getFix, isMine, type Fix } from "./fixes";
import { findRef } from "./ids";
import { sharedWords } from "./memory/lexicon";
import { MemoryError, type BucketStatus, type Hit, type Memory } from "./memory/types";
import { DEVICE_MARK, type Category } from "./safety";
import { compareFixes, heldFloor } from "./trust";

/**
 * Search before solving. Meko finds candidates by meaning, then Postgres decides which of them
 * may be given as advice. Both reasoners, with or without a model, go through this one function.
 */

export type RejectReason =
  | "failed"
  | "retired"
  | "other_device"
  | "weak_match"
  | "someone_elses_unproven"
  | "no_record";

export interface Candidate {
  fix: Fix;
  relevance: number;
  floor: number;
  mine: boolean;
}

export interface Rejected {
  ref: string | null;
  source: Hit["source"];
  text: string;
  relevance: number;
  reason: RejectReason;
}

export interface Lookup {
  query: string;
  category: Category | null;
  status: { memory: BucketStatus; knowledge: BucketStatus; conversation: BucketStatus };
  error: string | null;
  found: number;
  /** Allowed as advice, best first. */
  candidates: Candidate[];
  /** Matched this fault but came back. Shown as warnings, never as advice. */
  avoid: Candidate[];
  manuals: Hit[];
  conversations: Hit[];
  rejected: Rejected[];
}

/** A guide or a saved conversation has to clear a floor, and come close to the best hit from the same source. */
const MIN_RELEVANCE = 0.3;
const NEAR_BEST = 0.6;

/** Saved when a search led nowhere. Repeating the question back would not help anyone. */
export const NOTHING_FOUND = "No logged fix suggested.";

/** Our guides mark every section with its device. A maker's manual has no marks and is let through. */
const plain = (text: string) => text.replace(DEVICE_MARK, "").replace(/ +$/gm, "");
function coversDevice(text: string, category: Category): boolean {
  const marks = [...text.matchAll(DEVICE_MARK)].map((m) => m[1]);
  return marks.length === 0 || marks.includes(category);
}

export async function lookup(
  db: Db,
  memory: Memory,
  input: { conversationId: string; technicianId: string; query: string; category: Category | null },
): Promise<Lookup> {
  const base: Lookup = {
    query: input.query,
    category: input.category,
    status: { memory: "failed", knowledge: "failed", conversation: "failed" },
    error: null,
    found: 0,
    candidates: [],
    avoid: [],
    manuals: [],
    conversations: [],
    rejected: [],
  };

  let hits: Hit[];
  try {
    const result = await memory.contextSearch({ conversationId: input.conversationId, query: input.query, limit: memory.scale.ask });
    hits = result.hits;
    base.status = result.status;
  } catch (err) {
    // An error is never reported as "nothing found".
    base.error = err instanceof MemoryError ? err.code : "unreachable";
    console.error("Memory search failed:", err instanceof Error ? err.message : err);
    return base;
  }
  base.found = hits.length;

  const refs = hits.map((h) => findRef(h.text)).filter((r) => r !== null);
  const memoryIds = hits.filter((h) => h.source === "own" || h.source === "shared").map((h) => h.id);
  const fixes = await findFixes(db, refs, memoryIds);
  // A merged fix's notes still describe the fault, so they lead to the fix that took it over.
  const current = new Map<string, Fix>();
  for (const f of fixes) current.set(f.id, (f.retiredInto && (await getFix(db, f.retiredInto))) || f);
  const byRef = new Map(fixes.map((f) => [f.ref, current.get(f.id)!]));
  const byMemory = new Map(fixes.filter((f) => f.memoryId).map((f) => [f.memoryId!, current.get(f.id)!]));

  const fixOf = (h: Hit) => byRef.get(findRef(h.text) ?? "") ?? byMemory.get(h.id);
  const isFix = (h: Hit) => h.source === "own" || h.source === "shared";
  hits = hits.map((h) => {
    const f = memory.scale.words > 0 && isFix(h) ? fixOf(h) : undefined;
    return f ? { ...h, relevance: Math.min(1, h.relevance + memory.scale.words * sharedWords(input.query, [f.symptom, f.cause, f.steps, f.parts].join(" "))) } : h;
  });
  const best = new Map<string, number>();
  for (const h of hits) best.set(h.source, Math.max(best.get(h.source) ?? 0, h.relevance));
  const strong = (h: Hit) => h.relevance >= (isFix(h) ? memory.scale.floor : MIN_RELEVANCE) && h.relevance >= NEAR_BEST * (best.get(h.source) ?? 0);

  const seen = new Set<string>();
  let bestManual = 0;
  for (const hit of [...hits].sort((a, b) => b.relevance - a.relevance)) {
    if (hit.source === "manual") {
      if (input.category && !coversDevice(hit.text, input.category)) {
        base.rejected.push({ ref: null, source: "manual", text: plain(hit.text), relevance: hit.relevance, reason: "other_device" });
      } else if (hit.relevance >= MIN_RELEVANCE && base.manuals.length < 2) {
        // Compared with other guides for this device only, since those for another are never shown.
        bestManual ||= hit.relevance;
        if (hit.relevance >= NEAR_BEST * bestManual) base.manuals.push({ ...hit, text: plain(hit.text) });
      }
      continue;
    }
    if (hit.source === "conversation") {
      const named = findRef(hit.text);
      const about = named ? byRef.get(named) : undefined;
      // A conversation that suggested a fix is only as good, and as private, as that fix.
      const why: RejectReason | null = input.category && !coversDevice(hit.text, input.category) ? "other_device"
        : hit.text.includes(NOTHING_FOUND) ? "no_record"
        : about?.state === "unproven" && !isMine(about, input.technicianId) ? "someone_elses_unproven"
        : about?.state === "failed" || about?.state === "retired" ? about.state
        : null;
      if (why) base.rejected.push({ ref: about?.ref ?? named, source: "conversation", text: "", relevance: hit.relevance, reason: why });
      else if (strong(hit) && base.conversations.length < 3) base.conversations.push({ ...hit, text: plain(hit.text) });
      continue;
    }
    const ref = findRef(hit.text);
    const fix = fixOf(hit);
    // Another technician's unproven fix is private, so only its reference may appear in a trace,
    // whatever the reason it was turned down.
    const hidden = fix?.state === "unproven" && !isMine(fix, input.technicianId);
    const reject = (reason: RejectReason) =>
      base.rejected.push({
        ref: fix?.ref ?? ref,
        source: hit.source,
        text: hidden ? "" : hit.text.length > 240 ? `${hit.text.slice(0, 240).trimEnd()}...` : hit.text,
        relevance: hit.relevance,
        reason,
      });
    if (!fix) {
      // Meko also extracts memories from saved conversations. They have no outcome, so no trust.
      reject("no_record");
      continue;
    }
    if (seen.has(fix.id)) continue;
    seen.add(fix.id);
    const candidate: Candidate = {
      fix,
      relevance: hit.relevance,
      floor: heldFloor(fix.record),
      mine: isMine(fix, input.technicianId),
    };
    if (fix.state === "retired") reject("retired");
    else if (input.category && fix.category !== input.category) reject("other_device");
    else if (!strong(hit)) reject("weak_match");
    else if (fix.state === "failed") {
      base.avoid.push(candidate);
      reject("failed");
    } else if (fix.state === "unproven" && !candidate.mine) reject("someone_elses_unproven");
    else base.candidates.push(candidate);
  }

  const order = (a: Candidate, b: Candidate) =>
    compareFixes(
      { state: a.fix.state, record: a.fix.record, relevance: a.relevance },
      { state: b.fix.state, record: b.fix.record, relevance: b.relevance },
    );
  base.candidates.sort(order);
  base.avoid.sort((a, b) => b.relevance - a.relevance);
  return base;
}
