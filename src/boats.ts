// Patrol boat (one per team, moored off the HQ beach). Drives on the sea only: it stops at the shore line.
// Player: W/S throttle, A/D steer, click = bow machine gun (to the crosshair), F near the beach = step ashore.
// Bots: run along the coast to the spot nearest their goal flag and shoot at anything in range.
import * as THREE from 'three';
import type { Game, Unit } from './game';
import type { Vehicle } from './vehicles';
import { aimTurret } from './vehicles';
import { height, POINTS, MAP, WATER } from './terrain';
import { shared } from './gfx';

const DEEP = WATER - 0.45; // the hull needs this much water under it
const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const wet = (x: number, z: number) => height(x, z) < DEEP;

/** a deep-water spot near (x, z): walks outward from the island centre until the water is deep enough */
export function seaSpotNear(x: number, z: number, out = 8) {
  const a = Math.atan2(x, z);
  let r = Math.hypot(x, z);
  for (; r < MAP * 1.6; r += 2) { const px = Math.sin(a) * r, pz = Math.cos(a) * r; if (wet(px, pz)) break; }
  r += out; return { x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a };
}

/** throttle -1..1, steer -1..1 */
export function driveBoat(v: Vehicle, th: number, st: number, dt: number) {
  const s = v.spec;
  const tgt = th > 0 ? th * s.maxSpeed : th * s.reverse;
  v.speed += Math.max(-s.accel * dt, Math.min(s.accel * dt, tgt - v.speed)) * (th === 0 ? 0.5 : 1);
  const turnK = Math.min(1, Math.abs(v.speed) / 5 + 0.25);
  const dy = -st * s.turn * dt * turnK * (v.speed < -0.5 ? -1 : 1);
  v.yaw += dy;
  let nx = v.pos.x + Math.sin(v.yaw) * v.speed * dt, nz = v.pos.z + Math.cos(v.yaw) * v.speed * dt;
  // run aground: the bow stops at the shore
  const bx = nx + Math.sin(v.yaw) * s.half[2] * Math.sign(v.speed || 1), bz = nz + Math.cos(v.yaw) * s.half[2] * Math.sign(v.speed || 1);
  if (!wet(bx, bz)) { nx = v.pos.x; nz = v.pos.z; v.speed *= -0.25; }
  const lim = MAP * 1.6; nx = Math.max(-lim, Math.min(lim, nx)); nz = Math.max(-lim, Math.min(lim, nz));
  v.pos.x = nx; v.pos.z = nz;
  // ride the swell: bob, bow lifts with speed, lean into turns
  const t = shared.uTime.value;
  v.pos.y = WATER - 0.25 + Math.sin(t * 1.3 + nx * 0.1) * 0.12 + Math.sin(t * 2.1 + nz * 0.13) * 0.08;
  v.roll = ((v.roll ?? 0) + ((dy / Math.max(dt, 1e-4)) * 0.25 - (v.roll ?? 0)) * Math.min(1, dt * 3));
  te.set(-Math.min(0.12, Math.abs(v.speed) * 0.006) + Math.sin(t * 1.7 + nx * 0.2) * 0.03, v.yaw, Math.max(-0.25, Math.min(0.25, v.roll)) + Math.sin(t * 1.1 + nz * 0.2) * 0.04, 'YXZ');
  tq.setFromEuler(te); v.quat.slerp(tq, Math.min(1, dt * 5));
  v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
}

export class Boats {
  g: Game; coast: { x: number; z: number }[] = [];
  constructor(g: Game) {
    this.g = g;
    // ring of deep-water waypoints just off the coast
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; this.coast.push(seaSpotNear(Math.sin(a) * 20, Math.cos(a) * 20, 12)); }
  }

  /** wake spray behind a moving boat */
  wake(v: Vehicle) {
    if (Math.abs(v.speed) < 3 || v.pos.distanceToSquared(this.g.camera.position) > 120 * 120) return;
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), hz = v.spec.half[2];
    for (const k of [-1, 1]) {
      tv.set(v.pos.x + cy * 1.1 * k + sy * hz * 0.6, WATER + 0.2, v.pos.z - sy * 1.1 * k + cy * hz * 0.6);
      this.g.fx.spray(tv, cy * k * 2.2, 1.2 + Math.random(), -sy * k * 2.2, 0.8);
    }
    tv.set(v.pos.x - sy * hz, WATER + 0.2, v.pos.z - cy * hz); this.g.fx.spray(tv, -sy * 1.5, 0.8, -cy * 1.5, 1.2);
  }

  /** bot skipper */
  bot(u: Unit, v: Vehicle, dt: number) {
    const g = this.g;
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.4 + Math.random() * 0.2;
      if (u.target && (!u.target.alive || u.target.pos.distanceTo(v.pos) > 110)) u.target = null;
      const nt = g.findTarget(u, 110); if (nt) u.target = nt;
      if (u.goalPoint < 0 || u.goalPoint !== g.wantPoint(u)) g.pickGoal(u);
    }
    if (u.goalPoint < 0) g.pickGoal(u);
    const pt = POINTS[u.goalPoint];
    // coast waypoint nearest the goal flag, reached by following the ring (never across the island)
    let gi = 0, bd = 1e9; this.coast.forEach((c, i) => { const d = Math.hypot(c.x - pt.x, c.z - pt.z); if (d < bd) { bd = d; gi = i; } });
    let mi = 0; bd = 1e9; this.coast.forEach((c, i) => { const d = Math.hypot(c.x - v.pos.x, c.z - v.pos.z); if (d < bd) { bd = d; mi = i; } });
    const n = this.coast.length; let step = ((gi - mi) % n + n) % n; const dir = step <= n / 2 ? 1 : -1; if (dir < 0) step = n - step;
    const wp = this.coast[step <= 1 ? gi : (mi + dir * 2 + n) % n];
    const dx = wp.x - v.pos.x, dz = wp.z - v.pos.z, d = Math.hypot(dx, dz);
    let th = step <= 1 && d < 18 ? 0.15 : 1, yawT = Math.atan2(dx, dz);
    if (step <= 1 && d < 18) yawT = v.yaw + 0.6; // loiter in a slow circle off the flag
    // feel for the shore ahead and swing out to sea
    for (const a of [8, 16]) if (!wet(v.pos.x + Math.sin(v.yaw) * a, v.pos.z + Math.cos(v.yaw) * a)) { yawT = Math.atan2(v.pos.x, v.pos.z); th = Math.min(th, 0.4); }
    const st = Math.max(-1, Math.min(1, -wrap(yawT - v.yaw) * 2));
    driveBoat(v, th, st, dt);
    u.pos.copy(v.pos); u.yaw = v.yaw;
    if (v.reloadT > 0) v.reloadT -= dt;
    v.fireT -= dt;
    if (u.target) {
      const t = u.target; v.muzzle.getWorldPosition(tv);
      const tx = t.pos.x - tv.x, tz = t.pos.z - tv.z, hd = Math.hypot(tx, tz);
      aimTurret(v, Math.atan2(tx, tz), Math.atan2(t.pos.y + 1.1 - tv.y, hd), dt);
      u.aimErr = Math.max(0, u.aimErr - dt * 0.8);
      if (hd < 100 && v.fireT <= 0 && v.reloadT <= 0) {
        const err = 0.03 * (0.5 + u.aimErr + hd / 120) * (t.isPlayer && !g.autopilot ? 1.4 : 1);
        const dirv = new THREE.Vector3(Math.sin(v.tYaw) * Math.cos(v.tPitch), Math.sin(v.tPitch), Math.cos(v.tYaw) * Math.cos(v.tPitch));
        dirv.x += (Math.random() - 0.5) * 2 * err; dirv.y += (Math.random() - 0.5) * err; dirv.z += (Math.random() - 0.5) * 2 * err;
        g.vehicleFire(v, u, dirv.normalize());
      }
    } else aimTurret(v, v.yaw, 0, dt);
  }

  idle(v: Vehicle, dt: number) { v.speed *= Math.pow(0.4, dt); driveBoat(v, 0, 0, dt); }
}
