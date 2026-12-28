import { KINDS, SYMPTOMS } from "./devices";
import type { Fix } from "./fixes";
import { terms } from "./memory/lexicon";
import type { Category } from "./safety";

/** Words that place a logged symptom under one of the choices. A choice with none shows no number. */
const SIGNS: Partial<Record<string, string[][]>> = {
  "solar_lamp sym.nocharge": [["cnocharge"]],
  "solar_lamp sym.flicker": [["cflicker"]],
  "solar_lamp sym.dim": [["cdim"]],
  "solar_lamp sym.early": [["coff"], ["cruntime"]],
  "solar_lamp sym.dead": [["cdead"]],
  "solar_kit sym.usb": [["cusb"]],
  "solar_kit sym.nosun": [["cnocharge"]],
  "solar_kit sym.lamps_early": [["coff"], ["cruntime"]],
  "inverter sym.load": [["cbeep"], ["cload"]],
  "inverter sym.overheat": [["cheat"], ["cfan"]],
  "inverter sym.dead": [["cdead"]],
  "inverter sym.short": [["cruntime"]],
  "phone sym.angle": [["cloose"]],
  "phone sym.sound": [["csound"], ["cspeaker"]],
  "phone sym.nocharge": [["cnocharge"]],
  "phone sym.drain": [["coff"], ["cpercent"]],
  "phone sym.dead": [["cdead"]],
};
const ORDER = Object.keys(SIGNS);

export function symptomOf(category: Category, text: string): string | null {
  const said = terms(text);
  const at = ORDER.find((k) => k.startsWith(`${category} `) && SIGNS[k]!.some((all) => all.every((c) => said.has(c))));
  return at?.split(" ")[1] ?? null;
}

export interface Tally {
  /** Fixes this technician can see. */
  fixes: number;
  /** Answered 14-day checks behind each symptom. */
  checks: Record<string, number>;
  models: string[];
}

export function tallies(fixes: Fix[]): Record<Category, Tally> {
  const out = Object.fromEntries(KINDS.map((k) => [k, { fixes: 0, checks: {}, models: [] } as Tally])) as Record<Category, Tally>;
  for (const f of fixes) {
    const at = out[f.category];
    at.fixes++;
    const model = `${f.brand} ${f.model}`.trim();
    if (model && !at.models.includes(model)) at.models.push(model);
    const symptom = symptomOf(f.category, f.symptom);
    if (symptom && SYMPTOMS[f.category].some((s) => s.key === symptom)) {
      at.checks[symptom] = (at.checks[symptom] ?? 0) + f.record.held + f.record.failed;
    }
  }
  return out;
}
