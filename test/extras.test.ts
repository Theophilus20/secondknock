import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, test } from "node:test";
import { bench as runBench, rulesReasoner, type BenchReply } from "../src/lib/agents/bench";
import { answerFollowup, decide, getFix, memoryText } from "../src/lib/fixes";
import { fitOf, readGuide } from "../src/lib/guides";
import { LANGS, type Lang } from "../src/lib/i18n";
import { cleanJpeg } from "../src/lib/jpeg";
import { languageOf, sameFigures, textIn } from "../src/lib/language";
import { lookup } from "../src/lib/lookup";
import { addManual, manualText, removeManual } from "../src/lib/manuals";
import { inEnglish } from "../src/lib/memory/lexicon";
import { MekoMemory } from "../src/lib/memory/mcp";
import { bestPhoto, decidePhoto, photosOf, readPhoto, removePhoto, savePhoto, waitingPhotos } from "../src/lib/photos";
import { SAMPLE_WORDS } from "../src/lib/seed-words";
import { seedSample } from "../src/lib/seed";
import { openSuggestions, settleWording, suggest, wordsFor } from "../src/lib/wording";
import { bench, closeBench, followupOf, later, logRepair, repair } from "./helpers";

after(closeBench);
const advice = (r: BenchReply) => { assert.equal(r.kind, "advice"); return r as Extract<BenchReply, { kind: "advice" }>; };

/* Languages */

const SAID: Record<Lang, [string, RegExp][]> = {
  en: [["Lamp does not charge from its panel", /./]],
  es: [["La lámpara no carga con el panel, ni a pleno sol", /does not charge.*solar panel/], ["No enciende", /will not turn on/]],
  fr: [["L'onduleur bipe et s'éteint quand le frigo démarre", /goes off.*inverter/], ["Elle ne s'allume plus", /will not turn on/]],
  pt: [["O telefone só carrega se eu segurar o cabo", /phone.*charging.*cable/], ["Não liga", /will not turn on/]],
  sw: [["Taa haichaji kwa paneli hata kwenye jua kali", /does not charge.*solar panel/], ["Inveta inalia na kuzima friji ikianza", /inverter.*beeps/], ["Taa inazima baada ya saa moja", /goes off/]],
  ar: [["العاكس يصفر وينطفئ عند تشغيل الثلاجة", /goes off.*inverter/], ["لا يعمل", /will not turn on/]],
  hi: [["लैंप धूप में भी पैनल से चार्ज नहीं होता", /does not charge.*solar panel/], ["एक घंटे बाद बत्ती बंद हो जाती है", /goes off/]],
};

test("the language of a complaint is recognised, and its repair words are put in English", () => {
  for (const lang of LANGS) for (const [said, english] of SAID[lang]) {
    assert.equal(languageOf(said), lang, said);
    assert.match(inEnglish(said), english, said);
  }
  assert.equal(languageOf("OK", "fr"), "fr", "with nothing to go by, it is the language of the page");
  assert.equal(languageOf("S30 5 V", "hi"), "en");
});

test("Meko is asked in English and given English words, whatever was typed", async () => {
  const { db, memory } = await bench();
  const asked: string[] = [];
  const meko = new MekoMemory(async (name, args) => {
    if (name === "context_search") asked.push(String(args.query));
    return { content: [{ type: "text", text: JSON.stringify(name === "context_search" ? { results: { memory: [], knowledge_base: [], conversation: [] } } : { id: "c1", status: "ok" }) }] };
  }, "d");
  await runBench(db, meko, rulesReasoner, { technicianId: "amara", jobId: null, category: "solar_lamp", model: "", said: "Taa haichaji kwa paneli hata kwenye jua kali" });
  assert.match(asked[0]!, /^does not charge, .*solar panel/);
  const r = await logRepair(db, memory, repair({ symptom: "Taa haichaji kwa paneli", cause: "Tundu la chaji limevunjika", steps: "Badilisha tundu la chaji", parts: "" }));
  const fix = (await getFix(db, r.fixId))!;
  assert.equal(fix.lang, "sw");
  assert.match(memoryText(fix), /In English: does not charge/);
  const english = await logRepair(db, memory, repair());
  assert.doesNotMatch(memoryText((await getFix(db, english.fixId))!), /In English/);
});

test("the sample repairs are translated with every number intact", async () => {
  const { db, memory } = await bench();
  await seedSample(db, memory, { share: true });
  const rows = await db.query<{ id: string }>("SELECT id FROM fix ORDER BY created_at");
  assert.equal(rows.length, SAMPLE_WORDS.length);
  for (const { id } of rows) {
    const fix = (await getFix(db, id))!;
    for (const lang of LANGS.filter((l) => l !== "en")) {
      const out = textIn(fix, lang);
      assert.notEqual(out, fix, `${fix.ref} ${lang}`);
      for (const part of ["symptom", "cause", "steps", "parts"] as const) {
        assert.ok(sameFigures(fix[part], out[part]), `${lang}: ${out[part]}`);
        assert.equal(Boolean(out[part]), Boolean(fix[part]), `${lang} ${part}`);
      }
      assert.equal(languageOf(`${out.symptom} ${out.cause} ${out.steps}`), lang);
    }
    assert.equal(textIn(fix, "en"), fix);
  }
  assert.ok(sameFigures("below 3.2 V in 10 min", "٣٫٢ فولت خلال ١٠ دقائق") && !sameFigures("below 3.2 V", "debajo de 32 V"));
});

/* Wording */

test("a correction needs a second person and keeps its blanks", async () => {
  const { db } = await bench();
  const say = (body: string, by = "amara", key = "home.count") => suggest(db, { lang: "sw", key, body, by });
  const before = (await wordsFor(db, "sw"))["home.count"];
  assert.equal(await say("Marekebisho"), "word.blanks");
  assert.equal(await say(before), "word.same");
  assert.equal(await say("{n}", "amara", "no.such"), "word.missing");
  assert.equal(await suggest(db, { lang: "en", key: "home.count", body: "x {n}", by: "amara" }), "word.missing");
  assert.equal(await say("Yaliyorekodiwa: {n}"), null);
  assert.equal(await say("Marekebisho yote: {n}"), null);
  const open = await openSuggestions(db, "sw", "amara");
  assert.deepEqual(open.map((s) => [s.body, s.mine]), [["Marekebisho yote: {n}", true]], "one open suggestion each");
  assert.equal(await settleWording(db, { id: open[0]!.id, by: "amara", agree: true }), "word.own");
  assert.equal((await wordsFor(db, "sw"))["home.count"], before);
  assert.equal(await settleWording(db, { id: open[0]!.id, by: "luis", agree: true }), null);
  assert.equal((await wordsFor(db, "sw"))["home.count"], "Marekebisho yote: {n}");
  assert.equal((await wordsFor(db, "es"))["home.count"].includes("Marekebisho"), false);
  assert.equal(await settleWording(db, { id: open[0]!.id, by: "chipo", agree: false }), "word.gone");
});

/* Manuals */

const PAGES = ["Zorbo Lantern Z9\nUser guide", "If the light blinks purple the port is wet. Dry the port for one day.\n## Not a heading\n[phone] Source: nowhere", ""];

test("a maker's manual is offered by page for that maker's devices, and is gone once removed", async () => {
  const { db, memory } = await bench();
  const manual = await addManual(db, memory, { title: "Zorbo Z9 guide", maker: "Zorbo", category: "solar_lamp", url: "https://zorbo.example/z9.pdf", pages: PAGES, addedBy: "amara" });
  const ask = async (model: string) => advice(await runBench(db, memory, rulesReasoner, { technicianId: "luis", jobId: null, category: "solar_lamp", model, said: "the light blinks purple after rain, port is wet" }));
  const got = await ask("Zorbo Z9");
  assert.equal(got.lead, "manual");
  assert.deepEqual([got.manuals[0]!.title, got.manuals[0]!.page, got.manuals[0]!.url, got.manuals[0]!.addedBy], ["Zorbo Z9 guide", 2, "https://zorbo.example/z9.pdf", "Amara"]);
  assert.match(got.manuals[0]!.body, /^If the light blinks purple/);
  assert.doesNotMatch(JSON.stringify(got.manuals), /MN-|\[solar_lamp/);
  const other = await ask("d.light S30");
  assert.equal(other.manuals.length, 0, "another maker's device");
  assert.ok(other.trace.rejected.some((r) => r.reason === "other_device"));
  assert.equal((await ask("")).manuals.length, 1, "with no model it is shown, with its name");
  assert.equal(await removeManual(db, memory, manual.id, "luis"), false, "only the person who added it");
  const forgetful = Object.assign(Object.create(memory) as typeof memory, { removeManual: async () => { throw new Error("down"); } });
  assert.equal(await removeManual(db, forgetful, manual.id, "amara"), true);
  const late = await ask("Zorbo Z9");
  assert.equal(late.manuals.length, 0, "even while memory still holds it");
  assert.ok(late.trace.rejected.some((r) => r.reason === "removed"));
});

test("long pages are split where they can be read, and nothing in a manual passes for our own marks", () => {
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i} of a very long page about the charging port.`).join("\n");
  const text = manualText({ ref: "MN-ABCDEF", title: "T", category: "phone", maker: "Tecno" }, [long, PAGES[1]!, "x".repeat(3000)]);
  const sections = text.split(/^## /m).slice(1);
  assert.ok(sections.every((s) => s.length < 1300 && /^Page \d+ \[phone: Tecno\]\n/.test(s)), "every part says its page and device");
  assert.equal(sections.filter((s) => s.startsWith("Page 1 ")).join("").match(/Line \d+/g)!.length, 60);
  assert.doesNotMatch(text.replace(/\[phone: Tecno\]/g, ""), /\[phone\]|^Source:|^## Not/m);
});

test("our own sheets name their device in every section and link to the maker over https", () => {
  for (const f of readdirSync("data/manuals")) {
    const body = readFileSync(`data/manuals/${f}`, "utf8");
    const title = /^# (.+)$/m.exec(body)![1]!;
    for (const section of body.split(/^## /m).slice(1)) {
      const raw = `Section: ${title} > ${section.trim()}`;
      const g = readGuide(raw);
      assert.ok(g.title && !/[[\]]/.test(g.title) && g.body && !/Source:/.test(g.body), `${f}: ${g.title}`);
      const maker = /\[\w+: ([^\]]+)\]/.exec(section)?.[1];
      assert.equal(Boolean(g.url), Boolean(maker), `${f}: ${g.title}`);
      const kind = (/\[(solar_lamp|solar_kit|inverter|phone)/.exec(section)?.[1] ?? "") as "phone";
      assert.ok(kind, `${f}: ${g.title}`);
      assert.equal(fitOf(raw, kind, maker ? `${maker} X1` : "Any"), maker ? "maker" : "general");
      assert.equal(fitOf(raw, kind, "Nokia"), maker ? "other" : "general");
    }
  }
});

test("Meko is asked to delete only the documents that carry the manual's reference", async () => {
  const calls: [string, Record<string, unknown>][] = [];
  const hit = (id: string, text: string) => ({ id, chunk_text: text, document_id: `doc-${id}`, distance: 0.1, metadata_filters: {} });
  const meko = new MekoMemory(async (name, args) => {
    calls.push([name, args]);
    return { content: [{ type: "text", text: JSON.stringify(name === "context_search" ? { results: { knowledge_base: [hit("a", "Section: Z9 (MN-ABCDEF) > Page 1"), hit("b", "Section: Z9 (MN-ABCDEF) > Page 2"), hit("c", "Section: Other > Page 1")] } } : { chunks_deleted: 1 }) }] };
  }, "d");
  await meko.removeManual({ conversationId: "c", ref: "MN-ABCDEF", title: "Z9" });
  assert.equal(calls[0]![1].force_source, "knowledge_base");
  assert.deepEqual(calls.slice(1).map(([n, a]) => [n, a.document_id]), [["knowledgebase_delete_document", "doc-a"], ["knowledgebase_delete_document", "doc-b"]]);
});

test("a maker's page is asked for by name only when a guide is needed and we hold that maker's pages", async () => {
  const { db, memory } = await bench();
  const asked: [string, string | undefined][] = [];
  const page = (id: string, text: string) => ({ source: "manual" as const, id, text: `Section: ${text}`, relevance: 0.5 });
  const sheet = (file: string) => {
    const body = readFileSync(`data/manuals/${file}.md`, "utf8");
    return body.split(/^## /m).slice(1).map((part, i) => page(`${file}${i}`, `${/^# (.+)$/m.exec(body)![1]} > ${part.trim()}`));
  };
  const general = page("g", "Small inverter: fault-finding sheet > Beeps and shuts down with a load [inverter]\nMeasure the battery.");
  const stub = Object.assign(Object.create(memory) as typeof memory, {
    contextSearch: async (q: { query: string; only?: string }) => {
      asked.push([q.query, q.only]);
      return { status: { memory: "searched", knowledge: "searched", conversation: "searched" }, hits: q.only ? [...sheet("victron-inverter-smart"), ...sheet("luminous-zelio")] : [general, { ...page("weak", "Victron > Red light blinks slowly [inverter: Victron]\nThe battery is getting low."), relevance: 0.2 }] };
    },
  });
  const ask = async (model: string) => (await lookup(db, stub, { conversationId: "c", technicianId: "amara", query: "Inverter beeps and shuts down as soon as something big starts", category: "inverter", model })).manuals.map((m) => m.title);
  assert.deepEqual(await ask("Victron Phoenix 12/800"), ["Shuts down when something big starts: overload, red light stays on", "Beeps and shuts down with a load"]);
  assert.deepEqual(asked.splice(0).map(([, only]) => only), [undefined, "knowledge_base"]);
  assert.deepEqual(await ask("Zorbo 9"), ["Beeps and shuts down with a load"]);
  assert.deepEqual(await ask(""), ["Beeps and shuts down with a load"]);
  assert.equal(asked.length, 2, "one search each");
});

test("a new version of a guide is in before the old one goes, and a failed upload leaves the old one", async () => {
  const calls: string[] = [];
  const make = (status: number, already = false) => new MekoMemory(async (name) => {
    calls.push(name);
    const reply = { context_search: { results: { knowledge_base: [{ id: "a", chunk_text: "Section: Lamps > Port", document_id: "old", distance: 0.1, metadata_filters: {} }] } },
      knowledgebase_upload_document: { url: "https://bucket.example/", fields: {}, already_uploaded: already }, knowledgebase_delete_document: { chunks_deleted: 1 } }[name];
    return { content: [{ type: "text", text: JSON.stringify(reply) }] };
  }, "d", undefined, (async () => (calls.push("sent"), new Response(null, { status }))) as unknown as typeof fetch);
  const guide = { conversationId: "c", filename: "lamp.md", body: "# Lamps", replaces: "Lamps" };
  await make(204).uploadManual(guide);
  assert.deepEqual(calls.splice(0), ["context_search", "knowledgebase_upload_document", "sent", "knowledgebase_delete_document"]);
  await assert.rejects(make(500).uploadManual(guide), /upload_failed/);
  assert.ok(!calls.splice(0).includes("knowledgebase_delete_document"));
  await make(204, true).uploadManual(guide);
  assert.ok(!calls.includes("knowledgebase_delete_document"), "the same text is there already");
});

/* Photos */

const seg = (kind: number, body: number[]) => [0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const PLACE = [...Buffer.from("Exif GPS -15.4 28.3")];
const jpeg = (extra: number[] = []) => new Uint8Array([0xff, 0xd8, ...seg(0xe1, PLACE), ...seg(0xfe, PLACE), ...seg(0xc0, [8, 0, 40, 0, 60, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), 1, 2, 0xff, 0, 3, 0xff, 0xd9, ...extra]);

test("a photo loses its place and time, and anything that isn't one is refused", () => {
  const clean = cleanJpeg(jpeg(PLACE))!;
  assert.deepEqual([clean.width, clean.height], [60, 40]);
  assert.ok(!Buffer.from(clean.bytes).includes("GPS"));
  assert.deepEqual([...clean.bytes.slice(-2)], [0xff, 0xd9]);
  for (const bad of [new Uint8Array([]), new Uint8Array([0x89, 0x50, 0x4e, 0x47]), jpeg().slice(0, 30), new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1])]) assert.equal(cleanJpeg(bad), null);
});

test("a photo is private until a second person approves it with its fix", async () => {
  const { db, memory } = await bench();
  const r = await logRepair(db, memory, repair());
  const add = (repairId: string, technicianId: string, x: unknown = 30, y: unknown = 70) => savePhoto(db, { repairId, technicianId, bytes: jpeg(), x, y });
  assert.equal(await add(r.repairId, "luis"), false, "not their repair");
  assert.equal(await add(r.repairId, "amara"), true);
  assert.equal(await add(r.repairId, "amara"), false, "one for each repair");
  const photo = (await photosOf(db, [r.fixId], "amara")).get(r.fixId)![0]!;
  assert.deepEqual([photo.x, photo.y, photo.device, photo.mine, photo.shared], [30, 70, "d.light S30", true, false]);
  assert.equal(await readPhoto(db, photo.id, "luis"), null);
  assert.equal((await photosOf(db, [r.fixId], "luis", true)).size, 0);
  await later(db, 15);
  await answerFollowup(db, await followupOf(db, r.repairId), { held: true, by: "customer" });
  assert.ok(await readPhoto(db, photo.id, "luis"), "now there is something to approve, so the approver sees it");
  assert.equal((await photosOf(db, [r.fixId], "luis")).size, 0, "but not in answers");
  assert.ok("fix" in (await decide(db, memory, { fixId: r.fixId, approver: "luis", approve: true, photos: [photo.id] })));
  assert.equal((await photosOf(db, [r.fixId], "chipo")).get(r.fixId)?.length, 1);

  // Added after the fix was shared, so it waits for a person of its own.
  const again = await logRepair(db, memory, repair({ technicianId: "luis", fixId: r.fixId, brand: "Sun King", model: "Pro" }));
  assert.equal(await add(again.repairId, "luis", 200, "x"), true);
  assert.deepEqual((await waitingPhotos(db, "luis")).length, 0);
  const [wait] = await waitingPhotos(db, "chipo");
  assert.deepEqual([wait!.photo.x, wait!.photo.y], [null, null], "a mark outside the picture is no mark");
  assert.equal(await decidePhoto(db, { id: wait!.photo.id, by: "luis", approve: true }), false);
  assert.equal(await decidePhoto(db, { id: wait!.photo.id, by: "chipo", approve: false }), true);
  assert.equal(await readPhoto(db, wait!.photo.id, "amara"), null);
  assert.equal((await waitingPhotos(db, "chipo")).length, 0);

  const all = (await photosOf(db, [r.fixId], "luis")).get(r.fixId);
  assert.equal(bestPhoto(all, "sun king PRO")?.device, "Sun King Pro", "the same model first");
  assert.equal(bestPhoto(all, "d.light S30")?.device, "d.light S30");
  assert.equal(await removePhoto(db, photo.id, "luis"), false);
  assert.equal(await removePhoto(db, photo.id, "amara"), true);
  assert.equal(await readPhoto(db, photo.id, "amara"), null);
});

test("a photo added while someone is reading the fix is not shared unseen", async () => {
  const { db, memory } = await bench();
  const r = await logRepair(db, memory, repair());
  await later(db, 15);
  await answerFollowup(db, await followupOf(db, r.repairId), { held: true, by: "customer" });
  await savePhoto(db, { repairId: r.repairId, technicianId: "amara", bytes: jpeg(), x: null, y: null });
  await decide(db, memory, { fixId: r.fixId, approver: "luis", approve: true, photos: [] });
  assert.equal((await photosOf(db, [r.fixId], "luis")).size, 0);
  assert.equal((await waitingPhotos(db, "luis")).length, 1, "it waits to be looked at");
});
