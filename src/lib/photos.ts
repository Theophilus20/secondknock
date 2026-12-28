import type { Db } from "./db";
import { newId } from "./ids";
import { cleanJpeg } from "./jpeg";

/** Photos of the real device. They stay in this database, and others see one only after a second person approved it. */

export interface PhotoView {
  id: string;
  by: string;
  /** Brand and model of the device in the picture. */
  device: string;
  /** Where the fault was, in percent. */
  x: number | null;
  y: number | null;
  mine: boolean;
  shared: boolean;
}

export const MOST_BYTES = 900_000;

const percent = (n: unknown): number | null => (typeof n === "number" && n >= 0 && n <= 100 ? n : null);

/** One photo for each repair. False when it isn't a picture we can read, or isn't their repair. */
export async function savePhoto(db: Db, input: { repairId: string; technicianId: string; bytes: Uint8Array; x: unknown; y: unknown }): Promise<boolean> {
  if (input.bytes.length > MOST_BYTES) return false;
  const picture = cleanJpeg(input.bytes);
  if (!picture) return false;
  const x = percent(input.x), y = percent(input.y);
  const rows = await db.query(
    `INSERT INTO photo (id, repair_id, bytes, width, height, x, y, created_at)
     SELECT $1, r.id, $3, $4, $5, $6, $7, $8 FROM repair r WHERE r.id = $2 AND r.technician_id = $9
     ON CONFLICT (repair_id) DO NOTHING RETURNING id`,
    [newId("pho"), input.repairId, Buffer.from(picture.bytes), picture.width, picture.height, y === null ? null : x, x === null ? null : y, new Date(), input.technicianId],
  );
  return rows.length > 0;
}

/** Whoever took it can take it back, shared or not. */
export const removePhoto = async (db: Db, id: string, technicianId: string): Promise<boolean> =>
  (await db.query("DELETE FROM photo p USING repair r WHERE p.id = $1 AND r.id = p.repair_id AND r.technician_id = $2 RETURNING p.id", [id, technicianId])).length > 0;

/** Their own, the shared ones, and those waiting for a second person to look at them. */
const MAY_SEE = `(p.shared OR r.technician_id = $2 OR (NOT p.decided AND (f.shared OR EXISTS (SELECT 1 FROM followup u WHERE u.fix_id = f.id AND u.held))))`;

export async function readPhoto(db: Db, id: string, viewerId: string): Promise<Uint8Array | null> {
  const rows = await db.query<{ bytes: Uint8Array }>(
    `SELECT p.bytes FROM photo p JOIN repair r ON r.id = p.repair_id JOIN fix f ON f.id = r.fix_id WHERE p.id = $1 AND ${MAY_SEE}`, [id, viewerId]);
  return rows[0]?.bytes ?? null;
}

/** Photos for each fix, newest first. `toApprove` adds those a second person has to look at before they are shared. */
export async function photosOf(db: Db, fixIds: string[], viewerId: string, toApprove = false): Promise<Map<string, PhotoView[]>> {
  const out = new Map<string, PhotoView[]>();
  if (fixIds.length === 0) return out;
  const rows = await db.query<{ id: string; fix_id: string; name: string; brand: string; model: string; x: number | null; y: number | null; technician_id: string; shared: boolean }>(
    `SELECT p.id, p.shared, r.fix_id, t.name, d.brand, d.model, p.x, p.y, r.technician_id
     FROM photo p JOIN repair r ON r.id = p.repair_id JOIN fix f ON f.id = r.fix_id
     JOIN device d ON d.id = COALESCE(r.device_id, f.device_id) JOIN technician t ON t.id = r.technician_id
     WHERE r.fix_id = ANY($1::text[]) AND ${toApprove ? MAY_SEE : "(p.shared OR r.technician_id = $2)"} ORDER BY p.created_at DESC`,
    [fixIds, viewerId],
  );
  for (const r of rows) {
    const list = out.get(r.fix_id) ?? [];
    list.push({ id: r.id, by: r.name, device: `${r.brand} ${r.model}`.trim(), x: r.x === null ? null : Number(r.x), y: r.y === null ? null : Number(r.y), mine: r.technician_id === viewerId, shared: r.shared });
    out.set(r.fix_id, list);
  }
  return out;
}

/** Photos added to fixes that were shared already. They wait for a second person too. */
export async function waitingPhotos(db: Db, viewerId: string): Promise<{ photo: PhotoView; ref: string; cause: string }[]> {
  const rows = await db.query<{ fix_id: string; ref: string; cause: string }>(
    `SELECT DISTINCT f.id AS fix_id, f.ref, f.cause FROM photo p JOIN repair r ON r.id = p.repair_id JOIN fix f ON f.id = r.fix_id
     WHERE f.shared AND f.state <> 'retired' AND NOT p.decided AND r.technician_id <> $1`, [viewerId]);
  const photos = await photosOf(db, rows.map((r) => r.fix_id), viewerId, true);
  return rows.flatMap((r) => (photos.get(r.fix_id) ?? []).filter((p) => !p.mine && !p.shared).map((photo) => ({ photo, ref: r.ref, cause: r.cause })));
}

export const decidePhoto = async (db: Db, input: { id: string; by: string; approve: boolean }): Promise<boolean> =>
  (await db.query(
    `UPDATE photo p SET shared = $3, decided = true FROM repair r, fix f
     WHERE p.id = $1 AND r.id = p.repair_id AND f.id = r.fix_id AND f.shared AND NOT p.decided AND r.technician_id <> $2 RETURNING p.id`,
    [input.id, input.by, input.approve])).length > 0;

/** The same model as the one on the bench, if somebody has photographed one. */
export function bestPhoto(photos: PhotoView[] | undefined, model: string): PhotoView | null {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const want = plain(model);
  return (want && photos?.find((p) => plain(p.device) === want)) || photos?.[0] || null;
}
