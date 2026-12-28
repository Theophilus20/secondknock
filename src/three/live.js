import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FOV, light, lit, MODELS, partName, VIEWS } from "./models.js";

/**
 * A device you can turn, and whose parts you can move. One renderer serves every picture on the page
 * and each picture is only drawn when something in it changes, so a resting page costs nothing.
 */
const RAD = Math.PI / 180;
/** Space round the still picture, so a device that has been turned isn't cut off at its edge. */
export const BLEED = 0.14;

let engine;
function start() {
  const r = new T.WebGLRenderer({ alpha: true, antialias: true });
  r.setPixelRatio(1);
  r.setClearColor(0, 0);
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFShadowMap;
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.02;
  const room = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  return { r, room, w: 0, h: 0 };
}

export function mount(canvas, { name, part = null, parts = false, onView, onMoved }) {
  engine ??= start();
  const v = VIEWS[name], [cx, cy, cw, ch] = v.crop ?? [0, 0, 1, 1];
  const scene = new T.Scene(), model = MODELS[name]();
  scene.environment = engine.room;
  scene.add(model);
  const box = new T.Box3().setFromObject(model), mid = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3()).length();
  const corners = Array.from({ length: 8 }, (_, i) => new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  const { key } = light(scene, mid, size);

  // Named parts can be moved. What can't be named, such as a cover, can be moved too.
  const movable = [], meshes = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    if (part && partName(o) === part) o.material = lit(o.material);
  });
  const root = (o) => { let p = o; while (p && !movable.includes(p)) p = p.parent; return p; };
  const target = part ? model.getObjectByName(part) : null;
  if (parts) model.traverse((o) => { if (o.isGroup && o.name) movable.push(o); });
  const home = new Map(movable.map((o) => [o, o.position.clone()]));

  const base = { az: (v.az ?? -18) * RAD, el: v.el * RAD, dist: (size * v.fit) / Math.tan((FOV * RAD) / 2) };
  const now = { az: base.az, el: base.el }, want = { ...now };
  const cam = new T.PerspectiveCamera(FOV, v.W / v.H, 1, 4000);
  const p = new T.Vector3(), partBox = new T.Box3();
  const point = (d) => {
    cam.position.set(mid.x + d * Math.cos(now.el) * Math.sin(now.az), mid.y + d * Math.sin(now.el), mid.z + d * Math.cos(now.el) * Math.cos(now.az));
    cam.lookAt(mid.x, mid.y + (v.dy ?? 0), mid.z);
    cam.updateMatrixWorld();
  };
  const place = () => {
    const X = (cx - BLEED * cw) * v.W, Y = (cy - BLEED * ch) * v.H, W = cw * (1 + 2 * BLEED) * v.W, H = ch * (1 + 2 * BLEED) * v.H;
    cam.setViewOffset(v.W, v.H, X, Y, W, H);
    // Turned end on, a long device comes closer and looks bigger. Step back until it fits.
    let d = base.dist;
    for (let i = 0; i < 4; i++) {
      point(d);
      const far = Math.max(...corners.map((c) => { p.copy(c).project(cam); return Math.max(Math.abs(p.x), Math.abs(p.y)); }));
      if (far <= 0.97 || (now.az === base.az && now.el === base.el)) break;
      d *= far / 0.96;
    }
  };

  let frame = 0, alive = true, shade = true;
  const draw = () => {
    frame = 0;
    if (!alive) return;
    const { clientWidth: w, clientHeight: h } = canvas, q = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h) return;
    const W = Math.round(w * q), H = Math.round(h * q);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (engine.w !== W || engine.h !== H) { engine.r.setSize(W, H, false); engine.w = W; engine.h = H; }
    const step = still.matches ? 1 : 0.24;
    now.az += (want.az - now.az) * step;
    now.el += (want.el - now.el) * step;
    const moving = Math.abs(want.az - now.az) + Math.abs(want.el - now.el) > 0.0015;
    if (!moving) Object.assign(now, want);
    place();
    key.shadow.autoUpdate = false;
    key.shadow.needsUpdate = shade;
    shade = false;
    engine.r.render(scene, cam);
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, W, H);
    c.drawImage(engine.r.domElement, 0, 0, W, H);
    if (target && onView) {
      partBox.setFromObject(target);
      let x0 = 1, x1 = -1, top = -1;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? partBox.max.x : partBox.min.x, i & 2 ? partBox.max.y : partBox.min.y, i & 4 ? partBox.max.z : partBox.min.z).project(cam);
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); top = Math.max(top, p.y);
      }
      onView(((x0 + x1) / 2 + 1) / 2, (1 - top) / 2);
    }
    if (moving) ask();
  };
  const ask = () => { frame ||= requestAnimationFrame(draw); };
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const ray = new T.Raycaster(), at = new T.Vector2(), plane = new T.Plane(), hit = new T.Vector3(), from = new T.Vector3();
  const aim = (e) => {
    const b = canvas.getBoundingClientRect();
    at.set(((Math.min(Math.max(e.clientX, b.left), b.right) - b.left) / b.width) * 2 - 1, 1 - ((Math.min(Math.max(e.clientY, b.top), b.bottom) - b.top) / b.height) * 2);
    ray.setFromCamera(at, cam);
  };
  const under = (e) => { if (!parts) return null; aim(e); const h = ray.intersectObjects(meshes, false)[0]; return h ? { group: root(h.object), point: h.point } : null; };
  const changed = () => {
    const turned = Math.abs(want.az - base.az) + Math.abs(want.el - base.el) > 0.02;
    onMoved?.(turned || [...home].some(([o, q]) => o.position.distanceTo(q) > 0.01));
  };
  const turn = (dx, dy) => {
    want.az -= dx;
    want.el = Math.min(80 * RAD, Math.max(6 * RAD, want.el + dy));
    ask(); changed();
  };

  let held = null;
  const down = (e) => {
    if (e.button) return;
    const u = under(e);
    held = { x: e.clientX, y: e.clientY, far: 0, group: u?.group ?? null };
    if (held.group) {
      plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(new T.Vector3()).negate(), u.point);
      from.copy(u.point);
      held.start = held.group.position.clone();
    }
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!held) {
      if (e.pointerType !== "mouse") return;
      if (parts) canvas.style.cursor = under(e)?.group ? "move" : "grab";
      return;
    }
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    held.far += Math.abs(dx) + Math.abs(dy);
    held.x = e.clientX; held.y = e.clientY;
    if (!held.group) return turn(dx * 0.011, e.pointerType === "mouse" ? dy * 0.008 : 0);
    aim(e);
    if (!ray.ray.intersectPlane(plane, hit)) return;
    const o = held.group, a = o.parent.worldToLocal(hit.clone()), b = o.parent.worldToLocal(from.clone());
    o.position.copy(held.start).add(a.sub(b));
    shade = true; ask(); changed();
  };
  const up = () => { if (held && held.far > 8) canvas.dataset.dragged = "1"; held = null; };
  // A finger on a part moves the part. Anywhere else it still scrolls the page up and down.
  const touch = (e) => { const t = e.touches[0]; if (e.touches.length === 1 && under(t)?.group) e.preventDefault(); };
  const keys = (e) => {
    const go = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.14], ArrowDown: [0, -0.14] }[e.key];
    if (go) { e.preventDefault(); turn(...go); }
  };
  const resized = new ResizeObserver(ask);
  resized.observe(canvas);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  if (parts) { canvas.addEventListener("touchstart", touch, { passive: false }); canvas.addEventListener("keydown", keys); }
  draw();

  return {
    /** Leans towards the pointer. Used on the first screen, where the picture sits inside a button. */
    lean(x, y) { if (held) return; want.az = base.az - x * 0.5; want.el = base.el - y * 0.16; ask(); },
    reset() {
      const full = Math.PI * 2;
      now.az = base.az + ((((now.az - base.az + Math.PI) % full) + full) % full) - Math.PI;
      Object.assign(want, { az: base.az, el: base.el });
      for (const [o, q] of home) o.position.copy(q);
      shade = true; ask(); onMoved?.(false);
    },
    stop() {
      alive = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      for (const [n, f] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["touchstart", touch], ["keydown", keys]]) canvas.removeEventListener(n, f);
      for (const o of meshes) o.geometry.dispose();
      key.shadow.map?.dispose();
    },
  };
}
