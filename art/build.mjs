/**
 * Draws every device picture from the 3D models: closed, taken apart, and each part lit up.
 * Only needed when a model changes. The pictures it makes are saved in the repository.
 *
 *   npm run art [name ...]     BROWSER=/path/to/chrome-or-edge
 *
 * PLACES=1 only measures where each part sits, which takes seconds.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import sharp from "sharp";
import { VIEWS as CAMERA } from "../src/three/models.js";
import { result, withPage } from "./browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, "..", "public", "devices");
const placesFile = path.join(here, "..", "src", "lib", "device-places.json");
const draft = process.env.DRAFT ? 0.5 : 1;
const PARTS = {
  "lamp-open": ["port", "battery", "switch", "cable", "led", "board"],
  "phone-open": ["port", "battery", "earpiece", "board", "screen"],
  "inverter-open": ["terminals", "fuse", "fan", "battery", "capacitor", "board"],
  "kit-open": ["cable", "battery", "usb", "lamp", "panel", "board"],
};
const VIEWS = Object.fromEntries(Object.entries(CAMERA).map(([name, v]) => [name, { ...v, n: 16, ...(PARTS[name] ? { litN: 16, feather: 60, parts: PARTS[name] } : { feather: 90 }) }]));

/** Shadows fade out before the edge of the picture, so no square shows on the page. */
async function save(dataUrl, view, file, feather) {
  const all = sharp(Buffer.from(dataUrl.split(",")[1], "base64"));
  const [x, y, w, h] = view.crop ?? [0, 0, 1, 1];
  const width = Math.round(view.W * w), height = Math.round(view.H * h);
  const { data } = await all.extract({ left: Math.round(view.W * x), top: Math.round(view.H * y), width, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const f = feather * draft;
  if (f) for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) data[(j * width + i) * 4 + 3] *= Math.min(1, i / f, j / f, (width - 1 - i) / f, (height - 1 - j) / f);
  const out = await sharp(data, { raw: { width, height, channels: 4 } }).resize({ width: Math.min(width, 1377) }).webp({ quality: feather ? 86 : 80, effort: 5 }).toFile(file);
  console.log(path.basename(file), `${out.width}x${out.height}`, `${Math.round(out.size / 1024)} KB`);
}

const wanted = process.argv.slice(2);
const places = existsSync(placesFile) ? JSON.parse(readFileSync(placesFile, "utf8")) : {};
await withPage(async ({ work, send }) => {
  buildSync({ entryPoints: [path.join(here, "render.js")], bundle: true, format: "iife", outfile: path.join(work, "bundle.js"), logLevel: "error" });
  writeFileSync(path.join(work, "r.html"), '<!doctype html><meta charset="utf-8"><body><script src="bundle.js"></script>');
  for (const [name, v] of Object.entries(VIEWS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const quick = process.env.PLACES === "1";
    const view = { ...v, name, W: Math.round(v.W * draft), H: Math.round(v.H * draft), n: quick ? 1 : draft < 1 ? 16 : v.n, litN: quick ? 1 : draft < 1 ? 4 : v.litN };
    const began = Date.now();
    await send("Page.navigate", { url: `${pathToFileURL(path.join(work, "r.html"))}?${name}#${encodeURIComponent(JSON.stringify(view))}` });
    const { shots, at } = JSON.parse(await result(send, `location.search === "?${name}" && window.drawn`));
    if (!quick) await save(shots.base, view, path.join(pub, `${name}.webp`), v.feather);
    if (!quick) for (const part of v.parts ?? []) await save(shots[part], view, path.join(pub, `${name}-${part}.webp`), 0);
    if (v.parts) {
      const [x, y, w, h] = v.crop ?? [0, 0, 1, 1];
      const pc = (n) => Math.round(n * 1000) / 10;
      places[name.replace("-open", "")] = Object.fromEntries(Object.entries(at).map(([p, [x0, y0, x1, y1]]) => [p, [pc((x0 - x) / w), pc((y0 - y) / h), pc((x1 - x) / w), pc((y1 - y) / h)]]));
    }
    console.log(name, `${Math.round((Date.now() - began) / 1000)} s`);
  }
  writeFileSync(placesFile, `${JSON.stringify(places, null, 1).replace(/\[\s+([^\]]+?)\s+\]/g, (_, n) => `[${n.replace(/\s+/g, " ")}]`)}\n`);
});
