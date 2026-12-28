import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { ART, KINDS, partOf, placeOf, sentences, SYMPTOMS, type Part } from "../src/lib/devices";
import places from "../src/lib/device-places.json";
import { stopReason, type Category } from "../src/lib/safety";
import { symptomOf } from "../src/lib/tallies";

const faults = JSON.parse(readFileSync("data/faults.json", "utf8")) as { faults: { id: string; category: Category; cause: string }[] };

test("each known fault lights the part that is broken", () => {
  const want: Record<string, Part> = {
    F01: "battery", F02: "port", F03: "switch", F04: "cable", F05: "led", F06: "board", F07: "battery", F08: "cable",
    F09: "lamp", F10: "usb", F11: "terminals", F12: "fuse", F13: "fan", F14: "port", F15: "battery", F16: "earpiece",
  };
  for (const f of faults.faults) assert.equal(partOf(f.category, { cause: f.cause, parts: "" }), want[f.id], `${f.id}: ${f.cause}`);
});

test("a cause written in another language lights the same part", () => {
  const port = ["Puerto de carga roto", "Prise de charge dessoudée", "Entrada de carga partida", "Tundu la kuchaji limevunjika", "منفذ الشحن مكسور", "चार्जिंग पोर्ट टूटा हुआ"];
  for (const cause of port) assert.equal(partOf("solar_lamp", { cause, parts: "" }), "port", cause);
  const battery = ["Batería gastada", "Batterie usée", "Bateria gasta", "Betri imechoka", "البطارية تالفة", "बैटरी ख़राब"];
  for (const cause of battery) assert.equal(partOf("phone", { cause, parts: "" }), "battery", cause);
});

test("nothing is lit when the fix doesn't name a part", () => {
  assert.equal(partOf("solar_lamp", { cause: "Left in a drawer for a year", parts: "" }), null);
  assert.equal(partOf("solar_lamp", { cause: "Worn out", parts: "Charging port" }), "port", "the parts used can say");
});

test("every part that can be lit has a picture and a place on it", () => {
  for (const k of KINDS) {
    assert.ok(existsSync(`public/devices/${ART[k]}.webp`) && existsSync(`public/devices/${ART[k]}-open.webp`), k);
    const parts = Object.keys((places as Record<string, object>)[ART[k]]!) as Part[];
    assert.ok(parts.includes("battery"), `${k}: the warnings point at the battery`);
    for (const p of parts) {
      assert.ok(existsSync(`public/devices/${ART[k]}-open-${p}.webp`), `${k} ${p}`);
      const [x0, y0, x1, y1] = placeOf(k, p);
      assert.ok(0 <= x0 && x0 < x1 && x1 <= 100 && 0 <= y0 && y0 < y1 && y1 <= 100, `${k} ${p}`);
    }
  }
  assert.throws(() => placeOf("phone", "fuse"));
});

test("a tapped symptom is searchable, counted under itself, and never mistaken for danger", () => {
  for (const k of KINDS) {
    for (const s of SYMPTOMS[k]) {
      assert.equal(stopReason(s.query), null, s.query);
      const counted = symptomOf(k, s.query);
      if (s.key !== "sym.one_lamp") assert.equal(counted, s.key, s.query);
    }
  }
});

test("steps split at sentences, not at decimal points", () => {
  assert.deepEqual(sentences("Look for 5.6 V at the plug. Replace the port, then test."), ["Look for 5.6 V at the plug.", "Replace the port, then test."]);
  assert.deepEqual(sentences("बैटरी निकालें। नई लगाएँ।").length, 2);
  assert.deepEqual(sentences("Fit a new cell"), ["Fit a new cell"]);
});
