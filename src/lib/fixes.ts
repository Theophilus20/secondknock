import { DAY, now } from "./clock";
import type { Db } from "./db";
import { LANGS, type Lang } from "./i18n";
import { newId, newRef } from "./ids";
import { languageOf } from "./language";
import { inEnglish, likeness } from "./memory/lexicon";
import { MemoryError, type Memory } from "./memory/types";
import { scrub } from "./privacy";
import type { Category } from "./safety";
import {
  approvalProblem,
  canAnswer,
  FOLLOWUP_DAYS,
  settle,
  type ApprovalProblem,
  type FixState,
  type HeldRecord,
} from "./trust";

/** The words of a fix that a reader may want in another language. */
export interface FixText {
  symptom: string;
  cause: string;
  steps: string;
  parts: string;
}

export interface Fix extends FixText {
  id: string;
  ref: string;
  brand: string;
  model: string;
  category: Category;
  cost: number | null;
  memoryId: string | null;
  shared: boolean;
  state: FixState;
  loggedBy: string;
  loggedByName: string;
  /** Everyone who has logged a repair with it. */
  usedBy: string[];
  /** Those whose repair with it has held. */
  provenBy: string[];
  isSample: boolean;
  createdAt: Date;
  /** Set on a merged fix: the one that took over its record. */
  retiredInto: string | null;
  /** The language it was logged in, and its words in others where they are known. */
  lang: Lang;
  translations: Partial<Record<Lang, FixText>>;
  record: HeldRecord;
}

interface FixRow {
  id: string;
  ref: string;
  brand: string;
  model: string;
  category: Category;
  symptom: string;
  cause: string;
  steps: string;
  parts: string;
  cost: string | null;
  memory_id: string | null;
  shared: boolean;
  state: FixState;
  logged_by: string;
  logged_by_name: string;
  is_sample: boolean;
  created_at: Date;
  retired_into: string | null;
  lang: string;
  translations: string;
  held: string | number;
  failed: string | number;
  used_by: string[];
  proven_by: string[] | null;
}

/** The join that decides trust: every fix with the outcomes recorded against it. */
const SELECT_FIX = `
  SELECT f.id, f.ref, d.brand, d.model, d.category, f.symptom, f.cause, f.steps, f.parts, f.cost,
         f.memory_id, f.shared, f.state, f.logged_by, t.name AS logged_by_name, f.is_sample, f.created_at, f.retired_into, f.lang, f.translations,
         count(u.id) FILTER (WHERE u.held) AS held,
         count(u.id) FILTER (WHERE NOT u.held) AS failed,
         array_agg(DISTINCT p.technician_id) FILTER (WHERE u.held) AS proven_by,
         ARRAY(SELECT DISTINCT r.technician_id FROM repair r WHERE r.fix_id = f.id) AS used_by
  FROM fix f
  JOIN device d ON d.id = f.device_id
  JOIN technician t ON t.id = f.logged_by
  LEFT JOIN followup u ON u.fix_id = f.id AND u.answered_at IS NOT NULL
  LEFT JOIN repair p ON p.id = u.repair_id`;
const GROUP_FIX = " GROUP BY f.id, d.id, t.id";

function toFix(r: FixRow): Fix {
  return {
    id: r.id,
    ref: r.ref,
    brand: r.brand,
    model: r.model,
    category: r.category,
    symptom: r.symptom,
    cause: r.cause,
    steps: r.steps,
    parts: r.parts,
    cost: r.cost === null ? null : Number(r.cost),
    memoryId: r.memory_id,
    shared: r.shared,
    state: r.state,
    loggedBy: r.logged_by,
    loggedByName: r.logged_by_name,
    usedBy: r.used_by,
    provenBy: r.proven_by ?? [],
    isSample: r.is_sample,
    createdAt: new Date(r.created_at),
    retiredInto: r.retired_into,
    lang: LANGS.includes(r.lang as Lang) ? (r.lang as Lang) : "en",
    translations: JSON.parse(r.translations) as Fix["translations"],
    record: { held: Number(r.held), failed: Number(r.failed) },
  };
}

/** Unproven fixes are private to the people who logged them. Two can log the same one. */
export const isMine = (f: Fix, technicianId: string | undefined): boolean =>
  technicianId !== undefined && (f.loggedBy === technicianId || f.usedBy.includes(technicianId));

export async function findFixes(db: Db, refs: string[], memoryIds: string[] = []): Promise<Fix[]> {
  if (refs.length + memoryIds.length === 0) return [];
  const rows = await db.query<FixRow>(
    `${SELECT_FIX} WHERE f.ref = ANY($1::text[]) OR f.memory_id = ANY($2::text[]) ${GROUP_FIX}`,
    [refs, memoryIds],
  );
  return rows.map(toFix);
}

export async function getFix(db: Db, id: string): Promise<Fix | null> {
  const rows = await db.query<FixRow>(`${SELECT_FIX} WHERE f.id = $1 ${GROUP_FIX}`, [id]);
  return rows[0] ? toFix(rows[0]) : null;
}

export async function listFixes(db: Db): Promise<Fix[]> {
  const rows = await db.query<FixRow>(`${SELECT_FIX} WHERE f.state <> 'retired' ${GROUP_FIX} ORDER BY f.created_at DESC`);
  return rows.map(toFix);
}

export const CATEGORY_NAME: Record<Category, string> = {
  solar_lamp: "Solar lamp",
  solar_kit: "Solar home kit",
  inverter: "Inverter",
  phone: "Phone",
};

export function deviceName(d: { brand: string; model: string; category: Category }): string {
  return [d.brand, d.model].filter(Boolean).join(" ") || CATEGORY_NAME[d.category];
}

/** What goes into memory. The reference in front ties it back to its record. Meko's search works in English, so other languages get a few English words. */
export function memoryText(f: Pick<Fix, "ref" | "brand" | "model" | "category" | "symptom" | "cause" | "steps" | "parts">): string {
  const device = [CATEGORY_NAME[f.category], [f.brand, f.model].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const english = languageOf(`${f.symptom} ${f.cause} ${f.steps}`) === "en" ? "" : inEnglish(`${f.symptom} ${f.cause}`);
  return [
    `[${f.ref}] ${device}.`,
    `Fault: ${f.symptom}.`,
    `Cause: ${f.cause}.`,
    `Fix: ${f.steps}.`,
    f.parts ? `Parts: ${f.parts}.` : "",
    english ? `In English: ${english}.` : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/([.!?।؟])\.+/g, "$1");
}

export interface RepairInput {
  technicianId: string;
  jobId: string | null;
  /** Set when the technician used a fix that is already logged. */
  fixId?: string;
  category: Category;
  brand: string;
  model: string;
  symptom: string;
  cause: string;
  steps: string;
  parts: string;
  cost: number | null;
  customer?: { name: string; phone: string };
  /** The language of the page it was typed on. Settles it when the words alone don't. */
  lang?: Lang;
}

async function upsertDevice(db: Db, brand: string, model: string, category: Category): Promise<string> {
  await db.query(
    "INSERT INTO device (id, brand, model, category) VALUES ($1, $2, $3, $4) ON CONFLICT (brand, model, category) DO NOTHING",
    [newId("dev"), brand, model, category],
  );
  const rows = await db.query<{ id: string }>(
    "SELECT id FROM device WHERE brand = $1 AND model = $2 AND category = $3",
    [brand, model, category],
  );
  return rows[0]!.id;
}

/** The same cause and the same steps on the same kind of device is the same fix, so its record grows. */
async function findSameFix(db: Db, r: RepairInput): Promise<Fix | null> {
  const rows = await db.query<FixRow>(
    `${SELECT_FIX} WHERE d.category = $1 AND f.state <> 'retired' ${GROUP_FIX} ORDER BY f.created_at`,
    [r.category],
  );
  return (
    rows
      .map(toFix)
      .find((f) => likeness(f.steps, r.steps) >= 0.9 && likeness(f.cause, r.cause) >= 0.9) ?? null
  );
}

export interface LoggedRepair {
  repairId: string;
  fixId: string;
  ref: string;
  dueAt: Date;
  /** False when memory could not be reached. The Foreman saves it later. */
  savedToMemory: boolean;
}

export async function logRepair(db: Db, memory: Memory, input: RepairInput): Promise<LoggedRepair> {
  const at = await now(db);
  const clean = (s: string) => scrub(s, input.customer);
  const cleanName = (s: string) => clean(s).replaceAll("[removed]", "").replace(/\s+/g, " ").trim();
  const safe: RepairInput = {
    ...input,
    symptom: clean(input.symptom),
    cause: clean(input.cause),
    steps: clean(input.steps),
    parts: clean(input.parts),
    brand: cleanName(input.brand),
    model: cleanName(input.model),
  };
  const result = await db.tx(async (tx) => {
    // A job belongs to whoever opened it. Locking it makes two saves of the same job take turns.
    const jobs = safe.jobId
      ? await tx.query<{ id: string }>("SELECT id FROM job WHERE id = $1 AND technician_id = $2 FOR UPDATE", [safe.jobId, safe.technicianId])
      : [];
    const jobId = jobs[0]?.id ?? null;
    let fix = safe.fixId ? await getFix(tx, safe.fixId) : await findSameFix(tx, safe);
    // It may have been merged into another while its steps were on screen.
    if (fix?.retiredInto) fix = await getFix(tx, fix.retiredInto);
    if (safe.fixId && !fix) throw new Error("That fix no longer exists.");
    // The next customer may describe the fault the way this one did, so new wording is kept.
    const isNew = fix && !(await knownWordings(tx, fix)).some((w) => likeness(w, safe.symptom) >= 0.9);
    // With an account of their own they can't see the note someone else has on this fix, so they keep one too.
    const unseen = fix && memory.workshop && !isMine(fix, safe.technicianId);
    const wording = isNew || unseen ? safe.symptom : "";
    const deviceId = await upsertDevice(tx, safe.brand, safe.model, safe.category);
    if (!fix) {
      const id = newId("fix");
      await tx.query(
        `INSERT INTO fix (id, ref, device_id, symptom, cause, steps, parts, cost, logged_by, created_at, lang)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [id, newRef(), deviceId, safe.symptom, safe.cause, safe.steps, safe.parts, safe.cost, safe.technicianId, at,
          languageOf(`${safe.symptom} ${safe.cause} ${safe.steps}`, safe.lang)],
      );
      fix = (await getFix(tx, id))!;
    }
    let customerId: string | null = null;
    if (input.customer && (input.customer.name.trim() || input.customer.phone.trim())) {
      customerId = newId("cus");
      await tx.query("INSERT INTO customer (id, name, phone) VALUES ($1, $2, $3)", [
        customerId,
        input.customer.name.trim(),
        input.customer.phone.trim(),
      ]);
    }
    // Going back and saving again must not count one repair twice. It can still add the customer.
    const before = jobId
      ? await tx.query<{ id: string; due_at: Date }>(
          "SELECT r.id, u.due_at FROM repair r JOIN followup u ON u.repair_id = r.id WHERE r.job_id = $1 AND r.fix_id = $2",
          [jobId, fix.id],
        )
      : [];
    if (before[0]) {
      if (customerId) await tx.query("UPDATE repair SET customer_id = $2 WHERE id = $1", [before[0].id, customerId]);
      return { repairId: before[0].id, fix, dueAt: new Date(before[0].due_at), wording: "" };
    }
    const repairId = newId("rep");
    await tx.query(
      `INSERT INTO repair (id, fix_id, technician_id, job_id, customer_id, device_id, cost, wording, logged_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [repairId, fix.id, safe.technicianId, jobId, customerId, deviceId, safe.cost, wording, at],
    );
    const dueAt = new Date(at.getTime() + FOLLOWUP_DAYS * DAY);
    await tx.query("INSERT INTO followup (id, fix_id, repair_id, due_at) VALUES ($1, $2, $3, $4)", [
      newId("fol"),
      fix.id,
      repairId,
      dueAt,
    ]);
    if (jobId) await tx.query("UPDATE job SET status = 'repaired' WHERE id = $1", [jobId]);
    return { repairId, fix, dueAt, wording };
  });
  const { fix, repairId, wording } = result;
  const savedToMemory =
    (fix.memoryId !== null || (await saveToMemory(db, memory, fix))) &&
    (!wording || (await saveWording(db, memory, fix, { repairId, wording })));
  return {
    repairId: result.repairId,
    fixId: result.fix.id,
    ref: result.fix.ref,
    dueAt: result.dueAt,
    savedToMemory,
  };
}

async function knownWordings(db: Db, fix: Fix): Promise<string[]> {
  const rows = await db.query<{ wording: string }>("SELECT wording FROM repair WHERE fix_id = $1 AND wording <> ''", [fix.id]);
  return [fix.symptom, ...rows.map((r) => r.wording)];
}

/** Saves another description of a known fix's fault, under the same reference. A shared fix's belongs to everyone. */
export async function saveWording(db: Db, theirs: Memory, fix: Fix, r: { repairId: string; wording: string }): Promise<boolean> {
  const memory = fix.shared ? theirs.workshop ?? theirs : theirs;
  try {
    const conversationId = await memory.conversationCreate({ sessionId: `fix-${fix.id}`, title: `Fix ${fix.ref}` });
    const memoryId = await memory.memoryAdd({
      conversationId,
      text: memoryText({ ...fix, symptom: r.wording }),
      metadata: { ref: fix.ref, category: fix.category },
    });
    await db.query("UPDATE repair SET memory_id = $2 WHERE id = $1", [r.repairId, memoryId]);
    return true;
  } catch (err) {
    console.error(`Could not save new wording for ${fix.ref}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

/** Saves a fix as a private memory. Returns false, and leaves it for later, when memory is down. */
export async function saveToMemory(db: Db, memory: Memory, fix: Fix): Promise<boolean> {
  try {
    const conversationId = await memory.conversationCreate({ sessionId: `fix-${fix.id}`, title: `Fix ${fix.ref}` });
    const memoryId = await memory.memoryAdd({
      conversationId,
      text: memoryText(fix),
      metadata: { ref: fix.ref, category: fix.category },
    });
    await db.query("UPDATE fix SET memory_id = $2 WHERE id = $1 AND memory_id IS NULL", [fix.id, memoryId]);
    return true;
  } catch (err) {
    console.error(`Could not save ${fix.ref} to memory:`, err instanceof Error ? err.message : err);
    return false;
  }
}

export type AnswerProblem = "not_found" | "already_answered" | "too_early";

export async function answerFollowup(
  db: Db,
  followupId: string,
  answer: { held: boolean; by: "customer" | "technician"; note?: string },
): Promise<{ fix: Fix } | { problem: AnswerProblem }> {
  const at = await now(db);
  return db.tx(async (tx) => {
    const rows = await tx.query<{ fix_id: string; due_at: Date; answered_at: Date | null }>(
      "SELECT fix_id, due_at, answered_at FROM followup WHERE id = $1",
      [followupId],
    );
    const row = rows[0];
    if (!row) return { problem: "not_found" as const };
    if (row.answered_at) return { problem: "already_answered" as const };
    if (!canAnswer(answer.held, new Date(row.due_at), at)) return { problem: "too_early" as const };
    // The WHERE clause makes the first answer win when two arrive together.
    const updated = await tx.query(
      `UPDATE followup SET answered_at = $2, held = $3, answered_by = $4, note = $5
       WHERE id = $1 AND answered_at IS NULL RETURNING id`,
      [followupId, at, answer.held, answer.by, scrub(answer.note ?? "").slice(0, 500)],
    );
    if (updated.length === 0) return { problem: "already_answered" as const };
    return { fix: await settleFix(tx, row.fix_id) };
  });
}

/** Recomputes a fix's state from its record. The only place state changes, apart from retiring. */
export async function settleFix(db: Db, fixId: string): Promise<Fix> {
  const fix = await getFix(db, fixId);
  if (!fix) throw new Error("Fix not found");
  const state = settle(fix.state, fix.record, fix.shared);
  if (state !== fix.state) await db.query("UPDATE fix SET state = $2 WHERE id = $1", [fixId, state]);
  return { ...fix, state };
}

export type DecisionProblem = ApprovalProblem | "not_found" | "not_saved" | "memory_failed";

/**
 * Shares a fix after a person approves it. Meko can't undo a promotion, so the rules are checked
 * first, and the fix is only marked shared once Meko says the memory moved.
 */
export async function decide(
  db: Db,
  memory: Memory,
  /** `photos` are the ones the approver was shown. Any added since stay private. */
  input: { fixId: string; approver: string; approve: boolean; note?: string; photos?: string[] },
): Promise<{ fix: Fix } | { problem: DecisionProblem }> {
  const fix = await getFix(db, input.fixId);
  if (!fix) return { problem: "not_found" };
  const team = await db.query<{ n: string | number }>("SELECT count(*) AS n FROM technician");
  const problem = approvalProblem({
    loggedBy: fix.loggedBy,
    approver: input.approver,
    teamSize: Number(team[0]!.n),
    provenBy: fix.provenBy,
    record: fix.record,
    state: fix.state,
    shared: fix.shared,
  });
  if (problem) return { problem };
  if (input.approve) {
    if (!fix.memoryId) return { problem: "not_saved" };
    try {
      const conversationId = await memory.conversationCreate({ sessionId: `fix-${fix.id}`, title: `Fix ${fix.ref}` });
      const moved = await memory.memoryPromote({ conversationId, memoryId: fix.memoryId });
      // "Not found" can mean an earlier attempt moved it and we never heard back. Look before failing.
      if (moved === "not_found" && !(await isShared(memory, conversationId, fix))) return { problem: "memory_failed" };
    } catch (err) {
      console.error(`Could not share ${fix.ref}:`, err instanceof MemoryError ? err.message : err);
      return { problem: "memory_failed" };
    }
  }
  const at = await now(db);
  return db.tx(async (tx) => {
    await tx.query(
      // Never dated before the answers it was based on, which a demo clock set back would do.
      `INSERT INTO approval (id, fix_id, approver, decision, note, decided_at)
       VALUES ($1, $2, $3, $4, $5, GREATEST($6::timestamptz, (SELECT max(answered_at) FROM followup WHERE fix_id = $2)))`,
      [newId("app"), fix.id, input.approver, input.approve ? "approve" : "reject", scrub(input.note ?? "").slice(0, 500), at],
    );
    if (input.approve) {
      await tx.query("UPDATE fix SET shared = true WHERE id = $1", [fix.id]);
      await tx.query("UPDATE photo SET shared = true, decided = true WHERE id = ANY($2::text[]) AND repair_id IN (SELECT id FROM repair WHERE fix_id = $1)", [fix.id, input.photos ?? []]);
    }
    return { fix: await settleFix(tx, fix.id) };
  });
}

async function isShared(memory: Memory, conversationId: string, fix: Fix): Promise<boolean> {
  const found = await memory.contextSearch({ conversationId, query: memoryText(fix), limit: 10 });
  return found.hits.some((h) => h.source === "shared" && h.text.includes(fix.ref));
}
