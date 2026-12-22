// MISSION: the player alone through Silo 9. No teams, no flags: guards stand in every room, hold their places and do not let anyone past.
// They never go hunting. A guard who sees the player fires, changes place within a few steps of his post, keeps shooting at the wall
// the player just went behind, and throws his one grenade when the player stays there. Whoever is down stays down.
// Every new part of the building is a checkpoint; a death costs a life and starts again there. The goal is the launch computer behind the rocket.
import * as THREE from 'three';
import type { Game, Unit, SpawnOpt } from './game';
import { angDiff } from './game';
import { botGun, gk, primById } from './arms';
import { gunReady, loadGun } from './guns';
import { attachKit, maxHp } from './kits';
import { CUR } from './maps';
import { clearWalk, standNear } from './nav';
import { fits } from './solids';
import { floorAt, lineOfSight } from './terrain';
import { setGun } from './robot';
import { input } from './input';
import { sfx } from './audio';

/** g rifleman, s shotgun (rooms), m marksman (galleries), h heavy with a shield, x only on Hard */
type Kind = 'g' | 's' | 'm' | 'h' | 'x';
/** x, z, direction he watches in degrees (180 = towards the entrance), kind, upper floor */
type Post = [number, number, number, Kind?, number?];
interface Section { name: string; z: number; start: [number, number]; way: [number, number]; posts: Post[] }
export const SECTIONS: Section[] = [
  { name: 'The yard', z: -90, start: [0, -78], way: [0, -60.5], posts: [[4.6, -65.8, 100], [-3.4, -63, 250], [10.6, -63.2, 90, 'x']] },
  { name: 'Gatehouse', z: -60, start: [-0.5, -58.5], way: [1.5, -44], posts: [[1.6, -50.6, 180], [-5.6, -50, 170, 's'], [-14.5, -48.6, 200], [-12, -54.4, 90], [16, -57.4, 270], [14.6, -46.6, 200, 's'], [5.4, -46, 200, 'x']] },
  { name: 'Cells and offices', z: -44, start: [1.5, -42.5], way: [7.5, -20], posts: [[-14.5, -30.4, 180], [-19, -34.8, 90, 's'], [-10, -28.6, 200], [-14, -24.6, 180, 'h'], [-2.6, -34.6, 180], [9.4, -34.4, 230], [17.4, -40.6, 270], [-3.4, -25, 180, 's'], [10.6, -23.4, 200], [19, -26, 240], [-18.6, -22.6, 90, 'x'], [2.4, -29.6, 200, 'x']] },
  { name: 'Depot', z: -20, start: [7.5, -18.5], way: [-10.5, 8], posts: [[9.6, -14.6, 200, 's'], [0.4, -7, 180], [-7.6, -9.4, 160], [-15, -9.2, 140, 'x'], [-18.6, -3.4, 150], [4.4, -2, 190, 'x'], [-10.4, 4, 180, 'h'], [-5, 6.4, 170, 'm', 1], [4.4, 5, 190, 'm', 1], [17, -9.6, 180], [16.4, 3, 190, 's'], [-14, 5.4, 160, 'x', 1], [20, -4, 200, 'x']] },
  { name: 'Laboratories', z: 8, start: [-10.5, 9.5], way: [1.5, 32], posts: [[-13, 14.6, 200], [-18, 18.4, 160, 's'], [-9, 25.6, 180], [-17, 27, 160], [1.4, 13, 230], [5.4, 18, 220, 'x'], [0.6, 28.4, 180, 'h'], [-3.4, 26.6, 200], [16.4, 13, 210], [18.6, 24.4, 190, 's'], [11, 28, 200], [6.6, 29.6, 200, 'x'], [12, 19, 200, 'x']] },
  { name: 'Control rooms', z: 32, start: [1.5, 33.5], way: [15.5, 42], posts: [[-5, 38, 160], [5.6, 38.2, 190], [-17, 39.6, 120], [16.4, 39.6, 220, 'h'], [18.6, 35.6, 250, 's'], [-13, 34, 120, 'x']] },
  { name: 'Launch shaft', z: 42, start: [15.5, 43.5], way: [0, 64.6], posts: [[-9, 50.4, 160], [9, 51, 170], [-9, 59, 150], [9.4, 60.6, 160], [-5.4, 65.4, 180, 'h'], [5.4, 65.4, 180, 'h'], [-15.8, 58, 140, 'm', 1], [15.8, 59, 220, 'm', 1], [-3.4, 70.4, 180, 'm', 1], [4.4, 70.4, 180, 'x', 1], [13.4, 63.6, 200, 'x']] },
];
/** boxes with bandages and ammunition: one use each */
const BOXES: [number, number, number][] = [[10.4, -58.6, 0], [-20.4, -40.2, 90], [20.4, -22, 90], [14, -10.4, 90], [-20.6, 9.4, 90], [9.4, 22, 90], [-8.6, 33.2, 0]];
export const LIVES = [8, 7, 5], HOLD = 5;
/** one against fifty: the guards take and deal less than soldiers in a battle (per difficulty) */
const HEALTH = [50, 60, 75], HEAVY = [100, 120, 160], DAMAGE = [0.38, 0.28, 0.25];
/** where the player stands at the computer, and the part of the map he may use it from */
const GOAL = { x: 0, z: 65.1, r: 2.2 };
const GUNS: Record<Kind, string[]> = { g: ['ak47', 'm4', 'mp5', 'g3'], x: ['ak47', 'mp5'], s: ['m870', 'mac10', 'mp5'], m: ['lever', 'svd', 'g3'], h: ['m249', 'm870', 'ak47'] };
interface Post2 { x: number; y: number; z: number; yaw: number; R: number; seen: number; lx: number; ly: number; lz: number; react: number; alert: number; look: number; mx: number; mz: number; moveT: number; duck: boolean }
const EYE = 1.55;

export class Mission {
  lives: number; at = 0; /** seconds the player has held the computer */ hold = 0; near = false; total = 0; down = 0;
  private filled = -1; private queue: { p: Post; k: number }[] = []; private queueT = 0; private info = new Map<Unit, Post2>(); private used = new Set<number>(); private nadeT = 0; private denyT = 0;
  private arrow: THREE.Mesh; private list: Post[][];
  constructor(private g: Game) {
    this.lives = LIVES[g.opts.difficulty] ?? 5;
    this.list = SECTIONS.map((s) => s.posts.filter((p) => p[3] !== 'x' || g.opts.difficulty === 2)); this.total = this.list.reduce((n, l) => n + l.length, 0);
    for (const id of ['mp5', 'm870', 'm4', 'lever', 'm249']) void loadGun(id);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb03a').multiplyScalar(1.6), fog: false })); g.worldRoot.add(this.arrow);
    // the supply boxes of the battle maps move to their places in the building; two more like them
    while (g.crates.length < BOXES.length) { const c = g.crates[0], q = c.g.clone(true), lamp = c.lamp.clone(); (q.children[1] as THREE.Mesh).material = lamp; g.worldRoot.add(q); g.crates.push({ g: q, lamp, pi: 0, p: new THREE.Vector3() }); }
    g.crates.forEach((c, i) => { const [x, z, ry] = BOXES[i]; c.g.visible = true; c.p.set(x, 4.6, z); c.g.position.copy(c.p); c.g.rotation.y = ry * Math.PI / 180; c.lamp.color.set('#7fe07a').multiplyScalar(1.6); });
    this.fill(1);
  }
  get section() { return SECTIONS[this.at]; }
  get left() { return this.total - this.down; }
  /** where the marker points: the next way on, or the computer */
  get next(): [number, number] { return this.section.way; }
  spawnSpot(): [number, number, number] { const [x, z] = this.section.start; return standNear(x, z, 4.6); }
  spawnOptions(): SpawnOpt[] { const [x, z] = this.section.start; return [{ key: -1, x, z, yaw: 0, label: this.section.name, ok: true, why: '', squad: false }]; }
  /** the player is down (or changes loadout, which counts the same) */
  lose() { this.hold = 0; this.lives--; for (const s of this.info.values()) { s.alert = 0; s.seen = -99; } if (this.lives <= 0) this.g.endGame(1); }
  onKill(v: Unit) { if (!this.info.delete(v)) return; this.down++; v.respawnT = 1e9; if (this.left === 0) this.g.events.push({ type: 'order', data: 'ALL GUARDS ARE DOWN' }); }

  /** guards up to and including this section take their places, a few at a time */
  private fill(to: number) { for (; this.filled < Math.min(to, SECTIONS.length - 1);) { this.filled++; this.list[this.filled].forEach((p, k) => this.queue.push({ p, k })); } }
  private post({ p, k }: { p: Post; k: number }) {
    const g = this.g, [px, pz, deg, kind = 'g', up = 0] = p, u = g.newGuard(), D = g.opts.difficulty;
    g.spawn(u); const [x, y, z] = standNear(px, pz, 4.6 + up * CUR.rooms![2] - up * 0.1), yaw = deg * Math.PI / 180;
    u.pos.set(x, y, z); u.model.root.position.copy(u.pos); u.yaw = yaw; u.protectT = 0; u.kit = kind === 'h' ? 'heavy' : 'assault'; attachKit(u);
    const ids = GUNS[kind], id = ids[k % ids.length]; u.prim = gunReady(id) ? primById(id) ?? u.prim : botGun(gunReady); u.mag = u.prim.mag; setGun(u.model, gk(u.prim));
    u.hp = u.hpMax = kind === 'h' ? HEAVY[D] : HEALTH[D]; u.dmgMul = DAMAGE[D]; u.shieldT = 0; u.nades = D === 0 ? 0 : 1; u.fireT = 0.3;
    this.info.set(u, { x, y, z, yaw, R: kind === 'm' ? 5.5 : 3.6, seen: -99, lx: x, ly: y, lz: z, react: 0, alert: 0, look: yaw, mx: x, mz: z, moveT: 0, duck: false });
  }
  /** a shot is heard through the rooms: guards near by turn to it */
  noise(p: THREE.Vector3, silent: boolean) {
    const r = silent ? 6 : 17; for (const [u, s] of this.info) { if (!u.alive || u.target) continue; const d = u.pos.distanceTo(p); if (d > r) continue; s.alert = this.g.time + 5 + Math.random() * 3; s.look = Math.atan2(p.x - u.pos.x, p.z - u.pos.z) + (Math.random() - 0.5) * d * 0.05; }
  }
  /** a place within reach of the post, in or out of the player's sight */
  private place(u: Unit, s: Post2, cover: boolean) {
    const P = this.g.player.pos;
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * (s.R - 0.8), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (Math.abs(floorAt(x, z, s.y + 0.3) - s.y) > 0.4 || !fits(x, z, s.y) || !clearWalk(u.pos.x, u.pos.z, u.pos.y, x, z)) continue;
      if (lineOfSight(x, s.y + EYE, z, P.x, P.y + 1.3, P.z) === cover) continue; s.mx = x; s.mz = z; return;
    }
    if (!cover) { s.mx = u.pos.x; s.mz = u.pos.z; }
  }
  /** one guard, every frame */
  guard(u: Unit, dt: number) {
    const g = this.g, s = this.info.get(u), P = g.player; if (!s) return; const t = g.time, D = g.opts.difficulty;
    const dx = P.pos.x - u.pos.x, dz = P.pos.z - u.pos.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz);
    if (t - u.lastHurt < 0.1 && u.alive) { if (s.alert < t) s.look = to; s.alert = t + 6; }
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.12 + Math.random() * 0.1; const awake = s.alert > t || !!u.target;
      const seen = P.alive && P.protectT <= 0 && d < 60 && Math.abs(P.pos.y - u.pos.y) < 9 && (d < 3.5 || Math.abs(angDiff(u.yaw, to)) < (awake ? 1.9 : 1.15)) && lineOfSight(u.pos.x, u.pos.y + EYE, u.pos.z, P.pos.x, P.pos.y + 1.3 - 0.5 * P.crouch, P.pos.z);
      if (seen) {
        if (!u.target || t - s.seen > 1.2) { u.aimErr = 1; s.react = ([0.8, 0.65, 0.45][D] ?? 0.5) * (awake ? 0.7 : 1) + Math.random() * 0.3; s.moveT = 0.6 + Math.random(); // he calls it out: whoever stands close turns the same way
          for (const [o, q] of this.info) if (o !== u && o.alive && !o.target && o.pos.distanceToSquared(u.pos) < 100) { q.alert = t + 5; q.look = Math.atan2(P.pos.x - o.pos.x, P.pos.z - o.pos.z); } }
        u.target = P; s.seen = t; s.lx = P.pos.x; s.ly = P.pos.y; s.lz = P.pos.z; s.alert = t + 7;
      } else if (u.target && (t - s.seen > 1.1 || !P.alive)) { u.target = null; if (t - s.seen < 3) s.look = Math.atan2(s.lx - u.pos.x, s.lz - u.pos.z); if (!P.alive) s.alert = 0; }
      // he stays where he disappeared: out with the grenade
      if (!u.target && P.alive && u.nades > 0 && this.nadeT <= t && s.seen > 0 && t - s.seen > 2.2 && t - s.seen < 7 && Math.hypot(P.pos.x - s.lx, P.pos.z - s.lz) < 3.5 && Math.hypot(s.lx - u.pos.x, s.lz - u.pos.z) > 7 && Math.hypot(s.lx - u.pos.x, s.lz - u.pos.z) < 19 && Math.random() < 0.25) {
        u.nades--; this.nadeT = t + (D === 2 ? 7 : 12); u.yaw = Math.atan2(s.lx - u.pos.x, s.lz - u.pos.z); g.toss(u, s.lx, s.lz);
      }
    }
    if (u.kit === 'heavy' && u.target && u.abilCd <= 0) g.kits.use(u);
    u.aimErr = Math.max(0, u.aimErr - dt * (D === 2 ? 1.5 : 1.1));
    const seesNow = !!u.target && t - s.seen < 0.3;
    // where to look
    const want = u.target ? Math.atan2(s.lx - u.pos.x, s.lz - u.pos.z) : s.alert > t ? s.look : s.yaw + Math.sin(t * 0.45 + s.x * 3) * 0.5, turnBy = angDiff(u.yaw, want), max = dt * (u.target ? 7 : s.alert > t ? 4.5 : 1.6);
    u.yaw += Math.max(-max, Math.min(max, turnBy)); u.pitch = u.target ? Math.atan2(s.ly - u.pos.y, Math.max(1, d)) : u.pitch * 0.9;
    // where to stand: a few steps from the post, never further
    s.moveT -= dt;
    if (s.moveT <= 0) {
      if (u.target || s.alert > t) { const hide = u.reloadT > 0.5 || t - u.lastHurt < 1.2 || Math.random() < 0.35; this.place(u, s, hide); s.moveT = hide ? 1 + Math.random() * 1.2 : 1.6 + Math.random() * 2.2; s.duck = Math.random() < 0.3; }
      else { s.mx = s.x; s.mz = s.z; s.moveT = 1; s.duck = false; }
    }
    const mx = s.mx - u.pos.x, mz = s.mz - u.pos.z, ml = Math.hypot(mx, mz); let wx = 0, wz = 0;
    if (ml > 0.35) [wx, wz] = g.steerTo(u, s.mx, s.mz, s.y);
    u.crouch += ((s.duck && ml <= 0.35 && u.target ? 1 : 0) - u.crouch) * Math.min(1, dt * 8);
    g.moveUnit(u, wx, wz, u.target ? 3.6 : 3, dt, false);
    // fire: at what he sees, and for a moment more at the wall the player went behind
    u.fireT -= dt; if (seesNow) s.react -= dt;
    if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; }
    else if (u.target && s.react <= 0 && Math.abs(turnBy) < 0.25) {
      if (u.burstPause > 0) u.burstPause -= dt;
      else if (u.fireT <= 0) { g.botFire(u, P); if (++u.burst >= 3 + Math.floor(Math.random() * 4)) { u.burst = 0; u.burstPause = ([0.9, 0.6, 0.35][D] ?? 0.6) + Math.random() * 0.6; } }
    } else if (!u.target && u.mag < u.prim.mag * 0.6) u.reloadT = u.prim.reload;
  }

  update(dt: number) {
    const g = this.g, P = g.player; if (g.over) return;
    this.queueT -= dt; if (this.queue.length && this.queueT <= 0) { this.queueT = 0.1; this.post(this.queue.shift()!); }
    // the arrow over the way on
    const [gx, gz] = this.next; this.arrow.position.set(gx, 7.6 + Math.sin(g.time * 3) * 0.1, gz); this.arrow.rotation.y = g.time * 1.6;
    if (!P.alive) return;
    // a new part of the building: checkpoint
    while (this.at < SECTIONS.length - 1 && P.pos.z > SECTIONS[this.at + 1].z + 0.6) { this.at++; this.fill(this.at + 1); P.hp = maxHp(P); g.events.push({ type: 'section', data: { n: this.at, name: this.section.name } }); sfx.ready(); }
    // supplies
    this.denyT -= dt; g.crates.forEach((c, i) => {
      if (this.used.has(i) || Math.abs(P.pos.x - c.p.x) > 1.9 || Math.abs(P.pos.z - c.p.z) > 1.9 || Math.abs(P.pos.y - c.p.y) > 1) return;
      const hurt = P.hp < 100; if (hurt) P.hp = 100; if (!g.topUp(2) && !hurt) return; this.used.add(i); c.lamp.color.set('#4a4d48'); g.events.push({ type: 'supply' }); sfx.reload();
    });
    // the launch computer
    this.near = Math.hypot(P.pos.x - GOAL.x, P.pos.z - GOAL.z) < GOAL.r && P.pos.y < 6 && !P.vehicle && !g.fpv.drone.on;
    const on = this.near && (input.keys.has('KeyF') || input.useHeld || g.autopilot);
    if (on) { const was = Math.floor(this.hold); this.hold += dt; if (Math.floor(this.hold) !== was) sfx.click(); if (this.hold >= HOLD) { sfx.capture(true); g.xp(1000, 'LAUNCH STOPPED'); g.endGame(0); } }
    else this.hold = Math.max(0, this.hold - dt * 1.5);
  }
  /** the test player's way: through every section to the computer */
  goal(u: Unit) { const [x, z] = this.next, last = this.at === SECTIONS.length - 1, p = standNear(x, last ? z : z + 3.2, 4.6); u.goal.set(p[0], p[1], p[2]); u.goalPoint = 2; u.navT = 0; u.wpOn = false; u.flank = 0; }
  dispose() { this.arrow.geometry.dispose(); (this.arrow.material as THREE.Material).dispose(); }
}
