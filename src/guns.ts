import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Low-poly weapon models built from chamfered boxes and cylinders. Local +Z = barrel direction,
// origin at the grip. Geometry is merged per weapon (one body mesh + one glow mesh) and cached.

const COL = { metal: '#4d5660', dark: '#363c44', light: '#c9d1d8', grip: '#2f3439', brass: '#c99a4a', lens: '#7fd8ff' };
type Part = THREE.BufferGeometry;
export type SightType = 'dot' | 'holo' | 'iron' | 'scope' | 'scope2';
interface GunGeo { body: THREE.BufferGeometry; glow: THREE.BufferGeometry; glass: THREE.BufferGeometry | null; muzzleZ: number; muzzleY: number; sight: { y: number; z: number; type: SightType } }

const paint = (g: THREE.BufferGeometry, color: string) => {
  const c = new THREE.Color(color); const n = g.attributes.position.count; const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const clean = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') n.deleteAttribute(k); return n; };
function B(w: number, h: number, d: number, x: number, y: number, z: number, color = '#ffffff', r = 0.015, rx = 0): Part {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.5, h / 2.5, d / 2.5));
  if (rx) g.rotateX(rx);
  g.translate(x, y, z); return clean(paint(g, color));
}
function C(r: number, len: number, x: number, y: number, z: number, color: string, seg = 8, r2 = r): Part {
  const g = new THREE.CylinderGeometry(r2, r, len, seg); g.rotateX(Math.PI / 2); g.translate(x, y, z + 0); return clean(paint(g, color));
}
/** cooling fins / rings along a barrel */
function rings(n: number, r: number, z0: number, z1: number, y: number, color: string): Part[] {
  const out: Part[] = []; for (let i = 0; i < n; i++) out.push(C(r, 0.025, 0, y, z0 + ((z1 - z0) * i) / Math.max(1, n - 1), color, 8)); return out;
}

function build(id: string): GunGeo {
  const p: Part[] = [], gl: Part[] = [], gs: Part[] = [];
  let mz = 0.8, my = 0.02; let sight: GunGeo['sight'] = { y: 0.15, z: 0.1, type: 'iron' };
  const { metal, dark, light, grip, brass, lens } = COL;
  switch (id) {
    case 'rifle': // Pulse Rifle: balanced bullpup-ish carbine with top rail
      p.push(B(0.11, 0.15, 0.56, 0, 0.02, 0.12, metal, 0.03));
      p.push(B(0.1, 0.11, 0.3, 0, 0.02, 0.5, light, 0.03));
      p.push(C(0.028, 0.3, 0, 0.03, 0.75, dark));
      p.push(C(0.04, 0.07, 0, 0.03, 0.88, dark, 6));
      p.push(B(0.07, 0.2, 0.1, 0, -0.13, 0.2, dark, 0.02, 0.25)); // magazine
      p.push(B(0.06, 0.15, 0.07, 0, -0.1, -0.04, grip, 0.02, -0.3)); // grip
      p.push(B(0.08, 0.13, 0.26, 0, 0.0, -0.26, light, 0.03)); // stock
      p.push(B(0.04, 0.03, 0.4, 0, 0.11, 0.18, dark, 0.01)); // rail
      p.push(B(0.06, 0.02, 0.1, 0, 0.13, 0.12, dark, 0.006), B(0.012, 0.07, 0.03, 0.028, 0.165, 0.15, dark, 0.004), B(0.012, 0.07, 0.03, -0.028, 0.165, 0.15, dark, 0.004), B(0.068, 0.012, 0.03, 0, 0.2, 0.15, dark, 0.004)); // reflex sight frame
      gs.push(B(0.046, 0.06, 0.004, 0, 0.165, 0.152, '#ffffff', 0.001)); // tinted glass
      gl.push(B(0.012, 0.025, 0.22, 0.057, 0.04, 0.48), B(0.012, 0.025, 0.22, -0.057, 0.04, 0.48));
      mz = 0.93; my = 0.03; sight = { y: 0.165, z: 0.15, type: 'dot' }; break;
    case 'smg': // Storm SMG: compact, shrouded barrel, long straight mag, wire stock
      p.push(B(0.1, 0.14, 0.38, 0, 0.02, 0.1, light, 0.03));
      p.push(C(0.045, 0.2, 0, 0.03, 0.38, metal, 8));
      p.push(...rings(3, 0.05, 0.31, 0.45, 0.03, dark));
      p.push(C(0.022, 0.06, 0, 0.03, 0.51, dark));
      p.push(B(0.06, 0.28, 0.07, 0, -0.17, 0.14, dark, 0.02)); // long mag
      p.push(B(0.06, 0.14, 0.07, 0, -0.1, -0.05, grip, 0.02, -0.25));
      p.push(B(0.02, 0.02, 0.24, 0.04, 0.0, -0.2, dark, 0.005), B(0.02, 0.02, 0.24, -0.04, 0.0, -0.2, dark, 0.005), B(0.1, 0.09, 0.03, 0, -0.01, -0.32, dark, 0.01));
      p.push(B(0.06, 0.03, 0.06, 0, 0.105, 0.06, dark, 0.01), B(0.014, 0.05, 0.03, 0.022, 0.14, 0.06, dark, 0.004), B(0.014, 0.05, 0.03, -0.022, 0.14, 0.06, dark, 0.004)); // rear notch
      p.push(B(0.04, 0.03, 0.04, 0, 0.09, 0.42, dark, 0.008), B(0.01, 0.07, 0.012, 0, 0.12, 0.42, dark, 0.003)); // front post
      gl.push(B(0.012, 0.02, 0.18, 0.051, 0.03, 0.14), B(0.012, 0.02, 0.18, -0.051, 0.03, 0.14), B(0.008, 0.008, 0.008, 0, 0.155, 0.42));
      mz = 0.55; my = 0.03; sight = { y: 0.155, z: 0.06, type: 'iron' }; break;
    case 'scatter': // Scatter Cannon: chunky double barrel with pump
      p.push(B(0.17, 0.19, 0.46, 0, 0.02, 0.06, metal, 0.04));
      p.push(C(0.045, 0.5, -0.047, 0.05, 0.5, dark, 8), C(0.045, 0.5, 0.047, 0.05, 0.5, dark, 8));
      p.push(B(0.16, 0.1, 0.18, 0, -0.04, 0.42, light, 0.03)); // pump
      p.push(B(0.18, 0.04, 0.06, 0, 0.05, 0.72, dark, 0.01)); // barrel clamp
      p.push(B(0.07, 0.16, 0.08, 0, -0.12, -0.05, grip, 0.02, -0.3));
      p.push(B(0.1, 0.16, 0.3, 0, -0.01, -0.3, light, 0.04));
      p.push(C(0.055, 0.1, 0, -0.11, 0.17, brass, 10)); // shell tube end
      p.push(B(0.016, 0.04, 0.03, 0.026, 0.13, 0.16, dark, 0.004), B(0.016, 0.04, 0.03, -0.026, 0.13, 0.16, dark, 0.004)); // rear notch
      p.push(B(0.02, 0.03, 0.03, 0, 0.11, 0.72, dark, 0.005)); // bead riser
      gl.push(B(0.01, 0.018, 0.14, 0.087, -0.02, 0.06), B(0.01, 0.018, 0.14, -0.087, -0.02, 0.06), B(0.016, 0.016, 0.016, 0, 0.132, 0.72)); // side glow + bead
      mz = 0.77; my = 0.05; sight = { y: 0.132, z: 0.16, type: 'iron' }; break;
    case 'rail': // Rail Lance: long coil rails, big scope
      p.push(B(0.1, 0.15, 0.5, 0, 0.0, 0.05, metal, 0.03));
      p.push(B(0.05, 0.035, 0.95, 0, 0.075, 0.72, light, 0.012), B(0.05, 0.035, 0.95, 0, -0.035, 0.72, light, 0.012)); // twin rails
      for (let i = 0; i < 5; i++) p.push(B(0.09, 0.15, 0.03, 0, 0.02, 0.36 + i * 0.18, dark, 0.008));
      p.push(C(0.045, 0.34, 0, 0.18, 0.08, dark, 10)); p.push(C(0.055, 0.06, 0, 0.18, 0.26, dark, 10), C(0.05, 0.05, 0, 0.18, -0.1, dark, 10));
      p.push(B(0.03, 0.06, 0.04, 0, 0.12, 0.08, dark, 0.01));
      p.push(B(0.06, 0.12, 0.09, 0, -0.1, 0.12, dark, 0.02)); // battery mag
      p.push(B(0.06, 0.15, 0.07, 0, -0.1, -0.06, grip, 0.02, -0.3));
      p.push(B(0.08, 0.16, 0.32, 0, 0.0, -0.33, light, 0.03)); p.push(B(0.09, 0.05, 0.1, 0, 0.1, -0.33, dark, 0.02));
      gl.push(B(0.026, 0.04, 0.9, 0, 0.02, 0.72)); gl.push(C(0.035, 0.012, 0, 0.18, 0.29, '#ffffff', 10));
      mz = 1.2; my = 0.02; sight = { y: 0.18, z: 0.08, type: 'scope' }; break;
    case 'carbine': // Trident Carbine: burst rifle with holo sight and angled foregrip
      p.push(B(0.1, 0.14, 0.48, 0, 0.02, 0.1, light, 0.03));
      p.push(B(0.11, 0.12, 0.26, 0, 0.02, 0.44, metal, 0.03));
      p.push(C(0.026, 0.2, 0, 0.03, 0.66, dark)); p.push(B(0.06, 0.06, 0.08, 0, 0.03, 0.79, dark, 0.015)); // brake
      p.push(B(0.06, 0.12, 0.06, 0, -0.08, 0.46, grip, 0.02, 0.6)); // angled grip
      p.push(B(0.065, 0.1, 0.09, 0, -0.1, 0.18, dark, 0.02, 0.15), B(0.065, 0.1, 0.09, 0, -0.18, 0.21, dark, 0.02, 0.45)); // curved mag
      p.push(B(0.06, 0.15, 0.07, 0, -0.1, -0.04, grip, 0.02, -0.3));
      p.push(B(0.07, 0.12, 0.24, 0, 0.0, -0.24, metal, 0.03));
      p.push(B(0.08, 0.02, 0.12, 0, 0.1, 0.13, dark, 0.006)); // holo base
      p.push(B(0.086, 0.014, 0.05, 0, 0.198, 0.15, dark, 0.004), B(0.013, 0.09, 0.05, 0.037, 0.155, 0.15, dark, 0.004), B(0.013, 0.09, 0.05, -0.037, 0.155, 0.15, dark, 0.004)); // hood
      gs.push(B(0.062, 0.078, 0.004, 0, 0.154, 0.16, '#ffffff', 0.001));
      gl.push(B(0.012, 0.03, 0.18, 0.055, 0.02, 0.44), B(0.012, 0.03, 0.18, -0.055, 0.02, 0.44));
      mz = 0.84; my = 0.03; sight = { y: 0.155, z: 0.15, type: 'holo' }; break;
    case 'lmg': // Heavy Repeater: drum mag, finned heavy barrel, carry handle
      p.push(B(0.15, 0.19, 0.6, 0, 0.02, 0.1, metal, 0.04));
      p.push(C(0.04, 0.48, 0, 0.04, 0.62, dark, 8)); p.push(...rings(6, 0.055, 0.44, 0.78, 0.04, metal));
      p.push(C(0.055, 0.05, 0, 0.04, 0.88, dark, 6));
      const drum = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12); drum.rotateZ(Math.PI / 2); drum.translate(0, -0.15, 0.18); p.push(clean(paint(drum, light)));
      p.push(B(0.04, 0.09, 0.2, 0, 0.17, 0.12, dark, 0.015), B(0.04, 0.03, 0.04, 0, 0.13, 0.04, dark, 0.01), B(0.04, 0.03, 0.04, 0, 0.13, 0.2, dark, 0.01)); // handle
      p.push(B(0.07, 0.16, 0.08, 0, -0.12, -0.08, grip, 0.02, -0.3));
      p.push(B(0.11, 0.17, 0.3, 0, -0.01, -0.33, light, 0.04));
      p.push(B(0.02, 0.24, 0.02, 0.05, -0.12, 0.74, dark, 0.006, 0.4), B(0.02, 0.24, 0.02, -0.05, -0.12, 0.74, dark, 0.006, 0.4)); // bipod
      p.push(B(0.016, 0.16, 0.02, 0, 0.15, 0.8, dark, 0.004), B(0.05, 0.02, 0.03, 0, 0.08, 0.8, dark, 0.005)); // tall front post
      p.push(B(0.014, 0.035, 0.025, 0.02, 0.232, 0.06, dark, 0.004), B(0.014, 0.035, 0.025, -0.02, 0.232, 0.06, dark, 0.004)); // rear notch on handle
      gl.push(B(0.158, 0.03, 0.12, 0, 0.0, 0.33), B(0.02, 0.02, 0.02, 0.07, -0.15, 0.18), B(0.01, 0.01, 0.01, 0, 0.234, 0.8));
      mz = 0.92; my = 0.04; sight = { y: 0.234, z: 0.06, type: 'iron' }; break;
    case 'dmr': // Volt Marksman: slim long rifle, mid scope, coil glow
      p.push(B(0.09, 0.14, 0.5, 0, 0.02, 0.1, metal, 0.03));
      p.push(B(0.085, 0.1, 0.42, 0, 0.02, 0.56, light, 0.03));
      p.push(C(0.024, 0.25, 0, 0.03, 0.88, dark)); p.push(C(0.034, 0.06, 0, 0.03, 1.02, dark, 6));
      p.push(C(0.035, 0.28, 0, 0.15, 0.12, dark, 10), C(0.045, 0.05, 0, 0.15, 0.27, dark, 10));
      p.push(B(0.025, 0.05, 0.04, 0, 0.1, 0.12, dark, 0.008));
      p.push(B(0.06, 0.13, 0.08, 0, -0.1, 0.17, dark, 0.02, 0.1));
      p.push(B(0.06, 0.15, 0.07, 0, -0.1, -0.05, grip, 0.02, -0.3));
      p.push(B(0.07, 0.15, 0.3, 0, -0.01, -0.3, light, 0.03)); p.push(B(0.08, 0.04, 0.1, 0, 0.09, -0.28, dark, 0.015));
      gl.push(...[0, 1, 2, 3].map((i) => C(0.05, 0.018, 0, 0.02, 0.42 + i * 0.09, '#ffffff', 8))); gl.push(C(0.027, 0.01, 0, 0.15, 0.3, '#ffffff', 10));
      mz = 1.06; my = 0.03; sight = { y: 0.15, z: 0.12, type: 'scope2' }; break;
    default:
      p.push(B(0.12, 0.16, 0.8, 0, 0, 0.1, metal)); mz = 0.8;
  }
  void lens;
  const body = mergeGeometries(p)!; body.computeBoundingSphere();
  const glow = mergeGeometries(gl.length ? gl : [B(0.001, 0.001, 0.001, 0, 0, 0, '#000')])!;
  const glass = gs.length ? mergeGeometries(gs)! : null;
  return { body, glow, glass, muzzleZ: mz, muzzleY: my, sight };
}

const cache = new Map<string, GunGeo>();
export function gunGeo(id: string) { let g = cache.get(id); if (!g) { g = build(id); cache.set(id, g); } return g; }
const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const glassMat = new THREE.MeshBasicMaterial({ color: '#9fe6ff', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
const glowMats = new Map<string, THREE.MeshBasicMaterial>();
function glowMat(c: string) { let m = glowMats.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.2) }); glowMats.set(c, m); } return m; }

/** A ready-to-use gun group; userData.muzzle = local muzzle position. */
export function buildGun(id: string, glowColor: string, shadow = true) {
  const g = gunGeo(id);
  const grp = new THREE.Group();
  const b = new THREE.Mesh(g.body, bodyMat); b.castShadow = shadow; grp.add(b);
  grp.add(new THREE.Mesh(g.glow, glowMat(glowColor)));
  if (g.glass) grp.add(new THREE.Mesh(g.glass, glassMat));
  grp.userData.muzzle = new THREE.Vector3(0, g.muzzleY, g.muzzleZ);
  grp.userData.sight = g.sight;
  return grp;
}
