import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Db } from "../src/lib/db";
import { fillWithSample, resetDemo } from "../src/lib/demo";
import { bench, closeBench, logRepair, repair } from "./helpers";

after(closeBench);
const count = async (db: Db, table: string) => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`))[0]!.n);

test("a public demo fills itself once, and clears what visitors typed without touching a real workspace", async () => {
  const { db, memory } = await bench();
  await db.query("DELETE FROM technician");
  const as = (kind: Db["kind"]): Db => Object.assign(Object.create(db) as Db, { kind });
  const hosted = as("postgres");
  process.env.SECONDKNOCK_DEMO = "1";
  delete process.env.MEKO_API_KEY;

  assert.deepEqual((await Promise.all([fillWithSample(db), fillWithSample(db)])).sort(), [false, true], "two first visitors, one sample");
  const [people, fixes, notes] = [await count(db, "technician"), await count(db, "fix"), await count(db, "local_memory")];
  assert.ok(people > 0 && fixes > 0 && notes > 0);

  await logRepair(db, memory, repair({ technicianId: "sample_kofi", cause: "Something a visitor typed", customer: { name: "Visitor", phone: "" } }));
  assert.equal(await resetDemo(as("local")), false, "a copy on somebody's own computer is left alone");
  assert.equal(await count(db, "fix"), fixes + 1);
  assert.equal(await resetDemo(hosted), true);
  assert.deepEqual([await count(db, "technician"), await count(db, "fix"), await count(db, "local_memory"), await count(db, "customer")], [people, fixes, notes, 0]);

  assert.equal(await fillWithSample(hosted), false, "up to date");
  await db.query("INSERT INTO technician (id, name, code_hash, is_sample, created_at) VALUES ('sample_former', 'Former', '', true, $1)", [new Date()]);
  assert.equal(await fillWithSample(db), false, "a copy on somebody's own computer is left alone");
  assert.equal(await fillWithSample(hosted), true, "a sample person an older version had");
  assert.deepEqual([await count(db, "technician"), await count(db, "fix")], [people, fixes]);

  await db.query("INSERT INTO technician (id, name, code_hash, created_at) VALUES ('grace', 'Grace', 'x', $1)", [new Date()]);
  assert.equal(await resetDemo(hosted), false, "somebody works here");
  delete process.env.SECONDKNOCK_DEMO;
  await db.query("DELETE FROM technician WHERE id = 'grace'");
  assert.equal(await resetDemo(hosted), false, "not a demo");
});
