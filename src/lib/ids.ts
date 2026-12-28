import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O or U

export function code(length: number): string {
  let out = "";
  for (const b of randomBytes(length)) out += ALPHABET[b & 31];
  return out;
}

export function newId(prefix: string): string {
  return `${prefix}_${code(16).toLowerCase()}`;
}

export function newRef(): string {
  return `SK-${code(6)}`;
}

/**
 * Every fix carries its reference inside the memory text. Promotion can give a memory a new id,
 * but the text survives, so this is what joins a search result back to its record in Postgres.
 */
const REF = /\bSK-[0-9A-HJKMNP-TV-Z]{6}\b/;

export function findRef(text: string): string | null {
  return REF.exec(text)?.[0] ?? null;
}
