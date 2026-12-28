// Runs in a headless browser. Same light as the live view, averaged over a few frames for smooth edges.
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FOV, light, lit, MODELS, partName } from "../src/three/models.js";

const v = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const { W, H } = v;
const model = MODELS[v.name]();

const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H); r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.setClearColor(0, 0);
r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
const s = new T.Scene();
s.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
s.add(model);
const b = new T.Box3().setFromObject(model), c = b.getCenter(new T.Vector3()), size = b.getSize(new T.Vector3()).length();
const rad = Math.PI / 180, el = v.el * rad, az = (v.az ?? -18) * rad, fov = FOV, dist = (size * v.fit) / Math.tan((fov * rad) / 2);
const cam = new T.PerspectiveCamera(fov, W / H, 1, 2000);
cam.position.set(c.x + dist * Math.cos(el) * Math.sin(az), c.y + dist * Math.sin(el), c.z + dist * Math.cos(el) * Math.cos(az)); cam.lookAt(c.x, c.y + (v.dy ?? 0), c.z);
const { key, floor } = light(s, c, size), sun = key.position.clone();

const gl = r.getContext(), px = new Uint8Array(W * H * 4);
const hal = (i, base) => { let f = 1, x = 0; while (i > 0) { f /= base; x += f * (i % base); i = Math.floor(i / base); } return x; };
function shoot(n) {
  const sum = new Float32Array(W * H * 4);
  for (let i = 1; i <= n; i++) {
    key.position.copy(sun).addScaledVector(new T.Vector3(hal(i, 2) - 0.5, 0, hal(i, 3) - 0.5), size * 0.08);
    cam.setViewOffset(W, H, hal(i, 5) - 0.5, hal(i, 7) - 0.5, W, H); r.render(s, cam);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let j = 0; j < px.length; j++) sum[j] += px[j];
  }
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const x = out.getContext("2d"), im = x.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const a = ((H - 1 - y) * W + X) * 4, t = (y * W + X) * 4, al = sum[a + 3] / n;
    for (let j = 0; j < 3; j++) im.data[t + j] = al > 0 ? Math.min(255, (sum[a + j] / n) * 255 / al) : 0;
    im.data[t + 3] = al;
  }
  x.putImageData(im, 0, 0);
  return out.toDataURL("image/png");
}

const shots = { base: shoot(v.n) }, at = {};
cam.clearViewOffset(); cam.updateMatrixWorld();
const own = new Map(); // each mesh, and the nearest named part it belongs to
model.traverse((m) => { if (m.isMesh) own.set(m, [m.material, partName(m)]); });
const hidden = new T.MeshBasicMaterial({ colorWrite: false });
for (const part of v.parts ?? []) {
  // Everything else still hides what is behind it, but draws nothing. The result lies exactly over the base picture.
  floor.visible = false;
  const box3 = new T.Box2(); const p3 = new T.Vector3();
  for (const [m, [mat, name]] of own) {
    m.material = name === part ? lit(mat) : hidden;
    if (name !== part) continue;
    const pos = m.geometry.attributes.position; m.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i += 3) { p3.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(cam); box3.expandByPoint(new T.Vector2((p3.x + 1) / 2, (1 - p3.y) / 2)); }
  }
  at[part] = [box3.min.x, box3.min.y, box3.max.x, box3.max.y];
  shots[part] = shoot(v.litN ?? 20);
}
window.drawn = JSON.stringify({ shots, at });
