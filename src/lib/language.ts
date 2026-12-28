import { fold } from "./fold";
import type { FixText } from "./fixes";
import type { Lang } from "./i18n";
import { latinDigits } from "./digits";

/** Small words that give a Latin-script language away. Written without accents, like fold() output. */
const SMALL: Partial<Record<Lang, string>> = {
  en: "the is it its and when does not after from with will won't doesn't only has on off in to of at but even an goes then replace check until",
  es: "el los las se cuando una con por pero muy del al esta lo y en no enciende despues hasta cambie limpie revise de la carga sin",
  fr: "le les ne pas quand une avec pour mais tres du au est et en elle il apres plus dans jusqu'a remplacer nettoyer de la sans",
  pt: "o os as nao quando uma com por mas muito do da no na e em ela depois ate trocar limpar de sem carrega liga",
  sw: "ya na wa kwa ni za haichaji haiwaki baada kwenye inazima yake lakini tu saa betri taa simu jua badilisha safisha hadi kisha haina",
};
const WORDS = Object.entries(SMALL).map(([lang, words]) => [lang as Lang, new Set(words.split(" "))] as const);

/** The language a text is written in. `hint`, the language of the page, settles a tie. */
export function languageOf(text: string, hint: Lang = "en"): Lang {
  const arabic = text.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  const hindi = text.match(/\p{Script=Devanagari}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (Math.max(arabic, hindi) > latin / 2) return arabic > hindi ? "ar" : "hi";
  const said = fold(text).match(/[\p{L}']+/gu) ?? [];
  const score = WORDS.map(([lang, words]) => [lang, said.filter((w) => words.has(w)).length] as const);
  const best = Math.max(...score.map(([, n]) => n));
  const tied = score.filter(([, n]) => n === best).map(([lang]) => lang);
  // A page in Arabic or Hindi with Latin text on it says nothing about which Latin language this is.
  if (best === 0) return SMALL[hint] ? hint : "en";
  // "Na" and "ya" are everywhere in Swahili, and "na" is Portuguese too. Swahili words end in a vowel and pile up k, y and w.
  if (tied.includes("sw") && !tied.includes(hint) && said.filter((w) => /[kyw]/.test(w)).length >= 2) return "sw";
  return tied.includes(hint) ? hint : tied[0]!;
}

/** A fix in the reader's language where somebody has translated it, or as it was logged. */
export function textIn(fix: Readable, lang: Lang): FixText {
  return (fix.lang !== lang && fix.translations[lang]) || fix;
}
export type Readable = FixText & { lang: Lang; translations: Partial<Record<Lang, FixText>> };

const figures = (text: string) => (latinDigits(text).replace(/٫/g, ".").match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).sort().join(" ");

/** A translated step with a different voltage is worse than one nobody can read, so the figures must match. */
export const sameFigures = (original: string, translated: string): boolean => figures(original) === figures(translated);
