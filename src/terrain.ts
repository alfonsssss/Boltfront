import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { shared, SUN_LIGHT_DIR, HAZE } from './gfx';
import { buildDecor } from './decor';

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


/** Terrain heights packed in a texture (for water depth colour). */
function heightTexture() {
  if (!grid) buildGrid();
  const data = new Uint8Array(ROW * ROW);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round(((grid![i] + 20) / 60) * 255)));
  const t = new THREE.DataTexture(data, ROW, ROW, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const GLSL_NOISE = `
  float th21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float tn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(th21(i), th21(i + vec2(1,0)), f.x), mix(th21(i + vec2(0,1)), th21(i + vec2(1,1)), f.x), f.y); }
  float tfbm(vec2 p){ return tn2(p) * 0.55 + tn2(p * 2.1 + 7.3) * 0.3 + tn2(p * 4.3 + 1.7) * 0.15; }
`;

function terrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uLow = shared.uLow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform float uTime, uLow;\n' + GLSL_NOISE)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)));
        float ny = abs(fn.y), h = vWP.y;
        vec2 xz = vWP.xz;
        float n = uLow > 0.5 ? tn2(xz * 0.045) : tfbm(xz * 0.045), n2 = uLow > 0.5 ? tn2(xz * 0.35) : tfbm(xz * 0.35);
        vec3 sand = vec3(0.86, 0.66, 0.44), wet = vec3(0.52, 0.36, 0.26), dry = vec3(0.74, 0.47, 0.27);
        vec3 grass = vec3(0.50, 0.55, 0.25), grass2 = vec3(0.38, 0.47, 0.21), rock = vec3(0.70, 0.38, 0.25), rock2 = vec3(0.50, 0.27, 0.20);
        vec3 col = mix(dry, mix(grass, grass2, n2), smoothstep(0.40, 0.56, n + (h < 11.0 ? 0.06 : -0.18)));
        col = mix(col, mix(dry, rock, 0.35), smoothstep(12.0, 18.0, h + n2 * 2.0) * 0.6);
        col = mix(col, sand, 1.0 - smoothstep(1.6, 2.8, h + (n2 - 0.5) * 1.0));
        col = mix(col, wet, 1.0 - smoothstep(0.5, 1.5, h));
        float rk = 1.0 - smoothstep(0.66, 0.82, ny + (n2 - 0.5) * 0.08);
        col = mix(col, mix(rock2, rock, n2) * (0.9 + 0.2 * smoothstep(0.0, 1.0, n)), rk);
        col *= 0.93 + 0.14 * n2;
        // animated foam line where the island meets the sea
        float wave = 0.12 * sin(uTime * 1.3 + xz.x * 0.07 + xz.y * 0.05);
        float foam = 1.0 - smoothstep(0.0, 0.22, abs(h - 0.12 - wave));
        foam *= 0.55 + 0.45 * tn2(xz * 1.6 + uTime * 0.6);
        col = mix(col, vec3(1.0, 0.97, 0.92), clamp(foam, 0.0, 1.0) * 0.85);
        vec4 diffuseColor = vec4(col, opacity);`);
  };
  return m;
}

function waterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, fog: true, depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uLow: shared.uLow, uH: { value: null }, uSize: { value: SIZE }, uSun: { value: SUN_LIGHT_DIR.clone() }, uSky: { value: new THREE.Color('#9d7bb0') }, uHaze: { value: HAZE.clone() },
    }]),
    vertexShader: `
      uniform float uTime; varying vec3 vWP; varying vec3 vN;
      #include <fog_pars_vertex>
      float wv(vec2 p){ return sin(p.x * 0.11 + uTime * 0.9) * 0.18 + sin(p.y * 0.17 - uTime * 1.1) * 0.12 + sin((p.x + p.y) * 0.31 + uTime * 1.7) * 0.06; }
      void main(){
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float e = 0.6; float h = wv(p.xz);
        vN = normalize(vec3(wv(p.xz - vec2(e, 0.0)) - wv(p.xz + vec2(e, 0.0)), 2.0 * e, wv(p.xz - vec2(0.0, e)) - wv(p.xz + vec2(0.0, e))));
        p.y += h; vWP = p;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uSize, uLow; uniform sampler2D uH; uniform vec3 uSun, uSky, uHaze; varying vec3 vWP; varying vec3 vN;
      #include <fog_pars_fragment>
      ${GLSL_NOISE}
      void main(){
        vec2 uv = vWP.xz / uSize + 0.5;
        float th = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(uH, uv).r * 60.0 - 20.0 : -30.0;
        float depth = clamp(-th, 0.0, 30.0);
        vec3 N = uLow > 0.5 ? vN : normalize(vN + vec3(tn2(vWP.xz * 0.8 + uTime * 0.3) - 0.5, 0.0, tn2(vWP.zx * 0.8 - uTime * 0.25) - 0.5) * 0.25);
        vec3 V = normalize(cameraPosition - vWP);
        vec3 shallow = vec3(0.30, 0.78, 0.72), mid = vec3(0.12, 0.45, 0.55), deep = vec3(0.10, 0.24, 0.42);
        vec3 col = mix(shallow, mid, smoothstep(0.0, 3.5, depth));
        col = mix(col, deep, smoothstep(4.0, 22.0, depth));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, mix(uSky, uHaze, 0.5), fres * 0.75);
        vec3 R = reflect(-V, N);
        float sp = pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 220.0);
        float glit = uLow > 0.5 ? 0.5 : step(0.72, tn2(vWP.xz * 3.0 + uTime * 1.5));
        col += vec3(3.0, 2.2, 1.4) * sp * (0.4 + glit);
        col += vec3(0.9, 0.55, 0.35) * pow(max(dot(R, normalize(vec3(uSun.x, 0.18, uSun.z))), 0.0), 12.0) * 0.18;
        float shore = 1.0 - smoothstep(0.0, 0.7, depth);
        col = mix(col, vec3(0.95, 0.95, 0.9), shore * (0.5 + 0.5 * tn2(vWP.xz * 1.4 + uTime)));
        float a = mix(0.62, 0.94, smoothstep(0.0, 4.0, depth));
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

let waterMat: THREE.ShaderMaterial | null = null;

export function buildTerrain(scene: THREE.Scene) {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.receiveShadow = true;
  scene.add(mesh);

  // sea: dense grid near the island for waves, coarse plane beyond
  waterMat = waterMaterial();
  waterMat.uniforms.uH.value = heightTexture();
  waterMat.uniforms.uTime = shared.uTime;
  const near = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 260, SIZE + 260, 180, 180), waterMat);
  near.rotation.x = -Math.PI / 2; near.position.y = WATER;
  scene.add(near);
  const ring = new THREE.Mesh(new THREE.RingGeometry((SIZE + 250) * 0.5, 2400, 48, 1), waterMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = WATER - 0.05;
  scene.add(ring);

  buildProps(scene);
}

/** Toggle detail layers for the graphics setting. */
export function setDetail(scene: THREE.Scene, q: number) {
  scene.traverse((o) => {
    if (o.userData.detail === 'grass') o.visible = q > 0;
    if (o.userData.detail === 'small') o.visible = q > 0;
    if (o.userData.detail === 'tree') o.castShadow = q > 0;
  });
}

function rockMaterial(color: string) {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSun = { value: SUN_LIGHT_DIR };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vLY; varying vec3 vWP2;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal); vLY = position.y; vWP2 = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vLY; varying vec3 vWP2; uniform vec3 uSun;\n' + GLSL_NOISE)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 wn = normalize(cross(dFdx(vWP2), dFdy(vWP2)));
        vec3 c = diffuse;
        c *= 1.0 + 0.18 * max(dot(wn, normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
        c = mix(c, vec3(0.88, 0.70, 0.50), smoothstep(0.55, 0.85, wn.y + (tn2(vWP2.xz * 2.0) - 0.5) * 0.2) * 0.7);
        c *= mix(0.55, 1.0, smoothstep(-0.9, 0.3, vLY));
        vec4 diffuseColor = vec4(c, opacity);`);
  };
  return m;
}

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function buildProps(scene: THREE.Scene) {
  const r = rng(1234);
  const rockMat = rockMaterial('#b25d3c');
  const rockMat2 = rockMaterial('#cf8152');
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
  // (this loop's random draws are kept exactly so the cover walls below stay where they were)
  const bushSpots: { x: number; z: number; s: number; ry: number }[] = [];
  for (let i = 0; i < 1400 && bushSpots.length < 500; i++) {
    const x = (r() * 2 - 1) * MAP, z = (r() * 2 - 1) * MAP;
    const h = height(x, z); if (h < 2.8 || normalAt(x, z).y < 0.85) continue;
    const s = 0.6 + r() * 0.9;
    r(); const ry = r() * 6; r();
    bushSpots.push({ x, z, s, ry });
  }

  // cover walls around capture points (concrete barriers)
  const wallMat = new THREE.MeshLambertMaterial({ color: '#d9cdb4', flatShading: true });
  // yellow/black hazard band (procedural diagonal stripes)
  const stripe = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  stripe.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float st = step(0.5, fract((vLP.x + vLP.y + vLP.z * 0.3) * 2.2)); vec4 diffuseColor = vec4(mix(vec3(0.95, 0.72, 0.12), vec3(0.12, 0.11, 0.12), st), opacity);');
  };
  const wallG = new THREE.BoxGeometry(3.2, 1.3, 0.8), bandG = new THREE.BoxGeometry(3.22, 0.22, 0.82);
  const bagG = new THREE.CapsuleGeometry(0.17, 0.42, 2, 6).rotateZ(Math.PI / 2), bagMat = new THREE.MeshLambertMaterial({ color: '#b39b74', flatShading: true });
  const bagParts: THREE.BufferGeometry[] = [];
  for (const e of [-1, 1]) for (const zz of [-0.6, 0.6]) {
    bagParts.push(bagG.clone().translate(e * 1.15, 0.17, zz), bagG.clone().translate(e * 0.62, 0.17, zz * 1.02));
    bagParts.push(bagG.clone().rotateY(0.2 * e).translate(e * 0.9, 0.46, zz * 1.01));
  }
  const bagsG = mergeGeometries(bagParts)!;
  const crateG = new THREE.BoxGeometry(0.7, 0.7, 0.7), crateMat = new THREE.MeshLambertMaterial({ color: '#7a6a52', flatShading: true });
  const wall = (x: number, z: number, a: number) => {
    const h = height(x, z);
    const g = new THREE.Group();
    const w = new THREE.Mesh(wallG, wallMat);
    w.position.y = 0.65; w.castShadow = true; w.receiveShadow = true; g.add(w);
    const s = new THREE.Mesh(bandG, stripe); s.position.y = 1.0; g.add(s);
    // sandbags stacked against the wall ends + a supply crate (decoration only, inside the cover footprint)
    const bags = new THREE.Mesh(bagsG, bagMat); bags.castShadow = true; g.add(bags);
    if ((Math.round(x * 7 + z * 3) & 1) === 0) { const c = new THREE.Mesh(crateG, crateMat); c.position.set(0.7, 0.35, -0.72); c.rotation.y = 0.3; c.castShadow = true; g.add(c); }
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
  buildDecor(scene, bushSpots);
}
