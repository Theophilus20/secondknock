import type { Db } from "./db";

export const DAY = 86_400_000;

/** Simulated days are for demos only. The app shows a banner whenever this isn't zero. */
export async function simulatedDays(db: Db): Promise<number> {
  const rows = await db.query<{ value: string }>("SELECT value FROM setting WHERE key = 'simulated_days'");
  const n = Number(rows[0]?.value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export async function setSimulatedDays(db: Db, days: number): Promise<void> {
  await db.query(
    `INSERT INTO setting (key, value) VALUES ('simulated_days', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [String(days)],
  );
}

export async function now(db: Db): Promise<Date> {
  return new Date(Date.now() + (await simulatedDays(db)) * DAY);
}
