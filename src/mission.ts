// MISSION: the player alone through Silo 9. No teams, no flags: guards stand in every room, hold their places and do not let anyone past.
// They never go hunting. A guard who sees the player fires, changes place within a few steps of his post, keeps shooting at the wall
// the player just went behind, and throws his one grenade when the player stays there. Whoever is down stays down.
// A guard who has seen the player calls for help unless he is stopped within half a minute; those he calls come to where the player was seen.
// It is night: the lamps near by are real lights, the rest is dark (N: night vision).
// Every new part of the building is a checkpoint; a death costs a life and starts again there. The goal is the launch computer behind the rocket.
import * as THREE from 'three';
import type { Game, Unit, SpawnOpt } from './game';
import { angDiff } from './game';
import { botGun, gadgetById, gk, primById, SECONDARIES } from './arms';
import { applyAtt } from './attach';
import { gunReady, loadGun, type Att } from './guns';
import { attachKit, maxHp } from './kits';
import { CUR } from './maps';
import { clearWalk, standNear } from './nav';
import { fits } from './solids';
import { floorAt, lampCol, lamps, lineOfSight } from './terrain';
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
const HEALTH = [45, 48, 58], HEAVY = [90, 95, 120], DAMAGE = [0.55, 0.22, 0.2];
/** a guard who suspects nothing: how far he sees (crouched and away from the lamps much less), how long he must have the player in sight
 *  before he is sure (up close, far away), and what the first hits do to him. SEE_AWAKE: once he has been alarmed */
const SEE = 19, SEE_CROUCH = 0.55, SEE_DARK = 0.7, SEE_AWAKE = 34, SURE = [0.35, 2.2], AMBUSH = 2;
/** where the player stands at the computer, and the part of the map he may use it from */
const GOAL = { x: 0, z: 65.1, r: 2.2 };
const GUNS: Record<Kind, string[]> = { g: ['ak47', 'm4', 'mp5', 'g3'], x: ['ak47', 'mp5'], s: ['m870', 'mac10', 'mp5'], m: ['lever', 'svd', 'g3'], h: ['m249', 'm870', 'ak47'] };
/** what the player carries here, whatever is picked for the battles: quiet guns, grenades and more ammunition. Sights, grips and finishes from the workshop stay on */
export const GEAR = { prim: 'mp5', sec: 'm9', gad: 'grenade' };
const QUICK = 0.5, SPARE = 1.6;
export function missionGear(att?: Record<string, Att>) {
  const quiet = (id: string, base: ReturnType<typeof primById>, o: Att['o']) => { const w = applyAtt(base, { o, ...att?.[id], m: 'sup' }); w.reload *= QUICK; w.res = Math.round((base.mag * (base.pistol ? 4 : 5)) * SPARE); return w; };
  return { prim: quiet(GEAR.prim, primById(GEAR.prim), 'dot'), sec: quiet(GEAR.sec, SECONDARIES.find((w) => w.id === GEAR.sec)!, 'dot'), gad: gadgetById(GEAR.gad), kit: 'solo' as const };
}
export const loadGear = (track = false) => Promise.all([...Object.values(GEAR), 'ammobox'].map((id) => loadGun(id, track)));
interface Post2 { x: number; y: number; z: number; yaw: number; R: number; seen: number; lx: number; ly: number; lz: number; react: number; alert: number; look: number; /** 0..1: how sure he is that someone is there, and when he last looked */ sus: number; at: number; /** seconds until he calls for help, -1 = he has not seen anyone */ call: number; called: boolean; /** on his way to where the player was seen */ run: boolean; mx: number; mz: number; moveT: number; duck: boolean }
const EYE = 1.55;
/** the alarm: seconds a guard needs to call for help (less when he has been shot), how many come (per difficulty), how many of them at once, and the pause before the next call */
export const CALL = 30, CALL_SHOT = 15; const HELP = [2, 3, 3], HELP_MAX = 6, CALL_PAUSE = 20;
/** the lamps that shine for real: how many, how far and how bright */
const LIT = 5, LAMP_R = 11, LAMP_I = 17;

export class Mission {
  /** how easy the player is to see, 1 = upright under a lamp */ shown = 1; lives: number; at = 0; /** seconds the player has held the computer */ hold = 0; near = false; total = 0; down = 0;
  private filled = -1; private queue: { p: Post; k: number }[] = []; private queueT = 0; private info = new Map<Unit, Post2>(); private used = new Set<number>(); private nadeT = 0; private denyT = 0;
  /** the guard who is about to call for help */ caller: Unit | null = null; callT = 0; private pauseT = 0; private alarmT = 0; private help: { x: number; y: number; z: number; from: [number, number, number]; kind: Kind }[] = []; private helpT = 0;
  private lights: THREE.PointLight[] = []; private on: { l: THREE.Vector3 | null; k: number }[] = [];
  private arrow: THREE.Mesh; private list: Post[][];
  constructor(private g: Game) {
    this.lives = LIVES[g.opts.difficulty] ?? 5;
    this.list = SECTIONS.map((s) => s.posts.filter((p) => p[3] !== 'x' || g.opts.difficulty === 2)); this.total = this.list.reduce((n, l) => n + l.length, 0);
    void loadGear(); for (const id of [ 'm870', 'm4', 'lever', 'm249']) void loadGun(id);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb03a').multiplyScalar(1.6), fog: false })); g.worldRoot.add(this.arrow);
    // the supply boxes of the battle maps move to their places in the building; two more like them
    while (g.crates.length < BOXES.length) { const c = g.crates[0], q = c.g.clone(true), lamp = c.lamp.clone(); (q.children[1] as THREE.Mesh).material = lamp; g.worldRoot.add(q); g.crates.push({ g: q, lamp, pi: 0, p: new THREE.Vector3() }); }
    g.crates.forEach((c, i) => { const [x, z, ry] = BOXES[i]; c.g.visible = true; c.p.set(x, 4.6, z); c.g.position.copy(c.p); c.g.rotation.y = ry * Math.PI / 180; c.lamp.color.set('#7fe07a').multiplyScalar(1.6); });
    for (let i = 0; i < LIT; i++) { const l = new THREE.PointLight('#ffd9a0', 0, LAMP_R, 1.5); g.worldRoot.add(l); this.lights.push(l); this.on.push({ l: null, k: 0 }); }
    this.fill(1);
  }
  get section() { return SECTIONS[this.at]; }
  get left() { return this.total - this.down; }
  /** where the marker points: the next way on, or the computer */
  get next(): [number, number] { return this.section.way; }
  spawnSpot(): [number, number, number] { const [x, z] = this.section.start; return standNear(x, z, 4.6); }
  spawnOptions(): SpawnOpt[] { const [x, z] = this.section.start; return [{ key: -1, x, z, yaw: 0, label: this.section.name, ok: true, why: '', squad: false }]; }
  /** the player is down (or changes loadout, which counts the same) */
  lose() { this.hold = 0; this.lives--; for (const s of this.info.values()) { s.alert = 0; s.seen = -99; s.call = -1; s.sus = 0; } if (this.lives <= 0) this.g.endGame(1); }
  /** how sure the surest guard is (the bar on the screen), 0 once he is */
  get noticed() { let k = 0; if (this.g.player.alive) for (const [u, s] of this.info) if (u.alive && !u.target && s.sus > k) k = s.sus; return k; }
  /** caught off his guard */
  ambush(v: Unit) { const s = this.info.get(v); return s && !v.target && s.alert < this.g.time ? AMBUSH : 1; }
  onKill(v: Unit) { if (!this.info.delete(v)) return; this.down++; v.respawnT = 1e9; if (this.left === 0) this.g.events.push({ type: 'order', data: 'ALL GUARDS ARE DOWN' }); }

  /** guards up to and including this section take their places, a few at a time */
  private fill(to: number) { for (; this.filled < Math.min(to, SECTIONS.length - 1);) { this.filled++; this.list[this.filled].forEach((p, k) => this.queue.push({ p, k })); } }
  private post({ p, k }: { p: Post; k: number }) {
    const g = this.g, [px, pz, deg, kind = 'g', up = 0] = p, u = g.newGuard(), D = g.opts.difficulty;
    g.spawn(u); const [x, y, z] = standNear(px, pz, 4.6 + up * CUR.rooms![2] - up * 0.1), yaw = deg * Math.PI / 180;
    u.pos.set(x, y, z); u.model.root.position.copy(u.pos); u.yaw = yaw; u.protectT = 0; u.kit = kind === 'h' ? 'heavy' : 'assault'; attachKit(u);
    const ids = GUNS[kind], id = ids[k % ids.length]; u.prim = gunReady(id) ? primById(id) ?? u.prim : botGun(gunReady); u.mag = u.prim.mag; setGun(u.model, gk(u.prim));
    u.hp = u.hpMax = kind === 'h' ? HEAVY[D] : HEALTH[D]; u.dmgMul = DAMAGE[D]; u.shieldT = 0; u.nades = D === 0 ? 0 : 1; u.fireT = 0.3;
    this.info.set(u, { x, y, z, yaw, R: kind === 'm' ? 5.5 : 3.6, seen: -99, lx: x, ly: y, lz: z, react: 0, alert: 0, look: yaw, sus: 0, at: 0, call: -1, called: false, run: false, mx: x, mz: z, moveT: 0, duck: false });
  }
  /** the call went out: a few more come in through the nearest door the player does not see and go to where he was seen last */
  private callHelp(s: Post2) {
    const g = this.g, P = g.player.pos, room = HELP_MAX - this.help.length - [...this.info.values()].filter((q) => q.called && q.run).length, n = Math.min(HELP[g.opts.difficulty] ?? 3, room);
    s.called = true; this.pauseT = g.time + CALL_PAUSE; for (const q of this.info.values()) q.call = -1; if (n <= 0) return;
    const doors = SECTIONS.slice(Math.max(0, this.at - 1), this.at + 3).flatMap((q) => [q.start, q.way]).map(([x, z]) => standNear(x, z, 4.6)).map((p) => ({ p, d: Math.hypot(p[0] - P.x, p[2] - P.z), seen: lineOfSight(P.x, P.y + 1.6, P.z, p[0], p[1] + 1.2, p[2]) }))
      .sort((a, b) => (a.seen ? 100 : 0) + (a.d < 12 ? 60 : 0) + a.d - (b.seen ? 100 : 0) - (b.d < 12 ? 60 : 0) - b.d);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.random(), r = 1.5 + Math.random() * 2, [x, y, z] = standNear(s.lx + Math.cos(a) * r, s.lz + Math.sin(a) * r, s.ly); this.help.push({ x, y, z, from: doors[0].p as [number, number, number], kind: i === 1 ? 's' : 'g' }); }
    this.total += n; this.helpT = 1.5; this.alarmT = 9; sfx.alarm(); g.events.push({ type: 'order', data: 'REINFORCEMENTS CALLED IN' });
  }
  private helper(h: Mission['help'][number]) {
    const [x, , z] = h.from; this.post({ p: [x, z, 0, h.kind], k: Math.floor(Math.random() * 3) }); const u = [...this.info.keys()].pop()!, s = this.info.get(u)!, t = this.g.time;
    s.x = h.x; s.y = h.y; s.z = h.z; s.run = s.called = true; s.alert = t + 40; s.look = Math.atan2(h.x - x, h.z - z); u.yaw = s.look;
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
    if (t - u.lastHurt < 0.1 && u.alive) { if (s.alert < t) s.look = to; s.alert = t + 6; if (!s.called && t > this.pauseT && (s.call < 0 || s.call > CALL_SHOT)) s.call = CALL_SHOT; }
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.12 + Math.random() * 0.1; const awake = s.alert > t || !!u.target;
      const far = awake ? SEE_AWAKE : SEE * this.shown;
      const sight = P.alive && P.protectT <= 0 && d < far && Math.abs(P.pos.y - u.pos.y) < 9 && (d < (awake ? 3.5 : 1.8) || Math.abs(angDiff(u.yaw, to)) < (awake ? 1.9 : 1)) && lineOfSight(u.pos.x, u.pos.y + EYE, u.pos.z, P.pos.x, P.pos.y + 1.3 - 0.5 * P.crouch, P.pos.z);
      // he is not sure at once: the longer and the closer, the surer. He turns to what he thinks he saw
      const gap = Math.min(0.4, t - s.at); s.at = t; if (awake) s.sus = 0; else s.sus = sight ? Math.min(1, s.sus + gap / (SURE[0] + (SURE[1] - SURE[0]) * (d / far))) : Math.max(0, s.sus - gap * 0.35);
      if (sight && s.sus > 0.35) { s.lx = P.pos.x; s.lz = P.pos.z; }
      const seen = sight && (awake || s.sus >= 1);
      if (seen) {
        if (!u.target || t - s.seen > 1.2) { u.aimErr = 1; s.react = ([0.8, 0.65, 0.45][D] ?? 0.5) * (awake ? 0.7 : 1) + Math.random() * 0.3; s.moveT = 0.6 + Math.random(); // he calls it out: whoever stands close turns the same way
          for (const [o, q] of this.info) if (o !== u && o.alive && !o.target && o.pos.distanceToSquared(u.pos) < 100) { q.alert = t + 5; q.look = Math.atan2(P.pos.x - o.pos.x, P.pos.z - o.pos.z); } }
        if (s.call < 0 && !s.called && t > this.pauseT) s.call = CALL;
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
    const want = u.target ? Math.atan2(s.lx - u.pos.x, s.lz - u.pos.z) : s.alert > t ? s.look : s.sus > 0.35 ? Math.atan2(s.lx - u.pos.x, s.lz - u.pos.z) : s.yaw + Math.sin(t * 0.45 + s.x * 3) * 0.5, turnBy = angDiff(u.yaw, want), max = dt * (u.target ? 7 : s.alert > t ? 4.5 : 1.6);
    u.yaw += Math.max(-max, Math.min(max, turnBy)); u.pitch = u.target ? Math.atan2(s.ly - u.pos.y, Math.max(1, d)) : u.pitch * 0.9;
    // where to stand: a few steps from the post, never further
    s.moveT -= dt;
    if (s.moveT <= 0) {
      if (u.target || s.alert > t) { const hide = u.reloadT > 0.5 || t - u.lastHurt < 1.2 || Math.random() < 0.35; this.place(u, s, hide); s.moveT = hide ? 1 + Math.random() * 1.2 : 1.6 + Math.random() * 2.2; s.duck = Math.random() < 0.3; }
      else { s.mx = s.x; s.mz = s.z; s.moveT = 1; s.duck = false; }
    }
    if (s.run) { // called in: straight to where the player was seen, until he sees him or is there
      if (u.target || u.noPath || Math.hypot(s.x - u.pos.x, s.z - u.pos.z) < 1.4) { s.run = false; if (u.target || u.noPath) { s.x = u.pos.x; s.y = u.pos.y; s.z = u.pos.z; } s.mx = u.pos.x; s.mz = u.pos.z; }
      else { s.mx = s.x; s.mz = s.z; s.moveT = 1; s.duck = false; s.alert = t + 6; if (!u.target) s.look = Math.atan2(u.vel.x, u.vel.z); }
    }
    const mx = s.mx - u.pos.x, mz = s.mz - u.pos.z, ml = Math.hypot(mx, mz); let wx = 0, wz = 0;
    if (ml > 0.35) [wx, wz] = g.steerTo(u, s.mx, s.mz, s.y);
    u.crouch += ((s.duck && ml <= 0.35 && u.target ? 1 : 0) - u.crouch) * Math.min(1, dt * 8);
    g.moveUnit(u, wx, wz, s.run ? 5.6 : u.target ? 3.6 : 3, dt, false);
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
    this.shine(dt);
    this.helpT -= dt; if (this.help.length && this.helpT <= 0) { this.helpT = 0.7; this.helper(this.help.shift()!); }
    { let near = 99; for (const l of lamps) if (l.y > P.pos.y) near = Math.min(near, Math.hypot(l.x - P.pos.x, l.z - P.pos.z)); this.shown = (1 - (1 - SEE_CROUCH) * P.crouch) * (SEE_DARK + (1 - SEE_DARK) * Math.max(0, Math.min(1, (6.5 - near) / 3))); }
    // whoever saw the player is on the radio: half a minute to stop him
    this.caller = null; this.callT = CALL; if (P.alive) for (const [u, s] of this.info) { if (s.call < 0 || !u.alive) continue; s.call -= dt; if (s.call <= 0) { this.callHelp(s); this.caller = null; break; } if (s.call < this.callT) { this.callT = s.call; this.caller = u; } }
    if (this.caller) this.caller.markT = g.time + 0.2;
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
  /** the lamps nearest to the player are real lights; each fades out before it moves on to another lamp. Red and pulsing while help is on its way */
  shine(dt: number) {
    const c = this.g.camera.position, want = lamps.map((l) => ({ l, d: l.distanceToSquared(c) })).sort((a, b) => a.d - b.d).slice(0, LIT).map((q) => q.l), t = this.g.time;
    this.alarmT = Math.max(0, this.alarmT - dt); const red = Math.min(1, this.alarmT), beat = 0.55 + 0.45 * Math.sin(t * 6);
    lampCol.value.setRGB(1, 0.66 - 0.52 * red, 0.3 - 0.22 * red);
    const free = want.filter((l) => !this.on.some((o) => o.l === l));
    this.on.forEach((o, i) => {
      const L = this.lights[i], stay = !!o.l && want.includes(o.l); o.k = Math.max(0, Math.min(1, o.k + (stay ? dt : -dt) * 4));
      if (!stay && o.k <= 0) { o.l = free.shift() ?? null; if (o.l) { L.position.copy(o.l).y -= 0.25; L.distance = Math.max(LAMP_R, (o.l.y - 4.6) * 2.8); } }
      L.intensity = LAMP_I * o.k * Math.max(1, (L.position.y - 4.6) / 3.2) * (red > 0 ? 1 - red + red * beat : 1); L.color.setRGB(1, 0.78 - 0.62 * red, 0.52 - 0.42 * red);
    });
  }
  /** the test player's way: through every section to the computer */
  goal(u: Unit) { const [x, z] = this.next, last = this.at === SECTIONS.length - 1, p = standNear(x, last ? z : z + 3.2, 4.6); u.goal.set(p[0], p[1], p[2]); u.goalPoint = 2; u.navT = 0; u.wpOn = false; u.flank = 0; }
  dispose() { lampCol.value.setRGB(1, 0.66, 0.3); this.arrow.geometry.dispose(); (this.arrow.material as THREE.Material).dispose(); }
}
