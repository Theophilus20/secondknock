import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalProblem, canAnswer, compareFixes, heldFloor, settle } from "../src/lib/trust";

const r = (held: number, failed: number) => ({ held, failed });

test("one success out of one does not beat nine out of eleven", () => {
  assert.ok(heldFloor(r(9, 2)) > heldFloor(r(1, 0)));
  assert.equal(heldFloor(r(9, 2)).toFixed(2), "0.52");
  assert.equal(heldFloor(r(1, 0)).toFixed(2), "0.21");
  assert.equal(heldFloor(r(0, 0)), 0);
});

test("a fix is never proven without a follow-up, even if approved", () => {
  assert.equal(settle("unproven", r(0, 0), true), "unproven");
  assert.equal(settle("unproven", r(1, 0), false), "unproven");
  assert.equal(settle("unproven", r(1, 0), true), "proven");
});

test("a shared fix that starts failing is marked failed, and can recover", () => {
  assert.equal(settle("proven", r(1, 1), true), "failed");
  assert.equal(settle("proven", r(9, 2), true), "proven");
  assert.equal(settle("failed", r(3, 1), true), "proven");
  assert.equal(settle("retired", r(5, 0), true), "retired");
});

test("ranking puts proven first and failed last, whatever the text match", () => {
  const list = [
    { id: "failed", state: "failed" as const, record: r(0, 1), relevance: 1 },
    { id: "unproven", state: "unproven" as const, record: r(1, 0), relevance: 0.9 },
    { id: "short", state: "proven" as const, record: r(1, 0), relevance: 0.9 },
    { id: "long", state: "proven" as const, record: r(9, 2), relevance: 0.5 },
  ].sort(compareFixes);
  assert.deepEqual(list.map((x) => x.id), ["long", "short", "unproven", "failed"]);
});

test("a longer record for a poor match does not beat the right fix", () => {
  const list = [
    { id: "other fault", state: "proven" as const, record: r(3, 0), relevance: 0.35 },
    { id: "this fault", state: "proven" as const, record: r(2, 0), relevance: 0.8 },
  ].sort(compareFixes);
  assert.equal(list[0]?.id, "this fault");
});

test("held only counts once due, a comeback counts any day", () => {
  const due = new Date("2027-01-15");
  assert.equal(canAnswer(true, due, new Date("2027-01-14")), false);
  assert.equal(canAnswer(true, due, new Date("2027-01-15")), true);
  assert.equal(canAnswer(false, due, new Date("2027-01-03")), true);
});

test("approval rules", () => {
  const base = { loggedBy: "a", approver: "b", teamSize: 3, provenBy: ["a"], record: r(1, 0), state: "unproven" as const, shared: false };
  assert.equal(approvalProblem(base), null);
  assert.equal(approvalProblem({ ...base, approver: "a" }), "own_fix");
  assert.equal(approvalProblem({ ...base, approver: "a", teamSize: 1 }), null);
  assert.equal(approvalProblem({ ...base, provenBy: ["b"] }), "own_fix");
  assert.equal(approvalProblem({ ...base, provenBy: ["b", "c"] }), null);
  assert.equal(approvalProblem({ ...base, record: r(0, 0) }), "no_followup");
  assert.equal(approvalProblem({ ...base, record: r(1, 1) }), "failing");
  assert.equal(approvalProblem({ ...base, shared: true }), "already_shared");
});
