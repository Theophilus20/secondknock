import { now } from "../clock";
import type { Db } from "../db";
import type { Category } from "../safety";

/** Second knock opens each follow-up when it falls due. A person sends the message. */

export interface Followup {
  id: string;
  ref: string;
  device: { brand: string; model: string; category: Category };
  symptom: string;
  dueAt: Date;
  due: boolean;
  repairedAt: Date;
  customer: { name: string; phone: string } | null;
  technicianId: string;
  technicianName: string;
  answered: { held: boolean; by: string; at: Date } | null;
}

export async function openDue(db: Db): Promise<number> {
  const at = await now(db);
  const rows = await db.query(
    `UPDATE followup SET ready_at = $1 WHERE answered_at IS NULL AND ready_at IS NULL AND due_at <= $1 RETURNING id`,
    [at],
  );
  return rows.length;
}

interface Row {
  id: string;
  ref: string;
  brand: string;
  model: string;
  category: Category;
  symptom: string;
  due_at: Date;
  logged_at: Date;
  technician_id: string;
  technician_name: string;
  customer_name: string | null;
  customer_phone: string | null;
  answered_at: Date | null;
  held: boolean | null;
  answered_by: string | null;
}

const SELECT = `
  SELECT u.id, f.ref, d.brand, d.model, d.category, COALESCE(NULLIF(r.wording, ''), f.symptom) AS symptom, u.due_at, r.logged_at,
         r.technician_id, t.name AS technician_name, c.name AS customer_name, c.phone AS customer_phone,
         u.answered_at, u.held, u.answered_by
  FROM followup u
  JOIN repair r ON r.id = u.repair_id
  JOIN fix f ON f.id = u.fix_id
  JOIN device d ON d.id = COALESCE(r.device_id, f.device_id)
  JOIN technician t ON t.id = r.technician_id
  LEFT JOIN customer c ON c.id = r.customer_id`;

function toFollowup(r: Row, at: Date): Followup {
  return {
    id: r.id,
    ref: r.ref,
    device: { brand: r.brand, model: r.model, category: r.category },
    symptom: r.symptom,
    dueAt: new Date(r.due_at),
    due: new Date(r.due_at) <= at,
    repairedAt: new Date(r.logged_at),
    customer: r.customer_name || r.customer_phone ? { name: r.customer_name ?? "", phone: r.customer_phone ?? "" } : null,
    technicianId: r.technician_id,
    technicianName: r.technician_name,
    answered: r.answered_at ? { held: Boolean(r.held), by: r.answered_by ?? "", at: new Date(r.answered_at) } : null,
  };
}

/** A technician sees only their own customers. */
export async function listFollowups(db: Db, technicianId: string): Promise<Followup[]> {
  const at = await now(db);
  const rows = await db.query<Row>(
    `${SELECT} WHERE r.technician_id = $1 ORDER BY (u.answered_at IS NOT NULL), u.answered_at DESC, u.due_at LIMIT 200`,
    [technicianId],
  );
  return rows.map((r) => toFollowup(r, at));
}

export async function getFollowup(db: Db, id: string): Promise<Followup | null> {
  const at = await now(db);
  const rows = await db.query<Row>(`${SELECT} WHERE u.id = $1`, [id]);
  return rows[0] ? toFollowup(rows[0], at) : null;
}
