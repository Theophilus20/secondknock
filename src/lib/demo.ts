import type { Db } from "./db";
import { usesMeko } from "./memory";
import { LocalMemory } from "./memory/local";
import { seedSample } from "./seed";

/**
 * A demo on the internet: a hosted database, sample people anyone can sign in as, and no Meko key.
 * With Meko nothing is seeded or cleared by itself, because sharing there can't be undone.
 */
export const isPublicDemo = (db: Db) => db.kind === "postgres" && process.env.SECONDKNOCK_DEMO === "1" && !usesMeko();

/** Two requests can both be the first one. The second waits here and then finds the work done. */
const ONE_AT_A_TIME = "SELECT pg_advisory_xact_lock(727274)";

/** Puts the sample people and repairs in an empty database. */
export async function fillWithSample(db: Db): Promise<boolean> {
  return db.tx(async (tx) => {
    await tx.query(ONE_AT_A_TIME);
    const rows = await tx.query<{ n: string | number }>("SELECT count(*) AS n FROM technician");
    if (Number(rows[0]!.n) > 0) return false;
    await seedSample(tx, await LocalMemory.open(tx), { share: true });
    return true;
  });
}

const OURS = "technician, device, fix, customer, job, repair, followup, approval, trace, model_usage, meko_key, manual, photo, wording, signin_try, setting, local_memory, local_conversation, local_artifact";

/** Clears what visitors typed and starts the sample afresh. Never where a real technician has an account. */
export async function resetDemo(db: Db): Promise<boolean> {
  if (!isPublicDemo(db)) return false;
  return db.tx(async (tx) => {
    await tx.query(ONE_AT_A_TIME);
    const real = await tx.query("SELECT id FROM technician WHERE NOT is_sample LIMIT 1");
    if (real.length > 0) return false;
    const memory = await LocalMemory.open(tx); // makes its tables if this is the first run
    await tx.query(`TRUNCATE ${OURS}`);
    await seedSample(tx, memory, { share: true });
    return true;
  });
}
