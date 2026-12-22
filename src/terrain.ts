import { clouds, smokeBetween } from './smoke';
import * as THREE from 'three';
import { breathe, progress } from './breathe';
import { shared, SUN_LIGHT_DIR, HAZE } from './gfx';
import { buildDecor, decorBatch } from './decor';
import { World } from './world';
import { matOf, type Mat } from './surface';
import { CUR, MapDef, Pad, Place } from './maps';
import { Batch, KIT, Placed, layerOf, modules, surfaces, surfaceMaterial } from './kit';
import { addModule, clearSolids, fits, groundAt, raySolids, solids } from './solids';
import { addShot, clearShots, lastLayer, matOfLayer, rayShots, thickness } from './shots';

// Deterministic value noise so the map is the same every match.
function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number) {
  let s = 0, amp = 1, f = 1, n = 0;
  for (let i = 0; i < 4; i++) { s += noise(x * f, y * f) * amp; n += amp; amp *= 0.45; f *= 2.03; }
  return s / n;
}

export const MAP = 170; // half size in metres
export const WATER = 0.0;

export interface Obstacle { x: number; z: number; r: number; top: number }
export interface CapturePoint { name: string; x: number; z: number; r: number }

export const POINTS: CapturePoint[] = [
  { name: 'A', x: -62, z: -44, r: 10 }, { name: 'B', x: 104, z: -62, r: 10 }, { name: 'C', x: 0, z: 0, r: 11 }, { name: 'D', x: -104, z: 62, r: 10 }, { name: 'E', x: 62, z: 44, r: 10 },
];
/** Use a map's flag layout (POINTS keeps its identity: every module holds the same array). Call before anything reads height(). */
export function applyMap(m: MapDef) {
  const set = (i: number, x: number, z: number) => { POINTS[i].x = x; POINTS[i].z = z; };
  set(0, m.A.x, m.A.z); set(1, m.B.x, m.B.z); set(2, 0, 0); set(3, -m.B.x, -m.B.z); set(4, -m.A.x, -m.A.z);
  for (const p of POINTS) p.r = m.flagR ?? (p === POINTS[2] ? 11 : 10); BASES[0].z = -(m.base ?? 128); BASES[1].z = m.base ?? 128;
  grid = null; pads = null;
}
/** floor height at a flag (the C flag of Sunset Island stands on the bridge) */
/** half size of what the small maps show */
export const viewR = () => CUR.view ?? MAP;
export const pointY = (i: number) => (i === 2 && CUR.layout.flagC !== undefined ? CUR.layout.flagC : height(POINTS[i].x, POINTS[i].z));
export const BASES = [
  { x: 0, z: -128 }, // team 0 (Tide, player)
  { x: 0, z: 128 },  // team 1 (Ember)
];


// point-symmetric map so neither side has a terrain advantage
function rawHeight(x: number, z: number) {
  const a = rawHalf(x, z), b = rawHalf(-x, -z);
  return (a + b) / 2 + (Math.max(a, b) - Math.min(a, b)) * 0.25;
}
function rawHalf(x: number, z: number) {
  const d = Math.max(Math.abs(x), Math.abs(z)) / MAP;
  const r = Math.hypot(x, z) / MAP;
  const edge = Math.max(d, r * 0.86);
  let h = CUR.shape(x, z, fbm);
  // island falloff into the sea
  const fall = Math.max(0, edge - 0.78) / 0.22;
  h = h * (1 - fall) - fall * fall * 14 + 3;
  return CUR.post ? CUR.post(x, z, h) : h;
}

// Gameplay height = exact interpolation of the rendered terrain mesh (fast and matches the visuals).
export const SIZE = MAP * 2 + 80, SEG = 300, STEP = SIZE / SEG, ROW = SEG + 1;
let grid: Float32Array | null = null;
function buildGrid() {
  grid = new Float32Array(ROW * ROW);
  for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) grid[j * ROW + i] = smoothHeight(-SIZE / 2 + i * STEP, -SIZE / 2 + j * STEP);
}
export function height(x: number, z: number) {
  if (!grid) buildGrid();
  const g = grid!;
  let fx = (x + SIZE / 2) / STEP, fz = (z + SIZE / 2) / STEP;
  fx = Math.max(0, Math.min(SEG - 1e-4, fx)); fz = Math.max(0, Math.min(SEG - 1e-4, fz));
  const i = fx | 0, j = fz | 0; fx -= i; fz -= j;
  const a = g[j * ROW + i], d = g[j * ROW + i + 1], b = g[(j + 1) * ROW + i], c = g[(j + 1) * ROW + i + 1];
  return fx + fz <= 1 ? a + (d - a) * fx + (b - a) * fz : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
}

// ---------- building ground: every pad and every house levels the terrain under it ----------
interface P2 { x: number; z: number; hx: number; hz: number; c: number; s: number; h: number; fall: number }
let pads: P2[] | null = null;
/** hand-placed modules of the current map with world position and turn (radians) */
export let places: { id: string; x: number; z: number; ry: number; y: number | null; up: number; tint?: string }[] = [];
/** ground footprint of a module (half sizes + centre offset) from its collision shapes */
const foot: Record<string, [number, number, number, number]> = {};
export function footprint(id: string) {
  if (foot[id]) return foot[id]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [_k, x, y, z, hx, hy, hz, r] of KIT[id] ?? []) { if (_k === 'g' || y - hy > 1.2) continue; const c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r)), ex = c * hx + n * hz, ez = n * hx + c * hz; x0 = Math.min(x0, x - ex); x1 = Math.max(x1, x + ex); z0 = Math.min(z0, z - ez); z1 = Math.max(z1, z + ez); }
  if (x0 > x1) return (foot[id] = [0.5, 0.5, 0, 0]);
  return (foot[id] = [(x1 - x0) / 2, (z1 - z0) / 2, (x0 + x1) / 2, (z0 + z1) / 2]);
}
const LEVEL = /^(house|shop|ruin|warehouse|bunker|hangar|cabin|station|plant|tower|scaffold|cont|tent|shipshed|hull|archway|wall_high|stall|dome|truck|tank$|mast|fountain|saloon|shack|headframe|watertower|deck$)/;
function layoutPads() {
  const D = Math.PI / 180, L = CUR.layout; places = [];
  const add = (p: Place, m: boolean) => { const s = m ? -1 : 1, a = typeof p[4] === 'string'; places.push({ id: p[0], x: p[1] * s, z: p[2] * s, ry: (p[3] + (m ? 180 : 0)) * D, y: a ? +(p[4] as string).slice(1) : null, up: a ? 0 : (p[4] as number) ?? 0, tint: p[5] }); };
  for (const p of L.half) { add(p, false); add(p, true); } for (const p of L.one) add(p, false);
  const out: P2[] = [], pad = (p: Pad, m: boolean) => { const s = m ? -1 : 1, x = p.x * s, z = p.z * s; out.push({ x, z, hx: p.hx, hz: p.hz, c: Math.cos((p.ry ?? 0) * D), s: Math.sin((p.ry ?? 0) * D), h: p.h ?? rawHeight(x, z), fall: p.fall ?? 8 }); };
  for (const p of L.pads) { pad(p, false); if (!p.one) pad(p, true); }
  const big = out.slice();
  for (const p of places) {
    if (p.y !== null || !LEVEL.test(p.id)) continue; const [hx, hz, ox, oz] = footprint(p.id), c = Math.cos(p.ry), n = Math.sin(p.ry), x = p.x + ox * c + oz * n, z = p.z - ox * n + oz * c;
    if (big.some((b) => padK(b, x, z) > 0.98)) continue; // already on a levelled square
    let h = rawHeight(x, z); for (const b of big) h += (b.h - h) * padK(b, x, z);
    out.push({ x, z, hx: hx + 0.8, hz: hz + 0.8, c, s: n, h, fall: 6 });
  }
  return out;
}
function padK(p: P2, x: number, z: number) {
  const dx = x - p.x, dz = z - p.z, ex = Math.abs(dx * p.c - dz * p.s) - p.hx, ez = Math.abs(dx * p.s + dz * p.c) - p.hz; if (ex > p.fall || ez > p.fall) return 0;
  const d = Math.hypot(Math.max(0, ex), Math.max(0, ez)); if (d >= p.fall) return 0; const t = 1 - d / p.fall; return t * t * (3 - 2 * t);
}
function smoothHeight(x: number, z: number) {
  pads ??= layoutPads(); let h = rawHeight(x, z);
  for (const p of pads) { if (Math.abs(x - p.x) > p.hx + p.hz + p.fall || Math.abs(z - p.z) > p.hx + p.hz + p.fall) continue; const k = padK(p, x, z); if (k > 0) h += (p.h - h) * k; }
  return h;
}

export function normalAt(x: number, z: number, out = new THREE.Vector3()) {
  const e = 0.8;
  return out.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
}

export const obstacles: Obstacle[] = [];

// ---------- foliage: trees block bullets and sight (trunk + crown volume), in a grid so long rays stay cheap ----------
export interface Foliage { x: number; z: number; r: number; bot: number; top: number }
const FG = 16, FN = Math.ceil((MAP * 2 + 40) / FG), fgrid: Foliage[][] = Array.from({ length: FN * FN }, () => []);
const fcell = (v: number) => Math.max(0, Math.min(FN - 1, Math.floor((v + MAP + 20) / FG)));
export const foliage: Foliage[] = [];
export function addFoliage(f: Foliage) {
  foliage.push(f);
  for (let i = fcell(f.x - f.r); i <= fcell(f.x + f.r); i++) for (let j = fcell(f.z - f.r); j <= fcell(f.z + f.r); j++) fgrid[j * FN + i].push(f);
}
let fstamp = 0; const fseen = new WeakMap<Foliage, number>();
/** first foliage hit along segment a + d*t (t in 0..len along unit xz-direction param), returns t (0..1) or -1 */
function foliageHit(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, tMax: number): number {
  if (!foliage.length) return -1;
  fstamp++;
  const a = dx * dx + dz * dz; if (a < 1e-9) return -1;
  const len = Math.sqrt(a) * tMax, n = Math.max(1, Math.ceil(len / (FG * 0.5)));
  let best = -1;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * tMax, ci = fcell(ax + dx * t), cj = fcell(az + dz * t);
    for (const f of fgrid[cj * FN + ci]) {
      if (fseen.get(f) === fstamp) continue; fseen.set(f, fstamp);
      const fx = ax - f.x, fz = az - f.z, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - f.r * f.r;
      const disc = b * b - 4 * a * c; if (disc < 0) continue;
      const sq = Math.sqrt(disc), t0 = (-b - sq) / (2 * a), t1 = (-b + sq) / (2 * a);
      if (t1 < 0.02 || t0 > tMax) continue;
      const e0 = Math.max(t0, 0.02), e1 = Math.min(t1, tMax);
      const y0 = ay + dy * e0, y1 = ay + dy * e1;
      if (Math.max(y0, y1) < f.bot || Math.min(y0, y1) > f.top) continue;
      // first point inside the vertical band
      let th = e0; if (y0 < f.bot) th = e0 + (f.bot - y0) / (dy || 1e-9); else if (y0 > f.top) th = e0 + (f.top - y0) / (dy || -1e-9);
      if (best < 0 || th < best) best = th;
    }
    if (best >= 0 && best <= t + 1e-6) break;
  }
  return best;
}

/** Line of sight between two points (terrain + obstacles). */
export function lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  if (clouds.length && smokeBetween(ax, ay, az, bx, by, bz)) return false;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(2, Math.ceil(len / 2.5));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
    if (height(x, z) > y) return false;
  }
  for (const o of obstacles) {
    // segment vs vertical cylinder in xz
    const fx = ax - o.x, fz = az - o.z;
    const a = dx * dx + dz * dz; if (a < 1e-6) continue;
    const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - o.r * o.r;
    const disc = b * b - 4 * a * c; if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t > 0.02 && t < 0.98 && ay + dy * t < o.top) return false;
  }
  // the boxes are quick to ask; only when one is in the way do we look at what is really drawn there
  if (raySolids(ax, ay, az, dx, dy, dz, 1) < 0.985 && (raySolids(ax, ay, az, dx, dy, dz, 1, false, true) < 0.985 || rayShots(ax, ay, az, dx, dy, dz, 1) < 0.985)) return false;
  const fh = foliageHit(ax, ay, az, dx, dy, dz, 1); if (fh >= 0 && fh < 0.98) return false;
  return true;
}

/** Ray march: returns distance to first terrain/obstacle hit, up to max. */
/** Bullets go through thin things. How much of the damage is left behind the surface at distance t along the ray, and where the bullet comes out: null = it stops there.
 * Only drawn models let bullets through, never the ground. Wood, plaster and cloth take less than metal; a wall is about 0.3 m. deep = the thickest wall this shot gets through. */
const PEN_KEEP: Partial<Record<Mat, number>> = { wood: 0.85, cloth: 0.95, leaf: 1, metal: 0.6 };
export function goThrough(o: THREE.Vector3, d: THREE.Vector3, t: number, deep = 0.6): { t: number; keep: number } | null {
  const k = thickness(o.x, o.y, o.z, d.x, d.y, d.z, t, deep); if (k < 0) return null; const m = PEN_KEEP[matOfLayer(lastLayer())] ?? 0.75;
  const e = t + k + 0.01, x = o.x + d.x * e, y = o.y + d.y * e, z = o.z + d.z * e; if (height(x, z) > y || height(o.x + d.x * t, o.z + d.z * t) > o.y + d.y * t - 0.02) return null;
  return { t: e, keep: m * (1 - 0.5 * k / deep) };
}
export function rayHitWorld(o: THREE.Vector3, d: THREE.Vector3, max: number) {
  let best = max;
  const step = 1.2;
  let prevT = 0;
  for (let t = Math.min(step, max); ; t = Math.min(max, t + step)) { // the end point counts too: rockets and grenades ask about very short steps
    const y = o.y + d.y * t;
    if (height(o.x + d.x * t, o.z + d.z * t) > y) {
      let lo = prevT, hi = t;
      for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; height(o.x + d.x * m, o.z + d.z * m) > o.y + d.y * m ? (hi = m) : (lo = m); }
      best = Math.min(hi, max - 1e-4); break;
    }
    if (t >= max) break; prevT = t;
  }
  for (const ob of obstacles) {
    const fx = o.x - ob.x, fz = o.z - ob.z;
    const a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
    const b = 2 * (fx * d.x + fz * d.z), c = fx * fx + fz * fz - ob.r * ob.r;
    const disc = b * b - 4 * a * c; if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t > 0 && t < best && o.y + d.y * t < ob.top) best = t;
  }
  best = Math.min(best, raySolids(o.x, o.y, o.z, d.x, d.y, d.z, best, false, true));
  return rayShots(o.x, o.y, o.z, d.x, d.y, d.z, best, true); // buildings, props and trees: exactly what is drawn
}


/** walkable floor under a body at height y: terrain, bridge decks, stairs, upper floors, roofs */
export const floorAt = (x: number, z: number, y: number) => groundAt(x, z, y, height(x, z));

/** Terrain heights packed in a texture (for water depth colour). */
function heightTexture() {
  if (!grid) buildGrid();
  const data = new Uint8Array(ROW * ROW);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round(((grid![i] + 20) / 60) * 255)));
  const t = new THREE.DataTexture(data, ROW, ROW, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export let world: World;
export const terrainWet = { value: 0 }; // 1 = rain-darkened ground (storm variant)
export const lavaLevel = { value: 0 }; // height of the lava lake (Volcano Isle)
export const LAVA_LOW = 15, LAVA_HIGH = 18.6;
/** the lava stays low for 38 s, rises in 6, stays high for 16 and sinks again */
export function lavaTide(t: number) { const p = t % 66; return LAVA_LOW + (LAVA_HIGH - LAVA_LOW) * (p < 38 ? 0 : p < 44 ? st(0, 1, (p - 38) / 6) : p < 60 ? 1 : 1 - st(0, 1, (p - 60) / 6)); }
/** no feet here: the lava bed, also while the lava is low */
export const inLava = (x: number, z: number, y: number) => !!CUR.lava && y < LAVA_HIGH + 0.2 && Math.hypot(x, z) < CUR.lava + 2;
export const onIce = (x: number, z: number, y: number) => !!CUR.ice && Math.hypot(x, z) < CUR.ice && y < height(x, z) + 0.1;
const GLSL_NOISE = `
  float th21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float tn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(th21(i), th21(i + vec2(1,0)), f.x), mix(th21(i + vec2(0,1)), th21(i + vec2(1,1)), f.x), f.y); }
  float tfbm(vec2 p){ return tn2(p) * 0.55 + tn2(p * 2.1 + 7.3) * 0.3 + tn2(p * 4.3 + 1.7) * 0.15; }
`;

// ---------- what lies on the ground: roads, paving, grass and the shade around buildings, painted once per map ----------
const SP = 1024;
/** splat texture: r road, g stone paving, b concrete, a grass density; ao: contact shade */
export const groundTex = { size: SIZE, seg: SEG, step: STEP, h: { value: null as THREE.Texture | null }, splat: { value: null as THREE.Texture | null }, ao: { value: null as THREE.Texture | null } };
let splat = new Uint8Array(SP * SP * 4);
const sp = (v: number) => Math.max(0, Math.min(SP - 1, Math.round((v / SIZE + 0.5) * SP - 0.5)));
/** 0..1 how much road or paving is here */
export const roadAt = (x: number, z: number) => { const k = (sp(z) * SP + sp(x)) * 4; return Math.max(splat[k], splat[k + 1], splat[k + 2]) / 255; };
export const grassAt = (x: number, z: number) => splat[(sp(z) * SP + sp(x)) * 4 + 3] / 255;
const st = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
async function paintGround(full: boolean) {
  splat.fill(0); const ao = new Uint8Array(SP * SP).fill(255), px = SIZE / SP, at = (i: number) => (i + 0.5) * px - SIZE / 2, L = CUR.layout;
  const area = (x0: number, x1: number, z0: number, z1: number, f: (x: number, z: number, k: number) => void) => { for (let j = sp(z0); j <= sp(z1); j++) for (let i = sp(x0); i <= sp(x1); i++) f(at(i), at(j), j * SP + i); };
  const CH = { dirt: 0, stone: 1, concrete: 2 };
  for (const rd of L.roads) for (const m of [1, -1]) for (let n = 0; n + 1 < rd.pts.length; n++) {
    const [ax, az] = rd.pts[n].map((v) => v * m), [bx, bz] = rd.pts[n + 1].map((v) => v * m), w = rd.w / 2 + 2.5, l2 = (bx - ax) ** 2 + (bz - az) ** 2, c = CH[rd.kind ?? 'dirt'];
    area(Math.min(ax, bx) - w, Math.max(ax, bx) + w, Math.min(az, bz) - w, Math.max(az, bz) + w, (x, z, k) => { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)), d = Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) + (fbm(x * 0.35, z * 0.35) - 0.5) * 2.4, v = 255 * (1 - st(rd.w / 2 - 0.9, rd.w / 2 + 0.7, d)); if (v > splat[k * 4 + c]) splat[k * 4 + c] = v; });
  }
  for (const p of L.pads) { if (!p.pave) continue; const c = CH[p.pave], cs = Math.cos((p.ry ?? 0) * Math.PI / 180), sn = Math.sin((p.ry ?? 0) * Math.PI / 180), R = p.hx + p.hz + 3;
    for (const m of p.one ? [1] : [1, -1]) area(p.x * m - R, p.x * m + R, p.z * m - R, p.z * m + R, (x, z, k) => { const dx = x - p.x * m, dz = z - p.z * m, e = Math.max(Math.abs(dx * cs - dz * sn) - p.hx, Math.abs(dx * sn + dz * cs) - p.hz) + (fbm(x * 0.5, z * 0.5) - 0.5) * (p.pave === 'concrete' ? 1 : 4), v = 255 * (1 - st(-0.8, 0.8, e)); if (v > splat[k * 4 + c]) splat[k * 4 + c] = v; }); }
  if (!full) return; // the first pass only has to know where the roads are
  await breathe();
  for (const s of solids) { // soft shade where things meet the ground, no grass inside
    const g = height(s.x, s.z); if (s.y - s.hy > g + 0.7 || s.y + s.hy < g + 0.25) continue; const W = 1.7, ex = Math.abs(s.c) * s.hx + Math.abs(s.s) * s.hz + W, ez = Math.abs(s.s) * s.hx + Math.abs(s.c) * s.hz + W, hh = Math.min(1, (s.y + s.hy - g) / 1.6);
    area(s.x - ex, s.x + ex, s.z - ez, s.z + ez, (x, z, k) => { const dx = x - s.x, dz = z - s.z, qx = Math.abs(dx * s.c - dz * s.s) - s.hx, qz = Math.abs(dx * s.s + dz * s.c) - s.hz, d = Math.hypot(Math.max(0, qx), Math.max(0, qz)), v = 255 * (1 - (1 - st(-0.2, W, d)) * 0.55 * hh); if (v < ao[k]) ao[k] = v; if (d < 0.15) splat[k * 4 + 3] = 1; });
  }
  const G = CUR.ground.grass;
  for (let j = 0; j < SP; j++) { if (j % 24 === 0) await breathe(); for (let i = 0; i < SP; i++) { const k = (j * SP + i) * 4, x = at(i), z = at(j); if (splat[k + 3] === 1) { splat[k + 3] = 0; continue; } const rd = Math.max(splat[k], splat[k + 1], splat[k + 2]) / 255, h = height(x, z); if (!G || h < 2.5 || rd > 0.6) { splat[k + 3] = 0; continue; }
    const sl = Math.abs(height(x + 1, z) - height(x - 1, z)) + Math.abs(height(x, z + 1) - height(x, z - 1)), n = fbm(x * 0.05 + 3, z * 0.05 - 8); splat[k + 3] = 255 * G * (1 - rd / 0.6) * (1 - st(0.7, 1.4, sl)) * (0.18 + 0.82 * st(0.36, 0.6, n)) * st(2.5, 3.6, h); } }
  const tex = (d: Uint8Array | Float32Array, n: number, f: THREE.PixelFormat, t: THREE.TextureDataType, lin: boolean) => { const q = new THREE.DataTexture(d as any, n, n, f, t); q.magFilter = q.minFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; q.needsUpdate = true; return q; };
  for (const q of [groundTex.h, groundTex.splat, groundTex.ao]) q.value?.dispose();
  groundTex.splat.value = tex(splat, SP, THREE.RGBAFormat, THREE.UnsignedByteType, true); groundTex.ao.value = tex(ao, SP, THREE.RedFormat, THREE.UnsignedByteType, true); groundTex.h.value = tex(grid!, ROW, THREE.RedFormat, THREE.FloatType, false);
}

/** soft contact shade under something that is placed after the ground was painted */
export function groundShade(x: number, z: number, r: number) {
  const t = groundTex.ao.value as THREE.DataTexture | null; if (!t) return; const d = t.image.data as unknown as Uint8Array, px = SIZE / SP;
  for (let j = sp(z - r); j <= sp(z + r); j++) for (let i = sp(x - r); i <= sp(x + r); i++) { const q = Math.hypot((i + 0.5) * px - SIZE / 2 - x, (j + 0.5) * px - SIZE / 2 - z) / r; if (q < 1) d[j * SP + i] = Math.min(d[j * SP + i], 255 * (1 - 0.6 * (1 - q * q))); }
  t.needsUpdate = true;
}

function terrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (sh) => {
    const G = CUR.ground, v4 = (q: [string, [number, number, number]]) => ({ value: new THREE.Vector4(...q[1], layerOf(q[0])) });
    Object.assign(sh.uniforms, { uTime: shared.uTime, uWet: terrainWet, uSurf: surfaces, uSp: groundTex.splat, uAo: groundTex.ao, gBase: v4(G.base), gAlt: v4(G.alt), gRock: v4(G.rock), gBeach: v4(G.beach), gRoad: v4(G.road), uPatch: { value: G.patch }, uLava: { value: CUR.lava ?? 0 }, uIce: { value: CUR.ice ?? 0 }, uLavaY: lavaLevel });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = transformed; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray uSurf; uniform sampler2D uSp, uAo; varying vec3 vWP; varying vec3 vWN;
      uniform float uTime, uWet, uPatch, uLava, uLavaY, uIce; uniform vec4 gBase, gAlt, gRock, gBeach, gRoad;
      ${GLSL_NOISE}
      vec3 lay(vec4 g, vec2 p) { return texture(uSurf, vec3(p, g.w)).rgb * g.rgb; }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec2 xz = vWP.xz; float h = vWP.y, n = tfbm(xz * 0.035), n2 = tfbm(xz * 0.22 + 5.0); vec3 N0 = normalize(vWN); float ny = N0.y;
        vec2 suv = xz / ${SIZE}.0 + 0.5; vec4 S = texture2D(uSp, suv);
        // two scales of the same surface mixed by noise: no visible tiling
        vec3 ga = mix(lay(gBase, xz * 0.21), lay(gBase, vec2(xz.y, -xz.x) * 0.083 + 0.3), 0.25 + 0.35 * n2);
        vec3 gb = mix(lay(gAlt, xz * 0.19), lay(gAlt, vec2(xz.y, -xz.x) * 0.07), 0.3);
        float la = dot(ga, vec3(0.6)), pm = smoothstep(uPatch - 0.06, uPatch + 0.1, n * 0.72 + n2 * 0.28 + (la - 0.3) * 0.22);
        vec3 col = mix(gb, ga, pm);
        // stony slopes: rock projected from the side it faces
        float rk = 1.0 - smoothstep(0.74, 0.86, ny + (n2 - 0.5) * 0.12);
        if (rk > 0.01) { vec3 a = abs(N0); vec2 su = a.x > a.z ? vec2(xz.y, h) : vec2(xz.x, h), sr = mat2(0.8, -0.6, 0.6, 0.8) * su; float far = smoothstep(25.0, 90.0, distance(cameraPosition, vWP)), v = tfbm(su * vec2(0.07, 0.11) + 11.0);
          // the fine grain fades out with distance (it would show its tiles), broad turned layers, ledges and gullies take over
          vec3 r1 = mix(lay(gRock, su * 0.17), lay(gRock, sr * 0.071 + 0.2), max(0.75 * far, smoothstep(0.42, 0.58, v))), r2 = lay(gRock, sr * 0.023 + 0.4);
          float ledge = tfbm(vec2((su.x + h * 0.4) * 0.035, h * 0.42 + v * 2.0)), gully = tfbm(vec2(su.x * 0.3 + v * 2.0, h * 0.045));
          vec3 rc = r1 * (0.5 + r2 * 1.1) * (0.62 + 0.5 * ledge + 0.35 * gully); if (gBase.w == gAlt.w) rc = mix(rc, ga * 0.92, smoothstep(0.56, 0.66, ledge) * 0.85); // snow lies on the ledges
          col = mix(col, rc, rk); }
        col = mix(col, mix(lay(gBeach, xz * 0.16), lay(gBeach, xz * 0.05), 0.4), (1.0 - smoothstep(1.7, 2.7, h + (n2 - 0.5) * 1.2)) * (1.0 - S.b));
        if (uIce > 0.5) { float rr = length(xz) + (n2 - 0.5) * 7.0, ice = 1.0 - smoothstep(uIce - 3.0, uIce, rr); // frozen lake: dark ice, white cracks, blown snow
          float cr = min(abs(tfbm(xz * 0.09 + 3.0) - 0.5), abs(tfbm(xz * 0.21 + 9.0) - 0.5) * 1.8); vec3 ic = mix(vec3(0.17, 0.33, 0.42), vec3(0.3, 0.48, 0.56), n2); ic = mix(ic, vec3(0.78, 0.88, 0.94), (1.0 - smoothstep(0.004, 0.02, cr)) * 0.8); ic = mix(ic, col, smoothstep(0.5, 0.66, n * 0.6 + n2 * 0.4) * 0.85); col = mix(col, ic, ice); }
        // roads and yards
        float edge = n2 * 0.35;
        if (S.r > 0.02) col = mix(col, mix(lay(gRoad, xz * 0.2), lay(gRoad, xz.yx * 0.07), 0.35), smoothstep(0.15 + edge, 0.55 + edge, S.r));
        if (S.g > 0.02) col = mix(col, texture(uSurf, vec3(xz * 0.62, 7.0)).rgb * vec3(1.12, 1.07, 0.98) * (0.82 + 0.3 * n), smoothstep(0.25 + edge, 0.5 + edge, S.g));
        if (S.b > 0.02) { vec2 sl = abs(fract(xz / 5.0) - 0.5); col = mix(col, texture(uSurf, vec3(xz * 0.2, 2.0)).rgb * vec3(0.84, 0.82, 0.78) * (0.8 + 0.32 * n2) * (1.0 - 0.35 * smoothstep(0.485, 0.495, max(sl.x, sl.y))), smoothstep(0.3 + edge * 0.4, 0.5 + edge * 0.4, S.b)); }
        col *= (0.84 + 0.3 * n) * texture2D(uAo, suv).r;
        col *= mix(1.0, 0.62, 1.0 - smoothstep(0.1, 1.1, h)); // wet edge at the waterline
        col = mix(col, col * vec3(0.6, 0.64, 0.7), uWet * 0.55);
        if (h < 0.7 && uLava < 0.5) { float wave = 0.12 * sin(uTime * 1.3 + xz.x * 0.07 + xz.y * 0.05) + 0.25 * fract(uTime * 0.12 + tn2(xz * 0.05) * 0.5) - 0.1; float foam = 1.0 - smoothstep(0.0, 0.16, abs(h - 0.12 - wave)); col = mix(col, vec3(0.9, 0.9, 0.86), foam * (0.3 + 0.5 * tn2(xz * 1.6 + uTime * 0.6))); }
        vec3 lavaE = vec3(0.0);
        if (uLava > 0.5) { float w = 1.0 - smoothstep(0.0, 1.6, h - uLavaY); float rr = length(xz); w *= 1.0 - smoothstep(uLava, uLava + 8.0, rr); lavaE = vec3(1.0, 0.22, 0.03) * w * (0.35 + 0.65 * n2); col *= 1.0 - 0.5 * w; }
        vec4 diffuseColor = vec4(col, opacity);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += lavaE;');
  };
  m.customProgramCacheKey = () => 'ground3'; return m;
}

function waterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, fog: true, depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uLow: shared.uLow, uH: { value: null }, uSize: { value: SIZE }, uSun: { value: SUN_LIGHT_DIR.clone() }, uSky: { value: new THREE.Color('#9d7bb0') }, uHaze: { value: HAZE.clone() },
    }]),
    vertexShader: `
      uniform float uTime; varying vec3 vWP; varying vec3 vN;
      #include <fog_pars_vertex>
      float wv(vec2 p){ return sin(p.x * 0.11 + uTime * 0.9) * 0.18 + sin(p.y * 0.17 - uTime * 1.1) * 0.12 + sin((p.x + p.y) * 0.31 + uTime * 1.7) * 0.06; }
      void main(){
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float e = 0.6; float h = wv(p.xz);
        vN = normalize(vec3(wv(p.xz - vec2(e, 0.0)) - wv(p.xz + vec2(e, 0.0)), 2.0 * e, wv(p.xz - vec2(0.0, e)) - wv(p.xz + vec2(0.0, e))));
        p.y += h; vWP = p;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uSize, uLow; uniform sampler2D uH; uniform vec3 uSun, uSky, uHaze; varying vec3 vWP; varying vec3 vN;
      #include <fog_pars_fragment>
      ${GLSL_NOISE}
      void main(){
        vec2 uv = vWP.xz / uSize + 0.5;
        float th = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(uH, uv).r * 60.0 - 20.0 : -30.0;
        float depth = clamp(-th, 0.0, 30.0);
        vec3 N = normalize(vN + vec3(tn2(vWP.xz * 0.8 + uTime * 0.3) - 0.5, 0.0, tn2(vWP.zx * 0.8 - uTime * 0.25) - 0.5) * 0.25);
        vec3 V = normalize(cameraPosition - vWP);
        vec3 shallow = vec3(0.30, 0.50, 0.46), mid = vec3(0.10, 0.32, 0.37), deep = vec3(0.045, 0.15, 0.22);
        vec3 col = mix(shallow, mid, smoothstep(0.0, 3.5, depth));
        col = mix(col, deep, smoothstep(4.0, 22.0, depth));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, mix(uSky, uHaze, 0.5), fres * 0.75);
        vec3 R = reflect(-V, N);
        float sp = pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 220.0);
        float glit = smoothstep(0.55, 0.8, tn2(vWP.xz * 3.0 + uTime * 1.5));
        col += vec3(3.0, 2.2, 1.4) * sp * (0.4 + glit);
        col += vec3(0.9, 0.55, 0.35) * pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 12.0) * 0.18;
        // stylised soft wave lines rolling toward the beach
        float wl = smoothstep(0.86, 0.97, sin(depth * 2.4 - uTime * 1.3 + tn2(vWP.xz * 0.15) * 4.0)) * (1.0 - smoothstep(1.2, 4.5, depth));
        col = mix(col, vec3(0.8, 0.86, 0.84), wl * 0.35);
        float shore = 1.0 - smoothstep(0.0, 0.9, depth);
        col = mix(col, vec3(0.85, 0.86, 0.82), shore * (0.35 + 0.5 * tn2(vWP.xz * 1.4 + uTime)));
        float a = mix(0.62, 0.94, smoothstep(0.0, 4.0, depth));
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

let waterMat: THREE.ShaderMaterial | null = null;
export function setWaterLook(sky: string, haze: string) {
  if (!waterMat) return; waterMat.uniforms.uSky.value.set(sky); waterMat.uniforms.uHaze.value.set(haze); waterMat.uniforms.uSun.value.copy(SUN_LIGHT_DIR);
}

let mapRoot: THREE.Group | null = null;
const disposeTree = (o: THREE.Object3D) => o.traverse((c: any) => {
  c.geometry?.dispose?.();
  for (const m of Array.isArray(c.material) ? c.material : c.material ? [c.material] : []) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }
});
/** Builds (or rebuilds, after applyMap) everything that belongs to the map: ground, sea, rocks, cover, decor, landmarks.
 *  It all lives under one group, so switching maps in the menu swaps it in place without a page reload. */
let plan: Placed[] = [], owned: [number, number][] = []; // owned: which collision boxes belong to each piece
/** test aid: everything that was placed */
export const placed = () => plan;
/** first half of building a map: heights, hand-placed pieces, cover, roads. Only numbers, so it can run while the models are still on their way. */
export async function planTerrain() {
  obstacles.length = 0; foliage.length = 0; for (const c of fgrid) c.length = 0; clearSolids(); clearShots(); owned = [];
  pads = null; const g = new Float32Array(ROW * ROW);
  for (let j = 0; j <= SEG; j++) { if (j % 12 === 0) await breathe(); for (let i = 0; i <= SEG; i++) g[j * ROW + i] = smoothHeight(-SIZE / 2 + i * STEP, -SIZE / 2 + j * STEP); }
  grid = g; plan = []; progress('ground', 0.4, 2);

  // hand-placed pieces, then cover in the gaps, then what is painted on the ground (needs their shapes)
  const put = (id: string, x: number, y: number, z: number, ry: number, tint?: string) => { if (!KIT[id]) return; if (CUR.stone && (id === 'rock_a' || id === 'cliff')) tint ??= CUR.stone; plan.push({ id, m: new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), tint }); const from = solids.length; addModule(KIT[id], x, y, z, ry, matOf(id), id === 'h_north' || id === 'h_side' ? 'wood' : undefined); owned.push([from, solids.length]); };
  for (const p of places) {
    let y = p.y; if (y === null) { const [hx, hz, ox, oz] = footprint(p.id), c = Math.cos(p.ry), n = Math.sin(p.ry); y = 1e9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const lx = ox + hx * a * 0.9, lz = oz + hz * b * 0.9; y = Math.min(y, height(p.x + lx * c + lz * n, p.z - lx * n + lz * c)); } y += p.up; }
    put(p.id, p.x, y, p.z, p.ry, p.tint);
  }
  await breathe(); await paintGround(false); // roads must exist before cover is spread
  fillCover(put); await breathe(); await paintGround(true); progress('ground', 1);
}
/** the lamps of this map, and the colour they glow in (the mission's alarm turns them red) */
export const lamps: THREE.Vector3[] = [], lampCol = { value: new THREE.Color(1, 0.66, 0.3) };
/** pools of warm light around the lamps of the kit pieces (kind g in kit.json): one additive quad each, one draw call */
function lampGlow() {
  lamps.length = 0; lampCol.value.setRGB(1, 0.66, 0.3);
  const m: THREE.Matrix4[] = [], z = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const it of plan) for (const [k, x, y, w, dx, dy, dz, r] of KIT[it.id] ?? []) if (k === 'g') { p.set(x, y, w).applyMatrix4(it.m); d.set(dx, dy, dz).transformDirection(it.m); lamps.push(p.clone()); m.push(new THREE.Matrix4().compose(p, q.setFromUnitVectors(z, d), s.setScalar(r * 2))); }
  if (!m.length) return null;
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: lampCol },
    vertexShader: 'varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uCol; varying vec2 v; void main(){ float d = length(v); float a = max(0.0, 1.0 - d); gl_FragColor = vec4(uCol * (a * a * 0.62 + pow(a, 8.0) * 0.9), 1.0); }' });
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, m.length); m.forEach((q2, i) => im.setMatrixAt(i, q2)); im.frustumCulled = false; im.renderOrder = 2; im.name = 'lamps'; return im;
}
/** Second half: everything that is drawn. It all lives under one group, so switching maps swaps it in place without a page reload. Needs planTerrain() and the map's models. */
export async function buildTerrain(scene: THREE.Scene) {
  if (mapRoot) { scene.remove(mapRoot); kitBatch?.dispose(); terrainMesh?.dispose(); disposeTree(mapRoot); waterMat?.uniforms.uH.value?.dispose(); }
  mapRoot = new THREE.Group(); mapRoot.name = 'map'; const root = mapRoot as unknown as THREE.Scene; // the builders below only call .add()
  await breathe();
  kitBatch = new Batch(plan.filter((p) => modules[p.id]), modules, surfaceMaterial({}, CUR.cap ? capPatch : undefined, CUR.cap ? 'cap' : '')); kitBatch.addTo(root); if (CUR.lava) root.add(lavaMesh(CUR.lava)); { const l = lampGlow(); if (l) root.add(l); }
  for (let i = 0; i < plan.length; i++) { const q = modules[plan[i].id]; if (!q) continue; addShot(q.hi, plan[i].m); for (let k = owned[i][0]; k < owned[i][1]; k++) solids[k].drawn = true; if (i % 8 === 0) await breathe(); }
  await breathe(); terrainMesh = await groundMesh(); root.add(terrainMesh);

  // sea: a grid near the island for waves, a coarse ring beyond
  waterMat = waterMaterial();
  waterMat.uniforms.uH.value = heightTexture();
  waterMat.uniforms.uTime = shared.uTime;
  const near = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 260, SIZE + 260, 56, 56), waterMat);
  near.rotation.x = -Math.PI / 2; near.position.y = WATER;
  root.add(near);
  const ring = new THREE.Mesh(new THREE.RingGeometry((SIZE + 250) * 0.5, 2400, 48, 1), waterMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = WATER - 0.05;
  root.add(ring);

  await breathe(); buildDecor(root); await breathe();
  world = new World(root); scene.add(mapRoot); progress('build', 0.5, 2);
}

let kitBatch: Batch | null = null, terrainMesh: THREE.BatchedMesh | null = null;
let chunks: { x: number; z: number; g: number[]; cur: number }[] = [];
/** detail per piece and ground tile for this camera (zoom > 1 when looking through a scope) */
export function updateMapLod(cam: THREE.Vector3, zoom = 1) {
  kitBatch?.update(cam, 1 / zoom); decorBatch()?.update(cam, 1 / zoom);
  chunks.forEach((c, i) => { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) / zoom - 30), l = d < 26 ? 0 : d < 80 ? 1 : 2; if (l !== c.cur) { c.cur = l; terrainMesh!.setGeometryIdAt(i, c.g[l]); } });
}
/** the ground in 100 tiles with three levels of detail, drawn in one call */
async function groundMesh() {
  const T = 10, n = SEG / T, lv = [1, 2, 6], vc = lv.map((s) => (n / s + 1) ** 2 + 4 * (n / s + 1)), ic = lv.map((s) => ((n / s) ** 2 + 4 * (n / s)) * 6);
  const B = new THREE.BatchedMesh(T * T, vc.reduce((a, b) => a + b) * T * T, ic.reduce((a, b) => a + b) * T * T, terrainMaterial()); B.sortObjects = false; B.receiveShadow = true; B.frustumCulled = false; B.name = 'terrain'; chunks = [];
  const H = (i: number, j: number) => grid![Math.max(0, Math.min(SEG, j)) * ROW + Math.max(0, Math.min(SEG, i))], I = new THREE.Matrix4();
  for (let cj = 0; cj < T; cj++) for (let ci = 0; ci < T; ci++) {
    await breathe(); const ids = lv.map((s) => {
      const m = n / s, w = m + 1, P: number[] = [], N: number[] = [], X: number[] = [];
      const vert = (i: number, j: number, dy = 0) => { const gi = ci * n + i * s, gj = cj * n + j * s; P.push(-SIZE / 2 + gi * STEP, H(gi, gj) - dy, -SIZE / 2 + gj * STEP); const nx = H(gi - 1, gj) - H(gi + 1, gj), nz = H(gi, gj - 1) - H(gi, gj + 1), l = Math.hypot(nx, 2 * STEP, nz); N.push(nx / l * 127, 2 * STEP / l * 127, nz / l * 127, 0); };
      for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) vert(i, j);
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = j * w + i, b = a + w; X.push(a, b, a + 1, b, b + 1, a + 1); }
      // skirts hide the seams between detail levels
      const side = (f: (k: number) => [number, number], flip: boolean) => { const o = P.length / 3; for (let k = 0; k <= m; k++) { const [i, j] = f(k); vert(i, j, 1.2); } for (let k = 0; k < m; k++) { const [i, j] = f(k), [i2, j2] = f(k + 1), a = j * w + i, b = j2 * w + i2, c = o + k, d = o + k + 1; if (flip) X.push(a, b, c, b, d, c); else X.push(a, c, b, b, c, d); } };
      side((k) => [k, 0], false); side((k) => [k, m], true); side((k) => [0, k], true); side((k) => [m, k], false);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(X), 1)); return B.addGeometry(g);
    });
    const k = B.addInstance(ids[2]); B.setMatrixAt(k, I); chunks.push({ x: -SIZE / 2 + (ci + 0.5) * n * STEP, z: -SIZE / 2 + (cj + 0.5) * n * STEP, g: ids, cur: 2 });
  }
  return B;
}

/** snow on everything that faces up (not on wooden floors indoors) */
function capPatch(s: THREE.WebGLProgramParametersWithUniforms) {
  s.uniforms.uCap = { value: new THREE.Color(...(CUR.cap ?? [1, 1, 1])) };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
    #ifdef USE_BATCHING
      vUp = (mat3(getBatchingMatrix(getIndirectIndex(gl_DrawID))) * objectNormal).y;
    #else
      vUp = objectNormal.y;
    #endif`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform vec3 uCap;').replace('#include <specularmap_fragment>', `#include <specularmap_fragment>
    if (vLay < 3.5 || vLay > 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, uCap * (0.72 + 0.35 * vColor.r), 0.94 * smoothstep(0.62, 0.8, vUp + (diffuseColor.r - 0.35) * 0.18));`);
}
/** the lava: dark crust with glowing cracks that drifts, brighter at the shore */
function lavaMesh(R: number) {
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime }, vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec3 vP; ${GLSL_NOISE}
      void main(){ vec2 p = vP.xz * 0.22 + vec2(uTime * 0.03, uTime * 0.017); float a = tfbm(p + tfbm(p * 0.7 + uTime * 0.02) * 1.6), c = abs(a - 0.5) * 2.0, k = 1.0 - smoothstep(0.02, 0.3, c), pulse = 0.85 + 0.15 * sin(uTime * 1.4 + a * 9.0);
        vec3 col = mix(vec3(0.09, 0.03, 0.02), vec3(1.5, 0.36, 0.05), k * pulse) + vec3(1.6, 0.85, 0.2) * smoothstep(0.75, 1.0, k); gl_FragColor = vec4(col, 1.0); }` });
  const g = new THREE.CircleGeometry(R + 6, 40).rotateX(-Math.PI / 2), q = new THREE.Mesh(g, m); q.onBeforeRender = () => {}; q.name = 'lava'; lavaObj = q; q.position.y = lavaLevel.value = LAVA_LOW; return q;
}
let lavaObj: THREE.Mesh | null = null;
export function setLava(y: number) { lavaLevel.value = y; if (lavaObj) lavaObj.position.y = y; }

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
/** distance from (x, z) to the nearest thing one can hide behind */
export function coverDist(x: number, z: number, max = 14) {
  let best = max; const g = height(x, z);
  for (const s of solids) { const dx = x - s.x, dz = z - s.z; if (Math.abs(dx) > max + s.r || Math.abs(dz) > max + s.r || s.y + s.hy < g + 0.9 || s.y - s.hy > g + 0.8 || Math.max(s.hx, s.hz) < 0.45) continue; const d = Math.hypot(Math.max(0, Math.abs(dx * s.c - dz * s.s) - s.hx), Math.max(0, Math.abs(dx * s.s + dz * s.c) - s.hz)); if (d < best) best = d; }
  return best;
}
/** close the gaps: along the routes there is always something to hide behind within ~12 m, the same for both teams */
function fillCover(put: (id: string, x: number, y: number, z: number, ry: number) => void) {
  const L = CUR.layout, r = rng(1234); if (!L.cover.length) return;
  const segs = L.roads.flatMap((d) => d.pts.slice(1).map((p, i) => [d.pts[i], p])).flatMap(([a, b]) => [[a, b], [[-a[0], -a[1]], [-b[0], -b[1]]]]);
  const route = (x: number, z: number) => Math.min(...segs.map(([a, b]) => { const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l2)); return Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t); }), ...POINTS.map((p) => Math.hypot(p.x - x, p.z - z) - 14));
  const spots: [number, number][] = []; for (let x = -136; x <= 136; x += 4.5) for (let z = -120; z <= 0; z += 4.5) spots.push([x + (r() - 0.5) * 3, z + (r() - 0.5) * 3]);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  for (const [x, z] of spots) {
    const d = route(x, z), far = d > 26; if (d > 60 || (far && r() < 0.6)) continue; const h = height(x, z), h2 = height(-x, -z), hq = Math.hypot(x, z + 128) < 26;
    if (hq || h < 2 || h2 < 2 || inLava(x, z, h) || (CUR.ice && Math.hypot(x, z) < CUR.ice + 1) || normalAt(x, z).y < 0.86 || normalAt(-x, -z).y < 0.86 || roadAt(x, z) > 0.35 || roadAt(-x, -z) > 0.35) continue;
    if (coverDist(x, z) < (far ? 13 : 8.5) || coverDist(-x, -z) < (far ? 13 : 8.5) || !fits(x, z, h - 0.3, 2.4) || !fits(-x, -z, h2 - 0.3, 2.4)) continue;
    const flat = (px: number, pz: number, y: number) => [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([ox, oz]) => Math.abs(height(px + ox, pz + oz) - y) < 0.75); if (!flat(x, z, h) || !flat(-x, -z, h2)) continue; // no wall hanging out over an edge
    const id = L.cover[Math.floor(r() * L.cover.length)], ry = r() * 6.283; const low = (px: number, pz: number) => Math.min(...[[0, 0], [1.6, 1.2], [-1.6, 1.2], [1.6, -1.2], [-1.6, -1.2]].map(([ox, oz]) => height(px + ox, pz + oz))) - 0.06; put(id, x, low(x, z), z, ry); put(id, -x, low(-x, -z), -z, ry + Math.PI);
  }
}
