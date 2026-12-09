// Usage: node tools/shot.cjs [w] [h] [outPrefix]
const { chromium } = require('playwright');
(async () => {
  const w = +(process.argv[2] || 1280), h = +(process.argv[3] || 720), out = process.argv[4] || 'shots/s';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await p.goto('http://localhost:5230/' + (process.argv[5] || ''));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: out + '-0-start.png' });
  await p.click('.go');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '-1-deploy.png' });
  // fast-forward the battle
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 60 * 25; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  await p.waitForTimeout(800);
  await p.screenshot({ path: out + '-2-25s.png' });
  const info = await p.evaluate(() => { const g = window.__game(); return { tickets: g.tickets, points: g.points.map((s) => s.owner), alive: g.units.filter((u) => u.alive).length, kills: g.units.reduce((a, u) => a + u.kills, 0) }; });
  console.log(JSON.stringify(info));
  // teleport player to C facing action
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 60 * 40; i++) { g.player.protectT = 1; g.update(1 / 60); } const pl = g.player; pl.pos.set(0, 0, -16); pl.pos.y = 5; g.camYaw = 0; });
  await p.waitForTimeout(800);
  await p.screenshot({ path: out + '-3-front.png' });
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
  console.log('fps(swiftshader)', fps);
  console.log('errors:', errs.slice(0, 10).join('\n'));
  await b.close();
})();
