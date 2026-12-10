import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildGun } from './guns';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TEAM_COLORS = ['#19c9d6', '#ff7a1f'];
export const TEAM_NAMES = ['TIDE CORPS', 'EMBER LEGION'];

// Team armour is the dominant colour; light grey/white secondary; mid-grey joints (never near-black).
const PAL = [
  { armor: '#2ccfdc', armor2: '#14a3b1', light: '#e6ecef', joint: '#8794a0', glow: '#8ff8ff', rim: '#3cf0ff' },
  { armor: '#ff7a1f', armor2: '#d4581a', light: '#ece4dc', joint: '#8f8580', glow: '#ffd36b', rim: '#ff8a2e' },
];

/** Shared per-robot uniforms: hit flash (white) + team rim light. */
export interface RobotUniforms { uFlash: { value: number }; uRim: { value: THREE.Color }; uFade: { value: number } }

function robotMat(color: string, u: RobotUniforms) {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlash = u.uFlash; sh.uniforms.uRim = u.uRim; sh.uniforms.uFade = u.uFade;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFlash; uniform vec3 uRim; uniform float uFade;')
      .replace('void main() {', `void main() {
        if (uFade < 0.99) { // screen-door dither fade (no see-through glow)
          vec2 q = mod(floor(gl_FragCoord.xy), 4.0);
          float b = mod(q.x * 2.0 + q.y * 3.0 + floor(q.x / 2.0) * 5.0, 16.0) / 16.0;
          if (b >= uFade) discard;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5);
        totalEmissiveRadiance += uRim * rimF * 0.22 * diffuseColor.rgb + vec3(uFlash * 0.9);`);
  };
  m.customProgramCacheKey = () => 'robotRim';
  return m;
}
const glowMats = new Map<string, THREE.MeshBasicMaterial>();
function glow(color: string, k = 3) {
  const key = color + k; let m = glowMats.get(key);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }); glowMats.set(key, m); }
  return m;
}

const rb = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 1, r);
const G = {
  torso: rb(0.74, 0.6, 0.48, 0.08),
  chest: rb(0.6, 0.32, 0.14, 0.05),
  chestStrip: new THREE.BoxGeometry(0.42, 0.035, 0.02),
  pelvis: rb(0.5, 0.2, 0.36, 0.05),
  belt: new THREE.BoxGeometry(0.54, 0.06, 0.4),
  head: rb(0.42, 0.32, 0.4, 0.07),
  visor: new THREE.BoxGeometry(0.34, 0.08, 0.05),
  crest: rb(0.08, 0.1, 0.32, 0.03),
  antenna: new THREE.CylinderGeometry(0.018, 0.018, 0.34, 4),
  antTip: new THREE.OctahedronGeometry(0.045, 0),
  shoulder: rb(0.3, 0.24, 0.36, 0.06),
  shoulderStrip: new THREE.BoxGeometry(0.02, 0.05, 0.28),
  arm: rb(0.16, 0.5, 0.16, 0.03),
  elbow: new THREE.CylinderGeometry(0.1, 0.1, 0.18, 6),
  thigh: rb(0.2, 0.42, 0.22, 0.04),
  knee: rb(0.22, 0.14, 0.12, 0.04),
  kneeJ: new THREE.CylinderGeometry(0.09, 0.09, 0.24, 6),
  shin: rb(0.19, 0.42, 0.21, 0.04),
  shinStrip: new THREE.BoxGeometry(0.03, 0.22, 0.02),
  foot: rb(0.24, 0.1, 0.36, 0.03),
  pack: rb(0.48, 0.42, 0.22, 0.06),
  packLight: new THREE.BoxGeometry(0.06, 0.2, 0.02),
  cape: new THREE.BoxGeometry(0.56, 0.75, 0.03).translate(0, -0.375, 0),
};

export interface RobotModel {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  kneeL: THREE.Group; kneeR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  muzzle: THREE.Object3D;
  gun: THREE.Group;
  parts: THREE.Mesh[];
  uni: RobotUniforms;
  cape: THREE.Mesh | null;
  kick: number; // arm recoil 0..1
  fade: number; // 1 = fully visible
  mats: THREE.MeshLambertMaterial[];
  team: number; gunId: string; gunModel: THREE.Group | null;
}

export function buildRobot(team: number, isPlayer = false): RobotModel {
  const P = PAL[team];
  const uni: RobotUniforms = { uFlash: { value: 0 }, uRim: { value: new THREE.Color(P.rim) }, uFade: { value: 1 } };
  const armor = robotMat(P.armor, uni), armor2 = robotMat(P.armor2, uni), light = robotMat(P.light, uni), joint = robotMat(P.joint, uni);
  const mats = [armor, armor2, light, joint];
  const gl = glow(P.glow, 1.5), glowStrong = glow(isPlayer ? '#ffffff' : P.glow, 2.2);
  const parts: THREE.Mesh[] = [];
  const box = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, shadow = true) => {
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = shadow; parent.add(me); parts.push(me); return me;
  };
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.92; root.add(body);
  box(G.pelvis, joint, body, 0, 0, 0);
  box(G.belt, armor2, body, 0, 0.08, 0, false);
  const torso = new THREE.Group(); torso.position.y = 0.42; body.add(torso);
  box(G.torso, armor, torso, 0, 0, 0);
  box(G.chest, light, torso, 0, 0.06, 0.27);
  box(G.chestStrip, gl, torso, 0, -0.06, 0.345, false);
  box(G.pack, armor2, torso, 0, 0.02, -0.33);
  box(G.packLight, gl, torso, -0.12, 0.02, -0.45, false);
  box(G.packLight, gl, torso, 0.12, 0.02, -0.45, false);
  const head = new THREE.Group(); head.position.y = 0.5; torso.add(head);
  box(G.head, light, head, 0, 0, 0);
  box(G.crest, armor, head, 0, 0.19, -0.02);
  box(G.visor, gl, head, 0, 0.02, 0.2, false);
  box(G.antenna, joint, head, 0.14, 0.3, -0.08, false);
  box(G.antTip, glowStrong, head, 0.14, 0.48, -0.08, false);
  let cape: THREE.Mesh | null = null;
  if (isPlayer) {
    // the player's own robot: a second bright antenna and a short team cape
    box(G.antenna, joint, head, -0.14, 0.3, -0.08, false);
    box(G.antTip, glowStrong, head, -0.14, 0.48, -0.08, false);
    cape = box(G.cape, armor2, torso, 0, 0.24, -0.46);
  }
  const mkArm = (s: number) => {
    const a = new THREE.Group(); a.position.set(0.5 * s, 0.18, 0); torso.add(a);
    box(G.shoulder, armor, a, 0.03 * s, 0.05, 0);
    box(G.shoulderStrip, gl, a, 0.185 * s, 0.05, 0, false);
    box(G.arm, light, a, 0, -0.3, 0);
    const el = box(G.elbow, joint, a, 0, -0.5, 0, false); el.rotation.z = Math.PI / 2;
    return a;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  // rifle held forward in the right arm
  const gun = new THREE.Group(); gun.position.set(0, -0.52, 0.1); gun.rotation.x = Math.PI / 2; armR.add(gun);
  const muzzle = new THREE.Object3D(); gun.add(muzzle);
  armR.rotation.x = -1.5; armL.rotation.x = -1.2; armL.rotation.z = 0.5;
  const mkLeg = (s: number) => {
    const l = new THREE.Group(); l.position.set(0.16 * s, -0.08, 0); body.add(l);
    box(G.thigh, armor, l, 0, -0.22, 0);
    const k = new THREE.Group(); k.position.y = -0.44; l.add(k);
    const kj = box(G.kneeJ, joint, k, 0, 0, 0, false); kj.rotation.z = Math.PI / 2;
    box(G.knee, light, k, 0, 0.0, 0.1, false);
    box(G.shin, armor2, k, 0, -0.2, 0);
    box(G.shinStrip, gl, k, 0.0, -0.2, 0.11, false);
    box(G.foot, light, k, 0, -0.4, 0.05);
    return [l, k] as const;
  };
  const [legL, kneeL] = mkLeg(-1), [legR, kneeR] = mkLeg(1);
  const m: RobotModel = { root, body, head, legL, legR, kneeL, kneeR, armL, armR, muzzle, gun, parts, uni, cape, kick: 0, fade: 1, mats, team, gunId: '', gunModel: null };
  setGun(m, 'rifle');
  return m;
}

/** Walk cycle + aim pitch + recoil kick. phase in radians, amount 0..1 */
export function animateRobot(m: RobotModel, phase: number, amount: number, pitch: number, time = 0) {
  const s = Math.sin(phase) * 0.7 * amount;
  m.legL.rotation.x = s; m.legR.rotation.x = -s;
  m.kneeL.rotation.x = Math.max(0, -Math.cos(phase)) * 0.9 * amount;
  m.kneeR.rotation.x = Math.max(0, Math.cos(phase)) * 0.9 * amount;
  m.body.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.06 * amount;
  m.body.rotation.z = Math.sin(phase) * 0.045 * amount; // weight shift in the gait
  m.body.rotation.y = Math.sin(phase) * 0.06 * amount;
  const k = m.kick;
  m.armR.rotation.x = -1.5 - pitch + k * 0.28; m.armL.rotation.x = -1.2 - pitch + k * 0.18;
  m.gun.position.z = 0.1 - k * 0.08;
  m.head.rotation.x = -pitch * 0.6;
  if (m.cape) m.cape.rotation.x = 0.12 + amount * 0.35 + Math.sin(time * 6 + phase) * 0.06;
}

/** Fade a robot (camera too close). Switches its materials to transparent only while needed. */
export function setRobotFade(m: RobotModel, f: number) {
  if (Math.abs(f - m.fade) < 0.01) return;
  m.fade = f; m.uni.uFade.value = f;
  // glow parts switch off completely while faded (no ghostly light strips)
  for (const p of m.parts) if ((p.material as THREE.Material).type === 'MeshBasicMaterial') p.visible = f > 0.99;
  m.root.visible = f > 0.05;
}

/** Put the weapon model in the robot's hands (muzzle moves to the model's barrel end). */
export function setGun(m: RobotModel, id: string) {
  if (m.gunId === id) return;
  if (m.gunModel) { m.gun.remove(m.gunModel); for (const c of m.gunModel.children) { const i = m.parts.indexOf(c as THREE.Mesh); if (i >= 0) m.parts.splice(i, 1); } }
  const g = buildGun(id, PAL[m.team].glow, true, TEAM_COLORS[m.team]);
  g.scale.setScalar(1.45); g.position.set(0, 0.02, 0.05); // ~30 % bigger than before so the silhouette reads in third person
  m.gun.add(g); m.gunModel = g; m.gunId = id;
  m.parts.push(g.children[0] as THREE.Mesh);
  m.muzzle.position.copy(g.userData.muzzle).multiplyScalar(1.45).add(g.position);
}

// ---------- LOD: one merged box mesh for robots far from the camera ----------
const lodCache = new Map<string, THREE.BufferGeometry>();
const lodMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _bb = new THREE.Box3(), _sz = new THREE.Vector3(), _c = new THREE.Vector3();
function lodGeo(m: RobotModel, key: string) {
  let g = lodCache.get(key); if (g) return g;
  m.root.updateMatrixWorld(true); _inv.copy(m.root.matrixWorld).invert();
  const geos: THREE.BufferGeometry[] = [];
  m.root.traverse((o) => {
    const me = o as THREE.Mesh; if (!me.isMesh || me.userData.lod || !me.visible) return;
    if (!me.geometry.boundingBox) me.geometry.computeBoundingBox();
    _bb.copy(me.geometry.boundingBox!); _bb.getSize(_sz); _bb.getCenter(_c);
    if (_sz.x * _sz.y * _sz.z < 0.0004) return; // tiny details vanish at range
    const b = new THREE.BoxGeometry(Math.max(_sz.x, 0.02), Math.max(_sz.y, 0.02), Math.max(_sz.z, 0.02)).toNonIndexed(); b.deleteAttribute('uv');
    b.translate(_c.x, _c.y, _c.z);
    _rel.multiplyMatrices(_inv, me.matrixWorld); b.applyMatrix4(_rel);
    const mat = (Array.isArray(me.material) ? me.material[0] : me.material) as THREE.MeshLambertMaterial;
    const col = mat.color ? mat.color.clone() : new THREE.Color('#888'); if (col.r > 1 || col.g > 1 || col.b > 1) col.multiplyScalar(1 / Math.max(col.r, col.g, col.b));
    const n = b.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    b.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(b);
  });
  g = mergeGeometries(geos)!; lodCache.set(key, g); return g;
}
/** Show the far LOD (true) or the full animated model (false). */
export function setRobotLod(m: RobotModel & { lod?: THREE.Mesh; lodKey?: string }, far: boolean) {
  if (far) {
    const key = m.team + ':' + m.gunId + ':' + (m.cape ? 'p' : '');
    if (!m.lod || m.lodKey !== key) {
      if (m.lod) m.root.remove(m.lod);
      const vis = m.body.visible; m.body.visible = true; animateRobot(m, 0, 0, 0);
      const geo = lodGeo(m, key); m.body.visible = vis;
      m.lod = new THREE.Mesh(geo, lodMat); m.lod.userData.lod = true; m.lod.castShadow = true; m.lodKey = key; m.root.add(m.lod);
    }
  }
  m.body.visible = !far; if (m.lod) m.lod.visible = far;
}
