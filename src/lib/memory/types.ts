export type Source = "shared" | "own" | "manual" | "conversation";

export interface Hit {
  source: Source;
  id: string;
  text: string;
  /** 0 to 1, comparable only within one source. */
  relevance: number;
}

export type BucketStatus = "searched" | "failed";

export interface SearchResult {
  hits: Hit[];
  /** A failed source is not the same as an empty one, and the trace says which it was. */
  status: { memory: BucketStatus; knowledge: BucketStatus; conversation: BucketStatus };
}

/**
 * How to read one memory's scores. Meko compares meanings, so even unrelated notes score 0.3 or so and
 * the right one rarely passes 0.6. Words shared with the fix are added to tell close scores apart.
 */
export interface Scale {
  /** How many hits to ask for. */
  ask: number;
  /** A fix scoring less than this is never offered. */
  floor: number;
  /** How much shared words add to a fix's score. */
  words: number;
  /** Set when the search knows English best, so a complaint in another language is put in English words too. */
  english: boolean;
}

/** The Meko features Secondknock uses. Method names follow the MCP tools they call. */
export interface Memory {
  kind: "meko" | "local";
  scale: Scale;
  /** Where to search, best first. The next one is asked when one fails. Without it, this memory is the only place. */
  places?(): Promise<Memory[]>;
  /** Set when this is one technician's own Meko account: the account everyone else's work goes through. */
  workshop?: Memory;
  conversationCreate(input: { sessionId: string; title: string }): Promise<string>;
  conversationAddMessage(input: {
    conversationId: string;
    input: string;
    output: string;
    reasoning: string;
    plan: string[];
    seed: string;
  }): Promise<void>;
  /** `only` asks one place: private notes, or shared fixes and guides. */
  contextSearch(input: { conversationId: string; query: string; limit: number; only?: "memory" | "knowledge_base" }): Promise<SearchResult>;
  memoryAdd(input: { conversationId: string; text: string; metadata: Record<string, string> }): Promise<string>;
  /** Takes back a private note. Shared ones can't be taken back. */
  memoryRemove(input: { conversationId: string; memoryId: string }): Promise<void>;
  /** One-way in Meko. Callers must have a person's approval first. */
  memoryPromote(input: { conversationId: string; memoryId: string }): Promise<"promoted" | "not_found">;
  /** `replaces` is the title of an older version, which goes only once the new one is in. */
  uploadManual(input: { conversationId: string; filename: string; body: string; replaces?: string }): Promise<void>;
  /** Removes the manual with this reference in its title. */
  removeManual(input: { conversationId: string; ref: string; title: string }): Promise<void>;
  artifactPut(input: {
    conversationId: string;
    filename: string;
    contentType: string;
    body: string;
  }): Promise<string>;
  trackTokenUsage(input: {
    conversationId: string;
    name: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }): Promise<void>;
  close(): Promise<void>;
}

export class MemoryError extends Error {
  constructor(
    readonly code: string,
    detail: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "MemoryError";
  }
  get isQuota(): boolean {
    return this.code === "free_tier_limit_reached";
  }
}
