import type { Db } from "./db";
import { code, newId } from "./ids";
import type { Memory } from "./memory/types";
import type { Category } from "./safety";

/** Makers' manuals that technicians add. Only the text is kept, page by page, in Meko's knowledge base. */

export interface Manual {
  id: string;
  ref: string;
  title: string;
  maker: string;
  category: Category;
  url: string;
  pages: number;
  addedBy: string;
  addedById: string;
}

interface Row { id: string; ref: string; title: string; maker: string; category: Category; url: string; pages: number; added_by: string; name: string }
const SELECT = "SELECT m.*, t.name FROM manual m JOIN technician t ON t.id = m.added_by";
const toManual = (r: Row): Manual => ({ ...r, pages: Number(r.pages), addedBy: r.name, addedById: r.added_by });

export const listManuals = async (db: Db): Promise<Manual[]> => (await db.query<Row>(`${SELECT} ORDER BY m.created_at DESC`)).map(toManual);

export async function knownManuals(db: Db, refs: string[]): Promise<Map<string, Manual>> {
  if (refs.length === 0) return new Map();
  return new Map((await db.query<Row>(`${SELECT} WHERE m.ref = ANY($1::text[])`, [refs])).map((r) => [r.ref, toManual(r)]));
}

export const MOST_PAGES = 400;
export const MOST_LETTERS = 900_000;
const PASSAGE = 1200;

/** Short enough to read at the bench. Split between lines, and only inside a line when it has none. */
function passages(page: string): string[] {
  const out: string[] = [];
  let now = "";
  for (const line of page.split("\n").flatMap((l) => l.match(new RegExp(`[^]{1,${PASSAGE}}(?:\\s|$)|[^]{1,${PASSAGE}}`, "g")) ?? [])) {
    if (now && now.length + line.length > PASSAGE) { out.push(now); now = ""; }
    now = now ? `${now}\n${line.trimEnd()}` : line.trimEnd();
  }
  if (now.trim()) out.push(now);
  return out;
}

/** The text of the pages as one document. Lines that would read as our own headings or marks lose their signs. */
export function manualText(m: { ref: string; title: string; category: Category; maker: string }, pages: string[]): string {
  const mark = `[${m.category}${m.maker ? `: ${m.maker}` : ""}]`;
  const plain = (s: string) => s.replace(/^\s*#+\s*/gm, "").replace(/\[(?=solar_lamp|solar_kit|inverter|phone)/g, "(").replace(/^Source:/gm, "Source -").replace(/\bMN-(?=[0-9A-Z]{6}\b)/g, "MN ").trim();
  const sections = pages.flatMap((p, i) => passages(plain(p)).map((s) => `## Page ${i + 1} ${mark}\n${s}`));
  return `# ${m.title} (${m.ref})\n\n${sections.join("\n\n")}\n`;
}

export interface NewManual {
  title: string;
  maker: string;
  category: Category;
  url: string;
  pages: string[];
  addedBy: string;
}

export async function addManual(db: Db, memory: Memory, input: NewManual): Promise<Manual> {
  const ref = `MN-${code(6)}`;
  const conversationId = await memory.conversationCreate({ sessionId: "manuals", title: "Repair manuals" });
  await memory.uploadManual({ conversationId, filename: `${ref}.md`, body: manualText({ ...input, ref }, input.pages) });
  await db.query(
    "INSERT INTO manual (id, ref, title, maker, category, url, pages, added_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    [newId("man"), ref, input.title, input.maker, input.category, input.url, input.pages.length, input.addedBy, new Date()],
  );
  return (await knownManuals(db, [ref])).get(ref)!;
}

/** Once it is off this list no passage from it is shown, even if Meko is slow to forget it. */
export async function removeManual(db: Db, memory: Memory, id: string, technicianId: string): Promise<boolean> {
  const gone = await db.query<{ ref: string; title: string }>("DELETE FROM manual WHERE id = $1 AND added_by = $2 RETURNING ref, title", [id, technicianId]);
  if (!gone[0]) return false;
  try {
    const conversationId = await memory.conversationCreate({ sessionId: "manuals", title: "Repair manuals" });
    await memory.removeManual({ conversationId, ...gone[0] });
  } catch (err) {
    console.error(`Could not remove ${gone[0].ref} from memory:`, err instanceof Error ? err.message : err);
  }
  return true;
}
