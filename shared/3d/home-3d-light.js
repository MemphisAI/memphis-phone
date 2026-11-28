import * as T from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { GLTFExporter } from './vendor/GLTFExporter.js';
import { mergeVertices } from './vendor/BufferGeometryUtils.js';
import { MeshoptSimplifier } from './vendor/meshopt_simplifier.module.js';
export const LIMITS = { maxTris: 150000, maxTex: 2048, maxBytes: 12 * 1024 * 1024 };
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
function thin(g, want) {
  if (!g.index) g = mergeVertices(g);
  const idx = g.index.array, n = idx.length / 3;
  if (n <= want) return g;
  const pos = g.attributes.position;
  const p = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); }
  let out = null;
  for (const err of [0.01, 0.03, 0.08, 0.2]) {
    out = MeshoptSimplifier.simplify(new Uint32Array(idx), p, 3, Math.max(3, Math.floor(want) * 3), err)[0];
    if (out.length / 3 <= want * 1.15) break;
  }
  const map = new Int32Array(pos.count).fill(-1); let used = 0;
  for (let i = 0; i < out.length; i++) if (map[out[i]] < 0) map[out[i]] = used++;
  const ng = new T.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const s = a.itemSize, arr = new a.array.constructor(used * s);
    for (let v = 0; v < pos.count; v++) { const m = map[v]; if (m >= 0) for (let k = 0; k < s; k++) arr[m * s + k] = a.array[v * s + k]; }
    ng.setAttribute(name, new T.BufferAttribute(arr, s, a.normalized));
  }
  const ni = new Uint32Array(out.length); for (let i = 0; i < out.length; i++) ni[i] = map[out[i]];
  ng.setIndex(new T.BufferAttribute(ni, 1));
  return ng;
}
const texCache = new Map();
function smaller(tex, max) {
  if (!tex || !tex.image) return tex;
  const key = tex.uuid + ':' + max; if (texCache.has(key)) return texCache.get(key);
  const im = tex.image, w0 = im.width || im.videoWidth, h0 = im.height || im.videoHeight;
  if (!w0 || !h0) return tex;
  const k = Math.min(1, max / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h);
  const t = new T.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.channel = tex.channel;
  t.repeat.copy(tex.repeat); t.offset.copy(tex.offset);
  t.userData.mimeType = 'image/jpeg';
  texCache.set(key, t);
  return t;
}
const MAPS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'];
function count(scene) { let n = 0; scene.traverse((m) => { if (m.isMesh) n += tris(m.geometry); }); return Math.round(n); }
export async function makeLight(buf, opts) {
  const o = Object.assign({}, LIMITS, opts || {});
  let gltf;
  try { gltf = await new GLTFLoader().parseAsync(buf, ''); }
  catch (e) { throw new Error('That file could not be read as a 3D scan. Export it from the scanner app as GLB.'); }
  const scene = gltf.scene;
  const before = count(scene);
  if (!before) throw new Error('There is no 3D model in that file.');
  await MeshoptSimplifier.ready;
  let last = null;
  for (const step of [{ k: 1, tex: o.maxTex }, { k: 0.6, tex: 1024 }, { k: 0.35, tex: 1024 }, { k: 0.2, tex: 512 }]) {
    const want = Math.min(before, o.maxTris * step.k), ratio = want / before;
    const work = scene.clone(true);
    work.traverse((m) => {
      if (!m.isMesh) return;
      m.geometry = thin(m.geometry, Math.max(12, tris(m.geometry) * ratio));
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const nm = mats.map((mat) => { const c = mat.clone(); for (const k of MAPS) if (c[k]) c[k] = smaller(c[k], step.tex); return c; });
      m.material = Array.isArray(m.material) ? nm : nm[0];
    });
    const glb = await new GLTFExporter().parseAsync(work, { binary: true, onlyVisible: true });
    last = { glb, tris: count(work), before, bytes: glb.byteLength, tex: step.tex };
    if (glb.byteLength <= o.maxBytes) return last;
  }
  if (last.bytes > o.maxBytes * 1.5) throw new Error('That scan is too large even when made lighter (' + Math.round(last.bytes / 1048576) + ' MB). Scan a smaller area, or at a lower detail in the scanner app.');
  return last;
}
