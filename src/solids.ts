// Collision world for everything built from the Blender kit: oriented boxes and ramps (stairs, slanted roofs) in a coarse grid.
// Soldiers, vehicles, bullets, line of sight and the bots' navigation all ask the same shapes, which are authored together
// with the visible model (tools/blender/kit.py), so what you see is what stops you.
import * as THREE from 'three';

export interface Solid { x: number; y: number; z: number; hx: number; hy: number; hz: number; c: number; s: number; ramp: boolean; r: number; id: number; /** material (surface.ts), and that of the top when it differs */ mat?: string; floor?: string; /** stairs of open treads: a body can stand under them */ open?: boolean; /** drawn by a model in shots.ts: bullets ask that instead */ drawn?: boolean }
/** kit.json entry: kind (b box, r ramp rising along local +z), centre, half size, yaw; o = ramp of open treads; or g (light of a lamp): centre, direction it shines away from, radius */
export type SolidDef = [string, number, number, number, number, number, number, number];

export const STEP_UP = 0.55, BODY_H = 1.7, BODY_R = 0.4;
const CELL = 4, HALF = 220, N = (HALF * 2) / CELL;
const grid: Solid[][] = Array.from({ length: N * N }, () => []);
export const solids: Solid[] = [];
let stamp = 0; let seen = new Int32Array(4096);
const cell = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
const NONE: Solid[] = [];

export function clearSolids() { solids.length = 0; for (const c of grid) c.length = 0; }
export function addSolid(x: number, y: number, z: number, hx: number, hy: number, hz: number, ry: number, ramp = false, mat?: string, floor?: string) {
  const s: Solid = { x, y, z, hx, hy, hz, c: Math.cos(ry), s: Math.sin(ry), ramp, r: Math.hypot(hx, hz), id: solids.length, mat, floor };
  solids.push(s); if (s.id >= seen.length) { const n = new Int32Array(seen.length * 2); n.set(seen); seen = n; }
  const ex = Math.abs(s.c) * hx + Math.abs(s.s) * hz + 0.5, ez = Math.abs(s.s) * hx + Math.abs(s.c) * hz + 0.5;
  for (let j = cell(z - ez); j <= cell(z + ez); j++) for (let i = cell(x - ex); i <= cell(x + ex); i++) grid[j * N + i].push(s);
  return s;
}
/** take a breakable prop's shape out of the world / put it back */
export function toggleSolid(s: Solid, on: boolean) {
  const e = s.r + 0.6; for (let j = cell(s.z - e); j <= cell(s.z + e); j++) for (let i = cell(s.x - e); i <= cell(s.x + e); i++) { const c = grid[j * N + i], k = c.indexOf(s); if (on && k < 0) c.push(s); else if (!on && k >= 0) c.splice(k, 1); }
}
/** place a kit module's collision shapes at (x, y, z) turned by ry */
export function addModule(defs: SolidDef[], x: number, y: number, z: number, ry: number, mat?: string, floor?: string) {
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [k, px, py, pz, hx, hy, hz, r] of defs) if (k !== 'g') addSolid(x + px * c + pz * s, y + py, z - px * s + pz * c, hx, hy, hz, ry + r, k !== 'b', mat, floor).open = k === 'o';
}
export const near = (x: number, z: number) => (Math.abs(x) < HALF && Math.abs(z) < HALF ? grid[cell(z) * N + cell(x)] : NONE);
/** height of the walkable top at local z */
export const topAt = (s: Solid, lz: number) => (s.ramp ? s.y + s.hy * Math.max(-1, Math.min(1, lz / s.hz)) : s.y + s.hy);

/** thickness of open stairs */
const TREAD = 0.3;
/** is there room for a head under these open stairs, at local z (r towards the low end)? */
const under = (s: Solid, lz: number, r: number, head: number) => s.open === true && topAt(s, lz - r) - TREAD >= head;

/** highest surface a body standing at height y can stand on here (terrain height g is the floor) */
export function groundAt(x: number, z: number, y: number, g: number) {
  for (const s of near(x, z)) {
    const dx = x - s.x, dz = z - s.z, lx = dx * s.c - dz * s.s; if (lx > s.hx + 0.1 || lx < -s.hx - 0.1) continue;
    const lz = dx * s.s + dz * s.c; if (lz > s.hz + 0.1 || lz < -s.hz - 0.1) continue;
    const t = topAt(s, lz); if (t > g && t <= y + STEP_UP) g = t;
  }
  return g;
}
/** lowest ceiling above a body standing at y */
export function ceilingAt(x: number, z: number, y: number) {
  let best = 1e9;
  for (const s of near(x, z)) {
    const dx = x - s.x, dz = z - s.z, lz = dx * s.s + dz * s.c; if (Math.abs(dx * s.c - dz * s.s) > s.hx || Math.abs(lz) > s.hz) continue;
    const b = s.open ? topAt(s, lz) - TREAD : s.y - s.hy; if (b < y + 1 || b >= best) continue;
    best = b;
  }
  return best;
}
/** does a body of radius r fit at height y? */
export function fits(x: number, z: number, y: number, r = BODY_R, h = BODY_H) {
  for (const s of near(x, z)) {
    if (s.y - s.hy >= y + h || s.y + s.hy <= y + STEP_UP) continue;
    const dx = x - s.x, dz = z - s.z, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
    const qx = Math.max(-s.hx, Math.min(s.hx, lx)), qz = Math.max(-s.hz, Math.min(s.hz, lz));
    if (s.ramp && (topAt(s, qz) <= y + STEP_UP || under(s, qz, r, y + h))) continue;
    if ((lx - qx) ** 2 + (lz - qz) ** 2 < r * r) return false;
  }
  return true;
}
const P = { x: 0, z: 0, hit: false };
/** push a round body out of every wall it touches (returns a shared object) */
export function pushOut(x: number, z: number, y: number, r = BODY_R, h = BODY_H, minTop = STEP_UP) {
  P.hit = false;
  for (let it = 0; it < 3; it++) {
    let moved = false;
    for (const s of near(x, z)) {
      if (s.y - s.hy >= y + h || s.y + s.hy <= y + minTop) continue;
      const dx = x - s.x, dz = z - s.z, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
      const qx = Math.max(-s.hx, Math.min(s.hx, lx)), qz = Math.max(-s.hz, Math.min(s.hz, lz));
      if (s.ramp && (topAt(s, qz) <= y + minTop || under(s, qz, r, y + h))) continue;
      let ex = lx - qx, ez = lz - qz; const d2 = ex * ex + ez * ez; if (d2 >= r * r - 1e-6) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; ex *= k; ez *= k; }
      else { // centre inside: leave by the nearest side
        const px = s.hx - Math.abs(lx), pz = s.hz - Math.abs(lz);
        if (px < pz) { ex = (px + r) * Math.sign(lx || 1); ez = 0; } else { ex = 0; ez = (pz + r) * Math.sign(lz || 1); }
      }
      x += ex * s.c + ez * s.s; z += -ex * s.s + ez * s.c; moved = P.hit = true;
    }
    if (!moved) break;
  }
  P.x = x; P.z = z; return P;
}

/** normal of the last surface hit by raySolids */
export const hitN = new THREE.Vector3();
let hitSolid: Solid | null = null;
/** the shape the last raySolids stopped at (tools/phantom.cjs) */
export const lastSolid = () => hitSolid;
function rayOne(s: Solid, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, best: number) {
  const rx = ox - s.x, ry = oy - s.y, rz = oz - s.z;
  const lx = rx * s.c - rz * s.s, lz = rx * s.s + rz * s.c, vx = dx * s.c - dz * s.s, vz = dx * s.s + dz * s.c;
  let t0 = -1e9, t1 = best, ax = 0;
  // three slabs
  if (Math.abs(vx) < 1e-9) { if (Math.abs(lx) > s.hx) return -1; } else { const a = (-s.hx - lx) / vx, b = (s.hx - lx) / vx, lo = Math.min(a, b), hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 0; } if (hi < t1) t1 = hi; if (t0 > t1) return -1; }
  if (Math.abs(dy) < 1e-9) { if (Math.abs(ry) > s.hy) return -1; } else { const a = (-s.hy - ry) / dy, b = (s.hy - ry) / dy, lo = Math.min(a, b), hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 1; } if (hi < t1) t1 = hi; if (t0 > t1) return -1; }
  if (Math.abs(vz) < 1e-9) { if (Math.abs(lz) > s.hz) return -1; } else { const a = (-s.hz - lz) / vz, b = (s.hz - lz) / vz, lo = Math.min(a, b), hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 2; } if (hi < t1) t1 = hi; if (t0 > t1) return -1; }
  if (s.ramp) { // the slanted top: keep the part below the plane y = z * hy / hz
    const k = s.hy / s.hz, f0 = ry - lz * k, f1 = dy - vz * k;
    if (Math.abs(f1) < 1e-9) { if (f0 > 0) return -1; } else { const t = -f0 / f1; if (f1 < 0) { if (t > t0) { t0 = t; ax = 3; } } else if (t < t1) t1 = t; if (t0 > t1) return -1; }
  }
  if (t0 <= 0.001) return -1; // starting inside: ignore
  hitAxis = ax; hitV = [vx, dy, vz]; return t0;
}
let hitAxis = 0, hitV = [0, 0, 0];
/** first wall / roof / floor hit along a ray (d need not be unit length); returns t or max. Fills hitN when wantN. */
export function raySolids(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, wantN = false, boxesOnly = false) {
  if (!solids.length) return max;
  stamp++; let best = max; hitSolid = null; let bx = 0, bv = hitV;
  let ci = Math.floor((ox + HALF) / CELL), cj = Math.floor((oz + HALF) / CELL);
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  const tdx = Math.abs(dx) < 1e-9 ? 1e18 : CELL / Math.abs(dx), tdz = Math.abs(dz) < 1e-9 ? 1e18 : CELL / Math.abs(dz);
  let tx = tdx > 1e17 ? 1e18 : ((ci + (dx > 0 ? 1 : 0)) * CELL - HALF - ox) / dx, tz = tdz > 1e17 ? 1e18 : ((cj + (dz > 0 ? 1 : 0)) * CELL - HALF - oz) / dz;
  for (let n = 0; n < 260; n++) {
    if (ci >= 0 && cj >= 0 && ci < N && cj < N) for (const s of grid[cj * N + ci]) {
      if (seen[s.id] === stamp || boxesOnly && s.drawn) continue; seen[s.id] = stamp;
      const t = rayOne(s, ox, oy, oz, dx, dy, dz, best); if (t >= 0 && t < best) { best = t; hitSolid = s; bx = hitAxis; bv = hitV; }
    }
    const next = Math.min(tx, tz); if (next > best) break;
    if (tx < tz) { ci += si; tx += tdx; if (ci < 0 && si < 0 || ci >= N && si > 0) break; } else { cj += sj; tz += tdz; if (cj < 0 && sj < 0 || cj >= N && sj > 0) break; }
  }
  if (wantN && hitSolid) { const s = hitSolid as Solid; let nx = 0, ny = 0, nz = 0; if (bx === 0) nx = -Math.sign(bv[0]); else if (bx === 1) ny = -Math.sign(bv[1]); else if (bx === 2) nz = -Math.sign(bv[2]); else { ny = 1; nz = -s.hy / s.hz; } hitN.set(nx * s.c + nz * s.s, ny, -nx * s.s + nz * s.c).normalize(); }
  return best;
}
