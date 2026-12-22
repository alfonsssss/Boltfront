import { sfx } from './audio';
import * as THREE from 'three';
import { inLava, groundShade, height, normalAt, POINTS, MAP, roadAt } from './terrain';
import { modules, surfaceMaterial } from './kit';
import { addSolid, fits, near, Solid, toggleSolid } from './solids';
import { addShot, rayPiece, type Piece } from './shots';
import { shared } from './gfx';
import type { FX } from './fx';
import { CUR } from './maps';

// Breakable props (crates, fuel drums, fences) and ambient life: birds, tyre tracks, distant smoke, rain.
// Buildings and cover come from the map layout (maps.ts, terrain.ts).

// ---------- destructible props ----------
type DType = 'crate' | 'barrel' | 'fence';
interface DItem { type: DType; p: THREE.Vector3; ry: number; r: number; alive: boolean; t: number; im: THREE.InstancedMesh; i: number; s: Solid; /** what bullets hit */ shot: Piece | null }

export class World {
  root = new THREE.Group();
  items: DItem[] = [];
  birds!: THREE.InstancedMesh; birdT = 0;
  tracks!: THREE.InstancedMesh; trackI = 0; trackBirth!: THREE.InstancedBufferAttribute;
  horizonT = 0;
  rain: THREE.LineSegments | null = null; rainOn = false;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.buildDestructibles();
    this.buildBirds();
    this.buildTracks();
  }

  private buildDestructibles() {
    const defs: { t: DType; r: number; hx: number; h: number }[] = [{ t: 'crate', r: 0.6, hx: 0.42, h: 0.85 }, { t: 'barrel', r: 0.45, hx: 0.28, h: 0.92 }, { t: 'fence', r: 0.8, hx: 1.1, h: 1.0 }], mat = surfaceMaterial();
    const ims: Record<string, THREE.InstancedMesh> = {};
    for (const d of defs) { const im = new THREE.InstancedMesh(modules['d_' + d.t].hi, mat, 64); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; this.root.add(im); ims[d.t] = im; }
    let seed = 99; const rr = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const free = (x: number, z: number) => height(x, z) > 1.5 && !inLava(x, z, height(x, z)) && fits(x, z, height(x, z) - 0.4, 0.9)
      && (!CUR.indoor || [0, 1, 2, 3, 4, 5, 6, 7].every((k) => fits(x + Math.cos(k * 0.785) * 1.4, z + Math.sin(k * 0.785) * 1.4, height(x, z) - 0.4, 0.5))); // indoors there must be room to walk past it
    const add = (t: DType, x: number, z: number, ry: number) => {
      const im = ims[t], i = im.count; if (i >= 64 || !free(x, z)) return; im.count++; const d = defs.find((q) => q.t === t)!, y = height(x, z);
      const it: DItem = { type: t, p: new THREE.Vector3(x, y, z), ry, r: d.r, alive: true, t: 0, im, i, s: addSolid(x, y + d.h / 2, z, d.hx, d.h / 2, t === 'fence' ? 0.08 : d.hx, ry, false, t === 'barrel' ? 'metal' : 'wood'), shot: addShot(im.geometry, new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)) }; it.s.drawn = true;
      this.items.push(it); this.setItem(it, true); if (t !== 'fence') groundShade(x, z, d.r * 2);
    };
    // stacked by twos and threes against a wall or beside something somebody built, never alone in a field
    const by = (x: number, z: number) => near(x, z).some((q) => { const dx = x - q.x, dz = z - q.z; return q.hy > 0.4 && Math.abs(dx * q.c - dz * q.s) < q.hx + 1.3 && Math.abs(dx * q.s + dz * q.c) < q.hz + 1.3; });
    POINTS.forEach((pt, pi) => {
      for (let k = 0, n = 0; k < 160 && n < (pi === 2 ? 2 : 4); k++) {
        const a = rr() * Math.PI * 2, d = pt.r * 0.4 + rr() * (pt.r + 10), x = pt.x + Math.cos(a) * d, z = pt.z + Math.sin(a) * d; if (!free(x, z) || !by(x, z) || roadAt(x, z) > 0.5) continue; n++;
        const t: DType = rr() < 0.55 ? 'crate' : 'barrel', b = rr() * 6; for (let q = 0; q < (CUR.indoor ? 1 : 3); q++) if (q < 2 || rr() < 0.5) add(q === 1 && rr() < 0.4 ? (t === 'crate' ? 'barrel' : 'crate') : t, x + Math.cos(b + q * 1.05) * (q ? 0.95 : 0), z + Math.sin(b + q * 1.05) * (q ? 0.95 : 0), b + q * 0.4);
      }
      for (let k = 0, n = 0; k < 30 && n < 2 && CUR.id !== 'ferry'; k++) { // a run of fence, three lengths in line
        const a = rr() * Math.PI * 2, d = pt.r + 6 + rr() * 14, x = pt.x + Math.cos(a) * d, z = pt.z + Math.sin(a) * d, tx = Math.cos(a + Math.PI / 2), tz = Math.sin(a + Math.PI / 2);
        if ([-1, 0, 1].some((q) => { const fx = x + tx * q * 2.4, fz = z + tz * q * 2.4; return !free(fx, fz) || roadAt(fx, fz) > 0.2 || normalAt(fx, fz).y < 0.97; })) continue; n++;
        for (const q of [-1, 0, 1]) add('fence', x + tx * q * 2.4, z + tz * q * 2.4, -a - Math.PI / 2);
      }
    });
  }
  private setItem(it: DItem, on: boolean) {
    this.q.setFromAxisAngle(this.v.set(0, 1, 0), it.ry); this.s.setScalar(on ? 1 : 0.0001); toggleSolid(it.s, on); if (it.shot) it.shot.on = on;
    this.m4.compose(it.p, this.q, this.s); it.im.setMatrixAt(it.i, this.m4); it.im.instanceMatrix.needsUpdate = true;
  }
  /** Ray vs destructible props: distance to the first one hit (or max). */
  rayHit(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let best = max, hit: DItem | null = null;
    for (const it of this.items) {
      if (!it.alive) continue;
      const cx = it.p.x - o.x, cy = it.p.y + 0.6 - o.y, cz = it.p.z - o.z;
      const tc = cx * d.x + cy * d.y + cz * d.z, R = it.r + 0.8; if (tc < -R || tc > best + R || !it.shot) continue;
      if (cx * cx + cy * cy + cz * cz - tc * tc > R * R) continue;
      const t = rayPiece(it.shot, o.x, o.y, o.z, d.x, d.y, d.z, best + 0.01); if (t >= 0) { best = t; hit = it; } // the same surface already stopped the shot at max: hence the centimetre
    }
    return { t: best, item: hit };
  }
  /** Break a prop: debris + effects. Returns barrel positions that must explode. */
  breakItem(it: DItem, fx: FX): THREE.Vector3 | null {
    if (!it.alive) return null;
    it.alive = false; it.t = 45; this.setItem(it, false);
    const c = it.p.clone().setY(it.p.y + 0.6);
    if (it.type === 'barrel') { fx.spark(c, 10, new THREE.Color('#ffb040'), 4); for (let i = 0; i < 6; i++) fx.smoke(c, 0.8); }
    else { fx.shatter(c, 'wood'); sfx.crack(Math.hypot(fx.eye.x - c.x, fx.eye.z - c.z), c); }
    return it.type === 'barrel' ? c : null;
  }
  /** Everything breakable inside an explosion radius. */
  inRadius(p: THREE.Vector3, r: number) { return this.items.filter((it) => it.alive && it.p.distanceTo(p) < r + it.r); }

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
    // respawn broken props after a while (only when the player is not looking right at them)
    for (const it of this.items) if (!it.alive) { it.t -= dt; if (it.t <= 0 && it.p.distanceTo(cam) > 40) { it.alive = true; this.setItem(it, true); } }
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
