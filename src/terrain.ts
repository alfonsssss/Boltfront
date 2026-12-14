import * as THREE from 'three';
import { shared, SUN_LIGHT_DIR, HAZE } from './gfx';
import { buildDecor } from './decor';
import { World, coverVisual, themeAt } from './world';
import { stylePatch, styleLambert, addOutline } from './style3d';
import { CUR, MapDef } from './maps';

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
  { name: 'A', x: -78, z: -40, r: 10 },
  { name: 'B', x: 70, z: -52, r: 10 },
  { name: 'C', x: 0, z: 0, r: 11 },
  { name: 'D', x: -70, z: 52, r: 10 },
  { name: 'E', x: 78, z: 40, r: 10 },
];
/** Use a map's flag layout (POINTS keeps its identity: every module holds the same array). Call before anything reads height(). */
export function applyMap(m: MapDef) {
  const set = (i: number, x: number, z: number) => { POINTS[i].x = x; POINTS[i].z = z; };
  set(0, m.A.x, m.A.z); set(1, m.B.x, m.B.z); set(2, 0, 0); set(3, -m.B.x, -m.B.z); set(4, -m.A.x, -m.A.z);
  grid = null;
}
export const BASES = [
  { x: 0, z: -128 }, // team 0 (Tide, player)
  { x: 0, z: 128 },  // team 1 (Ember)
];

function flatten(x: number, z: number, cx: number, cz: number, r: number, h: number, base: number) {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= r * 2) return h;
  const t = d < r ? 1 : 1 - (d - r) / r;
  const s = t * t * (3 - 2 * t);
  return h + (base - h) * s;
}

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
  return h;
}

// Gameplay height = exact interpolation of the rendered terrain mesh (fast and matches the visuals).
const SIZE = MAP * 2 + 80, SEG = 300, STEP = SIZE / SEG, ROW = SEG + 1;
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
function smoothHeight(x: number, z: number) {
  let h = rawHeight(x, z);
  for (const p of POINTS) h = flatten(x, z, p.x, p.z, p.r + 3, h, Math.max(3.5, rawHeight(p.x, p.z)));
  for (const b of BASES) h = flatten(x, z, b.x, b.z, 16, h, Math.max(4, rawHeight(b.x, b.z)));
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
  const fh = foliageHit(ax, ay, az, dx, dy, dz, 1); if (fh >= 0 && fh < 0.98) return false;
  return true;
}

/** Ray march: returns distance to first terrain/obstacle hit, up to max. */
export function rayHitWorld(o: THREE.Vector3, d: THREE.Vector3, max: number) {
  let best = max;
  const step = 1.2;
  let prevT = 0;
  for (let t = step; t < max; t += step) {
    const y = o.y + d.y * t;
    if (height(o.x + d.x * t, o.z + d.z * t) > y) {
      let lo = prevT, hi = t;
      for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; height(o.x + d.x * m, o.z + d.z * m) > o.y + d.y * m ? (hi = m) : (lo = m); }
      best = hi; break;
    }
    prevT = t;
  }
  for (const ob of obstacles) {
    const fx = o.x - ob.x, fz = o.z - ob.z;
    const a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
    const b = 2 * (fx * d.x + fz * d.z), c = fx * fx + fz * fz - ob.r * ob.r;
    const disc = b * b - 4 * a * c; if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t > 0 && t < best && o.y + d.y * t < ob.top) best = t;
  }
  const fh = foliageHit(o.x, o.y, o.z, d.x, d.y, d.z, best); if (fh >= 0 && fh < best) best = fh;
  return best;
}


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
const VORO = `
  float voroEdge(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = vec2(th21(i + g), th21(i + g + 17.0)); float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return d2 - d1; }
`;
const GLSL_NOISE = `
  float th21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float tn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(th21(i), th21(i + vec2(1,0)), f.x), mix(th21(i + vec2(0,1)), th21(i + vec2(1,1)), f.x), f.y); }
  float tfbm(vec2 p){ return tn2(p) * 0.55 + tn2(p * 2.1 + 7.3) * 0.3 + tn2(p * 4.3 + 1.7) * 0.15; }
`;

function terrainMaterial() {
  const m = styleLambert(new THREE.MeshLambertMaterial({ color: '#ffffff' }), 0.0, 'terrain');
  const style = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    style.call(m, sh, r);
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uLow = shared.uLow; sh.uniforms.uWet = terrainWet;
    const P = CUR.pal, v3 = (c: number[]) => ({ value: new THREE.Vector3(c[0], c[1], c[2]) });
    Object.assign(sh.uniforms, { pSand: v3(P.sand), pWet: v3(P.wet), pDry: v3(P.dry), pGrass: v3(P.grass), pGrass2: v3(P.grass2), pRock: v3(P.rock), pRock2: v3(P.rock2), uLava: { value: P.lava ?? 0 } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying float vN1;\n' + GLSL_NOISE)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vN1 = tfbm(vWP.xz * 0.04);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying float vN1;\nuniform float uTime, uLow, uWet, uLava; uniform vec3 pSand, pWet, pDry, pGrass, pGrass2, pRock, pRock2;\n' + GLSL_NOISE + VORO)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)));
        float ny = abs(fn.y), h = vWP.y;
        vec2 xz = vWP.xz;
        float n = vN1, n2 = tfbm(xz * 0.3), n3 = tn2(xz * 2.3), n4 = tn2(xz * 9.0);
        // palette (Avalanche style): sun-warm sand, warm earth, soft saturated grass, lilac-grey rock
        vec3 sand = pSand, wet = pWet, dry = pDry, grass = pGrass, grass2 = pGrass2, rock = pRock, rock2 = pRock2; // per map (maps.ts)
        float gm = smoothstep(0.36, 0.56, n + (h < 11.0 ? 0.08 : -0.12));
        // cracked dry earth: dark voronoi edges
        // (only in irregular patches, warped so it never reads as a tiled floor)
        float crm = 0.0; // (no cracked-earth lines: soft patches only)
        crm *= 1.0 - smoothstep(50.0, 70.0, distance(vWP, cameraPosition));
        float cr = crm > 0.01 ? voroEdge(xz * 0.7 + vec2(n3, n4) * 0.6) : 1.0;
        vec3 dryC = dry * (1.0 - (1.0 - smoothstep(0.0, 0.035, cr)) * 0.28 * crm);
        vec3 col = mix(dryC, mix(grass, grass2, n2 * 0.8 + n3 * 0.2), gm);
        col = mix(col, rock * 0.95, smoothstep(13.0, 19.0, h + n2 * 2.0) * 0.45);
        // sand with wind ripples near the coast
        float sm = 1.0 - smoothstep(1.7, 3.0, h + (n2 - 0.5) * 1.0);
        float rip = sin(dot(xz, vec2(0.8, 0.6)) * 5.0 + n3 * 5.0) * 0.5 + 0.5;
        col = mix(col, sand * (0.94 + 0.08 * rip), sm);
        col = mix(col, wet, 1.0 - smoothstep(0.4, 1.4, h));
        // rock face on steep slopes, with horizontal strata
        float rk = 1.0 - smoothstep(0.62, 0.8, ny + (n2 - 0.5) * 0.08);
        float strata = 0.95 + 0.05 * sin(h * 1.6 + n3 * 2.0);
        col = mix(col, mix(rock2, rock, n2) * strata, rk);
        // micro detail (breaks up big flat areas)
        // big soft light/dark patches + fine grain (like the Avalanche snow)
        col *= 0.88 + 0.2 * smoothstep(0.25, 0.75, n) + 0.06 * n2 + 0.03 * n4;
        col += (th21(floor(xz * 18.0)) - 0.5) * 0.025 * (1.0 - smoothstep(20.0, 45.0, distance(vWP, cameraPosition)));
        col = mix(col, col * vec3(0.62, 0.66, 0.72), uWet * 0.5);
        // animated foam line where the island meets the sea
        if (h < 0.7) {
          float wave = 0.12 * sin(uTime * 1.3 + xz.x * 0.07 + xz.y * 0.05) + 0.25 * fract(uTime * 0.12 + tn2(xz * 0.05) * 0.5) - 0.1;
          float foam = 1.0 - smoothstep(0.0, 0.22, abs(h - 0.12 - wave));
          foam *= 0.55 + 0.45 * tn2(xz * 1.6 + uTime * 0.6);
          col = mix(col, vec3(1.0, 0.97, 0.92), clamp(foam, 0.0, 1.0) * 0.85);
        }
        // volcano: glowing lava cracks on the ash slopes (emissive, so they glow at night too)
        vec3 lavaE = vec3(0.0);
        if (uLava > 0.5 && h > 4.0) {
          float lc = 1.0 - smoothstep(0.01, 0.07, voroEdge(xz * 0.05 + vec2(n2, n3) * 0.5));
          float rr = length(xz);
          lc *= smoothstep(0.45, 0.62, tn2(xz * 0.02 + 3.0)) * smoothstep(12.0, 16.0, h) * smoothstep(22.0, 30.0, rr) * (1.0 - smoothstep(70.0, 85.0, rr));
          col = mix(col, vec3(0.12, 0.02, 0.0), lc);
          lavaE = vec3(2.0, 0.28, 0.03) * lc * (0.85 + 0.15 * sin(uTime * 1.7 + xz.x * 0.1));
        }
        vec4 diffuseColor = vec4(col, opacity);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += lavaE;');
  };
  return m;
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
        vec3 shallow = vec3(0.38, 0.86, 0.80), mid = vec3(0.16, 0.58, 0.68), deep = vec3(0.12, 0.32, 0.56);
        vec3 col = mix(shallow, mid, smoothstep(0.0, 3.5, depth));
        col = mix(col, deep, smoothstep(4.0, 22.0, depth));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, mix(uSky, uHaze, 0.5), fres * 0.75);
        vec3 R = reflect(-V, N);
        float sp = pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 220.0);
        float glit = step(0.72, tn2(vWP.xz * 3.0 + uTime * 1.5));
        col += vec3(3.0, 2.2, 1.4) * sp * (0.4 + glit);
        col += vec3(0.9, 0.55, 0.35) * pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 12.0) * 0.18;
        // stylised soft wave lines rolling toward the beach
        float wl = smoothstep(0.86, 0.97, sin(depth * 2.4 - uTime * 1.3 + tn2(vWP.xz * 0.15) * 4.0)) * (1.0 - smoothstep(1.2, 4.5, depth));
        col = mix(col, vec3(0.96, 0.98, 0.95), wl * 0.7);
        float shore = 1.0 - smoothstep(0.0, 0.9, depth);
        col = mix(col, vec3(0.95, 0.95, 0.9), shore * (0.5 + 0.5 * tn2(vWP.xz * 1.4 + uTime)));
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
export function buildTerrain(scene: THREE.Scene) {
  if (mapRoot) { scene.remove(mapRoot); disposeTree(mapRoot); waterMat?.uniforms.uH.value?.dispose(); }
  obstacles.length = 0; foliage.length = 0; for (const c of fgrid) c.length = 0;
  mapRoot = new THREE.Group(); mapRoot.name = 'map'; scene.add(mapRoot);
  const root = mapRoot as unknown as THREE.Scene; // the builders below only call .add()
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMaterial()); mesh.name = 'terrain';
  mesh.receiveShadow = true;
  root.add(mesh);

  // sea: dense grid near the island for waves, coarse plane beyond
  waterMat = waterMaterial();
  waterMat.uniforms.uH.value = heightTexture();
  waterMat.uniforms.uTime = shared.uTime;
  const near = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 260, SIZE + 260, 180, 180), waterMat);
  near.rotation.x = -Math.PI / 2; near.position.y = WATER;
  root.add(near);
  const ring = new THREE.Mesh(new THREE.RingGeometry((SIZE + 250) * 0.5, 2400, 48, 1), waterMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = WATER - 0.05;
  root.add(ring);

  buildProps(root);
  world = new World(root, obstacles);
}

function rockMaterial(color: string) {
  const m = new THREE.MeshLambertMaterial({ color });
  m.onBeforeCompile = (sh) => {
    stylePatch(sh, 0.3);
    sh.uniforms.uSun = { value: SUN_LIGHT_DIR };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vLY; varying vec3 vWP2;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 wp4 = vec4(transformed, 1.0); vec3 on4 = objectNormal;\n#ifdef USE_INSTANCING\nwp4 = instanceMatrix * wp4; on4 = mat3(instanceMatrix) * on4;\n#endif\nvWN = normalize(mat3(modelMatrix) * on4); vLY = position.y; vWP2 = (modelMatrix * wp4).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vLY; varying vec3 vWP2; uniform vec3 uSun;\n' + GLSL_NOISE)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 wn = normalize(vWN);
        vec3 c = diffuse;
        // light, warm top (sun-bleached) and a darker foot
        c = mix(c, vec3(0.93, 0.88, 0.80), smoothstep(0.35, 0.8, wn.y + (tn2(vWP2.xz * 1.2) - 0.5) * 0.25) * 0.6);
        c *= mix(0.7, 1.0, smoothstep(-0.9, 0.3, vLY));
        vec4 diffuseColor = vec4(c, opacity);`);
  };
  return m;
}

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function buildProps(scene: THREE.Scene) {
  const r = rng(1234);
  const rockMat = rockMaterial('#9a90a8');
  const rockMat2 = rockMaterial('#b4a894');
  rockMat.customProgramCacheKey = () => 'rock'; rockMat2.customProgramCacheKey = () => 'rock';
  // rounded boulder: a smooth lumpy ball (same ~1 m radius as the old dodecahedron, so the obstacle still matches)
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  { const pa = rockGeo.attributes.position as THREE.BufferAttribute; const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).normalize(); const k = 0.93 + 0.07 * Math.sin(v.x * 3.1 + 1.3) * Math.sin(v.y * 2.7 + 0.4) * Math.sin(v.z * 3.3 + 2.1) + 0.04 * Math.sin(v.x * 7 + v.z * 5); pa.setXYZ(i, v.x * k, v.y * k, v.z * k); }
    rockGeo.computeVertexNormals(); }
  const rocks: [THREE.Matrix4, THREE.Material][] = [];
  const tooClose = (x: number, z: number, d: number) =>
    POINTS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + d) || BASES.some((b) => Math.hypot(b.x - x, b.z - z) < 18 + d);
  // boulders
  const place = (x: number, z: number, sc: number, sy: number, rx: number, ry: number, mat: THREE.Material) => {
    const h = height(x, z);
    rocks.push([new THREE.Matrix4().compose(new THREE.Vector3(x, h + sc * 0.25, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(sc, sc * sy, sc)), mat]);
    obstacles.push({ x, z, r: sc * 0.92, top: h + sc * 0.25 + sc * sy * 0.92 }); // matches the visible rock (shots and sight stop at the same place)
  };
  for (let i = 0; i < 70; i++) {
    const x = (r() * 2 - 1) * MAP * 0.92, z = (r() * 2 - 1) * MAP * 0.92;
    const sc = 1.2 + r() * 2.8, sy = 0.6 + r() * 0.5, rx = r() * 3, ry = r() * 3, mat = r() > 0.5 ? rockMat : rockMat2;
    if (height(x, z) < 2.5 || tooClose(x, z, 2) || height(-x, -z) < 2.5) continue;
    place(x, z, sc, sy, rx, ry, mat);
    place(-x, -z, sc, sy, rx + 1, ry + 2, mat);
  }
  for (const rm of [rockMat, rockMat2]) { // one instanced draw (+ its outline) per rock colour
    const list = rocks.filter((r) => r[1] === rm); if (!list.length) continue;
    const im = new THREE.InstancedMesh(rockGeo, rm, list.length); list.forEach((r, i) => im.setMatrixAt(i, r[0]));
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); addOutline(im, 0.03, 0, 80);
  }
  // spiky desert shrubs (decor only)
  // (this loop's random draws are kept exactly so the cover walls below stay where they were)
  const bushSpots: { x: number; z: number; s: number; ry: number }[] = [];
  for (let i = 0; i < 1400 && bushSpots.length < 500; i++) {
    const x = (r() * 2 - 1) * MAP, z = (r() * 2 - 1) * MAP;
    const h = height(x, z); if (h < 2.8 || normalAt(x, z).y < 0.85) continue;
    const s = 0.6 + r() * 0.9;
    r(); const ry = r() * 6; r();
    bushSpots.push({ x, z, s, ry });
  }

  const wall = (x: number, z: number, a: number) => {
    const h = height(x, z);
    const g = coverVisual(themeAt(x, z));
    g.position.set(x, h, z); g.rotation.y = a + Math.PI / 2;
    scene.add(g);
    const ux = Math.cos(a + Math.PI / 2), uz = -Math.sin(a + Math.PI / 2);
    for (const o of [-1.05, 0, 1.05]) obstacles.push({ x: x + ux * o, z: z + uz * o, r: 0.55, top: h + 1.3 });
  };
  // walls are generated for A, B and half of C, then mirrored (D, E, other half of C) so both sides get the same cover
  for (const p of POINTS) {
    if (p.name === 'D' || p.name === 'E') continue;
    const cnt = p.name === 'C' ? 4 : 5;
    for (let i = 0; i < cnt; i++) {
      const a = p.name === 'C' ? (i / cnt) * Math.PI + r() * 0.4 : (i / cnt) * Math.PI * 2 + r() * 0.5;
      const d = p.r * (0.55 + r() * 0.5);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      wall(x, z, a);
      wall(-x, -z, a + Math.PI);
    }
  }
  buildDecor(scene, bushSpots);
}
