// Fighter jet (one per team, parked at the HQ facing the island). Arcade flight:
//  Player: the jet's nose follows the mouse (camera direction), W/S throttle, click = nose guns (to the crosshair),
//  X = drop a bomb. On the ground W rolls it down the strip; it lifts off by itself once fast enough.
//  Bots: take off, climb to ~60 m, hunt enemy aircraft first, otherwise make strafing/bombing runs on the front.
// Shot down it falls burning (Helis.crash); flying into the ground explodes it.
import * as THREE from 'three';
import type { Game, Unit } from './game';
import type { Vehicle } from './vehicles';
import { aimTurret, isAir } from './vehicles';
import { height, POINTS, MAP, WATER } from './terrain';
import { input } from './input';
import { sfx } from './audio';
import type { Gadget } from './game';

export const JET_BOMB: Gadget = { id: 'bomb', name: 'BOMB', desc: '', count: 0, speed: 0, grav: 16, radius: 9, dmg: 260, vMul: 2.2 };
export const JET_CRASH: Gadget = { id: 'jetcrash', name: 'CRASH', desc: '', count: 0, speed: 0, grav: 0, radius: 9, dmg: 160, vMul: 1.5 };
const LIFTOFF = 23, MIN_AIR = 26, BOMB_CD = 2.6, CEIL = 150;
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();
const gnd = (x: number, z: number) => Math.max(height(x, z), WATER);
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** integrate a jet. throttle -1..1, target nose yaw / pitch (radians). Returns 'crash' when it flew into the ground. */
export function flyJet(v: Vehicle, throttle: number, yawT: number, pitchT: number, dt: number): 'crash' | null {
  const s = v.spec; v.jp ??= 0; v.roll ??= 0;
  if (!v.air) {
    // rolling on the ground: accelerate, steer gently, lift off once fast and the nose comes up
    const tgt = throttle > 0 ? s.maxSpeed * 0.6 * throttle : throttle < 0 ? 0 : v.speed * 0.98;
    v.speed += Math.max(-s.accel * dt * 1.5, Math.min(s.accel * dt, tgt - v.speed));
    const d = wrap(yawT - v.yaw); v.yaw += Math.max(-0.7 * dt, Math.min(0.7 * dt, d)) * Math.min(1, v.speed / 6 + 0.2);
    v.jp = 0;
    if (v.speed > LIFTOFF && pitchT > 0.04) { v.air = true; v.jp = 0.15; v.pos.y += 0.8; }
  } else {
    const tgt = Math.max(MIN_AIR, Math.min(s.maxSpeed, 44 + throttle * 22));
    v.speed += Math.max(-s.accel * dt, Math.min(s.accel * dt, tgt - v.speed));
    const d = wrap(yawT - v.yaw), dy = Math.max(-s.turn * dt, Math.min(s.turn * dt, d));
    v.yaw += dy;
    v.roll += ((-dy / Math.max(dt, 1e-4)) * 0.55 - v.roll) * Math.min(1, dt * 4);
    v.roll = Math.max(-1.1, Math.min(1.1, v.roll));
    const pt = Math.max(-0.95, Math.min(0.9, pitchT));
    v.jp += Math.max(-1.1 * dt, Math.min(1.1 * dt, pt - v.jp));
    if (v.speed < MIN_AIR + 2) v.jp -= dt * 0.25; // too slow: the nose sags
  }
  const cp = Math.cos(v.jp), fx = Math.sin(v.yaw) * cp, fy = Math.sin(v.jp), fz = Math.cos(v.yaw) * cp;
  v.pos.x += fx * v.speed * dt; v.pos.z += fz * v.speed * dt;
  const lim = MAP * 1.6; v.pos.x = Math.max(-lim, Math.min(lim, v.pos.x)); v.pos.z = Math.max(-lim, Math.min(lim, v.pos.z));
  const g = gnd(v.pos.x, v.pos.z);
  if (v.air) {
    v.pos.y += fy * v.speed * dt;
    if (v.pos.y > g + CEIL) { v.pos.y = g + CEIL; v.jp = Math.min(v.jp, 0); }
    if (v.pos.y < g + 0.6) {
      // gentle touch-down on land = landing, anything else = crash
      const land = height(v.pos.x, v.pos.z) > WATER + 0.4;
      if (v.jp > 0.05) v.pos.y = g + 0.6; // still climbing out over bumpy ground
      else if (land && v.jp > -0.22 && v.speed < 52) { v.air = false; v.pos.y = g; v.jp = 0; v.speed *= 0.7; }
      else { v.pos.y = g + 0.6; return 'crash'; }
    }
  } else {
    if (height(v.pos.x, v.pos.z) < WATER + 0.3 && v.speed > 4) { v.pos.y = g; return 'crash'; } // rolled into the sea
    v.pos.y = g;
  }
  te.set(-v.jp, v.yaw, v.air ? v.roll : 0, 'YXZ'); tq.setFromEuler(te); v.quat.slerp(tq, Math.min(1, dt * 8));
  v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
  return null;
}

export class Jets {
  g: Game;
  constructor(g: Game) { this.g = g; }

  private crashed(v: Vehicle, u: Unit) {
    const g = this.g; g.explode(tv.copy(v.pos).setY(v.pos.y + 1), u, JET_CRASH);
    v.crash = -1; g.destroyVehicle(v, u);
  }

  /** player flying */
  player(u: Unit, v: Vehicle, dt: number, aimP: THREE.Vector3) {
    const g = this.g, k = input.keys;
    let th = input.moveY;
    if (k.has('KeyW') || k.has('ArrowUp') || k.has('ShiftLeft')) th += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) th -= 1;
    th = Math.max(-1, Math.min(1, th));
    const pitchT = v.air ? g.camPitch * 1.25 + 0.05 : th > 0 && v.speed > LIFTOFF ? 0.3 : 0;
    if (flyJet(v, th, g.camYaw, pitchT, dt) === 'crash') { this.crashed(v, u); return; }
    aimTurret(v, Math.atan2(aimP.x - v.pos.x, aimP.z - v.pos.z), Math.atan2(aimP.y - v.pos.y, Math.hypot(aimP.x - v.pos.x, aimP.z - v.pos.z)), dt);
    v.bombT = Math.max(0, (v.bombT ?? 0) - dt);
    if (input.abilPressed) { input.abilPressed = false; if (!this.bomb(u, v)) sfx.dry(); }
  }

  bomb(u: Unit, v: Vehicle) {
    if ((v.bombT ?? 0) > 0 || !v.air || !v.pods?.length) return false;
    v.bombT = BOMB_CD; const g = this.g;
    v.pods[0].getWorldPosition(tv);
    const cp = Math.cos(v.jp ?? 0);
    tv2.set(Math.sin(v.yaw) * cp * v.speed, Math.sin(v.jp ?? 0) * v.speed - 4, Math.cos(v.yaw) * cp * v.speed);
    const sp = tv2.length(); tv2.multiplyScalar(1 / sp);
    g.launchRocket(u, tv.clone(), tv2.clone(), { ...JET_BOMB, speed: sp });
    sfx.dash();
    return true;
  }

  /** bot pilot */
  bot(u: Unit, v: Vehicle, dt: number) {
    const g = this.g, st = ((v as any).jst ??= { climb: 0, orbit: Math.random() < 0.5 ? 1 : -1 });
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.5 + Math.random() * 0.3;
      // enemy aircraft first, then anything on the ground near the front
      let best: Unit | null = null, bd = 260;
      for (const o of g.units) if (o.alive && o.team !== u.team && o.vehicle && isAir(o.vehicle)) { const d = o.pos.distanceTo(v.pos); if (d < bd) { bd = d; best = o; } }
      if (!best && u.target && (!u.target.alive || u.target.pos.distanceTo(v.pos) > 240)) u.target = null;
      if (best) u.target = best; else if (!u.target) { const nt = g.findTarget(u, 200); if (nt) u.target = nt; }
      if (u.goalPoint < 0 || u.goalPoint !== g.wantPoint(u)) g.pickGoal(u);
    }
    if (u.goalPoint < 0) g.pickGoal(u);
    const air = !!v.air, gH = gnd(v.pos.x, v.pos.z), alt = v.pos.y - gH;
    let yawT = v.yaw, pitchT = 0, th = 0.4;
    if (!air) { yawT = v.home.yaw; th = 1; pitchT = v.speed > LIFTOFF ? 0.35 : 0; }
    else {
      const t = u.target, airT = !!(t?.vehicle && isAir(t.vehicle));
      if (st.climb > 0) { st.climb -= dt; pitchT = 0.55; th = 1; }
      else if (t) {
        // attack run: lead the target a little, nose straight at it
        const lead = airT ? Math.min(1.2, t.pos.distanceTo(v.pos) / 140) : 0;
        const tvl = t.vehicle ? t.vehicle.speed : 0, ty = t.vehicle ? t.vehicle.yaw : t.yaw;
        tv.set(t.pos.x + Math.sin(ty) * tvl * lead, t.pos.y + (t.vehicle ? 1.2 : 1), t.pos.z + Math.cos(ty) * tvl * lead);
        const dx = tv.x - v.pos.x, dz = tv.z - v.pos.z, hd = Math.hypot(dx, dz);
        yawT = Math.atan2(dx, dz); pitchT = Math.atan2(tv.y - v.pos.y, hd);
        if (!airT) { if (hd > 170) pitchT = Math.max(pitchT, (60 - alt) * 0.02); pitchT = Math.max(-0.6, pitchT); th = hd > 200 ? 1 : 0.2; }
        else th = 1;
        // pull out of the dive in time
        if (!airT && (alt < 22 || (hd < 30 && alt < 45))) st.climb = 2.6;
        // guns when the nose is on target; bombs on vehicles / when right above ground targets
        const cp = Math.cos(v.jp ?? 0); tv2.set(Math.sin(v.yaw) * cp, Math.sin(v.jp ?? 0), Math.cos(v.yaw) * cp);
        const to = tv.clone().sub(v.pos); const dist = to.length(); to.multiplyScalar(1 / dist);
        if (to.dot(tv2) > 0.992 && dist < (airT ? 170 : 140)) {
          v.reloadT = Math.max(0, v.reloadT - dt); v.fireT -= dt;
          if (v.fireT <= 0 && v.reloadT <= 0) {
            const err = 0.02 * (0.6 + u.aimErr) * (t.isPlayer && !g.autopilot ? 1.4 : 1);
            to.x += (Math.random() - 0.5) * 2 * err; to.y += (Math.random() - 0.5) * err; to.z += (Math.random() - 0.5) * 2 * err;
            g.vehicleFire(v, u, to.normalize());
          }
        }
        if (!airT && hd < 26 && alt > 12 && Math.abs(wrap(yawT - v.yaw)) < 0.4 && (t.vehicle || Math.random() < 0.35)) this.bomb(u, v);
      } else {
        // patrol: circle the goal flag at ~60 m
        const pt = POINTS[u.goalPoint], dx = pt.x - v.pos.x, dz = pt.z - v.pos.z, d = Math.hypot(dx, dz);
        yawT = Math.atan2(dx, dz) + (d < 110 ? st.orbit * 1.25 : 0);
        pitchT = (62 - alt) * 0.02; th = 0.2;
      }
      // terrain look-ahead: climb over ridges whatever the plan
      const cp = Math.cos(v.jp ?? 0);
      for (const a of [25, 55, 90]) { const h = gnd(v.pos.x + Math.sin(v.yaw) * cp * a, v.pos.z + Math.cos(v.yaw) * cp * a); if (v.pos.y + Math.sin(v.jp ?? 0) * a < h + 14) { pitchT = Math.max(pitchT, 0.55); th = 1; } }
      // keep the fight over the island
      if (Math.hypot(v.pos.x, v.pos.z) > MAP * 1.25) yawT = Math.atan2(-v.pos.x, -v.pos.z);
    }
    if (flyJet(v, th, yawT, pitchT, dt) === 'crash') { this.crashed(v, u); return; }
    v.bombT = Math.max(0, (v.bombT ?? 0) - dt);
    u.pos.copy(v.pos); u.yaw = v.yaw;
    aimTurret(v, v.yaw, v.jp ?? 0, dt);
  }

  /** no pilot: parked = stays; in the air = glides down and crashes */
  idle(v: Vehicle, dt: number) {
    if (!v.air) { v.speed *= Math.pow(0.3, dt); return; }
    if (flyJet(v, -1, v.yaw, -0.35, dt) === 'crash') this.crashed(v, this.g.player);
  }
}
