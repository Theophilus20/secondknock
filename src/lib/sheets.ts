import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import { sameMaker } from "./guides";
import { DEVICE_MARK, type Category } from "./safety";

/** The guides that come with the app, in data/manuals. */
export interface Sheet {
  title: string;
  /** The makers' pages it leans on: a name and an address. */
  links: (readonly [string, string])[];
  /** Whose devices it is about. Empty for a general sheet. */
  makers: { category: string; maker: string }[];
}

let read: Sheet[] | undefined;
export function sheets(): Sheet[] {
  const dir = path.join(process.cwd(), "data", "manuals");
  return (read ??= readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
    const body = readFileSync(path.join(dir, f), "utf8");
    const links = [...body.matchAll(/^Source: (.+?)\s+(https:\/\/\S+)$/gm)].map((m) => [m[1]!, m[2]!] as const);
    return {
      title: /^# (.+)$/m.exec(body)?.[1] ?? f,
      links: [...new Map(links.map((l) => [l[1], l])).values()],
      makers: [...body.matchAll(DEVICE_MARK)].flatMap((m) => (m[2] ? [{ category: m[1]!, maker: m[2] }] : [])),
    };
  }));
}

/** Whether anything here is about this maker's devices, so a search for it is worth the wait. */
export async function holdsMaker(db: Db, category: Category, model: string): Promise<boolean> {
  if (!model.trim()) return false;
  if (sheets().some((s) => s.makers.some((m) => m.category === category && sameMaker(model, m.maker)))) return true;
  const added = await db.query<{ maker: string }>("SELECT DISTINCT maker FROM manual WHERE category = $1 AND maker <> ''", [category]);
  return added.some((m) => sameMaker(model, m.maker));
}
