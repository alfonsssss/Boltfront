import * as THREE from 'three';
import { height, normalAt, WATER } from './terrain';

// Everything here is pooled: no Mesh/Material is created per shot or explosion.
export type FlashKind = 'rifle' | 'smg' | 'scatter' | 'rail' | 'cannon' | 'mg' | 'carbine' | 'lmg' | 'dmr';
export type BoomKind = 'rocket' | 'grenade' | 'vehicle' | 'shell';

const C = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k);
const TRACER_COL = [C('#7ff6ff', 3.2), C('#ffb15a', 3.2), C('#9fb8ff', 4)];

/** One-draw-call particle system (soft discs and stars) with per-particle colour/alpha/size. */
class PSys {
  N: number; pos: Float32Array; col: Float32Array; size: Float32Array; alpha: Float32Array; shape: Float32Array;
  vel: Float32Array; t: Float32Array; life: Float32Array; s0: Float32Array; s1: Float32Array; c0: Float32Array; c1: Float32Array; a0: Float32Array;
  grav: Float32Array; drag: Float32Array; fadeIn: Float32Array;
  idx = 0; points: THREE.Points; geo: THREE.BufferGeometry;
  constructor(N: number, additive: boolean, scene: THREE.Object3D) {
    this.N = N;
    const f = () => new Float32Array(N);
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = f(); this.alpha = f(); this.shape = f();
    this.vel = new Float32Array(N * 3); this.t = f(); this.life = f(); this.s0 = f(); this.s1 = f(); this.c0 = new Float32Array(N * 3); this.c1 = new Float32Array(N * 3);
    this.a0 = f(); this.grav = f(); this.drag = f(); this.fadeIn = f();
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('shape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -999;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute float shape; attribute vec3 color;
        uniform float uScale; varying vec3 vC; varying float vA; varying float vS;
        void main(){ vC = color; vA = alpha; vS = shape;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = alpha <= 0.001 ? 0.0 : size * uScale / max(0.5, -mv.z); }`,
      fragmentShader: `
        varying vec3 vC; varying float vA; varying float vS;
        void main(){
          vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c);
          float a;
          if (vS < 0.5) a = smoothstep(1.0, 0.15, r);                       // soft disc
          else { float ang = atan(c.y, c.x);                                  // star flash
            float sp = pow(abs(cos(ang * 2.0 + vS)), 14.0);
            a = clamp(smoothstep(1.0, 0.0, r) * (sp * 0.9 + smoothstep(0.45, 0.0, r)), 0.0, 1.0); }
          if (a * vA < 0.004) discard;
          gl_FragColor = vec4(vC, a * vA);
        }`,
    });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }
  emit(p: THREE.Vector3, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: THREE.Color, c1: THREE.Color, a0: number, grav = 0, drag = 0, shape = 0, fadeIn = 0) {
    const i = this.idx = (this.idx + 1) % this.N, i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.t[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0; this.grav[i] = grav; this.drag[i] = drag; this.shape[i] = shape; this.fadeIn[i] = fadeIn;
    this.c0[i3] = c0.r; this.c0[i3 + 1] = c0.g; this.c0[i3 + 2] = c0.b; this.c1[i3] = c1.r; this.c1[i3 + 1] = c1.g; this.c1[i3 + 2] = c1.b;
    this.size[i] = s0; this.alpha[i] = fadeIn > 0 ? 0 : a0; this.col[i3] = c0.r; this.col[i3 + 1] = c0.g; this.col[i3 + 2] = c0.b;
  }
  update(dt: number) {
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      const i3 = i * 3;
      this.t[i] += dt; const k = this.t[i] / this.life[i];
      if (k >= 1) { this.life[i] = 0; this.alpha[i] = 0; this.pos[i3 + 1] = -999; continue; }
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 2] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(k);
      const fi = this.fadeIn[i];
      this.alpha[i] = this.a0[i] * (fi > 0 && k < fi ? k / fi : 1) * (1 - Math.max(0, (k - fi) / (1 - fi)) ** 1.6);
      this.col[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * k;
      this.col[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * k;
      this.col[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * k;
    }
    for (const n of ['position', 'color', 'size', 'alpha', 'shape']) (this.geo.attributes[n] as THREE.BufferAttribute).needsUpdate = true;
  }
}

function tracerMaterial(col: THREE.Color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: col } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vUv;
      void main(){ float across = 1.0 - abs(vUv.x - 0.5) * 2.0; float core = smoothstep(0.55, 1.0, across);
        float a = pow(vUv.y, 1.7) * (smoothstep(0.0, 1.0, across) * 0.6 + core);
        gl_FragColor = vec4(uCol * (1.0 + core), a); }`,
  });
}
/** Two crossed quads along +Z (uv.y = 1 at the head). */
function tracerGeo() {
  const a = new THREE.PlaneGeometry(1, 1); a.rotateX(-Math.PI / 2); // in XZ, uv.y along -z -> flip
  const b = new THREE.PlaneGeometry(1, 1); b.rotateX(-Math.PI / 2); b.rotateZ(Math.PI / 2);
  const g = new THREE.BufferGeometry();
  const pa = a.attributes.position.array as Float32Array, pb = b.attributes.position.array as Float32Array;
  const pos = new Float32Array(pa.length * 2); pos.set(pa); pos.set(pb, pa.length);
  const ua = a.attributes.uv.array as Float32Array; const uv = new Float32Array(ua.length * 2); uv.set(ua); uv.set(ua, ua.length);
  // plane uv.y=1 is at z=-0.5 after rotateX(-90): flip so head (uv.y=1) is +z
  for (let i = 0; i < uv.length; i += 2) uv[i + 1] = 1 - uv[i + 1];
  const ia = a.index!.array as ArrayLike<number>; const idx: number[] = []; for (let i = 0; i < ia.length; i++) idx.push(ia[i]); for (let i = 0; i < ia.length; i++) idx.push(ia[i] + 4);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

interface Tracer { m: THREE.Mesh; from: THREE.Vector3; dir: THREE.Vector3; len: number; d: number; seg: number; speed: number; on: boolean; w: number }
interface Ring { m: THREE.Mesh; t: number; life: number; r: number; on: boolean }
interface Scorch { m: THREE.Mesh; t: number; on: boolean }
interface Arc { l: THREE.LineSegments; t: number; p: THREE.Vector3; r: number; on: boolean }
interface Debris { m: THREE.Mesh; v: THREE.Vector3; av: THREE.Vector3; t: number; on: boolean }

export class FX {
  scene: THREE.Scene; root!: THREE.Group;
  add: PSys; soft: PSys;
  tracers: Tracer[] = []; rings: Ring[] = []; scorches: Scorch[] = []; arcs: Arc[] = []; debris: Debris[] = [];
  flakes: THREE.InstancedMesh; flakeP: Float32Array; flakeV: Float32Array; flakeT: Float32Array; flakeR: Float32Array; flakeN = 0;
  muzzleLights: THREE.PointLight[] = []; mlT: number[] = []; mlI = 0;
  boomLight = new THREE.PointLight('#ffa64d', 0, 30, 1.6); boomT = 0;
  shake = 0; reduceMotion = false; partMul = 1; lightsOn = true;
  // ejected casings / spent energy cells: pooled instanced meshes with bounce physics, fade by shrinking
  shellMesh: Record<'brass' | 'cell' | 'shell', THREE.InstancedMesh> = {} as any; shells: { k: 'brass' | 'cell' | 'shell'; sz: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; av: THREE.Vector3; t: number }[] = [];
  camPos = new THREE.Vector3();
  private tv = new THREE.Vector3(); private tc = new THREE.Color(); private tc2 = new THREE.Color(); private tm = new THREE.Matrix4(); private tq = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group(); scene.add(this.root);
    this.add = new PSys(1400, true, this.root as any);
    this.soft = new PSys(700, false, this.root as any);
    const tg = tracerGeo(); const tmats = TRACER_COL.map(tracerMaterial);
    for (let i = 0; i < 180; i++) { const m = new THREE.Mesh(tg, tmats[0]); m.visible = false; m.frustumCulled = false; m.renderOrder = 3; this.root.add(m); this.tracers.push({ m, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, d: 0, seg: 0, speed: 0, on: false, w: 1 }); }
    (this as any).tmats = tmats;
    const rg = new THREE.RingGeometry(0.82, 1, 40); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: C('#ffd8a0', 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.visible = false; this.root.add(m); this.rings.push({ m, t: 0, life: 0.45, r: 1, on: false }); }
    const sg = new THREE.CircleGeometry(1, 14); sg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#1c1512', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.visible = false; this.root.add(m); this.scorches.push({ m, t: 0, on: false }); }
    for (let i = 0; i < 6; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 9 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: C('#b8e4ff', 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      l.visible = false; l.frustumCulled = false; this.root.add(l); this.arcs.push({ l, t: 0, p: new THREE.Vector3(), r: 1, on: false });
    }
    // metal flakes (instanced)
    const NF = 260;
    this.flakes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.03, 0.07), new THREE.MeshLambertMaterial({ color: '#b9c0c6', flatShading: true }), NF);
    this.flakes.count = 0; this.flakes.frustumCulled = false; this.flakes.castShadow = false; this.root.add(this.flakes);
    this.flakeP = new Float32Array(NF * 3); this.flakeV = new Float32Array(NF * 3); this.flakeT = new Float32Array(NF); this.flakeR = new Float32Array(NF);
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight('#ffd27a', 0, 14, 1.8); this.root.add(l); this.muzzleLights.push(l); this.mlT.push(0); }
    this.root.add(this.boomLight);
    const sgeo = { brass: new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6), cell: new THREE.BoxGeometry(0.03, 0.03, 0.06), shell: new THREE.CylinderGeometry(0.022, 0.022, 0.08, 8) };
    const smat = { brass: new THREE.MeshStandardMaterial({ color: '#d8a64e', metalness: 0.9, roughness: 0.3 }), cell: new THREE.MeshStandardMaterial({ color: '#59d6e6', emissive: new THREE.Color('#2bbfd0'), emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.4 }), shell: new THREE.MeshStandardMaterial({ color: '#b8352a', metalness: 0.3, roughness: 0.5 }) };
    for (const k of ['brass', 'cell', 'shell'] as const) { const m = new THREE.InstancedMesh(sgeo[k], smat[k], 48); m.count = 0; m.frustumCulled = false; this.root.add(m); this.shellMesh[k] = m; }
  }
  /** eject a casing from p with velocity v (world space) */
  shell(p: THREE.Vector3, v: THREE.Vector3, k: 'brass' | 'cell' | 'shell', sz = 1) {
    if (this.shells.length >= 90) this.shells.shift();
    this.shells.push({ k, sz, p: p.clone(), v: v.clone(), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), av: new THREE.Vector3(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 10), t: 0 });
  }
  /** rail gun: hot vents steam for a moment */
  steam(p: THREE.Vector3) { this.soft.emit(p, (Math.random() - 0.5) * 0.3, 0.6 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.4, 0.06, 0.35, this.tc.set('#d8e2ea'), this.tc2.set('#9aa6b0'), 0.32, -0.4, 1.2, 0, 0.15); }
  private updateShells(dt: number) {
    const cnt = { brass: 0, cell: 0, shell: 0 } as Record<string, number>;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]; s.t += dt;
      if (s.t > 3) { this.shells.splice(i, 1); continue; }
      s.v.y -= 14 * dt; s.p.addScaledVector(s.v, dt); s.r.x += s.av.x * dt; s.r.y += s.av.y * dt;
      const gh = height(s.p.x, s.p.z) + 0.02;
      if (s.p.y < gh) { s.p.y = gh; s.v.y = Math.abs(s.v.y) * 0.35; s.v.x *= 0.5; s.v.z *= 0.5; s.av.multiplyScalar(0.5); if (s.v.y < 0.4) { s.v.set(0, 0, 0); s.av.set(0, 0, 0); } }
      const m = this.shellMesh[s.k]; const n = cnt[s.k]++; if (n >= 48) continue;
      const sc = s.sz * (s.t < 2.2 ? 1 : Math.max(0.01, 1 - (s.t - 2.2) / 0.8));
      this.tq.setFromEuler(s.r); this.tm.compose(s.p, this.tq, this.tv.set(sc, sc, sc)); m.setMatrixAt(n, this.tm);
    }
    for (const k of ['brass', 'cell', 'shell'] as const) { const m = this.shellMesh[k]; m.count = Math.min(48, cnt[k]); m.instanceMatrix.needsUpdate = true; }
  }

  dispose() { this.scene.remove(this.root); }
  setViewport(h: number, fov: number) { const s = h / (2 * Math.tan((fov * Math.PI) / 360)); (this.add.points.material as THREE.ShaderMaterial).uniforms.uScale.value = s; (this.soft.points.material as THREE.ShaderMaterial).uniforms.uScale.value = s; }
  private n(k: number) { return Math.max(1, Math.round(k * this.partMul)); }

  tracer(from: THREE.Vector3, to: THREE.Vector3, team: number, kind: FlashKind = 'rifle') {
    const len = from.distanceTo(to); if (len < 0.5) return;
    const t = this.tracers.find((x) => !x.on); if (!t) return;
    const tm = (this as any).tmats as THREE.Material[];
    t.m.material = kind === 'rail' ? tm[2] : tm[team];
    t.w = kind === 'rail' ? 0.22 : kind === 'cannon' ? 0.2 : kind === 'scatter' ? 0.08 : kind === 'dmr' || kind === 'lmg' ? 0.15 : 0.12;
    t.speed = kind === 'rail' ? 2000 : 420;
    t.seg = kind === 'rail' ? len : Math.min(len, 6);
    t.from.copy(from); t.dir.copy(to).sub(from).normalize(); t.len = len; t.d = 0; t.on = true;
    t.m.visible = true; t.m.position.copy(from); t.m.lookAt(to); t.m.scale.set(t.w, t.w, 0.01);
  }

  /** Muzzle flash: additive star + short light. dir = firing direction. */
  flash(p: THREE.Vector3, kind: FlashKind = 'rifle', dir?: THREE.Vector3, light = true, sc = 1) {
    const rot = Math.random() * 3;
    const col = kind === 'rail' || kind === 'dmr' ? this.tc.set('#a8c4ff').multiplyScalar(4) : this.tc.set('#ffe7a8').multiplyScalar(4);
    const size = sc * (kind === 'smg' ? 0.45 : kind === 'scatter' ? 0.9 : kind === 'rail' ? 0.7 : kind === 'cannon' ? 2.2 : kind === 'lmg' ? 0.75 : kind === 'dmr' ? 0.7 : 0.62);
    this.add.emit(p, 0, 0, 0, 0.06, size, size * 1.15, col, col, 1, 0, 0, 1 + rot);
    if (dir) {
      // forward cone: smaller discs along the barrel line (wide cone for the scatter cannon)
      const n = kind === 'scatter' ? 5 : kind === 'cannon' ? 4 : 2;
      for (let i = 1; i <= n; i++) {
        const k = i / n, sp = kind === 'scatter' ? 0.55 : 0.18;
        this.tv.copy(p).addScaledVector(dir, sc * k * (kind === 'cannon' ? 2.2 : kind === 'scatter' ? 1.0 : 0.55));
        this.add.emit(this.tv, dir.x * 2, dir.y * 2, dir.z * 2, 0.07, size * (0.7 - k * 0.3 + sp * k), size * 0.6, col, this.tc2.set('#ff8a3a').multiplyScalar(2), 0.8, 0, 0, 0);
      }
      if (kind === 'rail' && sc >= 1) this.ring(p, 0.2, 1.4, 0.25, dir);
      if (kind === 'dmr' && sc >= 1) this.ring(p, 0.1, 0.6, 0.15, dir);
    }
    if (light && this.lightsOn && !this.reduceMotion) {
      const i = this.mlI = (this.mlI + 1) % this.muzzleLights.length; const l = this.muzzleLights[i];
      l.color.set(kind === 'rail' ? '#8fb0ff' : '#ffc870'); l.position.copy(p); if (sc < 1 && dir) l.position.addScaledVector(dir, 1.4); l.intensity = kind === 'cannon' ? 40 : sc < 1 ? 3 : 8; this.mlT[i] = 0.06;
    }
  }

  spark(p: THREE.Vector3, n: number, color: THREE.Color, speed = 6) {
    const c = this.tc.copy(color).multiplyScalar(2.5);
    for (let k = 0; k < this.n(n); k++) this.add.emit(p, (Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed, 0.25 + Math.random() * 0.35, 0.09, 0.03, c, c, 1, 18, 0.5);
  }
  private flake(p: THREE.Vector3, speed: number) {
    if (this.flakeN >= this.flakeT.length) return;
    const i = this.flakeN++, i3 = i * 3;
    this.flakeP[i3] = p.x; this.flakeP[i3 + 1] = p.y; this.flakeP[i3 + 2] = p.z;
    this.flakeV[i3] = (Math.random() - 0.5) * speed; this.flakeV[i3 + 1] = 1 + Math.random() * speed * 0.7; this.flakeV[i3 + 2] = (Math.random() - 0.5) * speed;
    this.flakeT[i] = 0.9 + Math.random() * 0.8; this.flakeR[i] = Math.random() * 6;
  }

  /** Bullet impact by surface: robot/metal = sparks + flakes, ground = dust puff, water = splash. */
  impact(p: THREE.Vector3, kind: 'robot' | 'metal' | 'ground') {
    if (kind !== 'ground') {
      this.spark(p, 5, this.tc2.set('#fff2a8'), 5);
      for (let i = 0; i < this.n(2); i++) this.flake(p, 4);
      return;
    }
    if (p.y < WATER + 0.35 && height(p.x, p.z) < WATER) { // water splash
      const w = this.tc.set('#e8f6ff');
      for (let i = 0; i < this.n(5); i++) this.soft.emit(p, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5, 0.6, 0.18, 0.4, w, w, 0.8, 12, 0.5);
      return;
    }
    const d0 = this.tc.set('#d8b48c'), d1 = this.tc2.set('#c9a888');
    for (let i = 0; i < this.n(3); i++) this.soft.emit(p, (Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2, 0.7 + Math.random() * 0.4, 0.22, 0.75, d0, d1, 0.55, 0.6, 1.5);
    this.spark(p, 2, this.tc.set('#ffdca0'), 3);
  }

  private ring(p: THREE.Vector3, r0: number, r1: number, life: number, dir?: THREE.Vector3) {
    const g = this.rings.find((x) => !x.on); if (!g) return;
    g.on = true; g.t = 0; g.life = life; g.r = r1; g.m.visible = true; g.m.position.copy(p);
    if (dir) g.m.quaternion.setFromUnitVectors(this.tv.set(0, 1, 0), dir); else g.m.quaternion.identity();
    g.m.scale.setScalar(r0);
    (g.m.material as THREE.MeshBasicMaterial).color.copy(dir ? this.tc.set('#a8c4ff').multiplyScalar(2) : this.tc.set('#c89060').multiplyScalar(0.6));
  }

  breakApart(parts: THREE.Mesh[], vel: THREE.Vector3, push: THREE.Vector3) {
    for (const p of parts) {
      let d = this.debris.find((x) => !x.on);
      if (!d) { if (this.debris.length >= 520) { d = this.debris.reduce((a, b) => (a.t < b.t ? a : b)); } else { const m = new THREE.Mesh(); m.castShadow = true; this.root.add(m); d = { m, v: new THREE.Vector3(), av: new THREE.Vector3(), t: 0, on: false }; this.debris.push(d); } }
      p.updateWorldMatrix(true, false);
      d.m.geometry = p.geometry; d.m.material = p.material as THREE.Material; d.m.visible = true;
      p.matrixWorld.decompose(d.m.position, d.m.quaternion, d.m.scale);
      d.v.copy(vel).add(push); d.v.x += (Math.random() - 0.5) * 5; d.v.y += 2 + Math.random() * 5; d.v.z += (Math.random() - 0.5) * 5;
      d.av.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5); d.t = 9 + Math.random() * 2; d.on = true;
    }
  }

  explosion(p: THREE.Vector3, r: number, kind: BoomKind = 'rocket') {
    const M = this.partMul, arc = kind === 'grenade';
    // 1. bright core flash
    if (!this.reduceMotion) this.add.emit(p, 0, 0, 0, 0.09, r * 0.45, r * 0.7, this.tc.setRGB(2.2, 1.5, 0.8), this.tc2.setRGB(1.4, 0.6, 0.2), 0.8, 0, 0, 0);
    // 2. expanding fireball (orange -> red)
    const f0 = arc ? this.tc.setRGB(0.9, 1.4, 2.4) : this.tc.setRGB(1.9, 0.85, 0.25), f1 = arc ? this.tc2.setRGB(0.2, 0.35, 0.9) : this.tc2.setRGB(0.7, 0.14, 0.04);
    for (let i = 0; i < Math.round(9 * M); i++) {
      const a = Math.random() * 6.28, s = Math.random() * r * 0.8;
      this.add.emit(this.tv.set(p.x + Math.cos(a) * s * 0.3, p.y + Math.random() * r * 0.2, p.z + Math.sin(a) * s * 0.3), Math.cos(a) * s * 1.6, 1 + Math.random() * 2.5, Math.sin(a) * s * 1.6, 0.45 + Math.random() * 0.3, r * 0.25, r * (0.5 + Math.random() * 0.25), f0, f1, 0.75, -1.5, 2.5, 0);
    }
    // 3. soft dark smoke that rises and fades
    const s0 = this.tc.set('#2e2522'), s1 = this.tc2.set('#7a6c64');
    for (let i = 0; i < Math.round(10 * M); i++) {
      const a = Math.random() * 6.28, s = Math.random() * r * 0.5;
      this.soft.emit(this.tv.set(p.x + Math.cos(a) * s, p.y + Math.random() * r * 0.4, p.z + Math.sin(a) * s), Math.cos(a) * 1.2, 1.4 + Math.random() * 1.6, Math.sin(a) * 1.2, 2.4 + Math.random() * 1.4, r * 0.45, r * (1.3 + Math.random() * 0.6), s0, s1, 0.62, -0.3, 0.8, 0, 0.12);
    }
    // 4. shock ring on the ground + sparks + flakes
    const gh = height(p.x, p.z);
    if (p.y - gh < r) this.ring(this.tv.set(p.x, gh + 0.15, p.z), 0.4, r * 1.7, 0.35);
    this.spark(p, 36, arc ? this.tc.set('#a9d8ff') : this.tc.set('#ffcf6a'), 16);
    for (let i = 0; i < Math.round(12 * M); i++) this.flake(p, 10);
    // 5. lingering scorch mark (fades after ~8 s)
    if (p.y - gh < 2 && gh > WATER) {
      const sc = this.scorches.find((x) => !x.on) ?? this.scorches.reduce((a, b) => (a.t > b.t ? a : b));
      sc.on = true; sc.t = 0; sc.m.visible = true; sc.m.position.set(p.x, gh + 0.06, p.z);
      sc.m.quaternion.setFromUnitVectors(this.tv.set(0, 1, 0), normalAt(p.x, p.z)); sc.m.scale.setScalar(r * 0.55 * (0.8 + Math.random() * 0.4));
    }
    // 6. arc grenade: electric arcs
    if (arc) { const a = this.arcs.find((x) => !x.on); if (a) { a.on = true; a.t = 0; a.p.copy(p); a.r = r; a.l.visible = true; } }
    // 7. light
    if (this.lightsOn && !this.reduceMotion) { this.boomLight.color.set(arc ? '#8fc4ff' : '#ffa64d'); this.boomLight.position.copy(p).y += 1.5; this.boomLight.intensity = 50 * r; this.boomT = 0.4; }
    // 8. camera shake by distance
    const dist = this.camPos.distanceTo(p);
    if (!this.reduceMotion && dist < 45) this.shake = Math.min(1.4, this.shake + (1 - dist / 45) * (kind === 'vehicle' ? 1.3 : 0.9));
  }

  smoke(p: THREE.Vector3, s: number) {
    const c0 = this.tc.set('#5e534e'), c1 = this.tc2.set('#9a8f88');
    this.soft.emit(p, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 0.8, s * 0.5, s * 1.6, c0, c1, 0.5, -0.2, 0.6, 0, 0.1);
  }
  /** Rocket exhaust: small flame + light smoke puff. */
  trail(p: THREE.Vector3, dir: THREE.Vector3) {
    this.add.emit(p, -dir.x * 3, -dir.y * 3, -dir.z * 3, 0.08, 0.35, 0.15, this.tc.setRGB(3.5, 2.2, 0.8), this.tc2.setRGB(1.5, 0.4, 0.1), 1);
    if (Math.random() < 0.7 * this.partMul) this.soft.emit(p, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.5, 0.15, 0.7, this.tc.set('#d8d0ca'), this.tc2.set('#a89c94'), 0.45, -0.2, 0.5);
  }
  /** Black smoke column from a wreck or a badly damaged vehicle. */
  wreckSmoke(p: THREE.Vector3) {
    this.soft.emit(p, (Math.random() - 0.5) * 0.5, 1.6 + Math.random(), (Math.random() - 0.5) * 0.5, 2.2 + Math.random(), 0.6, 2.4, this.tc.set('#221c1a'), this.tc2.set('#5a504c'), 0.55, -0.2, 0.4, 0, 0.1);
    if (Math.random() < 0.3) this.add.emit(p, 0, 1.5, 0, 0.3, 0.5, 0.2, this.tc.setRGB(3, 1.4, 0.4), this.tc2.setRGB(1, 0.2, 0), 0.8);
  }
  /** Tan dust puff (feet, landings, wheels, dust devils). */
  dust(p: THREE.Vector3, vx: number, vy: number, vz: number, s = 1) {
    if (Math.random() > this.partMul) return;
    this.soft.emit(p, vx, vy, vz, 0.9 + Math.random() * 0.6, 0.25 * s, 1.3 * s, this.tc.set('#b9a383'), this.tc2.set('#d8c8ae'), 0.32, -0.15, 1.2, 0, 0.1);
  }
  /** Big slow smoke plume far away on the horizon (ambient battle). */
  distantSmoke(p: THREE.Vector3) {
    this.soft.emit(p, (Math.random() - 0.5) * 1.5, 3 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 9 + Math.random() * 4, 5, 22, this.tc.set('#3d3634'), this.tc2.set('#8a8280'), 0.4, -0.05, 0.1, 0, 0.15);
  }
  exhaust(p: THREE.Vector3) {
    this.soft.emit(p, (Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4, 0.9, 0.12, 0.55, this.tc.set('#8a807a'), this.tc2.set('#b0a8a2'), 0.3, -0.3, 0.6);
  }

  update(dt: number) {
    for (const t of this.tracers) {
      if (!t.on) continue;
      t.d += dt * t.speed;
      const head = Math.min(t.len, t.d + t.seg), tail = Math.min(t.len, t.d);
      if (tail >= t.len - 0.01) { t.on = false; t.m.visible = false; continue; }
      t.m.scale.z = Math.max(0.01, head - tail); t.m.position.copy(t.from).addScaledVector(t.dir, (head + tail) / 2);
    }
    for (let i = 0; i < this.muzzleLights.length; i++) if (this.mlT[i] > 0) { this.mlT[i] -= dt; if (this.mlT[i] <= 0) this.muzzleLights[i].intensity = 0; }
    if (this.boomT > 0) { this.boomT -= dt; this.boomLight.intensity *= Math.max(0, 1 - dt * 8); if (this.boomT <= 0) this.boomLight.intensity = 0; }
    this.add.update(dt); this.soft.update(dt); this.updateShells(dt);
    for (const g of this.rings) {
      if (!g.on) continue; g.t += dt; const k = g.t / g.life;
      if (k >= 1) { g.on = false; g.m.visible = false; continue; }
      g.m.scale.setScalar(0.4 + (g.r - 0.4) * (1 - (1 - k) ** 3)); (g.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
    for (const s of this.scorches) {
      if (!s.on) continue; s.t += dt;
      if (s.t >= 8) { s.on = false; s.m.visible = false; continue; }
      (s.m.material as THREE.MeshBasicMaterial).opacity = 0.62 * Math.min(1, s.t * 8) * Math.min(1, (8 - s.t) / 2.5);
    }
    for (const a of this.arcs) {
      if (!a.on) continue; a.t += dt;
      if (a.t >= 0.4) { a.on = false; a.l.visible = false; continue; }
      const arr = (a.l.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array; let o = 0;
      for (let b = 0; b < 5; b++) {
        const ang = Math.random() * 6.28, el = (Math.random() - 0.2) * 1.2, R = a.r * (0.6 + Math.random() * 0.6);
        let px = a.p.x, py = a.p.y, pz = a.p.z;
        for (let s = 1; s <= 9; s++) {
          const k = s / 9, j = (1 - k) * 0.5 * a.r * 0.25;
          const nx = a.p.x + Math.cos(ang) * Math.cos(el) * R * k + (Math.random() - 0.5) * j * 2, ny = a.p.y + Math.sin(el) * R * k + (Math.random() - 0.5) * j * 2, nz = a.p.z + Math.sin(ang) * Math.cos(el) * R * k + (Math.random() - 0.5) * j * 2;
          arr[o++] = px; arr[o++] = py; arr[o++] = pz; arr[o++] = nx; arr[o++] = ny; arr[o++] = nz; px = nx; py = ny; pz = nz;
        }
      }
      a.l.geometry.attributes.position.needsUpdate = true;
      (a.l.material as THREE.LineBasicMaterial).opacity = 1 - a.t / 0.4;
    }
    // flakes: swap-remove dead ones so the active set is contiguous
    for (let i = 0; i < this.flakeN; i++) {
      this.flakeT[i] -= dt;
      if (this.flakeT[i] <= 0) {
        const j = --this.flakeN;
        for (let c = 0; c < 3; c++) { this.flakeP[i * 3 + c] = this.flakeP[j * 3 + c]; this.flakeV[i * 3 + c] = this.flakeV[j * 3 + c]; }
        this.flakeT[i] = this.flakeT[j]; this.flakeR[i] = this.flakeR[j]; i--; continue;
      }
      const i3 = i * 3;
      this.flakeV[i3 + 1] -= 20 * dt;
      this.flakeP[i3] += this.flakeV[i3] * dt; this.flakeP[i3 + 1] += this.flakeV[i3 + 1] * dt; this.flakeP[i3 + 2] += this.flakeV[i3 + 2] * dt;
      const g = height(this.flakeP[i3], this.flakeP[i3 + 2]) + 0.03;
      if (this.flakeP[i3 + 1] < g) { this.flakeP[i3 + 1] = g; this.flakeV[i3] *= 0.4; this.flakeV[i3 + 2] *= 0.4; this.flakeV[i3 + 1] = 0; } else this.flakeR[i] += dt * 12;
      this.tq.setFromAxisAngle(this.tv.set(0.6, 0.8, 0).normalize(), this.flakeR[i]);
      this.tm.compose(this.tv.set(this.flakeP[i3], this.flakeP[i3 + 1], this.flakeP[i3 + 2]), this.tq, this.tv2.set(1, 1, 1));
      this.flakes.setMatrixAt(i, this.tm);
    }
    this.flakes.count = this.flakeN; this.flakes.instanceMatrix.needsUpdate = true;
    for (const d of this.debris) {
      if (!d.on) continue;
      d.t -= dt;
      if (d.t <= 0) { d.on = false; d.m.visible = false; continue; }
      const g = height(d.m.position.x, d.m.position.z) + 0.1;
      if (d.m.position.y > g || d.v.y > 0) {
        d.v.y -= 20 * dt; d.m.position.addScaledVector(d.v, dt);
        d.m.rotation.x += d.av.x * dt; d.m.rotation.y += d.av.y * dt; d.m.rotation.z += d.av.z * dt;
        if (d.m.position.y < g) { d.m.position.y = g; d.v.y = Math.abs(d.v.y) * 0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.av.multiplyScalar(0.5); if (d.v.y < 1) d.v.y = 0; }
      }
      if (d.t < 1) d.m.position.y -= dt * 0.4; // sink away
    }
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }
  private tv2 = new THREE.Vector3();
}
