import type { Db } from "./db";
import { CATEGORY_NAME, findFixes, getFix, isMine, type Fix } from "./fixes";
import { fitOf, findManualRef, readGuide, type Fit } from "./guides";
import { findRef } from "./ids";
import { languageOf } from "./language";
import { knownManuals } from "./manuals";
import { inEnglish, sharedWords } from "./memory/lexicon";
import { MemoryError, type BucketStatus, type Hit, type Memory } from "./memory/types";
import { DEVICE_MARK, stopReason, type Category } from "./safety";
import { holdsMaker } from "./sheets";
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
  | "no_record"
  | "removed";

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

/** A passage from a guide or a maker's manual, with where it was read. */
export interface Passage {
  title: string;
  page: number | null;
  body: string;
  source: string;
  url: string | null;
  /** Who added it, when it is a manual a technician added. */
  addedBy: string | null;
}

export interface Lookup {
  query: string;
  category: Category | null;
  status: { memory: BucketStatus; knowledge: BucketStatus; conversation: BucketStatus };
  error: string | null;
  /** Set in a public demo: whether Meko answered, or the site's own copy of the notes did. */
  place: "meko" | "copy" | null;
  found: number;
  /** Allowed as advice, best first. */
  candidates: Candidate[];
  /** Matched this fault but came back. Shown as warnings, never as advice. */
  avoid: Candidate[];
  manuals: Passage[];
  conversations: Hit[];
  rejected: Rejected[];
}

/** A guide or a saved conversation has to clear a floor, and come close to the best hit from the same source. */
const MIN_RELEVANCE = 0.3;
const NEAR_BEST = 0.6;
/** How much of a complaint a maker's page has to talk about, measured on the four makers' sheets in data/manuals. */
const SAME_FAULT = 0.4;

/** Saved when a search led nowhere. Repeating the question back would not help anyone. */
export const NOTHING_FOUND = "No logged fix suggested.";

const plain = (text: string) => text.replace(DEVICE_MARK, "").replace(/ +$/gm, "");
function coversDevice(text: string, category: Category): boolean {
  const marks = [...text.matchAll(DEVICE_MARK)].map((m) => m[1]);
  return marks.length === 0 || marks.includes(category);
}

export async function lookup(
  db: Db,
  memory: Memory,
  input: { conversationId: string; technicianId: string; query: string; category: Category | null; model?: string },
): Promise<Lookup> {
  const base: Lookup = {
    query: input.query,
    category: input.category,
    status: { memory: "failed", knowledge: "failed", conversation: "failed" },
    error: null,
    place: null,
    found: 0,
    candidates: [],
    avoid: [],
    manuals: [],
    conversations: [],
    rejected: [],
  };

  const wordsFor = (m: Memory) => (m.scale.english && languageOf(input.query) !== "en" && inEnglish(input.query)) || input.query;
  let hits: Hit[] | null = null;
  let from = memory;
  for (const place of (await memory.places?.()) ?? [memory]) {
    try {
      const result = await place.contextSearch({ conversationId: input.conversationId, query: wordsFor(place), limit: place.scale.ask });
      hits = result.hits;
      base.status = result.status;
      base.error = null;
      from = place;
      if (memory.places) base.place = place.kind === "meko" ? "meko" : "copy";
      break;
    } catch (err) {
      // An error is never reported as "nothing found".
      base.error = err instanceof MemoryError ? err.code : "unreachable";
      console.error("Memory search failed:", err instanceof Error ? err.message : err);
    }
  }
  if (!hits) return base;
  const { scale } = from;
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
  /** Close in meaning only because both are about the same kind of device. */
  const nothingShared = new Set<string>();
  hits = hits.map((h) => {
    const f = scale.words > 0 && isFix(h) ? fixOf(h) : undefined;
    if (!f) return h;
    const shared = sharedWords(input.query, [f.symptom, f.cause, f.steps, f.parts].join(" "));
    if (shared === 0) nothingShared.add(h.id);
    return { ...h, relevance: Math.min(1, h.relevance + scale.words * shared) };
  });
  const best = new Map<string, number>();
  for (const h of hits) best.set(h.source, Math.max(best.get(h.source) ?? 0, h.relevance));
  const strong = (h: Hit) => !nothingShared.has(h.id) && h.relevance >= (isFix(h) ? scale.floor : MIN_RELEVANCE) && h.relevance >= NEAR_BEST * (best.get(h.source) ?? 0);

  const seen = new Set<string>();
  const pages: { page: Passage; fit: Fit; relevance: number }[] = [];
  const readPages = async (from: Hit[]) => {
    const added = await knownManuals(db, from.flatMap((h) => findManualRef(h.text) ?? []));
    return from.map((hit) => {
      const ref = findManualRef(hit.text);
      const manual = ref ? added.get(ref) : undefined;
      const guide = readGuide(hit.text);
      const fit = fitOf(hit.text, input.category, input.model ?? "");
      const reason: RejectReason | null = ref && !manual ? "removed"
        : fit === "other" ? "other_device"
        // A maker's manual can cover the mains side too. This app doesn't.
        : manual && stopReason(guide.body) === "out_of_scope" ? "other_device" : null;
      const page: Passage = manual
        ? { title: manual.title, page: Number(/\d+/.exec(guide.title)?.[0]) || null, body: guide.body, source: manual.title, url: manual.url || null, addedBy: manual.addedBy }
        : { ...guide, page: null, addedBy: null };
      return { hit, fit, reason, page };
    });
  };
  const byScore = (from: Hit[]) => [...from].sort((a, b) => b.relevance - a.relevance);
  const keepPages = async (found: Hit[]) => {
    for (const { hit, fit, reason, page } of await readPages(byScore(found.filter((h) => h.source === "manual")))) {
      if (reason) base.rejected.push({ ref: null, source: "manual", text: `${page.title}\n${page.body}`, relevance: hit.relevance, reason });
      else if (hit.relevance >= MIN_RELEVANCE) pages.push({ fit, relevance: hit.relevance, page });
    }
  };
  await keepPages(hits);
  for (const hit of byScore(hits)) {
    if (hit.source === "manual") continue;
    if (hit.source === "conversation") {
      const named = findRef(hit.text);
      const about = named ? byRef.get(named) : undefined;
      // A conversation that suggested a fix is only as good, and as private, as that fix.
      const why: RejectReason | null = input.category && !coversDevice(hit.text, input.category) ? "other_device"
        : hit.text.includes(NOTHING_FOUND) || (named && !about) ? "no_record"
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

  /** The first search worked, so if a second one fails, what the first one found still stands. */
  const askGuides = (query: string) =>
    from.contextSearch({ conversationId: input.conversationId, query, limit: scale.ask, only: "knowledge_base" }).then((r) => r.hits, () => [] as Hit[]);

  // Meko leaves out a page whose meaning is too far from the question, and a short complaint can be too far
  // from the right one. With the device named it is found, so ask once more before saying there is nothing.
  if (from.kind === "meko" && input.category && base.candidates.length === 0 && pages.length === 0) {
    await keepPages(await askGuides(`${CATEGORY_NAME[input.category]}: ${wordsFor(from)}`));
  }

  base.rejected.sort((a, b) => b.relevance - a.relevance);

  // Each page is compared with the best of those that are sure to fit, or a stranger's page could push them out.
  const sure = pages.filter((p) => p.fit !== "unsaid");
  const top = Math.max(0, ...(sure.length ? sure : pages).map((p) => p.relevance));
  const good = pages.filter((p) => p.relevance >= NEAR_BEST * top);

  // The search above knows the fault, not the maker. When the advice will come from a guide and there are
  // pages on this maker, ask for them by name and keep those that speak of the same fault.
  if (input.category && input.model && base.candidates.length === 0 && !good.some((p) => p.fit === "maker") && (await holdsMaker(db, input.category, input.model))) {
    const more = await askGuides(`${input.model}: ${wordsFor(from)}`);
    const about = (p: Passage) => sharedWords(input.query, `${p.title} ${p.body}`);
    const theirs = (await readPages(more.filter((h) => h.source === "manual"))).filter((p) => !p.reason && p.fit === "maker" && about(p.page) >= SAME_FAULT);
    good.push(...theirs.sort((a, b) => about(b.page) - about(a.page)).map((p) => ({ fit: p.fit, relevance: top, page: p.page })));
  }

  // The maker's own pages first, then general guides, then one page for a maker nobody named.
  base.manuals = (["maker", "general", "unsaid"] as const)
    .flatMap((fit) => good.filter((p) => p.fit === fit).slice(0, fit === "unsaid" && sure.length ? 1 : 2))
    .slice(0, 3)
    .map((p) => p.page);

  const order = (a: Candidate, b: Candidate) =>
    compareFixes(
      { state: a.fix.state, record: a.fix.record, relevance: a.relevance },
      { state: b.fix.state, record: b.fix.record, relevance: b.relevance },
    );
  base.candidates.sort(order);
  base.avoid.sort((a, b) => b.relevance - a.relevance);
  return base;
}
