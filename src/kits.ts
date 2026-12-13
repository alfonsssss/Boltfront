// Robot classes (kits) and their abilities: Assault jetpack, Engineer repair + mines, Recon drone, Heavy shield.
// Ability key X (touch: ability button). Bots get an even mix of kits and use the abilities with simple rules.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game, Unit, Gadget } from './game';
import type { Vehicle } from './vehicles';
import { height, POINTS, WATER } from './terrain';
import { TEAM_COLORS } from './robot';
import { sfx } from './audio';

export type KitId = 'assault' | 'engineer' | 'recon' | 'heavy' | 'medic' | 'pilot';
export interface Kit { id: KitId; name: string; abil: string; desc: string; cd: number }
export const KITS: Kit[] = [
  { id: 'assault', name: 'ASSAULT', abil: 'JETPACK', desc: 'Hold Space to fly, refuels by itself', cd: 8 },
  { id: 'engineer', name: 'ENGINEER', abil: 'MINE', desc: 'Repairs vehicles (hold F), lays mines', cd: 10 },
  { id: 'recon', name: 'RECON', abil: 'SPOTTER DRONE', desc: 'Drone marks enemies for the team', cd: 20 },
  { id: 'heavy', name: 'HEAVY', abil: 'ENERGY SHIELD', desc: 'Bullet shield, 125 armor, a bit slower', cd: 15 },
  { id: 'medic', name: 'MEDIC', abil: 'REPAIR BEACON', desc: 'Beacon repairs you and nearby teammates', cd: 18 },
  { id: 'pilot', name: 'DRONE PILOT', abil: 'FPV DRONE', desc: 'Fly an attack drone from anywhere: 60 rounds, thermal view, explodes on impact', cd: 40 },
];
export const kitById = (id: string) => KITS.find((k) => k.id === id) ?? KITS[0];
export const maxHp = (u: Unit) => (u.hpMax ?? (u.kit === 'heavy' ? 125 : 100)) + (u.bonusHp ?? 0);
export const MINE: Gadget = { id: 'mine', name: 'MINE', desc: '', count: 0, speed: 0, grav: 0, radius: 6, dmg: 150, vMul: 4 };
const SHIELD_HP = 400, SHIELD_T = 5, DRONE_T = 8, MARK_R = 35, REPAIR = 25, BEACON_T = 7, BEACON_R = 7, BEACON_HEAL = 16;

const tv = new THREE.Vector3(), tv2 = new THREE.Vector3();

// ---------- class details on the robot (one merged mesh + one glow mesh per kit) ----------
const bodyMat = new THREE.MeshStandardMaterial({ color: '#59616a', metalness: 0.75, roughness: 0.38, flatShading: true });
const darkMat = new THREE.MeshStandardMaterial({ color: '#1a1d21', metalness: 0.4, roughness: 0.6, flatShading: true });
const glowMats = TEAM_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2) }));
const weldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd36a').multiplyScalar(2) });
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r: number, l: number, x: number, y: number, z: number, rx = 0) => { const g = new THREE.CylinderGeometry(r, r, l, 8); if (rx) g.rotateX(rx); return g.translate(x, y, z); };
const kitGeo = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry]>();
function kitParts(id: KitId) {
  let r = kitGeo.get(id); if (r) return r;
  let body: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  if (id === 'assault') { // twin jet tanks with nozzles on the back pack
    body = [cyl(0.11, 0.5, 0.17, 0.02, -0.5), cyl(0.11, 0.5, -0.17, 0.02, -0.5), box(0.5, 0.1, 0.12, 0, 0.18, -0.46)];
    dark = [cyl(0.08, 0.12, 0.17, -0.28, -0.5), cyl(0.08, 0.12, -0.17, -0.28, -0.5)];
    glow = [cyl(0.05, 0.03, 0.17, -0.35, -0.5), cyl(0.05, 0.03, -0.17, -0.35, -0.5)];
  } else if (id === 'engineer') { // tool arm over the left shoulder + toolbox
    body = [box(0.08, 0.36, 0.08, -0.3, 0.42, -0.25), box(0.08, 0.08, 0.34, -0.3, 0.6, -0.1), box(0.36, 0.2, 0.16, 0, -0.18, -0.48)];
    dark = [box(0.12, 0.12, 0.12, -0.3, 0.26, -0.28), cyl(0.035, 0.14, -0.3, 0.6, 0.1, Math.PI / 2)];
    glow = [box(0.05, 0.05, 0.05, -0.3, 0.6, 0.19)];
  } else if (id === 'recon') { // sensor mast + dish
    body = [cyl(0.02, 0.6, 0.12, 0.55, -0.38), box(0.26, 0.04, 0.2, 0.12, 0.86, -0.38)];
    dark = [box(0.3, 0.06, 0.04, 0.12, 0.9, -0.3)];
    glow = [box(0.22, 0.03, 0.02, 0.12, 0.9, -0.275), box(0.04, 0.04, 0.04, -0.15, 0.5, -0.42)];
  } else if (id === 'medic') { // repair pack with a glowing plus sign and a tool arm
    body = [box(0.44, 0.34, 0.18, 0, 0.02, -0.5), box(0.07, 0.3, 0.07, 0.3, 0.38, -0.25)];
    dark = [box(0.46, 0.06, 0.2, 0, 0.2, -0.5), cyl(0.04, 0.12, 0.3, 0.55, -0.2, Math.PI / 2)];
    glow = [box(0.2, 0.06, 0.02, 0, 0.0, -0.6), box(0.06, 0.2, 0.02, 0, 0.0, -0.6)];
  } else if (id === 'pilot') { // drone rack on the back + antenna
    body = [box(0.46, 0.3, 0.16, 0, 0.0, -0.48), box(0.5, 0.04, 0.5, 0, 0.22, -0.62), cyl(0.015, 0.55, -0.18, 0.5, -0.42)];
    dark = [cyl(0.1, 0.02, 0.18, 0.25, -0.44), cyl(0.1, 0.02, -0.18, 0.25, -0.44), cyl(0.1, 0.02, 0.18, 0.25, -0.8), cyl(0.1, 0.02, -0.18, 0.25, -0.8)];
    glow = [box(0.04, 0.04, 0.04, -0.18, 0.79, -0.42), box(0.1, 0.03, 0.02, 0, 0.0, -0.565)];
  } else { // heavy: shield generator with a glowing ring
    body = [box(0.56, 0.42, 0.2, 0, 0.02, -0.52)];
    dark = [cyl(0.16, 0.08, 0, 0.02, -0.64, Math.PI / 2)];
    glow = [new THREE.TorusGeometry(0.13, 0.025, 6, 16).translate(0, 0.02, -0.69)];
  }
  r = [mergeGeometries(body)!, mergeGeometries(dark)!, mergeGeometries(glow)!]; kitGeo.set(id, r); return r;
}
export function attachKit(u: Unit) {
  const m = u.model as any; const key = u.kit + (u.isPlayer ? '' : '-bot'); if (m.kitId === key) return;
  if (m.kitGrp) { m.torso.remove(m.kitGrp); m.kitGrp = null; }
  m.kitId = key; if (u.kit === 'assault' && !u.isPlayer) return; // only the player has a jetpack
  const [b, d, g] = kitParts(u.kit); const grp = new THREE.Group();
  const mb = new THREE.Mesh(b, bodyMat), md = new THREE.Mesh(d, darkMat), mg = new THREE.Mesh(g, u.kit === 'engineer' ? weldMat : glowMats[u.team]);
  mb.castShadow = md.castShadow = true; grp.add(mb, md, mg); m.torso.add(grp); m.kitGrp = grp;
}

// ---------- shield (curved energy panel, cracks as it takes damage) ----------
const shieldGeo = new THREE.CylinderGeometry(1.15, 1.15, 2.1, 20, 1, true, -0.85, 1.7).translate(0, 1.05, 0);
function shieldMat(team: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uCol: { value: new THREE.Color(TEAM_COLORS[team]) }, uDmg: { value: 0 }, uA: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uCol; uniform float uDmg, uA, uT; varying vec2 vUv; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      void main(){
        float e = max(smoothstep(0.86, 1.0, abs(vUv.x - 0.5) * 2.0), smoothstep(0.86, 1.0, abs(vUv.y - 0.5) * 2.0));
        vec2 hx = vUv * vec2(14.0, 9.0); vec2 c = fract(hx) - 0.5; float cell = smoothstep(0.42, 0.5, max(abs(c.x), abs(c.y)));
        vec2 q = floor(vUv * vec2(9.0, 6.0)); float crack = step(1.0 - uDmg * 0.9, h(q)) * smoothstep(0.08, 0.0, abs(fract(vUv.x * 9.0 + h(q) * 3.0) - 0.5) - 0.42);
        float scan = 0.5 + 0.5 * sin(vP.y * 14.0 - uT * 6.0);
        float a = (0.1 + cell * 0.18 + e * 0.9 + scan * 0.05 + crack * 0.8) * uA;
        gl_FragColor = vec4(mix(uCol, vec3(1.0), crack * 0.6 + e * 0.3) * a, a);
      }`,
  });
}

interface Drone { g: THREE.Group; owner: Unit; t: number; c: THREE.Vector3; a: number; alive: boolean; rot: THREE.Object3D[] }
interface Beacon { m: THREE.Group; owner: Unit; team: number; p: THREE.Vector3; t: number; alive: boolean }
interface Mine { m: THREE.Group; owner: Unit; team: number; p: THREE.Vector3; arm: number; alive: boolean }
const mineGeo = mergeGeometries([new THREE.CylinderGeometry(0.32, 0.36, 0.12, 10).translate(0, 0.06, 0), new THREE.CylinderGeometry(0.1, 0.1, 0.06, 8).translate(0, 0.15, 0)])!;
const lampGeo = new THREE.SphereGeometry(0.06, 6, 4).translate(0.18, 0.14, 0);
const beaconGeo = mergeGeometries([new THREE.CylinderGeometry(0.22, 0.3, 0.16, 8).translate(0, 0.08, 0), new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6).translate(0, 0.5, 0)])!;
const beaconGlow = mergeGeometries([new THREE.BoxGeometry(0.26, 0.08, 0.08).translate(0, 0.9, 0), new THREE.BoxGeometry(0.08, 0.26, 0.08).translate(0, 0.9, 0)])!;
const droneBody = mergeGeometries([new THREE.BoxGeometry(0.5, 0.14, 0.5), new THREE.BoxGeometry(1.3, 0.05, 0.08).rotateY(Math.PI / 4), new THREE.BoxGeometry(1.3, 0.05, 0.08).rotateY(-Math.PI / 4)])!;
const rotorGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.015, 10);
const rotorMat = new THREE.MeshBasicMaterial({ color: '#aab0b8', transparent: true, opacity: 0.45 });

const BOOST_COST = 0.45, JET_BURN = 1.8, JET_ACC = 12, JET_VMAX = 7, JET_REFILL = 2.6; // tank lasts 1.8 s of flight, refills in 2.6 s on the ground

export class Kits {
  g: Game; drones: Drone[] = []; mines: Mine[] = []; beacons: Beacon[] = []; shields = new Map<Unit, THREE.Mesh>();
  thinkT = 0;
  constructor(g: Game) { this.g = g; }
  dispose() { for (const b of this.beacons) this.g.scene.remove(b.m); for (const d of this.drones) this.g.scene.remove(d.g); for (const m of this.mines) this.g.scene.remove(m.m); for (const s of this.shields.values()) s.parent?.remove(s); }

  ready(u: Unit) { return u.abilCd <= 0 && u.alive && !u.vehicle; }
  /** trigger the unit's ability; aim = world point for the drone (player: crosshair) */
  use(u: Unit, aim?: THREE.Vector3): boolean {
    if (!this.ready(u)) return false;
    const k = kitById(u.kit), g = this.g, near = u.pos.distanceToSquared(g.camera.position) < 70 * 70;
    if (u.kit === 'assault') {
      // X / bots: a boost jump up and forward that costs 45 % of the tank (holding Space flies on the rest)
      if (!u.isPlayer || u.fuel < BOOST_COST) return false; // only the player has a jetpack
      u.fuel -= BOOST_COST; u.jetRest = 0;
      u.vy = 15; u.onGround = false; u.jetT = 0.75; u.jetLand = true;
      const f = Math.hypot(u.vel.x, u.vel.z) > 1 ? tv.set(u.vel.x, 0, u.vel.z).normalize() : tv.set(Math.sin(u.yaw), 0, Math.cos(u.yaw));
      u.vel.x = f.x * 10; u.vel.z = f.z * 10;
      if (near) sfx.dash();
    } else if (u.kit === 'engineer') {
      const own = this.mines.filter((m) => m.alive && m.owner === u);
      if (own.length >= 3) this.removeMine(own[0]);
      const x = u.pos.x + Math.sin(u.yaw) * 1.2, z = u.pos.z + Math.cos(u.yaw) * 1.2;
      if (height(x, z) < WATER + 0.5) return false;
      this.placeMine(u, x, z); if (near) sfx.click();
    } else if (u.kit === 'recon') {
      let tgt = aim;
      if (!tgt) { const pi = g.fronts[u.team][0]; tgt = tv2.set(POINTS[pi].x, 0, POINTS[pi].z); if (u.target) tgt.copy(u.target.pos); }
      this.launchDrone(u, tgt);
      if (u.isPlayer) g.events.push({ type: 'order', data: 'SPOTTER DRONE LAUNCHED' });
    } else if (u.kit === 'medic') {
      this.placeBeacon(u); if (near) sfx.capture(true);
    } else if (u.kit === 'pilot') {
      if (u.isPlayer && !g.autopilot) { if (!g.fpv.launch(u)) return false; }
      else { if (!u.target || !u.target.alive) return false; g.fpv.launchBot(u, u.target); }
    } else {
      u.shieldT = SHIELD_T; u.shieldHp = SHIELD_HP;
      if (near) sfx.capture(true);
    }
    u.abilCd = u.kit === 'assault' ? 0.6 : k.cd * (u.cdMul ?? 1); if (u.isPlayer) g.stats.abil++;
    return true;
  }

  placeMine(u: Unit, x: number, z: number) {
    let m = this.mines.find((q) => !q.alive);
    if (!m) { const grp = new THREE.Group(); grp.add(new THREE.Mesh(mineGeo, darkMat)); m = { m: grp, owner: u, team: u.team, p: new THREE.Vector3(), arm: 0, alive: false }; this.mines.push(m); }
    const lamp = m.m.children[1] as THREE.Mesh | undefined;
    if (!lamp) m.m.add(new THREE.Mesh(lampGeo, glowMats[u.team])); else lamp.material = glowMats[u.team];
    m.owner = u; m.team = u.team; m.p.set(x, height(x, z), z); m.arm = 1.2; m.alive = true;
    m.m.position.copy(m.p); this.g.scene.add(m.m);
  }
  placeBeacon(u: Unit) {
    let b = this.beacons.find((q) => !q.alive);
    if (!b) {
      const grp = new THREE.Group(); grp.add(new THREE.Mesh(beaconGeo, bodyMat), new THREE.Mesh(beaconGlow, glowMats[u.team]));
      const ring = new THREE.Mesh(new THREE.RingGeometry(BEACON_R - 0.15, BEACON_R, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: 0.3, depthWrite: false })); ring.position.y = 0.08; grp.add(ring);
      b = { m: grp, owner: u, team: u.team, p: new THREE.Vector3(), t: 0, alive: false }; this.beacons.push(b);
    }
    (b.m.children[1] as THREE.Mesh).material = glowMats[u.team];
    const x = u.pos.x + Math.sin(u.yaw) * 0.9, z = u.pos.z + Math.cos(u.yaw) * 0.9;
    b.owner = u; b.team = u.team; b.p.set(x, height(x, z), z); b.t = BEACON_T; b.alive = true; b.m.position.copy(b.p); this.g.scene.add(b.m);
  }
  removeMine(m: Mine) { m.alive = false; this.g.scene.remove(m.m); }

  launchDrone(u: Unit, tgt: THREE.Vector3) {
    let d = this.drones.find((q) => !q.alive);
    if (!d) {
      const g = new THREE.Group(); g.add(new THREE.Mesh(droneBody, bodyMat)); const rot: THREE.Object3D[] = [];
      for (const [x, z] of [[0.46, 0.46], [-0.46, 0.46], [0.46, -0.46], [-0.46, -0.46]]) { const r = new THREE.Mesh(rotorGeo, rotorMat); r.position.set(x, 0.08, z); g.add(r); rot.push(r); }
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), glowMats[u.team]); eye.position.y = -0.1; g.add(eye);
      d = { g, owner: u, t: 0, c: new THREE.Vector3(), a: 0, alive: false, rot }; this.drones.push(d);
    }
    (d.g.children[5] as THREE.Mesh).material = glowMats[u.team];
    d.owner = u; d.t = DRONE_T; d.alive = true; d.a = Math.random() * 6.28;
    d.c.set(tgt.x, height(tgt.x, tgt.z) + 16, tgt.z);
    d.g.position.set(u.pos.x, u.pos.y + 2.5, u.pos.z); this.g.scene.add(d.g);
  }

  /** bullets (not explosions) from in front are soaked up by an active Heavy shield; returns the damage that gets through */
  absorb(v: Unit, dmg: number, a: Unit, explosive: boolean) {
    if (explosive || v.shieldT <= 0 || v.shieldHp <= 0) return dmg;
    const dx = a.pos.x - v.pos.x, dz = a.pos.z - v.pos.z, l = Math.hypot(dx, dz) || 1;
    if ((dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) / l < 0.25) return dmg;
    v.shieldHp -= dmg; if (v.shieldHp <= 0) { v.shieldT = 0; this.g.fx.spark(tv.set(v.pos.x, v.pos.y + 1.2, v.pos.z), 30, this.g.teamCol[v.team], 8); }
    else if (Math.random() < 0.5) this.g.fx.spark(tv.set(v.pos.x + Math.sin(v.yaw) * 1.1, v.pos.y + 0.6 + Math.random() * 1.2, v.pos.z + Math.cos(v.yaw) * 1.1), 4, this.g.teamCol[v.team], 3);
    return 0;
  }

  /** own damaged vehicle an engineer can reach */
  repairTarget(u: Unit): Vehicle | null {
    if (u.kit !== 'engineer' || u.vehicle) return null;
    let best: Vehicle | null = null, bd = 1e9;
    for (const v of this.g.vehicles) { if (!v.alive || v.team !== u.team || v.hp >= v.spec.hp) continue; const d = Math.hypot(v.pos.x - u.pos.x, v.pos.z - u.pos.z) - v.spec.half[2]; if (d < 2.8 && d < bd) { bd = d; best = v; } }
    return best;
  }
  repair(u: Unit, v: Vehicle, dt: number) {
    v.hp = Math.min(v.spec.hp, v.hp + REPAIR * dt);
    if (Math.random() < dt * 22) { // welding sparks where the tool touches the hull
      const ax = v.pos.x - u.pos.x, az = v.pos.z - u.pos.z, l = Math.hypot(ax, az) || 1;
      tv.set(u.pos.x + (ax / l) * 1.1, u.pos.y + 1.1 + Math.random() * 0.4, u.pos.z + (az / l) * 1.1);
      this.g.fx.spark(tv, 5, new THREE.Color('#ffd36a'), 4);
    }
    u.repairing = 0.2;
  }

  /** player assault: hold Space in the air to fly while there is fuel (a normal jump starts it) */
  holdJet(u: Unit, dt: number, held: boolean, wx: number, wz: number) {
    u.jetHold = held ? u.jetHold + dt : 0;
    const fly = held && u.fuel > 0 && !u.vehicle && (!u.onGround || u.jetHold > 0.18);
    if (fly) {
      if (!u.jetOn && u.pos.distanceToSquared(this.g.camera.position) < 40 * 40) sfx.dash();
      u.jetOn = true; u.onGround = false; u.jetRest = 0; u.jetLand = true;
      u.vy = Math.min(JET_VMAX, u.vy + (22 + JET_ACC) * dt); // beats gravity (22) and climbs
      u.fuel = Math.max(0, u.fuel - dt / JET_BURN);
      // steer in the air while flying
      u.vel.x += (wx * 9 - u.vel.x) * Math.min(1, 2.5 * dt); u.vel.z += (wz * 9 - u.vel.z) * Math.min(1, 2.5 * dt);
    } else u.jetOn = false;
  }

  update(dt: number) {
    const g = this.g;
    for (const u of g.units) {
      if (u.alive && u.kit === 'assault' && !u.jetOn && u.jetT <= 0) { // refuel: quick on the ground, slowly in the air
        u.jetRest += dt; if (u.jetRest > 0.4) u.fuel = Math.min(1, u.fuel + dt / (u.onGround ? JET_REFILL : JET_REFILL * 3));
      }
      if (!u.alive) { u.shieldT = 0; continue; }
      u.abilCd = Math.max(0, u.abilCd - dt); u.repairing = Math.max(0, u.repairing - dt);
      // jetpack flame + soft landing
      if (u.jetT > 0 || u.jetOn) {
        if (u.jetT > 0) { u.jetT -= dt; u.vy += 9 * dt; } // thrust while the burn lasts (floatier arc)
        if (u.pos.distanceToSquared(g.camera.position) < 80 * 80) {
          const bx = u.pos.x - Math.sin(u.yaw) * 0.5, bz = u.pos.z - Math.cos(u.yaw) * 0.5;
          g.fx.fire(tv.set(bx, u.pos.y + 0.9, bz), 0.5); if (Math.random() < 0.5) g.fx.smoke(tv.set(bx, u.pos.y + 0.6, bz), 0.4);
        }
      } else if (u.jetLand && u.onGround) {
        u.jetLand = false;
        if (u.pos.distanceToSquared(g.camera.position) < 80 * 80) for (let k = 0; k < 12; k++) { const a = k * 0.5236; g.fx.dust(tv.set(u.pos.x + Math.cos(a) * 0.4, u.pos.y + 0.15, u.pos.z + Math.sin(a) * 0.4), Math.cos(a) * 4, 0.4, Math.sin(a) * 4, 1); }
      }
      // shield
      let sh = this.shields.get(u);
      if (u.shieldT > 0) {
        u.shieldT -= dt;
        if (!sh) { sh = new THREE.Mesh(shieldGeo, shieldMat(u.team)); sh.renderOrder = 5; this.shields.set(u, sh); }
        if (sh.parent !== u.model.root) u.model.root.add(sh);
        const su = (sh.material as THREE.ShaderMaterial).uniforms; su.uDmg.value = 1 - u.shieldHp / SHIELD_HP; su.uT.value = g.time;
        su.uA.value = Math.min(1, u.shieldT * 3, (SHIELD_T - u.shieldT) * 6 + 0.2) * (u.isPlayer ? 0.35 : 1);
        sh.visible = true;
      } else if (sh && sh.visible) sh.visible = false;
    }
    // drones: fly out, circle the spot, mark enemies under them
    for (const d of this.drones) {
      if (!d.alive) continue;
      d.t -= dt; const p = d.g.position;
      if (d.t <= 0) { p.y += dt * 12; if (d.t < -1.5) { d.alive = false; g.scene.remove(d.g); } continue; }
      d.a += dt * 0.9;
      tv.set(d.c.x + Math.cos(d.a) * 9, d.c.y, d.c.z + Math.sin(d.a) * 9);
      p.lerp(tv, Math.min(1, dt * (p.distanceToSquared(tv) > 400 ? 1.6 : 3)));
      d.g.rotation.y += dt * 2; for (const r of d.rot) r.rotation.y += dt * 40;
      for (const e of g.units) if (e.alive && e.team !== d.owner.team && Math.abs(e.pos.x - d.c.x) < MARK_R && Math.abs(e.pos.z - d.c.z) < MARK_R && Math.hypot(e.pos.x - d.c.x, e.pos.z - d.c.z) < MARK_R) e.markT = g.time + 1.2;
      if (d.owner.isPlayer && Math.random() < dt * 2) g.fx.spark(tv.set(p.x, p.y - 0.2, p.z), 1, g.teamCol[d.owner.team], 1);
    }
    // repair beacons: heal own robots (and the medic) inside the ring
    for (const b of this.beacons) {
      if (!b.alive) continue;
      b.t -= dt; b.m.children[1].rotation.y += dt * 2;
      if (b.t <= 0) { b.alive = false; g.scene.remove(b.m); continue; }
      for (const u of g.units) {
        if (!u.alive || u.vehicle || u.team !== b.team || Math.abs(u.pos.x - b.p.x) > BEACON_R || Math.abs(u.pos.z - b.p.z) > BEACON_R || Math.hypot(u.pos.x - b.p.x, u.pos.z - b.p.z) > BEACON_R) continue;
        const mh = maxHp(u); if (u.hp >= mh) continue;
        u.hp = Math.min(mh, u.hp + BEACON_HEAL * dt);
        if (Math.random() < dt * 4 && u.pos.distanceToSquared(g.camera.position) < 50 * 50) g.fx.spark(tv.set(u.pos.x, u.pos.y + 1 + Math.random(), u.pos.z), 2, new THREE.Color('#7dffb0'), 2);
      }
    }
    // mines: arm, then go off under enemy vehicles or robots
    for (const m of this.mines) {
      if (!m.alive) continue;
      if (m.arm > 0) { m.arm -= dt; continue; }
      let hit = false;
      for (const v of g.vehicles) if (v.alive && v.team !== m.team && Math.abs(v.pos.x - m.p.x) < v.spec.half[2] + 1.5 && Math.abs(v.pos.z - m.p.z) < v.spec.half[2] + 1.5) { hit = true; break; }
      if (!hit) for (const e of g.units) if (e.alive && !e.vehicle && e.team !== m.team && Math.abs(e.pos.x - m.p.x) < 1.6 && Math.abs(e.pos.z - m.p.z) < 1.6 && Math.abs(e.pos.y - m.p.y) < 1.5) { hit = true; break; }
      if (hit) { this.removeMine(m); g.explode(tv2.copy(m.p).setY(m.p.y + 0.4), m.owner, MINE); }
    }
    // bots: decide when to use abilities (staggered, a few times a second)
    this.thinkT -= dt; if (this.thinkT > 0) return; this.thinkT = 0.25;
    for (const u of g.units) {
      if (!u.alive || u.vehicle || (u.isPlayer && !g.autopilot) || u.abilCd > 0 || Math.random() < 0.5) continue;
      const gp = u.goalPoint >= 0 ? POINTS[u.goalPoint] : null, pd = gp ? Math.hypot(gp.x - u.pos.x, gp.z - u.pos.z) : 999;
      if (u.kit === 'assault') { /* bots have no jetpack: only the player flies */ }
      else if (u.kit === 'recon') { if ((u.target && u.target.pos.distanceTo(u.pos) > 25) || (gp && pd < 80 && pd > 20)) this.use(u); }
      else if (u.kit === 'heavy') { if (g.time - u.lastHurt < 0.6 && u.target) this.use(u); }
      else if (u.kit === 'engineer') { if (!u.target && gp && pd > 25 && pd < 70 && Math.random() < 0.3) this.use(u); }
      else if (u.kit === 'medic') { if (u.hp < maxHp(u) * 0.6 || g.units.some((o) => o.alive && o.team === u.team && !o.vehicle && o.hp < maxHp(o) * 0.6 && Math.abs(o.pos.x - u.pos.x) < 6 && Math.abs(o.pos.z - u.pos.z) < 6)) this.use(u); }
      else if (u.kit === 'pilot') { const t = u.target; if (t && t.alive) { const d = t.pos.distanceTo(u.pos); if (d > 18 && d < 90 && Math.random() < 0.4) this.use(u); } }
    }
  }

  /** bot engineers: head for a damaged own vehicle nearby and weld it (returns true while busy) */
  botRepair(u: Unit, dt: number): boolean {
    if (u.kit !== 'engineer' || u.target) return false;
    let best: Vehicle | null = null, bd = 40;
    for (const v of this.g.vehicles) { if (!v.alive || v.team !== u.team || v.hp > v.spec.hp * 0.7) continue; const d = Math.hypot(v.pos.x - u.pos.x, v.pos.z - u.pos.z); if (d < bd) { bd = d; best = v; } }
    if (!best) return false;
    const dx = best.pos.x - u.pos.x, dz = best.pos.z - u.pos.z, d = Math.hypot(dx, dz) || 1;
    u.yaw = Math.atan2(dx, dz);
    if (d - best.spec.half[2] > 2.2) this.g.moveUnit(u, dx / d, dz / d, 6.4, dt, false); else { this.g.moveUnit(u, 0, 0, 0, dt, false); this.repair(u, best, dt); }
    return true;
  }
}
