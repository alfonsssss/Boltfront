import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shared } from './gfx';

// Detailed low-poly weapon models (30-60 parts each). Units: metres, origin at the grip, muzzle along +Z, up = +Y.
// All static parts of one gun are merged into ONE PBR mesh: colour + metalness/roughness live in vertex attributes,
// the team accent colour is baked per team. Moving parts (coil, LEDs, barrel cluster, pump, magazine, lens glint,
// rail arc) are small separate meshes animated by animateGun().

export type SightType = 'dot' | 'holo' | 'iron' | 'scope' | 'scope2' | 'none';
type Mat = 'gm' | 'st' | 'dk' | 'rb' | 'pt' | 'br' | 'ln' | 'wh';
const MAT: Record<Mat, [string, number, number]> = { // colour, metalness, roughness
  gm: ['#4d565f', 0.65, 0.38], st: ['#c3cbd2', 0.9, 0.24], dk: ['#2b3035', 0.4, 0.55], rb: ['#26272a', 0.0, 0.9],
  pt: ['#ffffff', 0.25, 0.42], br: ['#c99a48', 0.9, 0.3], ln: ['#0b2433', 0.3, 0.06], wh: ['#d9dde0', 0.1, 0.5],
};
type Part = THREE.BufferGeometry & { mat?: Mat };

function finish(g: THREE.BufferGeometry, mat: Mat): Part {
  const n0 = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n0.attributes)) if (k !== 'position' && k !== 'normal') n0.deleteAttribute(k);
  (n0 as Part).mat = mat; return n0 as Part;
}
function B(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat = 'gm', r = 0.012, rx = 0, rz = 0): Part {
  const g = r > 0.002 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.5, h / 2.5, d / 2.5)) : new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
  g.translate(x, y, z); return finish(g, mat);
}
/** cylinder along Z */
function C(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 10, r2 = r): Part {
  const g = new THREE.CylinderGeometry(r2, r, len, seg); g.rotateX(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
/** cylinder along X (screws, pins, knobs) */
function CX(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 8): Part {
  const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
/** vertical cylinder */
function CY(r: number, len: number, x: number, y: number, z: number, mat: Mat = 'st', seg = 8): Part {
  const g = new THREE.CylinderGeometry(r, r, len, seg); g.translate(x, y, z); return finish(g, mat);
}
function T(r: number, tube: number, x: number, y: number, z: number, mat: Mat = 'st', axis: 'z' | 'x' = 'z'): Part {
  const g = new THREE.TorusGeometry(r, tube, 6, 14); if (axis === 'x') g.rotateY(Math.PI / 2); g.translate(x, y, z); return finish(g, mat);
}
function cable(pts: number[][], r = 0.008, mat: Mat = 'rb'): Part {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return finish(new THREE.TubeGeometry(curve, 12, r, 5, false), mat);
}
/** screw heads on both sides of a body of width w */
function screws(w: number, list: [number, number][], mat: Mat = 'st'): Part[] { const o: Part[] = []; for (const [y, z] of list) { o.push(CX(0.007, w + 0.006, 0, y, z, mat, 6)); } return o; }
/** vent slots: thin dark bars wider than the body so they show on both sides */
function vents(n: number, w: number, y: number, z0: number, dz: number, h = 0.014, mat: Mat = 'dk'): Part[] { const o: Part[] = []; for (let i = 0; i < n; i++) o.push(B(w, h, 0.012, 0, y, z0 + i * dz, mat, 0)); return o; }
function rings(n: number, r: number, z0: number, z1: number, y: number, mat: Mat = 'st', len = 0.022): Part[] {
  const o: Part[] = []; for (let i = 0; i < n; i++) o.push(C(r, len, 0, y, z0 + ((z1 - z0) * i) / Math.max(1, n - 1), mat, 10)); return o;
}

interface AnimPart { name: string; parts: Part[]; glow?: boolean; pivot?: [number, number, number] }
interface GunDef { body: Part[]; glow: Part[]; glass: Part[]; anim: AnimPart[]; muzzleZ: number; muzzleY: number; sight: { y: number; z: number; type: SightType }; eject: [number, number, number]; shell: 'brass' | 'cell' | 'shell' | 'none' }

function def(id: string): GunDef {
  const body: Part[] = [], glow: Part[] = [], glass: Part[] = [], anim: AnimPart[] = [];
  let mz = 0.8, my = 0.03; let sight: GunDef['sight'] = { y: 0.15, z: 0.1, type: 'iron' }; let eject: [number, number, number] = [0.06, 0.06, 0.1]; let shell: GunDef['shell'] = 'brass';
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
      p(B(0.06, 0.02, 0.1, 0, 0.13, 0.12, 'dk', 0.006), B(0.012, 0.07, 0.03, 0.028, 0.165, 0.15, 'dk', 0.004), B(0.012, 0.07, 0.03, -0.028, 0.165, 0.15, 'dk', 0.004), B(0.068, 0.012, 0.03, 0, 0.2, 0.15, 'dk', 0.004));
      glass.push(B(0.046, 0.06, 0.004, 0, 0.165, 0.152, 'wh', 0));
      p(B(0.02, 0.02, 0.05, 0.065, 0.06, 0.1, 'st', 0.006), ...screws(0.11, [[0.06, -0.08], [0.06, 0.3], [-0.03, 0.3], [-0.03, -0.08]]));
      p(cable([[0.056, -0.06, 0.24], [0.07, -0.02, 0.4], [0.05, 0.02, 0.6]]));
      anim.push({ name: 'mag', parts: [B(0.07, 0.2, 0.1, 0, -0.13, 0.2, 'dk', 0.02, 0.25), B(0.074, 0.03, 0.104, 0, -0.04, 0.18, 'gm', 0.008, 0.25)] });
      g(B(0.074, 0.05, 0.02, 0, -0.12, 0.255, 'wh', 0.004, 0.25));
      anim.push({ name: 'coil', glow: true, parts: rings(5, 0.034, 0.65, 0.77, 0.03, 'wh', 0.012) });
      mz = 0.99; my = 0.03; sight = { y: 0.165, z: 0.15, type: 'dot' }; eject = [0.06, 0.05, 0.14]; shell = 'cell'; break;
    }
    case 'smg': { // Storm SMG: compact, shrouded short barrel, long straight magazine
      p(B(0.1, 0.14, 0.36, 0, 0.02, 0.1, 'gm', 0.03), B(0.104, 0.03, 0.2, 0, 0.075, 0.12, 'pt', 0.01), ...vents(3, 0.106, 0.0, 0.02, 0.05));
      p(C(0.046, 0.2, 0, 0.03, 0.38, 'dk', 8), ...rings(3, 0.05, 0.31, 0.45, 0.03, 'st'), C(0.022, 0.06, 0, 0.03, 0.51, 'st'), B(0.052, 0.042, 0.06, 0, 0.034, 0.53, 'gm', 0.008));
      for (let i = 0; i < 4; i++) p(B(0.096, 0.012, 0.02, 0, 0.03, 0.33 + i * 0.035, 'gm', 0)); // shroud holes
      p(B(0.06, 0.14, 0.07, 0, -0.1, -0.05, 'rb', 0.02, -0.25), B(0.012, 0.012, 0.11, 0, -0.06, 0.03, 'gm', 0.004));
      p(B(0.02, 0.02, 0.24, 0.04, 0.0, -0.2, 'st', 0.005), B(0.02, 0.02, 0.24, -0.04, 0.0, -0.2, 'st', 0.005), B(0.1, 0.09, 0.03, 0, -0.01, -0.32, 'rb', 0.01));
      p(B(0.06, 0.03, 0.06, 0, 0.105, 0.06, 'dk', 0.01), B(0.014, 0.05, 0.03, 0.022, 0.14, 0.06, 'dk', 0.004), B(0.014, 0.05, 0.03, -0.022, 0.14, 0.06, 'dk', 0.004));
      p(B(0.04, 0.03, 0.04, 0, 0.09, 0.42, 'dk', 0.008), B(0.01, 0.07, 0.012, 0, 0.12, 0.42, 'dk', 0.003));
      p(B(0.018, 0.018, 0.04, -0.06, 0.05, 0.16, 'st', 0.005), CX(0.012, 0.03, 0.06, 0.0, -0.08, 'st'), ...screws(0.1, [[0.05, 0.0], [0.05, 0.22], [-0.03, 0.22]]));
      p(cable([[-0.05, -0.02, 0.2], [-0.06, 0.02, 0.3], [-0.05, 0.03, 0.36]]));
      anim.push({ name: 'mag', parts: [B(0.055, 0.34, 0.07, 0, -0.2, 0.14, 'dk', 0.015), ...[0, 1, 2].map((i) => B(0.058, 0.01, 0.072, 0, -0.1 - i * 0.08, 0.14, 'gm', 0))] });
      g(B(0.012, 0.012, 0.012, 0, 0.155, 0.42, 'wh', 0), B(0.01, 0.16, 0.004, 0.029, -0.2, 0.14, 'wh', 0));
      mz = 0.56; my = 0.03; sight = { y: 0.155, z: 0.06, type: 'iron' }; eject = [0.055, 0.06, 0.12]; break;
    }
    case 'carbine': { // Trident Carbine: burst rifle with holo sight, three burst LEDs and a three-prong muzzle
      p(B(0.1, 0.14, 0.48, 0, 0.02, 0.1, 'gm', 0.03), B(0.104, 0.05, 0.18, 0, 0.0, 0.18, 'pt', 0.015));
      p(B(0.11, 0.12, 0.26, 0, 0.02, 0.44, 'dk', 0.03), ...vents(4, 0.116, 0.04, 0.36, 0.05));
      p(C(0.026, 0.2, 0, 0.03, 0.66, 'st'), B(0.06, 0.06, 0.08, 0, 0.03, 0.79, 'gm', 0.015));
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI / 2; p(B(0.014, 0.014, 0.07, Math.cos(a) * 0.035, 0.03 + Math.sin(a) * 0.035, 0.85, 'st', 0.004)); }
      p(B(0.06, 0.12, 0.06, 0, -0.08, 0.46, 'rb', 0.02, 0.6));
      p(B(0.06, 0.15, 0.07, 0, -0.1, -0.04, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.06, 0.05, 'gm', 0.004));
      p(B(0.07, 0.12, 0.24, 0, 0.0, -0.24, 'gm', 0.03), B(0.076, 0.13, 0.025, 0, 0.0, -0.37, 'rb', 0.008));
      p(B(0.08, 0.02, 0.12, 0, 0.1, 0.13, 'dk', 0.006), B(0.086, 0.014, 0.05, 0, 0.198, 0.15, 'dk', 0.004), B(0.013, 0.09, 0.05, 0.037, 0.155, 0.15, 'dk', 0.004), B(0.013, 0.09, 0.05, -0.037, 0.155, 0.15, 'dk', 0.004));
      glass.push(B(0.062, 0.078, 0.004, 0, 0.154, 0.16, 'wh', 0));
      p(B(0.04, 0.02, 0.3, 0, 0.1, 0.45, 'dk', 0.005), B(0.05, 0.016, 0.026, 0.06, 0.06, 0.05, 'st', 0.004), ...screws(0.1, [[0.06, 0.3], [-0.03, 0.3], [0.06, -0.1]]));
      p(B(0.04, 0.012, 0.06, -0.052, 0.07, 0.06, 'dk', 0.003)); // LED strip housing
      p(cable([[-0.05, -0.04, 0.2], [-0.065, 0.0, 0.32], [-0.055, 0.02, 0.44]]));
      anim.push({ name: 'mag', parts: [B(0.065, 0.1, 0.09, 0, -0.1, 0.18, 'dk', 0.02, 0.15), B(0.065, 0.1, 0.09, 0, -0.18, 0.21, 'dk', 0.02, 0.45), B(0.068, 0.012, 0.094, 0, -0.06, 0.18, 'gm', 0, 0.15)] });
      for (let i = 0; i < 3; i++) anim.push({ name: 'led' + i, glow: true, parts: [B(0.006, 0.012, 0.012, -0.073, 0.07, 0.04 + i * 0.022, 'wh', 0)] });
      g(B(0.012, 0.03, 0.18, 0.056, 0.02, 0.44, 'wh', 0));
      mz = 0.88; my = 0.03; sight = { y: 0.155, z: 0.15, type: 'holo' }; eject = [0.055, 0.05, 0.13]; break;
    }
    case 'lmg': { // Heavy Repeater: rotating six-barrel cluster, drum magazine, carry handle, bipod
      p(B(0.15, 0.19, 0.6, 0, 0.02, 0.1, 'gm', 0.04), B(0.156, 0.08, 0.26, 0, 0.01, 0.08, 'pt', 0.02), ...vents(5, 0.158, 0.06, 0.26, 0.04));
      p(C(0.07, 0.05, 0, 0.04, 0.42, 'dk', 10), C(0.07, 0.04, 0, 0.04, 0.86, 'dk', 10), B(0.09, 0.03, 0.44, 0, 0.11, 0.64, 'dk', 0.008)); // cluster plates + top shroud
      for (let i = 0; i < 4; i++) p(B(0.07, 0.012, 0.03, 0, 0.13, 0.48 + i * 0.1, 'gm', 0));
      p(B(0.04, 0.09, 0.2, 0, 0.17, 0.12, 'dk', 0.015), B(0.04, 0.03, 0.04, 0, 0.13, 0.04, 'dk', 0.01), B(0.04, 0.03, 0.04, 0, 0.13, 0.2, 'dk', 0.01));
      p(B(0.07, 0.16, 0.08, 0, -0.12, -0.08, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.07, 0.0, 'gm', 0.004));
      p(B(0.11, 0.17, 0.3, 0, -0.01, -0.33, 'gm', 0.04), B(0.116, 0.18, 0.03, 0, -0.01, -0.48, 'rb', 0.01));
      p(B(0.02, 0.24, 0.02, 0.05, -0.12, 0.74, 'st', 0.006, 0.4), B(0.02, 0.24, 0.02, -0.05, -0.12, 0.74, 'st', 0.006, 0.4), B(0.12, 0.03, 0.04, 0, -0.02, 0.78, 'gm', 0.008));
      p(B(0.016, 0.16, 0.02, 0, 0.15, 0.86, 'dk', 0.004), B(0.05, 0.02, 0.03, 0, 0.08, 0.86, 'dk', 0.005));
      p(B(0.014, 0.035, 0.025, 0.02, 0.232, 0.06, 'dk', 0.004), B(0.014, 0.035, 0.025, -0.02, 0.232, 0.06, 'dk', 0.004));
      for (let i = 0; i < 5; i++) p(B(0.03, 0.02, 0.018, 0.05 + i * 0.004, -0.05 - i * 0.02, 0.2 + i * 0.012, 'br', 0.003)); // ammo belt links
      p(...screws(0.15, [[0.08, -0.1], [0.08, 0.3], [-0.05, 0.3], [-0.05, -0.1]]), CX(0.02, 0.04, 0.09, 0.05, 0.0, 'st'));
      p(cable([[-0.07, -0.05, 0.25], [-0.09, 0.0, 0.38], [-0.06, 0.04, 0.42]]));
      anim.push({ name: 'mag', parts: [(() => { const d = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14); d.rotateZ(Math.PI / 2); d.translate(0, -0.15, 0.18); return finish(d, 'dk'); })(), CX(0.135, 0.02, 0.045, -0.15, 0.18, 'pt', 14), CX(0.04, 0.1, 0, -0.15, 0.18, 'st', 8)] });
      const barrels: Part[] = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; barrels.push(C(0.016, 0.5, Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.0, 'st', 8)); }
      barrels.push(C(0.012, 0.52, 0, 0, 0, 'dk', 6), C(0.05, 0.02, 0, 0, 0.1, 'gm', 10), C(0.05, 0.02, 0, 0, -0.1, 'gm', 10));
      anim.push({ name: 'barrels', parts: barrels, pivot: [0, 0.04, 0.66] });
      g(B(0.158, 0.03, 0.12, 0, -0.01, 0.33, 'wh', 0), B(0.01, 0.01, 0.01, 0, 0.234, 0.86, 'wh', 0), B(0.02, 0.02, 0.02, 0.07, -0.15, 0.18, 'wh', 0));
      mz = 0.94; my = 0.04; sight = { y: 0.234, z: 0.06, type: 'iron' }; eject = [-0.08, 0.02, 0.15]; break;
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
      p(B(0.016, 0.04, 0.03, 0.026, 0.13, 0.16, 'dk', 0.004), B(0.016, 0.04, 0.03, -0.026, 0.13, 0.16, 'dk', 0.004), B(0.02, 0.03, 0.03, 0, 0.11, 0.72, 'dk', 0.005));
      p(...screws(0.17, [[0.08, -0.1], [0.08, 0.22], [-0.05, 0.22]]));
      anim.push({ name: 'pump', parts: [B(0.16, 0.1, 0.18, 0, -0.06, 0.44, 'rb', 0.03), ...[0, 1, 2, 3].map((i) => B(0.166, 0.012, 0.014, 0, -0.06, 0.38 + i * 0.04, 'dk', 0))] });
      g(B(0.01, 0.018, 0.14, 0.087, -0.02, 0.06, 'wh', 0), B(0.01, 0.018, 0.14, -0.087, -0.02, 0.06, 'wh', 0), B(0.016, 0.016, 0.016, 0, 0.132, 0.72, 'wh', 0));
      mz = 0.8; my = 0.05; sight = { y: 0.132, z: 0.16, type: 'iron' }; eject = [0.09, 0.03, 0.1]; shell = 'shell'; break;
    }
    case 'dmr': { // Volt Marksman: slim long rifle, mid scope with lens glint, coil glow
      p(B(0.09, 0.14, 0.5, 0, 0.02, 0.1, 'gm', 0.03), B(0.094, 0.04, 0.26, 0, 0.0, 0.08, 'pt', 0.012), ...vents(4, 0.096, 0.05, 0.22, 0.04));
      p(B(0.085, 0.1, 0.42, 0, 0.02, 0.56, 'dk', 0.03), C(0.024, 0.25, 0, 0.03, 0.88, 'st'), C(0.034, 0.1, 0, 0.03, 1.04, 'dk', 8), ...rings(3, 0.037, 1.0, 1.08, 0.03, 'gm', 0.012));
      p(C(0.036, 0.3, 0, 0.15, 0.12, 'dk', 12), C(0.046, 0.07, 0, 0.15, 0.3, 'dk', 12), C(0.042, 0.05, 0, 0.15, -0.06, 'dk', 12));
      p(CY(0.016, 0.03, 0, 0.192, 0.12, 'gm'), CX(0.016, 0.03, 0.04, 0.15, 0.12, 'gm'), B(0.03, 0.05, 0.03, 0, 0.1, 0.04, 'st', 0.006), B(0.03, 0.05, 0.03, 0, 0.1, 0.22, 'st', 0.006));
      glass.push(C(0.04, 0.004, 0, 0.15, 0.336, 'wh', 12));
      p(B(0.06, 0.13, 0.08, 0, -0.1, 0.17, 'dk', 0.02, 0.1), B(0.06, 0.15, 0.07, 0, -0.1, -0.05, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.11, 0, -0.06, 0.04, 'gm', 0.004));
      p(B(0.07, 0.15, 0.3, 0, -0.01, -0.3, 'gm', 0.03), B(0.08, 0.04, 0.1, 0, 0.09, -0.28, 'pt', 0.015), B(0.076, 0.16, 0.025, 0, -0.01, -0.45, 'rb', 0.008));
      p(B(0.014, 0.014, 0.2, 0.03, -0.04, 0.6, 'st', 0.004), B(0.014, 0.014, 0.2, -0.03, -0.04, 0.6, 'st', 0.004), ...screws(0.09, [[0.06, -0.1], [0.06, 0.3], [-0.03, 0.3]]));
      p(cable([[0.045, -0.04, 0.25], [0.06, 0.0, 0.38], [0.046, 0.03, 0.46]]));
      anim.push({ name: 'mag', parts: [B(0.055, 0.12, 0.075, 0, -0.1, 0.17, 'gm', 0.015, 0.1)] });
      anim.push({ name: 'glint', glow: true, parts: [C(0.03, 0.003, 0, 0.15, 0.34, 'wh', 12)] });
      g(...[0, 1, 2, 3].map((i) => C(0.05, 0.016, 0, 0.02, 0.42 + i * 0.09, 'wh', 8)));
      mz = 1.1; my = 0.03; sight = { y: 0.15, z: 0.12, type: 'scope2' }; eject = [0.05, 0.06, 0.12]; break;
    }
    case 'rail': { // Rail Lance: twin rails charged by a blue arc, big scope, vents steam after a shot
      p(B(0.1, 0.15, 0.5, 0, 0.0, 0.05, 'gm', 0.03), B(0.104, 0.06, 0.3, 0, -0.02, 0.0, 'pt', 0.015));
      p(B(0.05, 0.035, 0.95, 0, 0.075, 0.72, 'st', 0.012), B(0.05, 0.035, 0.95, 0, -0.035, 0.72, 'st', 0.012));
      p(B(0.056, 0.012, 0.9, 0, 0.096, 0.72, 'pt', 0.004), B(0.056, 0.012, 0.9, 0, -0.056, 0.72, 'pt', 0.004));
      for (let i = 0; i < 5; i++) p(B(0.09, 0.15, 0.03, 0, 0.02, 0.36 + i * 0.18, 'dk', 0.008), ...screws(0.09, [[0.07, 0.36 + i * 0.18]]));
      p(C(0.045, 0.34, 0, 0.18, 0.08, 'dk', 12), C(0.056, 0.07, 0, 0.18, 0.27, 'dk', 12), C(0.05, 0.05, 0, 0.18, -0.1, 'dk', 12), CY(0.018, 0.03, 0, 0.23, 0.08, 'gm'), CX(0.018, 0.03, 0.05, 0.18, 0.08, 'gm'));
      glass.push(C(0.048, 0.004, 0, 0.18, 0.306, 'wh', 12));
      p(B(0.03, 0.06, 0.04, 0, 0.12, 0.0, 'st', 0.01), B(0.03, 0.06, 0.04, 0, 0.12, 0.16, 'st', 0.01));
      p(B(0.06, 0.15, 0.07, 0, -0.1, -0.06, 'rb', 0.02, -0.3), B(0.012, 0.012, 0.12, 0, -0.07, 0.02, 'gm', 0.004));
      p(B(0.08, 0.16, 0.32, 0, 0.0, -0.33, 'gm', 0.03), B(0.09, 0.05, 0.1, 0, 0.1, -0.33, 'pt', 0.02), B(0.086, 0.17, 0.03, 0, 0.0, -0.5, 'rb', 0.01));
      p(B(0.03, 0.03, 0.06, 0, 0.02, 1.2, 'dk', 0.008), ...vents(4, 0.106, 0.05, -0.12, 0.04));
      p(cable([[0.05, -0.08, 0.1], [0.07, -0.05, 0.3], [0.04, 0.0, 0.42]]), cable([[-0.05, -0.08, 0.1], [-0.07, -0.05, 0.3], [-0.04, 0.0, 0.42]]));
      anim.push({ name: 'mag', parts: [B(0.06, 0.12, 0.09, 0, -0.1, 0.12, 'dk', 0.02)] });
      anim.push({ name: 'arc', glow: true, parts: [0, 1, 2, 3, 4, 5].map((i) => B(0.008, 0.1, 0.008, (i % 2 ? 0.006 : -0.006), 0.02, 0.4 + i * 0.13, 'wh', 0, 0, (i % 2 ? 0.4 : -0.4))) });
      anim.push({ name: 'glint', glow: true, parts: [C(0.036, 0.003, 0, 0.18, 0.31, 'wh', 12)] });
      g(B(0.026, 0.04, 0.9, 0, 0.02, 0.72, 'wh', 0), B(0.064, 0.04, 0.02, 0, -0.08, 0.17, 'wh', 0));
      mz = 1.24; my = 0.02; sight = { y: 0.18, z: 0.08, type: 'scope' }; eject = [0.06, 0.0, 0.1]; shell = 'cell'; break;
    }
    case 'rocket': { // Rocket launcher: tube with sight flap and a visible warhead
      p(C(0.075, 1.0, 0, 0.06, 0.2, 'gm', 12), C(0.082, 0.06, 0, 0.06, -0.28, 'dk', 12, 0.095), C(0.08, 0.05, 0, 0.06, 0.68, 'dk', 12));
      p(C(0.078, 0.05, 0, 0.06, 0.05, 'pt', 12), C(0.078, 0.05, 0, 0.06, 0.45, 'pt', 12));
      p(B(0.06, 0.15, 0.07, 0, -0.08, 0.02, 'rb', 0.02, -0.25), B(0.06, 0.13, 0.06, 0, -0.07, 0.3, 'rb', 0.02, 0.2), B(0.012, 0.012, 0.1, 0, -0.03, 0.08, 'gm', 0.004));
      p(B(0.012, 0.06, 0.03, 0.02, 0.15, -0.05, 'dk', 0.003), B(0.012, 0.06, 0.03, -0.02, 0.15, -0.05, 'dk', 0.003), B(0.05, 0.07, 0.008, -0.1, 0.1, 0.25, 'dk', 0.002), B(0.03, 0.04, 0.14, -0.08, 0.09, 0.2, 'gm', 0.006));
      p(B(0.02, 0.04, 0.02, 0, 0.142, 0.55, 'dk', 0.004), ...rings(3, 0.079, -0.2, 0.6, 0.06, 'st', 0.012), cable([[0.06, -0.02, 0.0], [0.09, 0.02, 0.15], [0.07, 0.06, 0.3]]));
      anim.push({ name: 'warhead', parts: [C(0.05, 0.08, 0, 0.06, 0.72, 'st', 10, 0.05), (() => { const c = new THREE.ConeGeometry(0.05, 0.14, 10); c.rotateX(Math.PI / 2); c.translate(0, 0.06, 0.83); return finish(c, 'pt'); })()] });
      g(B(0.008, 0.008, 0.008, 0, 0.176, 0.55, 'wh', 0), C(0.06, 0.01, 0, 0.06, -0.31, 'wh', 12));
      mz = 0.75; my = 0.06; sight = { y: 0.17, z: -0.05, type: 'iron' }; shell = 'none'; break;
    }
    case 'grenade': { // Arc grenade: sphere with electric stripes
      const s = new THREE.IcosahedronGeometry(0.06, 1); s.translate(0, 0.05, 0.12); p(finish(s, 'gm'));
      p(CY(0.022, 0.03, 0, 0.115, 0.12, 'st'), T(0.016, 0.004, 0.02, 0.135, 0.12, 'st', 'x'), B(0.012, 0.05, 0.02, 0, 0.1, 0.085, 'pt', 0.003));
      for (let i = 0; i < 3; i++) { const t = new THREE.TorusGeometry(0.0615, 0.004, 4, 20); t.rotateY((i / 3) * Math.PI); t.translate(0, 0.05, 0.12); g(finish(t, 'wh')); }
      mz = 0.12; my = 0.05; sight = { y: 0.05, z: 0.12, type: 'none' }; shell = 'none'; break;
    }
    default: p(B(0.12, 0.16, 0.8, 0, 0, 0.1, 'gm'));
  }
  return { body, glow, glass, anim, muzzleZ: mz, muzzleY: my, sight, eject, shell };
}

// ---------- materials ----------
function bake(parts: Part[], accent: THREE.Color): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const n = p.attributes.position.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 2);
    const [hex, me, ro] = MAT[p.mat ?? 'gm']; if (p.mat === 'pt') c.copy(accent); else c.set(hex);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; mr[i * 2] = me; mr[i * 2 + 1] = ro; }
    const q = p.clone(); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('mr', new THREE.BufferAttribute(mr, 2)); out.push(q);
  }
  const m = mergeGeometries(out)!; m.computeBoundingSphere(); return m;
}
export const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, envMapIntensity: 1.5 });
gunMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; varying vec2 vMR; varying vec3 vOP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr; vOP = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMR; varying vec3 vOP;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x;')
    .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vMR.y;
      // fine brushed streaks on metal
      float br = fract(sin(dot(floor(vOP.xy * vec2(900.0, 60.0)), vec2(12.9898, 78.233))) * 43758.5453);
      roughnessFactor = clamp(roughnessFactor + (br - 0.5) * 0.12 * vMR.x, 0.04, 1.0);`);
};
gunMat.customProgramCacheKey = () => 'gunPBR';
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
function built(id: string, accent: string) {
  const key = id + accent; let b = cache.get(key);
  if (!b) {
    const d = def(id), ac = new THREE.Color(accent);
    b = {
      def: d, body: bake(d.body, ac), glow: d.glow.length ? bake(d.glow, ac) : null, glass: d.glass.length ? bake(d.glass, ac) : null,
      anim: d.anim.map((a) => { const geo = bake(a.parts, ac); return { name: a.name, geo, glow: !!a.glow, pivot: a.pivot }; }),
    };
    cache.set(key, b);
  }
  return b;
}
/** number of source parts per gun (for the quality report) */
export function gunPartCount(id: string) { const d = def(id); return d.body.length + d.glow.length + d.glass.length + d.anim.reduce((s, a) => s + a.parts.length, 0); }

export interface GunAnimState { dt: number; fire: number; spin: number; leds: number; reload: number; charge: number }
/**
 * A ready-to-use gun group. userData: muzzle (local), sight {y,z,type}, eject (local shell port), shell kind,
 * parts (animated sub-meshes by name, each with its own material for glow parts).
 */
export function buildGun(id: string, glowColor: string, shadow = true, accent = '#3fa9b5') {
  const b = built(id, accent);
  const grp = new THREE.Group();
  const body = new THREE.Mesh(b.body, gunMat); body.castShadow = shadow; grp.add(body);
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
  grp.userData.sight = b.def.sight;
  grp.userData.eject = new THREE.Vector3(...b.def.eject);
  grp.userData.shell = b.def.shell;
  grp.userData.parts = parts; grp.userData.id = id; grp.userData.glowColor = new THREE.Color(glowColor); grp.userData.spinA = 0;
  return grp;
}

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
