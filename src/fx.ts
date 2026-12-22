import * as THREE from 'three';
import { rimMaterial } from './style3d';
import { height, normalAt, WATER, floorAt } from './terrain';
import { surfaceAt, type Mat } from './surface';

/** what comes off a surface when a bullet strikes it */
interface Chip { dust: string; dust2: string; puffs: number; size: number; alpha: number; spark: number; chips: number; chip: string; long: number; halo: string }
const CHIP: Record<Mat, Chip> = {
  stone: { dust: '#efe4d0', dust2: '#d6c8b2', puffs: 5, size: 0.8, alpha: 0.6, spark: 2, chips: 4, chip: '#e6d8c0', long: 1, halo: '#cfc0a8' },
  wood: { dust: '#c79b68', dust2: '#a9845c', puffs: 3, size: 0.5, alpha: 0.5, spark: 0, chips: 6, chip: '#d9a869', long: 2.6, halo: '#d8ab72' },
  metal: { dust: '#d8d4cc', dust2: '#a8a49c', puffs: 1, size: 0.35, alpha: 0.35, spark: 8, chips: 1, chip: '#b9c0c6', long: 1, halo: '#d9dde0' },
  cloth: { dust: '#d8c39a', dust2: '#c2ad86', puffs: 5, size: 0.7, alpha: 0.6, spark: 0, chips: 2, chip: '#d8c39a', long: 0.8, halo: '#8d7a5a' },
  sand: { dust: '#e2c596', dust2: '#d0b082', puffs: 6, size: 0.95, alpha: 0.65, spark: 0, chips: 2, chip: '#caa670', long: 0.7, halo: '#b8925e' },
  grass: { dust: '#b89c70', dust2: '#9c8660', puffs: 4, size: 0.75, alpha: 0.55, spark: 0, chips: 3, chip: '#6f7a3a', long: 1.4, halo: '#6d5a3c' },
  snow: { dust: '#ffffff', dust2: '#e8f0f6', puffs: 7, size: 0.95, alpha: 0.75, spark: 0, chips: 2, chip: '#ffffff', long: 0.7, halo: '#c4d2de' },
  leaf: { dust: '#8c9a50', dust2: '#6f7d40', puffs: 1, size: 0.4, alpha: 0.35, spark: 0, chips: 5, chip: '#5f7034', long: 1.1, halo: '#000' },
  rock: { dust: '#cbb9a2', dust2: '#ac9a86', puffs: 4, size: 0.75, alpha: 0.6, spark: 3, chips: 4, chip: '#a08c78', long: 1, halo: '#b7a48e' },
};

// Everything here is pooled: no Mesh/Material is created per shot or explosion.
export type FlashKind = 'rifle' | 'smg' | 'scatter' | 'rail' | 'cannon' | 'mg' | 'carbine' | 'lmg' | 'dmr';
export type BoomKind = 'rocket' | 'grenade' | 'vehicle' | 'shell';

const C = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k);
const TRACER_COL = [C('#5ff0ff', 2.4), C('#ffa040', 2.4), C('#9fb8ff', 4)];

/** daylight on smoke and dust (set with the weather): they are unlit, so without it they glow at dusk and in rain */
export const smokeLight = { value: new THREE.Color(1, 1, 1) };
/** One-draw-call particle system (soft discs and stars) with per-particle colour/alpha/size. */
class PSys {
  N: number; pos: Float32Array; col: Float32Array; size: Float32Array; alpha: Float32Array; shape: Float32Array;
  vel: Float32Array; t: Float32Array; life: Float32Array; s0: Float32Array; s1: Float32Array; c0: Float32Array; c1: Float32Array; a0: Float32Array;
  grav: Float32Array; drag: Float32Array; fadeIn: Float32Array;
  lim: Float32Array; // floor and ceiling (world y): big puffs fade out there instead of being sliced by the ground
  idx = 0; points: THREE.Points; geo: THREE.BufferGeometry;
  constructor(N: number, additive: boolean, scene: THREE.Object3D) {
    this.N = N;
    const f = () => new Float32Array(N);
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = f(); this.alpha = f(); this.shape = f();
    this.vel = new Float32Array(N * 3); this.t = f(); this.life = f(); this.s0 = f(); this.s1 = f(); this.c0 = new Float32Array(N * 3); this.c1 = new Float32Array(N * 3);
    this.a0 = f(); this.grav = f(); this.drag = f(); this.fadeIn = f(); this.lim = new Float32Array(N * 2);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('shape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('lim', new THREE.BufferAttribute(this.lim, 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -999;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 }, uLight: additive ? { value: new THREE.Color(1, 1, 1) } : smokeLight },
      vertexShader: `
        attribute float size; attribute float alpha; attribute float shape; attribute vec3 color; attribute vec2 lim;
        uniform float uScale; varying vec3 vC; varying float vA; varying float vS; varying vec2 vLim; varying float vH; varying float vSeed;
        void main(){ vC = color; vA = alpha; vS = shape; vH = size * 0.5; vLim = lim - position.y; vSeed = fract(float(gl_VertexID) * 0.618) * 6.283;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = alpha <= 0.001 ? 0.0 : size * uScale / max(0.5, -mv.z); }`,
      fragmentShader: `
        varying vec3 vC; varying float vA; varying float vS; varying vec2 vLim; varying float vH; varying float vSeed; uniform vec3 uLight;
        void main(){
          vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c);
          float a; vec3 col = vC * uLight;
          if (vS < 0.5) {
            float puff = smoothstep(0.35, 1.0, vH);                          // big ones: a lumpy edge, light from above, no cut at floor and ceiling
            float an = atan(c.y, c.x); r += puff * (0.1 * sin(an * 3.0 + vSeed) + 0.07 * sin(an * 5.0 - vSeed * 2.0)) * r;
            a = smoothstep(1.0, 0.15, r);
            float y = -c.y * vH, f = min(1.0, vH * 0.6);
            a *= mix(1.0, smoothstep(vLim.x, vLim.x + f, y) * (1.0 - smoothstep(vLim.y - f, vLim.y, y)), puff);
            col *= mix(1.0, 0.86 - c.y * 0.24, puff);
          }
          else { float ang = atan(c.y, c.x);                                  // star flash
            float sp = pow(abs(cos(ang * 2.0 + vS)), 14.0);
            a = clamp(smoothstep(1.0, 0.0, r) * (sp * 0.9 + smoothstep(0.45, 0.0, r)), 0.0, 1.0); }
          if (a * vA < 0.004) discard;
          gl_FragColor = vec4(col, a * vA);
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
    this.lim[i * 2] = -1e4; this.lim[i * 2 + 1] = 1e4;
    this.size[i] = s0; this.alpha[i] = fadeIn > 0 ? 0 : a0; this.col[i3] = c0.r; this.col[i3 + 1] = c0.g; this.col[i3 + 2] = c0.b;
  }
  /** floor and ceiling for the particle emitted last */
  clip(floor: number, ceil = 1e4) { this.lim[this.idx * 2] = floor; this.lim[this.idx * 2 + 1] = ceil; }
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
    for (const n of ['position', 'color', 'size', 'alpha', 'shape', 'lim']) (this.geo.attributes[n] as THREE.BufferAttribute).needsUpdate = true;
  }
}

function tracerMaterial(col: THREE.Color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: col } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vUv;
      void main(){ float across = 1.0 - abs(vUv.x - 0.5) * 2.0; float core = smoothstep(0.55, 1.0, across);
        float a = smoothstep(0.0, 0.6, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * (smoothstep(0.0, 1.0, across) * 0.7 + core * 0.8); // soft, rounded ends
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
/** Noise-displaced fireball that boils from yellow-white through orange to dark smoke (never pure white). */
function fireballMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uK: { value: 0 }, uSeed: { value: 0 }, uBlue: { value: 0 } },
    vertexShader: `uniform float uK, uSeed; varying float vN; varying vec3 vNrm; varying vec3 vV; varying float vY;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){ vec3 p = position;
        float n = n3(p * 1.7 + uSeed) ; vN = n;
        float n2 = n3(p * 4.3 - uSeed); vN = n * 0.65 + n2 * 0.35; p *= 0.68 + n * 0.5 + n2 * 0.2;   // billows on billows
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vNrm = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = normal.y;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK, uBlue; varying float vN; varying vec3 vNrm; varying vec3 vV; varying float vY;
      void main(){
        float facing = clamp(dot(vNrm, vV), 0.0, 1.0);
        float heat = facing * 0.75 + vN * 0.35 + vY * 0.15 - uK * 1.25;       // centre hot, edge and age cool
        vec3 c = vec3(0.10, 0.07, 0.06);                                        // sooty edge
        c = mix(c, vec3(0.85, 0.24, 0.05), smoothstep(0.02, 0.34, heat));
        c = mix(c, vec3(1.5, 0.62, 0.16), smoothstep(0.28, 0.6, heat));
        c = mix(c, vec3(2.0, 1.45, 0.7), smoothstep(0.55, 0.95, heat));         // white-hot core
        if (uBlue > 0.5) c = c.bgr * vec3(0.7, 1.0, 1.3);
        // cools into a round, top-lit grey smoke puff
        vec3 smoke = mix(vec3(0.10, 0.09, 0.085), vec3(0.36, 0.33, 0.30), smoothstep(-0.3, 0.8, vY)) * (0.7 + vN * 0.6);
        c = mix(c, smoke, smoothstep(0.12, 0.42, uK));
        float edge = smoothstep(0.0, 0.45, facing);                            // soft silhouette
        float a = edge * (1.0 - smoothstep(0.7, 1.0, uK));
        gl_FragColor = vec4(c, a);
      }`,
  });
}
interface Fireball { m: THREE.Mesh; t: number; life: number; r: number; on: boolean }
interface Chunk { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; av: THREE.Vector3; t: number; s: number; smoke: number }
interface Debris { m: THREE.Mesh; v: THREE.Vector3; av: THREE.Vector3; t: number; on: boolean }

export class FX {
  scene: THREE.Scene; root!: THREE.Group;
  add: PSys; soft: PSys;
  tracers: Tracer[] = []; rings: Ring[] = []; scorches: Scorch[] = []; arcs: Arc[] = []; debris: Debris[] = [];
  flakes: THREE.InstancedMesh; flakeP: Float32Array; flakeV: Float32Array; flakeT: Float32Array; flakeR: Float32Array; flakeN = 0; private flakeS!: Float32Array; private flakeW!: Float32Array; private flakeCol!: Float32Array; private flakeC = new THREE.Color(); private sn = new THREE.Vector3(); private decalHalo!: THREE.InstancedBufferAttribute;
  muzzleLights: THREE.PointLight[] = []; mlT: number[] = []; mlI = 0;
  boomLight = new THREE.PointLight('#ffa64d', 0, 30, 1.6); boomT = 0;
  eye = new THREE.Vector3(); // the camera: debris right in front of it is not drawn
  fireballs: Fireball[] = []; chunks: Chunk[] = []; chunkMesh!: THREE.InstancedMesh;
  decals!: THREE.InstancedMesh; decalBirth!: THREE.InstancedBufferAttribute; decalI = 0; time = 0;
  shake = 0; reduceMotion = false; partMul = 1; lightsOn = true;
  // ejected casings / spent energy cells: pooled instanced meshes with bounce physics, fade by shrinking
  shellMesh: Record<'brass' | 'cell' | 'shell', THREE.InstancedMesh> = {} as any; shells: { k: 'brass' | 'cell' | 'shell'; sz: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; av: THREE.Vector3; t: number }[] = [];
  camPos = new THREE.Vector3();
  private tv = new THREE.Vector3(); private tc = new THREE.Color(); private tc2 = new THREE.Color(); private tm = new THREE.Matrix4(); private tq = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group(); scene.add(this.root);
    this.add = new PSys(1400, true, this.root as any);
    this.soft = new PSys(1800, false, this.root as any);
    const tg = tracerGeo(); const tmats = TRACER_COL.map(tracerMaterial);
    for (let i = 0; i < 180; i++) { const m = new THREE.Mesh(tg, tmats[0]); m.visible = false; m.frustumCulled = false; m.renderOrder = 3; this.root.add(m); this.tracers.push({ m, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, d: 0, seg: 0, speed: 0, on: false, w: 1 }); }
    (this as any).tmats = tmats;
    const rg = new THREE.RingGeometry(0.82, 1, 40); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: C('#ffd8a0', 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.visible = false; this.root.add(m); this.rings.push({ m, t: 0, life: 0.45, r: 1, on: false }); }
    const sg = new THREE.CircleGeometry(1, 14); sg.rotateX(-Math.PI / 2);
    const scTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.beginPath(); const a = Math.random() * 6.28, r = 16 + Math.random() * 16; x.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2 + Math.random() * 5, 0, 6.28); x.fill(); } return new THREE.CanvasTexture(cv); })();
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: scTex, color: '#1c1512', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.visible = false; this.root.add(m); this.scorches.push({ m, t: 0, on: false }); }
    for (let i = 0; i < 6; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 9 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: C('#b8e4ff', 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      l.visible = false; l.frustumCulled = false; this.root.add(l); this.arcs.push({ l, t: 0, p: new THREE.Vector3(), r: 1, on: false });
    }
    // metal flakes (instanced)
    const NF = 260;
    this.flakes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.03, 0.07), new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), NF);
    this.flakeS = new Float32Array(NF).fill(1); this.flakeW = new Float32Array(NF).fill(1); this.flakeCol = new Float32Array(NF * 3).fill(0.6); this.flakes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NF * 3).fill(1), 3);
    this.flakes.count = 0; this.flakes.frustumCulled = false; this.flakes.castShadow = false; this.root.add(this.flakes);
    this.flakeP = new Float32Array(NF * 3); this.flakeV = new Float32Array(NF * 3); this.flakeT = new Float32Array(NF); this.flakeR = new Float32Array(NF);
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight('#ffd27a', 0, 14, 1.8); this.root.add(l); this.muzzleLights.push(l); this.mlT.push(0); }
    this.root.add(this.boomLight);
    const sgeo = { brass: new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6), cell: new THREE.BoxGeometry(0.03, 0.03, 0.06), shell: new THREE.CylinderGeometry(0.022, 0.022, 0.08, 8) };
    const smat = { brass: new THREE.MeshStandardMaterial({ color: '#d8a64e', metalness: 0.9, roughness: 0.3 }), cell: new THREE.MeshStandardMaterial({ color: '#59d6e6', emissive: new THREE.Color('#2bbfd0'), emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.4 }), shell: new THREE.MeshStandardMaterial({ color: '#b8352a', metalness: 0.3, roughness: 0.5 }) };
    // fireball puffs (pool of 28: each blast is a small cluster of them)
    const fg = new THREE.IcosahedronGeometry(1, 3);
    for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(fg, fireballMaterial()); m.visible = false; m.renderOrder = 2; m.frustumCulled = false; this.root.add(m); this.fireballs.push({ m, t: 0, life: 1, r: 1, on: false }); }
    // bouncing debris chunks (one instanced draw)
    this.chunkMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), rimMaterial(0.35, { vertexColors: false, color: '#8a7a70', key: 'chunk' }), 90);
    this.chunkMesh.count = 0; this.chunkMesh.frustumCulled = false; this.chunkMesh.castShadow = true; this.root.add(this.chunkMesh);
    // bullet-impact decals on the ground: pool of 200, fade after ~20 s
    { const N = 200; const g = new THREE.CircleGeometry(0.11, 10); g.rotateX(-Math.PI / 2);
      this.decalBirth = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(-999), 1); g.setAttribute('aBirth', this.decalBirth); this.decalHalo = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('aHalo', this.decalHalo);
      const m = new THREE.MeshBasicMaterial({ color: '#1a1410', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
      const tU = { value: 0 }; (this as any).decalT = tU;
      m.onBeforeCompile = (sh) => { sh.uniforms.uT = tU;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBirth; attribute vec3 aHalo; uniform float uT; varying float vA; varying vec2 vL; varying vec3 vH; varying float vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = clamp(1.0 - (uT - aBirth - 14.0) / 6.0, 0.0, 1.0) * step(0.0, uT - aBirth); vL = position.xz / 0.11; vH = aHalo * 0.72; vP = aBirth * 7.3;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA; varying vec2 vL; varying vec3 vH; varying float vP;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float a = atan(vL.y, vL.x), r = length(vL) * (1.0 + 0.13 * sin(a * 3.0 + vP) + 0.09 * sin(a * 7.0 - vP * 1.7)); float core = 1.0 - smoothstep(0.24, 0.4, r); vec4 diffuseColor = vec4(mix(vH, diffuse, core), opacity * vA * mix(0.55 * (1.0 - smoothstep(0.62, 0.95, r)), 0.95, core)); // dark hole in a chipped rim'); };
      this.decals = new THREE.InstancedMesh(g, m, N); this.decals.frustumCulled = false;
      for (let i = 0; i < N; i++) { this.tm.makeTranslation(0, -999, 0); this.decals.setMatrixAt(i, this.tm); }
      this.root.add(this.decals); }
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
      const gh = floorAt(s.p.x, s.p.z, s.p.y) + 0.02;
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
    t.m.material = tm[team];
    t.w = kind === 'rail' ? 0.1 : kind === 'cannon' ? 0.14 : kind === 'scatter' ? 0.045 : kind === 'dmr' || kind === 'lmg' ? 0.085 : 0.065;
    t.speed = kind === 'rail' ? 700 : 420;
    t.seg = Math.min(len, kind === 'rail' ? 7 : 3.2);
    t.from.copy(from); t.dir.copy(to).sub(from).normalize(); t.len = len; t.d = 0; t.on = true;
    t.m.visible = true; t.m.position.copy(from); t.m.lookAt(to); t.m.scale.set(t.w, t.w, 0.01);
  }

  /** Muzzle flash: additive star + short light. dir = firing direction. */
  flash(p: THREE.Vector3, kind: FlashKind = 'rifle', dir?: THREE.Vector3, light = true, sc = 1) {
    const rot = Math.random() * 3;
    const col = this.tc.set('#ffd9a0').multiplyScalar(sc < 0.6 ? 1.7 : 3);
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
    }
    if (light && this.lightsOn && !this.reduceMotion) {
      const i = this.mlI = (this.mlI + 1) % this.muzzleLights.length; const l = this.muzzleLights[i];
      l.color.set('#ffc870'); l.position.copy(p); if (sc < 1 && dir) l.position.addScaledVector(dir, 1.4); l.intensity = kind === 'cannon' ? 40 : sc < 1 ? 3 : 8; this.mlT[i] = 0.06;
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
    this.flakeS[i] = this.flakeW[i] = 1; this.flakeC.set('#b9c0c6').toArray(this.flakeCol, i3);
    this.flakeT[i] = 0.9 + Math.random() * 0.8; this.flakeR[i] = Math.random() * 6;
  }

  /** Bullet impact by surface: robot/metal = sparks + flakes, ground = dust puff, water = splash. */
  impact(p: THREE.Vector3, kind: 'robot' | 'metal' | 'ground', col?: THREE.Color): string {
    if (kind === 'robot') { this.tuft(p, col ?? this.tc2.set('#c8c0b0')); return ''; } // soldier: cloth tuft + dust, no blood
    if (kind !== 'ground') {
      this.spark(p, 5, this.tc2.set('#fff2a8'), 5);
      for (let i = 0; i < this.n(2); i++) this.flake(p, 4);
      return 'metal';
    }
    if (p.y < WATER + 0.35 && height(p.x, p.z) < WATER) { // water splash
      const w = this.tc.set('#e8f6ff');
      for (let i = 0; i < this.n(5); i++) this.soft.emit(p, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5, 0.6, 0.18, 0.4, w, w, 0.8, 12, 0.5);
      return '';
    }
    const h = surfaceAt(p), m = h.mat, n = this.sn.copy(h.n), look = CHIP[m]; this.hole(p, n, m);
    const c0 = this.tc.set(look.dust), c1 = this.tc2.set(look.dust2);
    // a puff straight out of the surface, then chips that fall: splinters, plaster, sparks
    for (let i = 0; i < this.n(look.puffs); i++) { const k = 0.8 + Math.random() * 1.8; this.soft.emit(this.tv.copy(p).addScaledVector(n, 0.05 + Math.random() * 0.16), n.x * k + (Math.random() - 0.5) * 1.3, n.y * k + 0.25 + Math.random() * 0.6, n.z * k + (Math.random() - 0.5) * 0.9, 0.45 + Math.random() * 0.5, 0.1, look.size * (0.7 + Math.random() * 0.6), c0, c1, look.alpha * 0.55, 0.5, 2.6); }
    if (look.spark) this.spark(p, look.spark, this.tc.set('#ffdca0'), 5);
    for (let i = 0; i < this.n(look.chips); i++) this.chip(p, n, look);
    return m;
  }

  /** a crate or a fence goes to pieces: planks, splinters and dust */
  shatter(p: THREE.Vector3, m: Mat, n = 16) {
    const look = CHIP[m]; this.sn.set(0, 1, 0);
    for (let i = 0; i < this.n(n); i++) { this.tv.set(p.x + (Math.random() - 0.5) * 0.9, p.y + (Math.random() - 0.4) * 0.8, p.z + (Math.random() - 0.5) * 0.9); this.chip(this.tv, this.sn.set((Math.random() - 0.5) * 1.6, 0.7, (Math.random() - 0.5) * 1.6), i % 3 ? look : { ...look, long: look.long * 2.4 }, 1); }
    const c0 = this.tc.set(look.dust), c1 = this.tc2.set(look.dust2); for (let i = 0; i < this.n(9); i++) this.soft.emit(p, (Math.random() - 0.5) * 3, 0.4 + Math.random() * 1.4, (Math.random() - 0.5) * 3, 0.8 + Math.random() * 0.6, 0.3, 1.5, c0, c1, 0.5, 0.2, 2);
  }
  /** a splinter, a bit of plaster, a clod: thrown out along the surface normal */
  private chip(p: THREE.Vector3, n: THREE.Vector3, look: Chip, w = 0.55) {
    if (this.flakeN >= this.flakeT.length) return; const i = this.flakeN, i3 = i * 3; this.flake(p, 3); const k = 2 + Math.random() * 3.5;
    this.flakeV[i3] = n.x * k + (Math.random() - 0.5) * 2.6; this.flakeV[i3 + 1] = n.y * k + 0.6 + Math.random() * 2; this.flakeV[i3 + 2] = n.z * k + (Math.random() - 0.5) * 2.6; this.flakeS[i] = look.long; this.flakeW[i] = w * (0.7 + Math.random() * 0.6); this.flakeC.set(look.chip).toArray(this.flakeCol, i3);
  }
  /** bullet hole on any surface, turned to face out of it */
  private hole(p: THREE.Vector3, n: THREE.Vector3, m: Mat) {
    if (p.y < WATER || m === 'grass' || m === 'leaf') return; const i = this.decalI = (this.decalI + 1) % this.decals.count, s = (m === 'snow' || m === 'sand' ? 1.3 : m === 'metal' ? 0.45 : m === 'wood' ? 0.5 : 0.65) * (0.8 + Math.random() * 0.45);
    this.tq.setFromUnitVectors(this.tv.set(0, 1, 0), n); this.tm.compose(this.tv.copy(p).addScaledVector(n, 0.012), this.tq, this.tv2.set(s, 1, s));
    this.decals.setMatrixAt(i, this.tm); this.decals.instanceMatrix.needsUpdate = true; this.decalBirth.setX(i, this.time); this.decalBirth.needsUpdate = true; this.decalHalo.setXYZ(i, ...this.tc.set(CHIP[m].halo).toArray() as [number, number, number]); this.decalHalo.needsUpdate = true;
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
    const M = this.partMul, arc = false;
    const gh = floorAt(p.x, p.z, p.y), onGround = p.y - gh < r;
    // 1. small hot core (kept small and short so a close explosion never whites out the screen)
    if (!this.reduceMotion) this.add.emit(p, 0, 0, 0, 0.07, r * 0.3, r * 0.5, this.tc.setRGB(1.8, 1.25, 0.65), this.tc2.setRGB(1.2, 0.5, 0.15), 0.7, 0, 0, 0);
    // 2. fireball: billows that burn from white-hot to orange, turn to soot and rise
    const nPuff = kind === 'vehicle' ? 6 : kind === 'grenade' || r < 3 ? 4 : 5;
    for (let k = 0; k < nPuff; k++) {
      const f = this.fireballs.find((x) => !x.on) ?? this.fireballs.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
      const a = (k / nPuff) * 6.28 + Math.random() * 0.6, d = k === 0 ? 0 : r * (0.28 + Math.random() * 0.18);
      f.on = true; f.t = -k * 0.03; f.life = (kind === 'vehicle' ? 1.5 : 1.15) + Math.random() * 0.3; f.r = r * (k === 0 ? 0.55 : 0.36 + Math.random() * 0.12);
      f.m.visible = false; f.m.position.set(p.x + Math.cos(a) * d, Math.max(p.y, gh + f.r * 0.5) + (k === 0 ? r * 0.1 : Math.random() * r * 0.35), p.z + Math.sin(a) * d); f.m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
      const u = (f.m.material as THREE.ShaderMaterial).uniforms; u.uSeed.value = Math.random() * 50; u.uBlue.value = arc ? 1 : 0; u.uK.value = 0;
    }
    // 3. a few round flame blobs thrown outward
    const f0 = arc ? this.tc.setRGB(0.9, 1.4, 2.4) : this.tc.setRGB(2.0, 1.3, 0.4), f1 = arc ? this.tc2.setRGB(0.2, 0.35, 0.9) : this.tc2.setRGB(1.4, 0.45, 0.12);
    for (let i = 0; i < Math.round(6 * M); i++) {
      const a = Math.random() * 6.28, s = Math.random() * r * 0.8;
      this.add.emit(this.tv.set(p.x + Math.cos(a) * s * 0.3, p.y + Math.random() * r * 0.2, p.z + Math.sin(a) * s * 0.3), Math.cos(a) * s * 2, 1 + Math.random() * 3, Math.sin(a) * s * 2, 0.3 + Math.random() * 0.2, r * 0.22, r * 0.1, f0, f1, 0.9, -1.5, 2.5, 0);
    }
    // 4. dark smoke that spreads and thins out
    const s0 = this.tc.set('#3a3633'), s1 = this.tc2.set('#8d8680');
    const col = kind === 'vehicle' ? 10 : 6;
    for (let i = 0; i < Math.round(col * M); i++) {
      const a = Math.random() * 6.28, s = Math.random() * r * 0.4, up = i / col;
      this.soft.emit(this.tv.set(p.x + Math.cos(a) * s, p.y + r * 0.3 + up * r * 0.6, p.z + Math.sin(a) * s), Math.cos(a) * 0.6, 1.6 + up * 2 + Math.random(), Math.sin(a) * 0.6, 1.8 + Math.random() * 0.8, r * (0.45 + Math.random() * 0.2), r * 1.1, s0, s1, 0.6, -0.2, 0.8, 0, 0.12); if (onGround) this.soft.clip(gh);
    }
    // 5. ground shock: ring + a skirt of dust rolling outward
    if (onGround) {
      this.ring(this.tv.set(p.x, gh + 0.15, p.z), 0.4, r * 1.9, 0.4);
      const d0 = this.tc.set('#d8c0a0'), d1 = this.tc2.set('#f0e4d0');
      for (let i = 0; i < Math.round(14 * M); i++) { const a = (i / 14) * 6.28 + Math.random() * 0.3; this.soft.emit(this.tv.set(p.x + Math.cos(a) * r * 0.3, gh + 0.3, p.z + Math.sin(a) * r * 0.3), Math.cos(a) * r * 2.2, 0.4 + Math.random(), Math.sin(a) * r * 2.2, 1.2 + Math.random() * 0.6, r * 0.25, r * 0.8, d0, d1, 0.5, 0, 2.2, 0, 0.05); this.soft.clip(gh); }
    }
    this.spark(p, 14, arc ? this.tc.set('#a9d8ff') : this.tc.set('#ffcf6a'), 12);
    // 6. bouncing debris chunks (rock/metal) that trail a little smoke
    for (let i = 0; i < Math.round((kind === 'vehicle' ? 10 : 6) * M); i++) {
      if (this.chunks.length >= 90) this.chunks.shift();
      const a = Math.random() * 6.28, sp = 4 + Math.random() * 7;
      this.chunks.push({ p: p.clone().setY(Math.max(p.y, gh + 0.3)), v: new THREE.Vector3(Math.cos(a) * sp, 6 + Math.random() * 8, Math.sin(a) * sp), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), av: new THREE.Vector3(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6), t: 3.5 + Math.random() * 2, s: 0.08 + Math.random() * 0.16 * (kind === 'vehicle' ? 1.6 : 1), smoke: 0.9 });
    }
    // 7. scorch mark
    if (p.y - gh < 2 && gh > WATER) {
      const sc = this.scorches.find((x) => !x.on) ?? this.scorches.reduce((a, b) => (a.t > b.t ? a : b));
      sc.on = true; sc.t = 0; sc.m.visible = true; sc.m.position.set(p.x, gh + 0.06, p.z);
      sc.m.quaternion.setFromUnitVectors(this.tv.set(0, 1, 0), normalAt(p.x, p.z)); sc.m.scale.setScalar(r * 0.42 * (0.8 + Math.random() * 0.4)); sc.m.rotateY(Math.random() * 6.28);
    }
    if (arc) { const a = this.arcs.find((x) => !x.on); if (a) { a.on = true; a.t = 0; a.p.copy(p); a.r = r; a.l.visible = true; } }
    if (this.lightsOn && !this.reduceMotion) { this.boomLight.color.set(arc ? '#8fc4ff' : '#ffa64d'); this.boomLight.position.copy(p).y += 1.5; this.boomLight.intensity = 40 * r; this.boomT = 0.45; }
    const dist = this.camPos.distanceTo(p);
    if (!this.reduceMotion && dist < 45) this.shake = Math.min(1.4, this.shake + (1 - dist / 45) * (kind === 'vehicle' ? 1.3 : 0.9));
  }

  /** flames licking off a badly damaged vehicle or a burning wreck */
  fire(p: THREE.Vector3, s = 1) {
    this.add.emit(this.tv.set(p.x + (Math.random() - 0.5) * 0.6 * s, p.y, p.z + (Math.random() - 0.5) * 0.6 * s), (Math.random() - 0.5) * 0.5, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.5, 0.45 + Math.random() * 0.25, 0.45 * s, 0.15 * s, this.tc.setRGB(1.8, 0.8, 0.22), this.tc2.setRGB(0.8, 0.15, 0.03), 0.8, -1, 0.5);
  }

  smoke(p: THREE.Vector3, s: number) {
    const c0 = this.tc.set('#4f4a46'), c1 = this.tc2.set('#a19a93');
    this.soft.emit(p, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 0.8, s * 0.5, s * 1.6, c0, c1, 0.5, -0.2, 0.6, 0, 0.1);
  }
  /** smoke grenade: n new puffs somewhere in a ball of radius r (n may be a fraction) */
  cloud(x: number, y: number, z: number, r: number, n: number, floor = -1e4, ceil = 1e4) {
    for (n = n + Math.random(); n >= 1; n--) {
      const a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * r * 0.72; this.tv.set(x + Math.cos(a) * q, y - 1.2 + Math.random() * r * 0.62, z + Math.sin(a) * q);
      const g = 0.4 + Math.random() * 0.12; this.soft.emit(this.tv, Math.cos(a) * 0.25, 0.08, Math.sin(a) * 0.25, 5.4 + Math.random() * 1.8, 3, 5.6, this.tc.setRGB(g, g * 0.985, g * 0.95), this.tc2.setRGB(g * 0.9, g * 0.89, g * 0.87), 0.96, 0, 0.3, 0, 0.1); this.soft.clip(floor, ceil);
    }
  }
  /** Rocket exhaust: small flame + light smoke puff. */
  trail(p: THREE.Vector3, dir: THREE.Vector3) {
    this.add.emit(p, -dir.x * 3, -dir.y * 3, -dir.z * 3, 0.08, 0.35, 0.15, this.tc.setRGB(3.5, 2.2, 0.8), this.tc2.setRGB(1.5, 0.4, 0.1), 1);
    if (Math.random() < 0.7 * this.partMul) this.soft.emit(p, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.5, 0.15, 0.7, this.tc.set('#d8d0ca'), this.tc2.set('#a89c94'), 0.45, -0.2, 0.5);
  }
  /** Black smoke column from a wreck or a badly damaged vehicle. */
  wreckSmoke(p: THREE.Vector3) {
    this.soft.emit(p, (Math.random() - 0.5) * 0.5, 1.6 + Math.random(), (Math.random() - 0.5) * 0.5, 2.2 + Math.random(), 0.6, 2.4, this.tc.set('#2c2927'), this.tc2.set('#7d7772'), 0.55, -0.2, 0.4, 0, 0.1);
    if (Math.random() < 0.3) this.add.emit(p, 0, 1.5, 0, 0.3, 0.5, 0.2, this.tc.setRGB(3, 1.4, 0.4), this.tc2.setRGB(1, 0.2, 0), 0.8);
  }
  /** Cloth tuft on a soldier hit: a couple of small fabric-coloured puffs and a little dust (no blood). */
  tuft(p: THREE.Vector3, col: THREE.Color) {
    const c0 = this.tc.copy(col).lerp(this.tc2.set('#b9ab95'), 0.35), c1 = this.tc2.set('#d8ccb8');
    for (let i = 0; i < this.n(3); i++) this.soft.emit(p, (Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6, 0.45 + Math.random() * 0.25, 0.07, 0.04, c0, c0, 1, 6, 1.5);
    for (let i = 0; i < this.n(2); i++) this.soft.emit(p, (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.6, 0.15, 0.5, c1, c1, 0.4, -0.2, 1.5);
  }
  /** Tan dust puff (feet, landings, wheels, dust devils). */
  dust(p: THREE.Vector3, vx: number, vy: number, vz: number, s = 1) {
    if (Math.random() > this.partMul) return;
    this.soft.emit(p, vx, vy, vz, 0.9 + Math.random() * 0.6, 0.25 * s, 1.3 * s, this.tc.set('#b9a383'), this.tc2.set('#d8c8ae'), 0.32, -0.15, 1.2, 0, 0.1);
  }
  /** White water spray (boat wake). */
  spray(p: THREE.Vector3, vx: number, vy: number, vz: number, s = 1) {
    if (Math.random() > this.partMul) return;
    this.soft.emit(p, vx, vy, vz, 0.7 + Math.random() * 0.4, 0.2 * s, 1.0 * s, this.tc.set('#ffffff'), this.tc2.set('#d6eef2'), 0.55, 4, 1.2, 0, 0.1);
  }
  /** Big slow smoke plume far away on the horizon (ambient battle). */
  distantSmoke(p: THREE.Vector3) {
    this.soft.emit(p, (Math.random() - 0.5) * 1.5, 3 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 9 + Math.random() * 4, 5, 22, this.tc.set('#6a6672'), this.tc2.set('#aeaab4'), 0.4, -0.05, 0.1, 0, 0.15);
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
    this.time += dt; (this as any).decalT.value = this.time;
    this.add.update(dt); this.soft.update(dt); this.updateShells(dt);
    for (const f of this.fireballs) {
      if (!f.on) continue; f.t += dt; if (f.t < 0) continue; f.m.visible = true; const k = f.t / f.life;
      if (k >= 1) { f.on = false; f.m.visible = false; continue; }
      const pop = 1 - (1 - Math.min(1, k * 5)) ** 3; // fast pop, then a slow shrink as the smoke rises
      f.m.scale.setScalar(f.r * (0.3 + 0.8 * pop) * (1 - 0.55 * Math.max(0, (k - 0.35) / 0.65)) * Math.max(0.01, Math.min(1, (f.m.position.distanceTo(this.eye) - 1) / (f.r * 2.2)))); // a billow right in front of the lens would fill the screen f.m.position.y += dt * (0.4 + 2.2 * k);
      (f.m.material as THREE.ShaderMaterial).uniforms.uK.value = k;
    }
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]; c.t -= dt; if (c.t <= 0) { this.chunks.splice(i, 1); continue; }
      const g = height(c.p.x, c.p.z) + c.s * 0.6;
      c.v.y -= 20 * dt; c.p.addScaledVector(c.v, dt); c.r.x += c.av.x * dt; c.r.y += c.av.y * dt; c.r.z += c.av.z * dt;
      if (c.p.y < g) { c.p.y = g; if (c.v.y < 0) c.v.y = -c.v.y * 0.35; c.v.x *= 0.55; c.v.z *= 0.55; c.av.multiplyScalar(0.6); if (c.v.y < 1) c.v.y = 0; }
      if (c.smoke > 0) { c.smoke -= dt; if (Math.random() < dt * 30) this.soft.emit(c.p, 0, 0.5, 0, 0.8, c.s * 2, c.s * 6, this.tc.set('#5a5550'), this.tc2.set('#a8a29b'), 0.45, -0.2, 1); }
    }
    for (let i = 0; i < this.chunks.length; i++) { const c = this.chunks[i]; const sc = c.p.distanceToSquared(this.eye) < 9 ? 0 : c.s * Math.min(1, c.t); this.tq.setFromEuler(c.r); this.tm.compose(c.p, this.tq, this.tv.set(sc, sc * 0.8, sc)); this.chunkMesh.setMatrixAt(i, this.tm); }
    this.chunkMesh.count = this.chunks.length; this.chunkMesh.instanceMatrix.needsUpdate = true;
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
        for (let c = 0; c < 3; c++) { this.flakeP[i * 3 + c] = this.flakeP[j * 3 + c]; this.flakeV[i * 3 + c] = this.flakeV[j * 3 + c]; this.flakeCol[i * 3 + c] = this.flakeCol[j * 3 + c]; }
        this.flakeS[i] = this.flakeS[j]; this.flakeW[i] = this.flakeW[j];
        this.flakeT[i] = this.flakeT[j]; this.flakeR[i] = this.flakeR[j]; i--; continue;
      }
      const i3 = i * 3;
      this.flakeV[i3 + 1] -= 20 * dt;
      this.flakeP[i3] += this.flakeV[i3] * dt; this.flakeP[i3 + 1] += this.flakeV[i3 + 1] * dt; this.flakeP[i3 + 2] += this.flakeV[i3 + 2] * dt;
      const g = floorAt(this.flakeP[i3], this.flakeP[i3 + 2], this.flakeP[i3 + 1] + 0.2) + 0.03;
      if (this.flakeP[i3 + 1] < g) { this.flakeP[i3 + 1] = g; this.flakeV[i3] *= 0.4; this.flakeV[i3 + 2] *= 0.4; this.flakeV[i3 + 1] = 0; } else this.flakeR[i] += dt * 12;
      this.tq.setFromAxisAngle(this.tv.set(0.6, 0.8, 0).normalize(), this.flakeR[i]);
      this.tm.compose(this.tv.set(this.flakeP[i3], this.flakeP[i3 + 1], this.flakeP[i3 + 2]), this.tq, this.tv2.set(this.flakeS[i], 1, this.flakeS[i] > 1.5 ? 0.4 : 0.8).multiplyScalar(this.flakeW[i]));
      this.flakes.setMatrixAt(i, this.tm); (this.flakes.instanceColor!.array as Float32Array).set(this.flakeCol.subarray(i3, i3 + 3), i3);
    }
    this.flakes.count = this.flakeN; this.flakes.instanceMatrix.needsUpdate = true; this.flakes.instanceColor!.needsUpdate = true;
    for (const d of this.debris) {
      if (!d.on) continue;
      d.t -= dt;
      if (d.t <= 0) { d.on = false; d.m.visible = false; continue; }
      const g = floorAt(d.m.position.x, d.m.position.z, d.m.position.y) + 0.1;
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
