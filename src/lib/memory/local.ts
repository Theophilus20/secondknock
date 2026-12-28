import { createHash, randomUUID } from "node:crypto";
import type { Db } from "../db";
import { DEVICE_MARK } from "../safety";
import { terms } from "./lexicon";
import type { Hit, Memory, SearchResult } from "./types";

/**
 * A stand-in for Meko, so the app and tests run without an account. It copies the behaviour that
 * matters here (private memories, one-way promotion, separate buckets) but searches by words, not
 * by meaning. The app says on screen whenever this is in use.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS local_memory (
  id               text PRIMARY KEY,
  bucket           text NOT NULL,
  conversation_id  text,
  body             text NOT NULL,
  account          text NOT NULL DEFAULT ''
);
ALTER TABLE local_memory ADD COLUMN IF NOT EXISTS account text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS local_conversation (session_id text PRIMARY KEY, id text NOT NULL);
CREATE TABLE IF NOT EXISTS local_artifact (hash text PRIMARY KEY, filename text NOT NULL, body text NOT NULL);
`;

type Bucket = "memory" | "promoted" | "manual" | "conversation";
interface Doc {
  id: string;
  bucket: Bucket;
  conversation_id: string | null;
  body: string;
}

const SOURCE: Record<Bucket, Hit["source"]> = {
  memory: "own",
  promoted: "shared",
  manual: "manual",
  conversation: "conversation",
};

export function rankDocs(query: string, docs: Doc[], limit: number): Hit[] {
  const q = terms(query);
  if (q.size === 0) return [];
  // The device label on a saved conversation is ours, not something the technician said, so it is not matched.
  const bags = docs.map((d) => terms(d.bucket === "conversation" ? d.body.replace(DEVICE_MARK, "") : d.body));
  const seen = new Map<string, number>();
  for (const bag of bags) for (const t of bag) seen.set(t, (seen.get(t) ?? 0) + 1);
  // A word no document uses says little about which one is right, so it counts for little.
  const weight = (t: string) => (seen.has(t) ? Math.log(1 + (docs.length + 1) / (seen.get(t)! + 0.5)) : 0.25);
  let total = 0;
  for (const t of q) total += weight(t);
  const hits = docs.map((d, i) => {
    let shared = 0;
    for (const t of q) if (bags[i]!.has(t)) shared += weight(t);
    return { source: SOURCE[d.bucket], id: d.id, text: d.body, relevance: total ? shared / total : 0 };
  });
  const perSource = new Map<string, number>();
  return hits
    .filter((h) => h.relevance > 0.08)
    .sort((a, b) => b.relevance - a.relevance)
    .filter((h) => {
      const n = (perSource.get(h.source) ?? 0) + 1;
      perSource.set(h.source, n);
      return n <= limit;
    });
}

export class LocalMemory implements Memory {
  readonly kind = "local" as const;
  readonly scale = { ask: 10, floor: 0.3, words: 0, english: false };
  private constructor(private readonly db: Db, private readonly account: string) {}

  /** Like Meko, a private note belongs to one account. The workshop's own is the empty name. */
  static async open(db: Db, account = ""): Promise<LocalMemory> {
    for (const statement of SCHEMA.split(";")) if (statement.trim()) await db.query(statement);
    return new LocalMemory(db, account);
  }

  async conversationCreate({ sessionId }: { sessionId: string }) {
    const id = randomUUID().replaceAll("-", "");
    await this.db.query(
      "INSERT INTO local_conversation (session_id, id) VALUES ($1, $2) ON CONFLICT (session_id) DO NOTHING",
      [sessionId, id],
    );
    const rows = await this.db.query<{ id: string }>("SELECT id FROM local_conversation WHERE session_id = $1", [sessionId]);
    return rows[0]!.id;
  }

  async conversationAddMessage(m: Parameters<Memory["conversationAddMessage"]>[0]) {
    const id = createHash("sha256").update(`${m.conversationId}:${m.seed}`).digest("hex").slice(0, 32);
    await this.insert(id, "conversation", m.conversationId, `${m.input}\n${m.output}`);
  }

  async contextSearch({ conversationId, query, limit, only }: Parameters<Memory["contextSearch"]>[0]): Promise<SearchResult> {
    // Like Meko, the caller's own conversation is left out of conversation results.
    const docs = await this.db.query<Doc>(
      `SELECT id, bucket, conversation_id, body FROM local_memory
       WHERE NOT (bucket = 'conversation' AND conversation_id = $1) AND (bucket <> 'memory' OR account = $2) AND bucket = ANY($3::text[])`,
      [conversationId, this.account, only === "memory" ? ["memory"] : only ? ["manual", "promoted"] : ["memory", "manual", "promoted", "conversation"]],
    );
    const asked = (place?: typeof only) => (!only || only === place ? "searched" as const : "failed" as const);
    return { hits: rankDocs(query, docs, limit), status: { memory: asked("memory"), knowledge: asked("knowledge_base"), conversation: asked() } };
  }

  async memoryAdd({ conversationId, text }: Parameters<Memory["memoryAdd"]>[0]) {
    const id = randomUUID();
    await this.insert(id, "memory", conversationId, text);
    return id;
  }

  async memoryRemove({ memoryId }: Parameters<Memory["memoryRemove"]>[0]) {
    await this.db.query("DELETE FROM local_memory WHERE id = $1 AND bucket = 'memory' AND account = $2", [memoryId, this.account]);
  }

  async memoryPromote({ memoryId }: Parameters<Memory["memoryPromote"]>[0]) {
    const rows = await this.db.query(
      "UPDATE local_memory SET bucket = 'promoted' WHERE id = $1 AND bucket = 'memory' RETURNING id",
      [memoryId],
    );
    return rows.length > 0 ? ("promoted" as const) : ("not_found" as const);
  }

  async uploadManual({ conversationId, filename, body, replaces }: Parameters<Memory["uploadManual"]>[0]) {
    if (replaces) await this.removeManual({ conversationId, ref: replaces, title: replaces });
    const title = /^# (.+)$/m.exec(body)?.[1] ?? filename;
    const sections = body.split(/^## /m).slice(1);
    for (const [i, section] of sections.entries()) {
      const id = createHash("sha256").update(`${filename}:${i}`).digest("hex").slice(0, 32);
      await this.insert(id, "manual", null, `Section: ${title} > ${section.trim()}`);
    }
  }

  async removeManual({ ref }: Parameters<Memory["removeManual"]>[0]) {
    await this.db.query("DELETE FROM local_memory WHERE bucket = 'manual' AND position($1 IN body) > 0", [ref]);
  }

  async artifactPut(a: Parameters<Memory["artifactPut"]>[0]) {
    const hash = createHash("sha256").update(a.body).digest("hex");
    await this.db.query(
      "INSERT INTO local_artifact (hash, filename, body) VALUES ($1, $2, $3) ON CONFLICT (hash) DO NOTHING",
      [hash, a.filename, a.body],
    );
    return hash;
  }

  async trackTokenUsage() {}
  async close() {}

  private async insert(id: string, bucket: Bucket, conversationId: string | null, body: string) {
    await this.db.query(
      "INSERT INTO local_memory (id, bucket, conversation_id, body, account) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING",
      [id, bucket, conversationId, body, this.account],
    );
  }
}
