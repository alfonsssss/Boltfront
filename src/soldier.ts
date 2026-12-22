// The soldiers: adult proportions, one Blender model per class (tools/blender/soldier.py -> public/models/soldier.bin).
// Every soldier on screen is one instance in ONE BatchedMesh (body), one in a second (weapon) and one in a shadow-only batch,
// so a whole battle of soldiers costs a handful of draw calls. The pose is worked out here (feet planted by two-bone IK, both
// hands on the weapon) and sent to the shader in a small float texture, together with the colours of that soldier.
import { loadPacked } from './packed';
import * as THREE from 'three';
import { buildGun, worldGun, worldGunMat, gunReady } from './guns';
import { surfaceMaterial, shadowPass } from './kit';
import { thermalU, nightVisionU, STYLE } from './style3d';
export { thermalU } from './style3d';

export const TEAM_COLORS = ['#19c9d6', '#ff7a1f'];
export const TEAM_NAMES = ['TIDE CORPS', 'EMBER LEGION'];
const SIDEARMS = ['m1911', 'm9', 'm93r', 'revolver', 'magnum'];
export type KitLook = 'rifleman' | 'assault' | 'engineer' | 'recon' | 'heavy' | 'medic' | 'pilot';

// ---------- colours ----------
const ROLES = ['cloth', 'cloth2', 'vest', 'pouch', 'helmet', 'boots', 'glove', 'skin', 'band', 'dark', 'lens', 'black', 'grey', 'white', 'green', 'wood'] as const;
type Role = typeof ROLES[number]; type Pal = Record<Role, string>;
const COMMON = { black: '#24282e', grey: '#7b8087', white: '#dfe3df', green: '#2f9e5b', wood: '#c9a06a' };
const PALS: Pal[] = [
  { ...COMMON, cloth: '#4c86ab', cloth2: '#3e5a73', vest: '#2f4152', pouch: '#3b5266', helmet: '#4a7694', boots: '#2b2e33', glove: '#2b3138', skin: '#c2906b', band: '#2ad4ea', dark: '#262e38', lens: '#7fe6ff' },
  { ...COMMON, cloth: '#b04a2e', cloth2: '#5b4034', vest: '#40302f', pouch: '#54403a', helmet: '#863d29', boots: '#2a2523', glove: '#2b2422', skin: '#b07e5c', band: '#ff8a1e', dark: '#2f2523', lens: '#ffb347' },
];
const RIM = ['#58d4f0', '#ff8a3c'];
const SKIN_TONES = ['#e0b592', '#cf9b74', '#a87450', '#74503a'];
const GOLD = '#d9a838';
/** player skins: uniform colours, a pattern on jacket and trousers (pat), metal helmet and gear */
interface Skin { jacket?: string; pants?: string; helmet?: string; vest?: string; metal?: number; pat?: number; patCol?: string; swatch: string[] }
export const SKINS: Record<string, Skin> = {
  standard: { swatch: ['#1fb2bf', '#f4e6c8'] },
  desert: { jacket: '#c9a66e', pants: '#8a6a3c', vest: '#9a7a4a', pat: 1, patCol: '#8a6a3c', swatch: ['#c9a66e', '#8a6a3c'] },
  arctic: { jacket: '#e8ecef', pants: '#9aa8b4', vest: '#c4ccd4', pat: 2, patCol: '#9aa8b4', swatch: ['#e8ecef', '#9aa8b4'] },
  night: { jacket: '#2a2d36', pants: '#1a1c22', vest: '#3a3d46', helmet: '#24262c', swatch: ['#24262b', '#ff4a3a'] },
  jungle: { jacket: '#5f7044', pants: '#3b4a2c', vest: '#4a5634', pat: 1, patCol: '#2f3b24', swatch: ['#5f7044', '#2f3b24'] },
  crimson: { jacket: '#b0302a', pants: '#2a1c1c', pat: 3, patCol: '#1c1414', swatch: ['#9c2a24', '#1c1414'] },
  gunmetal: { jacket: '#4a5058', pants: '#2a2e34', helmet: '#5a6068', metal: 0.6, swatch: ['#4a5058', '#2a2e34'] },
  urban: { jacket: '#8d9197', pants: '#3e4248', pat: 2, patCol: '#3e4248', swatch: ['#8d9197', '#3e4248'] },
  hazard: { jacket: '#f0c020', pants: '#24242a', vest: '#18181a', pat: 5, patCol: '#18181a', swatch: ['#e8b822', '#18181a'] },
  ocean: { jacket: '#3f7fa8', pants: '#1f3a52', pat: 1, patCol: '#1f3a52', swatch: ['#3f6f8f', '#1f3a52'] },
  violet: { jacket: '#9a6ad8', pants: '#3a2a5a', swatch: ['#d8d0e0', '#c07aff'] },
  carbon: { jacket: '#2b2d31', pants: '#1c1d20', pat: 4, patCol: '#45484e', swatch: ['#2b2d31', '#45484e'] },
  copper: { jacket: '#b06a3e', pants: '#4a3426', helmet: '#c07a48', metal: 0.8, swatch: ['#b06a3e', '#6a4a34'] },
  bone: { jacket: '#efe7d2', pants: '#7a6a52', helmet: '#efe7d2', swatch: ['#efe7d2', GOLD] },
  toxic: { jacket: '#4a5a3a', pants: '#22261f', pat: 3, patCol: '#22261f', swatch: ['#3a3f38', '#8aff4a'] },
  steel: { jacket: '#8a949e', pants: '#4a525a', helmet: '#c8d0d8', metal: 1, swatch: ['#a8b0b8', '#6c747c'] },
  polar: { jacket: '#f2f6fa', pants: '#7fb4e0', pat: 2, patCol: '#7fb4e0', swatch: ['#f2f6fa', '#7fb4e0'] },
  obsidian: { jacket: '#1c1c24', pants: '#14141a', helmet: '#2a2836', metal: 0.7, swatch: ['#14141a', '#b06aff'] },
  chrome: { jacket: '#c8ccd2', pants: '#5a5e64', helmet: '#e4e8ec', metal: 1, swatch: ['#e4e8ec', '#9aa0a6'] },
  royal: { jacket: '#3a2466', pants: '#22163a', helmet: GOLD, metal: 1, swatch: ['#3a2466', GOLD] },
  gold: { jacket: '#d8a838', pants: '#6a4a1a', helmet: GOLD, vest: '#8a6a2a', metal: 1, swatch: [GOLD, '#fff1b8'] },
};
let playerSkin = 'standard';
export function setPlayerSkin(id: string) { playerSkin = SKINS[id] ? id : 'standard'; }
const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
function palOf(team: number, skin: string, kit: KitLook): Pal {
  let p = { ...PALS[team] }; const k = SKINS[skin];
  if (team === 0 && k && skin !== 'standard') {
    if (k.jacket) { p.cloth = k.jacket; p.helmet = shade(k.jacket, 0.8); } if (k.pants) { p.cloth2 = k.pants; p.vest = shade(k.pants, 0.75); p.pouch = shade(k.pants, 0.9); }
    if (k.vest) { p.vest = k.vest; p.pouch = shade(k.vest, 0.85); } if (k.helmet) p.helmet = k.helmet;
  }
  if (kit === 'medic') p.helmet = COMMON.white; if (kit === 'engineer') p.helmet = '#cf9a2a';
  return p;
}

// ---------- model file ----------
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'legL', 'shinL', 'footL', 'armR', 'foreR', 'handR', 'legR', 'shinR', 'footR'];
const NB = BONES.length, HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
const REST: THREE.Vector3[] = [];
const parts: Record<string, THREE.BufferGeometry> = {};
export async function loadSoldiers(url = './models/soldier.bin') {
  const buf = await loadPacked(url, true), dv = new DataView(buf), hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { joints: Record<string, number[]>; parts: Record<string, [number, number, number]> }, o0 = 4 + hl;
  BONES.forEach((b, i) => { REST[i] = new THREE.Vector3(...(head.joints[b] as [number, number, number])); });
  for (const [name, [off, nv, ni]] of Object.entries(head.parts)) {
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), tex = new Float32Array(nv * 3), sk = new Uint8Array(nv * 4), hand = name.startsWith('view'), mx = hand ? -1 : 1; // the first-person hands are drawn mirrored
    for (let i = 0; i < nv; i++) {
      const p = o0 + off + i * 18;
      for (let k = 0; k < 3; k++) { const f = k === 0 ? mx : 1; pos[i * 3 + k] = dv.getInt16(p + k * 2, true) / 13000 * f; nor[i * 4 + k] = dv.getInt8(p + 10 + k) * f; }
      tex[i * 3] = dv.getInt16(p + 6, true) / 2048; tex[i * 3 + 1] = dv.getInt16(p + 8, true) / 2048; tex[i * 3 + 2] = dv.getUint8(p + 16) ? 6 : 14;
      sk[i * 4] = dv.getUint8(p + 13); sk[i * 4 + 1] = dv.getUint8(p + 14); sk[i * 4 + 2] = dv.getUint8(p + 15);
    }
    const idx = new Uint16Array(ni), q = o0 + off + nv * 18; for (let i = 0; i < ni; i++) idx[i] = dv.getUint16(q + (hand ? ni - 1 - i : i) * 2, true);
    const g = parts[name] = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aTex', new THREE.BufferAttribute(tex, 3)); g.setAttribute('sk', new THREE.BufferAttribute(sk, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
  }
}

// ---------- the batch ----------
export interface RobotUniforms { uFlash: { value: number }; uFade: { value: number }; uDirt: { value: number } }
const W = 72, C0 = NB * 3, MISC = C0 + 16; // texels of one soldier: bones (3 rows each), role colours, state
const SKIN_GLSL = `
  attribute vec4 sk; uniform highp sampler2D uPose; varying vec3 vRole, vOP; varying float vR; flat varying float vSlot;
  vec4 slotTex(int x){ return texelFetch(uPose, ivec2(x, int(vSlot)), 0); }
  void slotInit(){ vSlot = getIndirectIndex(gl_DrawID); }
  vec3 skinP(vec3 p){ int b = int(sk.y + 0.5) * 3; vec4 v = vec4(p, 1.0); return vec3(dot(slotTex(b), v), dot(slotTex(b + 1), v), dot(slotTex(b + 2), v)); }
  vec3 skinN(vec3 n){ int b = int(sk.y + 0.5) * 3; return vec3(dot(slotTex(b).xyz, n), dot(slotTex(b + 1).xyz, n), dot(slotTex(b + 2).xyz, n)); }`;
function bodyMat(pose: { value: THREE.Texture | null }) {
  const m = surfaceMaterial({ vertexColors: false }, (s) => {
    Object.assign(s.uniforms, { uPose: pose, uTherm: thermalU, uNV: nightVisionU, uSunRim: STYLE.uSun });
    s.vertexShader = s.vertexShader.replace('#include <batching_pars_vertex>', '#include <batching_pars_vertex>' + SKIN_GLSL)
      .replace('#include <beginnormal_vertex>', 'slotInit(); vec3 objectNormal = skinN(normal);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = skinP(position); vOP = position; vR = sk.x; vRole = slotTex(${C0} + int(sk.x + 0.5)).rgb * (sk.z / 255.0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2D uPose; uniform float uTherm, uNV; uniform vec3 uSunRim; varying vec3 vRole, vOP; varying float vR; flat varying float vSlot;
        float rh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float vn3(vec3 q){ vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y), mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('void main() {', `void main() {
        vec4 st = texelFetch(uPose, ivec2(${MISC}, int(vSlot)), 0), rimC = texelFetch(uPose, ivec2(${MISC + 1}, int(vSlot)), 0);
        if (st.y < 0.99) { vec2 q = mod(floor(gl_FragCoord.xy), 4.0); float b = mod(q.x * 2.0 + q.y * 3.0 + floor(q.x / 2.0) * 5.0, 16.0) / 16.0; if (b >= st.y) discard; }`)
      .replace('#include <color_fragment>', `vec3 rc = vRole; bool clothR = vR < 1.5;
        if (clothR) { if (st.z > 0.5) { vec3 q = vOP; float pm;
            if (st.z < 1.5) pm = step(0.56, vn3(q * 9.0)); else if (st.z < 2.5) pm = step(0.6, rh(floor(q * 26.0))); else if (st.z < 3.5) pm = step(0.7, fract((q.y * 1.3 + q.x * 0.6) * 9.0 + sin(q.z * 16.0 + q.x * 9.0) * 0.35));
            else if (st.z < 4.5) pm = 0.6 * step(0.5, fract((floor(q.x * 60.0) + floor(q.y * 60.0)) * 0.5)); else pm = step(0.5, fract((q.x + q.y) * 7.0));
            rc = mix(rc, texelFetch(uPose, ivec2(${MISC + 2}, int(vSlot)), 0).rgb, pm); }
          else rc *= 0.82 + 0.3 * smoothstep(0.42, 0.58, vn3(vOP * 8.0)); } // soft camouflage in the uniform's own colour
        diffuseColor.rgb = rc * 1.25;
        #include <color_fragment>
        if (vR < 4.5) { float d = smoothstep(0.36, 0.62, vn3(vOP * 6.0 + 3.7)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.04, 0.03), d * st.w * 0.8); // soot when badly hurt
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.24, 0.17), (1.0 - smoothstep(0.1, 0.55, vOP.y)) * 0.35); } // dusty trouser legs`)
      .replace('#include <opaque_fragment>', `vec3 Vv = normalize(vViewPosition), Nn = normalize(normal); float dist = length(vViewPosition);
        float hl = pow(max(dot(reflect(-Vv, Nn), normalize(vec3(0.3, 0.8, 0.5))), 0.0), 18.0);
        if (vR > 9.5 && vR < 10.5) outgoingLight += diffuseColor.rgb * 0.5 + hl;                          // goggle lens
        else if (vR > 3.5 && vR < 4.5) outgoingLight += (diffuseColor.rgb + 0.15) * hl * (0.25 + rimC.a * 1.6); // helmet
        if (vR > 7.5 && vR < 8.5) outgoingLight += diffuseColor.rgb * (0.12 + 0.9 * smoothstep(12.0, 55.0, dist)); // team band reads from far away
        float fr = pow(clamp(1.0 - abs(dot(Nn, Vv)), 0.0, 1.0), 2.5);
        outgoingLight += (uSunRim * 0.22 + 0.1) * fr * 0.7 + rimC.rgb * fr * (0.04 + 0.7 * smoothstep(12.0, 50.0, dist)) + vec3(st.x * 0.55);
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(2.0 + 2.5 * clamp(0.25 + 0.75 * abs(dot(Nn, Vv)), 0.0, 1.0)) * vec3(1.0, 0.0, 1.0), max(uTherm, uNV) * step(0.95, st.x)); // thermal and night vision marker, see gfx.ts`);
  }, 'soldier');
  return m;
}
function skinned<M extends THREE.Material>(m: M, pose: { value: THREE.Texture | null }, key: string): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uPose = pose;
    s.vertexShader = s.vertexShader.replace('#include <batching_pars_vertex>', '#include <batching_pars_vertex>' + SKIN_GLSL).replace('#include <begin_vertex>', 'slotInit(); vec3 transformed = skinP(position); vOP = position; vR = sk.x; vRole = vec3(0.0);');
  };
  m.customProgramCacheKey = () => key; return m;
}
const KITS: KitLook[] = ['rifleman', 'assault', 'heavy', 'medic', 'pilot', 'engineer', 'recon'];
const shadowOnly = { mask: 1, test: () => shadowPass.on } as unknown as THREE.Layers;
const live = new Set<RobotModel>();
const _m = new THREE.Matrix4(), _cam = new THREE.Vector3(), _w = new THREE.Vector3();
/** draws every soldier that stands in this scene */
class Crowd {
  data: Float32Array; tex: { value: THREE.DataTexture }; body: THREE.BatchedMesh; shadow: THREE.BatchedMesh; xray: THREE.BatchedMesh; guns: THREE.BatchedMesh | null = null; gunShadow: THREE.BatchedMesh | null = null;
  hi: Record<string, number> = {}; lo: Record<string, number> = {}; slo: Record<string, number> = {}; xlo: Record<string, number> = {}; gunIds = new Map<string, number>(); used = 0;
  constructor(public scene: THREE.Scene, public max: number, public always = false) {
    const N = max; this.data = new Float32Array(W * N * 4);
    const t = new THREE.DataTexture(this.data, W, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.tex = { value: t };
    let v = 0, i = 0, lv = 0, li = 0; for (const k of KITS) { const h = parts[k], l = parts[k + '_lo']; v += h.attributes.position.count; i += h.index!.count; lv += l.attributes.position.count; li += l.index!.count; }
    const mk = (nv: number, ni: number, mat: THREE.Material) => { const b = new THREE.BatchedMesh(N, nv, ni, mat); b.sortObjects = false; b.frustumCulled = false; b.matrixAutoUpdate = false; scene.add(b); return b; };
    this.body = mk(v + lv, i + li, bodyMat(this.tex)); this.body.receiveShadow = true; this.body.name = 'soldiers';
    this.shadow = mk(lv, li, new THREE.MeshBasicMaterial()); this.shadow.castShadow = true; this.shadow.layers = shadowOnly; this.shadow.customDepthMaterial = skinned(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.tex, 'soldierDepth');
    // only the part behind something shows: the silhouette is pulled 1.3 m towards the eye (same place on screen) and drawn where it is still hidden
    const xm = skinned(new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.4, depthFunc: THREE.GreaterDepth, depthWrite: false }), this.tex, 'soldierX'), skin = xm.onBeforeCompile;
    xm.onBeforeCompile = (sh, r) => { skin(sh, r); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz *= max(0.2, 1.0 - 1.3 / max(0.1, -mvPosition.z)); gl_Position = projectionMatrix * mvPosition;'); };
    this.xray = mk(lv, li, xm); this.xray.renderOrder = 10;
    for (const k of KITS) { this.hi[k] = this.body.addGeometry(parts[k]); this.lo[k] = this.body.addGeometry(parts[k + '_lo']); this.slo[k] = this.shadow.addGeometry(parts[k + '_lo']); this.xlo[k] = this.xray.addGeometry(parts[k + '_lo']); }
    for (let n = 0; n < N; n++) for (const b of [this.body, this.shadow, this.xray]) { b.addInstance(0); b.setVisibleAt(n, false); }
    this.makeGuns(60000);
  }
  private makeGuns(cap: number) {
    for (const b of [this.guns, this.gunShadow]) if (b) { this.scene.remove(b); b.dispose(); }
    this.gunIds.clear();
    const mk = (mat: THREE.Material) => { const b = new THREE.BatchedMesh(this.max, cap, cap, mat); b.sortObjects = false; b.frustumCulled = false; b.matrixAutoUpdate = false; this.scene.add(b); return b; };
    this.guns = mk(worldGunMat); this.gunShadow = mk(new THREE.MeshBasicMaterial()); this.gunShadow.castShadow = true; this.gunShadow.layers = shadowOnly;
    (this.guns as any).cap = cap; this.gunGeo('m4', 0);
    for (let n = 0; n < this.max; n++) for (const b of [this.guns, this.gunShadow]) { b.addInstance(0); b.setVisibleAt(n, false); }
  }
  gunGeo(id: string, team: number): number {
    if (!gunReady(id.split('|')[0]) && gunReady('m4')) id = 'm4'; // still on its way: a common rifle until then
    const k = id + team; let g = this.gunIds.get(k); if (g !== undefined) return g;
    const geo = worldGun(id, team), G = this.guns as any;
    if (G._nextVertexStart + geo.attributes.position.count > G.cap || G._nextIndexStart + geo.index!.count > G.cap) { this.makeGuns(G.cap * 2); return this.gunGeo(id, team); }
    g = this.guns!.addGeometry(geo); this.gunShadow!.addGeometry(geo); this.gunIds.set(k, g); return g;
  }
  sync(camera: THREE.Camera) {
    _cam.setFromMatrixPosition(camera.matrixWorld); let n = 0, marked = false; const D = this.data;
    for (const m of live) {
      let o: THREE.Object3D | null = m.root, vis = true; while (o && o !== this.scene) { vis &&= o.visible; o = o.parent; } if (!o || !vis || n >= this.max) continue;
      const M = m.root.matrixWorld, d = _w.setFromMatrixPosition(M).distanceTo(_cam), far = !this.always && d > 26, b = n * W * 4;
      D.set(m.B, b); D.set(m.colors, b + C0 * 4);
      const s = b + MISC * 4; D[s] = m.uni.uFlash.value; D[s + 1] = m.uni.uFade.value; D[s + 2] = m.pat; D[s + 3] = m.uni.uDirt.value;
      this.body.setMatrixAt(n, M); this.body.setGeometryIdAt(n, (far ? this.lo : this.hi)[m.kit]); this.body.setVisibleAt(n, true);
      const sh = d < 75; this.shadow.setVisibleAt(n, sh); if (sh) { this.shadow.setMatrixAt(n, M); this.shadow.setGeometryIdAt(n, this.slo[m.kit]); }
      this.xray.setVisibleAt(n, m.marked); if (m.marked) { marked = true; this.xray.setMatrixAt(n, M); this.xray.setGeometryIdAt(n, this.xlo[m.kit]); }
      const gs = m.gunShown && !!m.gunModel && m.uni.uFade.value > 0.5; this.guns!.setVisibleAt(n, gs); this.gunShadow!.setVisibleAt(n, gs && d < 40);
      if (gs) { const id = this.gunGeo(m.gunId, m.team); this.guns!.setMatrixAt(n, m.gunModel!.matrixWorld); this.guns!.setGeometryIdAt(n, id); this.gunShadow!.setMatrixAt(n, m.gunModel!.matrixWorld); this.gunShadow!.setGeometryIdAt(n, id); }
      n++;
    }
    for (let k = n; k < this.used; k++) for (const b of [this.body, this.shadow, this.xray, this.guns!, this.gunShadow!]) b.setVisibleAt(k, false);
    this.used = n; this.xray.visible = marked; this.tex.value.needsUpdate = true;
  }
}
/** call once per scene that shows soldiers (after loadSoldiers) */
export function attachSoldiers(scene: THREE.Scene, max = 80, always = false) {
  const c = new Crowd(scene, max, always), prev = scene.onBeforeRender;
  scene.onBeforeRender = function (this: unknown, ...a: any[]) { (prev as any).apply(this, a); c.sync(a[2]); } as any;
  return c;
}

// ---------- model ----------
export interface RobotModel {
  root: THREE.Group; gun: THREE.Group; muzzle: THREE.Object3D; gunModel: THREE.Object3D | null; gunShown: boolean;
  uni: RobotUniforms; pat: number; colors: Float32Array; B: Float32Array;
  kick: number; fade: number; stagger: number; reload: number; sprint: number; footL: number; footR: number; air: number; jet: boolean; slide: number; throwT: number;
  /** 1 = weapon at the shoulder, 0 = carried low; crouch 0..1; movement direction in the soldier's own frame (z forward) */
  aim: number; crouch: number; mx: number; mz: number;
  hitX: number; hitZ: number; damaged: boolean; marked: boolean; team: number; gunId: string; isPlayer: boolean; skin: string; kit: KitLook; dying: Dying | null; look: number; lookT: number; lt: number; seed: number;
}
function paint(m: RobotModel) {
  const P = palOf(m.team, m.isPlayer ? m.skin : 'standard', m.kit), c = new THREE.Color(), sk = SKINS[m.skin];
  ROLES.forEach((r, i) => { c.set(r === 'skin' ? SKIN_TONES[Math.floor(m.seed * SKIN_TONES.length)] : P[r]); c.toArray(m.colors, i * 4); });
  c.set(RIM[m.team]).toArray(m.colors, 17 * 4); m.colors[17 * 4 + 3] = m.isPlayer ? sk?.metal ?? 0 : 0; c.set(sk?.patCol ?? '#000').toArray(m.colors, 18 * 4); m.pat = m.isPlayer ? sk?.pat ?? 0 : 0;
}
export function buildRobot(team: number, isPlayer = false, skinId?: string): RobotModel {
  const root = new THREE.Group(), gun = new THREE.Group(), muzzle = new THREE.Object3D(); root.add(gun); gun.add(muzzle);
  const m: RobotModel = {
    root, gun, muzzle, gunModel: null, gunShown: true, uni: { uFlash: { value: 0 }, uFade: { value: 1 }, uDirt: { value: 0 } }, pat: 0, colors: new Float32Array(19 * 4), B: new Float32Array(NB * 12),
    kick: 0, fade: 1, stagger: 0, reload: -1, sprint: 0, footL: 0, footR: 0, air: 0, jet: false, slide: 0, throwT: 0, aim: 1, crouch: 0, mx: 0, mz: 1, hitX: 0, hitZ: -1, damaged: false, marked: false,
    team, gunId: '', isPlayer, skin: isPlayer && team === 0 ? skinId ?? playerSkin : 'standard', kit: 'rifleman', dying: null, look: 0, lookT: Math.random() * 5, lt: 0, seed: Math.random(),
  };
  root.addEventListener('added', () => live.add(m)); root.addEventListener('removed', () => live.delete(m));
  paint(m); setGun(m, 'rifle'); animateRobot(m, 0, 0, 0, 0);
  return m;
}
/** Class look from the kit (assault without the jetpack for bots: only the player has one). */
export function setKitLook(m: RobotModel, kit: string, jetpack = true) {
  const k = (kit === 'assault' && !jetpack ? 'rifleman' : kit) as KitLook; if (m.kit === k) return; m.kit = k; paint(m);
}
/** badly hurt: soot and mud on the clothes and a limp */
export function setRobotDamaged(m: RobotModel, on: boolean) { m.damaged = on; m.uni.uDirt.value = on ? 1 : 0; }
/** Fade a soldier (camera too close): screen-door dither in the shader. */
export function setRobotFade(m: RobotModel, f: number) { m.fade = m.uni.uFade.value = f; m.root.visible = f > 0.05; }
/** seen through walls (marked by a spotter drone) */
export function setXray(m: RobotModel, on: boolean) { m.marked = on; }
/** size of the weapon models in a soldier's hands (they are modelled a good deal larger than life) */
const GS = 0.7;
export function setGun(m: RobotModel, id: string) {
  if (m.gunId === id) return; if (m.gunModel) m.gun.remove(m.gunModel);
  const g = new THREE.Object3D(); g.userData = buildGun(id, '#ffffff', true).userData; g.scale.setScalar(GS); m.gun.add(g); m.gunModel = g; m.gunId = id;
  m.muzzle.position.copy(g.userData.muzzle).multiplyScalar(GS);
}
/** Direction the hit came from (world x/z): the stagger pushes the body away from it. */
export function setHitFrom(m: RobotModel, dx: number, dz: number, yaw: number) {
  const l = Math.hypot(dx, dz) || 1, cx = dx / l, cz = dz / l; m.hitX = cx * Math.cos(yaw) - cz * Math.sin(yaw); m.hitZ = cx * Math.sin(yaw) + cz * Math.cos(yaw);
}

// ---------- posing ----------
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _a = V(), _b = V(), _c = V(), _e = V(), _q = Q(), _e3 = new THREE.Euler(0, 0, 0, 'YXZ'), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4();
const eul = (q: THREE.Quaternion, x: number, y: number, z: number) => q.setFromEuler(_e3.set(x, y, z, 'YXZ'));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t, sm = (t: number) => t * t * (3 - 2 * t);
/** store bone i: its joint sits at p and it is turned by q from the rest pose */
function put(m: RobotModel, i: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const { x, y, z, w } = q, r = REST[i], B = m.B, o = i * 12;
  const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), k = 1 - 2 * (x * x + y * y);
  B[o] = a; B[o + 1] = b; B[o + 2] = c; B[o + 3] = p.x - (a * r.x + b * r.y + c * r.z);
  B[o + 4] = d; B[o + 5] = e; B[o + 6] = f; B[o + 7] = p.y - (d * r.x + e * r.y + f * r.z);
  B[o + 8] = g; B[o + 9] = h; B[o + 10] = k; B[o + 11] = p.z - (g * r.x + h * r.y + k * r.z);
}
/** joint of `child` when its parent sits at p turned by q */
const joint = (out: THREE.Vector3, child: number, parent: number, p: THREE.Vector3, q: THREE.Quaternion) => out.subVectors(REST[child], REST[parent]).applyQuaternion(q).add(p);
/** rotation that takes direction d0 (and roughly p0 beside it) to d (and p) */
function aimQ(out: THREE.Quaternion, d0: THREE.Vector3, p0: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3) {
  _a.copy(d0).normalize(); _b.copy(p0).addScaledVector(_a, -p0.dot(_a)).normalize(); _c.crossVectors(_a, _b); _m0.makeBasis(_a, _b, _c).transpose();
  _a.copy(d).normalize(); _b.copy(p).addScaledVector(_a, -p.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(_a.y, _a.z, _a.x).addScaledVector(_a, -(_a.y * _a.x + _a.z * _a.y + _a.x * _a.z)); _b.normalize(); _c.crossVectors(_a, _b);
  return out.setFromRotationMatrix(_m1.makeBasis(_a, _b, _c).multiply(_m0));
}
const _d0 = V(), _d1 = V(), _mid = V(), _lq = Q(), NZ = new THREE.Vector3(0, 0, -1);
/** two-bone limb from joint S to target T: bones i (upper) and i+1 (lower) bend toward pole; returns where the end really is */
function limb(m: RobotModel, i: number, S: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3, bend: THREE.Vector3) {
  const l1 = _d0.subVectors(REST[i + 1], REST[i]).length(), l2 = _d1.subVectors(REST[i + 2], REST[i + 1]).length();
  _e.subVectors(T, S); const len = clamp(_e.length(), 0.12, l1 + l2 - 0.003); _e.normalize(); T.copy(S).addScaledVector(_e, len);
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c);
  _mid.copy(pole).addScaledVector(_e, -pole.dot(_e)).normalize(); const px = _mid.x, py = _mid.y, pz = _mid.z;
  _mid.set(S.x + (_e.x * c + px * s) * l1, S.y + (_e.y * c + py * s) * l1, S.z + (_e.z * c + pz * s) * l1);
  put(m, i, S, aimQ(_lq, _d0, bend, _e.subVectors(_mid, S), pole)); put(m, i + 1, _mid, aimQ(_lq, _d1, bend, _e.subVectors(T, _mid), pole));
}
const pH = V(), pS = V(), pC = V(), pN = V(), pHd = V(), qH = Q(), qS = Q(), qC = Q(), qHd = Q(), qG = Q(), qA = Q(), qB = Q(), pG = V(), pA = V(), pB = V(), S = V(), T = V(), pole = V(), F = V(), PN = V(), FR = new THREE.Vector3(0, -1, 0), PR = V();
/** metres a soldier covers in one full run cycle (two steps), by speed 0..1 */
export const strideOf = (amount: number) => 1.5 + 2.1 * amount;
/**
 * Whole pose for this frame. The feet stand still on the ground while they carry the body, knees and elbows bend by IK, the
 * weapon sits in the shoulder with both hands on it. phase in radians (one cycle = two steps), amount 0..1 of running speed.
 */
export function animateRobot(m: RobotModel, phase: number, amount: number, pitch: number, time = 0) {
  if (m.dying || !REST.length) return;
  const dt = clamp(time - m.lt, 0, 0.1); m.lt = time;
  const sp = m.sprint, air = m.air, run = clamp(amount * 1.6, 0, 1) * (1 - air), cr = Math.max(m.crouch, m.slide), limp = m.damaged ? 1 : 0, still = 1 - run, br = Math.sin(time * 1.7 + m.seed * 9);
  m.lookT -= dt; if (m.lookT < 0) { m.lookT = 2 + Math.random() * 4; m.look = m.aim < 0.5 && amount < 0.3 ? (Math.random() - 0.5) * 1.3 : 0; }
  // the hips turn toward the way he runs, the chest keeps the weapon on target; running backwards keeps the hips forward
  let a = Math.atan2(m.mx, m.mz); if (Math.abs(a) > 1.9) a -= Math.sign(a) * Math.PI; const hy = clamp(a, -1.1, 1.1) * run * 0.75, aimW = m.aim * (1 - sp);
  const cyc = strideOf(amount), A = Math.min(0.44, 0.2 + 0.28 * amount) * (1 - 0.35 * cr), duty = clamp((2 * A) / cyc, 0.2, 0.62), ph = phase / (Math.PI * 2), ground = Math.min(0, m.footL, m.footR);
  const side = Math.sin((ph - duty / 2) * Math.PI * 2 + Math.PI / 2);
  pH.set(side * -0.025 * run, 0.98 - 0.045 - 0.05 * run - 0.4 * cr - 0.035 * Math.cos((ph - duty / 2) * Math.PI * 4) * amount * (1 - air) + ground * 0.8 - limp * 0.03 + br * 0.004 * still, 0.02 * run);
  eul(qH, 0.06 + 0.1 * run * (0.4 + amount) + cr * 0.16 - m.slide * 0.7, hy - still * 0.35 * (0.4 + 0.6 * aimW), side * 0.05 * run + limp * 0.05);
  put(m, HIPS, pH, qH);
  const lean = 0.08 + (m.mz > -0.3 ? 0.17 : -0.02) * amount * run + sp * 0.16 + cr * 0.12 - m.slide * 0.6 - clamp(pitch, -0.8, 0.8) * 0.28, cy = -0.38 * mix(0.35, 1, aimW) + sp * Math.sin(ph * Math.PI * 2) * 0.22;
  const hz = m.stagger * m.hitZ, hx = m.stagger * m.hitX;
  eul(qS, lean * 0.6 + hz * 0.2, mix(hy, cy, 0.5), -hx * 0.18); joint(pS, SPINE, HIPS, pH, qH); put(m, SPINE, pS, qS);
  eul(qC, lean + br * 0.012 + hz * 0.42, cy, -hx * 0.4 - m.mx * run * 0.05); joint(pC, CHEST, SPINE, pS, qS); put(m, CHEST, pC, qC);
  joint(pN, NECK, CHEST, pC, qC); eul(qHd, lean * 0.4, cy * 0.4, 0); put(m, NECK, pN, qHd);
  joint(pHd, HEAD, NECK, pN, qHd); eul(qHd, -pitch * 0.85 + 0.1 * aimW + hz * 0.3 + cr * 0.02, m.look * still * (1 - aimW), 0.17 * aimW - hx * 0.3); put(m, HEAD, pHd, qHd);
  // legs
  for (let k = 0; k < 2; k++) {
    const s = k ? 1 : -1, i = k ? 14 : 8, lift = k ? m.footR : m.footL, u = ph + (k ? 0.5 : 0), q = u - Math.floor(u); let x: number, y = 0, tip: number;
    if (q < duty) { const t = q / duty; x = A - 2 * A * t; tip = t < 0.25 ? -0.3 * (1 - t * 4) : t > 0.55 ? ((t - 0.55) / 0.45) ** 1.5 * 0.75 : 0; }
    else { const t = (q - duty) / (1 - duty); x = -A + 2 * A * sm(t); y = Math.sin(Math.PI * Math.pow(t, 0.75)) * (0.09 + 0.26 * amount); tip = t < 0.6 ? 0.75 + 0.35 * Math.sin((t / 0.6) * Math.PI) - t * 0.9 : 0.21 - (t - 0.6) * 1.28; }
    const fy = mix(s > 0 ? 0.1 : -0.55, hy, run), bx = s * 0.12, sx = s * (0.14 + 0.04 * cr), sz = s > 0 ? 0.17 + cr * 0.16 : -0.13 - cr * 0.26, sTip = s < 0 ? cr * 0.8 : 0; // standing: left foot forward; crouched: right heel up
    tip = mix(sTip, tip, run); T.set(mix(sx, Math.cos(hy) * bx + m.mx * x, run), 0.1 + y * run + Math.sin(Math.max(0, tip)) * 0.15 + clamp(lift, -0.3, 0.3), mix(sz, -Math.sin(hy) * bx + m.mz * x, run));
    if (air > 0.01) { T.y += air * (s > 0 ? 0.36 : 0.16); T.z += air * (s > 0 ? 0.2 : -0.22); tip = mix(tip, 0.5, air); }
    if (m.slide > 0.01) { T.z += m.slide * (s > 0 ? 0.75 : 0.35); T.y += m.slide * 0.03; tip = mix(tip, -0.6, m.slide); }
    joint(S, i, HIPS, pH, qH); pole.set(Math.sin(fy) + s * 0.12, 0.1, Math.cos(fy)); limb(m, i, S, T, pole, Z); put(m, i + 2, T, eul(_q, tip, fy, 0));
  }
  // weapon: in the shoulder when aiming, muzzle low when not, across the chest at a sprint
  const id = m.gunModel?.userData.id as string, pistol = SIDEARMS.includes(id), tube = id === 'rocket', kick = m.kick, rl = m.reload >= 0 ? clamp(Math.min(m.reload * 6, (1 - m.reload) * 6), 0, 1) : 0;
  eul(qG, -pitch - kick * 0.05, 0, 0);
  if (pistol) pG.set(-0.02, 1.47 - 0.98 + pH.y + 0.02, 0.5).sub(F.set(0, 0, kick * 0.05)); else if (tube) pG.set(-0.19, 0.17, 0.04).applyQuaternion(qC).add(pC); else { pG.set(-0.12, 0.165, 0.1).applyQuaternion(qC).add(pC); F.set(0, -0.03, 0.27 - kick * 0.05).applyQuaternion(qG); pG.add(F); }
  const low = 1 - m.aim;
  if (low > 0.01 && !tube) { eul(qA, 0.75 + br * 0.01, 0.6, 0.12); pA.set(-0.11, -0.13, 0.27).applyQuaternion(qC).add(pC); qG.slerp(qA, low); pG.lerp(pA, low); }
  if (sp > 0.01) { const sw = Math.sin(ph * Math.PI * 2); eul(qA, -0.5 + sw * 0.08, 1.05 + sw * 0.12, 0.2); pA.set(-0.16, -0.1, 0.27).applyQuaternion(qC).add(pC); qG.slerp(qA, sp); pG.lerp(pA, sp); }
  if (rl > 0) { eul(qA, -0.32, 0.3, 0.5); qA.premultiply(eul(_q, -pitch * 0.4, 0, 0)); pA.set(-0.1, 0.03, 0.27).applyQuaternion(qC).add(pC); qG.slerp(qA, rl * 0.9); pG.lerp(pA, rl * 0.9); }
  if (hz || hx) pG.y -= m.stagger * 0.05;
  m.gun.position.copy(pG); m.gun.quaternion.copy(qG);
  // hands: right hand (the -x side) on the grip, left hand on the handguard, at the magazine, or throwing
  const gu = m.gunModel!.userData as { mount: { under: [number, number] } | null; muzzle: THREE.Vector3 };
  F.set(0.05, -0.42, 0.9).applyQuaternion(qG); PN.set(1, 0, 0.1).applyQuaternion(qG); aimQ(qA, FR, PR.set(1, 0, 0), F, PN);
  T.set(0, -0.075, -0.04).multiplyScalar(GS).applyQuaternion(qG).add(pG); T.sub(F.set(0, -0.075, 0).applyQuaternion(qA)); joint(S, 5, CHEST, pC, qC);
  pole.set(-0.75, -0.65 + sp * 0.2, -0.35).applyQuaternion(qC); limb(m, 5, S, T, pole, NZ); put(m, 7, T, qA);
  if (pistol) pB.set(0.02, -0.08, -0.01); else if (tube) pB.set(0, -0.06, 0.3); else pB.set(0, (gu.mount ? gu.mount.under[0] : -0.03) - 0.045, Math.min(gu.mount ? gu.mount.under[1] : gu.muzzle.z * 0.45, 0.5));
  pB.multiplyScalar(GS); F.set(-0.45, 0.25, 0.85); PN.set(0.1, 1, 0);
  if (pistol) { F.set(-0.3, -0.3, 0.9); PN.set(-1, 0.1, 0); }
  if (rl > 0) { // off with the old magazine, down to the pouch, new one in, a slap on the side
    const t = m.reload, out = t < 0.18 ? 0 : t < 0.42 ? sm((t - 0.18) / 0.24) : t < 0.52 ? 1 : t < 0.74 ? 1 - sm((t - 0.52) / 0.22) : 0; F.set(-0.35, 0.8, 0.5); PN.set(-0.8, 0.3, 0.3);
    pA.set(0.01, -0.2 - (t > 0.74 && t < 0.8 ? -0.03 : 0), 0.15).multiplyScalar(GS); pB.lerp(pA, rl); pB.applyQuaternion(qG).add(pG); pA.set(0.13, -0.2, 0.2).applyQuaternion(qC).add(pC); pB.lerp(pA, out);
  } else pB.applyQuaternion(qG).add(pG);
  F.applyQuaternion(qG); PN.applyQuaternion(qG); joint(S, 11, CHEST, pC, qC); pole.set(0.55, -0.8, -0.1).applyQuaternion(qC);
  if (m.throwT > 0) { const t = 1 - m.throwT / 0.5, w = Math.sin(clamp(t, 0, 1) * Math.PI) ** 0.5, h = sm(clamp((t - 0.25) / 0.35, 0, 1)); pA.set(mix(0.42, 0.12, h), mix(0.3, 0.32, h), mix(-0.25, 0.5, h)).applyQuaternion(qC).add(pC); pB.lerp(pA, w); F.set(0, mix(0.9, -0.2, h), mix(-0.3, 1, h)); PN.set(0, 0, 1); pole.set(1, 0.1, -0.2); }
  aimQ(qB, FR, PR.set(-1, 0, 0), F, PN); T.copy(pB).sub(F.set(0, -0.075, 0).applyQuaternion(qB)); limb(m, 11, S, T, pole, NZ); put(m, 13, T, qB);
}
/** at the wheel of a vehicle (fixed pose, no weapon) */
export function seatRobot(m: RobotModel) {
  if (!REST.length) return; m.gunShown = false; pH.set(0, 0.8, 0); eul(qH, -0.12, 0, 0); put(m, HIPS, pH, qH); joint(pS, SPINE, HIPS, pH, qH); put(m, SPINE, pS, qH); joint(pC, CHEST, SPINE, pS, qH); eul(qC, 0.05, 0, 0); put(m, CHEST, pC, qC);
  joint(pN, NECK, CHEST, pC, qC); put(m, NECK, pN, qC); joint(pHd, HEAD, NECK, pN, qC); put(m, HEAD, pHd, eul(qHd, 0.02, 0, 0));
  for (let k = 0; k < 2; k++) {
    const s = k ? 1 : -1; joint(S, k ? 14 : 8, HIPS, pH, qH); T.set(s * 0.15, 0.42, 0.56); limb(m, k ? 14 : 8, S, T, pole.set(s * 0.15, 1, 0.4), Z); put(m, k ? 16 : 10, T, eul(_q, -0.35, s * 0.1, 0));
    joint(S, k ? 11 : 5, CHEST, pC, qC); T.set(s * 0.15, 1.16, 0.44); limb(m, k ? 11 : 5, S, T, pole.set(s * 0.6, -0.8, 0), NZ); F.set(-s * 0.2, 0.2, 1); put(m, k ? 13 : 7, T, aimQ(qA, FR, PR.set(-s, 0, 0), F, PN.set(-s, 0.2, 0)));
  }
}

// ---------- falling (no blood, PEGI 12): a small ragdoll of 13 points on sticks; the body rests a few seconds and fades ----------
// 0,1 hips  2,3 shoulders  4 head  5,6 elbows  7,8 wrists  9,10 knees  11,12 ankles (first of each pair on the -x side)
interface Dying { t: number; p: Float32Array; o: Float32Array; acc: number; gv: THREE.Vector3; gw: THREE.Vector3; gl: boolean; hit: boolean; still: number }
const STICKS: [number, number, number?][] = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 2], [4, 3], [2, 5], [5, 7], [3, 6], [6, 8], [0, 9], [9, 11], [1, 10], [10, 12], [4, 0, 0.8], [4, 1, 0.8], [9, 10, 0.17], [0, 11, 0.42], [1, 12, 0.42], [2, 7, 0.2], [3, 8, 0.2], [11, 12, 0.16], [9, 3, 0.45], [10, 2, 0.45]]; // third number: minimum distance only
const PB = [8, 14, 5, 11, 4, 6, 12, 7, 13, 9, 15, 10, 16], RAD = [0.12, 0.12, 0.1, 0.1, 0.13, 0.06, 0.06, 0.05, 0.05, 0.08, 0.08, 0.07, 0.07];
const dying = new Set<RobotModel>(), LEN: number[] = [];
export interface DeathFx { dust(p: THREE.Vector3): void }
export function startDeath(m: RobotModel, push: THREE.Vector3, scene: THREE.Scene) {
  if (!REST.length) return; if (!m.root.parent) scene.add(m.root); m.root.updateMatrixWorld(true);
  if (!LEN.length) for (const [a, b, l] of STICKS) LEN.push(l ?? REST[PB[a]].distanceTo(REST[PB[b]]));
  const p = new Float32Array(39), o = new Float32Array(39), k = Math.min(1.6, Math.hypot(push.x, push.y, push.z) / 6) || 0, l = Math.hypot(push.x, push.z) || 1, h = 1 / 60, tw = (Math.random() - 0.5) * 1.5;
  for (let i = 0; i < 13; i++) {
    const b = PB[i], r = REST[b], B = m.B, q = b * 12; _w.set(B[q] * r.x + B[q + 1] * r.y + B[q + 2] * r.z + B[q + 3], B[q + 4] * r.x + B[q + 5] * r.y + B[q + 6] * r.z + B[q + 7], B[q + 8] * r.x + B[q + 9] * r.y + B[q + 10] * r.z + B[q + 11]);
    const up = _w.y / 1.7; _w.applyMatrix4(m.root.matrixWorld); p[i * 3] = _w.x; p[i * 3 + 1] = _w.y; p[i * 3 + 2] = _w.z;
    const f = (0.6 + 1.9 * k) * (0.15 + up * 1.15), sd = i % 2 ? tw : -tw; o[i * 3] = _w.x - (push.x / l * f - push.z / l * sd) * h; o[i * 3 + 1] = _w.y - Math.max(0, push.y) * 0.45 * h; o[i * 3 + 2] = _w.z - (push.z / l * f + push.x / l * sd) * h;
  }
  m.gun.getWorldPosition(pG); m.gun.getWorldQuaternion(qG); m.root.rotation.set(0, 0, 0);
  m.dying = { t: 0, p, o, acc: 0, gv: new THREE.Vector3((Math.random() - 0.5) * 1.5 + push.x / l, 1.6, (Math.random() - 0.5) * 1.5 + push.z / l), gw: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 0), gl: false, hit: false, still: 0 };
  m.root.position.set((p[0] + p[3]) / 2, (p[1] + p[4]) / 2, (p[2] + p[5]) / 2); m.gun.position.copy(pG).sub(m.root.position); m.gun.quaternion.copy(qG); dying.add(m); m.marked = false; ragPose(m);
}
export function resetSoldier(m: RobotModel) { m.dying = null; dying.delete(m); m.root.rotation.set(0, 0, 0); m.root.visible = true; m.uni.uFade.value = m.fade = 1; m.crouch = m.slide = m.air = m.sprint = 0; m.aim = 1; }
const P_ = (d: Dying, i: number, out: THREE.Vector3, m: RobotModel) => out.set(d.p[i * 3], d.p[i * 3 + 1], d.p[i * 3 + 2]).sub(m.root.position);
const r0 = V(), r1 = V(), r2 = V(), r3 = V(), r4 = V(), r5 = V(), up = V(), rt = V(), fw = V();
function ragPose(m: RobotModel) {
  const d = m.dying!; P_(d, 0, r0, m); P_(d, 1, r1, m); P_(d, 2, r2, m); P_(d, 3, r3, m); P_(d, 4, r4, m);
  up.addVectors(r2, r3).sub(r0).sub(r1).normalize(); rt.subVectors(r1, r0); aimQ(qH, Y, X, up, rt); pH.addVectors(r0, r1).multiplyScalar(0.5); F.set(0, 0.05, 0).applyQuaternion(qH); pH.add(F); put(m, HIPS, pH, qH);
  rt.subVectors(r3, r2); aimQ(qC, Y, X, up, rt); qS.copy(qH).slerp(qC, 0.5); joint(pS, SPINE, HIPS, pH, qH); put(m, SPINE, pS, qS); joint(pC, CHEST, SPINE, pS, qS); put(m, CHEST, pC, qC); joint(pN, NECK, CHEST, pC, qC);
  F.subVectors(r4, pN); if (F.lengthSq() < 1e-4) F.copy(up); aimQ(qHd, Y, X, F, rt); put(m, NECK, pN, qHd); joint(pHd, HEAD, NECK, pN, qHd); put(m, HEAD, pHd, qHd); fw.crossVectors(rt, up).normalize();
  for (let k = 0; k < 2; k++) for (const arm of [true, false]) {
    const i = arm ? (k ? 11 : 5) : k ? 14 : 8, [a, b, c] = arm ? [2 + k, 5 + k, 7 + k] : [k, 9 + k, 11 + k]; P_(d, a, r0, m); P_(d, b, r1, m); P_(d, c, r5, m);
    pole.copy(r1).sub(F.addVectors(r0, r5).multiplyScalar(0.5)); if (pole.lengthSq() < 0.0016) pole.copy(fw).multiplyScalar(arm ? -1 : 1); joint(S, i, arm ? CHEST : HIPS, arm ? pC : pH, arm ? qC : qH);
    limb(m, i, S, r5, pole, arm ? NZ : Z); F.subVectors(r5, r1); aimQ(qA, FR, Z, F, arm ? PN.copy(pole).negate() : fw); put(m, i + 2, r5, qA);
  }
}
/** Per frame: simulate the falling bodies, let them rest, fade them out. */
export function updateDying(dt: number, ground: (x: number, z: number, y: number) => number, fx: DeathFx, only?: RobotModel) {
  const h = 1 / 60;
  for (const m of dying) { if (only && m !== only) continue;
    const d = m.dying!, p = d.p, o = d.o; d.t += dt; m.uni.uFlash.value = Math.max(0, m.uni.uFlash.value - dt * 5);
    if (d.still < 20) { d.acc = Math.min(0.1, d.acc + dt); while (d.acc >= h) {
      d.acc -= h; let mv = 0;
      for (let i = 0; i < 39; i++) { const v = (p[i] - o[i]) * 0.992; o[i] = p[i]; p[i] += v - (i % 3 === 1 ? 14 * h * h : 0); mv = Math.max(mv, Math.abs(v)); }
      for (let it = 0; it < 6; it++) {
        for (let s = 0; s < STICKS.length; s++) {
          const [a, b, mn] = STICKS[s], i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-4; if (mn !== undefined && l >= LEN[s]) continue;
          const f = ((l - LEN[s]) / l) * 0.5; p[i] += x * f; p[i + 1] += y * f; p[i + 2] += z * f; p[j] -= x * f; p[j + 1] -= y * f; p[j + 2] -= z * f;
        }
        if (it % 2) for (let i = 0; i < 13; i++) { const q = i * 3, g = ground(p[q], p[q + 2], p[q + 1] + 0.4) + RAD[i]; if (p[q + 1] < g) { if (g - p[q + 1] > 0.8) { p[q] = o[q]; p[q + 2] = o[q + 2]; continue; } p[q + 1] = g; o[q] += (p[q] - o[q]) * 0.3; o[q + 2] += (p[q + 2] - o[q + 2]) * 0.3; o[q + 1] = Math.max(o[q + 1], g - 0.004); if (i < 4 && !d.hit) { d.hit = true; fx.dust(_w.set(p[q], g, p[q + 2])); } } }
      }
      d.still = mv < 0.004 && d.t > 1 ? d.still + 1 : 0;
    }
    const gx = m.gun.position.add(m.root.position); m.root.position.set((p[0] + p[3]) / 2, (p[1] + p[4]) / 2, (p[2] + p[5]) / 2);
    if (!d.gl) { d.gv.y -= 14 * dt; gx.addScaledVector(d.gv, dt); m.gun.rotateX(d.gw.x * dt); m.gun.rotateY(d.gw.y * dt); const g = ground(gx.x, gx.z, gx.y + 0.3) + 0.04; if (gx.y < g) { gx.y = g; d.gl = true; F.set(0, 0, 1).applyQuaternion(m.gun.quaternion).setY(0).normalize(); aimQ(m.gun.quaternion, Z, X, F, Y); } }
    gx.sub(m.root.position); ragPose(m); }
    if (d.t > 4.2) m.uni.uFade.value = Math.max(0, 1 - (d.t - 4.2) / 0.7);
    if (d.t > 4.9) { m.root.parent?.remove(m.root); dying.delete(m); m.root.visible = false; }
  }
}

// ---------- first-person gloves and sleeves ----------
let handMat: THREE.Material | null = null; const fpCache = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>();
export function buildViewArms(team: number, skin = 'standard'): { right: THREE.Mesh; left: THREE.Mesh } {
  const key = team + skin; let g = fpCache.get(key);
  if (!g) {
    const P = palOf(team, skin, 'rifleman'), c = new THREE.Color(), rc = ROLES.map((r) => c.set(P[r]).clone());
    g = ['viewR', 'viewL'].map((n) => { const q = parts[n].clone(), sk = q.attributes.sk, col = new Uint8Array(sk.count * 4); for (let i = 0; i < sk.count; i++) { const k = rc[sk.getX(i)], s = sk.getZ(i) * 1.35; col[i * 4] = Math.min(255, k.r * s); col[i * 4 + 1] = Math.min(255, k.g * s); col[i * 4 + 2] = Math.min(255, k.b * s); col[i * 4 + 3] = 255; } q.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); return q; }) as [THREE.BufferGeometry, THREE.BufferGeometry];
    fpCache.set(key, g);
  }
  handMat ??= surfaceMaterial({}, undefined, 'hand');
  const [right, left] = g.map((q) => { const o = new THREE.Mesh(q, handMat!); o.renderOrder = 5; o.frustumCulled = false; return o; }); return { right, left };
}
