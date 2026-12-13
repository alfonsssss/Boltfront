import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildGun } from './guns';

export const TEAM_COLORS = ['#19c9d6', '#ff7a1f'];
export const TEAM_NAMES = ['TIDE CORPS', 'EMBER LEGION'];

// Battle robots: neutral armour (Tide = bone white + steel, Ember = dark gunmetal), team colour only as stripes,
// shoulder plates and emblem. Every body segment is ONE merged PBR mesh (colour, metalness/roughness, emissive and
// a height-for-dirt value live in vertex attributes) -> ~10 draw calls per robot instead of ~40.
// Three visual classes from the weapon: light (SMG/Carbine), medium (Rifle/Marksman), heavy (Repeater/Scatter/Rail).
export type RobotClass = 'light' | 'medium' | 'heavy';
const SIDEARMS = ['m1911', 'm9', 'm93r', 'revolver', 'magnum'], LIGHT = ['smg', 'carbine', 'mp5'], HEAVY = ['lmg', 'scatter', 'rail', 'm249', 'm870', 'm24'];
export const classOf = (key: string): RobotClass => { const gun = key.split('|')[0]; return LIGHT.includes(gun) ? 'light' : HEAVY.includes(gun) ? 'heavy' : 'medium'; };

type Mat = 'base' | 'steel' | 'joint' | 'team' | 'glow' | 'dark' | 'gold';
interface Pal { base: [string, number, number]; steel: [string, number, number]; joint: [string, number, number]; team: string; glow: string; rim: string; emblem: string }
const PALS: Pal[] = [
  { base: ['#dcd6c8', 0.15, 0.55], steel: ['#9aa3ab', 0.85, 0.32], joint: ['#3c4248', 0.6, 0.5], team: '#16b8c6', glow: '#7ff4ff', rim: '#3cf0ff', emblem: '#16b8c6' },
  { base: ['#3d4147', 0.55, 0.45], steel: ['#767e86', 0.85, 0.34], joint: ['#1e2125', 0.6, 0.5], team: '#ff7416', glow: '#ffb453', rim: '#ff8a2e', emblem: '#ff7416' },
];
const GOLD = '#e3b23c';

// Player skins: palette overrides (Tide side) + a paint pattern on the main armour (1 camo, 2 digital, 3 tiger stripes, 4 carbon weave, 5 hazard stripes)
interface Skin { base?: [string, number, number]; steel?: [string, number, number]; joint?: [string, number, number]; team?: string; glow?: string; pat?: number; patCol?: string; swatch: string[] }
export const SKINS: Record<string, Skin> = {
  standard: { swatch: ['#dcd6c8', '#16b8c6'] },
  desert: { base: ['#c9a66e', 0.1, 0.7], pat: 1, patCol: '#8a6a3c', swatch: ['#c9a66e', '#8a6a3c'] },
  arctic: { base: ['#e8ecef', 0.1, 0.6], pat: 2, patCol: '#9aa8b4', swatch: ['#e8ecef', '#9aa8b4'] },
  night: { base: ['#24262b', 0.4, 0.55], steel: ['#3a3f46', 0.8, 0.4], glow: '#ff4a3a', team: '#b8282a', swatch: ['#24262b', '#ff4a3a'] },
  jungle: { base: ['#5f7044', 0.1, 0.7], pat: 1, patCol: '#2f3b24', swatch: ['#5f7044', '#2f3b24'] },
  crimson: { base: ['#9c2a24', 0.25, 0.5], pat: 3, patCol: '#1c1414', glow: '#ffb06a', swatch: ['#9c2a24', '#1c1414'] },
  gunmetal: { base: ['#4a5058', 0.75, 0.35], steel: ['#2a2e34', 0.85, 0.3], swatch: ['#4a5058', '#2a2e34'] },
  urban: { base: ['#8d9197', 0.15, 0.6], pat: 2, patCol: '#3e4248', swatch: ['#8d9197', '#3e4248'] },
  hazard: { base: ['#e8b822', 0.2, 0.5], pat: 5, patCol: '#18181a', team: '#18181a', swatch: ['#e8b822', '#18181a'] },
  ocean: { base: ['#3f6f8f', 0.2, 0.5], pat: 1, patCol: '#1f3a52', glow: '#9ff0ff', swatch: ['#3f6f8f', '#1f3a52'] },
  violet: { base: ['#d8d0e0', 0.15, 0.5], glow: '#c07aff', team: '#8a4ad8', swatch: ['#d8d0e0', '#c07aff'] },
  carbon: { base: ['#2b2d31', 0.35, 0.35], pat: 4, patCol: '#45484e', swatch: ['#2b2d31', '#45484e'] },
  copper: { base: ['#b06a3e', 0.95, 0.3], steel: ['#6a4a34', 0.9, 0.35], swatch: ['#b06a3e', '#6a4a34'] },
  bone: { base: ['#efe7d2', 0.1, 0.55], team: GOLD, glow: '#ffe08a', swatch: ['#efe7d2', GOLD] },
  toxic: { base: ['#3a3f38', 0.3, 0.5], glow: '#8aff4a', team: '#5ad62a', pat: 3, patCol: '#22261f', swatch: ['#3a3f38', '#8aff4a'] },
  steel: { base: ['#a8b0b8', 0.95, 0.28], steel: ['#6c747c', 0.95, 0.3], swatch: ['#a8b0b8', '#6c747c'] },
  polar: { base: ['#f2f6fa', 0.1, 0.55], pat: 2, patCol: '#7fb4e0', glow: '#bfefff', swatch: ['#f2f6fa', '#7fb4e0'] },
  obsidian: { base: ['#14141a', 0.85, 0.22], steel: ['#2a2836', 0.9, 0.25], glow: '#b06aff', team: '#6a3ad0', swatch: ['#14141a', '#b06aff'] },
  chrome: { base: ['#e4e8ec', 1.0, 0.06], steel: ['#c8ccd0', 1.0, 0.08], joint: ['#5a5e64', 0.9, 0.2], swatch: ['#e4e8ec', '#9aa0a6'] },
  royal: { base: ['#3a2466', 0.3, 0.4], team: GOLD, steel: [GOLD, 0.95, 0.25], glow: '#ffe08a', swatch: ['#3a2466', GOLD] },
  gold: { base: [GOLD, 1.0, 0.18], steel: ['#c8922a', 1.0, 0.22], joint: ['#6a4a1a', 0.9, 0.3], team: '#fff1b8', glow: '#fff1b8', swatch: [GOLD, '#fff1b8'] },
};
let playerSkin = 'standard';
export function setPlayerSkin(id: string) { playerSkin = SKINS[id] ? id : 'standard'; }
function palOf(team: number, skin: string): Pal {
  const k = SKINS[skin]; if (team !== 0 || !k || skin === 'standard') return PALS[team];
  const b = PALS[team];
  return { base: k.base ?? b.base, steel: k.steel ?? b.steel, joint: k.joint ?? b.joint, team: k.team ?? b.team, glow: k.glow ?? b.glow, rim: b.rim, emblem: k.team ?? b.emblem };
}

interface P { g: THREE.BufferGeometry; mat: Mat; em: number; small: boolean }
interface Seg { name: string; parts: P[]; h0: number } // h0 = approx. height of the segment origin above the feet (for dirt)

function prep(g: THREE.BufferGeometry, mat: Mat, em = 0, small = false): P {
  const n0 = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n0.attributes)) if (k !== 'position' && k !== 'normal') n0.deleteAttribute(k);
  return { g: n0, mat, em, small };
}
let LOD = false; // build plain boxes (far model)
function B(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat, r = 0.03, rx = 0, rz = 0, em = 0): P {
  const g = !LOD && r > 0.004 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.5, h / 2.5, d / 2.5)) : new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z);
  return prep(g, mat, em, w * h * d < 0.0006);
}
function CY(r: number, len: number, x: number, y: number, z: number, mat: Mat, seg = 8, rx = 0): P { const g = new THREE.CylinderGeometry(r, r, len, LOD ? 5 : seg); if (rx) g.rotateX(rx); g.translate(x, y, z); return prep(g, mat, 0, r * r * len < 0.0004); }
function CX(r: number, len: number, x: number, y: number, z: number, mat: Mat, seg = 8): P { const g = new THREE.CylinderGeometry(r, r, len, LOD ? 5 : seg); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return prep(g, mat, 0, r * r * len < 0.0004); }
function HEX(r: number, x: number, y: number, z: number, mat: Mat, em = 0): P { const g = new THREE.CylinderGeometry(r, r, 0.02, 6); g.rotateX(Math.PI / 2); g.translate(x, y, z); return prep(g, mat, em, true); }

/** All body segments for one team/class. Joint positions are identical for every class (animation + hitboxes unchanged). */
function segments(cls: RobotClass, player: boolean): Seg[] {
  const A = cls === 'light' ? 0.8 : cls === 'heavy' ? 1.26 : 1; // armour bulk
  const S = cls === 'light' ? 0.72 : cls === 'heavy' ? 1.55 : 1.05; // shoulder plates
  const shoulderMat: Mat = player ? 'gold' : 'team';
  const torso: P[] = [
    B(0.56, 0.46, 0.36, 0, 0.0, 0.0, 'joint', 0.05), // inner frame
    B(0.66 * A, 0.32, 0.12, 0, 0.06, 0.22, 'base', 0.05), B(0.5 * A, 0.13, 0.1, 0, 0.25, 0.2, 'base', 0.04), // layered chest plates
    B(0.42, 0.18, 0.28, 0, -0.24, 0.02, 'joint', 0.04), B(0.46, 0.04, 0.3, 0, -0.17, 0.03, 'steel', 0.01), // abdomen + ribs
    B(0.1, 0.34 * A, 0.32, 0.34 * A, 0.02, 0, 'base', 0.03), B(0.1, 0.34 * A, 0.32, -0.34 * A, 0.02, 0, 'base', 0.03),
    B(0.42, 0.08, 0.32, 0, 0.29, 0, 'steel', 0.02),
    B(0.06, 0.26, 0.02, 0.2 * A, 0.06, 0.285, 'team', 0.005), B(0.06, 0.26, 0.02, -0.2 * A, 0.06, 0.285, 'team', 0.005), // stripes
    HEX(0.055, 0, 0.1, 0.29, player ? 'gold' : 'team'), HEX(0.03, 0, 0.1, 0.302, 'glow', 1.2), // emblem
    B(0.62 * A, 0.012, 0.01, 0, -0.035, 0.285, 'dark', 0), B(0.012, 0.3, 0.01, 0.11, 0.06, 0.285, 'dark', 0), B(0.012, 0.3, 0.01, -0.11, 0.06, 0.285, 'dark', 0), // panel lines
    // back pack with vents, exhausts and antenna
    B(0.48 * A, 0.46, 0.22, 0, 0.02, -0.32, 'steel', 0.04),
    ...[0, 1, 2, 3].map((i) => B(0.38 * A, 0.022, 0.03, 0, -0.12 + i * 0.07, -0.44, 'dark', 0)),
    CY(0.045, 0.16, 0.15, 0.3, -0.36, 'dark'), CY(0.045, 0.16, -0.15, 0.3, -0.36, 'dark'),
    B(0.05, 0.18, 0.012, 0.18, 0.0, -0.435, 'glow', 0, 0, 0, 1.4), B(0.05, 0.18, 0.012, -0.18, 0.0, -0.435, 'glow', 0, 0, 0, 1.4),
    CY(0.012, cls === 'light' ? 0.75 : 0.5, 0.18, cls === 'light' ? 0.5 : 0.4, -0.36, 'steel', 5), B(0.03, 0.03, 0.03, 0.18, cls === 'light' ? 0.88 : 0.66, -0.36, 'glow', 0, 0, 0, 2),
  ];
  if (cls === 'light') torso.push(B(0.02, 0.36, 0.14, -0.18, 0.42, -0.36, 'team', 0.005)); // sensor fin
  if (cls === 'heavy') torso.push(B(0.6, 0.18, 0.2, 0, 0.3, -0.36, 'steel', 0.04), CY(0.06, 0.24, 0.24, 0.38, -0.42, 'dark'), CY(0.06, 0.24, -0.24, 0.38, -0.42, 'dark')); // ammo/coolant hump
  if (player) torso.push(CY(0.012, 0.5, -0.18, 0.4, -0.36, 'steel', 5), B(0.03, 0.03, 0.03, -0.18, 0.66, -0.36, 'glow', 0, 0, 0, 2.2));
  const head: P[] = [
    CY(0.08, 0.14, 0, -0.16, 0, 'joint'),
    B(0.36, 0.24, 0.34, 0, 0, 0, 'base', 0.06), B(0.38, 0.1, 0.05, 0, 0.02, 0.165, 'joint', 0.02), B(0.32, 0.055, 0.03, 0, 0.02, 0.19, 'glow', 0, 0, 0, 1.5),
    B(0.06, 0.18, 0.26, 0.2, -0.02, 0.0, 'steel', 0.02), B(0.06, 0.18, 0.26, -0.2, -0.02, 0.0, 'steel', 0.02),
    B(0.06, 0.06, 0.3, 0, 0.15, -0.01, player ? 'gold' : 'team', 0.02), CX(0.035, 0.08, 0.24, 0.05, 0.06, 'dark'),
  ];
  if (cls === 'heavy') head.push(B(0.42, 0.06, 0.2, 0, 0.12, 0.08, 'steel', 0.02)); // brow armour
  const arm = (s: number): P[] => [
    B(0.36 * S, 0.12, 0.4 * S, 0.06 * s, 0.12, 0, shoulderMat, 0.04), B(0.07, 0.22 * S, 0.38 * S, (0.06 + 0.17 * S) * s, 0.02, 0, 'base', 0.03), // layered pauldron
    B(0.3 * S, 0.012, 0.36 * S, 0.06 * s, 0.185, 0, 'dark', 0),
    CX(0.08, 0.18, 0, 0, 0, 'joint'),
    B(0.14, 0.3, 0.14, 0, -0.2, 0, 'joint', 0.03), CY(0.018, 0.3, 0.07 * s, -0.24, 0.07, 'steel', 6), CY(0.032, 0.12, 0.07 * s, -0.12, 0.07, 'dark', 6), // upper arm + piston
    CX(0.08, 0.17, 0, -0.38, 0, 'joint'),
    B(0.18 * A, 0.24, 0.19 * A, 0, -0.48, 0, 'base', 0.03), B(0.02, 0.18, 0.04, 0.095 * A * s, -0.48, 0, 'team', 0.005),
    B(0.12, 0.1, 0.13, 0, -0.62, 0.03, 'joint', 0.02),
  ];
  const leg: P[] = [
    CX(0.09, 0.2, 0, 0, 0, 'joint'),
    B(0.22 * A, 0.36, 0.26 * A, 0, -0.22, 0.02, 'base', 0.04), B(0.24 * A, 0.02, 0.27 * A, 0, -0.12, 0.02, 'dark', 0),
    B(0.03, 0.26, 0.04, 0.115 * A, -0.22, 0.03, 'team', 0.005), B(0.03, 0.26, 0.04, -0.115 * A, -0.22, 0.03, 'team', 0.005),
    CY(0.04, 0.14, 0, -0.12, -0.16, 'dark', 6), CY(0.022, 0.3, 0, -0.28, -0.16, 'steel', 6), // hydraulic ram
  ];
  const knee: P[] = [
    CX(0.1, 0.24, 0, 0, 0, 'joint'), B(0.2 * A, 0.16, 0.12, 0, 0.0, 0.12, 'steel', 0.03),
    B(0.2 * A, 0.34, 0.24 * A, 0, -0.21, 0.03, 'base', 0.04), CY(0.022, 0.3, 0, -0.2, -0.13, 'steel', 6), CY(0.036, 0.1, 0, -0.08, -0.13, 'dark', 6),
    CX(0.07, 0.2, 0, -0.38, 0, 'joint'),
    B(0.26, 0.09, 0.4, 0, -0.42, 0.06, 'joint', 0.02), B(0.24, 0.05, 0.14, 0, -0.4, 0.23, 'steel', 0.015), B(0.2, 0.06, 0.1, 0, -0.41, -0.14, 'base', 0.015),
  ];
  const pelvis: P[] = [
    B(0.46, 0.2, 0.34, 0, 0, 0, 'joint', 0.04), B(0.54 * A, 0.08, 0.38 * A, 0, 0.08, 0, 'base', 0.02), B(0.5 * A, 0.025, 0.02, 0, 0.08, 0.2 * A, 'team', 0),
    B(0.18, 0.16, 0.05, 0.13, -0.07, 0.19, 'base', 0.02, -0.25), B(0.18, 0.16, 0.05, -0.13, -0.07, 0.19, 'base', 0.02, -0.25),
    B(0.1, 0.2, 0.26, 0.29 * A, -0.04, 0, 'steel', 0.02), B(0.1, 0.2, 0.26, -0.29 * A, -0.04, 0, 'steel', 0.02),
  ];
  return [
    { name: 'pelvis', parts: pelvis, h0: 0.92 }, { name: 'torso', parts: torso, h0: 1.34 }, { name: 'head', parts: head, h0: 1.84 },
    { name: 'armL', parts: arm(-1), h0: 1.5 }, { name: 'armR', parts: arm(1), h0: 1.5 },
    { name: 'legL', parts: leg, h0: 0.84 }, { name: 'legR', parts: leg, h0: 0.84 }, { name: 'kneeL', parts: knee, h0: 0.4 }, { name: 'kneeR', parts: knee, h0: 0.4 },
  ];
}

function bake(parts: P[], pal: Pal, h0: number, xf?: THREE.Matrix4): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = []; const c = new THREE.Color();
  for (const p of parts) {
    const g = p.g.clone(); if (xf) g.applyMatrix4(xf);
    const n = g.attributes.position.count; const col = new Float32Array(n * 3), mr = new Float32Array(n * 2), em = new Float32Array(n), hh = new Float32Array(n);
    let me = 0.2, ro = 0.5;
    switch (p.mat) {
      case 'base': c.set(pal.base[0]); me = pal.base[1]; ro = pal.base[2]; break;
      case 'steel': c.set(pal.steel[0]); me = pal.steel[1]; ro = pal.steel[2]; break;
      case 'joint': c.set(pal.joint[0]); me = pal.joint[1]; ro = pal.joint[2]; break;
      case 'team': c.set(pal.team); me = 0.3; ro = 0.42; break;
      case 'gold': c.set(GOLD); me = 0.9; ro = 0.28; break;
      case 'glow': c.set(pal.glow); me = 0; ro = 1; break;
      case 'dark': c.set('#121417'); me = 0.3; ro = 0.7; break;
    }
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; mr[i * 2] = me; mr[i * 2 + 1] = ro; em[i] = p.em; hh[i] = xf ? pos.getY(i) : h0 + pos.getY(i); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('mr', new THREE.BufferAttribute(mr, 2)); g.setAttribute('em', new THREE.BufferAttribute(em, 1)); g.setAttribute('hh', new THREE.BufferAttribute(hh, 1));
    out.push(g);
  }
  const m = mergeGeometries(out)!; m.computeBoundingSphere(); return m;
}

const geoCache = new Map<string, Record<string, THREE.BufferGeometry>>();
function segGeos(team: number, cls: RobotClass, player: boolean, skin = 'standard') {
  const key = team + cls + (player ? 'p' + skin : ''); let r = geoCache.get(key);
  if (!r) { r = {}; const pal = palOf(team, player ? skin : 'standard'); for (const s of segments(cls, player)) r[s.name] = bake(s.parts, pal, s.h0); geoCache.set(key, r); }
  return r;
}

/** Shared per-robot uniforms: hit flash, team rim light, dither fade. */
/** FPV thermal camera on: enemy robots (uFlash = 1) are drawn hot white straight through fog and darkness */
export const thermalU = { value: 0 };
export interface RobotUniforms { uFlash: { value: number }; uRim: { value: THREE.Color }; uFade: { value: number }; uPat: { value: number }; uPatCol: { value: THREE.Color }; uBase: { value: THREE.Color } }

function patch(sh: THREE.WebGLProgramParametersWithUniforms, u?: RobotUniforms) {
  sh.uniforms.uTherm = thermalU;
  if (u) { sh.uniforms.uFlash = u.uFlash; sh.uniforms.uRim = u.uRim; sh.uniforms.uFade = u.uFade; sh.uniforms.uPat = u.uPat; sh.uniforms.uPatCol = u.uPatCol; sh.uniforms.uBase = u.uBase; }
  else { sh.uniforms.uFlash = { value: 0 }; sh.uniforms.uRim = { value: new THREE.Color(0, 0, 0) }; sh.uniforms.uFade = { value: 1 }; sh.uniforms.uPat = { value: 0 }; sh.uniforms.uPatCol = { value: new THREE.Color() }; sh.uniforms.uBase = { value: new THREE.Color() }; }
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; attribute float em; attribute float hh; varying vec2 vMR; varying float vEm; varying float vH; varying vec3 vOP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr; vEm = em; vH = hh; vOP = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uFlash; uniform float uTherm; uniform vec3 uRim; uniform float uFade; uniform float uPat; uniform vec3 uPatCol; uniform vec3 uBase; varying vec2 vMR; varying float vEm; varying float vH; varying vec3 vOP;\nfloat rh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }')
    .replace('void main() {', `void main() {
        if (uFade < 0.99) { vec2 q = mod(floor(gl_FragCoord.xy), 4.0); float b = mod(q.x * 2.0 + q.y * 3.0 + floor(q.x / 2.0) * 5.0, 16.0) / 16.0; if (b >= uFade) discard; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
        // wear: fine scratches (lighter), chipped paint showing steel, dust and grime low on the legs
        float scr = step(0.985, rh(floor(vOP * vec3(60.0, 7.0, 60.0))));
        float chip = step(0.955, rh(floor(vOP * 11.0) + 3.1)) * step(vEm, 0.01) * step(vMR.x, 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.05, scr * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.52, 0.54), chip * 0.25);
        float dirt = (1.0 - smoothstep(0.05, 0.55, vH)) * (0.55 + 0.45 * rh(floor(vOP * 14.0)));
        if (uPat > 0.5 && vEm < 0.01 && distance(vColor.rgb, uBase) < 0.04) { // skin paint pattern on the main armour colour
          vec3 q = vOP; float pm = 0.0;
          if (uPat < 1.5) { vec3 i = floor(q * 4.0), f = fract(q * 4.0); f = f * f * (3.0 - 2.0 * f);
            float n = mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y), mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z);
            pm = step(0.56, n); }
          else if (uPat < 2.5) pm = step(0.62, rh(floor(q * 16.0)));
          else if (uPat < 3.5) pm = step(0.72, fract((q.y * 1.3 + q.x * 0.6) * 6.0 + sin(q.z * 11.0 + q.x * 7.0) * 0.35));
          else if (uPat < 4.5) pm = 0.7 * step(0.5, fract((floor(q.x * 40.0) + floor(q.y * 40.0)) * 0.5));
          else pm = step(0.5, fract((q.x + q.y) * 5.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, uPatCol, pm);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.3, 0.24), dirt * 0.7);`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x * (1.0 - chip * 0.0);')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMR.y + scr * 0.15 + dirt * 0.3, 0.05, 1.0);')
    .replace('#include <fog_fragment>', '#include <fog_fragment>\n        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(6.0, 0.0, 6.0), uTherm * step(0.95, uFlash));')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
        totalEmissiveRadiance += vColor.rgb * vEm * step(0.99, uFade) + uRim * rimF * 0.12 + vec3(uFlash * 0.9);`);
}
function robotMat(u: RobotUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, envMapIntensity: 1.1 });
  m.onBeforeCompile = (sh) => patch(sh, u); m.customProgramCacheKey = () => 'robotPBR';
  return m;
}

export interface RobotModel {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  kneeL: THREE.Group; kneeR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  muzzle: THREE.Object3D;
  gun: THREE.Group;
  parts: THREE.Mesh[];
  segs: Record<string, THREE.Mesh>;
  loose: THREE.Mesh[]; damaged: boolean;
  uni: RobotUniforms;
  cape: THREE.Mesh | null;
  kick: number; // arm recoil 0..1
  fade: number; // 1 = fully visible
  stagger: number; reload: number; sprint: number; footL: number; footR: number;
  mats: THREE.Material[];
  team: number; gunId: string; gunModel: THREE.Group | null; cls: RobotClass; isPlayer: boolean; skin: string;
}

const LOOSE_GEO = new Map<string, THREE.BufferGeometry>();
function looseGeo(team: number, which: 'chest' | 'shoulder', skin = 'standard') {
  const k = team + which + skin; let g = LOOSE_GEO.get(k);
  if (!g) { g = bake(which === 'chest' ? [B(0.4, 0.2, 0.05, 0, 0.08, 0.305, 'base', 0.02)] : [B(0.08, 0.16, 0.3, -0.3, 0.05, 0, 'steel', 0.02)], palOf(team, skin), 1.4); LOOSE_GEO.set(k, g); }
  return g;
}

export function buildRobot(team: number, isPlayer = false, skinId?: string): RobotModel {
  const skin = isPlayer && team === 0 ? skinId ?? playerSkin : 'standard', sk = SKINS[skin] ?? SKINS.standard;
  const uni: RobotUniforms = { uFlash: { value: 0 }, uRim: { value: new THREE.Color(PALS[team].rim) }, uFade: { value: 1 }, uPat: { value: sk.pat ?? 0 }, uPatCol: { value: new THREE.Color(sk.patCol ?? '#000') }, uBase: { value: new THREE.Color(palOf(team, skin).base[0]) } };
  const mat = robotMat(uni);
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.92; root.add(body);
  const torso = new THREE.Group(); torso.position.y = 0.42; body.add(torso);
  const head = new THREE.Group(); head.position.y = 0.5; torso.add(head);
  const armL = new THREE.Group(); armL.position.set(-0.5, 0.18, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.5, 0.18, 0); torso.add(armR);
  const legL = new THREE.Group(); legL.position.set(-0.16, -0.08, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.16, -0.08, 0); body.add(legR);
  const kneeL = new THREE.Group(); kneeL.position.y = -0.44; legL.add(kneeL);
  const kneeR = new THREE.Group(); kneeR.position.y = -0.44; legR.add(kneeR);
  const holders: Record<string, THREE.Group> = { pelvis: body, torso, head, armL, armR, legL, legR, kneeL, kneeR };
  const segs: Record<string, THREE.Mesh> = {}; const parts: THREE.Mesh[] = [];
  for (const n of Object.keys(holders)) { const me = new THREE.Mesh(undefined, mat); me.castShadow = true; holders[n].add(me); segs[n] = me; parts.push(me); }
  // armour plates that break off when the robot drops under half health
  const chest = new THREE.Mesh(looseGeo(team, 'chest', skin), mat); chest.castShadow = true; torso.add(chest);
  const sh = new THREE.Mesh(looseGeo(team, 'shoulder', skin), mat); sh.castShadow = true; armL.add(sh);
  let cape: THREE.Mesh | null = null;
  if (isPlayer) { // the player's own robot: a short team cape under the pack
    const cg = bake([B(0.5, 0.7, 0.03, 0, -0.35, 0, 'team', 0.01)], palOf(team, skin), 1.2);
    cape = new THREE.Mesh(cg, mat); cape.position.set(0, 0.2, -0.45); cape.castShadow = true; torso.add(cape);
  }
  // weapon in the right hand
  const gun = new THREE.Group(); gun.position.set(0, -0.6, 0.1); gun.rotation.x = Math.PI / 2; armR.add(gun);
  const muzzle = new THREE.Object3D(); gun.add(muzzle);
  armR.rotation.x = -1.5; armL.rotation.x = -1.2; armL.rotation.z = 0.5;
  const m: RobotModel = { root, body, torso, head, legL, legR, kneeL, kneeR, armL, armR, muzzle, gun, parts, segs, loose: [chest, sh], damaged: false, uni, cape, kick: 0, fade: 1, stagger: 0, reload: -1, sprint: 0, footL: 0, footR: 0, mats: [mat], team, gunId: '', gunModel: null, cls: 'medium', isPlayer , skin};
  setClass(m, 'medium');
  setGun(m, 'rifle');
  return m;
}

function setClass(m: RobotModel, cls: RobotClass) {
  m.cls = cls; const g = segGeos(m.team, cls, m.isPlayer, m.skin);
  for (const n of Object.keys(m.segs)) m.segs[n].geometry = g[n];
}

/** Under 50 % health: plates come off (returned so the caller can throw them as debris). */
export function setRobotDamaged(m: RobotModel, on: boolean): THREE.Mesh[] {
  if (on === m.damaged) return [];
  m.damaged = on; for (const l of m.loose) l.visible = !on;
  return on ? m.loose : [];
}

/**
 * Walk cycle with weight (hip sinks on every step), feet compensating the ground, idle breathing,
 * aim pitch, recoil kick, hit stagger, reload and sprint poses. phase in radians, amount 0..1
 */
export function animateRobot(m: RobotModel, phase: number, amount: number, pitch: number, time = 0) {
  const heavy = m.cls === 'heavy' ? 1.25 : m.cls === 'light' ? 0.85 : 1;
  const s = Math.sin(phase) * 0.7 * amount;
  m.legL.rotation.x = s - m.footL * 0.6; m.legR.rotation.x = -s - m.footR * 0.6;
  m.kneeL.rotation.x = Math.max(0, -Math.cos(phase)) * 0.9 * amount + Math.max(0, m.footL) * 1.3;
  m.kneeR.rotation.x = Math.max(0, Math.cos(phase)) * 0.9 * amount + Math.max(0, m.footR) * 1.3;
  const sink = Math.min(0.12, Math.max(0, Math.max(m.footL, m.footR)) * 0.5);
  m.body.position.y = 0.92 - (1 - Math.abs(Math.cos(phase))) * 0.07 * heavy * amount + Math.abs(Math.cos(phase)) * 0.02 * amount - sink;
  m.body.rotation.z = Math.sin(phase) * 0.05 * heavy * amount; // weight shift in the gait
  m.body.rotation.y = Math.sin(phase) * 0.06 * amount;
  const breath = Math.sin(time * 1.9 + m.team) * (1 - amount);
  m.torso.position.y = 0.42 + breath * 0.012; m.torso.rotation.x = m.sprint * 0.28 - m.stagger * 0.35 + breath * 0.015;
  m.body.rotation.x = -m.stagger * 0.12;
  const k = m.kick, sp = m.sprint;
  const rl = m.reload >= 0 ? Math.sin(Math.min(1, m.reload) * Math.PI) : 0;
  m.armR.rotation.x = (-1.5 - pitch + k * 0.28) * (1 - sp * 0.55) + rl * 0.55; m.armR.rotation.z = rl * 0.2;
  m.armL.rotation.x = (-1.2 - pitch + k * 0.18) * (1 - sp * 0.5) + rl * 0.8; m.armL.rotation.z = 0.5 - rl * 0.25;
  m.gun.position.z = 0.1 - k * 0.08; m.gun.rotation.z = sp * 0.6;
  m.head.rotation.x = -pitch * 0.6 + rl * 0.35;
  if (m.cape) m.cape.rotation.x = 0.12 + amount * 0.35 + Math.sin(time * 6 + phase) * 0.06;
}

/** Fade a robot (camera too close): screen-door dither in the shader, glow off while faded. */
export function setRobotFade(m: RobotModel, f: number) {
  if (Math.abs(f - m.fade) < 0.01) return;
  m.fade = f; m.uni.uFade.value = f;
  if (m.gunModel) m.gunModel.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && (me.material as THREE.Material).type === 'MeshBasicMaterial') me.visible = f > 0.99; });
  m.root.visible = f > 0.05;
}

/** Put the weapon model in the robot's hands (muzzle moves to the model's barrel end); the body class follows the weapon. */
export function setGun(m: RobotModel, id: string) {
  if (m.gunId === id) return;
  if (id !== 'rocket' && id !== 'grenade' && !SIDEARMS.includes(id.split('|')[0])) { const c = classOf(id); if (c !== m.cls) setClass(m, c); }
  if (m.gunModel) { m.gun.remove(m.gunModel); const i = m.parts.indexOf(m.gunModel.children[0] as THREE.Mesh); if (i >= 0) m.parts.splice(i, 1); }
  const g = buildGun(id, PALS[m.team].glow, true, TEAM_COLORS[m.team]);
  g.scale.setScalar(1.45); g.position.set(0, 0.02, 0.05); // ~30 % bigger than before so the silhouette reads in third person
  m.gun.add(g); m.gunModel = g; m.gunId = id;
  m.parts.push(g.children[0] as THREE.Mesh);
  m.muzzle.position.copy(g.userData.muzzle).multiplyScalar(1.45).add(g.position);
  if (m.fade < 0.99) { const f = m.fade; m.fade = -1; setRobotFade(m, f); }
}

// ---------- LOD: one merged plain-box mesh for robots far from the camera ----------
const lodCache = new Map<string, THREE.BufferGeometry>();
function lodGeo(team: number, cls: RobotClass, player: boolean, skin = 'standard') {
  const key = team + cls + (player ? 'p' + skin : ''); let g = lodCache.get(key);
  if (g) return g;
  LOOD();
  return lodCache.get(key)!;
  function LOOD() {
    LOD = true;
    // rest-pose transforms of each segment relative to the root (arms raised forward, legs straight)
    const T = (x: number, y: number, z: number, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1));
    const torsoM = T(0, 1.34, 0);
    const xf: Record<string, THREE.Matrix4> = {
      pelvis: T(0, 0.92, 0), torso: torsoM, head: torsoM.clone().multiply(T(0, 0.5, 0)),
      armL: torsoM.clone().multiply(T(-0.5, 0.18, 0, -1.2, 0.5)), armR: torsoM.clone().multiply(T(0.5, 0.18, 0, -1.5)),
      legL: T(-0.16, 0.84, 0), legR: T(0.16, 0.84, 0), kneeL: T(-0.16, 0.4, 0), kneeR: T(0.16, 0.4, 0),
    };
    const segsL = segments(cls, player); const geos: THREE.BufferGeometry[] = [];
    for (const s of segsL) geos.push(bake(s.parts.filter((p) => !p.small), palOf(team, player ? skin : 'standard'), 0, xf[s.name]));
    g = mergeGeometries(geos)!; g.computeBoundingSphere(); lodCache.set(key, g);
    LOD = false;
  }
}
/** Show the far LOD (true) or the full animated model (false). */
export function setRobotLod(m: RobotModel & { lod?: THREE.Mesh; lodKey?: string }, far: boolean) {
  if (far) {
    const key = m.team + m.cls + (m.isPlayer ? 'p' + m.skin : '');
    if (!m.lod || m.lodKey !== key) {
      if (m.lod) m.root.remove(m.lod);
      m.lod = new THREE.Mesh(lodGeo(m.team, m.cls, m.isPlayer, m.skin), (m as any).lodMat ??= robotMat(m.uni)); m.lod.castShadow = true; // own uniforms: hit flash + thermal glow work far away too
      m.lodKey = key; m.root.add(m.lod);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.2), new THREE.MeshStandardMaterial({ color: '#2b3035', metalness: 0.6, roughness: 0.4 })); gl.position.set(0.5, 1.0, 0.75); m.lod.add(gl); // gun stand-in
    }
  }
  m.body.visible = !far; if (m.lod) m.lod.visible = far;
}

// ---------- x-ray silhouette (enemies marked by a spotter drone are seen through walls) ----------
const xrayMat = new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
export function setXray(m: RobotModel & { xray?: THREE.Mesh; xrayKey?: string }, on: boolean) {
  if (!on) { if (m.xray) m.xray.visible = false; return; }
  const key = m.team + m.cls;
  if (!m.xray || m.xrayKey !== key) { if (m.xray) m.root.remove(m.xray); m.xray = new THREE.Mesh(lodGeo(m.team, m.cls, false), xrayMat); m.xray.renderOrder = 10; m.xray.scale.setScalar(1.03); m.xrayKey = key; m.root.add(m.xray); }
  m.xray.visible = true;
}
