import * as THREE from 'three';
import { height, normalAt, obstacles, MAP, WATER, world } from './terrain';
import { groundAt, pushOut } from './solids';
import { TEAM_COLORS } from './robot';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rimMaterial, addOutline, stylePatch } from './style3d';
import { buildRobot } from './soldier';
let glassMat: THREE.Material | null = null;
/** tinted glass for canopies (the soldier inside stays visible) */
const glassM = () => (glassMat ??= new THREE.MeshPhongMaterial({ color: '#bfeaff', transparent: true, opacity: 0.28, shininess: 120, specular: new THREE.Color('#ffffff'), depthWrite: false }));

export type VKind = 'buggy' | 'tank' | 'mech' | 'heli' | 'jet' | 'boat';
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

const mats = new Map<string, THREE.Material>();
const mat = (c: string, basic = false, k = 3) => { const key = c + basic + k; let m = mats.get(key); if (!m) { m = basic ? new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }) : rimMaterial(0.4, { vertexColors: false, color: c, key: 'veh' }); mats.set(key, m); } return m; };
const geoCache = new Map<string, THREE.BufferGeometry>();
/** chamfered box (cached per size) */
const cb = (w: number, h: number, d: number, r = 0.08) => { const k = [w, h, d, r].join(); let g = geoCache.get(k); if (!g) { const rr = Math.max(r, Math.min(w, h, d) * 0.3); g = new RoundedBoxGeometry(w, h, d, 2, Math.min(rr, w / 2.1, h / 2.1, d / 2.1)); geoCache.set(k, g); } return g; }; // soft, toy-like corners
/** tank track: scrolling tread stripes, offset per vehicle */
function trackMat(u: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ color: '#4a4a5a' });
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
  const tc = TEAM_COLORS[team];
  const body = mat(team === 0 ? '#22b4c0' : '#e2642a'), dark = mat('#3a4258'), acc = mat('#f4e6c8'), acc2 = mat(team === 0 ? '#f2b632' : '#ffd23a');
  const glow = mat(team === 0 ? '#9ff9ff' : '#ffd36b', true), lamp = mat('#fff4d6', true, 5), tail = mat('#ff3b2a', true, 3);
  const root = new THREE.Group(); const parts: THREE.Mesh[] = []; const wheels: THREE.Object3D[] = [];
  const box = (w: number, h: number, d: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number, r = 0.08, shadow = true) => {
    const me = new THREE.Mesh(cb(w, h, d, r), m); me.position.set(x, y, z); me.castShadow = shadow; me.receiveShadow = true; p.add(me); parts.push(me); if (Math.max(w, h, d) >= 0.7) addOutline(me, 0.03); return me;
  };
  const flat = (w: number, h: number, d: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); p.add(me); parts.push(me); return me;
  };
  const turret = new THREE.Group(); const barrel = new THREE.Group(); const muzzle = new THREE.Object3D(); const exhaust = new THREE.Object3D();
  const track = { value: 0 }; const ants: THREE.Object3D[] = [];
  // seated driver robot (shown while someone drives)
  const driverFig = new THREE.Group(); driverFig.visible = false;
  { const sm = buildRobot(team, false); sm.gun.visible = false; sm.scarfMesh.visible = false;
    // seated: thighs forward, shins down, hands forward on the controls
    sm.legL.rotation.x = sm.legR.rotation.x = -1.45; sm.kneeL.rotation.x = sm.kneeR.rotation.x = 1.35;
    sm.armL.rotation.set(-0.9, 0, 0.25); sm.armR.rotation.set(-0.9, 0, -0.25); sm.elbowL.rotation.x = sm.elbowR.rotation.x = -0.5;
    sm.root.position.y = -0.6; driverFig.add(sm.root); (driverFig as any).soldier = sm; }
  const legs: THREE.Object3D[] = [], pods: THREE.Object3D[] = [], rotors: THREE.Object3D[] = [];
  if (kind === 'heli') {
    // gunship: rounded cabin, tail boom, main + tail rotor, skids, chin gun (turret) and two rocket pods
    box(2.2, 1.7, 3.6, body, root, 0, 1.75, 0.3, 0.45);                                    // cabin
    box(1.8, 0.7, 1.6, acc, root, 0, 2.0, 1.7, 0.3);                                      // nose
    { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.66, 20, 14), glassM()); gl.position.set(0, 2.45, 1.35); gl.scale.set(1.05, 1, 1.15); root.add(gl); } // glass bubble canopy
    box(2.3, 0.35, 3.0, acc2, root, 0, 2.75, -0.1, 0.12);                                  // engine deck
    box(0.6, 0.6, 4.2, body, root, 0, 2.35, -3.4, 0.15);                                   // tail boom
    box(0.12, 1.4, 0.9, acc, root, 0, 2.9, -5.3, 0.05);                                    // fin
    box(1.8, 0.1, 0.6, acc2, root, 0, 2.4, -4.9, 0.04);                                    // stabiliser
    for (const sx of [-0.9, 0.9]) { box(0.14, 0.14, 3.6, dark, root, sx, 0.25, 0.3, 0.05); box(0.1, 0.9, 0.1, dark, root, sx, 0.7, 1.1, 0.03); box(0.1, 0.9, 0.1, dark, root, sx, 0.7, -0.6, 0.03); }
    for (const sx of [-1, 1]) { const pod = new THREE.Group(); pod.position.set(sx * 1.6, 1.6, 0.6); root.add(pod); box(1.0, 0.16, 0.6, dark, root, sx * 1.2, 1.75, 0.6, 0.04);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 8).rotateX(Math.PI / 2), acc2); c.castShadow = true; pod.add(c); parts.push(c); const t = new THREE.Object3D(); t.position.z = 0.85; pod.add(t); pods.push(t); }
    const mr = new THREE.Group(); mr.position.set(0, 3.2, 0); root.add(mr); rotors.push(mr);
    box(0.3, 0.4, 0.3, dark, mr, 0, -0.1, 0, 0.05);
    for (let i = 0; i < 4; i++) { const bl = new THREE.Mesh(cb(5.4, 0.06, 0.32, 0.02), dark); bl.position.x = 2.7; const arm = new THREE.Group(); arm.rotation.y = (i * Math.PI) / 2; arm.add(bl); mr.add(arm); }
    const tr = new THREE.Group(); tr.position.set(0.2, 2.9, -5.4); root.add(tr); rotors.push(tr);
    for (let i = 0; i < 2; i++) { const bl = new THREE.Mesh(cb(0.05, 1.3, 0.16, 0.02), dark); bl.rotation.x = (i * Math.PI) / 2; tr.add(bl); }
    exhaust.position.set(0, 2.8, -1.6); root.add(exhaust);
    turret.position.set(0, 0.95, 2.0); root.add(turret);
    box(0.5, 0.4, 0.5, dark, turret, 0, 0, 0, 0.08);
    barrel.position.set(0, -0.05, 0.2); turret.add(barrel);
    const gb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 6).rotateX(Math.PI / 2), dark); gb.position.z = 0.55; barrel.add(gb); parts.push(gb);
    muzzle.position.set(0, 0, 1.15); barrel.add(muzzle);
    driverFig.position.set(0, 1.45, 1.3); root.add(driverFig);
  } else if (kind === 'mech') {
    // ~6.5 m walker: two jointed legs (hip/knee groups animated by streaks.ts), torso = turret, autocannon arm + rocket pod
    box(2.0, 0.8, 1.5, dark, root, 0, 3.45, 0, 0.15);                                   // pelvis
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 1.15, 3.4, 0); root.add(hip); legs.push(hip);
      box(0.8, 0.8, 0.8, acc2, hip, 0, 0, 0, 0.12);                                      // hip joint
      box(0.75, 1.7, 0.85, body, hip, 0, -0.95, 0.05, 0.14);                              // thigh
      box(0.82, 0.5, 0.95, acc, hip, 0, -0.55, 0.1, 0.08);                                // thigh armour band
      const knee = new THREE.Group(); knee.position.set(0, -1.8, 0.05); hip.add(knee); legs.push(knee);
      box(0.7, 0.7, 0.7, dark, knee, 0, 0, 0, 0.12);
      box(0.66, 1.6, 0.75, body, knee, 0, -0.85, -0.12, 0.14);                            // shin
      box(0.72, 0.9, 0.3, acc, knee, 0, -0.7, 0.32, 0.06);                                // shin plate
      box(1.05, 0.34, 1.6, dark, knee, 0, -1.6, 0.15, 0.1);                               // foot
    }
    turret.position.set(0, 3.85, 0); root.add(turret);
    box(2.6, 1.7, 2.1, body, turret, 0, 0.9, 0, 0.25);                                    // torso
    box(2.3, 0.35, 1.9, acc, turret, 0, 1.85, -0.05, 0.1);                                // collar
    { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.72, 22, 16), glassM()); gl.position.set(0, 1.2, 1.0); gl.scale.set(1.1, 0.95, 0.9); turret.add(gl); // cockpit glass
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.09, 8, 26), acc2); rim.position.set(0, 1.2, 1.0); rim.scale.set(1.1, 0.95, 1); turret.add(rim); }
    flat(0.5, 0.08, 0.05, glow, turret, 0, 0.55, 1.07);
    box(1.6, 1.0, 0.7, dark, turret, 0, 0.9, -1.35, 0.12);                                // backpack
    exhaust.position.set(0, 0.6, -1.75); turret.add(exhaust);
    for (const sx of [-0.5, 0.5]) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 8), dark); n.position.set(sx, 0.35, -1.6); n.rotation.x = 0.4; turret.add(n); parts.push(n); }
    // right arm: twin autocannon
    barrel.position.set(1.75, 0.95, 0.2); turret.add(barrel);
    box(0.8, 0.9, 1.0, acc2, barrel, 0, 0, 0, 0.12);
    box(0.7, 0.7, 1.4, body, barrel, 0, -0.05, 0.9, 0.1);
    for (const sy of [-0.15, 0.15]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.6, 8), dark); b.rotation.x = Math.PI / 2; b.position.set(0, sy, 2.2); b.castShadow = true; barrel.add(b); parts.push(b); }
    muzzle.position.set(0, 0, 3.0); barrel.add(muzzle);
    // left shoulder: 6-tube rocket pod
    const pod = new THREE.Group(); pod.position.set(-1.7, 1.55, 0.1); turret.add(pod);
    box(1.0, 0.9, 1.4, acc, pod, 0, 0, 0, 0.12);
    for (let i = 0; i < 6; i++) { const t = new THREE.Object3D(); t.position.set(-0.25 + (i % 2) * 0.5, 0.25 - Math.floor(i / 2) * 0.25, 0.72); pod.add(t); pods.push(t); flat(0.2, 0.14, 0.04, tail, pod, t.position.x, t.position.y, 0.71); }
    box(0.5, 0.5, 0.5, dark, turret, -1.45, 0.9, 0.2, 0.1);                               // left fist
    driverFig.position.set(0, 0.75, 1.05); driverFig.scale.setScalar(0.85); turret.add(driverFig); // pilot behind the glass
    { const a = new THREE.Group(); a.position.set(-0.9, 1.9, -0.7); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 2.0, 4).translate(0, 1.0, 0), dark); a.add(w); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), glow); tip.position.y = 2.0; a.add(tip); turret.add(a); ants.push(a); }
  } else if (kind === 'buggy') {
    // dune buggy: low wedge chassis, chunky fenders over big off-road tyres, curved tube roll cage, gun on a rear ring mount
    box(1.7, 0.42, 3.3, body, root, 0, 0.78, -0.05, 0.16);                                   // tub
    { const nose = box(1.5, 0.34, 1.0, body, root, 0, 0.82, 1.55, 0.14); nose.rotation.x = 0.28; } // sloped nose
    box(1.62, 0.12, 0.9, acc, root, 0, 1.02, 1.3, 0.05);                                        // hood stripe
    box(1.9, 0.22, 0.28, dark, root, 0, 0.62, 2.12, 0.08);                                       // front bumper
    for (const sx of [-1, 1]) { box(0.08, 0.32, 0.08, dark, root, sx * 0.55, 0.82, 2.12, 0.02); }
    box(1.5, 0.3, 0.7, acc2, root, 0, 0.98, -1.4, 0.1);                                          // engine cover
    for (const sx of [-1, 1]) {
      box(0.5, 0.16, 1.05, body, root, sx * 0.98, 1.08, 1.2, 0.07);                              // front fenders
      box(0.5, 0.16, 1.05, body, root, sx * 0.98, 1.1, -1.2, 0.07);                              // rear fenders
      box(0.12, 0.3, 1.3, acc, root, sx * 0.88, 0.72, 0, 0.05);                                  // side step
    }
    // roll cage: two curved hoops + top rails (tubes)
    const tubeM = dark;
    for (const zc of [0.45, -0.85]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 6, 16, Math.PI), tubeM); hoop.position.set(0, 1.0, zc); hoop.scale.set(1, 1.15, 1); hoop.castShadow = true; root.add(hoop); parts.push(hoop); }
    for (const sx of [-0.7, 0.7]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6).rotateX(Math.PI / 2), tubeM); rail.position.set(sx * 0.62, 1.72, -0.2); rail.castShadow = true; root.add(rail); parts.push(rail); }
    flat(1.0, 0.08, 0.06, glow, root, 0, 1.86, 0.45);                                           // roof light bar
    flat(0.24, 0.13, 0.05, lamp, root, -0.55, 0.98, 2.05); flat(0.24, 0.13, 0.05, lamp, root, 0.55, 0.98, 2.05); // headlights
    flat(0.2, 0.1, 0.05, tail, root, -0.65, 0.95, -1.76); flat(0.2, 0.1, 0.05, tail, root, 0.65, 0.95, -1.76);
    { const spare = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.13, 8, 16), dark); spare.position.set(0, 1.3, -1.82); spare.castShadow = true; root.add(spare); parts.push(spare); } // spare tyre
    exhaust.position.set(0.6, 0.7, -1.8); root.add(exhaust);
    const wg = new THREE.TorusGeometry(0.34, 0.19, 10, 22); wg.rotateY(Math.PI / 2); wg.scale(1.9, 1, 1); // chunky off-road tyres
    const hub = new THREE.CylinderGeometry(0.22, 0.22, 0.42, 14).rotateZ(Math.PI / 2);
    for (const [x, z] of [[-1.02, 1.2], [1.02, 1.2], [-1.02, -1.2], [1.02, -1.2]]) {
      const sp = new THREE.Group(); sp.position.set(x, 0.45, z); root.add(sp); sp.userData.susp = true;
      const w = new THREE.Mesh(wg, dark); w.castShadow = true; sp.add(w); parts.push(w); wheels.push(w); addOutline(w, 0.03);
      const hb = new THREE.Mesh(hub, acc); w.add(hb); const nut = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.3), acc2); w.add(nut); // the gold bar shows the spin
      const arm = new THREE.Mesh(cb(0.5, 0.1, 0.14, 0.03), dark); arm.position.set(-Math.sign(x) * 0.3, 0.12, 0); sp.add(arm); parts.push(arm);
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 6), acc2); spring.position.set(-Math.sign(x) * 0.42, 0.32, 0); sp.add(spring);
    }
    driverFig.position.set(0, 0.9, 0.1); root.add(driverFig);
    box(0.5, 0.5, 0.12, dark, root, 0, 1.15, -0.25, 0.04); // seat back
    // whip antenna on the roll cage
    { const a = new THREE.Group(); a.position.set(-0.75, 1.95, -1.25); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.6, 4).translate(0, 0.8, 0), dark); a.add(w); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), tail); tip.position.y = 1.6; a.add(tip); root.add(a); ants.push(a); }
    turret.position.set(0, 1.62, -0.95); root.add(turret);
    box(0.44, 0.26, 0.5, dark, turret, 0, 0.1, 0, 0.06); box(0.7, 0.36, 0.06, acc2, turret, 0, 0.22, 0.32, 0.03); // gun + small shield
    barrel.position.set(0, 0.15, 0.1); turret.add(barrel);
    box(0.16, 0.16, 1.2, acc, barrel, 0, 0, 0.55, 0.04);
    muzzle.position.set(0, 0, 1.2); barrel.add(muzzle);
  } else if (kind === 'tank') {
    box(3.0, 0.9, 4.8, body, root, 0, 0.95, 0, 0.2);
    box(2.6, 0.3, 4.2, acc, root, 0, 1.5, 0, 0.1);
    box(2.2, 0.35, 0.6, acc2, root, 0, 1.2, 2.35, 0.1);             // front glacis
    flat(0.3, 0.16, 0.05, lamp, root, -1.0, 1.15, 2.42); flat(0.3, 0.16, 0.05, lamp, root, 1.0, 1.15, 2.42);
    flat(2.4, 0.06, 0.05, glow, root, 0, 1.66, 2.1);
    flat(0.3, 0.12, 0.05, tail, root, -1.1, 1.1, -2.42); flat(0.3, 0.12, 0.05, tail, root, 1.1, 1.1, -2.42);
    exhaust.position.set(-1.0, 1.5, -2.4); root.add(exhaust);
    const tm = trackMat(track);
    const rw = new THREE.CylinderGeometry(0.3, 0.3, 0.74, 16); rw.rotateZ(Math.PI / 2);
    for (const sx of [-1.55, 1.55]) {
      const t = new THREE.Mesh(cb(0.7, 0.9, 5.2, 0.34), tm); t.position.set(sx, 0.5, 0); t.castShadow = true; t.receiveShadow = true; root.add(t); parts.push(t); addOutline(t, 0.03);
      box(0.78, 0.12, 5.0, acc2, root, sx, 1.0, 0, 0.05);           // fender
      for (let i = 0; i < 6; i++) { const w = new THREE.Mesh(rw, mat('#f4e6c8')); w.position.set(sx * 1.01, 0.34, -2.0 + i * 0.8); root.add(w); parts.push(w); wheels.push(w); }
      for (const [z, r] of [[2.3, 0.36], [-2.3, 0.32]] as const) { const g = new THREE.CylinderGeometry(r, r, 0.78, 16); g.rotateZ(Math.PI / 2); const w = new THREE.Mesh(g, mat('#f2b632')); w.position.set(sx * 1.01, 0.62, z); root.add(w); parts.push(w); wheels.push(w); }
      // armour skirt plates over the upper track
      for (let i = 0; i < 4; i++) box(0.1, 0.46, 1.12, i % 2 ? body : acc, root, sx * 1.93, 0.86, -1.7 + i * 1.14, 0.03);
    }
    turret.position.set(0, 1.65, -0.3); root.add(turret);
    driverFig.position.set(-0.55, 0.65, 0.2); driverFig.scale.setScalar(0.9); turret.add(driverFig); // commander in the hatch
    for (const sx of [-0.75, 0.75]) { const a = new THREE.Group(); a.position.set(sx, 0.8, -1.0); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 2.4, 4).translate(0, 1.2, 0), dark); a.add(w); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), sx < 0 ? tail : glow); tip.position.y = 2.4; a.add(tip); turret.add(a); ants.push(a); }
    box(0.9, 0.12, 0.9, dark, turret, -0.55, 0.78, 0.2, 0.04); // hatch ring
    box(2.0, 0.75, 2.2, body, turret, 0, 0.38, 0, 0.18);
    box(1.6, 0.18, 1.6, acc, turret, 0, 0.82, -0.1, 0.06);
    flat(1.0, 0.1, 0.06, glow, turret, 0, 0.55, 1.11);
    box(0.5, 0.3, 0.5, acc2, turret, 0.6, 0.98, -0.5, 0.06);
    barrel.position.set(0, 0.4, 1.0); turret.add(barrel);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.8, 16), dark); addOutline(b, 0.03); b.rotation.x = Math.PI / 2; b.position.z = 1.4; b.castShadow = true; barrel.add(b); parts.push(b);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.42, 16), acc2); brake.rotation.x = Math.PI / 2; brake.position.z = 2.7; barrel.add(brake); parts.push(brake);
    muzzle.position.set(0, 0, 2.95); barrel.add(muzzle);
  }
  if (kind === 'jet') {
    // fighter: long fuselage, swept wings, twin fins, bubble canopy, glowing afterburner; guns in the nose (turret = fixed pivot)
    box(1.3, 1.1, 7.2, body, root, 0, 1.6, 0, 0.4);                                         // fuselage
    { const nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.2, 12).rotateX(Math.PI / 2), acc); nose.position.set(0, 1.6, 4.65); nose.castShadow = true; root.add(nose); parts.push(nose); }
    { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12), glassM()); gl.position.set(0, 2.25, 1.9); gl.scale.set(0.9, 0.75, 2.0); root.add(gl); }
    for (const sx of [-1, 1]) {
      const w = box(3.6, 0.16, 2.4, body, root, sx * 2.3, 1.45, -0.6, 0.06); w.rotation.y = sx * 0.42;       // swept main wing
      box(0.5, 0.18, 1.1, acc2, root, sx * 3.9, 1.45, -1.2, 0.05);                                           // wing tip stripe
      const t = box(1.5, 0.12, 1.1, body, root, sx * 1.1, 1.6, -3.3, 0.04); t.rotation.y = sx * 0.5;       // tailplane
      const f = box(0.12, 1.5, 1.4, acc, root, sx * 0.45, 2.55, -3.1, 0.04); f.rotation.z = sx * 0.25;      // canted fins
      box(0.5, 0.5, 1.4, dark, root, sx * 0.75, 1.25, 0.9, 0.12);                                            // intakes
    }
    { const ab = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 12).rotateX(Math.PI / 2), glow); ab.position.set(0, 1.6, -3.75); root.add(ab); }
    box(0.4, 0.9, 0.4, dark, root, 0, 0.6, 2.6, 0.05); for (const sx of [-1, 1]) box(0.3, 0.9, 0.3, dark, root, sx * 1.3, 0.6, -0.8, 0.05); // landing gear
    exhaust.position.set(0, 1.6, -4.1); root.add(exhaust);
    turret.position.set(0, 1.4, 5.0); root.add(turret); barrel.position.set(0, 0, 0); turret.add(barrel);
    muzzle.position.set(0, 0, 0.6); barrel.add(muzzle);
    driverFig.position.set(0, 2.0, 1.8); driverFig.scale.setScalar(0.8); root.add(driverFig);
    const bomb = new THREE.Object3D(); bomb.position.set(0, 0.9, 0); root.add(bomb); pods.push(bomb);
  }
  if (kind === 'boat') {
    // patrol boat: pointed hull, cabin, bow machine gun on a ring mount
    box(2.6, 0.9, 5.2, body, root, 0, 0.45, -0.4, 0.3);                                       // hull
    { const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.0, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4), body); bow.scale.set(1, 0.48, 1); bow.position.set(0, 0.48, 3.0); bow.castShadow = true; root.add(bow); parts.push(bow); }
    box(2.7, 0.18, 5.3, acc, root, 0, 0.95, -0.4, 0.06);                                      // gunwale stripe
    box(1.7, 1.1, 1.6, acc, root, 0, 1.5, -0.9, 0.2);                                         // cabin
    { const gl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.06), glassM()); gl.position.set(0, 1.75, -0.08); root.add(gl); }
    box(0.9, 0.7, 0.6, dark, root, 0, 0.9, -3.0, 0.1);                                        // outboard motor
    box(0.12, 1.0, 0.12, dark, root, 0.6, 2.4, -1.2, 0.03);                                   // mast
    exhaust.position.set(0, 1.1, -3.2); root.add(exhaust);
    turret.position.set(0, 1.25, 1.7); root.add(turret);
    box(0.6, 0.5, 0.6, dark, turret, 0, 0.15, 0, 0.1); box(0.9, 0.5, 0.08, acc2, turret, 0, 0.35, 0.35, 0.03);
    barrel.position.set(0, 0.3, 0.2); turret.add(barrel);
    const gb = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 6).rotateX(Math.PI / 2), dark); gb.position.z = 0.6; barrel.add(gb); parts.push(gb);
    muzzle.position.set(0, 0, 1.25); barrel.add(muzzle);
    driverFig.position.set(0, 1.0, -1.7); root.add(driverFig);
  }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && kind === 'mech') o.castShadow = true; });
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

export function vehicleColor(team: number) { return new THREE.Color(TEAM_COLORS[team]); }
