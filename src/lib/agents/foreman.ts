import { DAY, now } from "../clock";
import type { Db } from "../db";
import { listFixes, saveToMemory, saveWording, settleFix, type Fix } from "../fixes";
import { likeness } from "../memory/lexicon";
import type { Memory } from "../memory/types";
import { approvalProblem, type ApprovalProblem } from "../trust";

/** Foreman prepares fixes for a person to approve, groups duplicates and lowers what failed. */

export interface Proposal {
  fix: Fix;
  /** Why the signed-in person can't approve this one, if they can't. */
  problem: ApprovalProblem | null;
  /** An older fix that looks like the same repair. */
  duplicateOf: Fix | null;
}

const DUPLICATE = 0.55;

export function findDuplicate(fix: Fix, all: Fix[]): Fix | null {
  let best: { fix: Fix; score: number } | null = null;
  for (const other of all) {
    if (other.id === fix.id || other.category !== fix.category || other.createdAt > fix.createdAt) continue;
    const score = (likeness(other.steps, fix.steps) + likeness(other.cause, fix.cause)) / 2;
    if (score >= DUPLICATE && score > (best?.score ?? 0)) best = { fix: other, score };
  }
  return best?.fix ?? null;
}

export async function proposals(db: Db, viewerId: string): Promise<Proposal[]> {
  const all = await listFixes(db);
  const team = await db.query<{ n: string | number }>("SELECT count(*) AS n FROM technician");
  const teamSize = Number(team[0]!.n);
  // A rejected fix returns only after a newer follow-up gives a reason to look again.
  const rejected = await db.query<{ fix_id: string }>(
    `SELECT a.fix_id FROM approval a
     WHERE a.decision = 'reject' AND NOT EXISTS (
       SELECT 1 FROM followup u WHERE u.fix_id = a.fix_id AND u.answered_at > a.decided_at
     )`,
  );
  const skip = new Set(rejected.map((r) => r.fix_id));
  return all
    .filter((f) => !f.shared && f.state === "unproven" && f.record.held > 0 && !skip.has(f.id))
    .map((fix) => ({
      fix,
      problem: approvalProblem({
        loggedBy: fix.loggedBy,
        approver: viewerId,
        teamSize,
        provenBy: fix.provenBy,
        record: fix.record,
        state: fix.state,
        shared: fix.shared,
      }),
      duplicateOf: findDuplicate(fix, all),
    }));
}

/** Moves a duplicate's repairs and follow-ups onto the older fix, so the record adds up in one place. */
export async function mergeFix(db: Db, duplicateId: string, intoId: string): Promise<{ ok: boolean }> {
  if (duplicateId === intoId) return { ok: false };
  return db.tx(async (tx) => {
    const rows = await tx.query<{ id: string; shared: boolean; state: string; category: string }>(
      `SELECT f.id, f.shared, f.state, d.category FROM fix f JOIN device d ON d.id = f.device_id
       WHERE f.id = $1 OR f.id = $2`,
      [duplicateId, intoId],
    );
    const from = rows.find((r) => r.id === duplicateId);
    const into = rows.find((r) => r.id === intoId);
    // A shared memory can't be taken back, so only an unshared fix can be folded into another.
    if (!from || !into || from.shared || from.state === "retired" || into.state === "retired") return { ok: false };
    if (from.category !== into.category) return { ok: false };
    await tx.query("UPDATE repair SET fix_id = $2 WHERE fix_id = $1", [duplicateId, intoId]);
    await tx.query("UPDATE followup SET fix_id = $2 WHERE fix_id = $1", [duplicateId, intoId]);
    await tx.query("UPDATE fix SET state = 'retired', retired_into = $2 WHERE id = $1", [duplicateId, intoId]);
    // Anything merged into the duplicate earlier now leads straight to the fix that is left.
    await tx.query("UPDATE fix SET retired_into = $2 WHERE retired_into = $1", [duplicateId, intoId]);
    await settleFix(tx, intoId);
    return { ok: true };
  });
}

export interface Cluster {
  device: string;
  cause: string;
  repairs: number;
  comebacks: number;
}

/** Faults that keep returning on the same model this month, from the fixes this person may see. */
export async function clusters(db: Db, viewerId: string, minimum = 3): Promise<Cluster[]> {
  const since = new Date((await now(db)).getTime() - 30 * DAY);
  const rows = await db.query<{ brand: string; model: string; cause: string; repairs: string; comebacks: string }>(
    `SELECT d.brand, d.model, f.cause, count(r.id) AS repairs, count(u.id) FILTER (WHERE NOT u.held) AS comebacks
     FROM repair r
     JOIN fix f ON f.id = r.fix_id
     JOIN device d ON d.id = COALESCE(r.device_id, f.device_id)
     LEFT JOIN followup u ON u.repair_id = r.id AND u.answered_at IS NOT NULL
     WHERE r.logged_at >= $1 AND d.model <> ''
       AND (f.shared OR f.logged_by = $3 OR EXISTS (SELECT 1 FROM repair m WHERE m.fix_id = f.id AND m.technician_id = $3))
     GROUP BY d.brand, d.model, f.cause
     HAVING count(r.id) >= $2
     ORDER BY count(r.id) DESC
     LIMIT 5`,
    [since, minimum, viewerId],
  );
  return rows.map((r) => ({
    device: `${r.brand} ${r.model}`.trim(),
    cause: r.cause,
    repairs: Number(r.repairs),
    comebacks: Number(r.comebacks),
  }));
}

/** The daily pass: save anything memory missed, in the account it belongs to, then bring every state in line with its record. */
export async function sweep(db: Db, memoryOf: (technicianId: string) => Promise<Memory>): Promise<{ saved: number; changed: string[] }> {
  let saved = 0;
  const changed: string[] = [];
  const missed = await db.query<{ id: string; fix_id: string; wording: string; technician_id: string }>(
    "SELECT id, fix_id, wording, technician_id FROM repair WHERE wording <> '' AND memory_id IS NULL",
  );
  for (const fix of await listFixes(db)) {
    for (const r of missed) {
      if (r.fix_id === fix.id && (await saveWording(db, await memoryOf(r.technician_id), fix, { repairId: r.id, wording: r.wording }))) saved++;
    }
    if (!fix.memoryId && (await saveToMemory(db, await memoryOf(fix.loggedBy), fix))) saved++;
    const after = await settleFix(db, fix.id);
    if (after.state !== fix.state) changed.push(fix.ref);
  }
  return { saved, changed };
}
