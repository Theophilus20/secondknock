/**
 * Adds the sample people, repairs and manuals.
 *
 *   npm run seed                 sample fixes stay private
 *   npm run seed -- --promote    approved ones also go into shared memory, which Meko can't undo
 *   npm run seed -- --manuals    only the manuals
 *   npm run seed -- --demo       only the sample fixes, in Meko, for a demo online. Kept private unless --share is added
 */
import { seedMekoForDemo, seedSample, uploadManuals } from "../src/lib/seed";
import { flag, open } from "./setup";

const { db, memory } = await open();
if (flag("demo")) {
  if (memory.kind !== "meko") throw new Error("Set MEKO_API_KEY and MEKO_DATAPACK_ID first.");
  const { added, shared } = await seedMekoForDemo(memory, { share: flag("share") });
  console.log(`Added ${added} sample fixes to Meko and shared ${shared}.`);
} else if (flag("manuals")) {
  console.log(`Uploaded ${await uploadManuals(memory, true)} manuals.`);
} else {
  const { fixes } = await seedSample(db, memory, { share: memory.kind === "local" || flag("promote") });
  console.log(fixes ? `Added ${fixes} sample fixes to ${memory.kind === "meko" ? "Meko" : "the local stand-in"}.` : "Sample data is already there.");
}
await memory.close();
await db.close();
