const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000); await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; const out = []; const v = g.vehicles[0];
    for (let i = 0; i < 60 * 40; i++) { g.update(1 / 60); if (i % 120 === 0 && v.driver) out.push(`${(i/60)|0}s pos ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)} y${v.pos.y.toFixed(1)} spd ${v.speed.toFixed(1)} yaw ${v.yaw.toFixed(2)} goal ${v.driver.goalPoint} tgt ${v.driver.target ? v.driver.target.name : '-'} rev ${v.driver.revT.toFixed(1)}`); }
    return out; });
  console.log(r.join('\n')); await b.close();
})();
