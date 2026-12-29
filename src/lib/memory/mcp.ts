import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport, StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { RateLimiter } from "./limiter";
import { MemoryError, type Hit, type Memory, type SearchResult } from "./types";

export const MEKO_URL = "https://mcp.mekodata.ai/mcp";
const USER_AGENT = "secondknock/0.1";
const AGENT_ID = "secondknock";

type Json = Record<string, unknown>;
/** Someone is standing at the bench while these run, so they give up sooner. */
const AT_THE_BENCH = new Set(["conversation_create", "context_search"]);
const BENCH_WAIT = 15_000;
export type CallTool = (name: string, args: Json) => Promise<unknown>;

/**
 * Meko reports a failed call as `{"error", "detail"}` with isError false, so a reply has to be
 * read before it can be trusted. Without this a failed search would look like "nothing found".
 */
export function readReply(raw: unknown): Json {
  const result = raw as { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
  let body: unknown = result.structuredContent;
  if (!body) {
    const text = result.content?.find((c) => c.type === "text")?.text ?? "";
    try {
      body = JSON.parse(text);
    } catch {
      throw new MemoryError(result.isError ? "tool_error" : "bad_reply", text.slice(0, 300));
    }
  }
  if (!body || typeof body !== "object") throw new MemoryError("bad_reply", String(body).slice(0, 300));
  let json = body as Json;
  // Some MCP servers wrap structured output in {"result": ...}.
  if (Object.keys(json).length === 1 && json.result) {
    json = (typeof json.result === "string" ? JSON.parse(json.result) : json.result) as Json;
  }
  if (typeof json.error === "string") throw new MemoryError(json.error, String(json.detail ?? json.metric_name ?? ""));
  if (result.isError) throw new MemoryError("tool_error", JSON.stringify(json).slice(0, 300));
  return json;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const clamp = (n: number): number => Math.min(1, Math.max(0, n));

/** context_search keeps its sources in separate buckets. A null bucket was not searched. */
export function readContextSearch(json: Json): SearchResult {
  const buckets = (json.results ?? json) as Json;
  const memory = buckets.memory as Json[] | null | undefined;
  const knowledge = buckets.knowledge_base as Json[] | null | undefined;
  const conversation = buckets.conversation as { hits?: Json[] } | null | undefined;
  const hits: Hit[] = [];
  for (const m of memory ?? []) {
    hits.push({
      source: "own",
      id: String(m.id),
      text: String(m.memory ?? m.data ?? ""),
      relevance: clamp(num(m.raw_similarity_score) ?? num(m.score) ?? 0),
    });
  }
  for (const k of knowledge ?? []) {
    const meta = (k.metadata_filters ?? {}) as Json;
    const promoted = meta.source === "memory" || Boolean(meta.memory_id);
    hits.push({
      source: promoted ? "shared" : "manual",
      id: String(meta.memory_id ?? k.id),
      text: String(k.chunk_text ?? ""),
      relevance: clamp(num(k.rerank_score) ?? 1 - (num(k.distance) ?? 1)),
    });
  }
  for (const c of conversation?.hits ?? []) {
    hits.push({
      source: "conversation",
      id: String(c.message_id),
      text: String(c.content ?? ""),
      relevance: clamp(1 - (num(c.distance) ?? 1)),
    });
  }
  return {
    hits,
    status: {
      memory: memory ? "searched" : "failed",
      knowledge: knowledge ? "searched" : "failed",
      conversation: conversation ? "searched" : "failed",
    },
  };
}

export class MekoMemory implements Memory {
  readonly kind = "meko" as const;
  /** Set from results/meko-raw.json. See "How Meko scores" in docs/EVALUATION.md. */
  readonly scale = { ask: 20, floor: 0.5, words: 0.5, english: true };

  constructor(
    private readonly call: CallTool,
    private readonly datapackId: string,
    private readonly shutdown: () => Promise<void> = async () => {},
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private async tool(name: string, args: Json): Promise<Json> {
    return readReply(await this.call(name, { ...args, agent_id: AGENT_ID, datapack_id: this.datapackId }));
  }

  async conversationCreate({ sessionId, title }: { sessionId: string; title: string }) {
    const r = await this.tool("conversation_create", { session_id: sessionId, title });
    const id = r.id ?? r.conversation_id;
    if (typeof id !== "string") throw new MemoryError("bad_reply", "conversation_create returned no id");
    return id;
  }

  async conversationAddMessage(m: Parameters<Memory["conversationAddMessage"]>[0]) {
    await this.tool("conversation_add_message", {
      conversation_id: m.conversationId,
      input: m.input,
      output: m.output,
      reasoning: m.reasoning,
      plan: m.plan,
      seed: m.seed,
    });
  }

  async contextSearch({ conversationId, query, limit, only }: Parameters<Memory["contextSearch"]>[0]) {
    return readContextSearch(await this.tool("context_search", { conversation_id: conversationId, query, limit, ...(only && { force_source: only }) }));
  }

  async memoryAdd({ conversationId, text, metadata }: Parameters<Memory["memoryAdd"]>[0]) {
    const r = await this.tool("memory_add", {
      conversation_id: conversationId,
      text,
      metadata: JSON.stringify(metadata),
    });
    const id = (r.results as Json[] | undefined)?.[0]?.id;
    if (typeof id !== "string") throw new MemoryError("bad_reply", "memory_add returned no id");
    return id;
  }

  async memoryRemove({ conversationId, memoryId }: Parameters<Memory["memoryRemove"]>[0]) {
    await this.tool("memory_delete_by_id", { conversation_id: conversationId, memory_id: memoryId });
  }

  async memoryPromote({ conversationId, memoryId }: Parameters<Memory["memoryPromote"]>[0]) {
    const r = await this.tool("memory_promote", { conversation_id: conversationId, memory_ids: [memoryId] });
    const done = [...((r.inserted_ids as string[]) ?? []), ...((r.updated_ids as string[]) ?? [])];
    if (done.length > 0) return "promoted" as const;
    if (((r.not_found_ids as string[]) ?? []).length > 0) return "not_found" as const;
    throw new MemoryError("bad_reply", "memory_promote reported nothing promoted");
  }

  async uploadManual({ conversationId, filename, body, replaces }: Parameters<Memory["uploadManual"]>[0]) {
    const old = replaces ? await this.manualIds(conversationId, replaces, replaces) : [];
    const bytes = Buffer.from(body, "utf8");
    const offer = await this.tool("knowledgebase_upload_document", {
      conversation_id: conversationId,
      filename,
      size: bytes.length,
      content_hash: createHash("sha256").update(bytes).digest("hex"),
      content_head_base64: bytes.subarray(0, 3072).toString("base64"),
    });
    if (offer.already_uploaded) return;
    const url = String(offer.url ?? "");
    if (!url.startsWith("https://")) throw new MemoryError("bad_reply", "upload link is not https");
    const form = new FormData();
    for (const [k, v] of Object.entries((offer.fields as Record<string, string>) ?? {})) form.append(k, v);
    form.append("file", new Blob([bytes], { type: "text/markdown" }), filename); // S3 needs the file last
    const res = await this.fetcher(url, { method: "POST", body: form });
    if (!res.ok) throw new MemoryError("upload_failed", `${filename}: HTTP ${res.status}`);
    await this.dropDocuments(conversationId, old);
  }

  async removeManual({ conversationId, ref, title }: Parameters<Memory["removeManual"]>[0]) {
    await this.dropDocuments(conversationId, await this.manualIds(conversationId, ref, title));
  }

  private async manualIds(conversationId: string, ref: string, title: string): Promise<string[]> {
    // Uploading doesn't say what the document's id will be. Only a search result does.
    const r = await this.tool("context_search", { conversation_id: conversationId, query: ref === title ? title : `${title} (${ref})`, limit: 20, force_source: "knowledge_base" });
    const found = ((r.results ?? r) as Json).knowledge_base as Json[] | null | undefined;
    return [...new Set((found ?? []).filter((k) => String(k.chunk_text).includes(ref) && k.document_id).map((k) => String(k.document_id)))];
  }

  private async dropDocuments(conversationId: string, ids: string[]) {
    for (const id of ids) await this.call("knowledgebase_delete_document", { document_id: id, conversation_id: conversationId, datapack_id: this.datapackId }).then(readReply);
  }

  async artifactPut(a: Parameters<Memory["artifactPut"]>[0]) {
    const r = await this.tool("artifact_put", {
      conversation_id: a.conversationId,
      filename: a.filename,
      content_type: a.contentType,
      content_base64: Buffer.from(a.body, "utf8").toString("base64"),
    });
    return String(r.content_hash);
  }

  async trackTokenUsage(u: Parameters<Memory["trackTokenUsage"]>[0]) {
    // This tool takes no agent_id, so it skips the shared arguments.
    readReply(
      await this.call("track_token_usage", {
        conversation_id: u.conversationId,
        name: u.name,
        model: u.model,
        input_tokens: u.inputTokens,
        output_tokens: u.outputTokens,
        total_tokens: u.inputTokens + u.outputTokens,
        datapack_id: this.datapackId,
      }),
    );
  }

  close() {
    return this.shutdown();
  }
}

const BUSY = new Set([502, 503, 504]);
const ONLY_READS = new Set(["context_search", "datapack_search", "datapack_describe", "memory_search"]);

export async function connectMeko(opts: { apiKey: string; datapackId: string; url?: string }): Promise<{
  memory: MekoMemory;
  client: Client;
  /** Calls a tool while keeping to Meko's request limit. Scripts use this for what the app never does. */
  call: CallTool;
}> {
  const connect = async () => {
    const fresh = new Client({ name: "secondknock", version: "0.1.0" });
    const transport = new StreamableHTTPClientTransport(new URL(opts.url ?? MEKO_URL), {
      requestInit: { headers: { Authorization: `Bearer ${opts.apiKey}`, "User-Agent": USER_AGENT } },
    });
    await fresh.connect(transport, { timeout: BENCH_WAIT });
    return fresh;
  };
  let live = connect();
  const client = await live;
  const limiter = new RateLimiter();
  const send = async (using: Promise<Client>, name: string, args: Json) => {
    await limiter.take();
    return (await using).callTool({ name, arguments: args }, undefined, { timeout: AT_THE_BENCH.has(name) ? BENCH_WAIT : 30_000 });
  };
  const call: CallTool = async (name, args) => {
    const using = live;
    try {
      return await send(using, name, args);
    } catch (err) {
      // The server in front of Meko is sometimes busy for a moment. Asking a question twice does no harm.
      if (err instanceof StreamableHTTPError && BUSY.has(err.code ?? 0) && ONLY_READS.has(name)) {
        await new Promise((r) => setTimeout(r, 400));
        return send(using, name, args);
      }
      // 404 means the server has forgotten this session, so it did nothing. Start another and ask again.
      if (!(err instanceof StreamableHTTPError && err.code === 404)) throw err;
      if (live === using) live = connect();
      live.catch(() => {});
      return send(live, name, args);
    }
  };
  return { memory: new MekoMemory(call, opts.datapackId, async () => (await live).close()), client, call };
}
