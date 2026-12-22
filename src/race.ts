// ARMS RACE: everyone for themselves on a small area. All start with the same gun, every kill hands you the next one,
// and the first through the whole list wins. A spade kill also knocks the victim one gun back.
// The player is team 0 and all rivals team 1 (colours, aim help, minimap), but Game.foe()/side() make the rivals fight each other too.
import * as THREE from 'three';
import type { Game, Unit, Weapon } from './game';
import { gk, primById, spare } from './arms';
import { SECONDARIES } from './arms';
import { loadGun } from './guns';
import { setGun } from './soldier';
import { CUR } from './maps';
import { POINTS, lineOfSight, pointY } from './terrain';
import { standNear } from './nav';
import { sfx } from './audio';

export const RACE_GUNS = ['ak47', 'mp5', 'm870', 'm4', 'mac10', 'lever', 'm249', 'scatter', 'g3', 'svd', 'dbl', 'magnum', 'revolver', 'm1911'];
export const RACE_SIZE = 10, RACE_CAP = 300;
const gun = (i: number): Weapon => primById(RACE_GUNS[i]) ?? SECONDARIES.find((w) => w.id === RACE_GUNS[i])!;
const tv = new THREE.Vector3();

export class ArmsRace {
  step = new Map<Unit, number>(); winner: Unit | null = null;
  constructor(private g: Game) { for (const id of RACE_GUNS.slice(0, 5)) void loadGun(id); }
  at(u: Unit) { return this.step.get(u) ?? 0; }
  weapon(u: Unit) { const w = gun(Math.min(this.at(u), RACE_GUNS.length - 1)); return u.isPlayer ? this.g.tune(w) : w; }
  next(u: Unit): Weapon | null { const k = this.at(u) + 1; return k < RACE_GUNS.length ? gun(k) : null; }
  /** everyone, best first */
  table() { return [...this.g.units].sort((a, b) => this.at(b) - this.at(a) || a.deaths - b.deaths); }
  place(u: Unit) { return 1 + this.g.units.filter((o) => this.at(o) > this.at(u)).length; }

  /** put the right gun in somebody's hands, loaded */
  arm(u: Unit) {
    const g = this.g, w = this.weapon(u); void loadGun(w.id); const nx = this.next(u); if (nx) void loadGun(nx.id);
    if (u.isPlayer) { g.playerPrim = w; g.slot = 0; u.weapon = 0; g.slotMag = [w.mag, g.playerSec.mag]; g.slotRes = [spare(w), 0]; g.reserve = spare(w); }
    u.prim = w; u.mag = w.mag; u.reloadT = 0; u.rockets = 0; u.nades = 0; u.fireT = Math.max(u.fireT, u.isPlayer ? 0.18 : 0.5); u.burst = 0;
    setGun(u.model, gk(w)); if (u.isPlayer) g.setViewGun(gk(w));
  }
  onKill(victim: Unit, killer: Unit, cause?: string) {
    if (killer === victim || this.winner) return;
    const g = this.g, k = this.at(killer) + 1; this.step.set(killer, k);
    if (cause === 'spade') { const v = Math.max(0, this.at(victim) - 1); if (v !== this.at(victim)) { this.step.set(victim, v); if (victim.isPlayer) g.events.push({ type: 'order', data: 'KNOCKED BACK ONE GUN' }); } }
    if (k >= RACE_GUNS.length) { this.winner = killer; g.endGame(killer.isPlayer ? 0 : 1); return; }
    if (killer.alive) this.arm(killer);
    if (killer.isPlayer) { sfx.reload(); g.events.push({ type: 'gun', data: gun(k).name }); }
    if (k === RACE_GUNS.length - 1) g.events.push({ type: 'lastgun', data: killer.isPlayer ? '' : killer.name });
  }
  update() {
    const g = this.g; if (g.over) return;
    if (g.time >= RACE_CAP) { this.winner = this.table()[0]; g.endGame(this.winner.isPlayer ? 0 : 1); }
  }

  /** a random standing place in the fighting area, any floor */
  private spot(): [number, number, number] {
    if (CUR.indoor) { const [w, l, up] = CUR.rooms ?? [48, 68, 4.1], x = (Math.random() - 0.5) * w, z = (Math.random() - 0.5) * l, y = pointY(2) + (Math.random() < 0.42 ? up : 0); return standNear(x, z, y); }
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 46, x = POINTS[2].x + Math.cos(a) * r, z = POINTS[2].z + Math.sin(a) * r; return standNear(x, z);
  }
  /** where to come back in: far from everybody and out of sight, if there is such a place */
  spawnSpot(u: Unit): [number, number, number] {
    let best = this.spot(), bs = -1e9;
    for (let i = 0; i < 12; i++) {
      const p = i ? this.spot() : best; let s = Math.random() * 3, near = 99;
      for (const o of this.g.units) { if (o === u || !o.alive) continue; const d = Math.hypot(o.pos.x - p[0], (o.pos.y - p[1]) * 2, o.pos.z - p[2]); near = Math.min(near, d); if (d < 45 && lineOfSight(p[0], p[1] + 1.5, p[2], o.pos.x, o.pos.y + 1.5, o.pos.z)) s -= 14; }
      s += Math.min(22, near); if (s > bs) { bs = s; best = p; }
    }
    return best;
  }
  /** a bot without a target: half the time toward somebody (who may have moved on by then), otherwise anywhere */
  goal(u: Unit) {
    const foes = this.g.units.filter((o) => o !== u && o.alive); let p = this.spot();
    if (foes.length && Math.random() < 0.5) { const o = foes.reduce((a, b) => (tv.copy(a.pos).distanceTo(u.pos) + (a.isPlayer ? 6 : 0) <= tv.copy(b.pos).distanceTo(u.pos) + (b.isPlayer ? 6 : 0) ? a : b)); p = standNear(o.pos.x, o.pos.z, o.pos.y); }
    u.goal.set(p[0], p[1], p[2]); u.goalPoint = 2; u.navT = 0; u.noPath = false; u.flank = 0; u.wpOn = false;
  }
}
