const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  let pe = 0; p.on('pageerror', (e) => { if (pe++ < 3) console.log('PAGEERROR', e.message); });
  await p.goto('http://localhost:5230/?mapid=' + (process.argv[2] || 'island')); await p.waitForTimeout(2000);
  await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; const out = []; const t0 = performance.now();
    for (let m = 1; m <= 12 && !g.over; m++) { for (let i = 0; i < 60 * 30 && !g.over; i++) { g.update(1 / 60); }
      out.push(`${m * 30}s tickets ${g.tickets} pts ${g.points.map((s) => s.owner).join(',')} kills ${g.units.reduce((a, u) => a + u.kills, 0)}`); }
    out.push('ms per sim second: ' + ((performance.now() - t0) / g.time).toFixed(1)); return out; });
  console.log(r.join('\n')); await b.close();
})();
