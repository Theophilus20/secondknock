import type { CSSProperties } from "react";
import places from "./device-places.json";
import { fold } from "./fold";
import type { Key } from "./i18n";
import type { Category } from "./safety";

/** File names of the pictures in public/devices. They are drawn by art/build.mjs. */
export const ART = { solar_lamp: "lamp", solar_kit: "kit", inverter: "inverter", phone: "phone" } as const satisfies Record<Category, string>;
export const KINDS = Object.keys(ART) as Category[];

export type Part =
  | "battery" | "board" | "cable" | "capacitor" | "earpiece" | "fan" | "fuse" | "lamp"
  | "led" | "panel" | "port" | "screen" | "switch" | "terminals" | "usb";

/** Where a part sits on the opened picture: left, top, right, bottom, in percent. */
export function placeOf(category: Category, part: Part): [number, number, number, number] {
  const at = (places as Record<string, Record<string, number[]>>)[ART[category]]?.[part];
  if (!at) throw new Error(`No picture of the ${part} in a ${category}`);
  return at as [number, number, number, number];
}

/** Where the warnings start, so the line from the battery always lands on them. */
export function warnFrom(category: Category): CSSProperties {
  const [x0, , x1] = placeOf(category, "battery");
  return { "--from": `${Math.max(0, Math.min((x0 + x1) / 2 - 8, 40))}%` } as CSSProperties;
}

/** How technicians name each part, in the seven languages, after fold(). */
const NAMES: Record<Part, RegExp> = {
  battery: /\bcells?\b|batter|bateria|\bpiles?\b|\baccu|pilha|celda|celula|betri|\bseli\b|بطاري|خليه|बैटरी|सेल/,
  board: /board|placa|\bcarte\b|circuit|\bbodi\b|لوحه|بورد|बोर्ड|सर्किट/,
  cable: /\bleads?\b|\bwires?\b|cable|alambre|\bfils?\b|\bfios?\b|\bcabos?\b|waya|kebo|سلك|اسلاك|كابل|तार|केबल/,
  capacitor: /capacitor|condensador|condensateur|kapasita|مكثف|कैपेसिटर/,
  earpiece: /earpiece|speaker|auricular|altavoz|ecouteur|haut-parleur|auscultador|alto-falante|spika|سماعه|स्पीकर|ईयरपीस/,
  fan: /\bfans?\b|ventilador|ventilateur|ventoinha|\bfeni\b|مروحه|पंखा/,
  fuse: /fuse|fusible|fusivel|fyuzi|فيوز|منصهر|फ्यूज/,
  lamp: /\blamps?\b|bulb|\blights?\b|lampara|bombilla|\bfoco\b|\blampes?\b|ampoule|lampada|\btaa\b|balbu|مصباح|لمبه|लैंप|बल्ब|बत्ती/,
  led: /\bleds?\b/,
  panel: /panel|placa solar|panneau|painel|لوح(?!ه)|لوحه شمسي|पैनल/,
  port: /\bports?\b|socket|\bjack\b|puerto|conector|enchufe|\bprise\b|connecteur|\bentrada\b|tomada|tundu|plagi|منفذ|مقبس|पोर्ट|सॉकेट|जैक/,
  screen: /screen|display|pantalla|\becran\b|\becra\b|\btela\b|skrini|شاشه|स्क्रीन/,
  switch: /switch|button|interruptor|boton|pulsador|bouton|interrupteur|botao|swichi|kitufe|زر|مفتاح|स्विच|बटन/,
  terminals: /terminal|\blugs?\b|\bposts?\b|\bbornes?\b|\bcosses?\b|terminais|\bvituo\b|اقطاب|اطراف|टर्मिनल/,
  usb: /usb/,
};

/** Narrow names first, so "battery terminals" is the terminals and "LED board" is the LEDs. */
const PARTS: Record<Category, Part[]> = {
  solar_lamp: ["led", "port", "switch", "cable", "battery", "board"],
  solar_kit: ["usb", "lamp", "cable", "panel", "battery", "board"],
  inverter: ["terminals", "fuse", "fan", "capacitor", "battery", "board"],
  phone: ["port", "earpiece", "screen", "battery", "board"],
};

/** The part to light up. Null when the fix names none, so the picture never points at a guess. */
export function partOf(category: Category, fix: { cause: string; parts: string }): Part | null {
  for (const text of [fold(fix.cause), fold(fix.parts)]) {
    const part = PARTS[category].find((p) => NAMES[p].test(text));
    if (part) return part;
  }
  return null;
}

export interface Symptom {
  key: Key;
  /** What is searched for. One wording for every language, so the same tap finds the same fixes. */
  query: string;
}

export const SYMPTOMS: Record<Category, Symptom[]> = {
  solar_lamp: [
    { key: "sym.nocharge", query: "Lamp does not charge from its panel" },
    { key: "sym.early", query: "Lamp only runs for a short time, goes off after an hour" },
    { key: "sym.dead", query: "Lamp will not turn on" },
    { key: "sym.dim", query: "Lamp light is very dim" },
    { key: "sym.flicker", query: "Lamp light flickers when it is moved" },
  ],
  solar_kit: [
    { key: "sym.nosun", query: "Kit battery does not charge from the panel, even in full sun" },
    { key: "sym.lamps_early", query: "Lamps go off early in the evening" },
    { key: "sym.one_lamp", query: "One lamp is dead, the other outputs still work" },
    { key: "sym.usb", query: "The USB socket on the kit does not charge phones" },
  ],
  inverter: [
    { key: "sym.load", query: "Inverter beeps and shuts down as soon as something big starts" },
    { key: "sym.dead", query: "Inverter is completely dead" },
    { key: "sym.overheat", query: "Inverter overheats and stops, the fan is not turning" },
    { key: "sym.short", query: "Inverter runs for a few minutes, the battery looks weak" },
  ],
  phone: [
    { key: "sym.angle", query: "Phone charges only when the cable is held at an angle" },
    { key: "sym.nocharge", query: "Phone does not charge" },
    { key: "sym.drain", query: "Phone switches itself off with battery percent left" },
    { key: "sym.sound", query: "Phone earpiece is quiet or silent, can't hear the caller" },
    { key: "sym.dead", query: "Phone will not turn on" },
  ],
};

/** Splits steps at the end of a sentence, but not inside "5.6 V". */
export const sentences = (text: string): string[] =>
  text.split(/(?<=[.!?।؟])\s+(?=\p{Lu}|[^\p{Script=Latin}\d\s])/u).map((s) => s.trim()).filter(Boolean);
