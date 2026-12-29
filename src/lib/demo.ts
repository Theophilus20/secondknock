import type { Db } from "./db";
import { takeBackNotes } from "./memory/demo";
import { LocalMemory } from "./memory/local";
import type { Memory } from "./memory/types";
import { SAMPLE_PEOPLE, seedSample } from "./seed";
import { SAMPLE_REFS } from "./seed-refs";

/**
 * A demo on the internet: a hosted database and sample people anyone can sign in as.
 * memory/demo.ts says what its visitors may do with Meko.
 */
export const isPublicDemo = (db: Db) => db.kind === "postgres" && process.env.SECONDKNOCK_DEMO === "1";

/** Two requests can both be the first one. The second waits here and then finds the work done. */
const ONE_AT_A_TIME = "SELECT pg_advisory_xact_lock(727274)";

/** Puts the sample people and repairs in an empty database. */
export async function fillWithSample(db: Db): Promise<boolean> {
  // A demo filled by an older version has references the notes in Meko don't know, or people who aren't in the sample any more.
  const old = await db.query(
    `SELECT 1 FROM fix WHERE is_sample AND NOT EXISTS (SELECT 1 FROM fix WHERE ref = $1)
     UNION ALL SELECT 1 FROM technician WHERE is_sample AND id <> ALL($2::text[]) LIMIT 1`,
    [SAMPLE_REFS[0], SAMPLE_PEOPLE.map((p) => p.id)],
  );
  if (old.length > 0 && isPublicDemo(db)) return resetDemo(db);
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
export async function resetDemo(db: Db, meko?: () => Promise<Memory>): Promise<boolean> {
  if (!isPublicDemo(db)) return false;
  const notes = await db.query("SELECT 1 FROM demo_note LIMIT 1");
  if (notes.length > 0 && meko) await takeBackNotes(db, await meko());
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
