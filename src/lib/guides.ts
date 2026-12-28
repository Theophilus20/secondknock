import { DEVICE_MARK, type Category } from "./safety";

/**
 * Passages from repair guides and makers' manuals, as they come back from a search. Each section
 * names its device in its heading, and the maker too when it holds for that maker only:
 * "[inverter]" or "[inverter: Victron]".
 */
export interface Guide {
  title: string;
  body: string;
  /** Where it comes from, in words, and its address when it is online. */
  source: string;
  url: string | null;
}

/** An added manual carries its reference in its title, which every one of its passages repeats. */
export const MANUAL_REF = /\bMN-[0-9A-HJKMNP-TV-Z]{6}\b/;
export const findManualRef = (text: string): string | null => MANUAL_REF.exec(text)?.[0] ?? null;

const SOURCE = /^Source: (.+?)(?:\s+(https:\/\/\S+))?$/m;

export function readGuide(raw: string): Guide {
  const [head = "", ...rest] = raw.replace(DEVICE_MARK, "").split("\n");
  const body = rest.join("\n");
  const from = SOURCE.exec(body);
  // "Section: sheet > heading". Only the first line of a sheet comes without a heading.
  const [sheet, heading] = head.replace(/^Section: /, "").split(" > ");
  return {
    title: tidy(heading ?? head),
    body: tidy(body.replace(SOURCE, "")),
    source: tidy(from?.[1] ?? sheet ?? ""),
    url: from?.[2] ?? null,
  };
}
const tidy = (s: string) => s.replace(new RegExp(`\\s*\\(?${MANUAL_REF.source}\\)?`, "g"), "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/** "Unsaid" is a page for one maker's devices when nobody said whose device this is. */
export type Fit = "maker" | "general" | "unsaid" | "other";

/** A maker's lights and codes mean nothing on another maker's device, so with no model given its pages come last. */
export function fitOf(raw: string, category: Category | null, model: string): Fit {
  const marks = [...raw.matchAll(DEVICE_MARK)];
  // Our own sheets mark every section. The few lines above the first one say nothing about a repair.
  if (marks.length === 0) return raw.includes("Written for Secondknock") ? "other" : "general";
  const kind = category ? marks.filter((m) => m[1] === category) : marks;
  if (kind.length === 0) return "other";
  if (kind.some((m) => !m[2])) return "general";
  if (!model.trim()) return "unsaid";
  return kind.some((m) => sameMaker(model, m[2]!)) ? "maker" : "other";
}
export const sameMaker = (model: string, maker: string) => plain(model).includes(plain(maker));
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
