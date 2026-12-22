import * as THREE from 'three';
import { height, normalAt, obstacles, MAP, WATER, world } from './terrain';
import { groundAt, pushOut } from './solids';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadGlb } from './packed';
import { compact, surfaceMaterial, modules } from './kit';
import { stylePatch } from './style3d';
import { buildRobot, seatRobot } from './soldier';

export type VKind = 'truck' | 'buggy' | 'tank' | 'mech' | 'heli' | 'jet' | 'boat';
/** flying vehicles: no ground driving, can't capture points, crash when shot down */
export const isAir = (v: { spec: { kind: VKind } }) => v.spec.kind === 'heli' || v.spec.kind === 'jet';
export interface VSpec {
  kind: VKind; name: string; hp: number; maxSpeed: number; accel: number; turn: number; reverse: number;
  // weapon
  rate: number; dmg: number; shell: boolean; mag: number; reload: number; spread: number;
  half: [number, number, number]; // collision half extents (x, y, z)
  seatY: number; camBack: number; camUp: number; respawn: number;
}
export const VSPECS: Record<VKind, VSpec> = {
  truck: { kind: 'truck', name: 'SUPPLY TRUCK', hp: 850, maxSpeed: 5, accel: 5, turn: 1.1, reverse: 4, rate: 1, dmg: 0, shell: false, mag: 0, reload: 1, spread: 0, half: [1.25, 1.6, 3.7], seatY: 2, camBack: 12, camUp: 4, respawn: 1e9 }, // only in the convoy event (moments.ts)
  buggy: { kind: 'buggy', name: 'SCOUT BUGGY', hp: 420, maxSpeed: 24, accel: 16, turn: 1.9, reverse: 8, rate: 10, dmg: 15, shell: false, mag: 60, reload: 2.2, spread: 0.02, half: [1.1, 0.8, 1.9], seatY: 1.1, camBack: 8, camUp: 2.6, respawn: 25 },
  mech: { kind: 'mech', name: 'TITAN MECH', hp: 1500, maxSpeed: 6.5, accel: 5, turn: 1.2, reverse: 4, rate: 7, dmg: 38, shell: false, mag: 90, reload: 2.4, spread: 0.014, half: [1.7, 3.3, 1.5], seatY: 4.6, camBack: 15, camUp: 6.5, respawn: 1e9 },
  heli: { kind: 'heli', name: 'HORNET GUNSHIP', hp: 900, maxSpeed: 26, accel: 10, turn: 1.6, reverse: 8, rate: 12, dmg: 16, shell: false, mag: 120, reload: 2.5, spread: 0.022, half: [1.4, 1.3, 3.6], seatY: 1.6, camBack: 13, camUp: 4.5, respawn: 50 },
  jet: { kind: 'jet', name: 'ARROW JET', hp: 650, maxSpeed: 64, accel: 15, turn: 1.25, reverse: 0, rate: 14, dmg: 18, shell: false, mag: 160, reload: 2.2, spread: 0.012, half: [3.4, 1.0, 4.4], seatY: 1.7, camBack: 19, camUp: 5.5, respawn: 45 },
  boat: { kind: 'boat', name: 'SEA RAIDER', hp: 700, maxSpeed: 21, accel: 9, turn: 1.15, reverse: 6, rate: 10, dmg: 15, shell: false, mag: 80, reload: 2.2, spread: 0.02, half: [1.3, 0.9, 3.3], seatY: 1.3, camBack: 10, camUp: 3.4, respawn: 35 },
  tank: { kind: 'tank', name: 'HAMMER TANK', hp: 1400, maxSpeed: 11, accel: 6, turn: 0.9, reverse: 5, rate: 0.4, dmg: 260, shell: true, mag: 1, reload: 2.6, spread: 0.004, half: [1.7, 1.1, 2.6], seatY: 1.6, camBack: 11, camUp: 3.6, respawn: 45 },
};

export interface Vehicle {
  id: number; spec: VSpec; team: number; home: { x: number; z: number; yaw: number };
  root: THREE.Group; turret: THREE.Group; barrel: THREE.Object3D; muzzle: THREE.Object3D; wheels: THREE.Object3D[];
  pos: THREE.Vector3; yaw: number; speed: number; vy: number; tYaw: number; tPitch: number;
  hp: number; alive: boolean; respawnT: number; driver: any | null; claimedBy: any | null; empT?: number;
  fireT: number; mag: number; reloadT: number; parts: THREE.Mesh[]; smokeT: number; quat: THREE.Quaternion; idleT: number;
  exhaust: THREE.Object3D; track: { value: number }; trackD?: number;
  ants: THREE.Object3D[]; driverFig: THREE.Object3D; barrelZ: number; recoil: number; bsmoke: number; burnT: number; dustT: number; waitT?: number;
  legs?: THREE.Object3D[]; pods?: THREE.Object3D[]; rotors?: THREE.Object3D[];
  /** jet: nose pitch, bomb cooldown, roll (visual), airborne */ jp?: number; bombT?: number; roll?: number; air?: boolean; bob?: number;
  /** helicopter: vertical speed, strafe speed, crash state (spin) */ hvy?: number; hstr?: number; crash?: number; hrocketT?: number; hpodI?: number;
}

// ---------- models (tools/blender/vehicles.py -> public/models/vehicles.glb), painted per team, one shared surface material ----------
const nodes: Record<string, THREE.Object3D> = {}, geos = new Map<string, THREE.BufferGeometry>();
export async function loadVehicles(url = './models/vehicles.glb') { for (const o of (await loadGlb(url, true)).scene.children) nodes[o.name] = o; }
const PAINT = ['#5f86a0', '#a2573a'], BAND = ['#2ad4ea', '#ff8a1e'];
function geo(name: string, team: number) {
  const k = name + team; let g = geos.get(k); if (!g) geos.set(k, g = compact(nodes[name], { paint: ['metal', new THREE.Color(PAINT[team])], band: ['metal', new THREE.Color(BAND[team]).multiplyScalar(1.3)] })); return g;
}
let vehMat: THREE.Material | null = null;
/** tank track: scrolling tread stripes, offset per vehicle */
function trackMat(u: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ color: '#3a3733' });
  m.onBeforeCompile = (sh) => {
    stylePatch(sh, 0.3);
    sh.uniforms.uTrack = u;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTP; uniform float uTrack;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float tr = step(0.5, fract((vTP.z + vTP.y) * 3.0 - uTrack)); vec4 diffuseColor = vec4(diffuse * (0.7 + 0.45 * tr), opacity);');
  };
  m.customProgramCacheKey = () => 'track';
  return m;
}

export function buildVehicle(kind: VKind, team: number) {
  const m = (vehMat ??= surfaceMaterial({}, (s) => { stylePatch(s, 0.3); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.5;'); }, 'veh'));
  const root = new THREE.Group(), turret = new THREE.Group(), barrel = new THREE.Group(), muzzle = new THREE.Object3D(), exhaust = new THREE.Object3D(), track = { value: 0 };
  const parts: THREE.Mesh[] = [], wheels: THREE.Object3D[] = [], ants: THREE.Object3D[] = [], legs: THREE.Object3D[] = [], pods: THREE.Object3D[] = [], rotors: THREE.Object3D[] = [];
  const put = (name: string, p: THREE.Object3D) => { const me = new THREE.Mesh(geo(name, team), m); me.castShadow = me.receiveShadow = true; p.add(me); parts.push(me); return me; };
  const at = <T extends THREE.Object3D>(o: T, p: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); p.add(o); return o; };
  // the soldier at the controls (shown while someone drives)
  const driverFig = new THREE.Group(); driverFig.visible = false;
  { const sm = buildRobot(team, false); seatRobot(sm); sm.root.position.y = -0.8; driverFig.add(sm.root); (driverFig as any).soldier = sm; }
  if (kind === 'truck') { const me = new THREE.Mesh(modules.truck.hi, m); me.castShadow = me.receiveShadow = true; root.add(me); parts.push(me); } else put(kind, root);
  if (kind === 'truck') { at(turret, root, 0, 1.4, -1.2); turret.add(barrel); at(muzzle, barrel, 0, 0, 0.5); at(exhaust, root, 1.0, 0.9, 0.9); driverFig.scale.setScalar(0.01); }
  else if (kind === 'heli') {
    at(turret, root, 0, 0.95, 2.0); put('heli_turret', turret); at(barrel, turret, 0, -0.05, 0.2); put('heli_barrel', barrel); at(muzzle, barrel, 0, 0, 1.25);
    const mr = at(new THREE.Group(), root, 0, 3.25, -0.2), tr = at(new THREE.Group(), root, 0.16, 2.95, -5.2); put('heli_rotor', mr); put('heli_tail', tr); rotors.push(mr, tr);
    for (const s of [-1, 1]) pods.push(at(new THREE.Object3D(), root, s * 1.65, 1.24, 0.85));
    at(exhaust, root, 0, 2.6, -1.6); at(driverFig, root, 0, 1.45, 0.9); driverFig.scale.setScalar(0.8);
  } else if (kind === 'mech') {
    for (const s of [-1, 1]) { const hip = at(new THREE.Group(), root, s * 1.15, 3.4, 0), knee = at(new THREE.Group(), hip, 0, -1.8, 0.05); put('mech_hip', hip); put('mech_knee', knee); legs.push(hip, knee); }
    at(turret, root, 0, 3.85, 0); put('mech_turret', turret); at(barrel, turret, 1.75, 0.95, 0.2); put('mech_barrel', barrel); at(muzzle, barrel, 0, 0, 3.0); at(exhaust, turret, 0, 0.6, -1.75);
    for (let i = 0; i < 6; i++) pods.push(at(new THREE.Object3D(), turret, -1.95 + (i % 2) * 0.4, 1.8 - Math.floor(i / 2) * 0.25, 0.9));
    driverFig.scale.setScalar(0.01);
  } else if (kind === 'buggy') {
    for (const [x, z] of [[-1.0, 1.2], [1.0, 1.2], [-1.0, -1.2], [1.0, -1.2]]) { const sp = at(new THREE.Group(), root, x, 0.45, z); sp.userData.susp = true; wheels.push(put('buggy_wheel', sp)); }
    at(driverFig, root, 0.32, 1.12, -0.12); at(turret, root, 0, 1.86, -0.62); put('buggy_turret', turret); at(barrel, turret, 0, 0.26, 0.1); put('buggy_barrel', barrel); at(muzzle, barrel, 0, 0, 1.2); at(exhaust, root, 0.6, 0.7, -1.8);
  } else if (kind === 'tank') {
    const tm = trackMat(track), k = 'track'; let g = geos.get(k); if (!g) geos.set(k, g = mergeGeometries([-1.5, 1.5].map((x) => new RoundedBoxGeometry(0.62, 0.84, 5.2, 3, 0.3).translate(x, 0.45, 0)))!);
    const t = new THREE.Mesh(g, tm); t.castShadow = t.receiveShadow = true; root.add(t); parts.push(t);
    at(turret, root, 0, 1.58, -0.3); put('tank_turret', turret); at(barrel, turret, 0, 0.36, 1.3); put('tank_barrel', barrel); at(muzzle, barrel, 0, 0, 3.15); at(exhaust, root, -1.0, 1.5, -2.7);
    at(driverFig, turret, -0.55, 0.55, 0.1);
  } else if (kind === 'jet') {
    at(turret, root, 0, 1.4, 5.0); turret.add(barrel); at(muzzle, barrel, 0, 0, 0.6); at(exhaust, root, 0, 1.6, -4.3); driverFig.scale.setScalar(0.01); pods.push(at(new THREE.Object3D(), root, 0, 0.9, 0));
  } else {
    at(turret, root, 0, 1.3, 1.6); put('boat_turret', turret); at(barrel, turret, 0, 0.4, 0.15); put('boat_barrel', barrel); at(muzzle, barrel, 0, 0, 1.25); at(exhaust, root, 0, 1.1, -3.3); at(driverFig, root, 0, 1.55, -2.1);
  }
  return { root, turret, barrel, muzzle, wheels, parts, exhaust, track, ants, driverFig, barrelZ: barrel.position.z, recoil: 0, bsmoke: 0, burnT: 0, dustT: 0, legs, pods, rotors };
}

const tmpN = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);

/** throttle -1..1, steer -1..1 */
export function driveVehicle(v: Vehicle, throttle: number, steer: number, dt: number) {
  const s = v.spec;
  const n = v.pos.y > height(v.pos.x, v.pos.z) + 0.7 ? tmpN.set(0, 1, 0) : normalAt(v.pos.x, v.pos.z, tmpN);
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  const slope = -(n.x * fx + n.z * fz); // >0 uphill
  let target = throttle > 0 ? throttle * s.maxSpeed : throttle * s.reverse;
  if (slope > 0.3) target *= Math.max(slope > 0.75 ? 0 : 0.4, 1 - (slope - 0.3) * 1.1);
  const a = throttle === 0 ? s.accel * 0.6 : s.accel;
  v.speed += Math.max(-a * dt, Math.min(a * dt, target - v.speed));
  const turnK = Math.min(1, Math.abs(v.speed) / 4 + (s.kind === 'buggy' ? 0 : s.kind === 'mech' ? 1 : 0.6));
  v.yaw -= steer * s.turn * dt * turnK * (v.speed < -0.5 ? -1 : 1);
  let nx = v.pos.x + Math.sin(v.yaw) * v.speed * dt, nz = v.pos.z + Math.cos(v.yaw) * v.speed * dt;
  const r = s.half[0] * 0.9 + 0.3;
  for (const o of obstacles) {
    if (s.kind === 'mech' && o.r < 3) continue; // the mech steps over rocks, crates and walls
    const dx = nx - o.x, dz = nz - o.z, rr = o.r + r;
    if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && v.pos.y < o.top - 0.4) { const d = Math.sqrt(d2) || 0.01; nx = o.x + dx / d * rr; nz = o.z + dz / d * rr; v.speed *= 0.6; }
  }
  { // buildings, walls and containers: a circle at the nose and one at the tail
    const L = Math.max(0, s.half[2] - s.half[0]) * 0.9, sx = Math.sin(v.yaw) * L, sz = Math.cos(v.yaw) * L, R = s.half[0] * 0.95, mt = s.kind === 'mech' ? 2.2 : 0.6;
    for (const k of L > 0.2 ? [1, -1] : [0]) { const px = nx + sx * k, pz = nz + sz * k, q = pushOut(px, pz, v.pos.y, R, 2.2, mt); if (q.hit) { const ex = q.x - px, ez = q.z - pz, l = Math.hypot(ex, ez) || 1, head = Math.abs((ex * Math.sin(v.yaw) + ez * Math.cos(v.yaw)) / l); nx += ex; nz += ez; if (k) v.yaw += Math.max(-0.03, Math.min(0.03, (ex * Math.cos(v.yaw) - ez * Math.sin(v.yaw)) * k * 0.12)); v.speed *= 1 - 0.35 * head; } }
  }
  const F = (x: number, z: number) => groundAt(x, z, v.pos.y, height(x, z));
  const lim = MAP * 0.95;
  nx = Math.max(-lim, Math.min(lim, nx)); nz = Math.max(-lim, Math.min(lim, nz));
  if (F(nx, nz) < WATER + 0.5) { nx = v.pos.x; nz = v.pos.z; v.speed *= -0.3; }
  v.pos.x = nx; v.pos.z = nz;
  const g = F(nx, nz);
  v.vy -= 22 * dt; v.pos.y += v.vy * dt;
  if (v.pos.y <= g) { v.pos.y = g; v.vy = 0; }
  else if (v.pos.y - g < 0.5 && v.vy <= 0) { v.pos.y = g; v.vy = 0; }
  // orient to ground: average normal under the hull
  const hz = s.half[2] * 0.8, hx = s.half[0] * 0.8;
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
  const hf = F(nx + sy * hz, nz + cy * hz), hb = F(nx - sy * hz, nz - cy * hz);
  const hr = F(nx - cy * hx, nz + sy * hx), hl = F(nx + cy * hx, nz - sy * hx);
  const mech = s.kind === 'mech'; const pitch = mech ? 0 : Math.atan2(hb - hf, hz * 2), roll = mech ? 0 : Math.atan2(hr - hl, hx * 2);
  const e = new THREE.Euler(pitch, v.yaw, roll, 'YXZ');
  tmpQ.setFromEuler(e);
  v.quat.slerp(tmpQ, Math.min(1, dt * 8));
  v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
  for (const w of v.wheels) w.rotation.x += v.speed * dt / (s.kind === 'buggy' ? 0.45 : 0.28);
  // buggy suspension: each wheel reaches for the ground under it, then springs back
  if (s.kind === 'buggy') for (const w of v.wheels) {
    const sp = w.parent!; if (!sp.userData.susp) continue;
    const lx = sp.position.x, lz = sp.position.z; const wx = nx + cy * lx + sy * lz, wz = nz - sy * lx + cy * lz;
    const plane = v.pos.y + lz * (hf - hb) / (hz * 2) + lx * (hl - hr) / (hx * 2);
    const tgt = Math.max(-0.22, Math.min(0.22, height(wx, wz) - plane));
    sp.position.y += ((0.45 + tgt) - sp.position.y) * Math.min(1, dt * 14);
  }
  // antennas sway with acceleration and turning
  for (const a of v.ants) { a.rotation.x += ((-v.speed * 0.012) + Math.sin(performance.now() * 0.004 + a.position.x) * 0.03 - a.rotation.x) * Math.min(1, dt * 5); a.rotation.z = Math.sin(performance.now() * 0.006 + a.position.x * 3) * 0.04 * Math.min(1, Math.abs(v.speed) / 5 + 0.3); }
  v.track.value += v.speed * dt * 3;
  // tyre / track marks behind both sides, roughly every 0.8 m driven
  if (world && !mech && v.pos.y - g < 0.1) {
    v.trackD = (v.trackD ?? 0) + Math.abs(v.speed) * dt;
    if (v.trackD > 0.8) {
      v.trackD = 0; const w = s.kind === 'tank' ? 0.55 : 0.32, o = s.half[0] * (s.kind === 'tank' ? 0.75 : 0.8);
      for (const k of [-1, 1]) world.addTrack(nx + cy * o * k - sy * hz * 0.9, nz - sy * o * k - cy * hz * 0.9, v.yaw, w);
    }
  }
  void tmpM; void up;
}

/** Aim the turret at world yaw/pitch (smoothly, limited turn rate). */
export function aimTurret(v: Vehicle, yaw: number, pitch: number, dt: number) {
  const rate = v.spec.kind === 'tank' ? 1.6 : v.spec.kind === 'mech' ? 2.4 : v.spec.kind === 'heli' ? 4 : v.spec.kind === 'jet' ? 9 : 6;
  let d = yaw - v.tYaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  v.tYaw += Math.max(-rate * dt, Math.min(rate * dt, d));
  v.tPitch += Math.max(-rate * dt, Math.min(rate * dt, pitch - v.tPitch));
  v.tPitch = Math.max(isAir(v) ? -1.3 : -0.25, Math.min(v.spec.kind === 'jet' ? 1.3 : 0.5, v.tPitch));
  // local turret yaw relative to hull
  let ly = v.tYaw - v.yaw; while (ly > Math.PI) ly -= Math.PI * 2; while (ly < -Math.PI) ly += Math.PI * 2;
  v.turret.rotation.y = ly;
  v.barrel.rotation.x = -v.tPitch;
}

/** Ray vs vehicle oriented box. Returns distance or Infinity. */
export function rayVehicle(v: Vehicle, o: THREE.Vector3, d: THREE.Vector3, max: number) {
  const [hx, hy, hz] = v.spec.half;
  const c = v.pos.clone(); c.y += hy;
  const inv = v.quat.clone().invert();
  const lo = o.clone().sub(c).applyQuaternion(inv), ld = d.clone().applyQuaternion(inv);
  let t0 = 0, t1 = max;
  const h = [hx, hy, hz]; const O = [lo.x, lo.y, lo.z], D = [ld.x, ld.y, ld.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-6) { if (O[i] < -h[i] || O[i] > h[i]) return Infinity; continue; }
    let a = (-h[i] - O[i]) / D[i], b = (h[i] - O[i]) / D[i]; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
  }
  return t0;
}

