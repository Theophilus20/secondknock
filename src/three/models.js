import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
/** The four devices, whole and opened, built in code. The still pictures and the live view both use these. */
const mat = (color, o = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.45, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.4, ...o });
export const M = {
  white: mat("#eceae4"), blue: mat("#1f4fc4", { roughness: 0.38 }), dark: mat("#23262b", { roughness: 0.6 }), rubber: mat("#15171a", { roughness: 0.85, clearcoat: 0 }),
  lens: mat("#fff6e2", { roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.15 }), metal: mat("#c9ccd0", { metalness: 1, roughness: 0.28, clearcoat: 0 }), brass: mat("#d8b56a", { metalness: 1, roughness: 0.3, clearcoat: 0 }),
  pcb: mat("#12613f", { roughness: 0.35, clearcoat: 0.5 }), chip: mat("#1a1b1e", { roughness: 0.55 }), wrap: mat("#2f9d8f", { roughness: 0.3, clearcoat: 0.6 }), board: mat("#f4f4ef", { roughness: 0.4 }), phosphor: mat("#f2c641", { roughness: 0.3 }),
  red: mat("#d42a20", { roughness: 0.4 }), lead: mat("#8f2f28", { roughness: 0.5 }), copper: mat("#b8703a", { metalness: 0.8, roughness: 0.35, clearcoat: 0 }), pale: mat("#cfd3d8", { roughness: 0.5 }), steel: mat("#5d646d", { metalness: 0.35, roughness: 0.5 }), glass: mat("#0b0d11", { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }),
};
const add = (g, geo, m, x = 0, y = 0, z = 0, r) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const box = (w, h, d, r = 0.1) => new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const cyl = (r, h, s = 48, r2 = r) => new T.CylinderGeometry(r, r2, h, s);
function rr(w, h, r) { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
const slab = (shape, d, b = 0.18) => { const g = new T.ExtrudeGeometry(shape, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 5, curveSegments: 40 }); g.translate(0, 0, b); return g; };
const hole = (shape, r, x = 0, y = 0) => { const p = new T.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); shape.holes.push(p); return shape; };
const wire = (g, pts, r, m) => add(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 90, r, 12), m);
const paint = (w, h, f) => { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d"), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

/** Lamp parts along z. gap 0 is the closed lamp. Each part keeps its name so one can be lit. */
export function lamp(gap = 0) {
  const g = new T.Group(); const at = (name, z) => { const p = new T.Group(); p.name = name; p.position.z = z; g.add(p); return p; };
  const G = gap;
  const front = at("front", 1.7 + 7.4 * G);
  add(front, slab(hole(rr(10, 10, 2.6), 3.75), 1.25, 0.32), M.white); add(front, new T.TorusGeometry(3.78, 0.13, 16, 90), M.metal, 0, 0, 1.12);
  const l = new T.SphereGeometry(6.2, 64, 32, 0, Math.PI * 2, 0, 0.655); l.rotateX(Math.PI / 2); add(front, l, M.lens, 0, 0, -4.05); add(front, cyl(0.42, 0.3), M.blue, 3.9, -3.9, 1.2, [Math.PI / 2, 0, 0]);
  const led = at("led", 1.35 + 4.7 * G); add(led, cyl(3.4, 0.16, 64), M.board, 0, 0, 0, [Math.PI / 2, 0, 0]);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < (ring ? 10 : 4); i++) { const a = (i / (ring ? 10 : 4)) * Math.PI * 2, r = ring ? 2.45 : 1; add(led, box(0.62, 0.62, 0.16, 0.04), M.white, Math.cos(a) * r, Math.sin(a) * r, 0.14, [0, 0, a]); add(led, cyl(0.21, 0.06), M.phosphor, Math.cos(a) * r, Math.sin(a) * r, 0.23, [Math.PI / 2, 0, 0]); }
  const cell = at("battery", 1.05 + 1.7 * G); const cy = G ? 0 : -0.2;
  add(cell, cyl(0.92, 6.1, 64), M.wrap, 0, cy, 0, [0, 0, Math.PI / 2]); add(cell, cyl(0.9, 6.5, 64), M.metal, 0, cy, 0, [0, 0, Math.PI / 2]); add(cell, cyl(0.34, 0.24), M.metal, 3.35, cy, 0, [0, 0, Math.PI / 2]);
  const label = paint(512, 256, (c) => { c.fillStyle = "#2f9d8f"; c.fillRect(0, 0, 512, 256); c.fillStyle = "#fff"; c.font = "600 74px Arial"; c.fillText("LiFePO4", 60, 118); c.font = "500 46px Arial"; c.fillText("3.2 V  1800 mAh", 60, 186); });
  const lab = new T.CylinderGeometry(0.935, 0.935, 5, 48, 1, true, -1.1, 2.2); const lm = M.wrap.clone(); lm.map = label; lm.color.set("#fff"); label.center.set(0.5, 0.5); label.rotation = Math.PI / 2; add(cell, lab, lm, 0, cy, 0, [0, 0, Math.PI / 2]).rotation.set(0, 0, -Math.PI / 2);
  const pcb = at("board", 0.75 - 1.9 * G); if (G) pcb.rotation.z = Math.PI; add(pcb, slab(hole(hole(hole(hole(rr(7.6, 6, 0.5), 0.2, -3.35, 2.55), 0.2, 3.35, 2.55), 0.2, -3.35, -2.55), 0.2, 3.35, -2.55), 0.18, 0.03), M.pcb);
  for (const [x, y] of [[-3.35, 2.55], [3.35, 2.55], [-3.35, -2.55], [3.35, -2.55]]) add(pcb, new T.TorusGeometry(0.27, 0.06, 10, 32), M.brass, x, y, 0.19);
  add(pcb, box(1.5, 1.5, 0.26, 0.04), M.chip, -0.9, 0.8, 0.3); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { add(pcb, box(0.09, 0.3, 0.06, 0.02), M.metal, -1.5 + i * 0.2, 0.8 + s * 0.86, 0.22); add(pcb, box(0.3, 0.09, 0.06, 0.02), M.metal, -0.9 + s * 0.86, 0.2 + i * 0.2, 0.22); }
  for (const [x, y] of [[1.5, 1.6], [2.7, 1.6]]) { add(pcb, cyl(0.45, 0.95), M.metal, x, y, 0.65, [Math.PI / 2, 0, 0]); add(pcb, cyl(0.46, 0.7), M.dark, x, y, 0.5, [Math.PI / 2, 0, 0]); }
  const sw = new T.Group(); sw.name = "switch"; pcb.add(sw); add(sw, box(1.1, 1.1, 0.5, 0.1), M.dark, 1.6, -0.1, 0.42); add(sw, cyl(0.38, 0.1), M.brass, 1.6, -0.1, 0.7, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) add(pcb, box(0.32, 0.17, 0.12, 0.03), i % 3 ? M.chip : M.brass, -2.9 + (i % 6) * 0.5, i < 6 ? -0.75 : -1.25, 0.24);
  add(pcb, box(0.8, 0.5, 0.5, 0.05), M.white, -2.9, 1.5, 0.4);
  const port = new T.Group(); port.name = "port"; port.position.set(0.9, -2.55, 0.62); pcb.add(port);
  add(port, box(1.7, 1.45, 1, 0.08), M.metal); add(port, box(1.24, 0.1, 0.5, 0.05), M.rubber, 0, -0.71, 0); add(port, box(0.86, 0.12, 0.13, 0.02), M.brass, 0, -0.74, 0.02);
  if (G) {
    // From the white socket on the board to the two ends of the cell.
    const lead = at("cable", 0), z = 0.75 - 1.9 * G + 0.6;
    wire(lead, [[2.9, -1.4, z], [3.6, -1.6, z + 0.9], [4.2, -1, z + 2], [3.7, -0.2, z + 2.85], [3.45, 0, z + 2.9]], 0.11, M.lead);
    wire(lead, [[2.7, -1.6, z], [1.5, -2.6, z + 1], [-2, -2.4, z + 1.9], [-3.8, -1.2, z + 2.7], [-3.3, 0, z + 2.9]], 0.11, M.rubber);
  }
  const back = at("back", -6.2 * G); const ringS = rr(10, 10, 2.6); const inner = rr(9.1, 9.1, 2.2); ringS.holes.push(new T.Path(inner.getPoints(40).reverse()));
  add(back, slab(ringS, 1.75, 0.12), M.blue); add(back, slab(rr(9.9, 9.9, 2.55), 0.4, 0.18), M.blue, 0, 0, -0.1); for (const [x, y] of [[-3.35, 2.55], [3.35, 2.55], [-3.35, -2.55], [3.35, -2.55]]) add(back, cyl(0.42, 0.7), M.blue, x, y, 0.5, [Math.PI / 2, 0, 0]);
  if (!G) { const h = new T.TorusGeometry(4.2, 0.19, 16, 80, Math.PI); add(back, h, M.metal, 0, 4.4, 0.9); }
  if (G) { const sc = at("screws", -8.6 * G); for (const [x, y] of [[-3.35, 2.55], [3.35, 2.55], [-3.35, -2.55], [3.35, -2.55]]) { add(sc, cyl(0.42, 0.24, 40), M.metal, x, y, -0.5, [Math.PI / 2, 0, 0]); add(sc, cyl(0.17, 1.3, 24, 0.06), M.metal, x, y, 0.2, [-Math.PI / 2, 0, 0]); add(sc, box(0.5, 0.1, 0.1, 0.01), M.rubber, x, y, -0.6); add(sc, box(0.1, 0.5, 0.1, 0.01), M.rubber, x, y, -0.6); } }
  return g;
}
function lowBattery() {
  const scr = paint(720, 1500, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, "#10203a"); q.addColorStop(1, "#0a0d14"); c.fillStyle = q; c.fillRect(0, 0, w, h); c.strokeStyle = "#e8edf5"; c.lineWidth = 16; c.beginPath(); c.roundRect(230, 560, 260, 380, 46); c.stroke(); c.fillStyle = "#e8edf5"; c.fillRect(310, 522, 100, 34); c.fillStyle = "#e5392c"; c.beginPath(); c.roundRect(258, 852, 204, 60, 16); c.fill(); c.fillStyle = "#e8edf5"; c.font = "600 74px Arial"; c.textAlign = "center"; c.fillText("2%", 360, 1050); });
  const m = M.glass.clone(); m.map = scr; m.color.set("#fff"); m.emissive.set("#fff"); m.emissiveMap = scr; m.emissiveIntensity = 0.6; const s = new T.ShapeGeometry(rr(6.7, 14.5, 0.9), 40); const uv = s.attributes.uv, p = s.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 6.7 + 0.5, p.getY(i) / 14.5 + 0.5);
  return [s, m];
}
export function phone() {
  const g = new T.Group(); add(g, slab(rr(7.2, 15, 1.05), 0.86, 0.2), M.steel); 
  add(g, ...lowBattery(), 0, 0, 0.872); add(g, cyl(0.16, 0.02), M.rubber, 0, 6.75, 0.88, [Math.PI / 2, 0, 0]); add(g, box(0.14, 1.5, 0.3, 0.06), M.metal, 3.62, 2.6, 0.43);
  wire(g, [[0, -7.4, 0.43], [0, -9, 0.43], [0.6, -11, 0.3], [3.2, -12, 0.25], [5.8, -10.4, 0.25], [6.6, -7.4, 0.35]], 0.17, M.white); add(g, box(1.5, 2.2, 0.8, 0.15), M.white, 6.85, -6.2, 0.4, [0, 0, -0.2]); add(g, box(1.15, 1.3, 0.45, 0.04), M.metal, 7.15, -4.6, 0.4, [0, 0, -0.2]); add(g, box(1.25, 1.6, 0.6, 0.15), M.white, 0, -8.2, 0.43); return g;
}
export function inverter() {
  const g = new T.Group(); add(g, box(22, 13, 8, 0.7), M.steel, 0, 0, 4); add(g, box(22.3, 2.4, 8.3, 0.5), M.dark, 0, -5.4, 4); add(g, box(22.3, 2.4, 8.3, 0.5), M.dark, 0, 5.4, 4);
  for (let i = 0; i < 11; i++) add(g, box(0.42, 6.2, 0.3, 0.12), M.rubber, 1.6 + i * 0.82, 0, 8.0);
  const lcd = paint(512, 300, (c) => { c.fillStyle = "#b9d0a4"; c.fillRect(0, 0, 512, 300); c.fillStyle = "#1b2a16"; c.font = "700 150px Consolas, monospace"; c.fillText("11.2V", 34, 160); c.font = "600 70px Consolas, monospace"; c.fillText("LOW BATT", 40, 256); });
  add(g, box(7.4, 4.8, 0.4, 0.25), M.dark, -5.6, 0.7, 8.05); const m = mat("#fff", { map: lcd, roughness: 0.25 }); add(g, new T.PlaneGeometry(6.2, 3.6), m, -5.6, 0.7, 8.27); add(g, cyl(0.6, 0.4), M.red, -8.2, -2.9, 8.1, [Math.PI / 2, 0, 0]); add(g, cyl(0.6, 0.4), M.white, -6.2, -2.9, 8.1, [Math.PI / 2, 0, 0]);
  wire(g, [[-11, -3, 5], [-14, -3.4, 4.4], [-16, -6, 1], [-14.5, -9.6, 0.5], [-9, -10.4, 0.5]], 0.5, M.red); wire(g, [[-11, 0, 5], [-14.6, 0, 4.2], [-17.6, -4, 0.9], [-16.2, -10.8, 0.5], [-9, -12.2, 0.5]], 0.5, M.rubber); add(g, cyl(0.75, 1.6), M.brass, -8.6, -10.4, 0.6, [0, 0, Math.PI / 2]); add(g, cyl(0.75, 1.6), M.brass, -8.6, -12.2, 0.6, [0, 0, Math.PI / 2]); return g;
}
export function kit() {
  const g = new T.Group();
  const cells = paint(1024, 740, (c, w, h) => { c.fillStyle = "#0f1f45"; c.fillRect(0, 0, w, h); for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) { const q = c.createLinearGradient(x * w / 6, y * h / 4, (x + 1) * w / 6, (y + 1) * h / 4); q.addColorStop(0, "#1c3672"); q.addColorStop(1, "#122450"); c.fillStyle = q; c.fillRect(x * w / 6 + 5, y * h / 4 + 5, w / 6 - 10, h / 4 - 10); c.fillStyle = "#b9c4d6"; c.fillRect(x * w / 6 + w / 18, y * h / 4 + 5, 5, h / 4 - 10); c.fillRect(x * w / 6 + w / 9, y * h / 4 + 5, 5, h / 4 - 10); } });
  const pm = M.glass.clone(); pm.map = cells; pm.color.set("#fff"); pm.roughness = 0.18; const panel = new T.Group(); panel.position.set(-3, 5.6, 0); g.add(panel); add(panel, box(19, 13, 0.9, 0.12), M.metal, 0, 0, 0.45); add(panel, new T.PlaneGeometry(18, 12), pm, 0, 0, 0.92);
  add(g, box(11.5, 7.6, 3.6, 0.8), M.white, 2.6, -6.4, 1.8); add(g, box(10.4, 6.5, 0.4, 0.3), M.blue, 2.6, -6.4, 3.55); for (let i = 0; i < 4; i++) add(g, cyl(0.42, 0.2), i ? M.rubber : M.phosphor, -1 + i * 1.5, -5, 3.72, [Math.PI / 2, 0, 0]); add(g, cyl(1.05, 0.35), M.white, 6, -7.2, 3.7, [Math.PI / 2, 0, 0]);
  const b = new T.Group(); b.position.set(-9.4, -7.4, 1.7); b.rotation.z = 0.5; g.add(b); add(b, new T.SphereGeometry(1.9, 48, 32), M.lens, 0, 0.6, 0); add(b, cyl(1.5, 2, 48, 0.95), M.white, 0, -1.1, 0); add(b, cyl(0.95, 1), M.blue, 0, -2.4, 0);
  wire(g, [[-8.1, -10, 1.7], [-6.8, -12, 0.6], [-3.4, -12.2, 0.25], [-1.8, -9.6, 0.6], [-3.1, -7, 1.6]], 0.2, M.rubber); wire(g, [[6.5, 6, 0.4], [9.4, 4.6, 0.25], [10.6, 0, 0.25], [9.8, -4.4, 0.7], [8.3, -5.4, 1.6]], 0.2, M.rubber); return g;
}

const group = (g, name, x = 0, y = 0, z = 0, r) => { const p = new T.Group(); p.name = name; p.position.set(x, y, z); if (r) p.rotation.set(...r); g.add(p); return p; };
const X = [Math.PI / 2, 0, 0], Z = [0, 0, Math.PI / 2];
/** Small parts scattered on a board, always in the same places. */
const parts = (g, w, h, z, n) => { for (let i = 0; i < n; i++) { const a = Math.sin(i * 12.9) * 43758.5, b = Math.sin(i * 78.2) * 12543.1; add(g, box(0.42, 0.22, 0.14, 0.03), i % 3 ? M.chip : M.brass, ((a - Math.floor(a)) - 0.5) * w, ((b - Math.floor(b)) - 0.5) * h, z, i % 2 ? undefined : Z); } };

/** The phone standing up, layers pulled apart from the screen to the back cover. */
export function phoneOpen() {
  const g = new T.Group(), body = () => rr(7.2, 15, 1.05);
  const screen = group(g, "screen", 0, 0, 13.5);
  add(screen, slab(body(), 0.34, 0.1), M.chip); add(screen, ...lowBattery(), 0, 0, 0.345); add(screen, cyl(0.16, 0.02), M.rubber, 0, 6.75, 0.35, X);
  const ear = group(g, "earpiece", 0, 6.55, 8.6); add(ear, box(2.5, 0.85, 0.45, 0.12), M.dark); add(ear, box(1.9, 0.32, 0.1, 0.05), M.metal, 0, 0, 0.24);
  const label = paint(500, 800, (c, w, h) => { c.fillStyle = "#33383f"; c.fillRect(0, 0, w, h); c.fillStyle = "#e6e9ed"; c.font = "600 84px Arial"; c.fillText("Li-ion", 50, 150); c.font = "500 54px Arial"; c.fillText("3.85 V", 50, 240); c.fillText("5000 mAh", 50, 316); c.fillRect(50, 700, 400, 10); });
  const cell = group(g, "battery", 0, -0.7, 6.2); add(cell, slab(rr(5.2, 8.2, 0.45), 0.62, 0.2), M.dark); const lm = mat("#fff", { map: label, roughness: 0.5 }); add(cell, new T.PlaneGeometry(4.7, 7.6), lm, 0, 0, 0.625); add(cell, box(5.2, 0.35, 0.3, 0.1), M.brass, 0, 4.15, 0.3); add(cell, box(0.8, 1, 0.08, 0.03), M.copper, 1.3, 4.7, 0.3);
  const board = group(g, "board", 0, 5.1, 1.2); add(board, slab(rr(6.3, 3.9, 0.35), 0.16, 0.03), M.pcb); add(board, box(2.2, 1.7, 0.34, 0.06), M.metal, -1.6, 0.6, 0.3); add(board, box(1.5, 1.2, 0.3, 0.06), M.metal, -1.5, -1.1, 0.3); add(board, cyl(0.72, 0.6), M.dark, 1.9, 0.9, 0.4, X); add(board, cyl(0.42, 0.04), M.glass, 1.9, 0.9, 0.72, X); parts(board, 2.6, 1.4, 0.22, 9);
  const port = group(g, "port", 0, -6.35, 1.8); add(port, slab(rr(6.3, 1.9, 0.35), 0.16, 0.03), M.pcb); add(port, box(1.7, 1.25, 0.72, 0.2), M.metal, 0, -0.55, 0.48); add(port, box(1.2, 0.1, 0.34, 0.12), M.rubber, 0, -1.16, 0.48); add(port, box(1, 0.9, 0.3, 0.06), M.chip, 2, 0.1, 0.3); add(port, box(0.9, 0.7, 0.34, 0.06), M.dark, -2.1, 0, 0.3);
  const frame = group(g, "frame", 0, 0, -2.6), ring = body(); ring.holes.push(new T.Path(rr(6.6, 14.4, 0.8).getPoints(40).reverse())); add(frame, slab(ring, 0.9, 0.12), M.steel); add(frame, slab(rr(6.7, 14.5, 0.85), 0.16, 0.03), M.dark, 0, 0, 0.05); add(frame, box(0.14, 1.5, 0.3, 0.06), M.metal, 3.62, 2.6, 0.43);
  const back = group(g, "back", 0, 0, -8.6); add(back, slab(body(), 0.42, 0.16), M.steel);
  return g;
}

/** The inverter with its cover stood behind it, and the battery it runs from. Lying flat, z is up. */
export function inverterOpen() {
  const g = new T.Group();
  const tray = group(g, "tray"); add(tray, box(22, 13, 0.5, 0.2), M.steel, 0, 0, 0.25); add(tray, box(22, 0.4, 3, 0.15), M.steel, 0, 6.3, 1.6); add(tray, box(0.4, 13, 3, 0.15), M.steel, -10.8, 0, 1.6); add(tray, box(0.4, 13, 3, 0.15), M.steel, 10.8, 0, 1.6);
  const board = group(g, "board", 0, 0, 0.8); add(board, box(19.5, 11.2, 0.2, 0.05), M.pcb, 0, 0.2, 0); const small = group(board, "", 3.2, -3.6, 0); parts(small, 7, 2.6, 0.2, 22);
  add(board, box(5.6, 4.6, 4, 0.2), M.chip, 2.4, 2.4, 2.2); add(board, box(3.2, 5.6, 3, 0.7), M.copper, 2.4, 2.4, 2.2); for (let i = 0; i < 9; i++) add(board, box(0.22, 4.4, 2.6, 0.05), M.metal, 6.4 + i * 0.42, 2.6, 1.4); add(board, box(1.5, 1.5, 0.3, 0.05), M.chip, -0.4, -3.4, 0.25);
  const cap = group(g, "capacitor", -3.4, 2.4, 0.9); for (const [x, y] of [[0, 1.4], [0, -1.4], [-2.8, 1.4], [-2.8, -1.4]]) { add(cap, cyl(1.12, 3.9), M.dark, x, y, 1.95, X); add(cap, cyl(1, 0.1), M.metal, x, y, 3.92, X); add(cap, box(0.35, 0.05, 3.5, 0.02), M.pale, x, y - 1.11, 1.95); }
  const fuse = group(g, "fuse", -6.6, -3.4, 0.9); for (const x of [-1.2, 1.2]) { add(fuse, box(1.7, 1.2, 0.7, 0.1), M.rubber, x, 0, 0.35); add(fuse, box(1.5, 0.6, 1.5, 0.12), M.phosphor, x, 0, 1.3); add(fuse, box(0.7, 0.62, 0.3, 0.05), M.glass, x, 0, 1.75); }
  const fan = group(g, "fan", 7.6, -11.6, 3.1, [Math.PI / 2, -0.35, 0]); add(fan, slab(hole(rr(6, 6, 0.6), 2.65), 1.4, 0.12), M.dark, 0, 0, -0.7); add(fan, cyl(0.95, 1.1), M.chip, 0, 0, 0, X); add(fan, cyl(0.55, 0.04), M.pale, 0, 0, 0.57, X);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, b = add(fan, box(1.8, 1.25, 0.12, 0.05), M.steel, Math.cos(a) * 1.72, Math.sin(a) * 1.72, 0); b.rotation.set(0.6, 0, a); b.rotation.order = "ZXY"; } for (const a of [0, 1, 2, 3]) add(fan, box(1.9, 0.2, 0.16, 0.05), M.dark, Math.cos(a * 1.57 + 0.78) * 1.8, Math.sin(a * 1.57 + 0.78) * 1.8, -0.55, [0, 0, a * 1.57 + 0.78]);
  const cover = group(g, "cover", 1.5, 13.5, 6.9, [Math.PI / 2 - 0.22, 0, 0]); add(cover, box(22, 13, 1.6, 0.5), M.steel); add(cover, box(22.3, 2.2, 2, 0.4), M.dark, 0, -5.5, 0); add(cover, box(22.3, 2.2, 2, 0.4), M.dark, 0, 5.5, 0); for (let i = 0; i < 11; i++) add(cover, box(0.42, 6.2, 0.3, 0.12), M.rubber, 1.6 + i * 0.82, 0, 0.82);
  add(cover, box(7.4, 4.8, 0.4, 0.25), M.dark, -5.6, 0.7, 0.85); add(cover, new T.PlaneGeometry(6.2, 3.6), mat("#8d9a86", { roughness: 0.25 }), -5.6, 0.7, 1.07); for (const x of [-8.2, -6.2]) add(cover, cyl(0.6, 0.4), M.pale, x, -2.9, 0.9, X);
  const bat = group(g, "battery", -21.5, -2.5, 0); add(bat, box(10.5, 7.6, 7, 0.4), M.pale, 0, 0, 3.5); add(bat, box(10.7, 7.8, 1.3, 0.35), M.dark, 0, 0, 7.1); const tag = paint(640, 360, (c, w, h) => { c.fillStyle = "#2c3a52"; c.fillRect(0, 0, w, h); c.fillStyle = "#fff"; c.font = "600 110px Arial"; c.fillText("12 V", 48, 150); c.font = "500 66px Arial"; c.fillText("100 Ah", 48, 260); }); add(bat, new T.PlaneGeometry(7, 3.9), mat("#fff", { map: tag, roughness: 0.4 }), 0, -3.82, 3.4, X);
  const term = group(g, "terminals", -21.5, -2.5, 7.8); for (const x of [-3.3, 3.3]) { add(term, cyl(0.62, 1.5), M.metal, x, 0, 0.6, X); add(term, new T.TorusGeometry(0.95, 0.36, 14, 40), M.brass, x, 0, 0.75); add(term, box(1.5, 0.95, 0.75, 0.15), M.brass, x + 1.45, 0, 0.75); add(term, cyl(0.24, 1.3, 6), M.metal, x + 1.5, 0, 0.75, X); }
  const lead = group(g, "cable"); wire(lead, [[-16.2, -2.5, 8.55], [-14.5, -2.7, 8.3], [-13.2, -3.2, 6.6], [-12.2, -3.4, 3.4], [-10.8, -3.4, 2], [-9, -3.4, 1.6]], 0.48, M.lead); wire(lead, [[-22.8, -2.5, 8.55], [-20.6, -1.4, 9.7], [-16, -0.2, 9.4], [-13, 0.6, 6.6], [-11.8, 0.9, 3.4], [-10.6, 1, 2.2], [-9, 1, 1.4]], 0.48, M.rubber);
  return g;
}

/** The kit: panel, its cable, the control box with the lid off, and one lamp. Lying flat, z is up. */
export function kitOpen() {
  const g = new T.Group();
  const cells = paint(1024, 740, (c, w, h) => { c.fillStyle = "#0f1f45"; c.fillRect(0, 0, w, h); for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) { const q = c.createLinearGradient(x * w / 6, y * h / 4, (x + 1) * w / 6, (y + 1) * h / 4); q.addColorStop(0, "#1c3672"); q.addColorStop(1, "#122450"); c.fillStyle = q; c.fillRect(x * w / 6 + 5, y * h / 4 + 5, w / 6 - 10, h / 4 - 10); c.fillStyle = "#b9c4d6"; c.fillRect(x * w / 6 + w / 18, y * h / 4 + 5, 5, h / 4 - 10); c.fillRect(x * w / 6 + w / 9, y * h / 4 + 5, 5, h / 4 - 10); } });
  const pm = M.glass.clone(); pm.map = cells; pm.color.set("#fff"); pm.roughness = 0.18;
  const panel = group(g, "panel", -11.5, 7, 5.2, [0.85, 0, 0]); add(panel, box(19, 13, 0.9, 0.12), M.metal); add(panel, new T.PlaneGeometry(18, 12), pm, 0, 0, 0.47); add(panel, box(0.5, 0.4, 9, 0.1), M.metal, -6, 3.5, -4.4, [0.75, 0, 0]); add(panel, box(0.5, 0.4, 9, 0.1), M.metal, 6, 3.5, -4.4, [0.75, 0, 0]);
  const cable = group(g, "cable"); wire(cable, [[-3.4, 4, 1], [-1.6, 1.8, 0.35], [-0.6, -0.6, 0.3], [0.2, -2.6, 0.5]], 0.24, M.rubber); wire(cable, [[1.7, -5, 0.6], [2.6, -6, 0.5], [3.6, -5.8, 0.9], [4.6, -5.4, 1.5]], 0.24, M.rubber);
  const plug = group(cable, "", 0.95, -3.8, 0.62, [0, 0, 0.56]); add(plug, cyl(0.62, 1.5), M.dark, 0, 1.15, 0); add(plug, cyl(0.62, 1.5), M.dark, 0, -1.15, 0); add(plug, cyl(0.2, 1), M.brass, 0, 0.1, 0); add(plug, cyl(0.7, 0.3), M.phosphor, 0, 0.62, 0);
  const tray = group(g, "tray", 11, -4.5, 0); add(tray, box(13, 9, 0.5, 0.2), M.white, 0, 0, 0.25); add(tray, box(13, 0.4, 3.4, 0.18), M.white, 0, 4.3, 1.7); add(tray, box(0.4, 9, 3.4, 0.18), M.white, -6.3, 0, 1.7); add(tray, box(0.4, 9, 3.4, 0.18), M.white, 6.3, 0, 1.7); add(tray, box(13, 0.4, 1.3, 0.18), M.white, 0, -4.3, 0.65);
  const bat = group(g, "battery", 7.9, -3.7, 0.5); for (let i = 0; i < 3; i++) { add(bat, cyl(1.02, 5.4), M.wrap, -1.2 + i * 2.1 - 0.4, 0, 1.05); for (const e of [-1, 1]) add(bat, cyl(0.98, 0.2), M.metal, -1.2 + i * 2.1 - 0.4, e * 2.72, 1.05); } add(bat, box(5.6, 0.12, 0.7, 0.04), M.brass, 0.5, -2.88, 1.05);
  const board = group(g, "board", 14, -3.9, 0.7); add(board, box(5.8, 6.6, 0.2, 0.05), M.pcb); add(board, box(1.5, 1.5, 0.3, 0.05), M.chip, -0.8, 1, 0.22); parts(board, 4.4, 2.6, 0.18, 14); for (const x of [0.9, 2]) { add(board, cyl(0.45, 1.2), M.dark, x, 2.3, 0.7, X); add(board, cyl(0.4, 0.05), M.metal, x, 2.3, 1.32, X); }
  const usb = group(g, "usb", 14, -8, 1.35); for (const x of [-1.35, 1.35]) { add(usb, box(1.9, 2.1, 1, 0.08), M.metal, x, 0, 0); add(usb, box(1.5, 0.12, 0.62, 0.04), M.rubber, x, -1.03, 0); add(usb, box(1.15, 0.14, 0.18, 0.02), M.white, x, -1.06, 0.1); }
  const lid = group(g, "lid", 12.5, 5.6, 5, [Math.PI / 2 - 0.2, 0, 0]); add(lid, box(13, 9, 1.2, 0.5), M.white); add(lid, box(11.8, 7.8, 0.3, 0.3), M.blue, 0, 0, 0.6); for (let i = 0; i < 4; i++) add(lid, cyl(0.42, 0.2), i ? M.rubber : M.phosphor, -4 + i * 1.5, 2, 0.8, X); add(lid, cyl(1.05, 0.35), M.white, 4, -1.6, 0.8, X);
  const lamp = group(g, "lamp"); const b = group(lamp, "", -7.2, -8.6, 1.9, [0, 0, 0.9]); add(b, new T.SphereGeometry(1.9, 48, 32), M.lens, 0, 0.6, 0); add(b, cyl(1.5, 2, 48, 0.95), M.white, 0, -1.1, 0); add(b, cyl(0.95, 1), M.blue, 0, -2.4, 0);
  wire(lamp, [[-4.9, -10.3, 1.9], [-3.4, -11.6, 0.8], [0, -12, 0.3], [4.4, -11, 0.3], [6.4, -9.8, 0.5], [7.4, -8.8, 1.1]], 0.22, M.rubber);
  return g;
}

const flat = (o) => { const p = new T.Group(); p.rotation.x = -Math.PI / 2; p.add(o); return p; };
/** Stood upright and turned, so the layers read from front to back. */
const upright = (o, lift, turn) => { const p = new T.Group(); o.rotation.x = Math.PI / 2; o.position.z = lift; p.rotation.set(-Math.PI / 2, 0, -turn); p.add(o); return p; };
export const MODELS = {
  lamp: () => flat(lamp(0)), kit: () => flat(kit()), inverter: () => flat(inverter()), phone: () => flat(phone()),
  "lamp-open": () => upright(lamp(1), 6.2, 1.22), "phone-open": () => upright(phoneOpen(), 7.6, 1.2),
  "inverter-open": () => flat(inverterOpen()), "kit-open": () => flat(kitOpen()),
};

/** Where the camera stands: size of the full picture, height and turn in degrees, and the part of it that is kept. */
const shut = { W: 900, H: 900, el: 52 }, apart = { W: 1700, H: 1091 };
export const VIEWS = {
  lamp: { ...shut, fit: 0.52 }, kit: { ...shut, fit: 0.45 }, inverter: { ...shut, fit: 0.51 }, phone: { ...shut, fit: 0.45 },
  "lamp-open": { ...apart, H: 960, el: 25, fit: 0.33, crop: [0.03, 0.08, 0.81, 0.92] },
  "phone-open": { ...apart, el: 22, fit: 0.385, dy: -0.7 },
  "inverter-open": { ...apart, el: 34, az: -14, fit: 0.3 },
  "kit-open": { ...apart, el: 36, az: -10, fit: 0.31 },
};
export const FOV = 16;

/** The light both the still and the live pictures use, so one can fade into the other. */
export function light(scene, mid, size) {
  const key = new T.DirectionalLight("#fff", 1.7), k = size * 0.62;
  key.position.copy(mid).addScaledVector(new T.Vector3(-0.34, 1, 0.16).normalize(), size * 3);
  key.castShadow = true;
  Object.assign(key.shadow, { bias: -0.0008, normalBias: 0.05, radius: 5 });
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -k, right: k, top: k, bottom: -k, near: 1, far: size * 6 });
  key.target.position.copy(mid);
  const floor = new T.Mesh(new T.PlaneGeometry(400, 400), new T.ShadowMaterial({ opacity: 0.17 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.environmentIntensity = 0.5;
  scene.add(key, key.target, floor, new T.HemisphereLight("#fff", "#b9b4ab", 0.75));
  return { key, floor };
}

/** The same material in orange, for the part to fix. */
export function lit(m) {
  const x = m.clone(), l = {};
  m.color.getHSL(l);
  x.metalness = Math.min(m.metalness, 0.1); x.roughness = 0.42; x.emissiveMap = null;
  x.color.set("#ff5a2a").multiplyScalar(m.map ? 1.3 : 0.5 + 0.6 * l.l); x.emissive.set("#ff3c12"); x.emissiveIntensity = 0.16 + 0.34 * l.l;
  return x;
}
/** The nearest named part a mesh belongs to. */
export const partName = (mesh) => { let p = mesh; while (p && !p.name) p = p.parent; return p?.name; };
