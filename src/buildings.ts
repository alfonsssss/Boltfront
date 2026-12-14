// Destructible point buildings: a two-storey depot next to A, B, D and E built from 3x3x3 m blocks.
// Explosions (rockets, shells, grenades, airstrikes, mech rockets) chip blocks; a destroyed block breaks off and tumbles with
// simple rigid-body physics, blocks above it lose support and fall too, and everything settles into a low rubble ruin.
// Intact ground blocks are obstacles (cover, bullets and robots stop); ruins are walkable (their obstacle is removed).
import * as THREE from 'three';
import type { FX } from './fx';
import { height, POINTS, obstacles, WATER, type Obstacle } from './terrain';
import { sfx } from './audio';
import { rimMaterial, addOutline, rbox } from './style3d';

const S = 3; // block size
const HP = 260;
interface Block {
  m: THREE.Mesh; hp: number; state: 0 | 1 | 2; // 0 standing, 1 falling, 2 rubble
  gx: number; gy: number; gz: number; b: Bld; vel: THREE.Vector3; av: THREE.Vector3; t: number; obs: Obstacle | null; delay: number;
}
interface Bld { x: number; z: number; ry: number; gy: number; blocks: Block[]; root: THREE.Group }

const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();
const geoCache: Record<string, THREE.BufferGeometry> = {};
function blockGeo(kind: 'wall' | 'win' | 'roof') {
  if (geoCache[kind]) return geoCache[kind];
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: string) => { const n = g.attributes.position.count, col = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(g.index ? g.toNonIndexed() : g); };
  // warm cream plaster blocks with soft corners, a stone plinth, framed windows with a warm glow, terracotta roof slab
  add(rbox(S, S, S, 0.22), kind === 'roof' ? '#f0dcb8' : '#ead3ac');
  add(rbox(S + 0.08, 0.32, S + 0.08, 0.12).translate(0, -S / 2 + 0.16, 0), '#b9967a');
  if (kind === 'win') for (const [x, z, ry] of [[0, S / 2, 0], [0, -S / 2, 0], [S / 2, 0, Math.PI / 2], [-S / 2, 0, Math.PI / 2]] as const) {
    add(rbox(1.36, 1.16, 0.12, 0.05).rotateY(ry).translate(x, 0.25, z), '#7a4a2c');            // wooden frame
    add(rbox(1.1, 0.9, 0.14, 0.04).rotateY(ry).translate(x, 0.25, z), '#ffd98a');              // warm lit window
    add(rbox(0.08, 0.9, 0.16, 0.03).rotateY(ry).translate(x, 0.25, z), '#7a4a2c');             // mullion
    add(rbox(1.5, 0.12, 0.28, 0.05).rotateY(ry).translate(x, -0.33, z), '#f4e6c8');            // sill
  }
  if (kind === 'roof') { add(rbox(S + 0.3, 0.36, S + 0.3, 0.14).translate(0, S / 2 - 0.08, 0), '#d0663f'); add(rbox(S + 0.36, 0.1, S + 0.36, 0.04).translate(0, S / 2 - 0.3, 0), '#f4e6c8'); }
  const g = mergeAll(parts); geoCache[kind] = g; return g;
}
function mergeAll(gs: THREE.BufferGeometry[]) {
  let n = 0; for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { pos.set(g.attributes.position.array as Float32Array, o * 3); nor.set(g.attributes.normal.array as Float32Array, o * 3); col.set(g.attributes.color.array as Float32Array, o * 3); o += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('color', new THREE.BufferAttribute(col, 3)); return r;
}
const mat = rimMaterial(0.32, { key: 'bld' });
const rubbleMat = rimMaterial(0.25, { color: '#c8b8a0', key: 'rubble' });

export class Buildings {
  list: Bld[] = []; blocks: Block[] = []; falling = 0;
  root = new THREE.Group();
  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    for (const pt of POINTS) {
      if (pt.name === 'C') continue;
      const len = Math.hypot(pt.x, pt.z) || 1, ox = pt.x / len, oz = pt.z / len;
      // beside the point, perpendicular to the island centre line (point-symmetric pairs A/E and B/D)
      const d = pt.r + 6.5, x = pt.x - oz * d, z = pt.z + ox * d;
      if (height(x, z) < WATER + 1.5) continue;
      this.build(x, z, Math.atan2(ox, oz));
    }
  }
  private build(x: number, z: number, ry: number) {
    const root = new THREE.Group(); root.position.set(x, 0, z); root.rotation.y = ry; this.root.add(root);
    // ground level = lowest corner so it never floats
    let gy = 1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) gy = Math.min(gy, height(x + a * S, z + b * S));
    const bld: Bld = { x, z, ry, gy, blocks: [], root };
    const cy = Math.cos(ry), sy = Math.sin(ry);
    // 2 x 2 footprint, 2 storeys (ground floor has windows, upper floor = roof blocks); one ground block is a gap (doorway corner)
    for (let gyI = 0; gyI < 2; gyI++) for (let gxI = 0; gxI < 2; gxI++) for (let gzI = 0; gzI < 2; gzI++) {
      const m = new THREE.Mesh(blockGeo(gyI === 1 ? 'roof' : 'win'), mat); m.castShadow = m.receiveShadow = true; addOutline(m, 0.03, 0, 70);
      const lx = (gxI - 0.5) * S, lz = (gzI - 0.5) * S;
      m.position.set(lx, gy + S / 2 + gyI * S - 0.15, lz); root.add(m);
      const wx = x + lx * cy + lz * sy, wz = z - lx * sy + lz * cy;
      const b: Block = { m, hp: HP, state: 0, gx: gxI, gy: gyI, gz: gzI, b: bld, vel: new THREE.Vector3(), av: new THREE.Vector3(), t: 0, obs: null, delay: 0 };
      if (gyI === 0) { b.obs = { x: wx, z: wz, r: S * 0.62, top: gy + S * 2 } as Obstacle; obstacles.push(b.obs); }
      bld.blocks.push(b); this.blocks.push(b);
    }
    this.list.push(bld);
  }
  dispose() { this.root.parent?.remove(this.root); for (const b of this.blocks) this.dropObs(b); }
  private dropObs(b: Block) { if (!b.obs) return; const k = obstacles.indexOf(b.obs); if (k >= 0) obstacles.splice(k, 1); b.obs = null; }
  /** standing blocks' world centre */
  centre(b: Block, out: THREE.Vector3) { return b.m.getWorldPosition(out); }

  /** explosion at p with radius R: damage nearby blocks */
  blast(p: THREE.Vector3, R: number, dmg: number, fx: FX) {
    for (const bld of this.list) {
      if (Math.abs(bld.x - p.x) > R + 6 || Math.abs(bld.z - p.z) > R + 6) continue;
      for (const b of bld.blocks) {
        if (b.state !== 0) continue;
        this.centre(b, tv); const d = tv.distanceTo(p) - S * 0.5;
        if (d > R) continue;
        b.hp -= dmg * (1 - Math.max(0, d) / R) + 20;
        if (b.hp <= 0) this.breakBlock(b, p, fx);
        else fx.dust(tv.set((tv.x + p.x) / 2, (tv.y + p.y) / 2, (tv.z + p.z) / 2), 0, 1, 0, 1.4);
      }
    }
  }
  breakBlock(b: Block, from: THREE.Vector3 | null, fx: FX) {
    if (b.state !== 0) return;
    b.state = 1; b.t = 0; this.falling++;
    this.centre(b, tv);
    // detach into world space so it can tumble freely
    b.m.getWorldQuaternion(tq); this.root.add(b.m); b.m.position.copy(tv); b.m.quaternion.copy(tq);
    const away = from ? tv.clone().sub(from).setY(0).normalize() : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    b.vel.set(away.x * (3 + Math.random() * 3), 2 + Math.random() * 3, away.z * (3 + Math.random() * 3));
    b.av.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3);
    this.dropObs(b);
    fx.dust(tv, 0, 2, 0, 3); fx.spark(tv, 10, new THREE.Color('#d8cfbf'), 6);
    sfx.boom(30, tv);
    // blocks above lose support and follow shortly after
    for (const o of b.b.blocks) if (o.state === 0 && o.gx === b.gx && o.gz === b.gz && o.gy > b.gy) { o.delay = 0.25 + Math.random() * 0.2; }
  }

  update(dt: number, fx: FX) {
    for (const b of this.blocks) {
      if (b.state === 0) { if (b.delay > 0) { b.delay -= dt; if (b.delay <= 0) this.breakBlock(b, null, fx); } continue; }
      if (b.state !== 1) continue;
      b.t += dt;
      b.vel.y -= 22 * dt;
      b.m.position.addScaledVector(b.vel, dt);
      te.set(b.av.x * dt, b.av.y * dt, b.av.z * dt); tq.setFromEuler(te); b.m.quaternion.multiply(tq);
      const g = height(b.m.position.x, b.m.position.z) + 0.6;
      if (b.m.position.y < g) { // hit the ground: bounce, lose energy, kick up dust
        b.m.position.y = g;
        if (b.vel.y < -4) { fx.dust(b.m.position, 0, 1.5, 0, 2.5); }
        b.vel.y = -b.vel.y * 0.25; b.vel.x *= 0.5; b.vel.z *= 0.5; b.av.multiplyScalar(0.5);
      }
      if (b.t > 2.2) { // settle into a rubble heap (low, walkable)
        b.state = 2; this.falling--;
        b.m.material = rubbleMat; b.m.scale.set(1.15, 0.32, 1.15); b.m.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * 6, (Math.random() - 0.5) * 0.25);
        b.m.position.y = height(b.m.position.x, b.m.position.z) + 0.2;
        fx.dust(b.m.position, 0, 1, 0, 2);
      }
    }
  }
  /** for tests: how many blocks are down */
  downCount() { let n = 0; for (const b of this.blocks) if (b.state !== 0) n++; return n; }
}
