// Kill streaks: 3 = spy drone (enemies on the minimap 15 s), 5 = attack drone (25 s, 40 m, can be shot down),
// 7 = airstrike (pick a spot on the map; after 2 s a jet drops 6 bombs in a line), 10 = TITAN MECH (45 s walker).
// Player: earned rewards wait in a queue and are called in with Z (touch: streak button). Bot teams call in at most one per minute.
import * as THREE from 'three';
import type { Game, Unit, Gadget } from './game';
import type { Vehicle } from './vehicles';
import { height, rayHitWorld, lineOfSight, BASES, MAP, WATER, world } from './terrain';
import { TEAM_COLORS } from './robot';
import { sfx } from './audio';

export type StreakId = 'spy' | 'drone' | 'air' | 'mech';
export const STREAKS: { id: StreakId; kills: number; name: string; desc: string }[] = [
  { id: 'spy', kills: 3, name: 'SPY DRONE', desc: 'All enemies on the minimap for 15 s' },
  { id: 'drone', kills: 5, name: 'ATTACK DRONE', desc: 'Hunts enemies near you for 25 s' },
  { id: 'air', kills: 7, name: 'AIRSTRIKE', desc: 'Pick a spot: 6 bombs in a line' },
  { id: 'mech', kills: 10, name: 'TITAN MECH', desc: 'Drop in and pilot a mech for 45 s' },
];
export const streakById = (id: StreakId) => STREAKS.find((s) => s.id === id)!;
const SPY_T = 15, DRONE_T = 25, DRONE_HP = 220, DRONE_R = 40, MECH_T = 45, BOT_CD = 60;
export const AIRBOMB: Gadget = { id: 'airbomb', name: 'AIRSTRIKE', desc: '', count: 0, speed: 0, grav: 0, radius: 10, dmg: 220, vMul: 2.4 };
export const MECH_ROCKET: Gadget = { id: 'mrocket', name: 'MECH ROCKET', desc: '', count: 0, speed: 75, grav: 0.5, radius: 5, dmg: 95, vMul: 2 };
const SALVO_CD = 6, STOMP_CD = 4, STOMP_R = 7.5;

interface ADrone { g: THREE.Group; owner: Unit; team: number; t: number; hp: number; alive: boolean; a: number; fireT: number; rot: THREE.Object3D[]; fall: number; vy: number }
interface Strike { team: number; owner: Unit; t: number; x: number; z: number; dx: number; dz: number; dropped: number; marks: THREE.Mesh[]; jet: THREE.Group; blob: THREE.Mesh; sound: boolean }
interface MechS { v: Vehicle; owner: Unit; t: number; land: number; salvoCd: number; salvoN: number; salvoT: number; stompCd: number; step: number; side: number; gone: number; aim: THREE.Vector3 }

const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3();
const droneBody = new THREE.BoxGeometry(1.1, 0.35, 1.4), droneWing = new THREE.BoxGeometry(2.6, 0.08, 0.5), droneGun = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6).rotateX(Math.PI / 2);
const rotorGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.03, 10);
const dMat = new THREE.MeshStandardMaterial({ color: '#3d434a', metalness: 0.6, roughness: 0.4, flatShading: true });
const rMat = new THREE.MeshBasicMaterial({ color: '#cfd6da', transparent: true, opacity: 0.35 });
const glow = [0, 1].map((t) => new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAM_COLORS[t]).multiplyScalar(3) }));
const markGeo = new THREE.RingGeometry(2.4, 3.6, 24).rotateX(-Math.PI / 2);
const markMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3020').multiplyScalar(2), transparent: true, opacity: 0.8, depthWrite: false, fog: false });
const blobGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false });

export function buildJet() {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: '#5a6168', metalness: 0.6, roughness: 0.45, flatShading: true });
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, mm: THREE.Material = m) => { const me = new THREE.Mesh(geo, mm); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me; };
  add(new THREE.BoxGeometry(1.4, 1.1, 9), 0, 0, 0);
  add(new THREE.ConeGeometry(0.7, 2.2, 6).rotateX(Math.PI / 2), 0, 0, 5.6);
  add(new THREE.BoxGeometry(11, 0.18, 2.6), 0, -0.1, -0.4);
  add(new THREE.BoxGeometry(4.2, 0.14, 1.3), 0, 0.1, -4);
  add(new THREE.BoxGeometry(0.14, 1.9, 1.6), 0, 1.1, -3.9);
  const fl = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb060').multiplyScalar(3) });
  add(new THREE.ConeGeometry(0.45, 1.6, 8).rotateX(-Math.PI / 2), 0, 0, -5.2, fl);
  return g;
}

export class Streaks {
  g: Game;
  /** player's earned rewards, oldest first */
  avail: StreakId[] = [];
  spyT = [-99, -99];
  botCd = [20, 20];
  drones: ADrone[] = []; strikes: Strike[] = []; mechs: MechS[] = [];
  private jets: THREE.Group[] = []; private marks: THREE.Mesh[] = []; private blobs: THREE.Mesh[] = [];
  /** set by the player pressing Z on an airstrike: main.ts shows the map picker */
  picking = false;
  constructor(g: Game) { this.g = g; }

  dispose() {
    for (const d of this.drones) this.g.scene.remove(d.g);
    for (const s of this.strikes) { this.g.scene.remove(s.jet, s.blob); for (const m of s.marks) this.g.scene.remove(m); }
  }

  /** called from Game.kill: count the attacker's streak and hand out rewards */
  onKill(a: Unit) {
    if (a.vehicle && a.vehicle.spec.kind === 'mech') return; // mech kills don't chain more streaks
    a.ks++;
    const s = STREAKS.find((q) => q.kills === a.ks); if (!s) return;
    if (a.isPlayer) {
      this.avail.push(s.id); sfx.ready();
      this.g.events.push({ type: 'streakReady', data: s.name });
    } else if (this.botCd[a.team] <= 0) {
      const id = s.id;
      if (this.activate(a, id)) this.botCd[a.team] = BOT_CD;
    }
  }

  /** the player pressed Z: use the best waiting reward */
  usePlayer() {
    const u = this.g.player; if (!u.alive || !this.avail.length) { sfx.dry(); return; }
    const id = this.avail[this.avail.length - 1];
    if (id === 'air') { this.picking = true; this.g.events.push({ type: 'pickstrike', data: 0 }); return; }
    if (id === 'mech' && u.vehicle) { this.g.events.push({ type: 'order', data: 'LEAVE THE VEHICLE FIRST' }); sfx.dry(); return; }
    if (this.activate(u, id)) this.avail.pop();
  }
  /** map picker result (world x/z), or null = cancelled */
  pickStrike(x: number | null, z = 0) {
    this.picking = false;
    if (x === null) return;
    const i = this.avail.lastIndexOf('air'); if (i < 0) return;
    this.avail.splice(i, 1); this.airstrike(this.g.player, x, z);
  }

  activate(u: Unit, id: StreakId, x?: number, z?: number): boolean {
    const g = this.g;
    if (id === 'spy') { this.spyT[u.team] = g.time + SPY_T; }
    else if (id === 'drone') this.launchDrone(u);
    else if (id === 'air') {
      if (x === undefined) { const c = this.botStrikeSpot(u); if (!c) return false; x = c.x; z = c.z; }
      this.airstrike(u, x, z!);
      return true;
    } else if (id === 'mech') { if (!this.dropMech(u)) return false; }
    this.announce(u, id);
    return true;
  }
  private announce(u: Unit, id: StreakId) {
    if (u.isPlayer) this.g.stats.streaks++;
    const s = streakById(id), g = this.g;
    g.feed.unshift({ killer: u.name, kTeam: u.team, victim: s.name, vTeam: u.team, rocket: false, t: 6, w: 'streak', me: u.isPlayer });
    if (g.feed.length > 5) g.feed.pop();
    if (u.team === 1) g.events.push({ type: 'enemyStreak', data: s.name });
    else if (!u.isPlayer) g.events.push({ type: 'order', data: `${u.name.toUpperCase()} CALLED IN ${s.name}` });
  }

  // ---------- attack drone ----------
  launchDrone(u: Unit) {
    let d = this.drones.find((q) => !q.alive && q.fall <= 0);
    if (!d) {
      const g = new THREE.Group(); g.add(new THREE.Mesh(droneBody, dMat)); g.add(new THREE.Mesh(droneWing, dMat));
      const gun = new THREE.Mesh(droneGun, dMat); gun.position.set(0, -0.25, 0.5); g.add(gun);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), glow[u.team]); eye.position.set(0, 0, 0.71); g.add(eye);
      const rot: THREE.Object3D[] = []; for (const sx of [-1.2, 1.2]) { const r = new THREE.Mesh(rotorGeo, rMat); r.position.set(sx, 0.15, 0); g.add(r); rot.push(r); }
      g.traverse((o) => { o.castShadow = true; });
      d = { g, owner: u, team: u.team, t: 0, hp: 0, alive: false, a: 0, fireT: 0, rot, fall: 0, vy: 0 }; this.drones.push(d);
    }
    (d.g.children[3] as THREE.Mesh).material = glow[u.team];
    d.owner = u; d.team = u.team; d.t = DRONE_T; d.hp = DRONE_HP; d.alive = true; d.a = Math.random() * 6.28; d.fireT = 1; d.fall = 0; d.vy = 0;
    d.g.position.set(u.pos.x, u.pos.y + 4, u.pos.z); d.g.rotation.set(0, 0, 0); this.g.scene.add(d.g);
  }
  /** ray vs attack drones (sphere); returns distance or Infinity */
  rayDrone(o: THREE.Vector3, dir: THREE.Vector3, max: number, ignoreTeam: number): { d: ADrone | null; t: number } {
    let best: ADrone | null = null, bt = max;
    for (const d of this.drones) {
      if (!d.alive || d.team === ignoreTeam) continue;
      const p = d.g.position; const cx = p.x - o.x, cy = p.y - o.y, cz = p.z - o.z;
      const tc = cx * dir.x + cy * dir.y + cz * dir.z; if (tc < 0 || tc > bt) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tc * tc; if (d2 > 1.3 * 1.3) continue;
      bt = tc - Math.sqrt(1.69 - d2); best = d;
    }
    return { d: best, t: bt };
  }
  hitDrone(d: ADrone, dmg: number, a: Unit) {
    if (!d.alive) return;
    d.hp -= dmg; if (a.isPlayer) this.g.hitMarker = 1;
    if (d.hp <= 0) {
      d.alive = false; d.fall = 4; d.vy = 2;
      this.g.fx.explosion(tv.copy(d.g.position), 2.5, 'rocket'); sfx.boom(this.g.player.pos.distanceTo(d.g.position), d.g.position);
      if (a.isPlayer) { this.g.events.push({ type: 'vkill', data: 'ATTACK DRONE' }); this.g.xp(150, 'DRONE DOWN'); }
    }
  }

  // ---------- airstrike ----------
  /** bots: aim at the biggest clump of enemies near a front */
  botStrikeSpot(u: Unit) {
    let best: Unit | null = null, bn = 2;
    for (const e of this.g.units) {
      if (!e.alive || e.team === u.team || e.vehicle) continue;
      let n = 0; for (const o of this.g.units) if (o.alive && o.team === e.team && Math.abs(o.pos.x - e.pos.x) < 14 && Math.abs(o.pos.z - e.pos.z) < 14) n++;
      // don't bomb your own robots
      for (const o of this.g.units) if (o.alive && o.team === u.team && Math.abs(o.pos.x - e.pos.x) < 10 && Math.abs(o.pos.z - e.pos.z) < 10) n -= 3;
      if (n > bn) { bn = n; best = e; }
    }
    return best ? { x: best.pos.x, z: best.pos.z } : null;
  }
  airstrike(u: Unit, x: number, z: number) {
    const g = this.g;
    // the jet comes in from the owner's base side, bombs along the flight line
    const bx = BASES[u.team].x, bz = BASES[u.team].z; let dx = x - bx, dz = z - bz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let jet = this.jets.pop(); if (!jet) jet = buildJet();
    let blob = this.blobs.pop(); if (!blob) blob = new THREE.Mesh(blobGeo, blobMat);
    blob.scale.set(5, 1, 4); g.scene.add(jet, blob); jet.visible = false; blob.visible = false;
    const marks: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      let m = this.marks.pop(); if (!m) { m = new THREE.Mesh(markGeo, markMat); m.renderOrder = 4; }
      const k = (i - 2.5) * 7; const mx = x + dx * k, mz = z + dz * k; m.position.set(mx, Math.max(height(mx, mz), WATER) + 0.25, mz); g.scene.add(m); marks.push(m);
    }
    this.strikes.push({ team: u.team, owner: u, t: 0, x, z, dx, dz, dropped: 0, marks, jet, blob, sound: false });
    this.announce(u, 'air');
    if (u.team === 0 || Math.hypot(g.player.pos.x - x, g.player.pos.z - z) < 70) sfx.siren();
  }

  // ---------- mech ----------
  dropMech(u: Unit) {
    const g = this.g;
    // land a few metres in front of the owner on open ground
    let x = u.pos.x + Math.sin(u.yaw) * 7, z = u.pos.z + Math.cos(u.yaw) * 7;
    if (height(x, z) < WATER + 1) { x = u.pos.x; z = u.pos.z; }
    const lim = MAP * 0.9; x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
    const v = g.makeVehicle(1000 + Math.floor(g.time * 10), 'mech', u.team, x, z, u.yaw);
    v.pos.y = height(x, z) + 70; v.vy = -30; v.root.position.copy(v.pos);
    v.claimedBy = u; v.respawnT = 1e9;
    g.vehicles.push(v);
    this.mechs.push({ v, owner: u, t: MECH_T, land: 1, salvoCd: 0, salvoN: 0, salvoT: 0, stompCd: 0, step: 0, side: 1, gone: 0, aim: new THREE.Vector3() });
    if (u.isPlayer) g.events.push({ type: 'order', data: 'TITAN MECH INBOUND' });
    return true;
  }
  mechOf(v: Vehicle | null) { if (!v || v.spec.kind !== 'mech') return null; return this.mechs.find((m) => m.v === v) ?? null; }
  /** fire 6 rockets at a point (player: crosshair; bot: target) */
  salvo(m: MechS, aim: THREE.Vector3) {
    if (m.salvoCd > 0 || !m.v.alive) return false;
    m.salvoCd = SALVO_CD; m.salvoN = 6; m.salvoT = 0; m.aim.copy(aim); return true;
  }
  stomp(m: MechS) {
    if (m.stompCd > 0 || !m.v.alive || m.land > 0) return false;
    m.stompCd = STOMP_CD; const g = this.g, v = m.v, a = (v.driver as Unit) ?? m.owner;
    for (const e of g.units) if (e.alive && !e.vehicle && e.team !== v.team) { const d = Math.hypot(e.pos.x - v.pos.x, e.pos.z - v.pos.z); if (d < STOMP_R) { e.protectT = 0; g.damage(e, 95 * (1 - d / STOMP_R * 0.5), a, true, tv3.set(e.pos.x - v.pos.x, 3, e.pos.z - v.pos.z).normalize().multiplyScalar(9)); } }
    for (const o of g.vehicles) if (o !== v && o.alive && o.team !== v.team && Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < STOMP_R + 1) g.damageVehicle(o, 160, a, true);
    this.shockwave(v.pos, 1);
    return true;
  }
  private shockwave(p: THREE.Vector3, k: number) {
    const g = this.g;
    for (let i = 0; i < 18; i++) { const an = i * 0.349; g.fx.dust(tv.set(p.x + Math.cos(an) * 1.5, p.y + 0.3, p.z + Math.sin(an) * 1.5), Math.cos(an) * 9 * k, 0.8, Math.sin(an) * 9 * k, 2.2); }
    const dist = g.player.pos.distanceTo(p);
    if (!g.fx.reduceMotion && dist < 40) g.fx.shake = Math.min(1.4, g.fx.shake + (1 - dist / 40) * 1.2 * k);
    sfx.boom(dist + 10, p);
  }

  update(dt: number) {
    const g = this.g;
    this.botCd[0] -= dt; this.botCd[1] -= dt;
    // ---- attack drones
    for (const d of this.drones) {
      const p = d.g.position;
      if (!d.alive) {
        if (d.fall > 0) { // shot down: spin and fall, then a small boom
          d.fall -= dt; d.vy -= 18 * dt; p.y += d.vy * dt; d.g.rotation.y += dt * 9; d.g.rotation.z += dt * 2;
          if (Math.random() < dt * 30) g.fx.smoke(p, 0.6);
          const gh = height(p.x, p.z);
          if (p.y <= gh + 0.3 || d.fall <= 0) { d.fall = 0; g.fx.explosion(tv.set(p.x, Math.max(gh, p.y) + 0.3, p.z), 3, 'rocket'); g.scene.remove(d.g); }
        }
        continue;
      }
      d.t -= dt;
      if (d.t <= 0 || !d.owner) { d.alive = false; d.fall = 3; d.vy = 6; continue; }
      const o = d.owner, c = o.alive ? o.pos : p;
      d.a += dt * 0.6;
      tv.set(c.x + Math.cos(d.a) * 10, Math.max(height(c.x, c.z), WATER) + 13, c.z + Math.sin(d.a) * 10);
      p.lerp(tv, Math.min(1, dt * 1.5));
      for (const r of d.rot) r.rotation.y += dt * 45;
      // shoot the nearest visible enemy inside 40 m
      d.fireT -= dt;
      if (d.fireT <= 0) {
        d.fireT = 0.16;
        let best: Unit | null = null, bd = DRONE_R;
        for (const e of g.units) { if (!e.alive || e.team === d.team) continue; const dd = Math.hypot(e.pos.x - p.x, e.pos.z - p.z); if (dd < bd && lineOfSight(p.x, p.y - 0.4, p.z, e.pos.x, e.pos.y + 1.3, e.pos.z)) { bd = dd; best = e; } }
        if (best) {
          d.g.rotation.y = Math.atan2(best.pos.x - p.x, best.pos.z - p.z);
          tv2.set(best.pos.x + (Math.random() - 0.5) * 0.8, best.pos.y + 1.2 + (Math.random() - 0.5), best.pos.z + (Math.random() - 0.5) * 0.8);
          if (best.vehicle) g.damageVehicle(best.vehicle, 14, d.owner, false);
          else if (Math.random() < 0.55) g.damage(best, best.isPlayer && !g.autopilot ? 6 : 10, d.owner);
          tv.set(p.x, p.y - 0.3, p.z); g.fx.tracer(tv, tv2, d.team, 'smg'); g.fx.flash(tv, 'mg', tv3.subVectors(tv2, tv).normalize(), false);
          if (Math.random() < 0.4) sfx.shoot(g.player.pos.distanceTo(p), 'smg', p);
        }
      }
      // enemy bots nearby shoot back (it can be shot down)
      for (const e of g.units) {
        if (!e.alive || e.isPlayer || e.team === d.team || e.vehicle) continue;
        if (Math.abs(e.pos.x - p.x) > 35 || Math.abs(e.pos.z - p.z) > 35) continue;
        if (e.target && e.target.pos.distanceToSquared(e.pos) < 400) continue; // busy with something close
        if (Math.random() < dt * 1.2) { this.hitDrone(d, e.prim.dmg * 0.8, e); if (Math.random() < 0.5) { tv.set(e.pos.x, e.pos.y + 1.5, e.pos.z); g.fx.tracer(tv, p, e.team, 'rifle'); } if (!d.alive) break; }
      }
    }
    // ---- airstrikes: 2 s warning, then the jet passes and bombs walk along the line
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]; s.t += dt;
      const pulse = 0.55 + 0.45 * Math.sin(s.t * 14); for (const m of s.marks) m.scale.setScalar(0.85 + pulse * 0.3);
      const SPEED = 75, ALT = 42, T0 = 2;
      const along = (s.t - T0) * SPEED - 140; // jet distance past the target centre along the line
      if (s.t > T0 - 1.9) {
        const jx = s.x + s.dx * along, jz = s.z + s.dz * along, gh = Math.max(height(jx, jz), WATER);
        s.jet.visible = true; s.jet.position.set(jx, gh + ALT, jz); s.jet.rotation.set(0, Math.atan2(s.dx, s.dz), Math.sin(s.t * 1.3) * 0.08);
        s.blob.visible = true; s.blob.position.set(jx, height(jx, jz) + 0.15, jz); (s.blob.material as THREE.MeshBasicMaterial).opacity = 0.35;
        if (!s.sound && along > -110) { s.sound = true; sfx.jet(Math.max(0, g.player.pos.distanceTo(s.jet.position) - 30), s.jet.position); }
      }
      // bomb k falls when the jet is above its mark + a little, explodes ~0.5 s later
      while (s.dropped < 6 && along > (s.dropped - 2.5) * 7 - 20) {
        const m = s.marks[s.dropped]; s.dropped++;
        g.queueBoom(m.position.clone().setY(m.position.y + 0.4), s.owner, 0.45 + s.dropped * 0.04, AIRBOMB);
      }
      if (s.dropped >= 6 && along > 200) {
        g.scene.remove(s.jet, s.blob); this.jets.push(s.jet); this.blobs.push(s.blob);
        for (const m of s.marks) { g.scene.remove(m); this.marks.push(m); }
        this.strikes.splice(i, 1);
      } else if (s.dropped >= 6) for (const m of s.marks) m.visible = false;
    }
    // ---- mechs
    for (let i = this.mechs.length - 1; i >= 0; i--) {
      const m = this.mechs[i], v = m.v;
      if (!v.alive) { // wreck stays a while, then is removed
        m.gone += dt;
        if (m.gone > 14) { g.scene.remove(v.root); const k = g.vehicles.indexOf(v); if (k >= 0) g.vehicles.splice(k, 1); this.mechs.splice(i, 1); }
        continue;
      }
      if (m.land > 0) { // thrusters slow the drop, then a heavy landing
        const gh = height(v.pos.x, v.pos.z), hgt = v.pos.y - gh;
        v.vy = hgt > 25 ? -30 : Math.min(-4, -hgt * 0.9); v.pos.y += v.vy * dt; v.root.position.copy(v.pos);
        v.exhaust.getWorldPosition(tv); g.fx.fire(tv, 1.4); if (Math.random() < 0.6) g.fx.smoke(tv, 0.9);
        for (const leg of v.legs!) leg.rotation.x = leg.parent === v.root ? -0.25 : 0.5;
        if (hgt <= 0.3) {
          v.pos.y = gh; v.vy = 0; m.land = 0; this.shockwave(v.pos, 1.3);
          for (const e of g.units) if (e.alive && !e.vehicle && e.team !== v.team && Math.hypot(e.pos.x - v.pos.x, e.pos.z - v.pos.z) < 5) g.damage(e, 200, m.owner, true);
          v.claimedBy = null;
          const o = m.owner; if (o.alive && !o.vehicle) { g.enterVehicle(o, v); if (o.isPlayer) { g.camYaw = v.yaw; g.camPitch = -0.1; } }
        }
        continue;
      }
      m.t -= dt; m.salvoCd = Math.max(0, m.salvoCd - dt); m.stompCd = Math.max(0, m.stompCd - dt);
      if (m.t <= 0) { // power cell spent: self-destructs with a big blast
        const d = v.driver as Unit | null; if (d) g.exitVehicle(d);
        g.destroyVehicle(v, m.owner); g.fx.explosion(tv.copy(v.pos).setY(v.pos.y + 3), 10, 'vehicle');
        continue;
      }
      // rocket salvo: one rocket every 0.1 s from the shoulder pod
      if (m.salvoN > 0) {
        m.salvoT -= dt;
        if (m.salvoT <= 0) {
          m.salvoT = 0.1; const k = 6 - m.salvoN; m.salvoN--;
          const pod = v.pods![k]; pod.getWorldPosition(tv);
          tv2.copy(m.aim).add(tv3.set((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5)).sub(tv).normalize();
          g.launchRocket((v.driver as Unit) ?? m.owner, tv.clone(), tv2.clone(), MECH_ROCKET);
          g.fx.flash(tv, 'cannon', tv2); g.fx.smoke(tv, 0.5); sfx.rocket(tv, g.player.pos.distanceTo(tv));
        }
      }
      // walking: legs swing with speed, heavy footsteps leave prints and shake the camera
      const sp = Math.abs(v.speed); m.step += v.speed * dt * 0.55;
      const sw = Math.sin(m.step) * Math.min(1, sp / 3) * 0.55;
      const L = v.legs!; // hipL, kneeL, hipR, kneeR
      L[0].rotation.x = sw; L[1].rotation.x = Math.max(0, -sw) * 1.1 + 0.05; L[2].rotation.x = -sw; L[3].rotation.x = Math.max(0, sw) * 1.1 + 0.05;
      v.root.position.y = v.pos.y + Math.abs(Math.cos(m.step)) * 0.18 * Math.min(1, sp / 3);
      const side = Math.sign(Math.sin(m.step)) || 1;
      if (side !== m.side && sp > 0.8) {
        m.side = side; const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), ox = side * 1.15;
        const fx = v.pos.x + cy * ox, fz = v.pos.z - sy * ox;
        if (world) world.addTrack(fx, fz, v.yaw, 1.0);
        g.fx.dust(tv.set(fx, v.pos.y + 0.2, fz), 0, 1, 0, 1.6);
        const dist = g.player.pos.distanceTo(v.pos);
        if (!g.fx.reduceMotion && dist < 35) g.fx.shake = Math.min(1.2, g.fx.shake + (1 - dist / 35) * 0.35);
        sfx.step(dist * 0.6, v.pos, 3);
      }
      // bot pilots: rockets at their target, stomp when enemies are close
      const d = v.driver as Unit | null;
      if (d && !d.isPlayer) {
        if (d.target && d.target.alive && m.salvoCd <= 0 && d.target.pos.distanceTo(v.pos) < 90) this.salvo(m, d.target.pos);
        if (m.stompCd <= 0) for (const e of g.units) if (e.alive && !e.vehicle && e.team !== v.team && Math.abs(e.pos.x - v.pos.x) < 5 && Math.abs(e.pos.z - v.pos.z) < 5) { this.stomp(m); break; }
      }
    }
  }
}
