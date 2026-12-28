import type { Db } from "./db";
import { en, isKey, type Dict, type Key, type Lang } from "./i18n";
import { newId } from "./ids";
import { DICTS } from "./lang";

/** Corrections to our own translations, from people who read the language. Two of them have to agree. */

export interface Suggestion {
  id: string;
  key: Key;
  body: string;
  by: string;
  mine: boolean;
}

export type WordingProblem = "word.blanks" | "word.same" | "word.missing" | "word.gone" | "word.own";

const LONGEST = 1500;
const blanks = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

export async function suggest(db: Db, input: { lang: Lang; key: string; body: string; by: string }): Promise<WordingProblem | null> {
  const body = input.body.replace(/\s+/g, " ").trim();
  if (!isKey(input.key) || input.lang === "en" || !body || body.length > LONGEST) return "word.missing";
  // A follow-up message without its link, or a count without its number, is worse than a clumsy sentence.
  if (blanks(body).join() !== blanks(en[input.key]).join()) return "word.blanks";
  if (body === (await wordsFor(db, input.lang))[input.key]) return "word.same";
  await db.tx(async (tx) => {
    // One open suggestion each: a second one replaces the first.
    await tx.query("DELETE FROM wording WHERE lang = $1 AND key = $2 AND said_by = $3 AND agreed_by IS NULL", [input.lang, input.key, input.by]);
    await tx.query("INSERT INTO wording (id, lang, key, body, said_by, created_at) VALUES ($1, $2, $3, $4, $5, $6)", [newId("wor"), input.lang, input.key, body, input.by, new Date()]);
  });
  return null;
}

/** Agreeing puts it in use. The person who wrote it can take it back, but not agree to it. */
export async function settleWording(db: Db, input: { id: string; by: string; agree: boolean }): Promise<WordingProblem | null> {
  const rows = await db.query<{ said_by: string }>("SELECT said_by FROM wording WHERE id = $1 AND agreed_by IS NULL AND NOT dropped", [input.id]);
  if (!rows[0]) return "word.gone";
  if (input.agree && rows[0].said_by === input.by) return "word.own";
  const open = "WHERE id = $1 AND agreed_by IS NULL AND NOT dropped RETURNING id";
  const done = input.agree
    ? await db.query(`UPDATE wording SET agreed_by = $2, created_at = $3 ${open}`, [input.id, input.by, new Date()])
    : await db.query(`UPDATE wording SET dropped = true ${open}`, [input.id]);
  kept.clear();
  return done[0] ? null : "word.gone";
}

export async function openSuggestions(db: Db, lang: Lang, viewerId: string): Promise<Suggestion[]> {
  const rows = await db.query<{ id: string; key: string; body: string; name: string; said_by: string }>(
    `SELECT w.id, w.key, w.body, t.name, w.said_by FROM wording w JOIN technician t ON t.id = w.said_by
     WHERE w.lang = $1 AND w.agreed_by IS NULL AND NOT w.dropped ORDER BY w.created_at`, [lang]);
  return rows.filter((r) => isKey(r.key)).map((r) => ({ id: r.id, key: r.key as Key, body: r.body, by: r.name, mine: r.said_by === viewerId }));
}

const kept = new Map<Lang, { at: number; dict: Dict }>();
const FRESH_MS = 30_000;

/** Our wording with every agreed correction in place. Read on each page, so it is kept for a moment. */
export async function wordsFor(db: Db, lang: Lang): Promise<Dict> {
  if (lang === "en") return DICTS.en;
  const hit = kept.get(lang);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.dict;
  const rows = await db.query<{ key: string; body: string }>("SELECT key, body FROM wording WHERE lang = $1 AND agreed_by IS NOT NULL ORDER BY created_at", [lang]);
  const agreed = rows.filter((r) => isKey(r.key) && blanks(r.body).join() === blanks(en[r.key]).join());
  const dict = agreed.length ? ({ ...DICTS[lang], ...Object.fromEntries(agreed.map((r) => [r.key, r.body])) } as Dict) : DICTS[lang];
  kept.set(lang, { at: Date.now(), dict });
  return dict;
}
