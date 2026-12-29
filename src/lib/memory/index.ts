import { ownKey } from "../accounts";
import { getDb, type Db } from "../db";
import { SAMPLE_PEOPLE } from "../seed";
import { DemoMemory } from "./demo";
import { LocalMemory } from "./local";
import { connectMeko, MekoMemory } from "./mcp";
import { OwnMemory } from "./own";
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

const mine = globalThis as typeof globalThis & { __secondknockOwn?: Map<string, { key: string; open: Promise<Memory> }> };
const MOST_OPEN = 40;

/**
 * The memory one technician works in. With their own key their unproven fixes are kept by their own
 * Meko account, where no other key reaches them. Without one they are kept under the workshop's.
 */
export async function memoryFor(db: Db, technicianId: string): Promise<Memory> {
  // Online, anyone can be a sample person.
  if (usesMeko() && db.kind === "postgres" && SAMPLE_PEOPLE.some((p) => p.id === technicianId)) return new DemoMemory(db, await LocalMemory.open(db), memoryOrDown);
  const workshop = await memoryOrDown();
  if (!usesMeko()) return workshop;
  const key = await ownKey(db, technicianId);
  if (!key) return workshop;
  const all = (mine.__secondknockOwn ??= new Map());
  let at = all.get(technicianId);
  if (at?.key !== key) {
    const open = connectMeko({ apiKey: key, datapackId: process.env.MEKO_DATAPACK_ID!, url: process.env.MEKO_MCP_URL }).then((c) => c.memory as Memory);
    open.catch(() => all.delete(technicianId)); // the next request tries again
    all.set(technicianId, (at = { key, open }));
    if (all.size > MOST_OPEN) all.delete(all.keys().next().value!);
  }
  const own = await at.open.catch((err: unknown): Memory => {
    console.error("Could not connect with a technician's own key:", err instanceof Error ? err.message : err);
    return new MekoMemory(async () => { throw new MemoryError("own_key_failed", "Meko did not accept this technician's key"); }, "");
  });
  return new OwnMemory(own, workshop);
}

export * from "./types";
