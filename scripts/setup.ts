/** Shared by the command-line scripts: reads .env and opens the same database and memory as the app. */
import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
const { getDb } = await import("../src/lib/db");
const { getMemory } = await import("../src/lib/memory");

export async function open() {
  try {
    const db = await getDb();
    return { db, memory: await getMemory() };
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    if (!process.env.DATABASE_URL) console.error("The local database opens for one program at a time. Stop npm run dev and try again.");
    process.exit(1);
  }
}
export const flag = (name: string) => process.argv.includes(`--${name}`);
