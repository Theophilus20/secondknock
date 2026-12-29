import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { DAY } from "./clock";
import type { Db } from "./db";
import { getFix, memoryText } from "./fixes";
import { newId } from "./ids";
import type { Memory } from "./memory/types";
import type { Category } from "./safety";
import { SAMPLE_REFS } from "./seed-refs";
import { SAMPLE_WORDS } from "./seed-words";
import { FOLLOWUP_DAYS, settle } from "./trust";

interface Sample {
  by: string;
  device: [brand: string, model: string, category: Category];
  symptom: string;
  cause: string;
  steps: string;
  parts: string;
  cost: number | null;
  held: number;
  failed: number;
  approvedBy?: string;
  /** Days since a repair that has no answer yet. */
  waiting?: number[];
}

/** Made-up people and repairs, marked as sample data wherever they appear. */
export const SAMPLE_PEOPLE = [
  { id: "sample_amara", name: "Amara" },
  { id: "sample_luis", name: "Luis" },
  { id: "sample_chipo", name: "Chipo" },
];
const [AMARA, LUIS, CHIPO] = SAMPLE_PEOPLE.map((p) => p.id) as [string, string, string];

const SAMPLES: Sample[] = [
  {
    by: AMARA, device: ["d.light", "S30", "solar_lamp"], held: 9, failed: 2, approvedBy: LUIS, waiting: [6],
    symptom: "Lamp does not charge from its panel, even in full sun",
    cause: "Charging port pads cracked away from the board",
    steps: "Check for 5 to 6 V at the panel plug. Replace the charging port, resolder all of its pads and tug the plug gently to test",
    parts: "Charging port", cost: 2.4,
  },
  {
    by: LUIS, device: ["d.light", "S30", "solar_lamp"], held: 1, failed: 5,
    symptom: "Lamp will not charge in the sun",
    cause: "Dirt in the charging port",
    steps: "Clean the charging port contacts with a dry brush",
    parts: "", cost: 0,
  },
  {
    by: CHIPO, device: ["d.light", "S30", "solar_lamp"], held: 2, failed: 0, waiting: [15],
    symptom: "Lamp goes off after an hour, even after a full day of charging",
    cause: "Worn lithium cell that drops below 3 V under load",
    steps: "Measure the cell with the lamp on. If it falls below 3 V, fit a new cell of the same type and capacity",
    parts: "Lithium cell, same type and capacity", cost: 3.1,
  },
  {
    by: LUIS, device: ["Sun King", "Home 60", "solar_kit"], held: 5, failed: 1, approvedBy: CHIPO,
    symptom: "Battery light stays red after a sunny day, lamps go off early",
    cause: "Corroded panel cable connector",
    steps: "Measure the voltage at both ends of the panel cable. Cut out the corroded end and fit a sealed connector",
    parts: "Sealed connector", cost: 1.8,
  },
  {
    by: AMARA, device: ["Luminous", "Zelio 1100", "inverter"], held: 4, failed: 0, approvedBy: CHIPO, waiting: [16, 3],
    symptom: "Inverter beeps and shuts down as soon as a fridge or kettle starts",
    cause: "Loose, corroded battery terminals",
    steps: "Clean both battery terminals, fit new cable lugs, tighten them and check the voltage under load",
    parts: "Two cable lugs", cost: 2,
  },
  {
    by: CHIPO, device: ["Tecno", "Spark 8", "phone"], held: 6, failed: 0, approvedBy: AMARA,
    symptom: "Phone charges only when the cable is held at an angle",
    cause: "Packed lint at the back of the charging port",
    steps: "Switch the phone off. Lift the lint out with a wooden pick, then check that the plug clicks in",
    parts: "", cost: 0,
  },
];

/**
 * Adds the sample people and repairs. `share` also moves approved ones into shared memory, which
 * Meko can't undo, so the command line asks for it separately.
 */
export async function seedSample(db: Db, memory: Memory, opts: { share: boolean }): Promise<{ fixes: number }> {
  const already = await db.query("SELECT id FROM technician WHERE is_sample LIMIT 1");
  if (already.length > 0) return { fixes: 0 };
  await uploadManuals(memory);
  const today = Date.now();
  const ago = (days: number) => new Date(today - days * DAY);
  for (const p of SAMPLE_PEOPLE) {
    // No code matches this hash, so sample people can only be used through the demo buttons.
    await db.query("INSERT INTO technician (id, name, code_hash, is_sample, created_at) VALUES ($1, $2, '', true, $3)", [p.id, p.name, ago(120)]);
  }
  for (const [n, s] of SAMPLES.entries()) {
    const id = newId("fix");
    const created = ago(90 - n * 3);
    await db.tx(async (tx) => {
      const [brand, model, category] = s.device;
      await tx.query(
        "INSERT INTO device (id, brand, model, category) VALUES ($1, $2, $3, $4) ON CONFLICT (brand, model, category) DO NOTHING",
        [newId("dev"), brand, model, category],
      );
      await tx.query(
        `INSERT INTO fix (id, ref, device_id, symptom, cause, steps, parts, cost, logged_by, is_sample, created_at, translations)
         SELECT $1, $2, d.id, $6, $7, $8, $9, $10, $11, true, $12, $13 FROM device d WHERE d.brand = $3 AND d.model = $4 AND d.category = $5`,
        [id, SAMPLE_REFS[n], brand, model, category, s.symptom, s.cause, s.steps, s.parts, s.cost, s.by, created, JSON.stringify(SAMPLE_WORDS[n])],
      );
      const answered = s.held + s.failed;
      const people = SAMPLE_PEOPLE.map((p) => p.id);
      for (let i = 0; i < answered + (s.waiting?.length ?? 0); i++) {
        const done = i < answered;
        const logged = done ? ago(88 - n * 3 - i * 4) : ago(s.waiting![i - answered]!);
        const due = new Date(logged.getTime() + FOLLOWUP_DAYS * DAY);
        const held = i >= s.failed; // the comebacks came first
        const repair = newId("rep");
        const who = done ? people[(people.indexOf(s.by) + i) % people.length]! : AMARA;
        await tx.query(
          "INSERT INTO repair (id, fix_id, technician_id, cost, is_sample, logged_at) VALUES ($1, $2, $3, $4, true, $5)",
          [repair, id, who, s.cost, logged],
        );
        await tx.query(
          "INSERT INTO followup (id, fix_id, repair_id, due_at, answered_at, held, answered_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [newId("fol"), id, repair, due, done ? due : null, done ? held : null, done ? "customer" : null],
        );
      }
    });
    const fix = (await getFix(db, id))!;
    const conversationId = await memory.conversationCreate({ sessionId: `fix-${id}`, title: `Fix ${fix.ref}` });
    const memoryId = await memory.memoryAdd({ conversationId, text: memoryText(fix), metadata: { ref: fix.ref, category: fix.category } });
    let shared = false;
    if (s.approvedBy && opts.share) {
      shared = (await memory.memoryPromote({ conversationId, memoryId })) === "promoted";
      if (shared) {
        await db.query("INSERT INTO approval (id, fix_id, approver, decision, decided_at) VALUES ($1, $2, $3, 'approve', $4)", [
          newId("app"), id, s.approvedBy, ago(40),
        ]);
      }
    }
    await db.query("UPDATE fix SET memory_id = $2, shared = $3, state = $4 WHERE id = $1", [
      id, memoryId, shared, settle("unproven", fix.record, shared),
    ]);
  }
  return { fixes: SAMPLES.length };
}

/**
 * Puts the sample fixes in Meko for a public demo, whose own database is filled separately. They stay private
 * notes, which can be deleted, unless `share` moves the approved ones into shared memory for good. The site
 * finds them either way, because its database says which are shared. A fix that is already there is left alone.
 */
export async function seedMekoForDemo(meko: Memory, opts: { share: boolean }): Promise<{ added: number; shared: number }> {
  let added = 0, shared = 0;
  const conversationId = await meko.conversationCreate({ sessionId: "public-demo-samples", title: "Sample fixes" });
  for (const [n, s] of SAMPLES.entries()) {
    const ref = SAMPLE_REFS[n]!;
    const [brand, model, category] = s.device;
    const text = memoryText({ ref, brand, model, category, symptom: s.symptom, cause: s.cause, steps: s.steps, parts: s.parts });
    const found = (await meko.contextSearch({ conversationId, query: text, limit: 20 })).hits.filter((h) => h.text.includes(ref));
    const share = opts.share && Boolean(s.approvedBy);
    if (found.some((h) => h.source === "shared") || (found.length > 0 && !share)) continue;
    const memoryId = found.find((h) => h.source === "own")?.id ?? (await meko.memoryAdd({ conversationId, text, metadata: { ref, category } }));
    if (found.length === 0) added++;
    if (share && (await meko.memoryPromote({ conversationId, memoryId })) === "promoted") shared++;
  }
  return { added, shared };
}

/** `replace` takes the version uploaded before out first, or a search would find both. */
export async function uploadManuals(memory: Memory, replace = false): Promise<number> {
  const dir = path.join(process.cwd(), "data", "manuals");
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  const conversationId = await memory.conversationCreate({ sessionId: "manuals", title: "Repair manuals" });
  for (const filename of files) {
    const body = readFileSync(path.join(dir, filename), "utf8");
    const title = /^# (.+)$/m.exec(body)![1]!;
    await memory.uploadManual({ conversationId, filename, body, ...(replace && { replaces: title }) });
  }
  return files.length;
}
