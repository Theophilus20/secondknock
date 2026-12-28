import assert from "node:assert/strict";
import { after, test } from "node:test";
import { bench as runBench, rulesReasoner, type BenchReply } from "../src/lib/agents/bench";
import { mergeFix, proposals, sweep } from "../src/lib/agents/foreman";
import { appSecret, checkCode, hashCode, knockToken, readKnockToken } from "../src/lib/crypto";
import { answerFollowup, decide, getFix, listFixes, memoryText } from "../src/lib/fixes";
import { KINDS, SYMPTOMS } from "../src/lib/devices";
import { settle } from "../src/lib/trust";
import { seedSample, uploadManuals } from "../src/lib/seed";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);

const ask = { jobId: null, category: "solar_lamp" as const, model: "S30" };
const advice = (r: BenchReply) => {
  assert.equal(r.kind, "advice");
  return r as Extract<BenchReply, { kind: "advice" }>;
};

test("the demo story: a popular fix fails, a better one is proven, the next technician gets it", async () => {
  const { db, memory } = await bench();
  const fault = "Lamp will not charge from its panel";

  // Technician A logs the popular fix. It is private and unproven.
  const popular = await logRepair(db, memory, repair({ cause: "Dirty charging port", steps: "Clean the charging port contacts with a brush", parts: "" }));
  let reply = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "luis", said: fault }));
  assert.equal(reply.fixes.length, 0, "another technician doesn't get an unproven fix");
  assert.equal(reply.trace.rejected.find((x) => x.ref === popular.ref)?.reason, "someone_elses_unproven");
  assert.equal(reply.trace.rejected.find((x) => x.ref === popular.ref)?.text, "", "and can't read it in the trace either");

  const unlike = advice(await runBench(db, memory, rulesReasoner, { technicianId: "luis", jobId: null, category: "inverter", model: "", said: `${fault} and keeps beeping` }));
  assert.equal(unlike.trace.rejected.find((x) => x.ref === popular.ref)?.reason, "other_device");
  assert.equal(unlike.trace.rejected.find((x) => x.ref === popular.ref)?.text, "", "nor when it was turned down for another reason");

  // It comes back after a week.
  await later(db, 7);
  const failed = await answerFollowup(db, await followupOf(db, popular.repairId), { held: false, by: "customer" });
  assert.ok("fix" in failed && failed.fix.state === "failed");

  // A better repair lasts, and someone else approves it.
  const better = await logRepair(db, memory, repair());
  assert.deepEqual(await decide(db, memory, { fixId: better.fixId, approver: "luis", approve: true }), { problem: "no_followup" });
  const early = await answerFollowup(db, await followupOf(db, better.repairId), { held: true, by: "customer" });
  assert.deepEqual(early, { problem: "too_early" });
  await later(db, 14);
  const held = await answerFollowup(db, await followupOf(db, better.repairId), { held: true, by: "customer" });
  assert.ok("fix" in held && held.fix.state === "unproven", "held, but not proven until a person approves");
  assert.deepEqual(await decide(db, memory, { fixId: better.fixId, approver: "amara", approve: true }), { problem: "own_fix" });
  const shared = await decide(db, memory, { fixId: better.fixId, approver: "luis", approve: true });
  assert.ok("fix" in shared && shared.fix.state === "proven" && shared.fix.shared);

  // Technician B, new job, other words.
  reply = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "chipo", said: "Left it in the sun all day but the battery never takes a charge" }));
  assert.equal(reply.lead, "shared");
  assert.equal(reply.fixes[0]?.ref, better.ref);
  assert.deepEqual(reply.fixes[0]?.record, { held: 1, failed: 0 });
  assert.ok(reply.avoid.some((f) => f.ref === popular.ref), "the failed fix is shown as a warning");
  assert.ok(!reply.fixes.some((f) => f.ref === popular.ref), "and never as advice");
});

test("a shared fix that starts failing drops, even though its memory stays shared", async () => {
  const { db, memory } = await bench();
  const first = await logRepair(db, memory, repair());
  await later(db, 14);
  await answerFollowup(db, await followupOf(db, first.repairId), { held: true, by: "customer" });
  await decide(db, memory, { fixId: first.fixId, approver: "luis", approve: true });

  const again = await logRepair(db, memory, repair({ technicianId: "luis", fixId: first.fixId }));
  assert.equal(again.fixId, first.fixId);
  await answerFollowup(db, await followupOf(db, again.repairId), { held: false, by: "customer" });

  const fix = await getFix(db, first.fixId);
  assert.equal(fix?.state, "failed");
  assert.equal(fix?.shared, true);
  const reply = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "chipo", said: "lamp will not charge" }));
  assert.equal(reply.fixes.length, 0);
  assert.equal(reply.avoid[0]?.ref, first.ref);
});

test("a follow-up can be answered only once", async () => {
  const { db, memory } = await bench();
  const r = await logRepair(db, memory, repair());
  const id = await followupOf(db, r.repairId);
  await later(db, 14);
  const [a, b] = await Promise.all([
    answerFollowup(db, id, { held: true, by: "customer" }),
    answerFollowup(db, id, { held: false, by: "technician" }),
  ]);
  assert.equal([a, b].filter((x) => "fix" in x).length, 1);
});

test("customer details stay in the private table", async () => {
  const { db, memory } = await bench();
  await logRepair(db, memory, repair({
    symptom: "Grace Phiri says it won't charge, call 0971234567",
    customer: { name: "Grace Phiri", phone: "0971234567" },
  }));
  const stored = await db.query<{ body: string }>("SELECT body FROM local_memory");
  assert.ok(stored.length > 0);
  for (const s of stored) assert.doesNotMatch(s.body, /grace|phiri|0971234567/i);
  const fixes = await db.query<{ symptom: string }>("SELECT symptom FROM fix");
  assert.doesNotMatch(fixes[0]!.symptom, /grace|0971234567/i);
});

test("a rejected fix waits for a new follow-up, and duplicates add up", async () => {
  const { db, memory } = await bench();
  const one = await logRepair(db, memory, repair());
  await later(db, 1);
  const two = await logRepair(db, memory, repair({ technicianId: "luis", cause: "Port broken off the board", steps: "Fit a new charging port and resolder the pads" }));
  assert.notEqual(one.fixId, two.fixId);
  await later(db, 14);
  for (const r of [one, two]) await answerFollowup(db, await followupOf(db, r.repairId), { held: true, by: "customer" });

  let list = await proposals(db, "chipo");
  assert.equal(list.find((p) => p.fix.id === two.fixId)?.duplicateOf?.id, one.fixId);
  assert.equal((await mergeFix(db, two.fixId, one.fixId)).ok, true);
  assert.deepEqual((await getFix(db, one.fixId))?.record, { held: 2, failed: 0 });
  const found = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "amara", said: "Port broken off the board, lamp will not charge" }));
  assert.deepEqual(found.fixes.map((f) => f.ref), [one.ref], "the merged fix's notes lead to the one that kept the record");

  await decide(db, memory, { fixId: one.fixId, approver: "chipo", approve: false });
  list = await proposals(db, "chipo");
  assert.equal(list.length, 0);
});

test("a repair logged while memory is down is saved by the next sweep", async () => {
  const { db, memory } = await bench();
  const down = Object.assign(Object.create(memory) as typeof memory, {
    memoryAdd: async () => { throw new Error("offline"); },
    contextSearch: async () => { throw new Error("offline"); },
  });
  const r = await logRepair(db, down, repair());
  assert.equal(r.savedToMemory, false);
  const reply = advice(await runBench(db, down, rulesReasoner, { ...ask, technicianId: "amara", said: "lamp will not charge" }));
  assert.equal(reply.trace.error, "unreachable", "a failed search is not reported as nothing found");
  assert.equal((await sweep(db, async () => memory)).saved, 1);
  assert.ok((await getFix(db, r.fixId))?.memoryId);
});

test("a known fix is found by the words of every customer who had the fault", async () => {
  const { db, memory } = await bench();
  const first = await logRepair(db, memory, repair());
  const other = "Kids dropped it and since then the plug falls straight out";
  const again = await logRepair(db, memory, repair({ symptom: other }));
  assert.equal(again.fixId, first.fixId, "one fix, one record");
  await logRepair(db, memory, repair({ symptom: other }));
  const notes = await db.query<{ body: string }>("SELECT body FROM local_memory WHERE bucket = 'memory'");
  assert.equal(notes.length, 2, "each wording is kept once");
  const reply = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "amara", said: "it was dropped and the plug falls out" }));
  assert.deepEqual(reply.fixes.map((f) => f.ref), [first.ref]);
});

test("a guide for another kind of device is never offered", async () => {
  const { db, memory } = await bench();
  await uploadManuals(memory);
  for (const category of ["inverter", "solar_kit", "phone", "solar_lamp"] as const) {
    const reply = advice(await runBench(db, memory, rulesReasoner, { technicianId: "amara", jobId: null, category, model: "", said: "battery gets hot, charge lasts ten minutes and the light goes off" }));
    assert.ok(reply.manuals.length > 0, category);
    for (const m of reply.manuals) assert.doesNotMatch(`${m.title} ${m.body} ${m.source}`, /\[\w+|Section:|Source:/, "the marks are for sorting, not for reading");
    const name = { inverter: "Small inverter", solar_kit: "Solar home", phone: "Phone", solar_lamp: "Small solar lamp" }[category];
    assert.ok(reply.manuals[0]!.source.toLowerCase().startsWith(name.toLowerCase()), `${category}: ${reply.manuals.map((m) => m.source)}`);
    assert.ok(!reply.manuals.some((m) => /victron|luminous/i.test(m.source) !== (category === "inverter") && m.url), `${category}: ${reply.manuals.map((m) => m.source)}`);
  }
});

test("the memory text carries the reference and no names", async () => {
  const { db, memory } = await bench();
  const r = await logRepair(db, memory, repair());
  const text = memoryText((await getFix(db, r.fixId))!);
  assert.ok(text.startsWith(`[${r.ref}] Solar lamp, d.light S30.`));
  assert.doesNotMatch(text, /amara/i);
});

test("sample data is labelled, consistent with its records, and has no working code", async () => {
  const { db, memory } = await bench();
  await db.query("DELETE FROM technician");
  assert.ok((await seedSample(db, memory, { share: true })).fixes > 0);
  assert.equal((await seedSample(db, memory, { share: true })).fixes, 0, "running it twice adds nothing");
  const fixes = await listFixes(db);
  for (const f of fixes) {
    assert.ok(f.isSample);
    assert.equal(f.state, settle(f.state, f.record, f.shared));
    assert.ok(f.state !== "proven" || f.record.held > 0);
  }
  assert.deepEqual([...new Set(fixes.map((f) => f.state))].sort(), ["failed", "proven", "unproven"]);
  const people = await db.query<{ code_hash: string }>("SELECT code_hash FROM technician");
  for (const p of people) assert.equal(await checkCode("", p.code_hash), false);
  const reply = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "sample_chipo", said: "lamp does not charge from its panel" }));
  assert.equal(reply.lead, "shared");
  assert.deepEqual(reply.fixes[0]?.record, { held: 9, failed: 2 });
  assert.equal(reply.avoid.length, 1, "the brush-clean fix is shown as a warning");
});

test("codes and follow-up links can't be forged", async () => {
  const { db } = await bench();
  const hash = await hashCode("482913");
  assert.equal(await checkCode("482913", hash), true);
  assert.equal(await checkCode("482914", hash), false);
  const token = await knockToken(db, "fol_1");
  assert.equal(await readKnockToken(db, token), "fol_1");
  assert.equal(await readKnockToken(db, token.replace("fol_1", "fol_2")), null);
  assert.equal(await readKnockToken(db, "fol_1.x"), null);
  assert.equal((await appSecret(db)).length, 64);
});

test("a fault told in any language finds the fix logged in English", async () => {
  const { db, memory } = await bench();
  await seedSample(db, memory, { share: true });
  const said = {
    en: "The lamp will not charge from the panel", es: "La lámpara no carga con el panel solar", fr: "La lampe ne charge plus avec le panneau solaire",
    pt: "A lâmpada não carrega com o painel solar", sw: "Taa haichaji kwa paneli ya sola", ar: "المصباح لا يشحن من اللوح الشمسي", hi: "सोलर लैंप पैनल से चार्ज नहीं होता",
  };
  for (const [lang, text] of Object.entries(said)) {
    const reply = advice(await runBench(db, memory, rulesReasoner, { technicianId: "sample_chipo", jobId: null, category: "solar_lamp", model: "d.light S30", said: text }));
    assert.equal(reply.fixes[0]?.state, "proven", lang);
    assert.match(reply.fixes[0]!.cause, /port pads cracked/, lang);
  }
});

test("every symptom on the list leads to the right fix or the right page of the guide", async () => {
  const { db, memory } = await bench();
  await seedSample(db, memory, { share: true });
  const want: Record<string, RegExp> = {
    "solar_lamp sym.nocharge": /port pads cracked/, "solar_lamp sym.early": /runs for a short time/, "solar_lamp sym.dead": /does not switch on/,
    "solar_lamp sym.dim": /flickers or is dim/, "solar_lamp sym.flicker": /flickers or is dim/,
    "solar_kit sym.nosun": /Panel gives no charge/, "solar_kit sym.lamps_early": /panel cable connector/, "solar_kit sym.one_lamp": /One lamp stays off/, "solar_kit sym.usb": /USB port does not charge/,
    "inverter sym.load": /battery terminals/, "inverter sym.dead": /Completely dead/, "inverter sym.overheat": /Overheats and stops/, "inverter sym.short": /Beeps and shuts down/,
    "phone sym.angle": /lint/, "phone sym.nocharge": /lint/, "phone sym.drain": /Shuts down with charge left/, "phone sym.sound": /earpiece/, "phone sym.dead": /^$/,
  };
  // Twice over, because the first round leaves conversations behind and none of them may answer the second.
  for (const round of [1, 2]) {
    for (const k of KINDS) for (const s of SYMPTOMS[k]) {
      const reply = advice(await runBench(db, memory, rulesReasoner, { technicianId: "sample_luis", jobId: null, category: k, model: "", said: s.query }));
      const top = reply.lead === "shared" || reply.lead === "own" ? reply.fixes[0]!.cause : reply.lead === "manual" ? reply.manuals[0]!.title : reply.conversations.join();
      assert.match(top, want[`${k} ${s.key}`]!, `round ${round}, ${k}: ${s.query} (${reply.lead})`);
    }
  }
});

test("another technician's unproven fix doesn't leak through a past conversation", async () => {
  const { db, memory } = await bench();
  const mine = await logRepair(db, memory, repair({ cause: "Secret cause", steps: "A step only its author may read" }));
  const said = "Lamp will not charge from its panel";
  const own = advice(await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "amara", said }));
  assert.equal(own.fixes[0]?.ref, mine.ref, "its author is offered it, and the conversation is saved");
  const other = await runBench(db, memory, rulesReasoner, { ...ask, technicianId: "luis", said });
  assert.ok(!JSON.stringify(other).includes("only its author"), "someone else sees none of its text");
});
