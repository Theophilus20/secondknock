/** npm run add-technician -- "Grace"   Prints a six-digit code once. Only its hash is kept. */
import { randomInt } from "node:crypto";
import { hashCode } from "../src/lib/crypto";
import { newId } from "../src/lib/ids";
import { open } from "./setup";

const name = process.argv.slice(2).join(" ").trim();
if (!name || name.length > 80) {
  console.error('Give a name: npm run add-technician -- "Grace"');
  process.exit(1);
}
const { db, memory } = await open();
const taken = await db.query("SELECT 1 FROM technician WHERE lower(name) = lower($1) AND NOT is_sample", [name]);
if (taken.length > 0) {
  console.error(`${name} is already there. Use a name that tells them apart.`);
  process.exitCode = 1;
} else {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.query("INSERT INTO technician (id, name, code_hash, created_at) VALUES ($1, $2, $3, $4)", [newId("tec"), name, await hashCode(code), new Date()]);
  console.log(`${name} can sign in with ${code}. This code is not shown again.`);
}
await memory.close();
await db.close();
