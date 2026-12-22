// Navigation for the bots: a 1 m walk graph with several floors per cell (ground, bridge decks, stairs, upper floors, roofs)
// and a coarser one for vehicles. One flow field per capture point (and per route, so a team spreads over several streets),
// plus a short local path search for cover spots, way points and squad positions.
import { height, inLava, MAP, WATER, obstacles, POINTS, BASES } from './terrain';
import { breathe, progress } from './breathe';
import { near, solids, topAt, fits, STEP_UP, raySolids } from './solids';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** routes per point: 0 the shortest way, 1 and 2 prefer the west / east side of the map */
export const LANES = 3;

class Graph {
  n = 0; N: number; first!: Int32Array; x!: Int16Array; z!: Int16Array; y!: Float32Array; tight!: Uint8Array;
  adj!: Int32Array; cost!: Uint8Array; start!: Int32Array; radj!: Int32Array; rcost!: Uint8Array; rstart!: Int32Array;
  constructor(public cell: number, private R: number, private H: number, private veh: boolean) { this.N = Math.ceil((MAP * 2) / cell); }
  cx(i: number) { return -MAP + (i + 0.5) * this.cell; }
  of(v: number) { return Math.max(0, Math.min(this.N - 1, Math.floor((v + MAP) / this.cell))); }

  async build() {
    const { N, cell, R, H, veh } = this, lim = MAP * 0.945, maxT = veh ? 0.55 : 0.62, maxS = veh ? 0.5 : 0.9;
    const flag = new Uint8Array(N * N); // cells with something built close by need the exact checks
    for (const s of solids) { const e = s.r + R + cell; for (let j = this.of(s.z - e); j <= this.of(s.z + e); j++) for (let i = this.of(s.x - e); i <= this.of(s.x + e); i++) flag[j * N + i] = 1; }
    const X: number[] = [], Z: number[] = [], Y: number[] = []; const T: number[] = []; this.first = new Int32Array(N * N + 1);
    const G = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) G[j * N + i] = height(this.cx(i), this.cx(j));
    const okH = (y: number, x: number, z: number) => fits(x, z, y, R, H);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (i === 0 && j % 8 === 0) await breathe();
      const c = j * N + i; this.first[c] = X.length; const x = this.cx(i), z = this.cx(j); if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
      const g = G[c], add = (y: number) => { X.push(i); Z.push(j); Y.push(y); T.push(flag[c]); };
      if (g > WATER + 0.8 && !inLava(x, z, g)) {
        const gx = i > 0 && i < N - 1 ? Math.abs(G[c + 1] - G[c - 1]) / (2 * cell) : 0, gz = j > 0 && j < N - 1 ? Math.abs(G[c + N] - G[c - N]) / (2 * cell) : 0;
        if (Math.hypot(gx, gz) < maxT && !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + (veh ? 2.6 : 0.9)) && (!flag[c] || okH(g, x, z))) add(g);
      }
      if (!flag[c]) continue;
      const tops: number[] = [];
      for (const s of near(x, z)) {
        const dx = x - s.x, dz = z - s.z, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c; if (Math.abs(lx) > s.hx || Math.abs(lz) > s.hz) continue;
        if (!s.ramp && Math.min(s.hx, s.hz) < 0.45) continue; // the top of a wall is not a floor
        const t = topAt(s, lz); if (t > Math.max(g, WATER + 0.8) + 0.02 && !tops.some((q) => Math.abs(q - t) < 0.3)) tops.push(t);
      }
      for (const t of tops) if (okH(t, x, z)) add(t);
    }
    this.first[N * N] = X.length; const n = this.n = X.length;
    this.x = Int16Array.from(X); this.z = Int16Array.from(Z); this.y = Float32Array.from(Y); this.tight = Uint8Array.from(T);
    const A: number[] = [], C: number[] = []; this.start = new Int32Array(n + 1); const deg = new Int32Array(n + 1);
    for (let a = 0; a < n; a++) {
      if (a % 2048 === 0) await breathe();
      this.start[a] = A.length; const i = this.x[a], j = this.z[a], ya = this.y[a], ca = j * N + i;
      for (const [dx, dz] of DIRS) {
        const ni = i + dx, nj = j + dz; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue; const cb = nj * N + ni, len = dx && dz ? cell * Math.SQRT2 : cell;
        if (dx && dz && !flag[ca] && (this.first[ca + dx] === this.first[ca + dx + 1] || this.first[cb - dx] === this.first[cb - dx + 1])) continue; // no cutting past a cliff corner
        for (let b = this.first[cb]; b < this.first[cb + 1]; b++) {
          const dy = this.y[b] - ya, sl = dy / len; let extra = 0;
          if (sl > maxS || (dy > STEP_UP && !flag[ca])) continue;
          if (sl < -maxS) { if (veh || dy < -3.2) continue; extra = 30; } // hop down from a ledge
          if (flag[ca] || flag[cb]) {
            const mx = this.cx(i) + dx * cell / 2, mz = this.cx(j) + dz * cell / 2, my = extra ? ya : ya + dy / 2;
            if (!fits(mx, mz, my, R, H)) continue; if (extra && !fits(this.cx(ni), this.cx(nj), ya, R, H)) continue;
            if (extra) { let ok = true; for (let y = this.y[b] + 1; y < ya && ok; y += 1.2) ok = fits(this.cx(ni), this.cx(nj), y, R, H); if (!ok) continue; } // the whole fall must be free: no hop through a floor
          }
          A.push(b); C.push(Math.min(250, Math.round((len / cell) * 10 * (1 + Math.abs(sl) * (extra ? 0 : 1.6)) + extra + (flag[cb] ? 1 : 0)))); deg[b]++;
        }
      }
    }
    this.start[n] = A.length; this.adj = Int32Array.from(A); this.cost = Uint8Array.from(C);
    this.rstart = new Int32Array(n + 1); for (let k = 0; k < n; k++) this.rstart[k + 1] = this.rstart[k] + deg[k];
    const p = this.rstart.slice(); this.radj = new Int32Array(A.length); this.rcost = new Uint8Array(A.length);
    for (let a = 0; a < n; a++) for (let e = this.start[a]; e < this.start[a + 1]; e++) { const b = this.adj[e], q = p[b]++; this.radj[q] = a; this.rcost[q] = this.cost[e]; }
  }

  /** node under a body at (x, z, y); searches the cells around when the own cell has none */
  node(x: number, z: number, y?: number) {
    const i = this.of(x), j = this.of(z); let best = -1, bd = 1e9;
    for (let r = 0; r <= 3; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.N || b >= this.N) continue;
        for (let k = this.first[b * this.N + a]; k < this.first[b * this.N + a + 1]; k++) {
          const dy = y === undefined ? 0 : Math.abs(this.y[k] - y); if (dy > 2.5) continue; const d = dy * 2 + (r ? Math.hypot(this.cx(a) - x, this.cx(b) - z) : 0); if (d < bd) { bd = d; best = k; } }
      }
      if (best >= 0 && bd < r * this.cell + 1.5) return best;
    }
    return best;
  }

  /** distance (0.1 cells) from every node to the seeds, following the walking direction (Dial's bucket queue) */
  field(seeds: number[], lane: number) {
    const n = this.n, D = new Int32Array(n).fill(1e9), B: number[][] = Array.from({ length: 1024 }, () => []);
    let left = 0; for (const s of seeds) { D[s] = 0; B[0].push(s); left++; }
    for (let d = 0; left > 0; d++) {
      const q = B[d & 1023];
      for (let u = 0; u < q.length; u++) {
        const k = q[u]; left--; if (D[k] !== d) continue;
        // the side routes make the other half of the map (and the direct middle) more expensive
        let m = 1; if (lane) { const x = this.cx(this.x[k]) * (lane === 1 ? 1 : -1); m = x > -20 ? 1 + Math.min(0.9, (x + 20) * 0.016) : 1; }
        for (let e = this.rstart[k]; e < this.rstart[k + 1]; e++) { const a = this.radj[e], nd = d + Math.round(this.rcost[e] * m); if (nd < D[a]) { D[a] = nd; B[nd & 1023].push(a); left++; } }
      }
      q.length = 0;
    }
    return D;
  }
}

const foot = new Graph(1, 0.3, 1.65, false), veh = new Graph(2, 1.5, 2.6, true);
const fields: Int32Array[][] = [], vfields: Int32Array[] = [];

export async function buildNav() {
  fields.length = 0; vfields.length = 0; // rebuilt after a map change
  await foot.build(); await veh.build();
  const seeds = (g: Graph, p: { x: number; z: number; r: number }, r: number) => {
    // the floor of the flag zone that connects to the bases
    const out: number[] = []; for (let k = 0; k < g.n; k++) if (Math.hypot(g.cx(g.x[k]) - p.x, g.cx(g.z[k]) - p.z) < r) out.push(k); return out;
  };
  for (const p of POINTS) {
    await breathe(); progress('build', 0.5 + fields.length * 0.1);
    const s = [foot.node(p.x, p.z, flagY(p))].filter((k) => k >= 0); fields.push(Array.from({ length: LANES }, (_, l) => foot.field(s.length ? s : seeds(foot, p, 3), l)));
    // vehicles stop at the nearest place they can reach when the flag itself stands on a bridge, a deck or among wrecks
    let vf = veh.field(seeds(veh, p, 3), 0); const b0 = BASES.map((b) => veh.node(b.x, b.z + Math.sign(-b.z) * 8)); for (let r = 7; r < 60 && b0.some((k) => k < 0 || vf[k] >= 1e9); r += 5) vf = veh.field(seeds(veh, p, r), 0); vfields.push(vf);
  }
}
/** height of the flag's own floor (set by the map for flags on a bridge) */
let flagY = (p: { x: number; z: number }) => height(p.x, p.z);
export function setFlagY(f: typeof flagY) { flagY = f; }

/** Direction (unit x,z) to follow toward capture point pi, or null if no route info here. */
export function flowDir(pi: number, x: number, z: number, isVeh = false, y?: number, lane = 0): [number, number] | null {
  const g = isVeh ? veh : foot, f = isVeh ? vfields[pi] : fields[pi]?.[lane]; if (!f) return null;
  let k = g.node(x, z, y); if (k < 0 || f[k] >= 1e9) return null;
  const k0 = k, look = isVeh ? 3 : g.tight[k] ? 1 : 4;
  // walk a few nodes down the field and head for the last one, so the path is smooth in the open and exact at doors
  for (let s = 0; s < look; s++) { let b = -1, bc = f[k]; for (let e = g.start[k]; e < g.start[k + 1]; e++) { const q = g.adj[e], c = f[q] + g.cost[e]; if (f[q] < f[k] && (b < 0 || c < bc)) { bc = c; b = q; } } if (b < 0) break; k = b; if (g.tight[k] && !isVeh && s > 0) break; }
  let tx = g.cx(g.x[k]), tz = g.cx(g.z[k]);
  if (k === k0) { if (f[k] > 0) return null; }
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); if (l < 0.05) return null;
  return [dx / l, dz / l];
}

export function routeCost(pi: number, x: number, z: number) {
  const f = fields[pi]?.[0], k = f ? foot.node(x, z) : -1;
  return !f || k < 0 || f[k] >= 1e9 ? Math.hypot(POINTS[pi].x - x, POINTS[pi].z - z) * 1.5 : f[k] / 10;
}

/** a reachable, walkable spot on foot (has a route to point pi) */
export function walkableTo(pi: number, x: number, z: number, y?: number) {
  if (Math.abs(x) > MAP || Math.abs(z) > MAP) return false; const c = foot.of(z) * foot.N + foot.of(x);
  for (let k = foot.first[c]; k < foot.first[c + 1]; k++) if ((y === undefined || Math.abs(foot.y[k] - y) < 1) && fields[pi][0][k] < 1e9) return true;
  return false;
}
/** nearest standing spot connected to the rest of the map: [x, y, z] */
export function standNear(x: number, z: number, y?: number): [number, number, number] {
  const f = fields[2]?.[0]; let best = -1, bd = 1e9; const i = foot.of(x), j = foot.of(z);
  for (let r = 0; r < 14 && best < 0; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= foot.N || b >= foot.N) continue;
    for (let k = foot.first[b * foot.N + a]; k < foot.first[b * foot.N + a + 1]; k++) if (f[k] < 1e9) { const d = Math.hypot(di, dj) + (y === undefined ? foot.y[k] - height(foot.cx(a), foot.cx(b)) : Math.abs(foot.y[k] - y)) * 2; if (d < bd) { bd = d; best = k; } }
  }
  return best < 0 ? [x, height(x, z), z] : [foot.cx(foot.x[best]), foot.y[best], foot.cx(foot.z[best])];
}

// ---------- local path (A*), used when the straight line to a nearby goal is blocked ----------
const open: Int32Array[] = []; let gScore = new Float32Array(0), from = new Int32Array(0), mark = new Int32Array(0), run = 0; void open;
export function findPath(x: number, z: number, y: number, tx: number, tz: number, ty?: number, limit = 2600): [number, number][] | null {
  const s = foot.node(x, z, y), t = foot.node(tx, tz, ty); if (s < 0 || t < 0) return null; if (s === t) return [];
  if (gScore.length < foot.n) { gScore = new Float32Array(foot.n); from = new Int32Array(foot.n); mark = new Int32Array(foot.n); run = 0; }
  run++; const hx = foot.x[t], hz = foot.z[t], H = (k: number) => Math.hypot(foot.x[k] - hx, foot.z[k] - hz) * 10.5;
  const hc: number[] = [H(s)], hi: number[] = [s]; gScore[s] = 0; mark[s] = run; from[s] = -1; let count = 0;
  while (hc.length && count++ < limit) {
    const k = hi[0], lc = hc.pop()!, li = hi.pop()!;
    if (hc.length) { let n = 0; hc[0] = lc; hi[0] = li; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < hc.length && hc[l] < hc[m]) m = l; if (r < hc.length && hc[r] < hc[m]) m = r; if (m === n) break; const a = hc[m], b = hi[m]; hc[m] = hc[n]; hi[m] = hi[n]; hc[n] = a; hi[n] = b; n = m; } }
    if (k === t) { const out: [number, number][] = []; for (let q = t; q !== s && q >= 0; q = from[q]) out.push([foot.cx(foot.x[q]), foot.cx(foot.z[q])]); return out.reverse(); }
    for (let e = foot.start[k]; e < foot.start[k + 1]; e++) {
      const b = foot.adj[e], ng = gScore[k] + foot.cost[e]; if (mark[b] === run && gScore[b] <= ng) continue; mark[b] = run; gScore[b] = ng; from[b] = k;
      let n = hc.length; hc.push(ng + H(b)); hi.push(b); while (n > 0) { const p = (n - 1) >> 1; if (hc[p] <= hc[n]) break; const a = hc[p], c = hi[p]; hc[p] = hc[n]; hi[p] = hi[n]; hc[n] = a; hi[n] = c; n = p; }
    }
  }
  return null;
}
/** can a body walk the straight line? */
export function clearWalk(x: number, z: number, y: number, tx: number, tz: number) {
  const l = Math.hypot(tx - x, tz - z), n = Math.ceil(l / 0.8), sx = (tx - x) / n, sz = (tz - z) / n, ox = (-(tz - z) / l) * 0.3, oz = ((tx - x) / l) * 0.3;
  for (let i = 1; i <= n; i++) {
    const px = x + ((tx - x) * i) / n, pz = z + ((tz - z) * i) / n, c = foot.of(pz) * foot.N + foot.of(px); let ok = false;
    for (let k = foot.first[c]; k < foot.first[c + 1]; k++) if (Math.abs(foot.y[k] - y) < 1) { y = foot.y[k]; ok = true; break; }
    if (!ok) return false;
    // a thin wall fits between two places that are both free: feel for it at waist height, on both sides of the body
    for (const q of [-1, 1]) if (raySolids(px - sx + ox * q, y + 0.9, pz - sz + oz * q, sx, 0, sz, 1) < 0.999) return false;
  }
  return true;
}
/** nodes of the walk graph that cannot reach the middle (test aid) */
export function navStats() {
  const f = fields[2][0]; let un = 0; for (let k = 0; k < foot.n; k++) if (f[k] >= 1e9) un++;
  return { nodes: foot.n, edges: foot.adj.length, cut: un, veh: veh.n, base: BASES.map((b) => POINTS.map((_, i) => [Math.round(routeCost(i, b.x, b.z)), ...fields[i].map((l) => l[foot.node(b.x, b.z)] / 10), vfields[i][veh.node(b.x, b.z + Math.sign(-b.z) * 8)] / 10])) };
}
/** the walk down the field from a place, node by node: [x, y, z, cost] (test aid) */
export function navTrace(pi: number, x: number, z: number, y?: number, steps = 40) {
  const f = fields[pi][0], out: number[][] = []; let k = foot.node(x, z, y);
  for (let s = 0; s < steps && k >= 0; s++) { out.push([foot.cx(foot.x[k]), +foot.y[k].toFixed(1), foot.cx(foot.z[k]), f[k]]); let b = -1, bc = f[k]; for (let e = foot.start[k]; e < foot.start[k + 1]; e++) { const q = foot.adj[e], c = f[q] + foot.cost[e]; if (f[q] < f[k] && (b < 0 || c < bc)) { bc = c; b = q; } } k = b; }
  return out;
}
