import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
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

const sealingKey = (secret: string, purpose: string) => createHmac("sha256", secret).update(`seal\n${purpose}`).digest();

/** Locks a text so that only this app, with the same secret, can read it again. */
export function seal(secret: string, purpose: string, text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealingKey(secret, purpose), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function open(secret: string, purpose: string, sealed: string): string | null {
  const [iv, tag, body] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  if (iv?.length !== 12 || tag?.length !== 16 || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", sealingKey(secret, purpose), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null;
  }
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
