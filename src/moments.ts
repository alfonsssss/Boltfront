// Moments: one or two things that happen in the middle of a Conquest battle and are worth leaving a flag for.
//   crate   a supply crate comes down under a parachute: stand by it without enemies near and your team gets 15 tickets,
//           full ammunition for whoever took it, and an artillery strike (indoors an EMP) to call in
//   convoy  an enemy supply truck with an escort drives from its base to the middle: stop it and the enemy loses 25 tickets,
//           let it through and it gains 25
//   gun     a field gun nobody owns: the team that holds it shells the enemy as long as the ammunition lasts
// A marker shows the place through walls, on the compass and on the minimap; a few bots of each team go for it.
import * as THREE from 'three';
import type { Game, Unit } from './game';
import type { Vehicle } from './vehicles';
import { BASES, POINTS, floorAt, height, pointY, WATER } from './terrain';
import { CUR } from './maps';
import { modules, surfaceMaterial } from './kit';
import { flowDir, standNear } from './nav';
import { driveVehicle } from './vehicles';
import { sfx } from './audio';

export type MomentKind = 'crate' | 'convoy' | 'gun';
export const MOMENT_NAME: Record<MomentKind, string> = { crate: 'Supply crate', convoy: 'Enemy convoy', gun: 'Field gun' };
const START: Record<MomentKind, string> = { crate: 'A supply crate is coming down. Get to it first', convoy: 'Enemy supply truck on the road. Stop it', gun: 'Field gun left behind. Take it and it shells the enemy' };
const TICKETS = { crate: 15, convoy: 25 }, R = 4.5, TAKE = 3, GUN_CD = 13, GUN_SHOTS = 4, LIFE = 75;
const tv = new THREE.Vector3(), AMBER = '#ffc04a';

function iconTex(kind: MomentKind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.translate(64, 64);
  g.save(); g.rotate(Math.PI / 4); g.fillStyle = 'rgba(28,22,12,.72)'; g.strokeStyle = AMBER; g.lineWidth = 7; g.beginPath(); g.rect(-40, -40, 80, 80); g.fill(); g.stroke(); g.restore();
  g.fillStyle = g.strokeStyle = AMBER; g.lineWidth = 5; g.lineJoin = 'round';
  if (kind === 'crate') { g.beginPath(); g.arc(0, -8, 24, Math.PI, 0); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-23, -8); g.lineTo(-7, 12); g.moveTo(23, -8); g.lineTo(7, 12); g.stroke(); g.fillRect(-11, 11, 22, 17); }
  else if (kind === 'convoy') { g.fillRect(-28, -18, 34, 28); g.beginPath(); g.moveTo(9, -9); g.lineTo(20, -9); g.lineTo(28, 1); g.lineTo(28, 10); g.lineTo(9, 10); g.fill(); for (const x of [-18, 17]) { g.beginPath(); g.arc(x, 14, 7, 0, 7); g.fill(); } }
  else { g.lineWidth = 9; g.beginPath(); g.moveTo(-14, 6); g.lineTo(26, -18); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(-6, 8); g.lineTo(-30, 20); g.stroke(); g.beginPath(); g.arc(-4, 11, 12, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const icons = new Map<MomentKind, THREE.Texture>();
const partMat = () => surfaceMaterial({}, undefined, 'moment');

export class Moments {
  kind: MomentKind | null = null; pos = new THREE.Vector3(); t = 0; hold = 0; owner = -1; done: { kind: MomentKind; team: number }[] = [];
  /** seconds of battle when the next one starts */
  nextT: number;
  private n = 0; private last: MomentKind | null = null; private pick = 0; private shots = 0; private shotT = 0; private fall = 0; private smokeT = 0;
  private root = new THREE.Group(); private chute: THREE.Object3D | null = null; private gunG: THREE.Object3D | null = null;
  private mark = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true, fog: false }));
  truck: Vehicle | null = null; private lastHit: Unit | null = null; private escorts: Unit[] = []; private taker: Unit | null = null; private stuck = 0; private tasks: Unit[] = [];

  constructor(private g: Game) {
    g.scene.add(this.root); this.mark.renderOrder = 11; this.mark.visible = false; this.root.add(this.mark);
    this.nextT = 55 + Math.random() * 20;
  }
  dispose() { this.g.scene.remove(this.root); if (this.truck) this.g.scene.remove(this.truck.root); }

  /** place for a crate or a gun: 16-34 m from the middle, sideways, so both teams have the same way there */
  private spot(): THREE.Vector3 | null {
    const C = POINTS[2];
    for (let i = 0; i < 40; i++) {
      const s = Math.random() < 0.5 ? -1 : 1, x = CUR.indoor ? s * (3 + Math.random() * 5) : C.x + s * (16 + Math.random() * 18), z = C.z + (Math.random() - 0.5) * (CUR.indoor ? 14 : 20), y0 = CUR.indoor ? pointY(2) : height(x, z), p = standNear(x, z, y0);
      if (Math.hypot(p[0] - x, p[2] - z) > 3 || Math.abs(p[1] - y0) > 1 || p[1] < WATER + 1) continue;
      if (!CUR.indoor && floorAt(p[0], p[2], 60) > p[1] + 1.5) continue; // something overhead
      let flat = true; for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (Math.abs(floorAt(p[0] + a, p[2] + b, p[1] + 1) - p[1]) > 0.7) flat = false;
      if (flat) return tv.set(p[0], p[1], p[2]).clone();
    }
    return null;
  }

  start(kind: MomentKind) {
    const g = this.g; let p: THREE.Vector3 | null;
    if (kind === 'convoy') { if (!this.launchTruck()) return false; p = this.truck!.pos.clone(); } else p = this.spot();
    if (!p) return false;
    this.kind = this.last = kind; this.pos.copy(p); this.t = 0; this.hold = 0; this.owner = -1; this.pick = 0; this.n++; this.taker = null; this.shots = GUN_SHOTS; this.shotT = 4; this.fall = 0;
    if (kind !== 'convoy') {
      const id = kind === 'gun' ? 'howitzer' : 'dropcrate', m = new THREE.Mesh(modules[id].hi, partMat()); m.castShadow = m.receiveShadow = true; m.name = 'thing'; this.root.add(m); m.position.copy(p);
      if (kind === 'gun') { m.rotation.y = Math.random() < 0.5 ? 0 : Math.PI; this.gunG = m; }
      else if (!CUR.indoor) { this.fall = 46; m.position.y += this.fall; const c = this.chute = new THREE.Mesh(modules.chute.hi, partMat()); c.position.set(0, 1.35, 0); m.add(c); }
    }
    let tex = icons.get(kind); if (!tex) icons.set(kind, tex = iconTex(kind)); (this.mark.material as THREE.SpriteMaterial).map = tex; (this.mark.material as THREE.SpriteMaterial).needsUpdate = true; this.mark.visible = true;
    g.events.push({ type: 'moment', data: START[kind] }); sfx.radioCall(); return true;
  }

  private launchTruck() {
    const g = this.g, b = BASES[1], z = b.z + Math.sign(-b.z) * 10; if (!flowDir(2, b.x, z, true)) return false;
    const d = flowDir(2, b.x, z, true)!, v = this.truck = g.makeVehicle(2000 + this.n, 'truck', 1, b.x, z, Math.atan2(d[0], d[1])); g.vehicles.push(v); this.stuck = 0;
    const free = g.units.filter((u) => u.team === 1 && !u.vehicle && !u.claim).sort((a, c) => Number(a.alive) - Number(c.alive)); // soldiers who are down come back with the truck
    const drv = free.shift(); if (!drv) return false; if (!drv.alive) g.spawn(drv); g.enterVehicle(drv, v);
    this.escorts = free.slice(0, 3); this.escorts.forEach((u, i) => { if (!u.alive) g.spawn(u); const [x, y, z2] = standNear(v.pos.x + (i - 1) * 3, v.pos.z + (i === 1 ? -5 : 4) * Math.sign(-b.z)); u.pos.set(x, y, z2); u.path = null; u.target = null; });
    return true;
  }

  /** the truck was hit (Game.damageVehicle) */
  onTruckHit(by: Unit) { this.lastHit = by; }

  private give(team: number, n: number) { const g = this.g; g.tickets[team] = Math.min(g.opts.tickets, g.tickets[team] + n); }
  private take(team: number, n: number) { const g = this.g; g.tickets[team] = Math.max(1, g.tickets[team] - n); }

  private finish(team: number, text: string) {
    const g = this.g, k = this.kind!; this.done.push({ kind: k, team }); this.kind = null; this.mark.visible = false; for (const u of this.tasks) u.task = null; this.tasks = []; this.escorts = [];
    g.events.push({ type: 'momentEnd', data: { text, team } }); if (team === 0) sfx.capture(true); else if (team === 1) sfx.capture(false);
    const things = this.root.children.filter((o) => o.name === 'thing'); for (const o of things) { if (k === 'gun') { o.name = 'left'; continue; } this.root.remove(o); }
    this.chute = null; this.gunG = null; this.nextT = g.time + (g.opts.long ? 90 : 75) + Math.random() * 25;
  }

  update(dt: number) {
    const g = this.g; if (g.over) { this.mark.visible = false; return; }
    if (!this.kind) {
      if (g.final || g.time < this.nextT) return;
      const pool = (CUR.indoor ? ['crate'] : ['crate', 'convoy', 'gun']).filter((k) => CUR.indoor || k !== this.last) as MomentKind[]; if (!this.start(pool[Math.floor(Math.random() * pool.length)])) this.nextT = g.time + 8;
      return;
    }
    this.t += dt; const k = this.kind;
    if (k === 'convoy') this.convoy(dt); else this.place(dt);
    if (!this.kind) return;
    // a few bots of each team
    this.pick -= dt; if (this.pick <= 0) { this.pick = 2.5; this.send(); }
    // marker
    const d = g.camera.position.distanceTo(this.pos), top = k === 'convoy' ? 5 : this.fall > 0 ? this.fall + 9 : 4.2; this.mark.position.set(this.pos.x, this.pos.y + top + Math.sin(g.time * 2) * 0.15, this.pos.z); this.mark.scale.setScalar(1.1 + d * 0.032);
  }

  private send() {
    const g = this.g; for (const u of this.tasks) u.task = null; this.tasks = [];
    if (this.kind === 'crate' && this.fall > 25) return;
    for (let team = 0; team < 2; team++) {
      const list = this.kind === 'convoy' && team === 1 ? this.escorts.filter((u) => u.alive) : g.units.filter((u) => u.alive && u.team === team && !u.isPlayer && !u.squad && !u.vehicle && !u.claim).map((u) => ({ u, d: Math.hypot(u.pos.x - this.pos.x, u.pos.z - this.pos.z) })).filter((q) => q.d < 75).sort((a, b) => a.d - b.d).slice(0, this.kind === 'convoy' ? 4 : 3).map((q) => q.u);
      for (const u of list) { const a = u.id * 2.4, r = this.kind === 'convoy' ? 6 : 2.4, [x, y, z] = standNear(this.pos.x + Math.cos(a) * r, this.pos.z + Math.sin(a) * r, this.pos.y); u.task = new THREE.Vector3(x, y, z); u.goal.copy(u.task); u.navT = 0; this.tasks.push(u); }
    }
  }

  /** crate and gun: whoever stands there alone takes it */
  private place(dt: number) {
    const g = this.g, crate = this.kind === 'crate', m = this.root.children.find((o) => o.name === 'thing')!;
    if (this.fall > 0) {
      this.fall = Math.max(0, this.fall - dt * 5.2); m.position.y = this.pos.y + this.fall; m.rotation.y += dt * 0.25; m.rotation.z = Math.sin(g.time * 1.3) * 0.05;
      if (this.fall === 0) { m.rotation.z = 0; this.chute?.removeFromParent(); this.chute = null; sfx.thud(); for (let i = 0; i < 8; i++) g.fx.dust(tv.set(this.pos.x + (Math.random() - 0.5) * 3, this.pos.y + 0.2, this.pos.z + (Math.random() - 0.5) * 3), (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, 1.4); this.t = 0; }
      return;
    }
    if (crate) { this.smokeT -= dt; if (this.smokeT <= 0) { this.smokeT = 0.16; g.fx.dust(tv.set(this.pos.x + 1.3, this.pos.y + 0.3, this.pos.z), 0.3, 2.6, 0.1, 1.1); } }
    const n = [0, 0]; let near: Unit | null = null, nd = 1e9;
    for (const u of g.units) { if (!u.alive || u.vehicle || Math.abs(u.pos.y - this.pos.y) > 2.5) continue; const d = Math.hypot(u.pos.x - this.pos.x, u.pos.z - this.pos.z); if (d > R) continue; n[u.team]++; if (d - (u.isPlayer ? 3 : 0) < nd) { nd = d - (u.isPlayer ? 3 : 0); near = u; } }
    const team = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : -1;
    if (team >= 0 && team !== this.owner) { this.hold += (dt / TAKE) * (team ? -1 : 1) * (1 + 0.35 * (n[team] - 1)); if (Math.abs(this.hold) >= 1 && Math.sign(this.hold) === (team ? -1 : 1)) { this.owner = team; this.hold = team ? -1 : 1; this.taker = near; this.won(team, near!); } }
    else if (!n[0] && !n[1] && this.owner < 0) this.hold -= Math.sign(this.hold) * Math.min(Math.abs(this.hold), dt * 0.3);
    if (!this.kind) return;
    if (!crate && this.owner >= 0) this.fire(dt);
    if (this.kind && this.t > LIFE && this.owner < 0) this.finish(-1, crate ? 'The supply crate is gone' : 'The field gun is out of reach');
  }
  private won(team: number, u: Unit) {
    const g = this.g, crate = this.kind === 'crate';
    if (u.isPlayer) g.xp(crate ? 300 : 250, crate ? 'SUPPLY CRATE' : 'FIELD GUN'); else u.caps++;
    if (!crate) { g.events.push({ type: 'momentEnd', data: { text: team === 0 ? 'The field gun is ours. It is firing' : 'They took the field gun. Take it back', team } }); if (team === 0) sfx.capture(true); return; }
    this.give(team, TICKETS.crate);
    if (u.isPlayer) { g.topUp(2); u.hp = Math.max(u.hp, 100); const s = CUR.indoor ? 'emp' : 'arty'; g.streaks.avail.push(s); g.events.push({ type: 'streakReady', data: s === 'emp' ? 'EMP BLAST' : 'ARTILLERY' }); }
    this.finish(team, team === 0 ? `Supply crate taken: ${TICKETS.crate} tickets` : 'They got the supply crate');
  }
  private fire(dt: number) {
    const g = this.g; this.shotT -= dt; if (this.shotT > 0) return;
    const u = this.taker && this.taker.team === this.owner ? this.taker : g.units.find((q) => q.team === this.owner)!, s = g.streaks.botStrikeSpot(u, 1); this.shotT = s ? GUN_CD : 3; if (!s) return;
    this.shots--; g.streaks.artillery(u, s.x, s.z);
    if (this.gunG) { const gn = this.gunG; gn.updateMatrixWorld(); const mz = tv.set(0, 3.45, 4.35).applyMatrix4(gn.matrixWorld).clone(), dir = new THREE.Vector3(Math.sin(gn.rotation.y), 0.45, Math.cos(gn.rotation.y)).normalize(); g.fx.flash(mz, 'cannon', dir, false); for (let i = 0; i < 4; i++) g.fx.smoke(mz, 1.2); g.fx.dust(tv.set(this.pos.x, this.pos.y + 0.2, this.pos.z), 0, 1, 0, 2); sfx.boom(g.player.pos.distanceTo(this.pos), this.pos); }
    if (this.shots <= 0) this.finish(-1, 'The field gun is out of shells');
  }

  private convoy(dt: number) {
    const g = this.g, v = this.truck!; this.pos.copy(v.pos);
    if (!v.alive) { this.take(1, TICKETS.convoy); if (this.lastHit?.isPlayer) g.xp(300, 'CONVOY STOPPED'); this.leave(v); this.finish(0, `Truck stopped: the enemy loses ${TICKETS.convoy} tickets`); return; }
    const C = POINTS[2], far = Math.hypot(C.x - v.pos.x, C.z - v.pos.z), f = flowDir(2, v.pos.x, v.pos.z, true, v.pos.y);
    if (far < 17 || !f || this.t > 110) { this.give(1, TICKETS.convoy); const d = v.driver as Unit | null; if (d) g.exitVehicle(d); this.leave(v); this.finish(1, `The truck got through: the enemy gains ${TICKETS.convoy} tickets`); return; }
    if ((v.empT ?? 0) > g.time) { v.speed *= Math.max(0, 1 - dt * 2); driveVehicle(v, 0, 0, dt); return; }
    // drives along the vehicle route; stops for a moment and backs off when it runs into something
    let d = Math.atan2(f[0], f[1]) - v.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    if (this.stuck < 0) { this.stuck += dt; driveVehicle(v, -1, d > 0 ? -1 : 1, dt); return; }
    driveVehicle(v, Math.abs(d) < 0.9 ? 1 : 0.4, Math.max(-1, Math.min(1, d * 2)), dt); this.stuck = Math.abs(v.speed) < 0.8 ? this.stuck + dt : 0; if (this.stuck > 1.4) this.stuck = -1.8;
  }
  /** the truck stays where it stopped (as a wreck, or unloaded) for a while, but is nobody's vehicle any more */
  private leave(v: Vehicle) { v.respawnT = 1e9; const g = this.g; setTimeout(() => { const i = g.vehicles.indexOf(v); if (i >= 0) g.vehicles.splice(i, 1); g.scene.remove(v.root); }, v.alive ? 400 : 14000); }

  /** one line for the HUD */
  line() {
    if (!this.kind) return ''; const n = MOMENT_NAME[this.kind];
    if (this.kind === 'convoy') return `${n}: ${Math.max(0, Math.round(Math.hypot(POINTS[2].x - this.pos.x, POINTS[2].z - this.pos.z) - 17))} m left to flag C`;
    if (this.fall > 0) return `${n} lands in ${Math.ceil(this.fall / 5.2)} s`;
    if (this.owner >= 0) return this.owner === 0 ? `Our field gun: ${this.shots} salvos left` : `Their field gun: ${this.shots} salvos left`;
    return this.hold > 0.02 ? `${n}: ${Math.round(this.hold * 100)}%` : `${n}: ${Math.max(0, Math.ceil(LIFE - this.t))} s`;
  }
}
