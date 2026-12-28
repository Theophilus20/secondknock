import { getDb } from "../db";
import { LocalMemory } from "./local";
import { connectMeko, MekoMemory } from "./mcp";
import { MemoryError, type Memory } from "./types";

const store = globalThis as typeof globalThis & { __secondknockMemory?: Promise<Memory> };

/** Meko when a key and datapack are set, otherwise the local stand-in. */
export function getMemory(): Promise<Memory> {
  if (!store.__secondknockMemory) {
    const { MEKO_API_KEY: apiKey, MEKO_DATAPACK_ID: datapackId, MEKO_MCP_URL: url } = process.env;
    const open = async (): Promise<Memory> => {
      if (apiKey && !datapackId) throw new Error("MEKO_API_KEY is set but MEKO_DATAPACK_ID is not.");
      if (apiKey && datapackId) return (await connectMeko({ apiKey, datapackId, url })).memory;
      return LocalMemory.open(await getDb());
    };
    store.__secondknockMemory = open().catch((err) => {
      store.__secondknockMemory = undefined; // let the next request try to connect again
      throw err;
    });
  }
  return store.__secondknockMemory;
}

export const usesMeko = () => Boolean(process.env.MEKO_API_KEY && process.env.MEKO_DATAPACK_ID);

/**
 * For the app's pages. When Meko can't be reached at all, every call fails the way a single call
 * would, so a search says memory is down and a finished repair is still saved to send later.
 */
export async function memoryOrDown(): Promise<Memory> {
  try {
    return await getMemory();
  } catch (err) {
    if (!usesMeko()) throw err; // a setting is missing, and hiding that would help nobody
    console.error("Could not connect to Meko:", err instanceof Error ? err.message : err);
    return new MekoMemory(async () => { throw new MemoryError("unreachable", "Meko could not be reached"); }, "");
  }
}

export * from "./types";
