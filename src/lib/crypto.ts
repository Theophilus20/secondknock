import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Db } from "./db";

const derive = promisify(scrypt) as (secret: string, salt: string, length: number) => Promise<Buffer>;

export async function hashCode(code: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(code, salt, 32)).toString("hex")}`;
}

export async function checkCode(code: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = await derive(code, salt, 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function sign(secret: string, purpose: string, value: string): string {
  return createHmac("sha256", secret).update(`${purpose}\n${value}`).digest("base64url");
}

export function verify(secret: string, purpose: string, value: string, signature: string): boolean {
  const expected = Buffer.from(sign(secret, purpose, value));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Signs sessions and follow-up links. Must be set in production; made once and kept locally otherwise. */
export async function appSecret(db: Db): Promise<string> {
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv) {
    if (fromEnv.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
    return fromEnv;
  }
  if (db.kind === "postgres") throw new Error("Set SESSION_SECRET when using DATABASE_URL.");
  await db.query("INSERT INTO setting (key, value) VALUES ('local_secret', $1) ON CONFLICT (key) DO NOTHING", [
    randomBytes(32).toString("hex"),
  ]);
  const rows = await db.query<{ value: string }>("SELECT value FROM setting WHERE key = 'local_secret'");
  return rows[0]!.value;
}

/** A follow-up link carries its own signature, so nothing extra is stored and ids can't be guessed. */
export async function knockToken(db: Db, followupId: string): Promise<string> {
  return `${followupId}.${sign(await appSecret(db), "knock", followupId)}`;
}

export async function readKnockToken(db: Db, token: string): Promise<string | null> {
  const [id, signature] = token.split(".");
  if (!id || !signature) return null;
  return verify(await appSecret(db), "knock", id, signature) ? id : null;
}
