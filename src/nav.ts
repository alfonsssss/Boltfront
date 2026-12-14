// Coarse navigation grid + one flow field per capture point (Dijkstra from the point),
// so bots route around cliffs, rocks and water instead of walking into them.
import { height, MAP, WATER, obstacles, POINTS } from './terrain';

const CELL = 4;
const N = Math.ceil((MAP * 2) / CELL);
const H = new Float32Array(N * N);
let walk = new Uint8Array(N * N);
const walkFoot = new Uint8Array(N * N), walkVeh = new Uint8Array(N * N);
const fields: Float32Array[] = [], vfields: Float32Array[] = [];
const MAX_SLOPE = 0.62;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const cx = (i: number) => -MAP + (i + 0.5) * CELL;
const cellOf = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + MAP) / CELL)));

function passable(a: number, b: number, len: number) {
  return walk[a] && walk[b] && Math.abs(H[a] - H[b]) / len < MAX_SLOPE;
}

export function buildNav() {
  fields.length = 0; vfields.length = 0; // rebuilt after a map change
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cx(i), z = cx(j), k = j * N + i;
    H[k] = height(x, z);
    let ok = H[k] > WATER + 0.8 && Math.abs(x) < MAP * 0.94 && Math.abs(z) < MAP * 0.94;
    // in-cell steepness (cliff faces)
    if (ok) {
      const e = CELL / 2;
      const s = Math.max(Math.abs(height(x + e, z) - height(x - e, z)), Math.abs(height(x, z + e) - height(x, z - e))) / CELL;
      if (s > MAX_SLOPE * 1.1) ok = false;
    }
    let okV = ok;
    if (ok) for (const o of obstacles) { const d = Math.hypot(o.x - x, o.z - z); if (d < o.r + 0.9) ok = false; if (d < o.r + 2.6) okV = false; }
    walkFoot[k] = ok ? 1 : 0; walkVeh[k] = okV ? 1 : 0;
  }
  walk = walkFoot;
  for (const p of POINTS) fields.push(dijkstra(cellOf(p.x), cellOf(p.z)));
  walk = walkVeh;
  for (const p of POINTS) vfields.push(dijkstra(cellOf(p.x), cellOf(p.z)));
  walk = walkFoot;
}

function dijkstra(si: number, sj: number) {
  const dist = new Float32Array(N * N).fill(Infinity);
  // binary heap of [cost, idx]
  const hc: number[] = [], hi: number[] = [];
  const push = (c: number, i: number) => {
    hc.push(c); hi.push(i); let n = hc.length - 1;
    while (n > 0) { const p = (n - 1) >> 1; if (hc[p] <= hc[n]) break; [hc[p], hc[n]] = [hc[n], hc[p]]; [hi[p], hi[n]] = [hi[n], hi[p]]; n = p; }
  };
  const pop = () => {
    const c = hc[0], i = hi[0]; const lc = hc.pop()!, li = hi.pop()!;
    if (hc.length) { hc[0] = lc; hi[0] = li; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < hc.length && hc[l] < hc[m]) m = l; if (r < hc.length && hc[r] < hc[m]) m = r; if (m === n) break; [hc[m], hc[n]] = [hc[n], hc[m]]; [hi[m], hi[n]] = [hi[n], hi[m]]; n = m; } }
    return [c, i];
  };
  const s = sj * N + si; dist[s] = 0; push(0, s);
  while (hc.length) {
    const [c, k] = pop(); if (c > dist[k] + 1e-3) continue; // dist is Float32: an exact compare dropped nodes whose cost rounded down
    const i = k % N, j = (k / N) | 0;
    for (const [dx, dz] of DIRS) {
      const ni = i + dx, nj = j + dz; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const nk = nj * N + ni;
      const len = dx && dz ? CELL * Math.SQRT2 : CELL;
      if (dx && dz && (!walk[j * N + ni] || !walk[nj * N + i])) continue;
      if (!passable(k, nk, len) && k !== s) continue;
      const slope = Math.abs(H[k] - H[nk]) / len;
      const nc = c + len * (1 + slope * 2.5);
      if (nc < dist[nk]) { dist[nk] = nc; push(nc, nk); }
    }
  }
  return dist;
}

/** Direction (unit x,z) to follow toward capture point pi, or null if no route info here. */
export function flowDir(pi: number, x: number, z: number, veh = false): [number, number] | null {
  const f = (veh ? vfields : fields)[pi]; if (!f) return null;
  const W = veh ? walkVeh : walkFoot;
  const i = cellOf(x), j = cellOf(z), k = j * N + i;
  let best = -1, bc = f[k];
  if (!isFinite(bc)) {
    // off the grid (stuck in a blocked cell): head for the nearest walkable neighbour with a route
    bc = Infinity;
  }
  for (const [dx, dz] of DIRS) {
    const ni = i + dx, nj = j + dz; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
    const nk = nj * N + ni;
    if (dx && dz && (!W[j * N + ni] || !W[nj * N + i])) continue;
    if (f[nk] < bc) { bc = f[nk]; best = nk; }
  }
  if (best < 0) return null;
  const tx = cx(best % N), tz = cx((best / N) | 0);
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

export function routeCost(pi: number, x: number, z: number) {
  const v = fields[pi]?.[cellOf(z) * N + cellOf(x)];
  return v === undefined || !isFinite(v) ? Math.hypot(POINTS[pi].x - x, POINTS[pi].z - z) * 1.5 : v;
}

/** a reachable, walkable spot for robots on foot (has a route to point pi) */
export function walkableTo(pi: number, x: number, z: number) {
  const i = cellOf(x), j = cellOf(z); if (i < 0 || j < 0 || i >= N || j >= N) return false;
  const k = j * N + i; return !!walkFoot[k] && isFinite(fields[pi]?.[k] ?? Infinity);
}
