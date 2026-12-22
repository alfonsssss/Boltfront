// What something is made of: which marks, splinters and dust a bullet leaves there, and how a step on it sounds.
import * as THREE from 'three';
import { near, topAt } from './solids';
import { markAt, matOfLayer } from './shots';
import { CUR } from './maps';
import { height, normalAt, roadAt } from './terrain';

export type Mat = 'stone' | 'wood' | 'metal' | 'cloth' | 'sand' | 'grass' | 'snow' | 'rock' | 'leaf';
const OF: Partial<Record<Mat, string>> = {
  wood: 'camp claim crates crate pallets pier cabin saloon shack watertower wagon logs deck ropebridge headframe stall scaffold pole d_crate d_fence h_bar h_billiard h_shelf h_table h_over h_desk h_piano h_wardrobe h_bed',
  metal: 'valve cont cont_open cont2 crane car truck bridge shipshed hull hangar tower mast d_barrel lamp gen tank gondola pylon plant pipes catwalk warehouse h_kitchen h_luggage howitzer station carport',
  cloth: 'nest gate command sandbags sandring hesco tent h_sofa snowbank',
  rock: 'rock_a cliff',
};
const BY = new Map<string, Mat>(); for (const m of Object.keys(OF) as Mat[]) for (const id of OF[m]!.split(' ')) BY.set(id, m);
export const matOf = (module: string): Mat => BY.get(module) ?? 'stone';

const up = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3();
export interface Hit { mat: Mat; n: THREE.Vector3; solid: boolean }
const out: Hit = { mat: 'stone', n: N, solid: false };
const GROUND: Record<string, Mat> = { sand: 'sand', grass: 'grass', snow: 'snow', rock: 'rock', dirt: 'sand', gravel: 'rock', paving: 'stone', ash: 'rock' };
const groundMat = (x: number, z: number): Mat => (roadAt(x, z) > 0.5 && CUR.ground.road[0] === 'paving' ? 'stone' : GROUND[CUR.ground.base[0]] ?? 'sand');

/** the surface at a point where a ray stopped: material and the direction it faces (a shared object: use it at once) */
export function surfaceAt(p: THREE.Vector3): Hit {
  const q = markAt(p); if (q) { N.copy(q.n); out.mat = matOfLayer(q.layer); out.solid = out.mat !== 'leaf'; return out; }
  let bd = 0.12; out.solid = false;
  for (const s of near(p.x, p.z)) {
    const dx = p.x - s.x, dz = p.z - s.z, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c, ly = p.y - s.y;
    const ax = Math.abs(lx) - s.hx, az = Math.abs(lz) - s.hz, ay = s.ramp ? p.y - topAt(s, lz) : Math.abs(ly) - s.hy; if (ax > 0.12 || az > 0.12 || ay > 0.12) continue;
    const m = Math.max(ax, ay, az), d = Math.abs(m); if (d >= bd) continue; bd = d; out.solid = true; out.mat = (s.mat as Mat) ?? 'stone';
    if (m === ay) N.set(0, s.ramp || ly > 0 ? 1 : -1, 0); else { const nx = m === ax ? Math.sign(lx) : 0, nz = m === ax ? 0 : Math.sign(lz); N.set(nx * s.c + nz * s.s, 0, -nx * s.s + nz * s.c); }
  }
  if (!out.solid) { if (Math.abs(p.y - height(p.x, p.z)) < 0.6) { N.copy(normalAt(p.x, p.z)); out.mat = groundMat(p.x, p.z); } else { N.copy(up); out.mat = 'leaf'; } } // nothing solid and no ground: the crown of a tree or a bush
  return out;
}
/** what a soldier standing at (x, y, z) walks on */
export function floorMat(x: number, y: number, z: number): Mat {
  if (y - height(x, z) < 0.25 && !CUR.indoor) return groundMat(x, z);
  for (const s of near(x, z)) { const dx = x - s.x, dz = z - s.z, lz = dx * s.s + dz * s.c; if (Math.abs(dx * s.c - dz * s.s) > s.hx || Math.abs(lz) > s.hz || Math.abs(topAt(s, lz) - y) > 0.35) continue; return ((s as { floor?: string }).floor as Mat) ?? (s.mat as Mat) ?? 'stone'; }
  return groundMat(x, z);
}
