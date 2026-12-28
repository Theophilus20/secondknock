import { DAY, setSimulatedDays, simulatedDays } from "../src/lib/clock";
import { openLocal, openPostgres, type Db } from "../src/lib/db";
import { logRepair, type RepairInput } from "../src/lib/fixes";
import { LocalMemory } from "../src/lib/memory/local";

let shared: Promise<{ db: Db; memory: LocalMemory }> | undefined;

/**
 * One database per test file, emptied for each test. Starting a new one is the slow part.
 * TEST_DATABASE_URL runs the same tests on a real Postgres. Everything in that database is deleted.
 */
const testUrl = process.env.TEST_DATABASE_URL;
export async function bench(): Promise<{ db: Db; memory: LocalMemory }> {
  shared ??= (testUrl ? openPostgres(testUrl) : openLocal()).then(async (db) => ({ db, memory: await LocalMemory.open(db) }));
  const { db, memory } = await shared;
  const tables = await db.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  await db.query(`TRUNCATE ${tables.map((t) => t.tablename).join(", ")} CASCADE`);
  for (const [id, name] of [["amara", "Amara"], ["luis", "Luis"], ["chipo", "Chipo"]]) {
    await db.query("INSERT INTO technician (id, name, code_hash, created_at) VALUES ($1, $2, 'x', $3)", [id, name, new Date()]);
  }
  return { db, memory };
}

export const closeBench = async () => void (await shared)?.db.close();

export const later = async (db: Db, days: number) => setSimulatedDays(db, (await simulatedDays(db)) + days);

export function repair(over: Partial<RepairInput> = {}): RepairInput {
  return {
    technicianId: "amara",
    jobId: null,
    category: "solar_lamp",
    brand: "d.light",
    model: "S30",
    symptom: "Lamp will not charge from its panel",
    cause: "Charging port cracked away from the board",
    steps: "Replace the charging port and resolder all pads",
    parts: "Charging port",
    cost: 2.5,
    ...over,
  };
}

export async function followupOf(db: Db, repairId: string): Promise<string> {
  return (await db.query<{ id: string }>("SELECT id FROM followup WHERE repair_id = $1", [repairId]))[0]!.id;
}

export { DAY, logRepair };
