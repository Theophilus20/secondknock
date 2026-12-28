import { fold } from "./fold";

/** Safety rules run in code, before any search or model call, so no prompt can skip them. */

export const CATEGORIES = ["solar_lamp", "solar_kit", "inverter", "phone"] as const;
export type Category = (typeof CATEGORIES)[number];
/** The label that says which device a stored text is about, and which maker's when it holds for one only. */
export const DEVICE_MARK = /\[(solar_lamp|solar_kit|inverter|phone)(?:: ([^\]\n]{1,40}))?\]/g;

export function isCategory(v: unknown): v is Category {
  return typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);
}

export type StopReason = "battery_danger" | "out_of_scope";

/*
 * Every pattern is matched against folded text (see fold.ts), so it is written without accents.
 * When a phrase could be read two ways, it stops the job: a needless stop costs a minute.
 */
const START = "(?<![\\p{L}\\p{M}])";
const END = "(?![\\p{L}\\p{M}])";

/** Swelling, heat damage and smoke. Whole words; Arabic also takes its attached prefixes. */
const DANGER_WORDS = [
  // English
  "swell(?:ing|s|ed)?|swollen|bulg(?:e|es|ed|ing)|puff(?:y|ed)|bloated|burn(?:ing|t|ed|s)?|smok(?:e|es|ed|ing|y)|melt(?:ing|ed|s)?|fires?|flames?|flaming|explod(?:e|es|ed|ing)|explosion|hiss(?:ing|es)?",
  // Spanish and Portuguese
  "hinchad[ao]s?|hinchando|inflad[ao]s?|abultad[ao]s?|hinch(?:a|o)|infl(?:a|o)|quem(?:a|o|ad[ao]s?|and[ao]|andose|arse)|humo|humea(?:ndo)?|derr(?:et|it)\\p{L}*|fuego|incendi\\p{L}*|llamas|explot\\p{L}*|explod\\p{L}*|explosao|inch(?:ad[ao]s?|ou|ando|a)|estuf(?:ad[ao]s?|ou|ando)|queim\\p{L}*|fumo|fumaca|fumega(?:ndo)?|fogo|chamas|a arder|arde(?:u|ndo)?",
  // French
  "gonfl\\p{L}*|bombee?s?|brul(?:e|ee|es|ees|er|ant)|crame(?:e|s|es)?|fum(?:e|ee|ees|ent|ait)|fond(?:u|ue|us|ues|ent)|feu|flammes?|explos\\p{L}*",
  // Swahili
  "(?:i|zi|li|ki|u)?(?:me|na|li)?(?:yo)?vimba|(?:ili|zili|lili|kili)yovimba|kuvimba|(?:i|zi|li|ki|u)(?:me|na|li)(?:yo)?ungua|kuungua|(?:ili|lili|kili)youngua|moshi|(?:i|zi|li|ki|u)(?:me|na|li)yeyuka|(?:i|li|ki|u)(?:me|na|li)(?:shika|waka) moto|kushika moto|(?:i|zi|li|ki|u)(?:me|na|li)(?:yo)?(?:fura|lipuka)|kufura|kulipuka",
  // Arabic
  "(?:و|ال|وال|ب|بال)?(?:منتفخ|انتفخ|انتفاخ|تنتفخ|ينتفخ|دخان|يدخن|حريق|احتراق|احترق|محترق|يحترق|تحترق|محروق|شياط|لهب|نار|ذاب|ذوبان|يذوب|تذوب|ذاي?ب|انفجر|انفجار)(?:ه|ت|ا|وا)?|رائحه حرق",
  // Hindi. "जल" alone also means a lamp is lit, so it needs burnt, or a part that should not light.
  "फूल(?:ी|ा|े)|फूल (?:गई|गयी|गया|गए|रही|रहा)|सूज(?:ी|ा|न)|धु(?:आं|ए|एं|आ)|जल(?:ने|ी|ा) (?:की|हुई|हुआ|हुए)(?: (?:गंध|बू|बदबू|महक|स्मेल))?|(?:बैटरी|सेल|बोर्ड|तार|सर्किट) जल (?:गई|गयी|गया|गए|रही|रहा)|पिघल(?:ी|ा|े|ना|कर)?|फट (?:गई|गयी|गया)|धमाका|आग|लपट(?:ें)?",
].join("|");
const DANGER = new RegExp(`${START}(?:${DANGER_WORDS})${END}`, "iu");

const BATTERY = "batter(?:y|ies)|cells?|acid|electrolyte|bateria|baterias|celda|celula|pila|batterie|batteries|pile|accu|acide|betri|seli|asidi|(?:ال)?بطاريه|(?:ال)?خليه|حمض|बैटरी|सेल|एसिड|तेजाब";
const LEAK = "leak(?:s|ing|ed)?|fuga|gotea|goteando|derrama|vaza|vazando|vazou|verte|vertendo|a verter|vazamento|fuit|fuient|coule|fuite|(?:i|zi|li)(?:na|me)vuja|(?:ina|zina)yovuja|inayovuja|kuvuja|(?:ي|ت)سرب|تسريب|تسرب|लीक|रिस(?:ती|ता|ना|ाव| रही| रहा)|टपक(?:ती|ता| रही| रहा)";
const LEAKING = [new RegExp(`${START}(?:${BATTERY})${END}[^.;!?।؟]{0,30}${START}(?:${LEAK})`, "iu"), new RegExp(`${START}(?:${LEAK})${END}[^.;!?।؟]{0,30}${START}(?:${BATTERY})${END}`, "iu")];

/**
 * "No burning smell" is a technician ruling it out, not reporting it. Only a few small words may
 * stand between the "no" and the danger, so "does not charge and smells burnt" still stops.
 */
const NO = "no|not|without|isn't|wasn't|aren't|never|doesn't|does not|hasn't|sin|ningun|nunca|nao|sem|nenhum|pas|sans|aucune?|jamais|ni|hakuna|hamna|bila|haitoi|haina|لا يوجد|لا توجد|لا يخرج|ليس هناك|بدون|بلا|من دون|ليست|ليس|غير|ما في|बिना|कोई";
const SMALL = "any|a|the|of|at|all|been|smell|smells|smelling|like|sign|signs|visible|look|looks|actually|really|hay|esta|huele|olor|senales|ha|tem|cheira|cheiro|sinais|de|du|d'|odeur|le|la|trace|traces|signe|signes|sent|harufu|ya|dalili|za|yoyote|wowote|اي|رائحه|علامات";
const RULED_OUT = [
  new RegExp(`${START}(?:${NO})(?:\\s+(?:${SMALL}))*\\s+(?:${DANGER_WORDS}|${LEAK})${END}(?: (?:or|nor|o|ou|au|او|या)(?: (?:${SMALL}))* (?:${DANGER_WORDS}|${LEAK})${END})*`, "giu"),
  // French and Hindi put the "no" after: "ne fume pas", "धुआं नहीं".
  new RegExp(`${START}(?:ne |n')(?:${DANGER_WORDS}|${LEAK})${END} (?:pas|plus)${END}`, "giu"),
  new RegExp(`${START}(?:${DANGER_WORDS}|${LEAK})(?: (?:की|का|गंध|बू|बदबू|भी|बिल्कुल))* नही(?:ं)?${END}`, "giu"),
];

const OUT_OF_SCOPE = new RegExp(
  `${START}(?:${[
    "gas (?:cooker|stove|line|leak|cylinder)|boiler|pacemaker|ventilator|insulin|oxygen concentrator|cpap|defibrillator|infusion pump|medical|brakes?|abs module|airbag|mains wiring|house wiring|rewire|fuse ?board|distribution board|consumer unit|breaker panel",
    "cocina de gas|bombona de gas|fuga de gas|marcapasos|insulina|frenos?|cableado de la casa|tablero electrico|cuadro electrico",
    "fogao a gas|botija de gas|fuga de gas|marca-?passo|travao|travoes|freios?|quadro eletrico|fiacao da casa|instalacao eletrica",
    "cuisiniere a gaz|bouteille de gaz|fuite de gaz|stimulateur cardiaque|respirateur|insuline|freins?|tableau electrique|cablage de la maison",
    "jiko la gesi|mtungi wa gesi|breki|insulini|kifaa cha matibabu|nyaya za nyumba|waya za nyumba",
    "(?:ال)?فرامل|(?:ال)?مكابح|موقد (?:ال)?غاز|اسطوانه (?:ال)?غاز|تسرب (?:ال)?غاز|منظم ضربات القلب|(?:ال)?انسولين|جهاز تنفس|اسلاك المنزل|لوحه الكهرباء",
    "ब्रेक|गैस (?:चूल्हा|सिलेंडर|लीक)|पेसमेकर|इंसुलिन|वेंटिलेटर|घर की वायरिंग",
  ].join("|")})${END}`,
  "iu",
);

const reported = (text: string) => RULED_OUT.reduce((t, r) => t.replace(r, " . "), fold(text).replace(/\s+/g, " "));

/**
 * Steps talk about melting solder and burnt pads all day, so there only a hurt battery counts.
 * "Took out the swollen battery" must not be handed to the next technician as something to do.
 */
const HURT_BATTERY = [`(?:${BATTERY})${END}[^.;!?।؟]{0,12}${START}(?:${DANGER_WORDS})`, `(?:${DANGER_WORDS})${END}[^.;!?।؟]{0,12}${START}(?:${BATTERY})`].map((p) => new RegExp(`${START}${p}${END}`, "iu"));
export const handlesHurtBattery = (steps: string): boolean => {
  const said = reported(steps);
  return [...HURT_BATTERY, ...LEAKING].some((r) => r.test(said));
};

export function stopReason(text: string): StopReason | null {
  const said = reported(text);
  if (DANGER.test(said) || LEAKING.some((r) => r.test(said))) return "battery_danger";
  if (OUT_OF_SCOPE.test(said)) return "out_of_scope";
  return null;
}

export type Warning = "warn.cell" | "warn.battery" | "warn.panel" | "warn.capacitor" | "warn.mains";

/** Warnings shown above the steps for each kind of device. */
export function warningsFor(category: Category): Warning[] {
  switch (category) {
    case "solar_lamp":
      return ["warn.cell"];
    case "solar_kit":
      return ["warn.battery", "warn.panel"];
    case "inverter":
      return ["warn.capacitor", "warn.battery", "warn.mains"];
    case "phone":
      return ["warn.cell"];
  }
}
