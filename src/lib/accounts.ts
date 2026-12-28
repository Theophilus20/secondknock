import { appSecret, open, seal } from "./crypto";
import type { Db } from "./db";
import { getFix, memoryText, type Fix } from "./fixes";
import { connectMeko, readReply } from "./memory/mcp";
import type { Memory } from "./memory/types";

/** A technician's own Meko key. It is sealed before it is stored, and never sent back to a browser. */

export async function ownKey(db: Db, technicianId: string): Promise<string | null> {
  const rows = await db.query<{ sealed: string }>("SELECT sealed FROM meko_key WHERE technician_id = $1", [technicianId]);
  if (!rows[0]) return null;
  const key = open(await appSecret(db), "meko-key", rows[0].sealed);
  // Sealed under an older SESSION_SECRET. Nothing can read it any more, so it counts as not connected.
  if (key === null) console.error("A stored Meko key could not be opened. Its owner has to connect again.");
  return key;
}

export async function keySince(db: Db, technicianId: string): Promise<Date | null> {
  const rows = await db.query<{ added_at: Date }>("SELECT added_at FROM meko_key WHERE technician_id = $1", [technicianId]);
  return rows[0] ? new Date(rows[0].added_at) : null;
}

export async function saveKey(db: Db, technicianId: string, key: string): Promise<void> {
  await db.query(
    `INSERT INTO meko_key (technician_id, sealed, added_at) VALUES ($1, $2, $3)
     ON CONFLICT (technician_id) DO UPDATE SET sealed = EXCLUDED.sealed, added_at = EXCLUDED.added_at`,
    [technicianId, seal(await appSecret(db), "meko-key", key), new Date()],
  );
}

export const forgetKey = async (db: Db, technicianId: string) => void (await db.query("DELETE FROM meko_key WHERE technician_id = $1", [technicianId]));

export type KeyProblem = "set.bad" | "set.outside" | "set.viewer" | "set.same" | "advice.failed";

/** Tries a key on the workshop's datapack. Only a member's key is of use here, not the owner's again. */
export async function tryKey(key: string, datapackId: string, url?: string): Promise<KeyProblem | null> {
  let meko: Awaited<ReturnType<typeof connectMeko>>;
  try {
    meko = await connectMeko({ apiKey: key, datapackId, url });
  } catch (err) {
    return [401, 403].includes((err as { code?: number }).code ?? 0) ? "set.bad" : "advice.failed";
  }
  const ask = async (name: string, args: Record<string, unknown>) => readReply(await meko.call(name, { ...args, agent_id: "secondknock", datapack_id: datapackId }));
  let chat = "";
  try {
    chat = String((await ask("conversation_create", { session_id: "secondknock-setup", title: "Secondknock setup" })).id);
    // This one takes no agent_id.
    const about = readReply(await meko.call("datapack_describe", { conversation_id: chat, datapack_id: datapackId }));
    return about.grant === "owner" ? "set.same" : about.grant === "viewer" ? "set.viewer" : null;
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    return code === "read_only_access" ? "set.viewer" : "set.outside";
  } finally {
    if (chat) await ask("conversation_delete", { conversation_id: chat }).catch(() => {});
    await meko.memory.close().catch(() => {});
  }
}

/** Moves a technician's private notes when they connect or disconnect, so the next search still finds them. */
export async function moveNotes(db: Db, technicianId: string, from: Memory, to: Memory): Promise<number> {
  const fixes = await db.query<{ id: string; memory_id: string }>(
    "SELECT id, memory_id FROM fix WHERE logged_by = $1 AND NOT shared AND state <> 'retired' AND memory_id IS NOT NULL", [technicianId]);
  const wordings = await db.query<{ id: string; memory_id: string; fix_id: string; wording: string }>(
    `SELECT r.id, r.memory_id, r.fix_id, r.wording FROM repair r JOIN fix f ON f.id = r.fix_id
     WHERE r.technician_id = $1 AND NOT f.shared AND r.wording <> '' AND r.memory_id IS NOT NULL`, [technicianId]);
  let moved = 0;
  const move = async (fix: Fix, old: string, text: string, save: (id: string) => Promise<unknown>) => {
    const chat = { sessionId: `fix-${fix.id}`, title: `Fix ${fix.ref}` };
    try {
      const id = await to.memoryAdd({ conversationId: await to.conversationCreate(chat), text, metadata: { ref: fix.ref, category: fix.category } });
      await save(id);
      moved++;
      await from.memoryRemove({ conversationId: await from.conversationCreate(chat), memoryId: old });
    } catch (err) {
      console.error(`Could not move the note for ${fix.ref}:`, err instanceof Error ? err.message : err);
    }
  };
  for (const f of fixes) {
    const fix = await getFix(db, f.id);
    if (fix) await move(fix, f.memory_id, memoryText(fix), (id) => db.query("UPDATE fix SET memory_id = $2 WHERE id = $1 AND NOT shared", [f.id, id]));
  }
  for (const w of wordings) {
    const fix = await getFix(db, w.fix_id);
    if (fix) await move(fix, w.memory_id, memoryText({ ...fix, symptom: w.wording }), (id) => db.query("UPDATE repair SET memory_id = $2 WHERE id = $1", [w.id, id]));
  }
  return moved;
}
