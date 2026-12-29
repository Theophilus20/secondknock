import { fold } from "../fold";

/**
 * Word handling for the local stand-in search only. Meko does this with embeddings.
 * The list is general repair vocabulary. English and Spanish were written before the test tickets
 * and none of it is tuned to them. The other languages came later; the tickets are in English.
 */

const PHRASES = ([
  [/(won'?t|will not|doesn'?t|does not|not|never) (turn|switch|come|power)(ing|s)? on/g, " cdead "],
  [/(no (se )?(enciende|prende)|completely dead|no power|no life)/g, " cdead "],
  [/(runs? out|goes? off|cuts? out|dies?|shuts? (off|down)|switch(es)? (itself )?off|turns? (itself )?off|se apaga)/g, " coff "],
  [/(doesn'?t|does not|won'?t|no) (last|dura)/g, " cruntime "],
  [/(after|within|for) (an?|one|two|half an|a few|\d+) (hours?|minutes?)/g, " cruntime "],
  [/(ne s'allume (pas|plus)|nao (liga|acende)|hai(waki|washi)|لا (ي|ت)(عمل|شتغل|ضيء)|(चालू|ऑन|शुरू) नही|नहीं (जलत|चलत))/g, " cdead "],
  [/(s'eteint|se coupe|desliga(-se)?|apaga-se|inazim(a|ika)|hujizima|(ي|ت)نطفئ|(ي|ت)توقف|(ي|ت)فصل|बंद हो)/g, " coff "],
  [/(ne (tient|dure) pas|nao dura|haidumu|لا (ي|ت)دوم|नहीं टिकत)/g, " cruntime "],
  [/((apres|au bout d[e']|depois de|baada ya|بعد) ?(une?|uma?|deux|duas|dois|saa|dakika|ساعه|ساعتين|دقائق|\d+)|\d+ (घंटे|मिनट) (में|बाद)|(एक|दो) घंटे (में|बाद))/g, " cruntime "],
  [/((ne (se )?|n')(charge|recharge) (pas|plus)|nao (se )?(re)?carrega|haichaji|hai(ingizi|pokei) chaji|لا (ي|ت)شحن|चार्ज नही)/g, " cnocharge "],
  [/(not|won'?t|doesn'?t|does not|never|no) (takes? a |holds? a |holds? |se )?(charg(e|ing|es)|carga)/g, " cnocharge "],
] as [RegExp, string][]).map(([re, concept]) => [new RegExp(fold(re.source), "g"), concept] as const);

const CONCEPTS: Record<string, string[]> = {
  charge: ["charge", "charges", "charging", "charged", "recharge", "carga", "cargar", "cargando",
    "recharger", "carregar", "carregando", "carrega", "recarregar", "chaji", "inachaji", "kuchaji", "شحن", "يشحن", "تشحن", "चार्ज", "चार्जिंग"],
  battery: ["battery", "batteries", "cell", "cells", "bateria", "baterias", "celda", "accumulator",
    "batterie", "pile", "accu", "pilha", "celula", "betri", "seli", "بطاريه", "خليه", "बैटरी", "सेल"],
  switch: ["switch", "button", "press", "interruptor", "boton", "pulsador",
    "bouton", "interrupteur", "botao", "swichi", "kitufe", "زر", "مفتاح", "बटन", "स्विच"],
  panel: ["panel", "panels", "module", "placa",
    "panneau", "painel", "paneli", "لوح", "لوحه", "पैनल"],
  cable: ["cable", "cables", "wire", "wires", "wiring", "lead", "leads", "cord", "alambre",
    "fil", "cabo", "fio", "waya", "kebo", "كابل", "سلك", "اسلاك", "केबल", "तार"],
  port: ["port", "socket", "jack", "connector", "plug", "inlet", "puerto", "conector", "enchufe", "pin", "pins",
    "prise", "connecteur", "entrada", "tomada", "tundu", "plagi", "منفذ", "مقبس", "पोर्ट", "जैक", "सॉकेट"],
  dim: ["dim", "weak", "faint", "low", "dull", "tenue", "debil",
    "faible", "fraca", "fraco", "hafifu", "ضعيف", "خافت", "मंद", "कम", "धीमी"],
  flicker: ["flicker", "flickers", "flickering", "blink", "blinks", "blinking", "parpadea", "flashes", "flashing",
    "clignote", "clignotement", "pisca", "piscando", "inamulika", "يومض", "टिमटिमा", "टिमटिमाती", "झपकती"],
  off: ["off", "stops", "stop", "stopped", "dies", "cuts", "shutdown", "apaga"],
  dead: ["dead", "nothing", "blank", "muerto",
    "mort", "morta", "morto", "imekufa", "ميت", "معطل", "बेजान"],
  sun: ["sun", "sunlight", "sunny", "solar", "sol",
    "soleil", "solaire", "jua", "sola", "شمس", "شمسي", "धूप", "सूरज", "सोलर"],
  water: ["water", "rain", "wet", "damp", "moisture", "flood", "soaked", "agua", "lluvia", "mojado", "humedad",
    "eau", "pluie", "mouille", "humidite", "chuva", "molhado", "humidade", "maji", "mvua", "unyevu", "ماء", "مطر", "رطوبه", "पानी", "बारिश", "नमी", "भीगा"],
  beep: ["beep", "beeps", "beeping", "alarm", "pita", "pitido", "buzz", "buzzer",
    "bip", "sonne", "apita", "apito", "mlio", "inalia", "صفير", "يصفر", "बीप"],
  load: ["load", "overload", "appliance", "appliances", "sobrecarga",
    "surcharge", "carga", "mzigo", "حمل", "लोड", "ओवरलोड"],
  fan: ["fan", "blower", "ventilador",
    "ventilateur", "ventoinha", "feni", "مروحه", "पंखा"],
  heat: ["hot", "heat", "heats", "overheat", "overheats", "overheating", "warm", "caliente", "calienta",
    "chaud", "chauffe", "surchauffe", "quente", "aquece", "joto", "حار", "ساخن", "يسخن", "गर्म", "गरम"],
  screen: ["screen", "display", "pantalla", "lcd",
    "ecran", "ecra", "tela", "skrini", "شاشه", "स्क्रीन"],
  sound: ["sound", "hear", "audio", "voice", "volume", "quiet", "sonido", "oir", "escucha",
    "son", "som", "sauti", "صوت", "आवाज"],
  call: ["call", "calls", "caller", "llamada", "llamadas",
    "appel", "appels", "chamada", "chamadas", "مكالمه", "مكالمات", "कॉल"],
  speaker: ["speaker", "earpiece", "altavoz", "auricular",
    "haut-parleur", "ecouteur", "alto-falante", "auscultador", "spika", "سماعه", "स्पीकर"],
  light: ["light", "lights", "lamp", "bulb", "lantern", "torch", "led", "luz", "lampara", "foco", "linterna",
    "lampe", "lumiere", "ampoule", "lanterne", "lampada", "lanterna", "taa", "balbu", "مصباح", "ضوء", "لمبه", "लैंप", "बत्ती", "रोशनी", "बल्ब", "लाइट"],
  phone: ["phone", "phones", "mobile", "handset", "telefono", "celular", "movil",
    "telephone", "portable", "telefone", "telemovel", "simu", "هاتف", "جوال", "موبايل", "फोन", "मोबाइल"],
  usb: ["usb", "outlet"],
  loose: ["loose", "wobble", "wobbles", "wiggle", "angle", "shaken", "shake", "moved", "move", "flojo", "suelto",
    "desserre", "lache", "solto", "folgado", "legea", "مرتخي", "ढीला"],
  fuse: ["fuse", "fusible",
    "fusivel", "fyuzi", "فيوز", "منصهر", "फ्यूज"],
  percent: ["percent", "percentage", "porcentaje", "reading", "jumps", "%",
    "pourcentage", "percentagem", "asilimia", "نسبه", "प्रतिशत"],
  inverter: ["inverter", "inversor", "ups",
    "onduleur", "inveta", "عاكس", "انفرتر", "इन्वर्टर"],
  replace: ["replace", "replaced", "swap", "fit", "fitted", "new", "cambiar", "reemplazar", "nuevo",
    "remplacer", "remplace", "changer", "substituir", "trocar", "badilisha", "استبدال", "تغيير", "बदल", "बदलें", "बदला"],
  clean: ["clean", "cleaned", "brush", "limpiar", "limpio",
    "nettoyer", "nettoye", "limpar", "safisha", "تنظيف", "साफ"],
  solder: ["solder", "resolder", "reflow", "soldar",
    "souder", "ressouder", "soudure", "lehemu", "لحام", "सोल्डर"],
  runtime: ["last", "lasts", "runtime", "hour", "hours", "evening", "night", "dura", "horas", "noche",
    "heure", "heures", "nuit", "hora", "saa", "usiku", "ساعه", "ساعات", "ليل", "घंटा", "घंटे", "रात"],
};

const LOOKUP = new Map<string, string>();
for (const [concept, words] of Object.entries(CONCEPTS)) for (const w of words) {
  // The first concept to claim a word keeps it: "carga" is charge in Spanish and load in Portuguese.
  const word = fold(w);
  if (!LOOKUP.has(word)) LOOKUP.set(word, `c${concept}`);
}

const STOP = new Set(
  ("a an and are as at be been but by can did do does for from had has have he her his i in is it its me my no not of on or " +
    "our out she so than that the their them then there they this to too up was we were when which while will with you your " +
    "el la los las un una y o de del en es se que con para por su al lo le muy ya cuando pero fault cause fix parts step " +
    "le les des du est pas ne que qui dans sur avec mais une aux elle quand os as da dos das em um uma nao com mas quando esta wa na ni kwa za cha vya lakini " +
    "من في على علي عن الى الي هو هي مع لا ما بعد عند है हैं का की के में से को पर और यह वह नहीं नही भी ने हो जब")
    .split(" "),
);

const known = new Map<string, Set<string>>();

/** The same notes are compared on every search, so their terms are kept. */
export function terms(text: string): ReadonlySet<string> {
  const hit = known.get(text);
  if (hit) return hit;
  if (known.size > 5000) known.clear();
  const found = readTerms(text);
  known.set(text, found);
  return found;
}

function readTerms(text: string): Set<string> {
  let t = fold(text).replace(/\bsk-[0-9a-z]{6}\b/g, " ");
  const out = new Set<string>();
  for (const [re, concept] of PHRASES) {
    t = t.replace(re, (whole) => {
      out.add(concept.trim());
      return ` ${whole} `;
    });
  }
  for (const word of t.match(/[\p{L}\p{M}\d%]+/gu) ?? []) {
    if (STOP.has(word) || (word.length < 3 && word !== "%")) continue;
    // Arabic writes "the", "and" and "with" onto the word.
    out.add(LOOKUP.get(word) ?? LOOKUP.get(word.replace(/^(وال|بال|لل|ال|و|ب)/, "")) ?? word.replace(/(ing|ed|es|s)$/, ""));
  }
  return out;
}

/** How alike two short texts are, 0 to 1, by shared terms. */
export function likeness(a: string, b: string): number {
  const x = terms(a);
  const y = terms(b);
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / Math.sqrt(x.size * y.size);
}

/** The device is already filtered on, so naming it says nothing about which of its faults this is. */
const DEVICE_WORDS = new Set(["clight", "cphone", "cinverter", "kit", "csun"]);

/** The part of a complaint's words that a fix also uses, 0 to 1. */
export function sharedWords(complaint: string, fix: string): number {
  const said = [...terms(complaint)].filter((t) => !DEVICE_WORDS.has(t));
  const known = terms(fix);
  return said.length === 0 ? 0 : said.filter((t) => known.has(t)).length / said.length;
}

/** How to say each idea to a search that only knows English well. Ideas not listed go by their own name. */
const SAY: Record<string, string> = {
  dead: "will not turn on", off: "goes off", runtime: "does not last", nocharge: "does not charge", charge: "charging", panel: "solar panel",
  port: "charging port", light: "light", dim: "dim light", flicker: "flickers", sun: "sunlight", beep: "beeps", load: "overload", heat: "overheats",
  sound: "sound", call: "phone call", speaker: "earpiece speaker", loose: "loose when moved", percent: "battery percent", clean: "clean", usb: "USB",
};

/**
 * The repair words of a text, in English. Meko's search finds nothing for a complaint written in
 * Swahili or Hindi, so the ideas we know are added in words it does find.
 */
export function inEnglish(text: string): string {
  const ideas = [...terms(text)].filter((t) => t.startsWith("c") && NAMED.has(t.slice(1))).map((t) => t.slice(1));
  // "Does not charge" already says "charging".
  const said = ideas.filter((i) => !(i === "charge" && ideas.includes("nocharge")));
  return said.map((i) => SAY[i] ?? i).join(", ");
}
const NAMED = new Set([...Object.keys(CONCEPTS), "nocharge", "dead", "off", "runtime"]);
