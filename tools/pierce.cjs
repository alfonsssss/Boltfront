// Bullets through walls on every map: shots at the buildings from 3, 20 and 80 m with a pistol, a rifle and a sniper rifle. Prints how many come out on the other side and how much damage is left.
// node tools/pierce.cjs [map ...]     (port in PORT, default 5230)
const { chromium } = require('playwright');
(async () => {
  const maps = process.argv.length > 2 ? process.argv.slice(2) : ['island', 'snow', 'canyon', 'volcano', 'hotel', 'ferry', 'silo'], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all([0, 1].map(async (w) => { for (const m of maps.filter((_, i) => i % 2 === w)) {
    const p = await b.newPage({ viewport: { width: 320, height: 180 } }); await p.goto(`http://localhost:${process.env.PORT ?? 5230}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 });
    const r = await p.evaluate(async () => {
      window.__hold = 1; const T = await import('/src/terrain.ts'), S = await import('/src/solids.ts'), g = window.__game(), V = (x, y, z) => g.camera.position.clone().set(x, y, z); g.strike = () => {}; let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const walls = S.solids.filter((q) => !q.ramp && q.hy > 0.9 && Math.max(q.hx, q.hz) > 0.7 && Math.min(q.hx, q.hz) < 0.3), out = {}, n = 400, shots = [];
      for (let i = 0; i < 6000 && shots.length < n; i++) { const q = walls[Math.floor(R() * walls.length)], thinX = q.hx < q.hz, side = R() < 0.5 ? 1 : -1, nx = (thinX ? q.c : q.s) * side, nz = (thinX ? -q.s : q.c) * side, u = (R() - 0.5) * 1.6 * (thinX ? q.hz : q.hx), ax = thinX ? q.s : q.c, az = thinX ? q.c : -q.s, c = V(q.x + ax * u, q.y - q.hy + 0.3 + R() * Math.min(1.4, q.hy * 2 - 0.4), q.z + az * u), d = V(-nx, 0, -nz), o = c.clone().addScaledVector(d, -1.2); if (T.height(c.x, c.z) > c.y - 0.1) continue; const t = T.rayHitWorld(o, d, 4); if (t > 2.5) continue; shots.push([o, d, t]); }
      for (const id of ['m1911', 'smg', 'ak47', 'm24']) for (const far of [3, 20, 80]) { const w = g.primById(id) && [...window.__prims].find((q) => q.id === id); let k = 0, keep = 0; for (const [o, d, t] of shots) { const e = o.clone().addScaledVector(d, -(far - t)); const old = T.rayHitWorld; const q = g.pierce(e, d.clone(), far, 200, far + 1.6, w); if (q.wt > far + 0.1) { k++; keep += q.keep; } } out[id + ' ' + far + ' m'] = `${Math.round(k / shots.length * 100)} % (${Math.round(keep / Math.max(1, k) * 100)})`; }
      return [walls.length, shots.length, out];
    });
    console.log(m.padEnd(8), `${r[0]} walls, ${r[1]} shots, share through (damage left)`, Object.entries(r[2]).map(([k, v]) => `${k}: ${v}`).join('  ')); await p.close();
  } }));
  await b.close();
})();
