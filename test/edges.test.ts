import assert from "node:assert/strict";
import { after, test } from "node:test";
import { bench as ask, rulesReasoner } from "../src/lib/agents/bench";
import { clusters, mergeFix, proposals, sweep } from "../src/lib/agents/foreman";
import { getFollowup } from "../src/lib/agents/second-knock";
import { setSimulatedDays } from "../src/lib/clock";
import { readCost } from "../src/lib/digits";
import { answerFollowup, decide, getFix } from "../src/lib/fixes";
import { lookup } from "../src/lib/lookup";
import { MekoMemory } from "../src/lib/memory/mcp";
import { MemoryError } from "../src/lib/memory/types";
import { scrub } from "../src/lib/privacy";
import { handlesHurtBattery } from "../src/lib/safety";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);

const openJob = (db: Awaited<ReturnType<typeof bench>>["db"], id: string, who: string) =>
  db.query("INSERT INTO job (id, technician_id, conversation_id, complaint, opened_at) VALUES ($1, $2, 'c', 'x', $3)", [id, who, new Date()]);

test("a customer is asked about their own device, not the one the fix was first logged on", async () => {
  const { db, memory } = await bench();
  const first = await logRepair(db, memory, repair());
  const second = await logRepair(db, memory, repair({ fixId: first.fixId, technicianId: "luis", brand: "Sun", model: "King Pro", symptom: "No light comes on after a day outside" }));
  const f = (await getFollowup(db, await followupOf(db, second.repairId)))!;
  assert.equal(`${f.device.brand} ${f.device.model}`, "Sun King Pro");
  assert.equal(f.symptom, "No light comes on after a day outside");
  const blank = await logRepair(db, memory, repair({ fixId: first.fixId, technicianId: "luis", brand: "", model: "" }));
  assert.equal((await getFollowup(db, await followupOf(db, blank.repairId)))!.device.brand, "");
});

test("someone who logged the same repair can find it, and can't approve it on their own word", async () => {
  const { db, memory } = await bench();
  const a = await logRepair(db, memory, repair());
  const b = await logRepair(db, memory, repair({ technicianId: "luis" }));
  assert.equal(b.fixId, a.fixId);
  const conversationId = await memory.conversationCreate({ sessionId: "s" });
  const find = (technicianId: string) => lookup(db, memory, { conversationId, technicianId, query: "lamp will not charge from its panel", category: "solar_lamp" });
  assert.equal((await find("luis")).candidates[0]?.fix.ref, a.ref);
  assert.equal((await find("chipo")).candidates.length, 0);
  await later(db, 14);
  await answerFollowup(db, await followupOf(db, b.repairId), { held: true, by: "technician" });
  assert.deepEqual(await decide(db, memory, { fixId: a.fixId, approver: "luis", approve: true }), { problem: "own_fix" });
  await answerFollowup(db, await followupOf(db, a.repairId), { held: true, by: "customer" });
  assert.ok("fix" in (await decide(db, memory, { fixId: a.fixId, approver: "luis", approve: true })));
});

test("saving the same job twice counts once, and nobody can close another person's job", async () => {
  const { db, memory } = await bench();
  await openJob(db, "job1", "amara");
  await openJob(db, "job2", "luis");
  const one = await logRepair(db, memory, repair({ jobId: "job1" }));
  const again = await logRepair(db, memory, repair({ jobId: "job1", fixId: one.fixId }));
  assert.equal(again.repairId, one.repairId);
  await logRepair(db, memory, repair({ jobId: "job2" }));
  await logRepair(db, memory, repair({ jobId: "made-up" }));
  assert.deepEqual((await db.query("SELECT status FROM job ORDER BY id")).map((r) => r.status), ["repaired", "open"]);
  assert.equal((await db.query("SELECT 1 FROM repair")).length, 3);
});

test("a fix merged while its advice was on screen still gets the new repair", async () => {
  const { db, memory } = await bench();
  const a = await logRepair(db, memory, repair());
  const b = await logRepair(db, memory, repair({ technicianId: "luis", cause: "Cracked solder at the port", steps: "Resolder the port pads" }));
  const c = await logRepair(db, memory, repair({ technicianId: "chipo", cause: "Board joint under the socket", steps: "Heat the joints again and add solder" }));
  assert.ok((await mergeFix(db, c.fixId, b.fixId)).ok);
  assert.ok((await mergeFix(db, b.fixId, a.fixId)).ok);
  assert.equal((await getFix(db, c.fixId))!.retiredInto, a.fixId);
  assert.equal((await logRepair(db, memory, repair({ technicianId: "luis", fixId: b.fixId }))).fixId, a.fixId);
});

test("saying no to a fix sticks after the demo clock goes back", async () => {
  const { db, memory } = await bench();
  const a = await logRepair(db, memory, repair());
  await later(db, 14);
  await answerFollowup(db, await followupOf(db, a.repairId), { held: true, by: "customer" });
  await setSimulatedDays(db, 0);
  assert.equal((await proposals(db, "luis")).length, 1);
  await decide(db, memory, { fixId: a.fixId, approver: "luis", approve: false });
  assert.equal((await proposals(db, "luis")).length, 0);
});

test("a phone number is removed in any digits, and lists of readings are kept", () => {
  assert.equal(scrub("اتصل على ٠٨٠٣١٢٣٤٥٦٧"), "اتصل على [removed]");
  assert.equal(scrub("फोन ०९८७६५४३२१०"), "फोन [removed]");
  assert.equal(scrub("Call 0803 123 4567 or +234 803 123 4567"), "Call [removed] or [removed]");
  assert.equal(scrub("Ask at 555-1234 first", { phone: "5551234" }), "Ask at [removed] first");
  assert.equal(scrub("Readings were 12.6 13.8 14.4 V"), "Readings were 12.6 13.8 14.4 V");
  assert.equal(scrub("Cells at 3.72 4.18 3.95 4.02 V"), "Cells at 3.72 4.18 3.95 4.02 V");
});

test("customer details typed as the model never reach memory", async () => {
  const { db, memory } = await bench();
  await logRepair(db, memory, repair({ brand: "Grace", model: "Phiri 08031234567", customer: { name: "Grace Phiri", phone: "" } }));
  const saved = JSON.stringify(await db.query("SELECT body FROM local_memory"));
  assert.doesNotMatch(saved, /Grace|Phiri|0803/);
});

test("danger split between two answers still ends the session", async () => {
  const { db, memory } = await bench();
  const first = await ask(db, memory, rulesReasoner, { technicianId: "amara", jobId: null, said: "battery", category: "solar_lamp", model: "" });
  assert.equal(first.kind, "question");
  const next = await ask(db, memory, rulesReasoner, { technicianId: "amara", jobId: first.jobId, said: "leaking", category: "solar_lamp", model: "" });
  assert.equal(next.kind, "stop");
});

test("the list of common faults follows the device repaired and keeps private causes private", async () => {
  const { db, memory } = await bench();
  const a = await logRepair(db, memory, repair());
  for (let i = 0; i < 3; i++) await logRepair(db, memory, repair({ fixId: a.fixId, brand: "Sun", model: "King" }));
  const seen = await clusters(db, "amara");
  assert.deepEqual(seen.map((c) => [c.device, c.repairs]), [["Sun King", 3]]);
  assert.deepEqual(await clusters(db, "luis"), []);
});

test("a cost is read the way people write it", () => {
  for (const [typed, cost] of [["2.5", 2.5], ["2,50", 2.5], ["1,500", 1500], ["1.500", 1500], ["1,500.50", 1500.5], ["1.500,50", 1500.5], ["$12", 12], ["US$ 3.20", 3.2], ["15 000", 15000], ["0.125", 0.125], ["١٢٫٥", 12.5], ["१५", 15], ["0", 0]] as const) {
    assert.equal(readCost(typed), cost, typed);
  }
  for (const typed of ["", "free", "-5", "2-3", "99999999999"]) assert.equal(readCost(typed), null, typed);
});

test("steps may mention solder and burnt pads, but not a hurt battery", () => {
  for (const s of ["Took out the swollen battery and fitted a new one", "Replace the bulging cell", "The battery was leaking, so I changed it", "Se cambió la batería hinchada", "Retirer la batterie gonflée"]) assert.equal(handlesHurtBattery(s), true, s);
  for (const s of ["Melt fresh solder onto the pads, then reconnect the battery", "Clean the burnt contacts and test for 12 V", "Check that the battery is not swollen, then refit it", "Clean both battery terminals and tighten them"]) assert.equal(handlesHurtBattery(s), false, s);
});

test("with Meko out of reach, a search says so and a repair is still saved", async () => {
  const { db, memory } = await bench();
  const down = new MekoMemory(async () => { throw new MemoryError("unreachable", "down"); }, "");
  const reply = await ask(db, down, rulesReasoner, { technicianId: "amara", jobId: null, said: "lamp will not charge from its panel", category: "solar_lamp", model: "" });
  assert.ok(reply.kind === "advice" && reply.trace.error === "unreachable" && reply.fixes.length === 0);
  const saved = await logRepair(db, down, repair({ jobId: reply.jobId }));
  assert.equal(saved.savedToMemory, false);
  assert.equal((await sweep(db, async () => memory)).saved, 1);
});
