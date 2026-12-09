const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000); await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true;
    for (let i = 0; i < 60 * 150; i++) g.update(1 / 60);
    const before = g.units.map((u) => [u.pos.x, u.pos.z]);
    for (let i = 0; i < 60 * 5; i++) g.update(1 / 60);
    return g.units.map((u, i) => `${u.team} ${u.alive ? 'A' : 'd'} pos ${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)} moved5s ${Math.hypot(u.pos.x - before[i][0], u.pos.z - before[i][1]).toFixed(1)} goal ${u.goalPoint} tgt ${u.target ? u.target.name : '-'} k${u.kills} d${u.deaths}`); });
  console.log(r.join('\n')); await b.close();
})();
