// Vegetation in the weathered style: trees and bushes are one BatchedMesh (leaf cards near, soft shapes far), grass is a
// single patch of blades that follows the camera and reads the ground from textures. Trunks are real obstacles.
import * as THREE from 'three';
import { height, normalAt, MAP, addFoliage, groundTex, grassAt, roadAt } from './terrain';
import { Batch, surfaceMaterial, layerOf, Module, Placed } from './kit';
import { addSolid, fits } from './solids';
import { addShot } from './shots';
import { shared } from './gfx';
import { CUR, Tree } from './maps';

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const LEAF = 16, NEEDLE = 17, FROND = 18;
const c0 = new THREE.Color();

class Geo { // small builder for the compact vertex layout of kit.ts
  p: number[] = []; n: number[] = []; t: number[] = []; c: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, l: number, col: THREE.Color, k = 1) { const L = Math.hypot(nx, ny, nz) || 1; this.p.push(x, y, z); this.n.push(nx / L * 127, ny / L * 127, nz / L * 127, 0); this.t.push(u, w, l); this.c.push(Math.min(255, col.r * k * 255), Math.min(255, col.g * k * 255), Math.min(255, col.b * k * 255), 255); return this.p.length / 3 - 1; }
  tube(pts: number[][], r0: number, r1: number, col: string, seg = 6) { // bent trunk through pts
    const c = new THREE.Color(col), L = layerOf('rock'); let prev = -1;
    pts.forEach((q, k) => { const r = r0 + (r1 - r0) * k / (pts.length - 1); const a0 = this.p.length / 3; for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); this.v(q[0] + x * r, q[1], q[2] + z * r, x, 0.1, z, s / seg * 0.5, q[1] * 0.35, L, c, 0.75 + 0.25 * Math.min(1, q[1])); } if (prev >= 0) for (let s = 0; s < seg; s++) this.i.push(prev + s, a0 + s, prev + s + 1, prev + s + 1, a0 + s, a0 + s + 1); prev = a0; });
  }
  /** lumpy closed shape (far foliage, shadows, bushes' core) */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, dark: string, light: string, det = 1, lump = 0.14) {
    const g = new THREE.IcosahedronGeometry(1, det), P = g.attributes.position, a = new THREE.Color(dark), b = new THREE.Color(light), o = this.p.length / 3, L = layerOf('grass');
    for (let i = 0; i < P.count; i++) { const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), k = 1 + lump * Math.sin(px * 5 + x * 3) * Math.sin(py * 4 + 1) * Math.sin(pz * 5 + z); this.v(x + px * rx * k, y + py * ry * k, z + pz * rz * k, px, py * 0.9 + 0.35, pz, (px * rx + x) * 0.25, (pz * rz + py * ry + z) * 0.25, L, c0.copy(a).lerp(b, py * 0.5 + 0.5)); }
    for (let i = 0; i < P.count; i++) this.i.push(o + i); g.dispose();
  }
  /** leaf cards scattered through an ellipsoid shell */
  cards(r: () => number, n: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, size: number, dark: string, light: string, kind = LEAF) {
    const a = new THREE.Color(dark), b = new THREE.Color(light), N = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const th = r() * 6.283, cy = r() * 2 - 1, s = Math.sqrt(1 - cy * cy), q = 0.62 + 0.38 * r(); N.set(Math.cos(th) * s, cy, Math.sin(th) * s);
      const px = x + N.x * rx * q, py = y + N.y * ry * q, pz = z + N.z * rz * q; U.set(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize(); V.crossVectors(N, U).normalize(); U.crossVectors(V, N).normalize(); if (r() < 0.5) V.lerp(N, 0.6).normalize();
      const h = size * (0.75 + r() * 0.5) / 2, k = 0.62 + 0.3 * q * (cy * 0.5 + 0.5) + r() * 0.12, off = Math.floor(r() * 8); c0.copy(a).lerp(b, Math.min(1, Math.max(0, cy * 0.45 + 0.45 + (r() - 0.5) * 0.4)));
      const o = this.p.length / 3; for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.v(px + (U.x * su + V.x * sv) * h, py + (U.y * su + V.y * sv) * h, pz + (U.z * su + V.z * sv) * h, N.x, N.y * 0.8 + 0.45, N.z, off + (su + 1) / 2 * 0.998, (sv + 1) / 2, kind, c0, k);
      this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  frond(ry: number, up: number, len: number, w: number, y: number, x0: number, col: string) { // palm leaf: a folded strip that droops
    const c = new THREE.Color(col), ca = Math.cos(ry), sa = Math.sin(ry), S = 5; let pl = -1;
    for (let k = 0; k <= S; k++) { const t = k / S, d = t * len * (0.55 + 0.45 * Math.cos(t * 1.3)), h = y + up * t * len - 1.5 * t * t * len * 0.5, ww = w * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) , o = this.p.length / 3;
      for (const s of [-1, 0, 1]) this.v(x0 + ca * d - sa * ww * s, h - Math.abs(s) * ww * 0.35, sa * d + ca * ww * s, ca * 0.2, 1, sa * 0.2, s * 0.5 + 0.5, t, FROND, c, 0.7 + 0.35 * t);
      if (pl >= 0) for (const s of [0, 1]) this.i.push(pl + s, o + s, pl + s + 1, pl + s + 1, o + s, o + s + 1); pl = o; }
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('aTex', new THREE.BufferAttribute(new Float32Array(this.t), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
}

/** collision / sight volume per kind: trunk radius, trunk top, crown radius, crown bottom, crown top */
const VOL: Record<string, [number, number, number, number, number]> = { pine: [0.22, 6.2, 2.5, 5.2, 7.3], olive: [0.26, 2.2, 1.7, 2.0, 4.4], cypress: [0.16, 0.9, 0.7, 0.5, 7.4], palm: [0.18, 6, 0, 0, 0], dead: [0.2, 3.4, 0, 0, 0], fir: [0.2, 1.4, 1.35, 1.0, 6.4] };
let cache: Record<string, Module> | null = null;
function vegetation(): Record<string, Module> {
  if (cache) return cache; const out: Record<string, Module> = {}, r = rng(77);
  const def = (id: string, f: (g: Geo, near: boolean) => void) => { const a = new Geo(), b = new Geo(); f(a, true); f(b, false); const hi = a.build(), lo = b.build(); out[id] = { hi, lo, r: hi.boundingSphere!.radius }; };
  const D = '#5a6330', L = '#b0b068';
  def('pine', (g, n) => { // stone pine: bare trunk, flat umbrella crown
    g.tube([[0, -0.3, 0], [0.1, 1.8, 0.05], [0.35, 3.8, 0.1], [0.3, 5.6, 0]], 0.26, 0.14, '#a08468', n ? 7 : 4); if (n) { g.tube([[0.35, 3.9, 0.1], [1.2, 5.3, 0.5]], 0.1, 0.05, '#a08468', 5); g.tube([[0.33, 4.3, 0.1], [-0.8, 5.5, -0.6]], 0.1, 0.05, '#a08468', 5); }
    for (const [x, y, z, a, b] of [[0.3, 6.2, 0, 1.9, 0.85], [1.4, 5.8, 0.7, 1.3, 0.6], [-1.0, 5.9, -0.8, 1.4, 0.6], [0.2, 5.8, -1.3, 1.1, 0.5], [-0.5, 5.8, 1.2, 1.2, 0.55]]) { g.blob(x, y, z, a * (n ? 0.8 : 1), b * (n ? 0.75 : 1), a * (n ? 0.8 : 1), '#26301a', '#5f6b35', 1, 0.2); if (n) g.cards(r, Math.round(26 * a), x, y, z, a, b, a, 0.85, '#36431f', '#87924a', NEEDLE); }
  });
  def('olive', (g, n) => { // gnarled olive: twisted trunk, silver-green crown
    g.tube([[0, -0.3, 0], [0.12, 0.7, 0], [-0.1, 1.5, 0.12], [0.1, 2.4, 0]], 0.34, 0.16, '#8f7a63', n ? 7 : 4); if (n) { g.tube([[-0.05, 1.5, 0.1], [0.9, 2.6, 0.3]], 0.14, 0.06, '#8f7a63', 5); g.tube([[-0.05, 1.4, 0.1], [-0.9, 2.5, -0.3]], 0.14, 0.06, '#8f7a63', 5); }
    for (const [x, y, z, a, b] of [[0, 3.4, 0, 1.25, 0.95], [1.0, 3.0, 0.4, 0.95, 0.7], [-1.0, 3.0, -0.3, 0.95, 0.7], [0.1, 2.9, 1.0, 0.85, 0.65], [0, 2.9, -1.0, 0.85, 0.65]]) { g.blob(x, y, z, a * (n ? 0.72 : 1), b * (n ? 0.72 : 1), a * (n ? 0.72 : 1), '#333a24', '#77805a', 1, 0.2); if (n) g.cards(r, Math.round(34 * a), x, y, z, a, b, a, 0.75, '#454f2c', '#a4ab7e'); }
  });
  def('cypress', (g, n) => { g.tube([[0, -0.3, 0], [0, 0.9, 0]], 0.16, 0.13, '#8f7a63', 5); for (const [y, a, b] of [[1.7, 0.62, 1.3], [3.4, 0.68, 1.5], [5.2, 0.52, 1.5], [6.7, 0.3, 1.0]]) { g.blob(0, y, 0, a * (n ? 0.85 : 1), b, a * (n ? 0.85 : 1), '#1f2b18', '#4f6032', 1, 0.12); if (n) g.cards(r, Math.round(40 * a), 0, y, 0, a, b, a, 0.6, '#2a381d', '#67773b', NEEDLE); } });
  def('palm', (g, n) => { const T = [[0, -0.3, 0], [0.12, 1.4, 0], [0.4, 3, 0], [0.85, 4.6, 0], [1.3, 5.9, 0]]; g.tube(T, 0.24, 0.14, '#a88e6c', n ? 8 : 4); const k = n ? 13 : 8; for (let i = 0; i < k; i++) g.frond(i / k * 6.283 + (i % 2) * 0.2, i % 3 === 0 ? 0.75 : i % 3 === 1 ? 0.35 : 0.0, 2.7, 0.42, 5.9, 1.3, i % 4 === 2 ? '#a39652' : i % 2 ? '#5f7534' : '#748a42'); });
  def('dead', (g, n) => { g.tube([[0, -0.3, 0], [0.1, 1.2, 0], [-0.08, 2.4, 0.1], [0.15, 3.7, 0]], 0.25, 0.07, '#9c8a76', n ? 7 : 4); for (const [a, y, l] of [[0.4, 1.7, 1.5], [2.6, 2.2, 1.3], [4.4, 2.8, 1.1], [5.5, 1.3, 0.8]]) { const x = Math.cos(a), z = Math.sin(a); g.tube([[0, y, 0], [x * l * 0.5, y + l * 0.35, z * l * 0.5], [x * l * 0.8, y + l * 0.95, z * l * 0.8]], 0.1, 0.03, '#9c8a76', n ? 5 : 3); } });
  def('fir', (g, n) => { // snowy fir
    g.tube([[0, -0.3, 0], [0, 1.4, 0]], 0.2, 0.17, '#6f5a48', 5); const seg = n ? 11 : 6; [[1.6, 1.0, 2.6], [1.3, 2.2, 3.8], [1.0, 3.4, 4.9], [0.65, 4.6, 6.4]].forEach(([rad, y0, y1], t) => { const a = new THREE.Color('#24382c'), b = new THREE.Color('#4c6450'), w = new THREE.Color('#e8f0fa'), o = g.p.length / 3, G = layerOf('grass'), S = layerOf('snow');
      for (let s = 0; s <= seg; s++) { const q = s / seg * 6.283 + t, jag = n && s % 2 ? 0.78 : 1, x = Math.cos(q), z = Math.sin(q); g.v(x * rad * jag, y0 - (jag < 1 ? 0 : 0.25), z * rad * jag, x, 0.5, z, s * 0.3, 0, G, a); g.v(x * rad * 0.5, y0 + (y1 - y0) * 0.45, z * rad * 0.5, x, 0.7, z, s * 0.3, 0.4, G, b); g.v(x * rad * 0.56, y0 + (y1 - y0) * 0.4, z * rad * 0.56, x, 1.2, z, s * 0.3, 0.2, S, w); g.v(0, y1, 0, x, 1, z, s * 0.3, 0.9, S, w); }
      for (let s = 0; s < seg; s++) { const k = o + s * 4; g.i.push(k, k + 1, k + 4, k + 1, k + 5, k + 4, k + 2, k + 3, k + 6); } }); });
  def('bush', (g, n) => { for (const [x, y, z, a] of [[0, 0.42, 0, 0.62], [0.55, 0.34, 0.15, 0.45], [-0.45, 0.32, -0.2, 0.48]]) { g.blob(x, y, z, a * (n ? 0.78 : 1), a * 0.75, a * (n ? 0.78 : 1), '#535c2f', '#9a9e5c', n ? 1 : 0, 0.2); if (n) g.cards(r, Math.round(26 * a * 1.6), x, y, z, a, a * 0.85, a, 0.42, '#46512a', '#9aa056'); } });
  def('shrub', (g, n) => { for (let i = 0; i < (n ? 16 : 6); i++) { const a = i * 2.4, l = 0.5 + (i % 3) * 0.16, x = Math.cos(a), z = Math.sin(a), c = c0.set(i % 2 ? '#a88f58' : '#8a7448').clone(), o = g.p.length / 3, G = layerOf('canvas'); g.v(x * 0.06 - z * 0.05, 0, z * 0.06 + x * 0.05, x, 1, z, 0, 0, G, c, 0.6); g.v(x * 0.06 + z * 0.05, 0, z * 0.06 - x * 0.05, x, 1, z, 0.1, 0, G, c, 0.6); g.v(x * l * 0.7, l, z * l * 0.7, x, 1, z, 0.05, 0.3, G, c, 1.1); g.i.push(o, o + 1, o + 2); } });
  void D; void L; return (cache = out);
}

const SWAY = `
  #ifdef USE_BATCHING
    vec2 ip = batchingMatrix[3].xz;
  #else
    vec2 ip = vec2(0.0);
  #endif
  float sw = (sin(uTime * 1.5 + ip.x * 0.31 + ip.y * 0.23) + 0.5 * sin(uTime * 2.7 + ip.x * 0.7 + position.x)) * 0.012 * max(position.y - 0.8, 0.0);
  transformed.x += sw; transformed.z += sw * 0.6;`;
let batch: Batch | null = null;
export function decorBatch() { return batch; }

export function buildDecor(root: THREE.Object3D) {
  batch?.dispose(); batch = null;
  const L = CUR.layout, r = rng(4242), mods = vegetation(), list: Placed[] = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  const put = (id: string, x: number, z: number, s: number, tint?: string) => { e.set((r() - 0.5) * 0.08, r() * 6.283, (r() - 0.5) * 0.08); q.setFromEuler(e); list.push({ id, m: new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) - 0.05, z), q, new THREE.Vector3(s, s * (0.92 + r() * 0.16), s)), tint }); };
  const block = (id: string, x: number, z: number, s: number) => { const [tr, tt, cr, cb, ct] = VOL[id], h = height(x, z) - 0.05; addSolid(x, h + tt * s / 2 - 0.2, z, tr * s * 0.85, tt * s / 2 + 0.2, tr * s * 0.85, 0, false, 'wood').drawn = true; if (cr) addFoliage({ x, z, r: cr * s * 0.85, bot: h + cb * s, top: h + ct * s }); };
  const TINT = ['#ffffff', '#f2e8c8', '#e2ecd0', '#fff2d8', '#dfe4c0'];
  const wet = (x: number, z: number) => Math.hypot(x, z) < Math.max(CUR.lava ? CUR.lava + 7 : 0, CUR.ice ? CUR.ice + 3 : 0);
  // trees in small groves, the same on both sides so cover and sight lines stay fair
  const kinds = Object.entries(L.trees) as [Tree, number][], sum = kinds.reduce((a, b) => a + b[1], 0); let n = 0;
  for (let i = 0; i < 900 && n < L.treeCount; i++) {
    const gx = (r() * 2 - 1) * MAP * 0.92, gz = (r() * 2 - 1) * MAP * 0.92; let k = r() * sum, id: Tree = kinds[0]?.[0]; for (const [t, w] of kinds) { if ((k -= w) <= 0) { id = t; break; } } if (!id) break;
    for (let j = 0, m = id === 'dead' ? 1 : 2 + Math.floor(r() * 4); j < m; j++) {
      const x = gx + (r() - 0.5) * 11, z = gz + (r() - 0.5) * 11, s = 0.8 + r() * 0.45, h = height(x, z), h2 = height(-x, -z);
      if (h < 3.4 || h2 < 3.4 || wet(x, z) || normalAt(x, z).y < 0.84 || normalAt(-x, -z).y < 0.84 || roadAt(x, z) > 0.08 || roadAt(-x, -z) > 0.08 || !fits(x, z, h - 0.6, 1.7, 5) || !fits(-x, -z, h2 - 0.6, 1.7, 5)) continue;
      for (const sg of [1, -1]) { put(id, x * sg, z * sg, s, TINT[Math.floor(r() * 5)]); block(id, x * sg, z * sg, s); n++; }
    }
  }
  for (let i = 0, k = 0; i < 4000 && k < L.palms; i++) { const x = (r() * 2 - 1) * MAP * 0.96, z = (r() * 2 - 1) * MAP * 0.96, h = height(x, z); if (h < 1.6 || h > 4.2 || normalAt(x, z).y < 0.9 || roadAt(x, z) > 0.05 || !fits(x, z, h - 0.6, 1, 5)) continue; const s = 0.85 + r() * 0.4; put('palm', x, z, s); block('palm', x, z, s); k++; }
  for (let i = 0, k = 0; i < 5000 && k < L.bush; i++) { const x = (r() * 2 - 1) * MAP * 0.92, z = (r() * 2 - 1) * MAP * 0.92, h = height(x, z); if (h < 2.8 || wet(x, z) || normalAt(x, z).y < 0.8 || roadAt(x, z) > 0.1 || !fits(x, z, h - 0.5, 0.5, 1)) continue; put(CUR.ground.grass < 0.5 || r() < 0.3 ? 'shrub' : 'bush', x, z, 0.7 + r() * 0.7, TINT[Math.floor(r() * 5)]); k++; }
  for (const p of list) if (VOL[p.id]) addShot(mods[p.id].lo, p.m); // trunk and crown
  if (list.length) {
    const mat = surfaceMaterial({ side: THREE.DoubleSide }, (s) => {
      s.uniforms.uTime = shared.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('vLay = aTex.z;', 'vLay = aTex.z;' + SWAY);
      s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vLay > 15.5) {
          vec2 q = vec2(fract(vTuv.x), vTuv.y); float keep = 0.0;
          if (vLay < 16.5) { vec2 g = q * 4.0, id = floor(g), f = fract(g) - 0.5; float a = fract(sin(dot(id + floor(vTuv.x) * 7.0, vec2(12.98, 78.23))) * 43758.5) * 6.283; f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f; keep = step(length(f * vec2(1.0, 2.1)), 0.52) * step(length(q - 0.5), 0.54); }
          else if (vLay < 17.5) { vec2 f = q - vec2(0.5, 0.1); float a = atan(f.x, f.y); keep = step(0.42, fract(a * 6.5)) * step(length(f), 0.72 + 0.12 * sin(a * 11.0)) * step(abs(a), 1.75); }
          else { float s = abs(q.x - 0.5) * 2.0; keep = max(step(s, 0.12), step(0.36, fract(vTuv.y * 15.0 - s * 1.2))); }
          if (keep < 0.5) discard;
        }`).replace('texture(uSurf, vec3(vTuv, vLay)).rgb', '(vLay > 15.5 ? vec3(1.5) : vLay > 7.5 && vLay < 8.5 ? texture(uSurf, vec3(vTuv, vLay)).rgb * vec3(3.3, 2.8, 4.6) : texture(uSurf, vec3(vTuv, vLay)).rgb)')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    }, 'leaf');
    batch = new Batch(list, mods, mat, { lod: 0.9, hide: 130 }); batch.addTo(root);
  }
  if (CUR.ground.grass > 0) root.add(buildGrass());
}

/** a 64 m square of grass clumps that wraps around the camera; height, density and colour come from the ground textures */
function buildGrass() {
  const N = 6500, S = 64, r = rng(9), base: number[] = [], tip: number[] = [];
  for (let b = 0; b < 6; b++) { const a = b * 1.05 + 0.3, w = 0.028, h = 0.26 + (b % 3) * 0.11, l = 0.1 + (b % 2) * 0.1, ox = Math.cos(b * 2.1) * 0.13, oz = Math.sin(b * 2.1) * 0.13, c = Math.cos(a), s = Math.sin(a); base.push(ox - s * w, 0, oz + c * w, ox + s * w, 0, oz - c * w, ox + c * l, h, oz + s * l); tip.push(0, 0, 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(base.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  const off = new Float32Array(N * 4); for (let i = 0; i < N; i++) off.set([r() * S, r() * S, r(), r()], i * 4); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = N;
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.uTime, uH: groundTex.h, uSp: groundTex.splat, uG0: { value: new THREE.Color(CUR.ground.grassCol[0]) }, uG1: { value: new THREE.Color(CUR.ground.grassCol[1]) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aOff; attribute float aTip; uniform float uTime; uniform highp sampler2D uH, uSp; uniform vec3 uG0, uG1; varying vec3 vGc;
      float gH(vec2 w) { vec2 f = clamp((w + ${groundTex.size / 2}.0) / ${groundTex.step.toFixed(4)}, 0.0, ${groundTex.seg}.0 - 0.001); ivec2 i = ivec2(f); f -= vec2(i);
        float a = texelFetch(uH, i, 0).r, d = texelFetch(uH, i + ivec2(1, 0), 0).r, b = texelFetch(uH, i + ivec2(0, 1), 0).r, c = texelFetch(uH, i + ivec2(1, 1), 0).r;
        return f.x + f.y <= 1.0 ? a + (d - a) * f.x + (b - a) * f.y : c + (b - c) * (1.0 - f.x) + (d - c) * (1.0 - f.y); }`)
      .replace('#include <begin_vertex>', `
        vec2 gp = aOff.xy + floor((cameraPosition.xz - aOff.xy) / ${S}.0 + 0.5) * ${S}.0;
        float den = textureLod(uSp, gp / ${groundTex.size}.0 + 0.5, 0.0).a, fd = distance(gp, cameraPosition.xz);
        float k = step(aOff.z, den) * (0.7 + 0.8 * aOff.w) * (1.0 - smoothstep(${S * 0.36}, ${S * 0.49}, fd));
        float ga = aOff.w * 40.0; vec3 q = position * k; q.xz = mat2(cos(ga), -sin(ga), sin(ga), cos(ga)) * q.xz;
        float gw = (sin(uTime * 1.8 + gp.x * 0.4 + gp.y * 0.3) + 0.4 * sin(uTime * 3.7 + gp.x)) * 0.05 * aTip * k; q.x += gw; q.z += gw * 0.5;
        vec3 transformed = vec3(gp.x + q.x, gH(gp) + q.y - 0.02, gp.y + q.z); if (k < 0.01) transformed.y = -50.0;
        vGc = mix(uG0 * 0.62, mix(uG0, uG1, aOff.w), aTip);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGc;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4(vGc, 1.0);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'grass2'; void grassAt;
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'grass'; return mesh;
}
