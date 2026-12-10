const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  let pe = 0; p.on('pageerror', (e) => { if (pe++ < 3) console.log('PAGEERROR', e.message, e.stack.split('\n')[1]); });
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000); await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; const out = [];
    for (let m = 1; m <= 8 && !g.over; m++) { for (let i = 0; i < 60 * 45 && !g.over; i++) g.update(1 / 60);
      out.push(`${m * 45}s tickets ${g.tickets} pts ${g.points.map((s) => s.owner).join(',')} veh ${g.vehicles.map((v) => (v.alive ? (v.driver ? 'D' : 'e') : 'x') + Math.round(v.pos.x) + ',' + Math.round(v.pos.z)).join(' ')}`); }
    return out; });
  console.log(r.join('\n')); await b.close();
})();
