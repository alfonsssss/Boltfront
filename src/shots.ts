// What bullets hit: the very triangles that are drawn. The boxes in solids.ts are for bodies (walking, driving) and as a quick first
// question for sight lines; a box around a staircase, a railing or a chair would stop shots in thin air.
import * as THREE from 'three';
import type { Mat } from './surface';

/** triangles of one model in a tree of boxes: a ray only looks at the few near its path */
class Tris {
  n = 0; tri!: Float32Array; lay!: Uint8Array; box!: Float32Array; kid!: Int32Array; nodes = 0;
  constructor(g: THREE.BufferGeometry) {
    const P = g.attributes.position, L = g.attributes.aTex, I = g.index!, m = I.count / 3, src = new Float32Array(m * 9), sl = new Uint8Array(m), cen = new Float32Array(m * 3); let k = 0;
    for (let i = 0; i < m; i++) {
      const l = L ? Math.round(L.getZ(I.getX(i * 3))) : 0; if (l > 15) continue; /* single leaves and fronds (layers of decor.ts) let bullets through */ sl[k] = l;
      for (let j = 0; j < 3; j++) { const v = I.getX(i * 3 + j); src[k * 9 + j * 3] = P.getX(v); src[k * 9 + j * 3 + 1] = P.getY(v); src[k * 9 + j * 3 + 2] = P.getZ(v); }
      for (let a = 0; a < 3; a++) cen[k * 3 + a] = (src[k * 9 + a] + src[k * 9 + 3 + a] + src[k * 9 + 6 + a]) / 3; k++;
    }
    this.n = k; const ord = new Uint32Array(k); for (let i = 0; i < k; i++) ord[i] = i;
    this.box = new Float32Array(Math.max(1, k) * 2 * 6); this.kid = new Int32Array(Math.max(1, k) * 2 * 2);
    const build = (a: number, b: number): number => {
      const id = this.nodes++, B = this.box, o = id * 6; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, cx0 = 1e9, cy0 = 1e9, cz0 = 1e9, cx1 = -1e9, cy1 = -1e9, cz1 = -1e9;
      for (let i = a; i < b; i++) {
        const t = ord[i]; for (let j = 0; j < 9; j += 3) { const x = src[t * 9 + j], y = src[t * 9 + j + 1], z = src[t * 9 + j + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        const x = cen[t * 3], y = cen[t * 3 + 1], z = cen[t * 3 + 2]; if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; if (z < cz0) cz0 = z; if (z > cz1) cz1 = z;
      }
      B[o] = x0 - 1e-3; B[o + 1] = y0 - 1e-3; B[o + 2] = z0 - 1e-3; B[o + 3] = x1 + 1e-3; B[o + 4] = y1 + 1e-3; B[o + 5] = z1 + 1e-3;
      const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0, ax = ex > ey && ex > ez ? 0 : ey > ez ? 1 : 2, mid = ax === 0 ? (cx0 + cx1) / 2 : ax === 1 ? (cy0 + cy1) / 2 : (cz0 + cz1) / 2;
      let c = a; if (b - a > 4) for (let i = a; i < b; i++) if (cen[ord[i] * 3 + ax] < mid) { const t = ord[i]; ord[i] = ord[c]; ord[c++] = t; }
      if (c === a || c === b) { if (b - a <= 4) { this.kid[id * 2] = -a - 1; this.kid[id * 2 + 1] = b; return id; } c = (a + b) >> 1; }
      const l = build(a, c), r = build(c, b); this.kid[id * 2] = l; this.kid[id * 2 + 1] = r; return id;
    };
    if (k) build(0, k);
    this.tri = new Float32Array(k * 9); this.lay = new Uint8Array(k); for (let i = 0; i < k; i++) { this.tri.set(src.subarray(ord[i] * 9, ord[i] * 9 + 9), i * 9); this.lay[i] = sl[ord[i]]; }
  }
  /** first triangle (either side) along o + d * t with t < max; -1 = none. The triangle is left in hitTri. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
    if (!this.n) return -1; const B = this.box, K = this.kid, T = this.tri, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let best = max, found = -1, sp = 0; stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], o = id * 6;
      const a = (B[o] - ox) * ix, b = (B[o + 3] - ox) * ix, c = (B[o + 1] - oy) * iy, d = (B[o + 4] - oy) * iy, e = (B[o + 2] - oz) * iz, f = (B[o + 5] - oz) * iz;
      const t0 = Math.max(Math.min(a, b), Math.min(c, d), Math.min(e, f)), t1 = Math.min(Math.max(a, b), Math.max(c, d), Math.max(e, f)); if (t1 < 0 || t0 > t1 || t0 > best) continue;
      const l = K[id * 2]; if (l >= 0) { stack[sp++] = l; stack[sp++] = K[id * 2 + 1]; continue; }
      for (let i = -l - 1, z = K[id * 2 + 1]; i < z; i++) {
        const q = i * 9, x0 = T[q], y0 = T[q + 1], z0 = T[q + 2], e1x = T[q + 3] - x0, e1y = T[q + 4] - y0, e1z = T[q + 5] - z0, e2x = T[q + 6] - x0, e2y = T[q + 7] - y0, e2z = T[q + 8] - z0;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, sx = ox - x0, sy = oy - y0, sz = oz - z0, u = (sx * px + sy * py + sz * pz) * inv; if (u < -1e-5 || u > 1.00001) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-5 || u + v > 1.00001) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-4 && t < best) { best = t; found = i; }
      }
    }
    if (found < 0) return -1; hitTri = found; return best;
  }
}
const stack = new Int32Array(256); let hitTri = 0, facing = 0, layer = 0;

export interface Piece { /** broken props are switched off */ on: boolean; t: Tris; inv: Float32Array; m: THREE.Matrix4; id: number }
const cache = new WeakMap<THREE.BufferGeometry, Tris>(), CELL = 8, HALF = 220, N = (HALF * 2) / CELL, grid: Piece[][] = Array.from({ length: N * N }, () => []);
const cell = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL))); let count = 0, stamp = 0, seen = new Int32Array(2048); const bx = new THREE.Box3(), im = new THREE.Matrix4();
export function clearShots() { for (const c of grid) c.length = 0; count = 0; seen.fill(0); stamp = 0; }
/** make a drawn model stop bullets */
export function addShot(g: THREE.BufferGeometry, m: THREE.Matrix4) {
  let t = cache.get(g); if (!t) cache.set(g, (t = new Tris(g))); if (!t.n) return null;
  const B = t.box; bx.min.set(B[0], B[1], B[2]); bx.max.set(B[3], B[4], B[5]); bx.applyMatrix4(m); const p: Piece = { on: true, t, m, inv: new Float32Array(im.copy(m).invert().elements), id: count++ };
  if (count > seen.length) { const n = new Int32Array(seen.length * 2); n.set(seen); seen = n; }
  for (let j = cell(bx.min.z); j <= cell(bx.max.z); j++) for (let i = cell(bx.min.x); i <= cell(bx.max.x); i++) grid[j * N + i].push(p);
  return p;
}
/** distance to one model along a ray, or -1 */
export function rayPiece(p: Piece, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
  const e = p.inv; return p.t.ray(e[0] * ox + e[4] * oy + e[8] * oz + e[12], e[1] * ox + e[5] * oy + e[9] * oz + e[13], e[2] * ox + e[6] * oy + e[10] * oz + e[14], e[0] * dx + e[4] * dy + e[8] * dz, e[1] * dx + e[5] * dy + e[9] * dz, e[2] * dx + e[6] * dy + e[10] * dz, max);
}

/** the latest places where a ray met a model: asked for by the marks and sounds right after a shot */
interface Mark { x: number; y: number; z: number; n: THREE.Vector3; layer: number }
const marks: Mark[] = Array.from({ length: 48 }, () => ({ x: 1e9, y: 0, z: 0, n: new THREE.Vector3(), layer: 0 })); let mk = 0;
export function markAt(p: THREE.Vector3): Mark | null { for (let i = 1; i <= marks.length; i++) { const q = marks[(mk - i + marks.length * 2) % marks.length]; if (Math.abs(q.x - p.x) < 0.02 && Math.abs(q.y - p.y) < 0.02 && Math.abs(q.z - p.z) < 0.02) return q; } return null; }
const LAYER_MAT: Mat[] = ['stone', 'stone', 'stone', 'stone', 'wood', 'metal', 'metal', 'stone', 'leaf', 'sand', 'sand', 'rock', 'snow', 'rock', 'cloth', 'wood']; // order of LAYERS in kit.ts
export const matOfLayer = (l: number): Mat => LAYER_MAT[l] ?? 'stone';

/** first drawn surface along o + d * t (t < max), or max */
export function rayShots(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mark = false) {
  if (!count) return max; stamp++; let best = max, bp: Piece | null = null, bt = 0;
  let ci = Math.floor((ox + HALF) / CELL), cj = Math.floor((oz + HALF) / CELL); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  const ax = Math.abs(dx) < 1e-9, az = Math.abs(dz) < 1e-9, tdx = ax ? 1e18 : CELL / Math.abs(dx), tdz = az ? 1e18 : CELL / Math.abs(dz);
  let tx = ax ? 1e18 : ((ci + (dx > 0 ? 1 : 0)) * CELL - HALF - ox) / dx, tz = az ? 1e18 : ((cj + (dz > 0 ? 1 : 0)) * CELL - HALF - oz) / dz;
  for (let n = 0; n < 130; n++) {
    if (ci >= 0 && cj >= 0 && ci < N && cj < N) for (const p of grid[cj * N + ci]) {
      if (seen[p.id] === stamp || !p.on) continue; seen[p.id] = stamp; const t = rayPiece(p, ox, oy, oz, dx, dy, dz, best);
      if (t >= 0) { best = t; bp = p; bt = hitTri; }
    }
    const next = Math.min(tx, tz); if (next > best) break;
    if (tx < tz) { ci += si; tx += tdx; if (ci < 0 && si < 0 || ci >= N && si > 0) break; } else { cj += sj; tz += tdz; if (cj < 0 && sj < 0 || cj >= N && sj > 0) break; }
  }
  if (bp) layer = bp.t.lay[bt];
  if (mark && bp) {
    const q = marks[mk++ % marks.length], T = bp.t.tri, i = bt * 9; q.x = ox + dx * best; q.y = oy + dy * best; q.z = oz + dz * best; q.layer = bp.t.lay[bt];
    q.n.set(T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]); ev.set(T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2]); q.n.cross(ev).transformDirection(bp.m); facing = q.n.x * dx + q.n.y * dy + q.n.z * dz; if (q.n.x * dx + q.n.y * dy + q.n.z * dz > 0) q.n.negate();
  }
  return best;
}
const ev = new THREE.Vector3();
/** A bullet has met a model at distance t: how thick is what stands there? Looks back from `max` metres behind the surface; the far side faces away from the shooter.
 * Returns the thickness, or -1 when it is thicker than that (or a single sheet that never ends). The layer (material) is left in `lastLayer()`. */
export function thickness(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t: number, max: number) {
  const e = t + max, back = rayShots(ox + dx * e, oy + dy * e, oz + dz * e, -dx, -dy, -dz, max + 0.01, true); if (back > max || facing > 0) return -1;
  return max - back;
}
export const lastLayer = () => layer;
