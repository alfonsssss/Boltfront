// Team tactics: instead of the whole team streaming down the same route, every ~8 s each team's commander gives its
// bot groups (4 robots, from Game.groups) an order: ASSAULT (straight at the point), FLANK left/right (swing out to a
// waypoint beside the enemy's line, then hit the point from the side), OVERWATCH (hold a spot ~40 m back with line of
// sight and cover the attack; preferred for groups with marksman/rail rifles) or DEFEND (spread out around an own
// point that is under threat). Each robot gets its own slot inside the order so groups fan out instead of stacking.
import type { Game, Unit } from './game';
import { POINTS, BASES, height, WATER, MAP } from './terrain';
import { walkableTo } from './nav';

export type Tactic = 'assault' | 'flankL' | 'flankR' | 'overwatch' | 'defend';
export interface Order { pt: number; tactic: Tactic; wx: number; wz: number; wp: boolean; v: number }
export const TACTIC_NAME: Record<Tactic, string> = { assault: 'ASSAULT', flankL: 'FLANK LEFT', flankR: 'FLANK RIGHT', overwatch: 'OVERWATCH', defend: 'DEFEND' };

export class Tactics {
  g: Game; orders: Order[][] = [[], []]; t = [1, 1.5]; v = 0; key = ['', ''];
  constructor(g: Game) { this.g = g; }

  update(dt: number) {
    if (this.g.mode === 'waves') return;
    for (let team = 0; team < 2; team++) {
      this.t[team] -= dt;
      const co = team === 0 ? this.g.command?.order : null;
      const k = this.g.fronts[team].join() + '|' + this.g.defendPt[team] + '|' + (co ? co.kind + co.pt : '');
      if (this.t[team] <= 0 || k !== this.key[team]) { this.t[team] = 8 + Math.random() * 3; this.key[team] = k; this.plan(team); }
    }
  }

  orderOf(u: Unit): Order | null { if (u.isPlayer || u.squad || u.wave) return null; return this.orders[u.team][u.grp] ?? null; }

  /** give every group of the team an order */
  plan(team: number) {
    const g = this.g, G = g.groups[team]; if (!G || !G.length) return;
    const f = g.fronts[team], dp = g.defendPt[team];
    const targets = f[1] !== undefined && f[1] !== f[0] ? [f[0], f[0], f[1]] : [f[0]]; // primary gets twice the groups
    const old = this.orders[team]; const out: Order[] = [];
    // the player's command center overrides the AI commander for team 0
    const co = team === 0 ? g.command?.order : null;
    if (co) {
      const cyc: Tactic[] = co.kind === 'attack' ? ['assault', 'flankL', 'flankR', 'assault', 'overwatch', 'flankR'] : ['defend', 'defend', 'overwatch', 'defend'];
      G.forEach((grp, gi) => {
        // HOLD keeps one group pushing the AI's front so the team doesn't stall completely
        const pt = co.kind === 'hold' && gi === G.length - 1 && G.length >= 3 ? f[0] : co.pt;
        const tactic: Tactic = pt !== co.pt ? 'assault' : cyc[gi % cyc.length];
        const o = old[gi];
        if (o && o.pt === pt && o.tactic === tactic) { out.push(o); return; }
        const w = this.spot(team, pt, tactic);
        out.push({ pt, tactic, wx: w ? w[0] : POINTS[pt].x, wz: w ? w[1] : POINTS[pt].z, wp: !!w, v: ++this.v });
      });
      this.orders[team] = out; return;
    }
    // how many groups per job: one defends a threatened own point (conquest), the rest attack
    let defenders = dp >= 0 && G.length >= 3 ? 1 : 0;
    const cycle: Tactic[] = ['assault', 'flankL', 'flankR', 'overwatch', 'assault', 'flankR', 'flankL'];
    const perTarget = new Map<number, number>();
    G.forEach((grp, gi) => {
      let pt: number, tactic: Tactic;
      if (defenders > 0 && gi === G.length - 1) { pt = dp; tactic = 'defend'; defenders--; }
      else {
        pt = targets[gi % targets.length];
        const n = perTarget.get(pt) ?? 0; perTarget.set(pt, n + 1);
        tactic = cycle[n % cycle.length];
        // marksman-heavy groups prefer overwatch, close-range groups never do
        const long = grp.filter((u) => u.prim.id === 'rail' || u.prim.id === 'dmr').length, short = grp.filter((u) => u.prim.id === 'scatter' || u.prim.id === 'smg').length;
        if (tactic === 'overwatch' && short > long) tactic = 'assault';
        else if (long >= 2 && tactic === 'assault' && n > 0) tactic = 'overwatch';
      }
      // keep the same plan for a group whose job didn't change (no zig-zagging every 8 s)
      const o = old[gi];
      if (o && o.pt === pt && o.tactic === tactic) { out.push(o); return; }
      const w = this.spot(team, pt, tactic);
      out.push({ pt, tactic, wx: w ? w[0] : POINTS[pt].x, wz: w ? w[1] : POINTS[pt].z, wp: !!w, v: ++this.v });
    });
    this.orders[team] = out;
  }

  /** flank / overwatch waypoint for an attack on point pt, seen from the team's side */
  spot(team: number, pt: number, tactic: Tactic): [number, number] | null {
    if (tactic === 'assault' || tactic === 'defend') return null;
    const g = this.g, P = POINTS[pt];
    // where the team comes from: its own point nearest the target, else its base
    let ox = BASES[team].x, oz = BASES[team].z, bd = 1e9;
    g.points.forEach((s, i) => { if (i !== pt && s.owner === team) { const d = Math.hypot(POINTS[i].x - P.x, POINTS[i].z - P.z); if (d < bd) { bd = d; ox = POINTS[i].x; oz = POINTS[i].z; } } });
    let ax = ox - P.x, az = oz - P.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const px = -az, pz = ax; // perpendicular
    const tries: [number, number][] = tactic === 'overwatch' ? [[42, 0], [42, 12], [42, -12], [34, 18], [34, -18], [30, 0]]
      : [[22, 40], [18, 34], [26, 28], [12, 26], [8, 20]];
    const side = tactic === 'flankL' ? 1 : -1;
    for (const [back, lat] of tries) {
      const x = P.x + ax * Math.min(back, al * 0.7) + px * lat * (tactic === 'overwatch' ? 1 : side), z = P.z + az * Math.min(back, al * 0.7) + pz * lat * (tactic === 'overwatch' ? 1 : side);
      if (Math.abs(x) > MAP * 0.9 || Math.abs(z) > MAP * 0.9 || height(x, z) < WATER + 1.2 || !walkableTo(pt, x, z)) continue;
      return [x, z];
    }
    return null;
  }

  /** this robot's own goal inside the order (slots fan the group out) */
  goalFor(u: Unit, o: Order, out: { x: number; z: number }) {
    const grp = this.g.groups[u.team][u.grp] ?? [u]; const k = Math.max(0, grp.indexOf(u)), n = grp.length;
    const P = POINTS[o.pt];
    if (o.tactic === 'overwatch') { const a = (k / n) * Math.PI * 2; out.x = o.wx + Math.cos(a) * 4; out.z = o.wz + Math.sin(a) * 4; return; }
    // spread over the point area (defenders on a ring at the edge, attackers inside)
    const a = (k / n) * Math.PI * 2 + u.grp * 1.3 + (Math.random() - 0.5) * 0.6;
    const r = P.r * (o.tactic === 'defend' ? 0.85 : 0.35 + 0.4 * Math.random());
    out.x = P.x + Math.cos(a) * r; out.z = P.z + Math.sin(a) * r;
  }
}
