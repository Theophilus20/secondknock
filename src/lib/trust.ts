/** The rules that decide which memories are trusted. No I/O here, so every rule is testable. */

export type FixState = "unproven" | "proven" | "failed" | "retired";

export const FOLLOWUP_DAYS = 14;

export interface HeldRecord {
  held: number;
  failed: number;
}

export function checks(r: HeldRecord): number {
  return r.held + r.failed;
}

/**
 * Lower end of the 95% Wilson interval for the held rate. One success out of one gives 0.21,
 * nine out of eleven gives 0.52, so a short record can't outrank a long one.
 */
export function heldFloor(r: HeldRecord, z = 1.96): number {
  const n = checks(r);
  if (n === 0) return 0;
  const p = r.held / n;
  const z2 = z * z;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return Math.max(0, (centre - margin) / (1 + z2 / n));
}

/** Has this fix come back at least as often as it held? */
export function isFailing(r: HeldRecord): boolean {
  return r.failed > 0 && r.failed >= r.held;
}

/**
 * The state a fix should be in, given its record and whether a person has approved it.
 * Trust moves both ways: a shared fix that starts failing becomes failed, and can recover.
 */
export function settle(current: FixState, r: HeldRecord, approved: boolean): FixState {
  if (current === "retired") return "retired";
  if (isFailing(r)) return "failed";
  if (approved && r.held > 0) return "proven";
  return "unproven";
}

export interface Rankable {
  state: FixState;
  record: HeldRecord;
  /** Search relevance, 0 to 1. */
  relevance: number;
}

const TIER: Record<FixState, number> = { proven: 0, unproven: 1, failed: 2, retired: 3 };

/**
 * Proven first, failed last. Within a group, how well it matches this fault times how likely it is
 * to hold: a long record for a different fault shouldn't beat a shorter one for the right fault.
 */
export function compareFixes(a: Rankable, b: Rankable): number {
  const worth = (x: Rankable) => x.relevance * heldFloor(x.record);
  return TIER[a.state] - TIER[b.state] || worth(b) - worth(a) || b.relevance - a.relevance;
}

/** A held answer only counts once the check is due. A comeback counts on any day. */
export function canAnswer(held: boolean, dueAt: Date, now: Date): boolean {
  return held ? now.getTime() >= dueAt.getTime() : true;
}

export type ApprovalProblem = "own_fix" | "no_followup" | "failing" | "already_shared" | "retired";

/** Why this person can't share this fix, or null when they can. */
export function approvalProblem(input: {
  loggedBy: string;
  approver: string;
  teamSize: number;
  /** Whose repairs held. Your own word alone doesn't let you share a fix. */
  provenBy: string[];
  record: HeldRecord;
  state: FixState;
  shared: boolean;
}): ApprovalProblem | null {
  if (input.state === "retired") return "retired";
  if (input.shared) return "already_shared";
  if (input.record.held < 1) return "no_followup";
  if (isFailing(input.record)) return "failing";
  const alone = input.loggedBy === input.approver || input.provenBy.every((id) => id === input.approver);
  if (input.teamSize > 1 && alone) return "own_fix";
  return null;
}
