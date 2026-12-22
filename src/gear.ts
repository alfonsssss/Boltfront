// What the gadgets do once they have left the hand: smoke clouds, remote charges, homing rockets, ammo boxes; and the spade.
// The numbers are in arms.ts, the flying is in Game.update (rockets).
import * as THREE from 'three';
import type { Game, Rocket, Unit } from './game';
import { SMOKE, gadgetById, type Gadget } from './arms';
import { clouds } from './smoke';
import { buildGun, worldGun, worldGunMat, gunReady } from './guns';
import { isAir, type Vehicle } from './vehicles';
import { floorAt, lineOfSight, world, POINTS } from './terrain';
import { ceilingAt } from './solids';
import { buildViewArms } from './robot';
import { sfx } from './audio';

interface Charge { m: THREE.Mesh; owner: Unit; gad: Gadget; t: number; on: Vehicle | null; off: THREE.Vector3; auto: number }
interface Box { m: THREE.Mesh; team: number; owner: Unit; t: number; tick: number; got: Set<Unit> }
const AMMO = gadgetById('ammobox'), STING = gadgetById('stinger'), CHARGE = gadgetById('charge');
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3();
const boltGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.75, 6), boltMat = new THREE.MeshBasicMaterial({ color: '#2a2622' });
export const SMOKE_T = 14, MELEE_T = 0.55, REACH = 2.7;

export class Gear {
  charges: Charge[] = []; boxes: Box[] = []; lock: Vehicle | null = null; lockT = 0; meleeT = 0; private struck = false;
  private pool = new Map<string, THREE.Mesh[]>(); private spade: THREE.Group | null = null;
  constructor(public g: Game) { clouds.length = 0; }

  // ---------- things in the air ----------
  mesh(gad: Gadget, team: number) {
    const k = gad.id + team, m = this.pool.get(k)?.pop() ?? (gad.bolt ? new THREE.Mesh(boltGeo, boltMat) : new THREE.Mesh(worldGun(gad.id, team), worldGunMat));
    if (!gad.bolt && !m.userData.ok) { m.geometry = worldGun(gad.id, team); m.userData.ok = gunReady(gad.id); } m.scale.setScalar(gad.id === 'ammobox' ? 2.1 : gad.id === 'charge' ? 1.6 : gad.bolt ? 1 : 1.3); m.name = k; m.castShadow = !gad.bolt; m.visible = true; return m;
  }
  free(m: THREE.Mesh) { this.g.scene.remove(m); let p = this.pool.get(m.name); if (!p) this.pool.set(m.name, p = []); p.push(m); }
  /** a homing rocket turns toward its aircraft */
  steer(r: Rocket, dt: number) {
    const v = r.lock; if (!v || !v.alive) return; const s = r.v.length();
    tv.copy(v.pos).setY(v.pos.y + v.spec.half[1]).sub(r.m.position).normalize().multiplyScalar(s); r.v.lerp(tv, Math.min(1, dt * 4.5)).setLength(s);
  }
  /** something thrown came to rest against the world (or on a vehicle) */
  land(r: Rocket, p: THREE.Vector3, veh: Vehicle | null) {
    const g = this.g, f = floorAt(p.x, p.z, p.y + 0.4);
    if (r.gad.id === 'smoke') { clouds.push({ floor: f, ceil: Math.min(1e4, ceilingAt(p.x, p.z, f + 0.5)), x: p.x, y: Math.max(p.y, f) + 1.6, z: p.z, r: SMOKE.radius, t: 0, life: SMOKE_T }); sfx.hiss(g.player.pos.distanceTo(p), p); this.free(r.m as THREE.Mesh); return; }
    const m = r.m as THREE.Mesh;
    if (r.gad.id === 'ammobox') { m.position.set(p.x, f, p.z); m.rotation.set(0, Math.random() * 6, 0); this.boxes.push({ m, team: r.team, owner: r.owner, t: 40, tick: 0, got: new Set() }); return; }
    const c: Charge = { m, owner: r.owner, gad: r.gad, t: 0, on: veh, off: new THREE.Vector3(), auto: r.owner.isPlayer && !g.autopilot ? 90 : 1.6 };
    if (veh) c.off.copy(p).sub(veh.pos).applyAxisAngle(tv.set(0, 1, 0), -veh.yaw); else { m.position.copy(p); if (p.y - f < 0.6) { m.position.y = f; m.rotation.set(0, Math.random() * 6, 0); } }
    this.charges.push(c); sfx.stick(g.player.pos.distanceTo(p), p);
  }
  mine() { return this.charges.filter((c) => c.owner === this.g.player); }
  detonate(list = this.mine()) { for (const c of list) { this.charges.splice(this.charges.indexOf(c), 1); this.free(c.m); this.g.explode(c.m.position.clone().setY(c.m.position.y + 0.3), c.owner, c.gad); } }

  /** the player's fire button with a gadget that is not a plain rocket; true = handled */
  playerUse(u: Unit) {
    if (u.gad.id === 'charge' && this.mine().length) { sfx.click(); this.detonate(); u.fireT = 0.6; return true; }
    return false;
  }
  /** keep the gadget in the hand although it is spent: a charge still waits for its signal */
  hold() { const g = this.g; return g.player.gad.id === 'charge' && (this.mine().length > 0 || g.rockets.some((r) => r.owner === g.player && r.gad.id === 'charge')); }

  // ---------- spade ----------
  swing() {
    const u = this.g.player; if (this.meleeT > 0 || !u.alive || u.vehicle) return;
    this.meleeT = MELEE_T; this.struck = false; u.reloadT = 0; sfx.swing();
  }
  private strike() {
    const g = this.g, u = g.player, fx = Math.sin(g.camYaw), fz = Math.cos(g.camYaw); let best: Unit | null = null, bd = REACH;
    for (const e of g.units) {
      if (!e.alive || !g.foe(u, e) || e.vehicle) continue; const dx = e.pos.x - u.pos.x, dz = e.pos.z - u.pos.z, d = Math.hypot(dx, dz);
      if (d > bd || Math.abs(e.pos.y - u.pos.y) > 1.6 || (d > 0.7 && (dx * fx + dz * fz) / d < 0.62) || !lineOfSight(u.pos.x, u.pos.y + 1.4, u.pos.z, e.pos.x, e.pos.y + 1.3, e.pos.z)) continue; best = e; bd = d;
    }
    const at = tv.set(u.pos.x + fx * 1.5, u.pos.y + 1.1, u.pos.z + fz * 1.5);
    if (world) for (const it of world.inRadius(at, 1.1)) { const b = world.breakItem(it, g.fx); if (b) g.queueBoom(b, u); }
    if (!best) return;
    const dx = best.pos.x - u.pos.x, dz = best.pos.z - u.pos.z, l = Math.hypot(dx, dz) || 1, behind = (Math.sin(best.yaw) * dx + Math.cos(best.yaw) * dz) / l > 0.35;
    g.hitMarker = behind ? 2 : 1; sfx.thud(); g.damage(best, behind ? 400 : 60, u, false, new THREE.Vector3((dx / l) * 6, 2, (dz / l) * 6), 'spade');
    if (!best.alive) g.xp(behind ? 100 : 25, behind ? 'FROM BEHIND' : 'SPADE');
    if (!g.reduceShake()) g.fx.shake = Math.min(0.5, g.fx.shake + 0.18);
  }

  // ---------- bots ----------
  /** give a fresh bot its extra tool */
  issue(u: Unit) { if (this.g.race) { u.tool = ''; u.toolN = 0; return; } u.tool = ['smoke', 'ammobox', 'stinger', 'charge', ''][u.id % 5]; u.toolN = u.tool === 'ammobox' ? 1 : 2; u.toolT = 4 + Math.random() * 8; }
  /** a bot in a fight, d metres from its target in direction want */
  bot(u: Unit, t: Unit, d: number, want: number, dt: number) {
    if (!u.tool || u.toolN! <= 0 || (u.toolT! -= dt) > 0) return; const g = this.g, near = g.player.pos.distanceTo(u.pos) < 60;
    if (u.tool === 'smoke' && !t.vehicle && d > 16 && d < 60 && (u.hp < 55 || (u.goalPoint >= 0 && g.points[u.goalPoint].owner !== u.team && Math.hypot(POINTS[u.goalPoint].x - u.pos.x, POINTS[u.goalPoint].z - u.pos.z) < 40))) {
      this.toss(u, SMOKE, want, Math.min(24, u.hp < 55 ? 8 : d * 0.5)); u.toolN!--; u.toolT = 26; if (near && u.team === 0) g.radio(0, 'Smoke out, move up!', u);
    } else if (u.tool === 'charge' && t.vehicle && !isAir(t.vehicle) && d < 15) { this.toss(u, CHARGE, want, d); u.toolN!--; u.toolT = 12; }
    else if (u.tool === 'stinger' && t.vehicle && isAir(t.vehicle) && d < 130 && u.aimErr < 0.4) { const from = g.gunPos(u, new THREE.Vector3()); g.launchRocket(u, from, t.pos.clone().sub(from).normalize(), STING).lock = t.vehicle; u.toolN!--; u.toolT = 9; if (near) sfx.rocket(u.pos, g.player.pos.distanceTo(u.pos)); }
    else u.toolT = 0.6;
  }
  /** a bot that holds a flag puts its ammo box down there */
  botIdle(u: Unit, dt: number) {
    if (u.tool !== 'ammobox' || u.toolN! <= 0 || (u.toolT! -= dt) > 0) return; u.toolT = 3; const k = u.goalPoint; if (k < 0 || this.g.points[k].owner !== u.team) return;
    if (Math.hypot(POINTS[k].x - u.pos.x, POINTS[k].z - u.pos.z) > POINTS[k].r || this.boxes.some((b) => b.team === u.team && b.m.position.distanceTo(u.pos) < 25)) return;
    this.toss(u, AMMO, u.yaw, 1.5); u.toolN!--;
  }
  /** the mission class puts an ammo box down in front of the player */
  dropAmmo(u: Unit) { this.toss(u, AMMO, u.isPlayer && !this.g.autopilot ? this.g.camYaw : u.yaw, 1.2); }
  private toss(u: Unit, gad: Gadget, yaw: number, d: number) {
    const from = this.g.gunPos(u, new THREE.Vector3()), a = 0.5 * Math.asin(Math.min(1, (gad.grav * d) / (gad.speed * gad.speed)));
    this.g.launchRocket(u, from, new THREE.Vector3(Math.sin(yaw) * Math.cos(a), Math.sin(a), Math.cos(yaw) * Math.cos(a)), gad);
  }

  // ---------- every frame ----------
  update(dt: number) {
    const g = this.g, p = g.player;
    for (let i = clouds.length - 1; i >= 0; i--) {
      const c = clouds[i]; c.t += dt; if (c.t >= c.life) { clouds.splice(i, 1); continue; }
      const left = c.life - c.t; g.fx.cloud(c.x, c.y, c.z, c.r, c.t < 1.4 ? 90 * dt : left > 4 ? 26 * dt : 0, c.floor, c.ceil);
    }
    for (const c of [...this.charges]) {
      c.t += dt; if (c.on) { if (!c.on.alive) c.auto = 0; c.m.position.copy(c.off).applyAxisAngle(tv.set(0, 1, 0), c.on.yaw).add(c.on.pos); }
      if (c.t > c.auto || (!c.owner.alive && !c.owner.isPlayer)) this.detonate([c]);
    }
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i]; b.t -= dt; b.tick -= dt; if (b.t <= 0) { this.free(b.m); this.boxes.splice(i, 1); continue; }
      if (b.tick > 0) continue; b.tick = 1;
      for (const u of g.units) {
        if (!u.alive || u.vehicle || u.team !== b.team || Math.abs(u.pos.y - b.m.position.y) > 2 || Math.hypot(u.pos.x - b.m.position.x, u.pos.z - b.m.position.z) > AMMO.radius) continue;
        if (u.isPlayer && !g.autopilot) { if (g.topUp(b.got.has(u) ? 1 : 2) && !b.got.has(u)) { sfx.reload(); g.events.push({ type: 'supply' }); } }
        else { u.nades = Math.max(1, u.nades); u.rockets = u.gad.count; if (u.tool && u.tool !== 'ammobox') u.toolN = 2; }
        if (!b.got.has(u)) { b.got.add(u); if (b.owner.isPlayer && !u.isPlayer) g.xp(20, 'RESUPPLY'); }
      }
    }
    // lock-on: keep an enemy aircraft near the middle of the view for a moment
    let best: Vehicle | null = null;
    if (p.alive && !p.vehicle && p.weapon === 1 && p.gad.id === 'stinger') {
      let ba = 0.17; g.camera.getWorldDirection(tv2);
      for (const v of g.vehicles) { if (!v.alive || !isAir(v) || (v.driver ? (v.driver as Unit).team : v.team) === p.team) continue; tv.copy(v.pos).sub(g.camera.position); const d = tv.length(); if (d > 260) continue; const a = tv.angleTo(tv2); if (a < ba && lineOfSight(g.camera.position.x, g.camera.position.y, g.camera.position.z, v.pos.x, v.pos.y + 1, v.pos.z)) { ba = a; best = v; } }
    }
    if (best && best === this.lock) { const was = this.lockT; this.lockT += dt; if (was < 0.8 && this.lockT >= 0.8) sfx.ready(); else if (this.lockT < 0.8 && Math.floor(was * 5) !== Math.floor(this.lockT * 5)) sfx.click(); } else { this.lock = best; this.lockT = 0; }
    if (this.meleeT > 0) { this.meleeT -= dt; if (!this.struck && this.meleeT < MELEE_T - 0.16) { this.struck = true; if (p.alive) this.strike(); } }
  }
  get locked() { return this.lock && this.lockT >= 0.8 ? this.lock : null; }

  /** the spade in view: a fast swing from the right shoulder down across the middle; returns how far the gun is lowered (0..1) */
  view(dt: number, cam: THREE.Camera) {
    const on = this.meleeT > 0 && this.g.viewGun.visible;
    if (on && !this.spade && gunReady('spade')) {
      const s = this.spade = new THREE.Group(), m = buildGun('spade', '#8ff8ff', false, '#3f7f9c'); m.rotation.y = Math.PI; m.scale.setScalar(0.8); m.traverse((o) => { (o as THREE.Mesh).renderOrder = 5; });
      const a = buildViewArms(0, this.g.player.model.skin); a.right.scale.setScalar(0.62); a.right.position.set(0, -0.02, -0.06); a.right.rotation.set(-0.9, 0.2, 0); m.add(a.right); s.add(m); cam.add(s);
    }
    if (this.spade) {
      this.spade.visible = on;
      if (on) { const k = 1 - this.meleeT / MELEE_T, q = k < 0.28 ? 0 : Math.min(1, (k - 0.28) / 0.3), e = 1 - (1 - q) ** 3, up = Math.min(1, k / 0.28), out = Math.max(0, (k - 0.72) / 0.28);
        this.spade.position.set(0.34 - e * 0.5, -0.16 + up * 0.12 - e * 0.2 - out * 0.5, -0.5 - Math.sin(e * Math.PI) * 0.22); this.spade.rotation.set(0.95 * up - e * 1.75, 0.5 - e * 0.1 + e * 0.9, -0.5 - e * 0.7); }
    }
    return on ? Math.min(1, (MELEE_T - this.meleeT) * 9) * Math.min(1, this.meleeT * 7) : 0;
  }
  dispose() { clouds.length = 0; for (const c of this.charges) this.g.scene.remove(c.m); for (const b of this.boxes) this.g.scene.remove(b.m); this.spade?.removeFromParent(); }
}
