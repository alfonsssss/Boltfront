// Usage: node tools/clump.cjs [port] [mode] -> how bunched up the bots are: avg team-mates within 8 m, share of bots in
// big clumps (6+ within 8 m), spread around the team centre, and how many different areas each team fights in
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || '5230', mode = process.argv[3] || 'conquest';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.waitForTimeout(3000);
  const r = await p.evaluate((mode) => { const s = window.__save(); s.opts.mode = mode; window.__newGame(); const g = window.__game(); g.autopilot = true;
    let near = 0, big = 0, n = 0, spread = 0, ss = 0, cells = 0, cs = 0;
    for (let i = 0; i < 30 * 200; i++) { g.update(1 / 30); if (i < 30 * 25 || i % 150) continue;
      for (let tm = 0; tm < 2; tm++) { const U = g.units.filter((u) => u.alive && u.team === tm && !u.vehicle && !u.isPlayer); if (!U.length) continue;
        const cx = U.reduce((a, u) => a + u.pos.x, 0) / U.length, cz = U.reduce((a, u) => a + u.pos.z, 0) / U.length;
        spread += U.reduce((a, u) => a + Math.hypot(u.pos.x - cx, u.pos.z - cz), 0) / U.length; ss++;
        const occ = new Set(); for (const u of U) { occ.add(Math.floor(u.pos.x / 25) + ',' + Math.floor(u.pos.z / 25)); let k = 0; for (const o of U) if (o !== u && Math.abs(o.pos.x - u.pos.x) < 8 && Math.abs(o.pos.z - u.pos.z) < 8) k++; near += k; if (k >= 5) big++; n++; }
        cells += occ.size; cs++; } }
    return { mode, matesWithin8m: +(near / n).toFixed(2), inBigClump: Math.round((big / n) * 100) + '%', spreadM: +(spread / ss).toFixed(1), areas25m: +(cells / cs).toFixed(1) }; }, mode);
  console.log(port, JSON.stringify(r), errs.length ? errs.slice(0, 2) : 'no errors'); await b.close();
})();
