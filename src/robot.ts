import * as THREE from 'three';

export const TEAM_COLORS = ['#19c9d6', '#ff7a1f'];
export const TEAM_NAMES = ['TIDE CORPS', 'EMBER LEGION'];

const mats = new Map<string, THREE.Material>();
function mat(color: string, emissive = false) {
  const k = color + emissive;
  let m = mats.get(k);
  if (!m) {
    m = emissive
      ? new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3) })
      : new THREE.MeshLambertMaterial({ color, flatShading: true });
    mats.set(k, m);
  }
  return m;
}

const G = {
  torso: new THREE.BoxGeometry(0.78, 0.62, 0.5),
  chest: new THREE.BoxGeometry(0.62, 0.3, 0.12),
  pelvis: new THREE.BoxGeometry(0.5, 0.2, 0.36),
  head: new THREE.BoxGeometry(0.42, 0.32, 0.4),
  visor: new THREE.BoxGeometry(0.34, 0.09, 0.05),
  antenna: new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4),
  shoulder: new THREE.BoxGeometry(0.28, 0.24, 0.34),
  arm: new THREE.BoxGeometry(0.16, 0.5, 0.16),
  thigh: new THREE.BoxGeometry(0.2, 0.42, 0.22),
  shin: new THREE.BoxGeometry(0.18, 0.42, 0.2),
  foot: new THREE.BoxGeometry(0.24, 0.1, 0.36),
  gun: new THREE.BoxGeometry(0.12, 0.16, 0.8),
  barrel: new THREE.CylinderGeometry(0.035, 0.035, 0.35, 6),
  pack: new THREE.BoxGeometry(0.5, 0.42, 0.22),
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
}

export function buildRobot(team: number): RobotModel {
  const tc = TEAM_COLORS[team];
  const dark = mat(team === 0 ? '#5d6b78' : '#2e2a2c');
  const mid = mat(team === 0 ? '#d7e0e4' : '#4a4446');
  const accent = mat(tc);
  const glow = mat(team === 0 ? '#9ff9ff' : '#ffd36b', true);
  const parts: THREE.Mesh[] = [];
  const box = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); parts.push(me); return me;
  };
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.92; root.add(body);
  box(G.pelvis, dark, body, 0, 0, 0);
  const torso = new THREE.Group(); torso.position.y = 0.42; body.add(torso);
  box(G.torso, mid, torso, 0, 0, 0);
  box(G.chest, accent, torso, 0, 0.06, 0.28);
  box(G.pack, accent, torso, 0, 0.02, -0.34);
  const head = new THREE.Group(); head.position.y = 0.5; torso.add(head);
  box(G.head, dark, head, 0, 0, 0);
  box(G.visor, glow, head, 0, 0.02, 0.21);
  box(G.antenna, accent, head, 0.14, 0.28, -0.08);
  const mkArm = (s: number) => {
    const a = new THREE.Group(); a.position.set(0.5 * s, 0.18, 0); torso.add(a);
    box(G.shoulder, accent, a, 0.02 * s, 0.04, 0);
    box(G.arm, mid, a, 0, -0.3, 0);
    return a;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  // rifle held forward in the right arm
  const gun = new THREE.Group(); gun.position.set(0, -0.52, 0.1); gun.rotation.x = Math.PI / 2; armR.add(gun);
  box(G.gun, dark, gun, 0, 0, 0.1);
  const brl = box(G.barrel, mid, gun, 0, 0.02, 0.62); brl.rotation.x = Math.PI / 2;
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 0.8); gun.add(muzzle);
  armR.rotation.x = -1.5; armL.rotation.x = -1.2; armL.rotation.z = 0.5;
  const mkLeg = (s: number) => {
    const l = new THREE.Group(); l.position.set(0.16 * s, -0.08, 0); body.add(l);
    box(G.thigh, mid, l, 0, -0.22, 0);
    const k = new THREE.Group(); k.position.y = -0.44; l.add(k);
    box(G.shin, dark, k, 0, -0.2, 0);
    box(G.foot, accent, k, 0, -0.4, 0.05);
    return [l, k] as const;
  };
  const [legL, kneeL] = mkLeg(-1), [legR, kneeR] = mkLeg(1);
  return { root, body, head, legL, legR, kneeL, kneeR, armL, armR, muzzle, gun, parts };
}

/** Walk cycle + aim pitch. phase in radians, amount 0..1 */
export function animateRobot(m: RobotModel, phase: number, amount: number, pitch: number) {
  const s = Math.sin(phase) * 0.7 * amount;
  m.legL.rotation.x = s; m.legR.rotation.x = -s;
  m.kneeL.rotation.x = Math.max(0, -Math.cos(phase)) * 0.9 * amount;
  m.kneeR.rotation.x = Math.max(0, Math.cos(phase)) * 0.9 * amount;
  m.body.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.06 * amount;
  m.armR.rotation.x = -1.5 - pitch; m.armL.rotation.x = -1.2 - pitch;
  m.head.rotation.x = -pitch * 0.6;
}

/** Stretch the held gun to suggest the weapon type (long rail, stubby scatter, short SMG). */
export function setGun(m: RobotModel, len: number, w: number) { m.gun.scale.set(w, w, len); }
