/**
 * Draws every file the logo needs: browser tab, phone icons, README and link preview.
 *
 *   node art/logo.mjs     BROWSER=/path/to/chrome-or-edge
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { result, withPage } from "./browser.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const HOOK = "M49.5 12.2H23.6a9.9 9.9 0 0 0 0 19.8H32";
/** The gap between the two hooks is cut out, so any background shows through. */
const mark = (ink) => `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><path fill="#fff" d="M0 0h64v64H0z"/><path d="M32 32h6" stroke="#000" stroke-width="18.7" stroke-linecap="round"/></mask><g fill="none" stroke-width="13.5" stroke-linecap="round"><g mask="url(#m)"><path d="${HOOK}" stroke="${ink}"/></g><path d="${HOOK}" transform="rotate(180 32 32)" stroke="#ff5a2a"/></g>`;
const plain = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="6 5 52 54" width="104" height="108">${mark(ink)}</svg>\n`;
const tile = (radius, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#0b0b0b"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${mark("#fff")}</g></svg>\n`;

writeFileSync(at("src/app/icon.svg"), tile(15, 0.8));
writeFileSync(at("docs/logo.svg"), plain("#0b0b0b"));
writeFileSync(at("docs/logo-dark.svg"), plain("#f4f4f4"));
const png = (size, scale, file) => sharp(Buffer.from(tile(0, scale)), { density: (72 * size) / 64 }).resize(size, size).png({ palette: true }).toFile(file);
await Promise.all([png(180, 0.7, at("src/app/apple-icon.png")), png(192, 0.62, at("public/icon-192.png")), png(512, 0.62, at("public/icon-512.png"))]);

const url = (...p) => pathToFileURL(at(...p)).href;
await withPage(async ({ work, send }) => {
writeFileSync(path.join(work, "p.html"), `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:A;src:url(${url("node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-standard-normal.woff2")});font-weight:100 800;font-stretch:75% 125%}
body{margin:0;width:1200px;height:630px;overflow:hidden;background:#fff;color:#0b0b0b;font-family:A;position:relative}
div{position:absolute;left:72px;top:150px;width:520px}svg{display:block;width:118px;height:auto}
h1{font-size:76px;font-weight:790;font-stretch:112%;letter-spacing:-.025em;line-height:1;margin:36px 0 20px}p{font-size:33px;line-height:1.3;color:#595959;margin:0}
img{position:absolute;right:-8px;top:104px;width:640px}</style>
<img src="${url("public/devices/lamp-open.webp")}"><img src="${url("public/devices/lamp-open-port.webp")}"><div>${plain("#0b0b0b")}<h1>Secondknock</h1><p>Repair advice that shows whether each fix was still working 14 days later.</p></div>`);
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: pathToFileURL(path.join(work, "p.html")).href });
await result(send, 'document.readyState === "complete" && document.fonts.status === "loaded" && [...document.images].length === 2 && [...document.images].every((i) => i.complete)');
const { data } = await send("Page.captureScreenshot", { format: "png" });
await sharp(Buffer.from(data, "base64")).png({ palette: true, quality: 90 }).toFile(at("src/app/opengraph-image.png"));
});
console.log("Logo files written");
