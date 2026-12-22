import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadGlb } from './packed';
import { breathe } from './breathe';
import { shared } from './gfx';
import { rimMaterial, addOutline } from './style3d';

// Detailed low-poly weapon models (30-60 parts each). Units: metres, origin at the grip, muzzle along +Z, up = +Y.
// All static parts of one gun are merged into ONE PBR mesh: colour + metalness/roughness live in vertex attributes,
// the team accent colour is baked per team. Moving parts (coil, LEDs, barrel cluster, pump, magazine, lens glint,
// rail arc) are small separate meshes animated by animateGun().

export type SightType = 'dot' | 'holo' | 'iron' | 'scope' | 'scope2' | 'none' | 'launcher';
type Mat = 'gm' | 'st' | 'dk' | 'rb' | 'pt' | 'br' | 'ln' | 'wh' | 'wd' | 'pl' | 'bk';
// Toy-like palette (Avalanche style): navy-slate bodies, warm cream "steel", gold details, team-coloured panels.
// The second value marks shiny parts (soft highlight in the rim shader), the third is unused (kept for the old layout).
const MAT: Record<Mat, [string, number, number]> = { // colour, sheen, -
  gm: ['#3d444e', 0.45, 0], st: ['#878d94', 0.9, 0], dk: ['#262a30', 0.3, 0], rb: ['#22252a', 0.0, 0],
  pt: ['#ffffff', 0.2, 0], br: ['#c79a45', 1.0, 0], ln: ['#123048', 1.0, 0], wh: ['#d8d2c4', 0.2, 0],
  wd: ['#7d5234', 0.15, 0], pl: ['#30343b', 0.1, 0], bk: ['#454b54', 0.7, 0],
};
/** chunkier toy proportions: every part is a bit wider (x) and boxes get big soft corners */
const WIDEN = 1.4, FAT = 1.45; // FAT: barrels, tubes and knobs are thicker
type Part = THREE.BufferGeometry & { mat?: Mat };

function finish(g: THREE.BufferGeometry, mat: Mat): Part {
  const n0 = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n0.attributes)) if (k !== 'position' && k !== 'normal') n0.deleteAttribute(k);
  n0.scale(WIDEN, 1, 1);
  (n0 as Part).mat = mat; return n0 as Part;
}
/** world guns (in soldiers' hands) use fewer segments: same shape, ~1/3 of the triangles */
let LOWG = false;
function B(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat = 'gm', r = 0.012, rx = 0, rz = 0): Part {
  const rr = Math.min(Math.max(r, Math.min(w, h, d) * 0.32), w / 2.2, h / 2.2, d / 2.2); // soft, rounded toy corners
  const g = rr > 0.003 ? new RoundedBoxGeometry(w, h, d, LOWG ? 1 : 2, rr) : new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
  g.translate(x, y, z); return finish(g, mat);
}
/** cylinder along Z */
function C(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 10, r2 = r): Part {
  r *= FAT; r2 *= FAT; seg = LOWG ? Math.min(Math.max(seg, 8), 10) : Math.max(seg, 14);
  const g = new THREE.CylinderGeometry(r2, r, len, seg); g.rotateX(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
/** cylinder along X (screws, pins, knobs) */
function CX(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 8): Part {
  r *= FAT; seg = LOWG ? Math.min(Math.max(seg, 8), 10) : Math.max(seg, 12);
  const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
/** vertical cylinder */
function CY(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 8): Part {
  r *= FAT; seg = LOWG ? Math.min(Math.max(seg, 8), 10) : Math.max(seg, 12);
  const g = new THREE.CylinderGeometry(r, r, len, seg); g.translate(x, y, z); return finish(g, mat);
}
function T(r: number, tube: number, x: number, y: number, z: number, mat: Mat = 'st', axis: 'z' | 'x' = 'z'): Part {
  const g = new THREE.TorusGeometry(r, tube, 6, 14); if (axis === 'x') g.rotateY(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
function cable(pts: number[][], r = 0.008, mat: Mat = 'rb'): Part {
  r *= 1.8; // thick, soft hose
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return finish(new THREE.TubeGeometry(curve, 12, r, 5, false), mat);
}
/** screw heads on both sides of a body of width w */
function screws(_w: number, _list: [number, number][], _mat: Mat = 'st'): Part[] { return []; }
/** vent slots: thin dark bars wider than the body so they show on both sides */
function vents(_n: number, _w: number, _y: number, _z0: number, _dz: number, _h = 0.014, _mat: Mat = 'dk'): Part[] { return []; }
function rings(n: number, r: number, z0: number, z1: number, y: number, mat: Mat = 'st', len = 0.022): Part[] {
  if (mat === 'st') mat = 'br'; // gold bands
  const o: Part[] = []; for (let i = 0; i < n; i++) o.push(C(r, len, 0, y, z0 + ((z1 - z0) * i) / Math.max(1, n - 1), mat, 10)); return o;
}

interface AnimPart { name: string; parts: Part[]; glow?: boolean; pivot?: [number, number, number] }
/** where attachments go: rail = [top y, z] for optics, front = [surface y, z] for the iron front post, under = [y, z] below the handguard */
export interface Mount { rail: [number, number]; front: [number, number]; under: [number, number]; optic: OpticId; small?: boolean }
interface GunDef { body: Part[]; glow: Part[]; glass: Part[]; anim: AnimPart[]; muzzleZ: number; muzzleY: number; sight: { y: number; z: number; type: SightType }; eject: [number, number, number]; shell: 'brass' | 'cell' | 'shell' | 'none'; mount: Mount | null }
export type OpticId = 'iron' | 'dot' | 'holo' | 'x3' | 'x8';
export type MuzzleId = 'none' | 'sup' | 'comp';
export type UnderId = 'none' | 'vg' | 'ag' | 'laser';
export type MagId = 'std' | 'ext' | 'fast';
export interface Att { o?: OpticId; m?: MuzzleId; u?: UnderId; g?: MagId }
/** model key for a gun with attachments: "m4|o:x3|m:sup" (plain id = factory gun) */
export function gunKey(id: string, a?: Att | null) { if (!a) return id; const k = [id]; if (a.o) k.push('o:' + a.o); if (a.m && a.m !== 'none') k.push('m:' + a.m); if (a.u && a.u !== 'none') k.push('u:' + a.u); if (a.g && a.g !== 'std') k.push('g:' + a.g); return k.join('|'); }
export function parseKey(key: string): [string, Att] { const [id, ...r] = key.split('|'); const a: any = {}; for (const q of r) { const [k, v] = q.split(':'); a[k] = v; } return [id, a]; }
/** default optic of each primary (what the factory gun comes with) */
export const defaultOptic = (id: string): OpticId => def(id).mount?.optic ?? 'iron';

// ---------- Blender models (tools/blender/guns.py -> public/models/guns.glb) ----------
// The static body, magazine / pump / warhead of each gun come from Blender when the file is loaded: bevelled machined
// parts, ejection ports, serrations, rails, real grips and trigger guards. Material names are palette keys, so the
// colours, team accent, rim light and outline stay the game's own. Glow parts, sights and attachments stay below;
// mount points, muzzle and sight line are unchanged. Without the file (or before it loads) the code models are used.
const MODELS = new Map<string, Part[]>(), fresh = new Set<string>();
export const gunReady = (id: string) => fresh.has(id);
export async function loadGunModels(file: 'guns_a' | 'guns_b', track = false) {
  try {
    const gl = await loadGlb(`./models/${file}.glb`, track);
    for (const node of gl.scene.children) {
      await breathe(6);       const list: Part[] = [];
      node.updateMatrixWorld(true);
      node.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        let g = m.geometry.clone();
        const col = g.getAttribute('color'); // baked ambient occlusion (Blender) -> 'ao'
        if (col) { const ao = new Float32Array(col.count); for (let i = 0; i < col.count; i++) ao[i] = col.getX(i); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1)); }
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'ao') g.deleteAttribute(k);
        for (const k of ['position', 'normal']) { const a = g.getAttribute(k) as THREE.BufferAttribute; if (a.normalized || !(a.array instanceof Float32Array)) { const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); } }
        g.applyMatrix4(m.matrixWorld); // after the float copy: the meshopt file stores quantized ints + a node transform
        g = g.index ? g.toNonIndexed() : g;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material).name as Mat;
        (g as Part).mat = mat in MAT ? mat : 'gm'; list.push(g as Part);
      });
      if (list.length) { MODELS.set(node.name, list); fresh.add(node.name.split('_')[0]); }
    }
    for (const k of [...cache.keys()]) if (fresh.has(k.split('|')[0])) cache.delete(k); // built from the plain shapes before the model was there
  } catch (e) { console.warn('gun models not loaded, using the built-in ones', e); }
}
const model = (name: string) => MODELS.get(name + (LOWG ? '_lo' : '')) ?? MODELS.get(name);

function def(id: string): GunDef {
  const d = defCode(id), body = model(id);
  if (body) {
    d.body = body.slice();
    for (const a of d.anim) { const m = model(id + '_' + a.name); if (m) a.parts = m.slice(); }
  }
  return d;
}
function defCode(id: string): GunDef {
  const body: Part[] = [], glow: Part[] = [], glass: Part[] = [], anim: AnimPart[] = [];
  let mz = 0.8, my = 0.03; let sight: GunDef['sight'] = { y: 0.15, z: 0.1, type: 'iron' }; let eject: [number, number, number] = [0.06, 0.06, 0.1]; let shell: GunDef['shell'] = 'brass'; let mount: Mount | null = null;
  const p = (...a: Part[]) => body.push(...a), g = (...a: Part[]) => glow.push(...a);
  switch (id) {
    case 'rifle': { // Pulse Rifle: bullpup-style energy rifle, coil wrapped around the barrel charges as it fires
      p(B(0.11, 0.15, 0.56, 0, 0.02, 0.12, 'gm', 0.03));
      p(B(0.116, 0.07, 0.22, 0, 0.0, 0.04, 'pt', 0.02)); // accent side panels
      p(B(0.1, 0.11, 0.32, 0, 0.02, 0.5, 'dk', 0.03), ...vents(5, 0.106, 0.035, 0.4, 0.05));
      p(C(0.026, 0.36, 0, 0.03, 0.78, 'st'), C(0.042, 0.018, 0, 0.03, 0.62, 'st'), C(0.042, 0.018, 0, 0.03, 0.8, 'st'));
      p(C(0.04, 0.09, 0, 0.03, 0.95, 'dk', 6), B(0.092, 0.012, 0.03, 0, 0.03, 0.95, 'gm', 0)); // brake + slots
      p(B(0.06, 0.15, 0.07, 0, -0.1, -0.04, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.13, 0, -0.065, 0.05, 'gm', 0.004), B(0.008, 0.04, 0.012, 0, -0.04, 0.03, 'st', 0));
      p(B(0.08, 0.13, 0.26, 0, 0.0, -0.26, 'gm', 0.03), B(0.086, 0.14, 0.03, 0, 0.0, -0.4, 'rb', 0.01), B(0.07, 0.03, 0.16, 0, 0.075, -0.24, 'pt', 0.012));
      p(B(0.04, 0.025, 0.42, 0, 0.105, 0.18, 'dk', 0.006)); for (let i = 0; i < 8; i++) p(B(0.046, 0.008, 0.012, 0, 0.12, 0.0 + i * 0.05, 'gm', 0));
      p(B(0.02, 0.02, 0.05, 0.065, 0.06, 0.1, 'st', 0.006), ...screws(0.11, [[0.06, -0.08], [0.06, 0.3], [-0.03, 0.3], [-0.03, -0.08]]));
      p(cable([[0.056, -0.06, 0.24], [0.07, -0.02, 0.4], [0.05, 0.02, 0.6]]));
      anim.push({ name: 'mag', parts: [B(0.07, 0.2, 0.1, 0, -0.13, 0.2, 'dk', 0.02, 0.25), B(0.074, 0.03, 0.104, 0, -0.04, 0.18, 'gm', 0.008, 0.25)] });
      g(B(0.074, 0.05, 0.02, 0, -0.12, 0.255, 'wh', 0.004, 0.25));
      anim.push({ name: 'coil', glow: true, parts: rings(5, 0.034, 0.65, 0.77, 0.03, 'wh', 0.012) });
      mz = 0.99; my = 0.03; mount = { rail: [0.126, 0.14], front: [0.124, 0.36], under: [-0.03, 0.5], optic: 'dot' }; eject = [0.06, 0.05, 0.14]; shell = 'cell'; break;
    }
    case 'smg': { // Storm SMG: compact, shrouded short barrel, long straight magazine
      p(B(0.1, 0.14, 0.36, 0, 0.02, 0.1, 'gm', 0.03), B(0.104, 0.03, 0.2, 0, 0.075, 0.12, 'pt', 0.01), ...vents(3, 0.106, 0.0, 0.02, 0.05));
      p(C(0.046, 0.2, 0, 0.03, 0.38, 'dk', 8), ...rings(3, 0.05, 0.31, 0.45, 0.03, 'st'), C(0.022, 0.06, 0, 0.03, 0.51, 'st'), B(0.052, 0.042, 0.06, 0, 0.034, 0.53, 'gm', 0.008));
      for (let i = 0; i < 4; i++) p(B(0.096, 0.012, 0.02, 0, 0.03, 0.33 + i * 0.035, 'gm', 0)); // shroud holes
      p(B(0.06, 0.14, 0.07, 0, -0.1, -0.05, 'rb', 0.02, -0.25), B(0.012, 0.012, 0.11, 0, -0.06, 0.03, 'gm', 0.004));
      p(B(0.02, 0.02, 0.24, 0.04, 0.0, -0.2, 'st', 0.005), B(0.02, 0.02, 0.24, -0.04, 0.0, -0.2, 'st', 0.005), B(0.1, 0.09, 0.03, 0, -0.01, -0.32, 'rb', 0.01));
      p(B(0.018, 0.018, 0.04, -0.06, 0.05, 0.16, 'st', 0.005), CX(0.012, 0.03, 0.06, 0.0, -0.08, 'st'), ...screws(0.1, [[0.05, 0.0], [0.05, 0.22], [-0.03, 0.22]]));
      p(cable([[-0.05, -0.02, 0.2], [-0.06, 0.02, 0.3], [-0.05, 0.03, 0.36]]));
      anim.push({ name: 'mag', parts: [B(0.055, 0.34, 0.07, 0, -0.2, 0.14, 'dk', 0.015), ...[0, 1, 2].map((i) => B(0.058, 0.01, 0.072, 0, -0.1 - i * 0.08, 0.14, 'gm', 0))] });
      g(B(0.01, 0.16, 0.004, 0.029, -0.2, 0.14, 'wh', 0));
      mz = 0.56; my = 0.03; mount = { rail: [0.09, 0.08], front: [0.075, 0.44], under: [-0.02, 0.36], optic: 'iron' }; eject = [0.055, 0.06, 0.12]; break;
    }
    case 'carbine': { // Trident Carbine: burst rifle with holo sight, three burst LEDs and a three-prong muzzle
      p(B(0.1, 0.14, 0.48, 0, 0.02, 0.1, 'gm', 0.03), B(0.104, 0.05, 0.18, 0, 0.0, 0.18, 'pt', 0.015));
      p(B(0.11, 0.12, 0.26, 0, 0.02, 0.44, 'dk', 0.03), ...vents(4, 0.116, 0.04, 0.36, 0.05));
      p(C(0.026, 0.2, 0, 0.03, 0.66, 'st'), B(0.06, 0.06, 0.08, 0, 0.03, 0.79, 'gm', 0.015));
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI / 2; p(B(0.014, 0.014, 0.07, Math.cos(a) * 0.035, 0.03 + Math.sin(a) * 0.035, 0.85, 'st', 0.004)); }
      p(B(0.06, 0.12, 0.06, 0, -0.08, 0.46, 'rb', 0.02, 0.6));
      p(B(0.06, 0.15, 0.07, 0, -0.1, -0.04, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.06, 0.05, 'gm', 0.004));
      p(B(0.07, 0.12, 0.24, 0, 0.0, -0.24, 'gm', 0.03), B(0.076, 0.13, 0.025, 0, 0.0, -0.37, 'rb', 0.008));
      p(B(0.04, 0.02, 0.3, 0, 0.1, 0.45, 'dk', 0.005), B(0.05, 0.016, 0.026, 0.06, 0.06, 0.05, 'st', 0.004), ...screws(0.1, [[0.06, 0.3], [-0.03, 0.3], [0.06, -0.1]]));
      p(B(0.04, 0.012, 0.06, -0.052, 0.07, 0.06, 'dk', 0.003)); // LED strip housing
      p(cable([[-0.05, -0.04, 0.2], [-0.065, 0.0, 0.32], [-0.055, 0.02, 0.44]]));
      anim.push({ name: 'mag', parts: [B(0.065, 0.1, 0.09, 0, -0.1, 0.18, 'dk', 0.02, 0.15), B(0.065, 0.1, 0.09, 0, -0.18, 0.21, 'dk', 0.02, 0.45), B(0.068, 0.012, 0.094, 0, -0.06, 0.18, 'gm', 0, 0.15)] });
      for (let i = 0; i < 3; i++) anim.push({ name: 'led' + i, glow: true, parts: [B(0.006, 0.012, 0.012, -0.073, 0.07, 0.04 + i * 0.022, 'wh', 0)] });
      g(B(0.012, 0.03, 0.18, 0.056, 0.02, 0.44, 'wh', 0));
      mz = 0.88; my = 0.03; mount = { rail: [0.09, 0.14], front: [0.11, 0.5], under: [-0.04, 0.42], optic: 'holo' }; eject = [0.055, 0.05, 0.13]; break;
    }
    case 'lmg': { // Heavy Repeater: rotating six-barrel cluster, drum magazine, carry handle, bipod
      p(B(0.15, 0.19, 0.6, 0, 0.02, 0.1, 'gm', 0.04), B(0.156, 0.08, 0.26, 0, 0.01, 0.08, 'pt', 0.02), ...vents(5, 0.158, 0.06, 0.26, 0.04));
      p(C(0.07, 0.05, 0, 0.04, 0.42, 'dk', 10), C(0.07, 0.04, 0, 0.04, 0.86, 'dk', 10), B(0.09, 0.03, 0.44, 0, 0.11, 0.64, 'dk', 0.008)); // cluster plates + top shroud
      for (let i = 0; i < 4; i++) p(B(0.07, 0.012, 0.03, 0, 0.13, 0.48 + i * 0.1, 'gm', 0));
      p(B(0.07, 0.16, 0.08, 0, -0.12, -0.08, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.07, 0.0, 'gm', 0.004));
      p(B(0.11, 0.17, 0.3, 0, -0.01, -0.33, 'gm', 0.04), B(0.116, 0.18, 0.03, 0, -0.01, -0.48, 'rb', 0.01));
      p(B(0.02, 0.24, 0.02, 0.05, -0.12, 0.74, 'st', 0.006, 0.4), B(0.02, 0.24, 0.02, -0.05, -0.12, 0.74, 'st', 0.006, 0.4), B(0.12, 0.03, 0.04, 0, -0.02, 0.78, 'gm', 0.008));
      for (let i = 0; i < 5; i++) p(B(0.03, 0.02, 0.018, 0.05 + i * 0.004, -0.05 - i * 0.02, 0.2 + i * 0.012, 'br', 0.003)); // ammo belt links
      p(...screws(0.15, [[0.08, -0.1], [0.08, 0.3], [-0.05, 0.3], [-0.05, -0.1]]), CX(0.02, 0.04, 0.09, 0.05, 0.0, 'st'));
      p(cable([[-0.07, -0.05, 0.25], [-0.09, 0.0, 0.38], [-0.06, 0.04, 0.42]]));
      anim.push({ name: 'mag', parts: [(() => { const d = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14); d.rotateZ(Math.PI / 2); d.translate(0, -0.15, 0.18); return finish(d, 'dk'); })(), CX(0.135, 0.02, 0.045, -0.15, 0.18, 'pt', 14), CX(0.04, 0.1, 0, -0.15, 0.18, 'st', 8)] });
      const barrels: Part[] = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; barrels.push(C(0.016, 0.5, Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.0, 'st', 8)); }
      barrels.push(C(0.012, 0.52, 0, 0, 0, 'dk', 6), C(0.05, 0.02, 0, 0, 0.1, 'gm', 10), C(0.05, 0.02, 0, 0, -0.1, 'gm', 10));
      anim.push({ name: 'barrels', parts: barrels, pivot: [0, 0.04, 0.66] });
      g(B(0.158, 0.03, 0.12, 0, -0.01, 0.33, 'wh', 0), B(0.02, 0.02, 0.02, 0.07, -0.15, 0.18, 'wh', 0));
      mz = 0.94; my = 0.04; mount = { rail: [0.115, 0.08], front: [0.126, 0.84], under: [-0.06, 0.55], optic: 'iron' }; eject = [-0.08, 0.02, 0.15]; break;
    }
    case 'scatter': { // Scatter Cannon: thick double barrel, moving pump, shell holder
      p(B(0.17, 0.19, 0.46, 0, 0.02, 0.06, 'gm', 0.04), B(0.176, 0.06, 0.24, 0, -0.02, 0.0, 'pt', 0.02), ...vents(3, 0.178, 0.06, 0.12, 0.05));
      p(C(0.046, 0.52, -0.047, 0.05, 0.52, 'st', 10), C(0.046, 0.52, 0.047, 0.05, 0.52, 'st', 10));
      p(C(0.054, 0.05, -0.047, 0.05, 0.76, 'dk', 10), C(0.054, 0.05, 0.047, 0.05, 0.76, 'dk', 10), B(0.19, 0.05, 0.07, 0, 0.05, 0.66, 'gm', 0.01));
      p(B(0.12, 0.016, 0.36, 0, 0.1, 0.5, 'dk', 0.004)); for (let i = 0; i < 6; i++) p(B(0.124, 0.018, 0.02, 0, 0.1, 0.36 + i * 0.055, 'gm', 0)); // heat shield
      p(C(0.04, 0.4, 0, -0.07, 0.4, 'gm', 10), C(0.055, 0.1, 0, -0.11, 0.17, 'br', 10));
      p(B(0.07, 0.16, 0.08, 0, -0.12, -0.05, 'rb', 0.02, -0.3), B(0.014, 0.014, 0.12, 0, -0.07, 0.03, 'gm', 0.004));
      p(B(0.1, 0.16, 0.3, 0, -0.01, -0.3, 'gm', 0.04), B(0.106, 0.17, 0.03, 0, -0.01, -0.45, 'rb', 0.01));
      p(B(0.012, 0.09, 0.2, -0.092, 0.0, 0.0, 'dk', 0.004)); for (let i = 0; i < 4; i++) p(CY(0.018, 0.07, -0.106, 0.0, -0.06 + i * 0.042, 'br', 8));
      p(...screws(0.17, [[0.08, -0.1], [0.08, 0.22], [-0.05, 0.22]]));
      anim.push({ name: 'pump', parts: [B(0.16, 0.1, 0.18, 0, -0.06, 0.44, 'rb', 0.03), ...[0, 1, 2, 3].map((i) => B(0.166, 0.012, 0.014, 0, -0.06, 0.38 + i * 0.04, 'dk', 0))] });
      g(B(0.01, 0.018, 0.14, 0.087, -0.02, 0.06, 'wh', 0), B(0.01, 0.018, 0.14, -0.087, -0.02, 0.06, 'wh', 0));
      mz = 0.8; my = 0.05; mount = { rail: [0.115, 0.12], front: [0.109, 0.72], under: [-0.12, 0.3], optic: 'iron' }; eject = [0.09, 0.03, 0.1]; shell = 'shell'; break;
    }
    case 'dmr': { // Volt Marksman: slim long rifle, mid scope with lens glint, coil glow
      p(B(0.09, 0.14, 0.5, 0, 0.02, 0.1, 'gm', 0.03), B(0.094, 0.04, 0.26, 0, 0.0, 0.08, 'pt', 0.012), ...vents(4, 0.096, 0.05, 0.22, 0.04));
      p(B(0.085, 0.1, 0.42, 0, 0.02, 0.56, 'dk', 0.03), C(0.024, 0.25, 0, 0.03, 0.88, 'st'), C(0.034, 0.1, 0, 0.03, 1.04, 'dk', 8), ...rings(3, 0.037, 1.0, 1.08, 0.03, 'gm', 0.012));
      p(B(0.06, 0.13, 0.08, 0, -0.1, 0.17, 'dk', 0.02, 0.1), B(0.06, 0.15, 0.07, 0, -0.1, -0.05, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.11, 0, -0.06, 0.04, 'gm', 0.004));
      p(B(0.07, 0.15, 0.3, 0, -0.01, -0.3, 'gm', 0.03), B(0.08, 0.04, 0.1, 0, 0.09, -0.28, 'pt', 0.015), B(0.076, 0.16, 0.025, 0, -0.01, -0.45, 'rb', 0.008));
      p(B(0.014, 0.014, 0.2, 0.03, -0.04, 0.6, 'st', 0.004), B(0.014, 0.014, 0.2, -0.03, -0.04, 0.6, 'st', 0.004), ...screws(0.09, [[0.06, -0.1], [0.06, 0.3], [-0.03, 0.3]]));
      p(cable([[0.045, -0.04, 0.25], [0.06, 0.0, 0.38], [0.046, 0.03, 0.46]]));
      anim.push({ name: 'mag', parts: [B(0.055, 0.12, 0.075, 0, -0.1, 0.17, 'gm', 0.015, 0.1)] });
      g(...[0, 1, 2, 3].map((i) => C(0.05, 0.016, 0, 0.02, 0.42 + i * 0.09, 'wh', 8)));
      mz = 1.1; my = 0.03; mount = { rail: [0.09, 0.12], front: [0.07, 0.74], under: [-0.03, 0.62], optic: 'x3' }; eject = [0.05, 0.06, 0.12]; break;
    }
    case 'rail': { // Rail Lance: twin rails charged by a blue arc, big scope, vents steam after a shot
      p(B(0.1, 0.15, 0.5, 0, 0.0, 0.05, 'gm', 0.03), B(0.104, 0.06, 0.3, 0, -0.02, 0.0, 'pt', 0.015));
      p(B(0.05, 0.035, 0.95, 0, 0.075, 0.72, 'st', 0.012), B(0.05, 0.035, 0.95, 0, -0.035, 0.72, 'st', 0.012));
      p(B(0.056, 0.012, 0.9, 0, 0.096, 0.72, 'pt', 0.004), B(0.056, 0.012, 0.9, 0, -0.056, 0.72, 'pt', 0.004));
      for (let i = 0; i < 5; i++) p(B(0.09, 0.15, 0.03, 0, 0.02, 0.36 + i * 0.18, 'dk', 0.008), ...screws(0.09, [[0.07, 0.36 + i * 0.18]]));
      p(B(0.06, 0.15, 0.07, 0, -0.1, -0.06, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.07, 0.02, 'gm', 0.004));
      p(B(0.08, 0.16, 0.32, 0, 0.0, -0.33, 'gm', 0.03), B(0.09, 0.05, 0.1, 0, 0.1, -0.33, 'pt', 0.02), B(0.086, 0.17, 0.03, 0, 0.0, -0.5, 'rb', 0.01));
      p(B(0.03, 0.03, 0.06, 0, 0.02, 1.2, 'dk', 0.008), ...vents(4, 0.106, 0.05, -0.12, 0.04));
      p(cable([[0.05, -0.08, 0.1], [0.07, -0.05, 0.3], [0.04, 0.0, 0.42]]), cable([[-0.05, -0.08, 0.1], [-0.07, -0.05, 0.3], [-0.04, 0.0, 0.42]]));
      anim.push({ name: 'mag', parts: [B(0.06, 0.12, 0.09, 0, -0.1, 0.12, 'dk', 0.02)] });
      anim.push({ name: 'arc', glow: true, parts: [0, 1, 2, 3, 4, 5].map((i) => B(0.008, 0.1, 0.008, (i % 2 ? 0.006 : -0.006), 0.02, 0.4 + i * 0.13, 'wh', 0, 0, (i % 2 ? 0.4 : -0.4))) });
      g(B(0.026, 0.04, 0.9, 0, 0.02, 0.72, 'wh', 0), B(0.064, 0.04, 0.02, 0, -0.08, 0.17, 'wh', 0));
      mz = 1.24; my = 0.02; mount = { rail: [0.102, 0.08], front: [0.102, 1.0], under: [-0.06, 0.5], optic: 'x8' }; eject = [0.06, 0.0, 0.1]; shell = 'cell'; break;
    }
    // ---------- real-world style guns (models follow the real silhouettes) ----------
    case 'ak47': { // AK-47: stamped receiver, wood furniture, curved magazine, slant brake
      p(B(0.07, 0.11, 0.42, 0, 0.02, 0.12, 'bk', 0.01), B(0.066, 0.03, 0.36, 0, 0.08, 0.11, 'bk', 0.015));
      p(B(0.074, 0.03, 0.05, 0, 0.07, 0.35, 'bk', 0.006)); // rear sight block
      p(B(0.08, 0.07, 0.26, 0, 0.0, 0.47, 'wd', 0.02), B(0.06, 0.04, 0.22, 0, 0.07, 0.46, 'wd', 0.015), ...vents(3, 0.084, 0.01, 0.4, 0.06, 0.01, 'bk'));
      p(C(0.016, 0.16, 0, 0.075, 0.64, 'bk'), B(0.04, 0.05, 0.05, 0, 0.055, 0.73, 'bk', 0.008));
      p(C(0.014, 0.44, 0, 0.03, 0.8, 'bk'), B(0.036, 0.05, 0.04, 0, 0.055, 0.92, 'bk', 0.006), C(0.021, 0.07, 0, 0.03, 1.03, 'bk', 8));
      p(B(0.045, 0.13, 0.06, 0, -0.1, -0.04, 'pl', 0.015, -0.3), B(0.012, 0.012, 0.12, 0, -0.05, 0.04, 'bk', 0.004));
      p(B(0.05, 0.1, 0.34, 0, -0.03, -0.27, 'wd', 0.02, 0.12), B(0.056, 0.13, 0.025, 0, -0.06, -0.44, 'bk', 0.008));
      p(B(0.03, 0.016, 0.025, 0.045, 0.05, 0.27, 'st', 0.004), B(0.004, 0.03, 0.12, 0.037, 0.035, 0.12, 'st', 0), ...screws(0.07, [[0.0, 0.0], [0.0, 0.3]]));
      anim.push({ name: 'mag', parts: [B(0.05, 0.09, 0.08, 0, -0.075, 0.2, 'bk', 0.01, 0.15), B(0.05, 0.09, 0.08, 0, -0.155, 0.235, 'bk', 0.01, 0.45), B(0.05, 0.08, 0.075, 0, -0.225, 0.29, 'bk', 0.01, 0.75)] });
      mz = 1.07; my = 0.03; mount = { rail: [0.095, 0.16], front: [0.08, 0.92], under: [-0.035, 0.47], optic: 'iron' }; eject = [0.05, 0.06, 0.2]; break;
    }
    case 'm4': { // M4A1: flat-top upper with rail, quad-rail handguard, collapsible stock
      p(B(0.06, 0.07, 0.3, 0, 0.045, 0.1, 'bk', 0.01), B(0.056, 0.07, 0.22, 0, -0.02, 0.06, 'bk', 0.01));
      p(B(0.03, 0.012, 0.6, 0, 0.086, 0.27, 'bk', 0)); for (let i = 0; i < 14; i++) p(B(0.034, 0.006, 0.012, 0, 0.095, -0.01 + i * 0.044, 'bk', 0));
      p(B(0.066, 0.07, 0.3, 0, 0.045, 0.42, 'pl', 0.015), ...vents(5, 0.07, 0.045, 0.32, 0.045, 0.012, 'dk'));
      p(C(0.012, 0.3, 0, 0.045, 0.7, 'bk'), B(0.03, 0.05, 0.025, 0, 0.075, 0.62, 'bk', 0.004), C(0.018, 0.05, 0, 0.045, 0.87, 'bk', 6));
      p(B(0.04, 0.12, 0.055, 0, -0.1, -0.03, 'pl', 0.015, -0.35), B(0.012, 0.012, 0.11, 0, -0.06, 0.05, 'bk', 0.004));
      p(C(0.02, 0.18, 0, 0.03, -0.17, 'bk'), B(0.05, 0.08, 0.16, 0, 0.0, -0.3, 'pl', 0.015), B(0.052, 0.12, 0.03, 0, -0.01, -0.39, 'pl', 0.01));
      p(B(0.04, 0.012, 0.03, 0, 0.075, -0.06, 'bk', 0.004), CX(0.012, 0.03, 0.04, 0.05, 0.0, 'st'), B(0.004, 0.03, 0.08, 0.031, 0.045, 0.12, 'dk', 0));
      anim.push({ name: 'mag', parts: [B(0.035, 0.17, 0.07, 0, -0.12, 0.13, 'bk', 0.008, 0.12)] });
      mz = 0.9; my = 0.045; mount = { rail: [0.098, 0.12], front: [0.1, 0.62], under: [0.0, 0.45], optic: 'dot' }; eject = [0.04, 0.05, 0.12]; break;
    }
    case 'mp5': { // MP5: slim receiver, rounded handguard, curved magazine, hooded front post, sliding stock
      p(B(0.06, 0.09, 0.36, 0, 0.03, 0.14, 'bk', 0.02), B(0.07, 0.07, 0.16, 0, 0.0, 0.4, 'pl', 0.03));
      p(C(0.015, 0.22, 0, 0.065, 0.42, 'bk'), CX(0.008, 0.05, 0.03, 0.065, 0.5, 'st'));
      p(C(0.013, 0.1, 0, 0.03, 0.53, 'bk'), B(0.035, 0.05, 0.03, 0, 0.06, 0.5, 'bk', 0.006));
      p(B(0.045, 0.12, 0.06, 0, -0.09, -0.03, 'pl', 0.02, -0.25), B(0.05, 0.04, 0.14, 0, -0.03, 0.0, 'pl', 0.01));
      p(B(0.008, 0.008, 0.24, 0.025, 0.02, -0.2, 'bk', 0), B(0.008, 0.008, 0.24, -0.025, 0.02, -0.2, 'bk', 0), B(0.06, 0.1, 0.02, 0, 0.0, -0.33, 'bk', 0.006));
      anim.push({ name: 'mag', parts: [B(0.03, 0.09, 0.05, 0, -0.06, 0.24, 'bk', 0.006, 0.2), B(0.03, 0.09, 0.05, 0, -0.14, 0.27, 'bk', 0.006, 0.45)] });
      mz = 0.6; my = 0.03; mount = { rail: [0.076, 0.06], front: [0.085, 0.5], under: [-0.035, 0.4], optic: 'iron' }; eject = [0.04, 0.05, 0.12]; break;
    }
    case 'm249': { // M249: belt-fed light machine gun, box magazine, bipod
      p(B(0.1, 0.13, 0.44, 0, 0.03, 0.1, 'bk', 0.015), B(0.098, 0.03, 0.2, 0, 0.105, 0.12, 'bk', 0.01));
      p(B(0.08, 0.06, 0.18, 0, 0.03, 0.42, 'pl', 0.015), C(0.017, 0.5, 0, 0.03, 0.68, 'bk'), C(0.014, 0.36, 0, -0.02, 0.62, 'bk'));
      p(B(0.02, 0.06, 0.02, 0, 0.065, 0.82, 'bk', 0.004), C(0.022, 0.06, 0, 0.03, 0.95, 'bk', 6), B(0.02, 0.05, 0.12, 0.045, 0.08, 0.52, 'bk', 0.006));
      p(B(0.012, 0.012, 0.26, 0.02, -0.03, 0.74, 'bk', 0.004), B(0.012, 0.012, 0.26, -0.02, -0.03, 0.74, 'bk', 0.004));
      p(B(0.05, 0.13, 0.07, 0, -0.1, -0.06, 'pl', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.06, 0.02, 'bk', 0.004));
      p(B(0.07, 0.1, 0.3, 0, 0.0, -0.3, 'pl', 0.02), B(0.074, 0.13, 0.03, 0, -0.01, -0.45, 'rb', 0.01));
      for (let i = 0; i < 4; i++) p(B(0.03, 0.02, 0.018, -0.06 - i * 0.004, 0.02 - i * 0.02, 0.18, 'br', 0.003));
      anim.push({ name: 'mag', parts: [B(0.08, 0.14, 0.12, -0.01, -0.1, 0.16, 'pl', 0.012)] });
      mz = 0.98; my = 0.03; mount = { rail: [0.12, 0.08], front: [0.095, 0.82], under: [-0.04, 0.42], optic: 'iron' }; eject = [0.06, 0.0, 0.16]; break;
    }
    case 'm870': { // M870: pump-action shotgun, tube magazine, wood stock and pump
      p(B(0.06, 0.09, 0.24, 0, 0.03, 0.06, 'bk', 0.012), C(0.017, 0.56, 0, 0.06, 0.46, 'bk', 10), C(0.016, 0.44, 0, 0.015, 0.42, 'bk', 10));
      p(B(0.05, 0.11, 0.34, 0, -0.03, -0.26, 'wd', 0.02, 0.12), B(0.054, 0.14, 0.03, 0, -0.06, -0.43, 'rb', 0.01), B(0.045, 0.1, 0.08, 0, -0.06, -0.06, 'wd', 0.02, -0.4));
      p(B(0.012, 0.012, 0.11, 0, -0.035, 0.03, 'bk', 0.004), B(0.004, 0.04, 0.08, 0.031, 0.03, 0.08, 'dk', 0));
      anim.push({ name: 'pump', parts: [B(0.06, 0.055, 0.16, 0, 0.015, 0.36, 'wd', 0.02), ...[0, 1, 2, 3, 4].map((i) => B(0.064, 0.006, 0.01, 0, 0.015, 0.3 + i * 0.03, 'dk', 0))] });
      mz = 0.76; my = 0.06; mount = { rail: [0.077, 0.06], front: [0.078, 0.72], under: [-0.02, 0.6], optic: 'iron' }; eject = [0.04, 0.04, 0.08]; shell = 'shell'; break;
    }
    case 'svd': { // SVD: long marksman rifle, skeleton wood stock, side-mounted 4x scope
      p(B(0.06, 0.09, 0.36, 0, 0.03, 0.12, 'bk', 0.012), B(0.07, 0.075, 0.3, 0, 0.02, 0.45, 'wd', 0.02), ...vents(3, 0.074, 0.03, 0.38, 0.06, 0.012, 'bk'));
      p(C(0.012, 0.48, 0, 0.03, 0.82, 'bk'), B(0.025, 0.05, 0.03, 0, 0.055, 0.96, 'bk', 0.005), C(0.017, 0.07, 0, 0.03, 1.09, 'bk', 6));
      p(B(0.04, 0.03, 0.32, 0, 0.06, -0.26, 'wd', 0.01), B(0.04, 0.03, 0.3, 0, -0.09, -0.26, 'wd', 0.01, 0.1), B(0.045, 0.17, 0.04, 0, -0.02, -0.42, 'wd', 0.01), B(0.04, 0.12, 0.04, 0, -0.03, -0.12, 'wd', 0.01), B(0.042, 0.03, 0.12, 0, 0.09, -0.28, 'pl', 0.008));
      p(B(0.012, 0.012, 0.11, 0, -0.045, 0.05, 'bk', 0.004), B(0.03, 0.016, 0.025, 0.04, 0.05, 0.24, 'st', 0.004));
      anim.push({ name: 'mag', parts: [B(0.045, 0.13, 0.07, 0, -0.08, 0.22, 'bk', 0.008, 0.12)] });
      mz = 1.13; my = 0.03; mount = { rail: [0.078, 0.12], front: [0.08, 0.96], under: [-0.02, 0.45], optic: 'x3' }; eject = [0.04, 0.05, 0.18]; break;
    }
    case 'm24': { // M24: bolt-action sniper rifle, one-piece stock, scope rings
      p(B(0.07, 0.09, 0.7, 0, -0.02, 0.05, 'dk', 0.025), B(0.07, 0.15, 0.2, 0, -0.04, -0.38, 'dk', 0.025), B(0.05, 0.1, 0.08, 0, -0.09, -0.05, 'dk', 0.02, -0.4), B(0.072, 0.16, 0.025, 0, -0.04, -0.49, 'rb', 0.01));
      p(C(0.025, 0.26, 0, 0.045, 0.06, 'bk', 10), C(0.014, 0.62, 0, 0.045, 0.7, 'bk'), C(0.018, 0.04, 0, 0.045, 1.0, 'bk', 8));
      p(CX(0.008, 0.06, 0.04, 0.05, -0.02, 'st'), B(0.022, 0.022, 0.022, 0.075, 0.04, -0.02, 'st', 0.01), B(0.012, 0.012, 0.1, 0, -0.07, 0.03, 'bk', 0.004));
      anim.push({ name: 'mag', parts: [B(0.04, 0.03, 0.08, 0, -0.075, 0.1, 'bk', 0.006)] });
      mz = 1.03; my = 0.045; mount = { rail: [0.072, 0.06], front: [0.06, 0.96], under: [-0.07, 0.32], optic: 'x8' }; eject = [0.03, 0.06, 0.05]; break;
    }
    // ---------- pistols (secondary) ----------
    case 'm1911': { // M1911: single-stack .45, wood grips, exposed hammer
      p(B(0.032, 0.036, 0.21, 0, 0.045, 0.07, 'bk', 0.005), ...vents(5, 0.034, 0.045, -0.02, 0.012, 0.03, 'dk'), B(0.03, 0.026, 0.17, 0, 0.014, 0.075, 'bk', 0.004));
      p(B(0.036, 0.12, 0.052, 0, -0.05, -0.012, 'wd', 0.008, -0.2), B(0.03, 0.12, 0.05, 0, -0.05, -0.016, 'bk', 0.006, -0.2), C(0.01, 0.012, 0, 0.045, 0.18, 'st', 8));
      p(B(0.008, 0.008, 0.055, 0, -0.008, 0.052, 'bk', 0.003), B(0.008, 0.02, 0.012, 0, 0.068, -0.042, 'st', 0.002), B(0.003, 0.012, 0.03, 0.018, 0.03, 0.02, 'st', 0));
      anim.push({ name: 'mag', parts: [B(0.024, 0.02, 0.04, 0, -0.112, -0.036, 'bk', 0.004, -0.2)] });
      mz = 0.19; my = 0.045; mount = { rail: [0.072, 0.03], front: [0.063, 0.165], under: [0.002, 0.12], optic: 'iron', small: true }; // rear sight raised above the hammer eject = [0.02, 0.06, 0.06]; break;
    }
    case 'm9': { // M9: open-top slide with the barrel showing, big polymer grip
      p(B(0.032, 0.03, 0.21, 0, 0.05, 0.07, 'bk', 0.005), B(0.026, 0.014, 0.08, 0, 0.068, 0.13, 'bk', 0.003), C(0.011, 0.07, 0, 0.055, 0.14, 'st', 10), ...vents(4, 0.034, 0.05, -0.02, 0.012, 0.024, 'dk'));
      p(B(0.03, 0.028, 0.17, 0, 0.022, 0.075, 'bk', 0.004), B(0.038, 0.125, 0.056, 0, -0.045, -0.012, 'pl', 0.012, -0.2), B(0.008, 0.008, 0.055, 0, -0.004, 0.052, 'bk', 0.003));
      p(B(0.012, 0.012, 0.012, 0.018, 0.058, -0.02, 'st', 0.003), B(0.01, 0.018, 0.012, 0, 0.07, -0.04, 'bk', 0.002));
      anim.push({ name: 'mag', parts: [B(0.026, 0.02, 0.044, 0, -0.112, -0.036, 'bk', 0.004, -0.2)] });
      mz = 0.18; my = 0.055; mount = { rail: [0.07, 0.03], front: [0.075, 0.165], under: [0.006, 0.12], optic: 'iron', small: true }; eject = [0.02, 0.06, 0.06]; break;
    }
    case 'm93r': { // M93R: burst machine pistol, front fold-down grip, long magazine
      p(B(0.032, 0.032, 0.24, 0, 0.05, 0.08, 'bk', 0.005), C(0.011, 0.05, 0, 0.055, 0.2, 'st', 10), C(0.016, 0.04, 0, 0.055, 0.225, 'bk', 8), ...vents(4, 0.034, 0.05, -0.02, 0.012, 0.024, 'dk'));
      p(B(0.03, 0.028, 0.2, 0, 0.022, 0.085, 'bk', 0.004), B(0.038, 0.125, 0.056, 0, -0.045, -0.012, 'pl', 0.012, -0.2), B(0.008, 0.008, 0.055, 0, -0.004, 0.052, 'bk', 0.003));
      p(B(0.026, 0.07, 0.03, 0, -0.03, 0.15, 'bk', 0.006, 0.2), B(0.03, 0.03, 0.035, 0, 0.0, 0.15, 'bk', 0.005));
      anim.push({ name: 'mag', parts: [B(0.026, 0.09, 0.044, 0, -0.145, -0.044, 'bk', 0.004, -0.2)] });
      mz = 0.25; my = 0.055; mount = { rail: [0.067, 0.03], front: [0.075, 0.19], under: [0.006, 0.12], optic: 'iron', small: true }; eject = [0.02, 0.06, 0.06]; break;
    }
    case 'revolver': { // .357 revolver: stainless frame, fluted cylinder, full underlug, wood grips
      p(B(0.03, 0.05, 0.09, 0, 0.03, 0.0, 'st', 0.006), B(0.02, 0.012, 0.11, 0, 0.058, 0.04, 'st', 0.003), C(0.011, 0.17, 0, 0.045, 0.15, 'st', 10), B(0.016, 0.022, 0.16, 0, 0.026, 0.15, 'st', 0.004));
      const cyl = new THREE.CylinderGeometry(0.027, 0.027, 0.05, 6); cyl.rotateX(Math.PI / 2); cyl.translate(0, 0.032, 0.025); p(finish(cyl, 'st'));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; p(B(0.006, 0.006, 0.052, Math.cos(a) * 0.027, 0.032 + Math.sin(a) * 0.027, 0.025, 'dk', 0)); }
      p(B(0.034, 0.11, 0.048, 0, -0.045, -0.05, 'wd', 0.012, -0.35), B(0.01, 0.022, 0.014, 0, 0.062, -0.045, 'st', 0.002), B(0.008, 0.008, 0.05, 0, -0.008, 0.02, 'st', 0.003));
      mz = 0.235; my = 0.045; mount = { rail: [0.064, 0.03], front: [0.058, 0.215], under: [0.012, 0.15], optic: 'iron', small: true }; eject = [0, 0, 0]; shell = 'none'; break;
    }
    case 'magnum': { // .50 hand cannon: big stainless slide, triangular barrel, ribbed top
      p(B(0.04, 0.046, 0.27, 0, 0.05, 0.09, 'st', 0.006), B(0.012, 0.01, 0.26, 0, 0.078, 0.09, 'st', 0.002), ...vents(5, 0.042, 0.05, -0.03, 0.012, 0.03, 'gm'));
      p(B(0.036, 0.03, 0.2, 0, 0.018, 0.08, 'gm', 0.004), B(0.042, 0.13, 0.06, 0, -0.05, -0.02, 'pl', 0.012, -0.2), B(0.009, 0.009, 0.06, 0, -0.008, 0.055, 'gm', 0.003));
      p(C(0.014, 0.012, 0, 0.05, 0.228, 'dk', 3), B(0.01, 0.024, 0.014, 0, 0.074, -0.05, 'gm', 0.002));
      anim.push({ name: 'mag', parts: [B(0.03, 0.02, 0.048, 0, -0.12, -0.046, 'gm', 0.004, -0.2)] });
      mz = 0.24; my = 0.05; mount = { rail: [0.083, 0.03], front: [0.083, 0.21], under: [0.003, 0.14], optic: 'iron', small: true }; eject = [0.024, 0.07, 0.07]; break;
    }
    case 'rocket': { // Rocket launcher: tube with sight flap and a visible warhead
      p(C(0.075, 1.0, 0, 0.06, 0.2, 'gm', 12), C(0.082, 0.06, 0, 0.06, -0.28, 'dk', 12, 0.095), C(0.08, 0.05, 0, 0.06, 0.68, 'dk', 12));
      p(C(0.078, 0.05, 0, 0.06, 0.05, 'pt', 12), C(0.078, 0.05, 0, 0.06, 0.45, 'pt', 12));
      p(B(0.06, 0.15, 0.07, 0, -0.08, 0.02, 'rb', 0.02, -0.25), B(0.06, 0.13, 0.06, 0, -0.07, 0.3, 'rb', 0.02, 0.2), B(0.012, 0.012, 0.1, 0, -0.03, 0.08, 'gm', 0.004));
      p(B(0.012, 0.06, 0.03, 0.02, 0.15, -0.05, 'dk', 0.003), B(0.012, 0.06, 0.03, -0.02, 0.15, -0.05, 'dk', 0.003), B(0.05, 0.07, 0.008, -0.1, 0.1, 0.25, 'dk', 0.002), B(0.03, 0.04, 0.14, -0.08, 0.09, 0.2, 'gm', 0.006));
      p(B(0.02, 0.04, 0.02, 0, 0.142, 0.55, 'dk', 0.004), ...rings(3, 0.079, -0.2, 0.6, 0.06, 'st', 0.012), cable([[0.06, -0.02, 0.0], [0.09, 0.02, 0.15], [0.07, 0.06, 0.3]]));
      anim.push({ name: 'warhead', parts: [C(0.05, 0.08, 0, 0.06, 0.72, 'st', 10, 0.05), (() => { const c = new THREE.ConeGeometry(0.05, 0.14, 10); c.rotateX(Math.PI / 2); c.translate(0, 0.06, 0.83); return finish(c, 'pt'); })()] });
      g(B(0.008, 0.008, 0.008, 0, 0.176, 0.55, 'wh', 0), C(0.06, 0.01, 0, 0.06, -0.31, 'wh', 12));
      mz = 0.75; my = 0.06; sight = { y: 0.17, z: -0.05, type: 'launcher' }; shell = 'none'; break; // aimed from the shoulder beside the tube
    }
    case 'grenade': { // Arc grenade: sphere with electric stripes
      const s = new THREE.IcosahedronGeometry(0.06, 1); s.translate(0, 0.05, 0.12); p(finish(s, 'gm'));
      p(CY(0.022, 0.03, 0, 0.115, 0.12, 'st'), T(0.016, 0.004, 0.02, 0.135, 0.12, 'st', 'x'), B(0.012, 0.05, 0.02, 0, 0.1, 0.085, 'pt', 0.003));
      for (let i = 0; i < 3; i++) { const t = new THREE.TorusGeometry(0.0615, 0.004, 4, 20); t.rotateY((i / 3) * Math.PI); t.translate(0, 0.05, 0.12); g(finish(t, 'wh')); }
      mz = 0.12; my = 0.05; sight = { y: 0.05, z: 0.12, type: 'none' }; shell = 'none'; break;
    }
    default: p(B(0.12, 0.16, 0.8, 0, 0, 0.1, 'gm'));
  }
  return { body, glow, glass, anim, muzzleZ: mz, muzzleY: my, sight, eject, shell, mount };
}


// ---------- attachments (optic / muzzle / underbarrel / magazine) ----------
/** adds the chosen attachments to a gun definition (in place); sets the sight the camera aims through */
function addAttachments(d: GunDef, a: Att) {
  const m = d.mount; if (!m) return;
  const P = (...q: Part[]) => d.body.push(...q), G = (...q: Part[]) => d.glow.push(...q);
  const [ry, rz] = m.rail, [fy, fz] = m.front, [uy, uz] = m.under;
  const o = a.o ?? m.optic;
  if (o === 'iron' && m.small) { // pistol: low notch rear sight + front blade with a glowing dot
    const L = ry + 0.012;
    P(B(0.012, 0.014, 0.014, 0.011, ry + 0.007, rz - 0.02, 'bk', 0.002), B(0.012, 0.014, 0.014, -0.011, ry + 0.007, rz - 0.02, 'bk', 0.002), B(0.034, 0.004, 0.014, 0, ry + 0.002, rz - 0.02, 'bk', 0));
    const h = Math.max(0.008, L - fy + 0.002); P(B(0.005, h, 0.012, 0, fy + h / 2, fz, 'bk', 0));
    G(B(0.005, 0.005, 0.003, 0, L - 0.001, fz - 0.007, 'wh', 0), B(0.004, 0.004, 0.003, 0.009, L - 0.002, rz - 0.028, 'wh', 0), B(0.004, 0.004, 0.003, -0.009, L - 0.002, rz - 0.028, 'wh', 0));
    d.sight = { y: L, z: rz - 0.02, type: 'iron' };
  } else if (o === 'dot' && m.small) { // pistol micro dot (open reflex window)
    const c = ry + 0.024;
    P(B(0.03, 0.01, 0.04, 0, ry + 0.005, rz, 'bk', 0.003), B(0.005, 0.026, 0.012, 0.014, c - 0.004, rz + 0.012, 'bk', 0.002), B(0.005, 0.026, 0.012, -0.014, c - 0.004, rz + 0.012, 'bk', 0.002), B(0.033, 0.005, 0.012, 0, c + 0.011, rz + 0.012, 'bk', 0.002));
    d.glass.push(B(0.024, 0.02, 0.002, 0, c, rz + 0.012, 'wh', 0));
    d.sight = { y: c, z: rz, type: 'dot' };
  } else if (o === 'iron') { // rear aperture ring + thin front post with a glowing tip: both on one sight line
    const L = ry + 0.045, rzz = rz - 0.04;
    // ghost ring: a wide hole (about 3x the old one) so the front post and the target stay in view
    P(B(0.06, 0.02, 0.04, 0, ry + 0.01, rzz, 'bk', 0.004), B(0.008, 0.034, 0.03, 0.03, ry + 0.032, rzz, 'bk', 0.002), B(0.008, 0.034, 0.03, -0.03, ry + 0.032, rzz, 'bk', 0.002));
    P(T(0.019, 0.0028, 0, L, rzz, 'bk'), B(0.004, 0.006, 0.006, 0, L - 0.0235, rzz, 'bk', 0));
    const h = Math.max(0.02, L - fy + 0.003);
    P(B(0.044, 0.014, 0.03, 0, fy + 0.007, fz, 'bk', 0.003), B(0.005, h, 0.008, 0, fy + h / 2, fz, 'bk', 0), B(0.005, h * 0.85, 0.02, 0.019, fy + h * 0.42, fz, 'bk', 0), B(0.005, h * 0.85, 0.02, -0.019, fy + h * 0.42, fz, 'bk', 0));
    G(B(0.006, 0.006, 0.004, 0, L + 0.0005, fz - 0.005, 'wh', 0));
    d.sight = { y: L, z: rzz, type: 'iron' };
  } else if (o === 'dot') { // micro red dot: two thin rings, open sides
    const c = ry + 0.04;
    P(B(0.042, 0.014, 0.055, 0, ry + 0.007, rz, 'bk', 0.004), B(0.006, 0.03, 0.05, 0.023, c - 0.014, rz, 'bk', 0.002), B(0.006, 0.03, 0.05, -0.023, c - 0.014, rz, 'bk', 0.002));
    P(T(0.022, 0.0035, 0, c, rz + 0.022, 'bk'), T(0.022, 0.0035, 0, c, rz - 0.022, 'bk'), B(0.014, 0.006, 0.05, 0, c + 0.024, rz, 'bk', 0.002), B(0.012, 0.012, 0.02, 0.028, ry + 0.02, rz - 0.01, 'dk', 0.003));
    d.glass.push(C(0.019, 0.002, 0, c, rz + 0.022, 'wh', 14));
    d.sight = { y: c, z: rz, type: 'dot' };
  } else if (o === 'holo') { // holographic: thin square window on a battery housing
    const c = ry + 0.047;
    P(B(0.05, 0.022, 0.08, 0, ry + 0.011, rz, 'bk', 0.005), B(0.006, 0.05, 0.014, 0.033, c, rz + 0.022, 'bk', 0.002), B(0.006, 0.05, 0.014, -0.033, c, rz + 0.022, 'bk', 0.002), B(0.072, 0.006, 0.014, 0, c + 0.027, rz + 0.022, 'bk', 0.002));
    P(B(0.022, 0.02, 0.035, 0.032, ry + 0.02, rz - 0.025, 'dk', 0.004), B(0.008, 0.008, 0.012, 0.045, ry + 0.02, rz - 0.04, 'st', 0.002));
    d.glass.push(B(0.06, 0.046, 0.002, 0, c, rz + 0.022, 'wh', 0));
    d.sight = { y: c, z: rz, type: 'holo' };
  } else { // magnified scope: 3x compact prism, 8x long sniper scope (the scope overlay takes over when fully aimed)
    const big = o === 'x8', c = ry + (big ? 0.055 : 0.045), r = big ? 0.026 : 0.024, len = big ? 0.3 : 0.14;
    P(C(r, len, 0, c, rz, 'bk', 12), C(r, big ? 0.08 : 0.035, 0, c, rz + len / 2 + (big ? 0.04 : 0.015), 'bk', 12, big ? 0.04 : 0.03), C(big ? 0.032 : 0.027, big ? 0.06 : 0.03, 0, c, rz - len / 2 - (big ? 0.025 : 0.01), 'bk', 12));
    const ringH = c - ry; for (const dz of [-len * 0.3, len * 0.3]) P(B(0.028, ringH, 0.022, 0, ry + ringH / 2, rz + dz, 'bk', 0.003), T(r + 0.003, 0.004, 0, c, rz + dz, 'bk'));
    P(CY(big ? 0.013 : 0.01, 0.024, 0, c + r + 0.008, rz, 'gm'), CX(big ? 0.013 : 0.01, 0.024, r + 0.008, c, rz, 'gm'));
    const fz2 = rz + len / 2 + (big ? 0.08 : 0.033);
    d.glass.push(C(big ? 0.037 : 0.027, 0.002, 0, c, fz2, 'wh', 14));
    d.anim.push({ name: 'glint', glow: true, parts: [C(big ? 0.03 : 0.022, 0.002, 0, c, fz2 + 0.002, 'wh', 14)] });
    d.sight = { y: c, z: rz - len / 2, type: big ? 'scope' : 'scope2' };
  }
  const mz = d.muzzleZ, my = d.muzzleY;
  if (a.m === 'sup') { P(C(0.028, 0.24, 0, my, mz + 0.12, 'bk', 12), ...rings(2, 0.03, mz + 0.03, mz + 0.21, my, 'dk', 0.012)); d.muzzleZ = mz + 0.245; }
  else if (a.m === 'comp') { P(B(0.042, 0.042, 0.075, 0, my, mz + 0.035, 'bk', 0.008)); for (let i = 0; i < 3; i++) P(B(0.048, 0.008, 0.01, 0, my + 0.014, mz + 0.015 + i * 0.022, 'dk', 0)); d.muzzleZ = mz + 0.075; }
  if (a.u === 'vg') P(B(0.032, 0.11, 0.036, 0, uy - 0.06, uz, 'pl', 0.012), B(0.038, 0.016, 0.05, 0, uy - 0.006, uz, 'bk', 0.004));
  else if (a.u === 'ag') P(B(0.03, 0.04, 0.12, 0, uy - 0.022, uz, 'pl', 0.012, -0.35), B(0.036, 0.014, 0.08, 0, uy - 0.004, uz, 'bk', 0.004));
  else if (a.u === 'laser') { P(B(0.03, 0.032, 0.075, 0, uy - 0.02, uz, 'bk', 0.006)); G(B(0.012, 0.012, 0.004, 0.006, uy - 0.02, uz + 0.038, 'wh', 0)); }
  const mag = d.anim.find((q) => q.name === 'mag');
  if (mag && a.g === 'ext') { // longer magazine: stretch downward from its top
    const top = Math.max(...mag.parts.map((q) => { q.computeBoundingBox(); return q.boundingBox!.max.y; }));
    mag.parts = mag.parts.map((q) => { const c = q.clone() as Part; c.mat = q.mat; c.translate(0, -top, 0); c.scale(1.04, 1.45, 1.04); c.translate(0, top, 0); return c; });
  } else if (mag && a.g === 'fast') { // fast mag: coloured pull loop under the magazine
    let lo = 1e9, lz = 0; for (const q of mag.parts) { q.computeBoundingBox(); const b = q.boundingBox!; if (b.min.y < lo) { lo = b.min.y; lz = (b.min.z + b.max.z) / 2; } }
    mag.parts = [...mag.parts, B(0.04, 0.02, 0.05, 0, lo - 0.006, lz, 'pt', 0.006)];
  }
}

// ---------- materials ----------
function bake(parts: Part[], accent: THREE.Color): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const n = p.attributes.position.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 2);
    const [hex, me, ro] = MAT[p.mat ?? 'gm']; if (p.mat === 'pt') c.copy(accent); else c.set(hex);
    const ao = p.getAttribute('ao'); // Blender models: soft contact shadows in crevices (kept light: the toon ramp does the rest)
    for (let i = 0; i < n; i++) { const k = ao ? 0.45 + 0.55 * Math.min(1, ao.getX(i) * 1.15) : 1; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; mr[i * 2] = me; mr[i * 2 + 1] = ro; }
    const q = p.clone(); q.deleteAttribute('ao'); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('mr', new THREE.BufferAttribute(mr, 2)); out.push(q);
  }
  const m = mergeGeometries(out)!; m.scale(0.74, 1, 1); m.computeBoundingSphere(); return m; // the models are drawn wide, real guns are slim
}
/** Soft rim-lit toy material (same family as the soldiers); shiny parts (mr.x) get a broad soft highlight */
export const gunMat = rimMaterial(0.4, { key: 'gun', extra: (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; varying float vSh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSh = mr.x;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSh;')
    .replace('#include <opaque_fragment>', `{ vec3 Vg = normalize(vViewPosition); vec3 Ng = normalize(normal); float hl = pow(max(0.0, dot(reflect(-Vg, Ng), normalize(vec3(0.3, 0.8, 0.5)))), 10.0);
      outgoingLight += diffuseColor.rgb * hl * vSh * 0.55 + vec3(hl * vSh * 0.12); }
      #include <opaque_fragment>`);
} });
const glassMat = new THREE.MeshBasicMaterial({ color: '#9fe6ff', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
const glowMats = new Map<string, THREE.MeshBasicMaterial>();
/** Energy-cell glow: HDR colour that pulses slowly (shared clock). */
function glowMat(c: string, k = 1.9) {
  const key = c + k; let m = glowMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
    m.onBeforeCompile = (sh) => { sh.uniforms.uTime = shared.uTime; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * (0.82 + 0.18 * sin(uTime * 3.0)), opacity );'); };
    m.customProgramCacheKey = () => 'gunGlow'; glowMats.set(key, m);
  }
  return m;
}

interface Built { def: GunDef; body: THREE.BufferGeometry; glow: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null; anim: { name: string; geo: THREE.BufferGeometry; glow: boolean; pivot?: [number, number, number] }[] }
const cache = new Map<string, Built>();
function built(gk: string, accent: string, low = false) {
  const key = gk + accent + (low ? '|lo' : ''); let b = cache.get(key);
  if (!b) {
    LOWG = low;
    const [id, at] = parseKey(gk); const d = def(id), ac = new THREE.Color(accent); addAttachments(d, at);
    b = {
      def: d, body: bake(d.body, ac), glow: d.glow.length ? bake(d.glow, ac) : null, glass: d.glass.length ? bake(d.glass, ac) : null,
      anim: d.anim.map((a) => { const geo = bake(a.parts, ac); return { name: a.name, geo, glow: !!a.glow, pivot: a.pivot }; }),
    };
    cache.set(key, b); LOWG = false;
  }
  return b;
}
/** number of source parts per gun (for the quality report) */
export function gunPartCount(id: string) { const d = def(id); addAttachments(d, {}); return d.body.length + d.glow.length + d.glass.length + d.anim.reduce((s, a) => s + a.parts.length, 0); }

export interface GunAnimState { dt: number; fire: number; spin: number; leds: number; reload: number; charge: number }
/**
 * A ready-to-use gun group. userData: muzzle (local), sight {y,z,type}, eject (local shell port), shell kind,
 * parts (animated sub-meshes by name, each with its own material for glow parts).
 */
export function buildGun(id: string, glowColor: string, shadow = true, accent = '#3fa9b5') {
  const b = built(id, accent, shadow);
  const grp = new THREE.Group();
  const body = new THREE.Mesh(b.body, gunMat); body.castShadow = shadow; grp.add(body); addOutline(body, shadow ? 0.013 : 0.0045);
  if (b.glow) grp.add(new THREE.Mesh(b.glow, glowMat(glowColor)));
  if (b.glass) grp.add(new THREE.Mesh(b.glass, glassMat));
  const parts: Record<string, THREE.Object3D> = {};
  for (const a of b.anim) {
    const mat = a.glow ? new THREE.MeshBasicMaterial({ color: new THREE.Color(glowColor).multiplyScalar(1.2) }) : gunMat;
    const mesh = new THREE.Mesh(a.geo, mat); mesh.castShadow = shadow && !a.glow;
    const h = new THREE.Group(); if (a.pivot) h.position.set(a.pivot[0], a.pivot[1], a.pivot[2]); h.add(mesh); grp.add(h); parts[a.name] = h;
    (h as any).mat = mat;
  }
  grp.userData.muzzle = new THREE.Vector3(0, b.def.muzzleY, b.def.muzzleZ);
  grp.userData.sight = b.def.sight; grp.userData.mount = b.def.mount;
  grp.userData.eject = new THREE.Vector3(...b.def.eject);
  grp.userData.shell = b.def.shell;
  grp.userData.parts = parts; grp.userData.id = parseKey(id)[0]; grp.userData.key = id; grp.userData.glowColor = new THREE.Color(glowColor); grp.userData.spinA = 0;
  return grp;
}

/** the weapon in a soldier's hands as ONE geometry (magazine, pump and lights included), for the soldiers' weapon batch */
const worldCache = new Map<string, THREE.BufferGeometry>();
export function worldGun(id: string, team: number): THREE.BufferGeometry {
  const k = id + team; let g = worldCache.get(k); if (g) return g;
  const b = built(id, team ? '#a8552f' : '#3f7f9c', true), list: THREE.BufferGeometry[] = [b.body];
  if (b.glow) list.push(lit(b.glow, team));
  for (const a of b.anim) { let q = a.geo.clone(); if (a.pivot) q.translate(...a.pivot); if (a.glow) q = lit(q, team); list.push(q); }
  const m = mergeVertices(mergeGeometries(list.map((q) => { const c = q.clone(); for (const n of Object.keys(c.attributes)) if (!['position', 'normal', 'color', 'mr'].includes(n)) c.deleteAttribute(n); return c; }))!, 1e-3);
  m.computeBoundingSphere(); worldCache.set(k, m); return m;
}
function lit(q: THREE.BufferGeometry, team: number) {
  const g = q.clone(), c = new THREE.Color(team ? '#ffb060' : '#8fe8f5'), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const worldGunMat = gunMat;

const _c = new THREE.Color();
/** Drive the moving parts: coil charge, burst LEDs, barrel spin, pump, magazine swap, lens glint, rail arc. */
export function animateGun(g: THREE.Group, s: GunAnimState) {
  const P = g.userData.parts as Record<string, THREE.Object3D & { mat?: THREE.MeshBasicMaterial }>; if (!P) return;
  const gc = g.userData.glowColor as THREE.Color;
  if (P.coil) P.coil.mat!.color.copy(gc).multiplyScalar(0.6 + s.charge * 3.2);
  for (let i = 0; i < 3; i++) { const l = P['led' + i]; if (l) l.mat!.color.copy(i < s.leds ? _c.copy(gc).multiplyScalar(2.6) : _c.setRGB(0.05, 0.08, 0.09)); }
  if (P.barrels) { g.userData.spinA += s.dt * s.spin * 38; P.barrels.rotation.z = g.userData.spinA; }
  if (P.pump) P.pump.position.z = -Math.sin(Math.min(1, s.fire * 1.4) * Math.PI) * 0.09;
  if (P.mag) { // reload: magazine drops out and slides back in
    const r = s.reload; const out = r < 0 ? 0 : r < 0.45 ? Math.sin((r / 0.45) * Math.PI * 0.5) : r < 0.75 ? 1 : 1 - (r - 0.75) / 0.25;
    P.mag.position.y = -out * 0.18; P.mag.rotation.x = out * 0.35; P.mag.visible = out < 0.98;
  }
  if (P.warhead) P.warhead.visible = s.reload < 0 || s.reload > 0.6;
  if (P.glint) P.glint.mat!.color.copy(gc).multiplyScalar(0.25 + s.charge * 0.8);
  if (P.arc) { P.arc.visible = s.charge > 0.05 && Math.random() < 0.85; P.arc.mat!.color.copy(gc).multiplyScalar(1.5 + s.charge * 3); P.arc.scale.y = 0.6 + Math.random() * 0.6; }
}
