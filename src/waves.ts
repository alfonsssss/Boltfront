// VÅGOR (waves): the player + 7 bots defend one flag and the command post beside it against waves of Ember robots.
// Wave n = 6 + 3n robots. Fast scrap robots from wave 3, shield robots from 6, vehicles from 8, a boss mech every 5th wave.
// 20 s shop between waves (scrap from kills): damage, magazine, armor, ability cooldown, extra bots, core repair, turrets.
import * as THREE from 'three';
import { rimMaterial } from './style3d';
import type { Game, Unit, Weapon } from './game';
import type { Vehicle } from './vehicles';
import { fits } from './solids';
import { floorAt, height, lineOfSight, obstacles, pointY, POINTS, WATER, MAP } from './terrain';
import { CUR, waveFlag } from './maps';
import { modules, surfaceMaterial } from './kit';
import { standNear, walkableTo } from './nav';
import { TEAM_COLORS } from './robot';
import { sfx } from './audio';

export type ShopId = 'dmg' | 'mag' | 'hp' | 'cd' | 'bot' | 'core' | 'turret';
export const SHOP: { id: ShopId; name: string; desc: string; base: number; step: number; max: number }[] = [
  { id: 'dmg', name: 'DAMAGE', desc: '+15 % weapon damage', base: 120, step: 80, max: 6 },
  { id: 'mag', name: 'MAGAZINE', desc: '+25 % magazine size', base: 90, step: 60, max: 4 },
  { id: 'hp', name: 'HEALTH', desc: '+25 max health', base: 100, step: 70, max: 4 },
  { id: 'cd', name: 'COOLDOWN', desc: '-15 % ability cooldown', base: 90, step: 60, max: 4 },
  { id: 'bot', name: 'EXTRA BOT', desc: 'Another defender joins', base: 150, step: 100, max: 5 },
  { id: 'core', name: 'CORE REPAIR', desc: '+35 % core health', base: 80, step: 0, max: 99 },
  { id: 'turret', name: 'TURRET', desc: 'Auto-gun beside the flag', base: 160, step: 120, max: 4 },
];
const CORE_MAX = 3000, BREAK_T = 20, MAX_ALIVE = 26;
let C = POINTS[2]; // the defended flag (set per battle)

/** level open ground beside the flag, wide enough for the post and its sandbags (never up on a fountain or a crate) */
function postSpot(): [number, number, number] {
  const py = pointY(waveFlag());
  for (let r = 7; r <= 16; r += 1) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + Math.PI / 4, x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r, y = floorAt(x, z, py + 1); if (y < WATER + 0.6) continue;
    let ok = Math.abs(y - height(x, z)) < 0.15 || Math.abs(y - py) < 0.3;
    for (let j = 0; ok && j < 37; j++) { const d = j === 0 ? 0 : [2.2, 3.4, 4.6][j % 3], b = Math.floor((j - 1) / 3) / 12 * Math.PI * 2, qx = x + Math.cos(b) * d, qz = z + Math.sin(b) * d; ok = Math.abs(floorAt(qx, qz, py + 2) - y) < 0.3 && fits(qx, qz, y + 0.1); }
    if (ok) return [x, y, z];
  }
  return standNear(C.x + 4, C.z + 4, py);
}

interface Turret { g: THREE.Group; head: THREE.Object3D; p: THREE.Vector3; fireT: number }

const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3();

export class Waves {
  g: Game;
  wave = 0; state: 'break' | 'fight' = 'break'; breakT = 8; coreHp = CORE_MAX; coreMax = CORE_MAX;
  scrap = 0; lv: Record<ShopId, number> = { dmg: 0, mag: 0, hp: 0, cd: 0, bot: 0, core: 0, turret: 0 };
  queue: ('n' | 'scrap' | 'shield')[] = []; spawnT = 0; left = 0; total = 0;
  prog = new Map<Unit, { d: number; t: number }>();
  turrets: Turret[] = []; vehicles: { v: Vehicle; t: number }[] = [];
  root = new THREE.Group(); core: THREE.Group; coreGlow: THREE.MeshBasicMaterial; hitT = 0; private basePrim: Weapon | null = null;
  constructor(g: Game) {
    this.g = g; g.scene.add(this.root); C = POINTS[waveFlag()];
    this.core = this.buildPost();
    this.coreGlow = (this.core.userData.glow as THREE.MeshBasicMaterial);
  }
  dispose() { this.g.scene.remove(this.root); for (const o of this.added) { const k = obstacles.indexOf(o); if (k >= 0) obstacles.splice(k, 1); } }

  /** the command post that must survive: a field generator with a radio mast and a light in the team colour */
  private added: any[] = [];
  private buildPost() {
    const [x, y, z] = postSpot(), mat = surfaceMaterial();
    const core = new THREE.Group(); core.position.set(x, y, z);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAM_COLORS[0]).multiplyScalar(2.5) });
    for (const [id, px, pz, ry] of [['gen', 0, 0, 0.3], ['sandring', 0, 2.6, 0], ['sandring', 0, -2.6, Math.PI]] as [string, number, number, number][]) { const m = new THREE.Mesh(modules[id].hi, mat); m.position.set(px, 0, pz); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; core.add(m); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 5.2, 8), rimMaterial(0.2, { vertexColors: false, color: '#4a4d48', key: 'wpole' })); pole.position.y = 2.9; pole.castShadow = true; core.add(pole);
    const orb = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 10), glow); orb.position.y = 5.6; core.add(orb); core.userData.orb = orb; core.userData.glow = glow;
    this.root.add(core);
    const o = { x, z, r: 1.5, top: y + 2 }; obstacles.push(o as any); this.added.push(o);
    return core;
  }

  price(id: ShopId) { const s = SHOP.find((q) => q.id === id)!; return s.base + s.step * this.lv[id]; }
  canBuy(id: ShopId) { const s = SHOP.find((q) => q.id === id)!; return this.lv[id] < s.max && this.scrap >= this.price(id) && !(id === 'core' && this.coreHp >= this.coreMax); }
  buy(id: ShopId) {
    if (!this.canBuy(id)) return false;
    this.scrap -= this.price(id); this.lv[id]++;
    const g = this.g;
    if (id === 'core') { this.coreHp = Math.min(this.coreMax, this.coreHp + this.coreMax * 0.35); this.lv.core = 0; }
    if (id === 'dmg' || id === 'mag') this.applyGun();
    if (id === 'hp') { g.player.bonusHp = this.lv.hp * 25; if (g.player.alive) g.player.hp += 25; }
    if (id === 'cd') g.player.cdMul = 1 - this.lv.cd * 0.15;
    if (id === 'bot') { const u = g.makeUnit(g.units.length, 0, false, 'Guard-' + this.lv.bot); u.role = 0; g.units.push(u); g.spawn(u); }
    if (id === 'turret') this.addTurret();
    sfx.capture(true);
    return true;
  }
  /** player's weapon with the shop multipliers */
  applyGun() {
    const g = this.g, base = g.playerPrimBase ?? g.playerPrim;
    g.playerPrimBase = base;
    g.playerPrim = { ...base, dmg: base.dmg * (1 + this.lv.dmg * 0.15), mag: Math.round(base.mag * (1 + this.lv.mag * 0.25)) };
    if (g.player.alive && !g.player.vehicle) { g.player.prim = g.playerPrim; }
  }
  private addTurret() {
    const k = this.turrets.length, a = (k / 4) * Math.PI * 2 + Math.PI / 4, R = 12;
    const [x, y, z] = standNear(C.x + Math.cos(a) * R, C.z + Math.sin(a) * R, pointY(waveFlag()));
    const dark = rimMaterial(0.3, { vertexColors: false, color: '#4b4f45', key: 'wdark2' });
    const g = new THREE.Group(); g.position.set(x, y, z);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 0.6, 8), dark); b.position.y = 0.3; g.add(b);
    const head = new THREE.Group(); head.position.y = 0.9; g.add(head);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 1.0), dark));
    for (const sx of [-0.22, 0.22]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6).rotateX(Math.PI / 2), dark); br.position.set(sx, 0, 0.9); head.add(br); }
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAM_COLORS[0]).multiplyScalar(3) })); eye.position.set(0, 0.12, 0.52); head.add(eye);
    g.traverse((o) => { o.castShadow = true; });
    this.root.add(g); this.turrets.push({ g, head, p: new THREE.Vector3(x, y + 0.9, z), fireT: 0 });
  }

  /** start the next wave: build the spawn queue */
  startWave() {
    this.wave++; this.state = 'fight';
    const n = 6 + 3 * this.wave; this.queue = [];
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      this.queue.push(this.wave >= 6 && r < 0.18 ? 'shield' : this.wave >= 3 && r < 0.45 ? 'scrap' : 'n');
    }
    this.total = n + (this.wave % 5 === 0 ? 1 : 0) + (this.wave >= 8 ? 1 : 0) + (this.wave >= 10 ? 1 : 0);
    this.spawnT = 0; this.g.events.push({ type: 'wave', data: this.wave });
    if (this.wave % 5 === 0) this.spawnBoss();
    if (this.wave >= 8) this.spawnVehicle('buggy');
    if (this.wave >= 10) this.spawnVehicle('tank');
  }
  private zone() {
    // a building: they come in where the two teams have their bases, from both ends
    if (CUR.indoor) { const [x, , z] = standNear((Math.random() - 0.5) * 14, (Math.random() < 0.5 ? -1 : 1) * (CUR.base! - Math.random() * 7), pointY(waveFlag())); return { x, z }; }
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2, r = 105 + Math.random() * 25;
      const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
      if (Math.abs(x) < MAP * 0.92 && Math.abs(z) < MAP * 0.92 && height(x, z) > WATER + 1.2 && walkableTo(waveFlag(), x, z)) return { x, z };
    }
    return { x: 0, z: 125 };
  }
  private enemy(): Unit {
    const g = this.g;
    let u = g.units.find((q) => q.team === 1 && q.wave && !q.alive && q.respawnT > -1e8 && !q.vehicle);
    if (!u) { u = g.makeUnit(g.units.length, 1, false, 'Scrap-' + g.units.length); u.wave = true; g.units.push(u); }
    return u;
  }
  private place(u: Unit) {
    const p = this.zone(); { const [x, y, z] = standNear(p.x, p.z, CUR.indoor ? pointY(waveFlag()) : undefined); u.pos.set(x, y, z); } u.yaw = Math.atan2(C.x - p.x, C.z - p.z); u.protectT = 1;
    u.model.root.position.copy(u.pos);
  }
  private last: Unit | null = null;
  private spawnOne(kind: 'n' | 'scrap' | 'shield') {
    const g = this.g, u = this.last = this.enemy();
    u.etype = kind; g.spawn(u); this.place(u);
    u.model.root.scale.setScalar(kind === 'scrap' ? 0.78 : kind === 'shield' ? 1.12 : 1);
    u.spd = kind === 'scrap' ? 1.55 : kind === 'shield' ? 0.85 : 1;
    const k = 1 + 0.15 * (this.wave - 1); u.dmgMul = 1 + 0.1 * (this.wave - 1);
    u.hpMax = Math.round((kind === 'scrap' ? 45 : kind === 'shield' ? 170 : 100) * k); u.hp = u.hpMax;
    if (kind === 'scrap') { u.prim = g.primById('smg'); }
    if (kind === 'shield') { u.kit = 'heavy'; u.shieldT = 5; u.shieldHp = 400; }
    u.mag = u.prim.mag; u.goalPoint = -1; this.prog.set(u, { d: 1e9, t: 0 });
  }
  private spawnBoss() {
    if (CUR.indoor) { // no room for a walker: a heavy with a shield and a lot of armour
      this.spawnOne('shield'); const u = this.last!; u.hpMax = u.hp = 700 + 90 * this.wave; u.shieldHp = 700; u.model.root.scale.setScalar(1.2);
      this.g.events.push({ type: 'enemyStreak', data: 'BOSS' }); return;
    }
    const g = this.g, u = this.enemy(); u.etype = 'n'; g.spawn(u); this.place(u); u.hpMax = 100; u.spd = 1; u.model.root.scale.setScalar(1);
    this.prog.set(u, { d: 1e9, t: 0 }); g.streaks.dropMech(u); const m = g.streaks.mechs[g.streaks.mechs.length - 1];
    m.t = 1e9; m.v.hp = 1500 + 150 * this.wave; m.v.spec = { ...m.v.spec, hp: m.v.hp, name: 'BOSS MECH' };
    g.events.push({ type: 'enemyStreak', data: 'BOSS MECH' });
  }
  private spawnVehicle(kind: 'buggy' | 'tank') {
    if (CUR.indoor) { this.spawnOne('shield'); return; }
    const g = this.g, u = this.enemy(); u.etype = 'n'; g.spawn(u); this.place(u); u.hpMax = 100; u.spd = 1; u.model.root.scale.setScalar(1);
    const v = g.makeVehicle(2000 + this.wave * 10 + (kind === 'tank' ? 1 : 0), kind, 1, u.pos.x, u.pos.z, u.yaw);
    this.prog.set(u, { d: 1e9, t: 0 }); g.vehicles.push(v); g.enterVehicle(u, v); this.vehicles.push({ v, t: 0 });
  }

  /** a wave robot died: count it, pay scrap */
  onKill(victim: Unit, attacker: Unit) {
    if (victim.team === 1 && victim.wave) { this.left = Math.max(0, this.left - 1); if (attacker.isPlayer || attacker.team === 0) this.scrap += victim.etype === 'shield' ? 25 : victim.etype === 'scrap' ? 8 : 12; victim.respawnT = 1e9; }
  }
  enemiesAlive() { let n = 0; for (const u of this.g.units) if (u.team === 1 && u.alive) n++; return n; }

  update(dt: number) {
    const g = this.g;
    // core: enemies inside the walls damage it
    let dps = 0;
    for (const u of g.units) {
      if (!u.alive || u.team !== 1) continue;
      const d = Math.hypot(u.pos.x - this.core.position.x, u.pos.z - this.core.position.z);
      if (CUR.indoor && Math.abs(u.pos.y - this.core.position.y) > 2.5) continue; // another floor
      if (d < (u.vehicle ? 22 : CUR.indoor ? 6 : 10)) dps += u.vehicle ? (u.vehicle.spec.kind === 'mech' ? 60 : 30) : u.etype === 'scrap' ? 20 : 12;
    }
    if (dps > 0) {
      this.coreHp -= dps * dt; this.hitT -= dt;
      if (this.hitT <= 0) { this.hitT = 0.15; tv.copy(this.core.position).setY(this.core.position.y + 2 + Math.random() * 3); g.fx.spark(tv, 6, g.teamCol[1], 5); }
    }
    const orb = this.core.userData.orb as THREE.Mesh; orb.rotation.y += dt * 1.5;
    this.coreGlow.color.set(TEAM_COLORS[0]).multiplyScalar(1 + 1.6 * Math.max(0, this.coreHp / this.coreMax) + (dps > 0 ? Math.sin(g.time * 20) * 0.6 : 0));
    if (this.coreHp <= 0 && !g.over) { this.coreHp = 0; g.fx.explosion(tv.copy(this.core.position).setY(this.core.position.y + 3), 10, 'vehicle'); g.endGame(1); return; }
    // stragglers: a wave robot that hasn't got 5 m closer to the fort in 30 s is put back at a fresh spawn
    for (const [u, pr] of this.prog) {
      if (!u.alive) continue;
      const d = Math.hypot(u.pos.x - C.x, u.pos.z - C.z); pr.t += dt;
      if (d < pr.d - 5 || d < (CUR.indoor ? 14 : 30)) { pr.d = d; pr.t = 0; }
      else if (pr.t > 30) {
        if (u.vehicle) { const v = u.vehicle, z = this.zone(); v.pos.set(z.x, height(z.x, z.z), z.z); v.yaw = Math.atan2(C.x - z.x, C.z - z.z); v.speed = 0; u.pos.copy(v.pos); }
        else this.place(u);
        u.goalPoint = -1; pr.d = 1e9; pr.t = 0;
      }
    }
    // turrets
    for (const t of this.turrets) {
      t.fireT -= dt; if (t.fireT > 0) continue; t.fireT = 0.2;
      let best: Unit | null = null, bd = 48;
      for (const e of g.units) { if (!e.alive || e.team !== 1) continue; const d = Math.hypot(e.pos.x - t.p.x, e.pos.z - t.p.z); if (d < bd && lineOfSight(t.p.x, t.p.y, t.p.z, e.pos.x, e.pos.y + 1.2, e.pos.z)) { bd = d; best = e; } }
      if (!best) continue;
      t.head.rotation.y = Math.atan2(best.pos.x - t.p.x, best.pos.z - t.p.z);
      tv2.set(best.pos.x, best.pos.y + 1.2, best.pos.z);
      if (best.vehicle) g.damageVehicle(best.vehicle, 18, g.player, false); else if (Math.random() < 0.7) g.damage(best, 13, g.player);
      tv.copy(t.p); g.fx.tracer(tv, tv2, 0, 'rifle');
    }
    // wave vehicles: remove wrecks
    for (let i = this.vehicles.length - 1; i >= 0; i--) { const w = this.vehicles[i]; if (!w.v.alive) { w.t += dt; if (w.t > 10) { g.scene.remove(w.v.root); const k = g.vehicles.indexOf(w.v); if (k >= 0) g.vehicles.splice(k, 1); this.vehicles.splice(i, 1); } } }
    if (this.state === 'break') {
      this.breakT -= dt;
      if (this.breakT <= 0) { g.events.push({ type: 'shopClose', data: 0 }); this.startWave(); }
      return;
    }
    // spawn the queue a few at a time
    this.spawnT -= dt;
    if (this.queue.length && this.spawnT <= 0 && this.enemiesAlive() < MAX_ALIVE) { this.spawnT = 0.5; this.spawnOne(this.queue.shift()!); }
    this.left = this.queue.length + this.enemiesAlive();
    if (!this.queue.length && this.enemiesAlive() === 0) {
      // wave cleared
      this.state = 'break'; this.breakT = BREAK_T; this.scrap += 40 + 10 * this.wave;
      g.xp(200 + 50 * this.wave, `WAVE ${this.wave} CLEARED`);
      g.events.push({ type: 'waveClear', data: this.wave });
      if (g.autopilot) this.autoShop();
    }
  }
  /** bots-only sims: spend scrap sensibly */
  autoShop() { for (let k = 0; k < 6; k++) for (const id of ['core', 'turret', 'bot', 'dmg', 'hp'] as ShopId[]) if (id !== 'core' || this.coreHp < this.coreMax * 0.6) this.buy(id); }
}
