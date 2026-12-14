import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { height, POINTS, MAP, Obstacle } from './terrain';
import { shared } from './gfx';
import type { FX } from './fx';
import { rimMaterial, addOutline, rbox } from './style3d';

// The island's landmarks, themed cover, destructible props and ambient life (birds, dust devils, distant battles,
// lighthouse). Collision footprints are point-symmetric like the terrain (A<->E, B<->D, C<->C) so neither team gets
// better cover; only the dressing differs per point.

export type Theme = 'radar' | 'harbor' | 'fortress' | 'ship' | 'refinery';
const THEMES: Record<string, Theme> = { A: 'radar', B: 'harbor', C: 'fortress', D: 'ship', E: 'refinery' };
export function themeAt(x: number, z: number): Theme {
  let best = POINTS[0], bd = 1e9; for (const p of POINTS) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
  return THEMES[best.name];
}

// ---------- vertex-coloured geometry helpers (everything static is merged per landmark) ----------
function col(g: THREE.BufferGeometry, c: string, k = 1) {
  const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv');
  const cc = new THREE.Color(c).multiplyScalar(k); const a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = cc.r; a[i + 1] = cc.g; a[i + 2] = cc.b; }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, ry = 0, rx = 0, rz = 0) => { const g = rbox(w, h, d, Math.min(0.16, Math.min(w, h, d) * 0.22)); /* soft corners */ if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); return col(g, c); };
const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, seg = 12, r2 = r) => col(new THREE.CylinderGeometry(r2, r, h, seg).translate(x, y, z), c);
const litMat = rimMaterial(0.32, { key: 'world' });
const glowM = (c: string, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
function mesh(parts: THREE.BufferGeometry[], mat: THREE.Material = litMat) { const m = new THREE.Mesh(mergeGeometries(parts)!, mat); m.castShadow = true; m.receiveShadow = true; if (mat === litMat) addOutline(m, 0.03, 0, 70); return m; }

/** Cover piece visual for a theme; footprint is always the same 3.2 x 1.3 x 0.8 m barrier (collision is added by the caller). */
export function coverVisual(theme: Theme): THREE.Object3D {
  const p: THREE.BufferGeometry[] = [];
  switch (theme) {
    case 'radar': // concrete jersey barrier with sandbags
      p.push(box(3.2, 0.9, 0.8, 0, 0.45, 0, '#c9c2b2'), box(3.0, 0.4, 0.5, 0, 1.1, 0, '#bdb6a6'), box(3.22, 0.12, 0.82, 0, 0.95, 0, '#e2b22a'));
      for (const e of [-1, 1]) for (let i = 0; i < 3; i++) p.push(col(new THREE.CapsuleGeometry(0.17, 0.42, 2, 6).rotateZ(Math.PI / 2).translate(e * (0.6 + i * 0.25), 0.17 + (i === 2 ? 0.3 : 0), e * 0.62), '#a99472'));
      break;
    case 'harbor': // stacked cargo crates and a cut container section
      p.push(box(1.9, 1.3, 0.8, -0.65, 0.65, 0, '#2f6f8a'), box(1.92, 0.08, 0.82, -0.65, 1.3, 0, '#24566c'), box(1.2, 1.0, 0.8, 1.0, 0.5, 0, '#a5763e'), box(0.8, 0.5, 0.7, 1.0, 1.25, 0, '#8d6234'));
      for (let i = 0; i < 6; i++) p.push(box(0.05, 1.2, 0.84, -1.5 + i * 0.3, 0.62, 0, '#245a70'));
      break;
    case 'fortress': // old stone wall with crenellations
      p.push(box(3.2, 1.0, 0.8, 0, 0.5, 0, '#9a9286'));
      for (let i = 0; i < 4; i++) p.push(box(0.5, 0.35, 0.8, -1.2 + i * 0.8, 1.15, 0, '#8c8478'));
      for (let i = 0; i < 6; i++) p.push(box(0.5 + (i % 2) * 0.2, 0.25, 0.82, -1.3 + i * 0.52, 0.18 + (i % 3) * 0.28, 0, i % 2 ? '#a89f92' : '#8f877b'));
      break;
    case 'ship': // torn hull plating from the crashed lander
      p.push(box(3.2, 1.2, 0.3, 0, 0.6, 0, '#5c6670', 0, 0.12), box(2.4, 0.5, 0.6, 0.2, 0.25, 0.1, '#46505a'), box(3.24, 0.1, 0.34, 0, 1.05, 0.08, '#d86a2a', 0, 0.12));
      for (let i = 0; i < 5; i++) p.push(box(0.06, 1.1, 0.34, -1.4 + i * 0.7, 0.6, 0.0, '#3a424a', 0, 0.12));
      break;
    case 'refinery': // pipe rack barrier
      p.push(box(3.2, 0.6, 0.8, 0, 0.3, 0, '#6d6a64'));
      for (const y of [0.78, 1.08]) p.push(col(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 10).rotateZ(Math.PI / 2).translate(0, y, 0), y < 1 ? '#c7a23a' : '#8e969c'));
      for (const x of [-1.4, 0, 1.4]) p.push(box(0.12, 1.3, 0.7, x, 0.65, 0, '#4a4844'));
      break;
  }
  return mesh(p);
}

// ---------- destructible props ----------
type DType = 'crate' | 'barrel' | 'fence' | 'glass';
interface DItem { type: DType; p: THREE.Vector3; ry: number; r: number; alive: boolean; t: number; im: THREE.InstancedMesh; i: number }

// ---------- animated bits ----------
interface Anim { o: THREE.Object3D; kind: 'spin' | 'flare' | 'beam' | 'hook' }

export class World {
  root = new THREE.Group();
  items: DItem[] = [];
  anims: Anim[] = [];
  smokeSpots: THREE.Vector3[] = []; // landmark smoke (crashed ship, flare stack)
  devils: { p: THREE.Vector3; v: THREE.Vector3; t: number }[] = [];
  birds!: THREE.InstancedMesh; birdT = 0;
  tracks!: THREE.InstancedMesh; trackI = 0; trackBirth!: THREE.InstancedBufferAttribute;
  emitT = 0; horizonT = 0;
  rain: THREE.LineSegments | null = null; rainOn = false;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);

  constructor(scene: THREE.Scene, obstacles: Obstacle[]) {
    scene.add(this.root);
    this.buildLandmarks(obstacles);
    this.buildDestructibles();
    this.buildLighthouse();
    this.buildBirds();
    this.buildTracks();
    for (let i = 0; i < 2; i++) this.devils.push({ p: new THREE.Vector3(i ? 40 : -50, 0, i ? -20 : 30), v: new THREE.Vector3(i ? -1.6 : 1.4, 0, i ? 1.1 : -0.9), t: 0 });
  }

  private place(o: THREE.Object3D, x: number, z: number, ry: number, sink = 0.2) { o.position.set(x, height(x, z) - sink, z); o.rotation.y = ry; this.root.add(o); return o; }

  private buildLandmarks(obs: Obstacle[]) {
    for (const pt of POINTS) {
      const th = THEMES[pt.name];
      const len = Math.hypot(pt.x, pt.z) || 1; const ox = pt.x / len, oz = pt.z / len; // outward from the island centre
      if (th === 'fortress') { // four towers on the diagonals (point-symmetric by construction)
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2, d = pt.r + 5.5, x = pt.x + Math.cos(a) * d, z = pt.z + Math.sin(a) * d;
          const g = new THREE.Group();
          const parts = [cyl(2.0, 7, 0, 3.5, 0, '#9a9286', 10, 1.8), cyl(2.3, 0.6, 0, 7.2, 0, '#8c8478', 10)];
          for (let i = 0; i < 8; i++) { const b = (i / 8) * Math.PI * 2; parts.push(box(0.7, 0.7, 0.5, Math.cos(b) * 2.0, 7.8, Math.sin(b) * 2.0, '#9a9286', -b)); }
          parts.push(box(0.5, 1.0, 0.1, Math.cos(a + Math.PI) * 1.85, 4.5, Math.sin(a + Math.PI) * 1.85, '#2a2622', -(a + Math.PI) + Math.PI / 2));
          g.add(mesh(parts));
          const pole = mesh([cyl(0.06, 3, 0, 9.4, 0, '#5a5650', 6)]); g.add(pole);
          const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshLambertMaterial({ color: '#d9d2c0', side: THREE.DoubleSide })); flag.position.set(0.72, 10.4, 0); g.add(flag); this.anims.push({ o: flag, kind: 'hook' });
          this.place(g, x, z, 0, 0.3);
          obs.push({ x, z, r: 2.2, top: height(x, z) + 8 });
        }
        continue;
      }
      // other points: one big landmark outside the capture ring; identical collision footprint for every one
      const d = pt.r + 11, x = pt.x + ox * d, z = pt.z + oz * d, ry = Math.atan2(ox, oz);
      const g = new THREE.Group();
      const lx = Math.cos(ry), lz = -Math.sin(ry); // local +x in world
      for (const s of [-2.6, 2.6]) obs.push({ x: x + lx * s, z: z + lz * s, r: 3.0, top: height(x, z) + 6 });
      if (th === 'radar') {
        g.add(mesh([box(8, 3.6, 5, 0, 1.8, 0, '#cfc8b8'), box(8.2, 0.3, 5.2, 0, 3.7, 0, '#8e8a80'), box(1.2, 2.2, 0.1, 1.5, 1.1, 2.55, '#3a3d42'), box(5, 0.6, 0.12, -1, 2.6, 2.55, '#5a8aa0'),
          ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(0.12, 9, sx * 1.4 + 2.5, 8.2, sz * 1.4, '#7a7e84', 6))),
          ...[5.5, 7.5, 9.5, 11.5].flatMap((y) => [box(2.9, 0.1, 0.1, 2.5, y, 1.4, '#7a7e84'), box(2.9, 0.1, 0.1, 2.5, y, -1.4, '#7a7e84'), box(0.1, 0.1, 2.9, 1.1, y, 0, '#7a7e84'), box(0.1, 0.1, 2.9, 3.9, y, 0, '#7a7e84')]),
          box(3.4, 0.3, 3.4, 2.5, 12.7, 0, '#6a6e74')]));
        const dish = new THREE.Group(); dish.position.set(2.5, 13.2, 0);
        const bowl = new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6); bowl.rotateX(-Math.PI / 2 + 0.35); bowl.translate(0, 1.4, 0);
        const dm = new THREE.Mesh(col(bowl, '#e4e2dc'), litMat); (dm.material as THREE.Material).side = THREE.DoubleSide; dm.castShadow = true; dish.add(dm);
        dish.add(mesh([cyl(0.25, 1.4, 0, 0.7, 0, '#6a6e74', 8), cyl(0.06, 1.8, 0, 1.6, 1.0, '#9aa0a6', 5)]));
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), glowM('#ff4a3a', 3)); tip.position.set(0, 2.2, 1.6); dish.add(tip);
        g.add(dish); this.anims.push({ o: dish, kind: 'spin' });
      } else if (th === 'harbor') {
        const cc = ['#2f6f8a', '#b4532e', '#3f7a46', '#c49a34', '#5b5f8a'];
        const parts: THREE.BufferGeometry[] = [box(14, 0.6, 9, 0, 0.3, 0, '#8d8a84')];
        [[-3, 1.9, -2], [-3, 4.5, -2], [3, 1.9, -2], [0, 1.9, 2.4], [0, 4.5, 2.4]].forEach(([cx, cy, cz], i) => { parts.push(box(6, 2.6, 2.4, cx, cy, cz, cc[i])); for (let k = 0; k < 10; k++) parts.push(box(0.06, 2.5, 2.44, cx - 2.7 + k * 0.6, cy, cz, '#1c2a30')); });
        for (const bx of [-6, 6]) parts.push(cyl(0.3, 0.7, bx, 0.9, 4.2, '#3a3a3a', 8));
        // crane gantry
        parts.push(box(0.5, 14, 0.5, -5.5, 7, -4, '#d8a52a'), box(0.5, 14, 0.5, -5.5, 7, 4, '#d8a52a'), box(0.5, 0.8, 9, -5.5, 14, 0, '#d8a52a'), box(14, 0.7, 0.7, 0, 14.6, 0, '#d8a52a'), box(1.6, 1.4, 1.4, -5.5, 15.4, 0, '#c58f20'));
        for (let i = 0; i < 6; i++) parts.push(box(0.12, 2.2, 0.12, -5.5, 2 + i * 2.2, -4, '#a37c1e', 0, 0, i % 2 ? 0.6 : -0.6));
        g.add(mesh(parts));
        const hook = mesh([cyl(0.03, 6, 0, -3, 0, '#2a2a2a', 4), box(0.6, 0.5, 0.6, 0, -6.2, 0, '#c0a030')]); hook.position.set(3, 14.3, 0); g.add(hook); this.anims.push({ o: hook, kind: 'hook' });
      } else if (th === 'ship') {
        const hull = new THREE.CylinderGeometry(3.2, 3.8, 16, 6, 1); hull.rotateZ(Math.PI / 2); hull.rotateX(0.25); hull.rotateY(0.3); hull.translate(0, 1.6, 0);
        const parts = [col(hull, '#5c6670'), box(5, 0.4, 3, -6, 3.6, 0, '#46505a', 0.3, 0.3, 0.4), box(4.4, 3.4, 0.3, 4, 3.6, -2.4, '#d86a2a', 0.3, 0.2), box(3, 5, 0.3, -5.6, 5.2, 0.5, '#5c6670', 0.3, 0.1, -0.6)];
        for (let i = 0; i < 7; i++) parts.push(box(0.15, 4.6, 6.4, -6 + i * 2, 1.7, 0, '#3a424a', 0.3, 0.25));
        parts.push(cyl(1.4, 2.2, 7.6, 1.2, 0, '#30363c', 10, 1.9)); // engine bell
        g.add(mesh(parts));
        const win = new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map((i) => box(0.9, 0.5, 0.1, -4 + i * 2.2, 3.9, 3.2, '#ffffff', 0.3, 0.25)))!, glowM('#ffa94a', 1.6)); g.add(win);
        this.smokeSpots.push(new THREE.Vector3(x, height(x, z) + 4, z));
        // scorched ground decal around the wreck
        const sc = new THREE.Mesh(new THREE.CircleGeometry(11, 24).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#2a241e', transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); sc.position.y = 0.35; g.add(sc);
      } else if (th === 'refinery') {
        const parts: THREE.BufferGeometry[] = [box(14, 0.4, 9, 0, 0.2, 0, '#7d7a72')];
        for (const [tx, tz, r, h] of [[-3.5, -1.5, 2.6, 6], [2.2, -2, 2.2, 5], [0, 2.6, 1.8, 7]]) { parts.push(cyl(r, h, tx, h / 2 + 0.4, tz, '#d9d6cc', 16), cyl(r + 0.05, 0.3, tx, h * 0.6, tz, '#c3402a', 16), col(new THREE.SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(tx, h + 0.4, tz), '#cfccc2')); }
        for (const y of [1.6, 2.4]) parts.push(col(new THREE.CylinderGeometry(0.25, 0.25, 12, 8).rotateZ(Math.PI / 2).translate(0, y, -4.2), '#9a8a3a'), col(new THREE.CylinderGeometry(0.2, 0.2, 8, 8).rotateX(Math.PI / 2).translate(5.5, y, 0), '#8e969c'));
        parts.push(cyl(0.45, 14, 5.6, 7.4, 3.4, '#6a6e74', 10, 0.35)); for (let i = 0; i < 4; i++) parts.push(cyl(0.5, 0.2, 5.6, 2 + i * 3.4, 3.4, '#c3402a', 10));
        g.add(mesh(parts));
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.2, 8).translate(0, 1.1, 0), glowM('#ff9a3a', 2.6)); flame.position.set(5.6, 14.4, 3.4); g.add(flame); this.anims.push({ o: flame, kind: 'flare' });
        this.smokeSpots.push(new THREE.Vector3(x + lx * 5.6, height(x, z) + 17, z + lz * 5.6));
      }
      this.place(g, x, z, ry);
    }
  }

  private buildDestructibles() {
    const crateG = mergeGeometries([box(0.9, 0.9, 0.9, 0, 0.45, 0, '#d0904e'), box(0.94, 0.12, 0.94, 0, 0.1, 0, '#8a5430'), box(0.94, 0.12, 0.94, 0, 0.8, 0, '#8a5430'), box(0.1, 0.94, 0.94, 0, 0.45, 0, '#8a5430', 0, 0, 0.8)])!;
    const barrelG = mergeGeometries([cyl(0.32, 0.95, 0, 0.475, 0, '#e2533a', 16), cyl(0.345, 0.07, 0, 0.3, 0, '#f4e6c8', 16), cyl(0.345, 0.07, 0, 0.66, 0, '#f4e6c8', 16), box(0.28, 0.2, 0.04, 0, 0.5, 0.33, '#ffd23a')])!;
    const fenceG = mergeGeometries([box(0.1, 1.1, 0.1, -1.1, 0.55, 0, '#6b5a44'), box(0.1, 1.1, 0.1, 1.1, 0.55, 0, '#6b5a44'), box(2.3, 0.12, 0.05, 0, 0.4, 0, '#8a7658'), box(2.3, 0.12, 0.05, 0, 0.85, 0, '#8a7658')])!;
    const glassG = mergeGeometries([box(1.6, 0.1, 0.12, 0, 0.05, 0, '#4a4e54'), box(0.1, 1.8, 0.12, -0.8, 0.9, 0, '#4a4e54'), box(0.1, 1.8, 0.12, 0.8, 0.9, 0, '#4a4e54'), box(1.6, 0.1, 0.12, 0, 1.8, 0, '#4a4e54')])!;
    const pane = new THREE.BoxGeometry(1.5, 1.7, 0.03).translate(0, 0.9, 0);
    const defs: { t: DType; geo: THREE.BufferGeometry; mat: THREE.Material; r: number }[] = [
      { t: 'crate', geo: crateG, mat: litMat, r: 0.6 }, { t: 'barrel', geo: barrelG, mat: litMat, r: 0.45 },
      { t: 'fence', geo: fenceG, mat: litMat, r: 0.8 }, { t: 'glass', geo: glassG, mat: litMat, r: 0.8 },
    ];
    const ims: Record<string, THREE.InstancedMesh> = {};
    for (const d of defs) { const im = new THREE.InstancedMesh(d.geo, d.mat, 64); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; this.root.add(im); ims[d.t] = im; addOutline(im, 0.025, 0, 60); }
    const glassIm = new THREE.InstancedMesh(pane, new THREE.MeshStandardMaterial({ color: '#a8d8ea', transparent: true, opacity: 0.32, metalness: 0.2, roughness: 0.05 }), 64); glassIm.count = 0; glassIm.frustumCulled = false; this.root.add(glassIm); (ims as any).pane = glassIm; (this as any).ims = ims;
    let seed = 99; const rr = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const add = (t: DType, x: number, z: number, ry: number) => {
      for (const [px, pz, pr] of [[x, z, ry], [-x, -z, ry + Math.PI]]) { // mirrored pair for fairness
        const im = ims[t], i = im.count++; const it: DItem = { type: t, p: new THREE.Vector3(px, height(px, pz), pz), ry: pr, r: defs.find((d) => d.t === t)!.r, alive: true, t: 0, im, i };
        this.items.push(it); this.setItem(it, true);
        if (t === 'glass') { const g = (ims as any).pane as THREE.InstancedMesh; g.count = Math.max(g.count, i + 1); }
      }
    };
    for (const pt of POINTS) {
      if (pt.name === 'D' || pt.name === 'E') continue;
      const half = pt.name === 'C';
      for (let k = 0; k < (half ? 3 : 6); k++) { const a = rr() * (half ? Math.PI : Math.PI * 2), d = pt.r * 0.3 + rr() * (pt.r + 6); add(rr() < 0.55 ? 'crate' : 'barrel', pt.x + Math.cos(a) * d, pt.z + Math.sin(a) * d, rr() * 6); }
      for (let k = 0; k < (half ? 1 : 3); k++) { const a = rr() * (half ? Math.PI : Math.PI * 2), d = pt.r + 4 + rr() * 6; add(rr() < 0.6 ? 'fence' : 'glass', pt.x + Math.cos(a) * d, pt.z + Math.sin(a) * d, a); }
    }
    (this as any).ims = ims;
  }
  private setItem(it: DItem, on: boolean) {
    this.q.setFromAxisAngle(this.v.set(0, 1, 0), it.ry); this.s.setScalar(on ? 1 : 0.0001);
    this.m4.compose(it.p, this.q, this.s); it.im.setMatrixAt(it.i, this.m4); it.im.instanceMatrix.needsUpdate = true;
    if (it.type === 'glass') { const g = (this as any).ims?.pane as THREE.InstancedMesh | undefined; if (g) { g.setMatrixAt(it.i, this.m4); g.instanceMatrix.needsUpdate = true; } }
  }
  /** Ray vs destructible props: distance to the first one hit (or max). */
  rayHit(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let best = max, hit: DItem | null = null;
    for (const it of this.items) {
      if (!it.alive) continue;
      const cx = it.p.x - o.x, cy = it.p.y + 0.6 - o.y, cz = it.p.z - o.z;
      const tc = cx * d.x + cy * d.y + cz * d.z; if (tc < 0 || tc > best) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tc * tc; if (d2 > it.r * it.r) continue;
      best = tc - Math.sqrt(it.r * it.r - d2); hit = it;
    }
    return { t: best, item: hit };
  }
  /** Break a prop: debris + effects. Returns barrel positions that must explode. */
  breakItem(it: DItem, fx: FX): THREE.Vector3 | null {
    if (!it.alive) return null;
    it.alive = false; it.t = 45; this.setItem(it, false);
    const c = it.p.clone().setY(it.p.y + 0.6);
    if (it.type === 'glass') fx.spark(c, 26, new THREE.Color('#d8f4ff'), 5);
    else fx.spark(c, 10, new THREE.Color(it.type === 'barrel' ? '#ffb040' : '#c8a070'), 4);
    for (let i = 0; i < 6; i++) fx.smoke(c, it.type === 'barrel' ? 0.8 : 0.4);
    return it.type === 'barrel' ? c : null;
  }
  /** Everything breakable inside an explosion radius. */
  inRadius(p: THREE.Vector3, r: number) { return this.items.filter((it) => it.alive && it.p.distanceTo(p) < r + it.r); }

  private buildLighthouse() {
    // on the rocky north-west coast
    let x = -150, z = -60; for (let k = 0; k < 40; k++) { const h = height(x, z); if (h > 2 && h < 9) break; x += 3; z += 1.2; }
    const g = new THREE.Group();
    const parts = [cyl(2.2, 1.2, 0, 0.6, 0, '#8e8a80', 12)];
    for (let i = 0; i < 6; i++) parts.push(cyl(1.4 - i * 0.08, 2.4, 0, 2.4 + i * 2.4, 0, i % 2 ? '#c8402e' : '#ece8df', 12, 1.32 - i * 0.08));
    parts.push(cyl(1.3, 0.3, 0, 15.9, 0, '#3a3d42', 12), cyl(0.9, 1.6, 0, 16.8, 0, '#3a3d42', 8), col(new THREE.ConeGeometry(1.1, 1.2, 8).translate(0, 18.2, 0), '#c8402e'));
    g.add(mesh(parts));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), glowM('#fff2c0', 4)); lamp.position.y = 16.8; g.add(lamp);
    const beam = new THREE.Group(); beam.position.y = 16.8;
    const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c0').multiplyScalar(0.55), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
    for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 12, 1, true).translate(0, -30, 0).rotateZ(s * Math.PI / 2), bm); beam.add(c); }
    g.add(beam); this.anims.push({ o: beam, kind: 'beam' });
    this.place(g, x, z, 0, 0.4);
  }

  private buildBirds() {
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.15, -0.6, 0.15, -0.1, 0, 0, -0.2, 0, 0, 0.15, 0, 0, -0.2, 0.6, 0.15, -0.1]), 3)); wing.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: '#1c1a1c', side: THREE.DoubleSide }), 26); this.birds.frustumCulled = false; this.root.add(this.birds);
  }

  private buildTracks() {
    // soft tyre/track decals laid where vehicles actually drive; they fade out over ~25 s
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 64; const c = cv.getContext('2d')!;
    const gr = c.createLinearGradient(0, 0, 16, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.25, 'rgba(0,0,0,1)'); gr.addColorStop(0.75, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 16, 64); c.globalCompositeOperation = 'destination-out'; for (let y = 0; y < 64; y += 8) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, y, 16, 3); }
    const tex = new THREE.CanvasTexture(cv);
    const N = 900; const geo = new THREE.PlaneGeometry(0.5, 1.1).rotateX(-Math.PI / 2);
    this.trackBirth = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(-999), 1); geo.setAttribute('aBirth', this.trackBirth);
    const mat = new THREE.MeshBasicMaterial({ color: '#3a2c20', map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBirth; uniform float uTime; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = clamp(1.0 - (uTime - aBirth) / 25.0, 0.0, 1.0);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vA * 0.45;');
    };
    this.tracks = new THREE.InstancedMesh(geo, mat, N); this.tracks.frustumCulled = false; this.root.add(this.tracks);
    for (let i = 0; i < N; i++) { this.m4.makeTranslation(0, -999, 0); this.tracks.setMatrixAt(i, this.m4); }
  }
  /** lay one track mark (x,z = centre of the wheel/track, yaw = driving direction, w = width) */
  addTrack(x: number, z: number, yaw: number, w: number) {
    const i = this.trackI = (this.trackI + 1) % this.tracks.count; const y = height(x, z) + 0.05;
    this.q.setFromAxisAngle(this.v.set(0, 1, 0), yaw); this.m4.compose(this.v.set(x, y, z), this.q, this.s.set(w / 0.5, 1, 1)); this.s.set(1, 1, 1);
    this.tracks.setMatrixAt(i, this.m4); this.tracks.instanceMatrix.needsUpdate = true;
    this.trackBirth.setX(i, shared.uTime.value); this.trackBirth.needsUpdate = true;
  }

  update(dt: number, fx: FX, cam: THREE.Vector3, time: number) {
    for (const a of this.anims) {
      if (a.kind === 'spin') a.o.rotation.y += dt * 0.6;
      else if (a.kind === 'beam') a.o.rotation.y += dt * 0.9;
      else if (a.kind === 'flare') { const k = 0.85 + Math.random() * 0.3; a.o.scale.set(k, 0.8 + Math.random() * 0.5, k); }
      else if (a.kind === 'hook') a.o.rotation.z = Math.sin(time * 0.7) * 0.06;
    }
    // respawn broken props after a while (only when the player is not looking right at them)
    for (const it of this.items) if (!it.alive) { it.t -= dt; if (it.t <= 0 && it.p.distanceTo(cam) > 40) { it.alive = true; this.setItem(it, true); } }
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.18;
      for (const s of this.smokeSpots) fx.smoke(this.v.copy(s).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), 2.2);
    }
    // dust devils wander across open ground
    for (const d of this.devils) {
      d.t += dt; d.p.addScaledVector(d.v, dt);
      if (Math.abs(d.p.x) > MAP * 0.7 || Math.abs(d.p.z) > MAP * 0.7) d.v.multiplyScalar(-1);
      d.p.y = height(d.p.x, d.p.z);
      if (d.p.distanceTo(cam) < 140 && Math.random() < dt * 22) {
        const a = d.t * 7 + Math.random() * 6, r = 0.5 + Math.random() * 1.2, y = Math.random() * 5;
        fx.dust(this.v.set(d.p.x + Math.cos(a) * r, d.p.y + y * 0.2, d.p.z + Math.sin(a) * r), -Math.sin(a) * 3, 2.5 + Math.random() * 2, Math.cos(a) * 3);
      }
    }
    // distant battles on the horizon: tall smoke columns far out to sea
    this.horizonT -= dt;
    if (this.horizonT <= 0) {
      this.horizonT = 0.5;
      for (const [hx, hz] of [[-420, 260], [380, -330], [460, 120]]) fx.distantSmoke(this.v.set(hx + (Math.random() - 0.5) * 8, 4, hz + (Math.random() - 0.5) * 8));
    }
    // a loose flock circling over the island
    this.birdT += dt;
    for (let i = 0; i < this.birds.count; i++) {
      const fl = i < 14 ? 0 : 1, a = this.birdT * (0.09 + fl * 0.03) + i * 0.38 + fl * 2, R = 60 + (i % 5) * 9 + fl * 40;
      const cx = fl ? 60 : -40, cz = fl ? -30 : 50, y = 42 + (i % 4) * 3 + Math.sin(this.birdT * 0.5 + i) * 2;
      const flap = Math.sin(this.birdT * 9 + i * 1.7);
      this.v.set(cx + Math.cos(a) * R, y, cz + Math.sin(a) * R);
      this.q.setFromEuler(new THREE.Euler(0, -a, flap * 0.25)); this.s.set(1, 1 + flap * 0.5, 1);
      this.m4.compose(this.v, this.q, this.s); this.birds.setMatrixAt(i, this.m4);
    }
    this.s.set(1, 1, 1); this.birds.instanceMatrix.needsUpdate = true;
    // rain follows the camera
    if (this.rain) {
      this.rain.visible = this.rainOn; if (this.rainOn) { this.rain.position.set(cam.x, cam.y, cam.z); (this.rain.material as THREE.ShaderMaterial).uniforms.uT.value = time; }
    }
  }

  /** rain streaks around the camera (storm variant): GPU-animated line segments */
  buildRain() {
    if (this.rain) return;
    const N = 2600, p = new Float32Array(N * 6), o = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; p.set([x, y, z, x + 0.05, y + 0.7, z + 0.03], i * 6); o[i * 2] = o[i * 2 + 1] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aOff', new THREE.BufferAttribute(o, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: 'attribute float aOff; uniform float uT; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y - uT * 26.0 - aOff * 30.0, 30.0) - 12.0; vA = 0.25; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.75, 0.82, 0.9, vA); }',
    });
    this.rain = new THREE.LineSegments(g, m); this.rain.frustumCulled = false; this.root.add(this.rain);
  }
}
