import * as THREE from 'three';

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
  for (let i = 0; i < 5; i++) { s += noise(x * f, y * f) * amp; n += amp; amp *= 0.5; f *= 2.03; }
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
  let h = fbm(x * 0.012 + 11, z * 0.012 + 7) * 22 - 4;
  // mesas: terrace the upper heights for a canyon look
  const m = fbm(x * 0.02 + 40, z * 0.02 - 13);
  if (m > 0.6) h += Math.min(1, (m - 0.6) * 9) * 9;
  // island falloff into the sea
  const fall = Math.max(0, edge - 0.78) / 0.22;
  h = h * (1 - fall) - fall * fall * 14 + 3;
  return h;
}

// Gameplay height = exact interpolation of the rendered terrain mesh (fast and matches the visuals).
const SIZE = MAP * 2 + 80, SEG = 150, STEP = SIZE / SEG, ROW = SEG + 1;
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
  return best;
}

const C_SAND = new THREE.Color('#e3b77c');
const C_GRASS = new THREE.Color('#9aa35a');
const C_DRY = new THREE.Color('#c99a5b');
const C_ROCK = new THREE.Color('#b8613d');
const C_ROCK2 = new THREE.Color('#8f4a35');
const C_WET = new THREE.Color('#c79560');

export function buildTerrain(scene: THREE.Scene) {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  const g2 = geo.toNonIndexed();
  g2.computeVertexNormals();
  const p2 = g2.attributes.position as THREE.BufferAttribute;
  const n2 = g2.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(p2.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p2.count; i += 3) {
    const y = (p2.getY(i) + p2.getY(i + 1) + p2.getY(i + 2)) / 3;
    const x = (p2.getX(i) + p2.getX(i + 1) + p2.getX(i + 2)) / 3;
    const z = (p2.getZ(i) + p2.getZ(i + 1) + p2.getZ(i + 2)) / 3;
    const ny = n2.getY(i);
    const n = noise(x * 0.08, z * 0.08);
    if (y < 1.2) c.copy(C_WET);
    else if (y < 2.6) c.copy(C_SAND);
    else if (ny < 0.72) c.copy(n > 0.5 ? C_ROCK : C_ROCK2);
    else if (y > 13) c.copy(C_DRY).lerp(C_ROCK, 0.3);
    else c.copy(n > 0.45 ? C_GRASS : C_DRY);
    c.offsetHSL(0, 0, (hash(Math.round(x * 3), Math.round(z * 3)) - 0.5) * 0.04);
    for (let k = 0; k < 3; k++) { cols[(i + k) * 3] = c.r; cols[(i + k) * 3 + 1] = c.g; cols[(i + k) * 3 + 2] = c.b; }
  }
  g2.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mesh = new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);

  // sea
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ color: '#2b8f9a', transparent: true, opacity: 0.88 }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER;
  scene.add(water);

  buildProps(scene);
}

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function buildProps(scene: THREE.Scene) {
  const r = rng(1234);
  const rockMat = new THREE.MeshLambertMaterial({ color: '#a2553a', flatShading: true });
  const rockMat2 = new THREE.MeshLambertMaterial({ color: '#c47a4f', flatShading: true });
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const tooClose = (x: number, z: number, d: number) =>
    POINTS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + d) || BASES.some((b) => Math.hypot(b.x - x, b.z - z) < 18 + d);
  // boulders
  const place = (x: number, z: number, sc: number, sy: number, rx: number, ry: number, mat: THREE.Material) => {
    const h = height(x, z);
    const m = new THREE.Mesh(rockGeo, mat);
    m.scale.set(sc, sc * sy, sc); m.rotation.set(rx, ry, 0);
    m.position.set(x, h + sc * 0.25, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    obstacles.push({ x, z, r: sc * 0.85, top: h + sc * sy * 0.9 });
  };
  for (let i = 0; i < 70; i++) {
    const x = (r() * 2 - 1) * MAP * 0.92, z = (r() * 2 - 1) * MAP * 0.92;
    const sc = 1.2 + r() * 2.8, sy = 0.6 + r() * 0.5, rx = r() * 3, ry = r() * 3, mat = r() > 0.5 ? rockMat : rockMat2;
    if (height(x, z) < 2.5 || tooClose(x, z, 2) || height(-x, -z) < 2.5) continue;
    place(x, z, sc, sy, rx, ry, mat);
    place(-x, -z, sc, sy, rx + 1, ry + 2, mat);
  }
  // spiky desert shrubs (decor only)
  const shrubGeo = new THREE.ConeGeometry(0.5, 1.4, 5);
  const shrubMat = new THREE.MeshLambertMaterial({ color: '#6f7f3a', flatShading: true });
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 500);
  const mtx = new THREE.Matrix4(); const q = new THREE.Quaternion(); let n = 0;
  for (let i = 0; i < 1400 && n < 500; i++) {
    const x = (r() * 2 - 1) * MAP, z = (r() * 2 - 1) * MAP;
    const h = height(x, z); if (h < 2.8 || normalAt(x, z).y < 0.85) continue;
    const s = 0.6 + r() * 0.9;
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4));
    mtx.compose(new THREE.Vector3(x, h + 0.5 * s, z), q, new THREE.Vector3(s, s, s));
    shrubs.setMatrixAt(n++, mtx);
  }
  shrubs.count = n; scene.add(shrubs);

  // cover walls around capture points (concrete barriers)
  const wallMat = new THREE.MeshLambertMaterial({ color: '#d9cdb4', flatShading: true });
  const stripe = new THREE.MeshLambertMaterial({ color: '#3a3f4a' });
  const wall = (x: number, z: number, a: number) => {
    const h = height(x, z);
    const g = new THREE.Group();
    const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.3, 0.8), wallMat);
    w.position.y = 0.65; w.castShadow = true; w.receiveShadow = true; g.add(w);
    const s = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.18, 0.82), stripe); s.position.y = 1.0; g.add(s);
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
}
