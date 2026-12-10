const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  let pe = 0; p.on('pageerror', (e) => { if (pe++ < 3) console.log('PAGEERROR', e.message); });
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000);
  await p.click('[data-k="teamSize"][data-v="30"]'); await p.waitForTimeout(500); await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; const t0 = performance.now();
    for (let i = 0; i < 60 * 90; i++) g.update(1 / 60);
    return `units ${g.units.length} tickets ${g.tickets} kills ${g.units.reduce((a, u) => a + u.kills, 0)} ms/sim-s ${((performance.now() - t0) / 90).toFixed(1)}`; });
  console.log(r);
  // squad orders
  const s = await p.evaluate(() => { const g = window.__game(); g.autopilot = false; g.orderSquad('attack'); for (let i = 0; i < 60 * 20; i++) { g.player.protectT = 1; g.update(1 / 60); } return g.squad.map((u) => `${u.name} goal ${u.goalPoint} sp ${g.squadPoint} alive ${u.alive}`).join(' | '); });
  console.log(s); await b.close();
})();
