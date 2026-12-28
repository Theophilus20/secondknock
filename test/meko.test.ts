import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { connectMeko, MekoMemory, readContextSearch, readReply } from "../src/lib/memory/mcp";
import { MemoryError } from "../src/lib/memory/types";

/** Reply shapes follow the handlers in yugabyte/meko, src/meko/internal/mcp and internal/wire. */
const text = (body: unknown, isError = false) => ({ isError, content: [{ type: "text", text: JSON.stringify(body) }] });

test("an error reply is an error, even though Meko sends isError false", () => {
  assert.throws(() => readReply(text({ error: "free_tier_limit_reached", metric_name: "context_searches" })), (e) => {
    assert.ok(e instanceof MemoryError && e.isQuota);
    return true;
  });
  assert.throws(() => readReply({ content: [{ type: "text", text: "Error: metadata must be a valid JSON string." }] }), /bad_reply/);
  assert.deepEqual(readReply(text({ results: [] })), { results: [] });
  assert.deepEqual(readReply({ structuredContent: { result: JSON.stringify({ results: [1] }) } }), { results: [1] });
});

test("a promoted memory is told apart from a manual, and a null bucket from an empty one", () => {
  const out = readContextSearch({
    results: {
      memory: [{ id: "m1", memory: "[SK-AAAAAA] mine", score: 0.9, raw_similarity_score: 0.61 }],
      knowledge_base: [
        { id: "k1", chunk_text: "[SK-BBBBBB] shared", distance: 0.3, match_type: "hybrid", rerank_score: 0.88, metadata_filters: { source: "memory", memory_id: "m0" } },
        { id: "k2", chunk_text: "Check the port", distance: 0.4, match_type: "semantic", metadata_filters: {} },
      ],
      conversation: null,
    },
    token_savings: { total_tokens: 10 },
  });
  assert.deepEqual(out.hits.map((h) => [h.source, h.id, h.relevance]), [["own", "m1", 0.61], ["shared", "m0", 0.88], ["manual", "k2", 0.6]]);
  assert.deepEqual(out.status, { memory: "searched", knowledge: "searched", conversation: "failed" });
});

test("calls send the argument names the server reads", async () => {
  const calls: [string, Record<string, unknown>][] = [];
  const replies: Record<string, unknown> = {
    conversation_create: { id: "c1" },
    memory_add: { results: [{ id: "m1", memory: "x", event: "ADD" }] },
    memory_promote: { inserted_ids: ["m1"], updated_ids: [], not_found_ids: [] },
    knowledgebase_upload_document: { url: "https://bucket.example/", fields: { key: "a" }, key: "a", already_uploaded: false },
    track_token_usage: { status: "ok" },
  };
  const posted: string[] = [];
  const meko = new MekoMemory(
    async (name, args) => (calls.push([name, args]), text(replies[name])),
    "dp1",
    undefined,
    (async (url: string) => (posted.push(url), new Response(null, { status: 204 }))) as unknown as typeof fetch,
  );
  assert.equal(await meko.conversationCreate({ sessionId: "job_1", title: "t" }), "c1");
  assert.equal(await meko.memoryAdd({ conversationId: "c1", text: "x", metadata: { ref: "SK-AAAAAA" } }), "m1");
  assert.equal(await meko.memoryPromote({ conversationId: "c1", memoryId: "m1" }), "promoted");
  await meko.uploadManual({ conversationId: "c1", filename: "a.md", body: "# A" });
  await meko.trackTokenUsage({ conversationId: "c1", name: "bench", model: "m", inputTokens: 3, outputTokens: 4 });

  const args = Object.fromEntries(calls);
  assert.deepEqual(args.memory_add, { conversation_id: "c1", text: "x", metadata: '{"ref":"SK-AAAAAA"}', agent_id: "secondknock", datapack_id: "dp1" });
  assert.deepEqual(args.memory_promote?.memory_ids, ["m1"]);
  assert.equal(args.knowledgebase_upload_document?.size, 3);
  assert.equal(args.track_token_usage?.total_tokens, 7);
  assert.ok(!("agent_id" in args.track_token_usage!));
  assert.deepEqual(posted, ["https://bucket.example/"]);
});

test("a promotion Meko can't find is reported, not assumed", async () => {
  const meko = new MekoMemory(async () => text({ inserted_ids: [], updated_ids: [], not_found_ids: ["m1"] }), "dp1");
  assert.equal(await meko.memoryPromote({ conversationId: "c", memoryId: "m1" }), "not_found");
});

test("when Meko forgets the connection, the call is made again on a new one", async () => {
  let session = 0;
  const calls: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const m = body ? (JSON.parse(body) as { id?: number; method: string }) : { method: req.method! };
      const reply = (result: unknown, headers = {}) => res.writeHead(200, { "content-type": "application/json", ...headers }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
      if (m.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } }, { "mcp-session-id": `s${++session}` });
      if (m.method !== "tools/call") return void res.writeHead(req.method === "GET" ? 405 : 202).end();
      calls.push(String(req.headers["mcp-session-id"]));
      if (req.headers["mcp-session-id"] !== `s${session}` || calls.length === 2) return void res.writeHead(404).end();
      reply({ content: [], structuredContent: { id: "abc" } });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  const { memory } = await connectMeko({ apiKey: "k", datapackId: "d", url: `http://127.0.0.1:${port}/mcp` });
  try {
    assert.equal(await memory.conversationCreate({ sessionId: "a", title: "t" }), "abc");
    assert.equal(await memory.conversationCreate({ sessionId: "b", title: "t" }), "abc");
    assert.deepEqual(calls, ["s1", "s1", "s2"]);
  } finally {
    await memory.close();
    server.closeAllConnections();
    server.close();
  }
});
