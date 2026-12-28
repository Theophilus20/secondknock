import type { Memory, SearchResult } from "./types";

/**
 * One technician's own Meko account, with the workshop's beside it. Private work goes to their own.
 * What only the owner may do, sharing a fix and keeping the manuals, goes through the workshop's.
 */
export class OwnMemory implements Memory {
  readonly kind;
  readonly scale;
  constructor(private readonly own: Memory, readonly workshop: Memory) {
    this.kind = own.kind;
    this.scale = own.scale;
  }

  /** The workshop keeps every customer's wording for a shared fix, so its notes are searched as well. */
  async contextSearch(q: Parameters<Memory["contextSearch"]>[0]): Promise<SearchResult> {
    if (q.only === "knowledge_base") return this.workshop.contextSearch({ ...q, ...(await this.beside()) });
    const theirs = async (only?: "memory") => this.workshop.contextSearch({ ...q, ...(await this.beside()), only });
    const [mine, notes] = await Promise.allSettled([this.own.contextSearch(q), theirs("memory")]);
    if (mine.status === "rejected") {
      // Their key may have run out. Shared fixes and guides are still worth having, and the reply says part is missing.
      const rest = await theirs();
      return { hits: rest.hits, status: { ...rest.status, memory: "failed" } };
    }
    const found = notes.status === "fulfilled" ? notes.value.hits.filter((h) => h.source === "own") : [];
    const seen = new Set(mine.value.hits.map((h) => h.id));
    return {
      hits: [...mine.value.hits, ...found.filter((h) => !seen.has(h.id))],
      status: { ...mine.value.status, ...(notes.status === "rejected" && { memory: "failed" as const }) },
    };
  }

  /** A conversation belongs to the account that made it, so the workshop's work needs one of its own. */
  private beside = async () => ({ conversationId: await this.workshop.conversationCreate({ sessionId: "secondknock-workshop", title: "Workshop" }) });

  conversationCreate = (i: Parameters<Memory["conversationCreate"]>[0]) => this.own.conversationCreate(i);
  conversationAddMessage = (i: Parameters<Memory["conversationAddMessage"]>[0]) => this.own.conversationAddMessage(i);
  memoryAdd = (i: Parameters<Memory["memoryAdd"]>[0]) => this.own.memoryAdd(i);
  memoryRemove = (i: Parameters<Memory["memoryRemove"]>[0]) => this.own.memoryRemove(i);
  artifactPut = (i: Parameters<Memory["artifactPut"]>[0]) => this.own.artifactPut(i);
  trackTokenUsage = (i: Parameters<Memory["trackTokenUsage"]>[0]) => this.own.trackTokenUsage(i);
  memoryPromote = async (i: Parameters<Memory["memoryPromote"]>[0]) => this.workshop.memoryPromote({ ...i, ...(await this.beside()) });
  uploadManual = async (i: Parameters<Memory["uploadManual"]>[0]) => this.workshop.uploadManual({ ...i, ...(await this.beside()) });
  removeManual = async (i: Parameters<Memory["removeManual"]>[0]) => this.workshop.removeManual({ ...i, ...(await this.beside()) });
  close = () => this.own.close();
}
