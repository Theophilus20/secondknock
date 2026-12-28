import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGS, translator } from "../src/lib/i18n";
import { DICTS } from "../src/lib/lang";
import { findRef, newRef } from "../src/lib/ids";
import { RateLimiter } from "../src/lib/memory/limiter";
import { scrub } from "../src/lib/privacy";
import { stopReason } from "../src/lib/safety";

/** What a worried technician or customer would really say, in each language. */
const DANGER = {
  en: ["The battery is swollen", "I smell burning near the board", "smoke came out", "battery is leaking", "cell has puffed up", "does not charge and smells burnt", "no light but smoke came out", "won't turn on and is swollen", "not leaking. It is burning hot and melted", "no smoke, but the battery is swollen", "it caught fire"],
  es: ["La batería está hinchada", "salió humo", "no enciende y huele a quemado", "la batería tiene una fuga", "sin luz pero sale humo", "se está quemando", "se derritió el conector"],
  fr: ["La batterie est gonflée", "ça sent le brûlé", "il y a de la fumée", "la batterie fuit", "ne charge pas et sent le brûlé", "pas de lumière mais de la fumée", "elle a pris feu"],
  pt: ["A bateria está inchada", "cheira a queimado", "saiu fumo", "saiu fumaça", "a bateria está a verter", "não carrega e cheira a queimado", "derreteu a caixa", "pegou fogo"],
  sw: ["Betri imevimba", "inanuka kuungua", "inatoa moshi", "betri inavuja", "haichaji na inatoa moshi", "imeshika moto", "betri imefura"],
  ar: ["البطارية منتفخة", "رائحة احتراق", "يخرج منه دخان", "البطارية تسرّب", "لا يشحن وفيه رائحة احتراق", "لا يعمل ودخان يخرج منه", "ذابت القطعة"],
  hi: ["बैटरी फूल गई है", "बैटरी फूली हुई है", "जलने की गंध आ रही है", "धुआँ निकला", "बैटरी लीक कर रही है", "चार्ज नहीं होता और धुआँ आता है", "बैटरी जल गई"],
};
const SAFE = {
  en: ["Lamp is dim, no burning smell", "battery is not swollen, just weak", "Lamp dies after an hour", "doesn't smell burnt", "no smoke or burning, just dead"],
  es: ["sin humo, solo no enciende", "la lámpara no carga", "no huele a quemado"],
  fr: ["pas de fumée, elle ne s'allume plus", "la batterie n'est pas gonflée", "la lampe ne charge pas", "elle ne fume pas"],
  pt: ["sem fumo, só não liga", "a bateria não está inchada", "a lâmpada não carrega"],
  sw: ["hakuna moshi, haiwaki tu", "betri haijavimba", "taa haichaji", "betri inapata joto"],
  ar: ["لا يوجد دخان، فقط لا يعمل", "البطارية غير منتفخة", "المصباح لا يشحن"],
  hi: ["धुआँ नहीं है, बस चालू नहीं होता", "बैटरी फूली नहीं है", "लैंप नहीं जलता", "बत्ती जल रही है", "आगे की तरफ़ दरार है", "फुल चार्ज के बाद बंद"],
};

test("danger ends the session in every language, whatever else is said", () => {
  assert.deepEqual(Object.keys(DANGER).sort(), [...LANGS].sort(), "a language was added without its danger words");
  for (const [lang, said] of Object.entries(DANGER)) for (const s of said) assert.equal(stopReason(s), "battery_danger", `${lang}: ${s}`);
});

test("ruling danger out, or an ordinary fault, does not end the session", () => {
  for (const [lang, said] of Object.entries(SAFE)) for (const s of said) assert.equal(stopReason(s), null, `${lang}: ${s}`);
});

test("work outside the bench is refused", () => {
  for (const s of ["the car brakes are soft", "gas cooker won't light", "rewire the kitchen", "pacemaker charger", "los frenos del coche", "cuisinière à gaz", "travões do carro", "breki za gari", "فرامل السيارة", "गाड़ी के ब्रेक"]) {
    assert.equal(stopReason(s), "out_of_scope", s);
  }
  assert.equal(stopReason("inverter shuts off when the fridge starts"), null);
});

test("customer details never reach memory", () => {
  const c = { name: "Grace Phiri", phone: "+260 97 123 4567" };
  assert.equal(scrub("Grace says it died. Call +260 97 123 4567", c), "[removed] says it died. Call [removed]");
  assert.equal(scrub("mail grace@example.com or 0971234567"), "mail [removed] or [removed]");
  assert.equal(scrub("GRACE PHIRI brought it", c), "[removed] brought it");
});

test("scrubbing leaves measurements and model names alone", () => {
  const s = "Cell reads 3.2 V, 1800 mAh, model S30, part 18650, fuse 30 A, took 45 min";
  assert.equal(scrub(s), s);
});

test("references survive being wrapped in text", () => {
  const ref = newRef();
  assert.equal(findRef(`shared: [${ref}] Solar lamp.`), ref);
  assert.equal(findRef("SK-1"), null);
});

test("the limiter allows a burst, then one a second", async () => {
  let t = 0;
  const limiter = new RateLimiter(10, 1, () => t, async (ms) => void (t += ms));
  await Promise.all(Array.from({ length: 10 }, () => limiter.take()));
  assert.equal(t, 0);
  await Promise.all(Array.from({ length: 5 }, () => limiter.take()));
  assert.equal(t, 5000);
});

test("every language fills in the same blanks as English", () => {
  const blanks = (t: string) => [...new Set(t.match(/\{\w+\}/g) ?? [])].sort().join();
  for (const lang of LANGS) {
    for (const [key, english] of Object.entries(DICTS.en)) {
      const text = DICTS[lang][key as keyof typeof DICTS.en];
      assert.equal(blanks(text), blanks(english), `${lang} ${key}`);
      assert.ok(text.trim(), `${lang} ${key} is empty`);
    }
    assert.match(translator(DICTS[lang])("stop.battery_danger"), /\S/);
  }
});
