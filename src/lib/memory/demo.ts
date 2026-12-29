import type { Db } from "../db";
import { SAMPLE_REFS } from "../seed-refs";
import type { LocalMemory } from "./local";
import { MemoryError, type Memory } from "./types";

/**
 * The memory behind a demo that anyone on the internet can use.
 *
 * Visitors search the real Meko and their notes are saved there, but two things about Meko shape this.
 * A shared fix can't be taken back, so what a visitor shares is only shared on this site. And the free
 * allowance never refills, so Meko is asked a set number of times a day. After that, or when Meko is
 * down, the search runs on this site's own copy of the same notes, and the trace says so.
 */
const PER_DAY = 20;
const IN_ALL = 300;
/** The nightly job has a minute to take notes back out, and Meko allows about one call a second. */
const MOST_NOTES = 40;
/** A visitor shouldn't wait long for Meko when the copy can answer. */
const WAIT = 9_000;

const limit = (name: string, usual: number) => {
  const set = Number(process.env[name] || usual);
  return Number.isFinite(set) ? set : usual;
};
const today = () => new Date().toISOString().slice(0, 10);

/** Counts one search, unless today's or the whole demo's are used up. */
async function takeOne(db: Db): Promise<boolean> {
  const rows = await db.query(
    `INSERT INTO demo_ask (day, n) SELECT $1::text, 1 WHERE $2::int > 0 AND (SELECT COALESCE(sum(n), 0) FROM demo_ask) < $3::int
     ON CONFLICT (day) DO UPDATE SET n = demo_ask.n + 1 WHERE demo_ask.n < $2::int RETURNING n`,
    [today(), limit("DEMO_MEKO_PER_DAY", PER_DAY), limit("DEMO_MEKO_IN_ALL", IN_ALL)],
  );
  return rows.length > 0;
}

const store = globalThis as typeof globalThis & { __secondknockDemoTalk?: Promise<string> };
/** Meko files everything under a conversation. The demo has one, and no visitor's words are kept in it. */
export function demoTalk(meko: Memory): Promise<string> {
  store.__secondknockDemoTalk ??= meko.conversationCreate({ sessionId: "public-demo", title: "Public demo" }).catch((err) => {
    store.__secondknockDemoTalk = undefined;
    throw err;
  });
  return store.__secondknockDemoTalk;
}

export class DemoMemory implements Memory {
  readonly kind = "meko" as const;
  readonly scale;

  constructor(
    private readonly db: Db,
    private readonly copy: LocalMemory,
    /** Opened only when it is needed, so a page that doesn't search never waits for Meko. */
    private readonly open: () => Promise<Memory>,
  ) {
    this.scale = copy.scale;
  }

  /** Meko first, then the copy. Only the copy while it holds something Meko doesn't. */
  async places(): Promise<Memory[]> {
    const missing = await this.db.query(
      `SELECT 1 FROM local_memory m WHERE m.bucket IN ('memory', 'promoted') AND substring(m.body from 2 for 9) <> ALL($1::text[])
         AND NOT EXISTS (SELECT 1 FROM demo_note d WHERE d.local_id = m.id) LIMIT 1`,
      [SAMPLE_REFS],
    );
    if (missing.length > 0) return [this.copy];
    let meko: Memory;
    try {
      meko = await soon(this.open());
    } catch {
      return [this.copy];
    }
    const { db } = this;
    const counted: Memory = Object.create(meko, {
      contextSearch: {
        value: async (input: Parameters<Memory["contextSearch"]>[0]) => {
          const conversationId = await soon(demoTalk(meko));
          if (!(await takeOne(db))) throw new MemoryError("demo_allowance_used", "");
          return soon(meko.contextSearch({ ...input, conversationId }));
        },
      },
    });
    return [counted, this.copy];
  }

  async memoryAdd(note: Parameters<Memory["memoryAdd"]>[0]): Promise<string> {
    const id = await this.copy.memoryAdd(note);
    try {
      const kept = await this.db.query<{ n: string | number }>("SELECT count(*) AS n FROM demo_note");
      if (Number(kept[0]!.n) >= MOST_NOTES) return id;
      const meko = await soon(this.open());
      const conversationId = await soon(demoTalk(meko));
      const there = await meko.memoryAdd({ ...note, conversationId });
      await this.db.query("INSERT INTO demo_note (id, local_id, conversation_id) VALUES ($1, $2, $3)", [there, id, conversationId]);
    } catch (err) {
      console.error("A visitor's note was not saved in Meko:", err instanceof Error ? err.message : err);
    }
    return id;
  }

  // Never passed on to Meko.
  memoryPromote: Memory["memoryPromote"] = (m) => this.copy.memoryPromote(m);
  conversationCreate: Memory["conversationCreate"] = (c) => this.copy.conversationCreate(c);
  conversationAddMessage: Memory["conversationAddMessage"] = (m) => this.copy.conversationAddMessage(m);
  contextSearch: Memory["contextSearch"] = (s) => this.copy.contextSearch(s);
  memoryRemove: Memory["memoryRemove"] = (m) => this.copy.memoryRemove(m);
  uploadManual: Memory["uploadManual"] = (m) => this.copy.uploadManual(m);
  removeManual: Memory["removeManual"] = (m) => this.copy.removeManual(m);
  artifactPut: Memory["artifactPut"] = (a) => this.copy.artifactPut(a);
  async trackTokenUsage() {}
  async close() {}
}

function soon<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new MemoryError("slow", "Meko took too long")), WAIT); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Takes visitors' notes back out of Meko. One that won't go is tried again the next night. */
export async function takeBackNotes(db: Db, meko: Memory): Promise<number> {
  const notes = await db.query<{ id: string; conversation_id: string }>("SELECT id, conversation_id FROM demo_note");
  const gone = await Promise.all(notes.map(async (n) => {
    try {
      await meko.memoryRemove({ conversationId: n.conversation_id, memoryId: n.id });
    } catch (err) {
      if (!(err instanceof MemoryError && /not_?found/i.test(err.message))) {
        console.error("A visitor's note is still in Meko:", err instanceof Error ? err.message : err);
        return false;
      }
    }
    await db.query("DELETE FROM demo_note WHERE id = $1", [n.id]);
    return true;
  }));
  return gone.filter(Boolean).length;
}
