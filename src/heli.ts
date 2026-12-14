// Attack helicopter (one per team at the HQ helipad). Player: W/S climb/descend, mouse = heading (look down to fly forward,
// up to brake), A/D strafe, click = chin gun, X = rocket pair. Bots fly it at ~24 m, circle the front and strafe targets.
// Shot down: it spins, trails fire and smoke, and explodes where it hits the ground.
import * as THREE from 'three';
import type { Game, Unit } from './game';
import type { Vehicle } from './vehicles';
import { aimTurret } from './vehicles';
import { height, POINTS, MAP, WATER } from './terrain';
import { input } from './input';
import { sfx } from './audio';

export const HELI_ROCKET = { id: 'hrocket', name: 'HELI ROCKET', desc: '', count: 0, speed: 85, grav: 0.5, radius: 5.5, dmg: 120, vMul: 2.4 };
const CRUISE = 24, MAX_ALT = 70, ROCKET_CD = 0.9;
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();

/** ground clearance under the heli including a look-ahead (for bots and the minimum altitude) */
function groundAt(x: number, z: number) { return Math.max(height(x, z), WATER); }

/** integrate a heli: fwd -1..1 (pitch), up -1..1, strafe -1..1, yaw target (radians) */
export function flyHeli(v: Vehicle, fwd: number, up: number, strafe: number, yawT: number, dt: number) {
  const s = v.spec;
  v.hvy = v.hvy ?? 0; v.hstr = v.hstr ?? 0;
  let d = yawT - v.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  v.yaw += Math.max(-s.turn * dt, Math.min(s.turn * dt, d));
  const gnd = groundAt(v.pos.x, v.pos.z), alt = v.pos.y - gnd;
  const landed = alt < 0.2;
  // engines spool: forward speed / climb / strafe approach their targets
  const tgt = landed && up <= 0 ? 0 : fwd * s.maxSpeed;
  v.speed += Math.max(-s.accel * dt, Math.min(s.accel * dt, tgt - v.speed));
  v.hvy += ((up * 9) - v.hvy) * Math.min(1, dt * 2.5);
  v.hstr += ((strafe * 12) - v.hstr) * Math.min(1, dt * 2.5);
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = -fz, rz = fx; // right-hand side, same as on foot
  let nx = v.pos.x + fx * v.speed * dt + rx * v.hstr * dt, nz = v.pos.z + fz * v.speed * dt + rz * v.hstr * dt;
  const lim = MAP * 0.98; nx = Math.max(-lim, Math.min(lim, nx)); nz = Math.max(-lim, Math.min(lim, nz));
  v.pos.x = nx; v.pos.z = nz;
  v.pos.y += v.hvy * dt;
  const g2 = groundAt(nx, nz);
  if (v.pos.y < g2) { v.pos.y = g2; v.hvy = Math.max(0, v.hvy); if (Math.abs(v.speed) > 6) v.speed *= 0.6; }
  if (v.pos.y > g2 + MAX_ALT) v.pos.y = g2 + MAX_ALT;
  // body tilts with speed and strafe
  te.set(Math.max(-0.35, Math.min(0.35, v.speed * 0.012)) * (landed ? 0 : 1), v.yaw, Math.max(-0.4, Math.min(0.4, v.hstr * 0.025)) * (landed ? 0 : 1), 'YXZ');
  tq.setFromEuler(te); v.quat.slerp(tq, Math.min(1, dt * 4));
  v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
}

export class Helis {
  g: Game;
  constructor(g: Game) { this.g = g; }

  rotorSpin(v: Vehicle, dt: number, k: number) { if (!v.rotors || v.rotors.length < 2) return; v.rotors[0].rotation.y += dt * 28 * k; v.rotors[1].rotation.x += dt * 40 * k; }

  /** player flying */
  player(u: Unit, v: Vehicle, dt: number, aimP: THREE.Vector3) {
    const g = this.g, k = input.keys;
    let up = 0, st = input.moveX, fw = 0;
    if (k.has('KeyW') || k.has('ArrowUp') || k.has('Space')) up += 1;
    if (k.has('KeyS') || k.has('ArrowDown') || k.has('ControlLeft') || k.has('KeyC')) up -= 1;
    if (input.moveY) up += input.moveY; // touch stick: up/down = altitude
    if (k.has('KeyA') || k.has('ArrowLeft')) st -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) st += 1;
    // nose down (look below the horizon) = fly forward, look up = brake / back off
    fw = Math.max(-0.4, Math.min(1, -g.camPitch * 2.4 + 0.15));
    if (k.has('ShiftLeft') || k.has('ShiftRight') || input.sprintTouch) fw = 1;
    flyHeli(v, fw, Math.max(-1, Math.min(1, up)), Math.max(-1, Math.min(1, st)), g.camYaw, dt);
    this.rotorSpin(v, dt, 1);
    if (input.abilPressed) { input.abilPressed = false; this.rockets(u, v, aimP); }
  }
  rockets(u: Unit, v: Vehicle, aim: THREE.Vector3) {
    if ((v.hrocketT ?? 0) > 0 || !v.pods || !v.pods.length) return false;
    v.hrocketT = ROCKET_CD; const g = this.g;
    for (const p of v.pods) {
      p.getWorldPosition(tv); tv2.copy(aim).sub(tv).normalize();
      g.launchRocket(u, tv.clone(), tv2.clone(), HELI_ROCKET); g.fx.flash(tv, 'cannon', tv2); sfx.rocket(tv, g.player.pos.distanceTo(tv));
    }
    return true;
  }

  /** bot pilot: take off, cruise toward the front at altitude, circle and shoot */
  bot(u: Unit, v: Vehicle, dt: number) {
    const g = this.g;
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.4 + Math.random() * 0.2;
      if (u.target && (!u.target.alive || u.target.pos.distanceTo(v.pos) > 130)) u.target = null;
      const nt = g.findTarget(u, 120); if (nt) u.target = nt;
      if (u.goalPoint !== g.wantPoint(u)) g.pickGoal(u);
    }
    if (u.goalPoint < 0) g.pickGoal(u);
    const pt = POINTS[u.goalPoint];
    // orbit the goal (or the target) at 35 m, nose toward the target when there is one
    const c = u.target ? u.target.pos : tv2.set(pt.x, 0, pt.z);
    const dx = c.x - v.pos.x, dz = c.z - v.pos.z, dist = Math.hypot(dx, dz) || 1;
    let yawT = Math.atan2(dx, dz), fw = 1, st = 0;
    if (dist < 45) { fw = u.target ? 0.15 : 0.5; st = 0.8; if (!u.target) yawT += 1.2; }
    // keep ~24 m above the highest ground ahead
    let gmax = groundAt(v.pos.x, v.pos.z); for (const a of [12, 25, 40]) gmax = Math.max(gmax, groundAt(v.pos.x + Math.sin(v.yaw) * a, v.pos.z + Math.cos(v.yaw) * a));
    const want = gmax + CRUISE - (u.target && dist < 60 ? 6 : 0);
    const up = Math.max(-1, Math.min(1, (want - v.pos.y) * 0.25));
    if (v.pos.y - groundAt(v.pos.x, v.pos.z) < 6) fw = Math.min(fw, 0.2); // climb out before going forward
    flyHeli(v, fw, up, st, yawT, dt);
    this.rotorSpin(v, dt, 1);
    u.pos.copy(v.pos); u.yaw = v.yaw;
    // guns: chin gun on the target, rockets at vehicles / groups
    if (v.reloadT > 0) v.reloadT -= dt;
    v.fireT -= dt; v.hrocketT = Math.max(0, (v.hrocketT ?? 0) - dt);
    if (u.target) {
      const t = u.target; v.muzzle.getWorldPosition(tv);
      const tx = t.pos.x - tv.x, tz = t.pos.z - tv.z, hd = Math.hypot(tx, tz), tp = Math.atan2(t.pos.y + 1.1 - tv.y, hd);
      aimTurret(v, Math.atan2(tx, tz), tp, dt);
      u.aimErr = Math.max(0, u.aimErr - dt * 0.8);
      if (hd < 110 && v.fireT <= 0 && v.reloadT <= 0) {
        const err = 0.035 * (0.5 + u.aimErr + hd / 120) * (t.isPlayer && !g.autopilot ? 1.4 : 1);
        const dir = tv2.set(Math.sin(v.tYaw) * Math.cos(v.tPitch), Math.sin(v.tPitch), Math.cos(v.tYaw) * Math.cos(v.tPitch));
        dir.x += (Math.random() - 0.5) * 2 * err; dir.y += (Math.random() - 0.5) * err; dir.z += (Math.random() - 0.5) * 2 * err;
        g.vehicleFire(v, u, dir.normalize());
      }
      if ((t.vehicle || Math.random() < 0.004) && (v.hrocketT ?? 0) <= 0 && hd < 90 && hd > 15) this.rockets(u, v, t.pos);
    } else aimTurret(v, v.yaw, -0.3, dt);
  }

  /** no pilot: settle to the ground (pilot bailed / killed in the air = crash handled separately) */
  idle(v: Vehicle, dt: number) {
    const gnd = groundAt(v.pos.x, v.pos.z);
    if (v.pos.y > gnd + 0.05) { v.hvy = (v.hvy ?? 0) - 14 * dt; v.pos.y = Math.max(gnd, v.pos.y + v.hvy * dt); v.root.position.copy(v.pos); }
    v.speed *= Math.pow(0.3, dt); v.hstr = (v.hstr ?? 0) * Math.pow(0.3, dt);
    this.rotorSpin(v, dt, 0.15);
  }

  /** shot down in the air: spin and fall, then explode on impact. Returns true while crashing. */
  crash(v: Vehicle, dt: number) {
    if (v.crash === undefined || v.crash < 0) return false;
    const g = this.g; v.crash += dt;
    v.yaw += dt * 5.5; v.hvy = (v.hvy ?? 0) - 16 * dt;
    v.pos.y += v.hvy * dt; v.pos.x += Math.sin(v.yaw) * v.speed * 0.4 * dt; v.pos.z += Math.cos(v.yaw) * v.speed * 0.4 * dt;
    te.set(0.3, v.yaw, 0.4, 'YXZ'); v.quat.setFromEuler(te); v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
    this.rotorSpin(v, dt, 0.6);
    v.exhaust.getWorldPosition(tv); g.fx.fire(tv, 1.3); if (Math.random() < 0.7) g.fx.smoke(tv, 1.1);
    const gnd = groundAt(v.pos.x, v.pos.z);
    if (v.pos.y <= gnd + 0.3 || v.crash > 8) {
      v.pos.y = gnd; v.crash = -1;
      g.explode(tv.copy(v.pos).setY(gnd + 1), (v as any).crashBy ?? g.player, HELI_CRASH);
      g.finishHeli(v);
    }
    return true;
  }
}
export const HELI_CRASH = { id: 'helicrash', name: 'CRASH', desc: '', count: 0, speed: 0, grav: 0, radius: 9, dmg: 160, vMul: 1.5 };
