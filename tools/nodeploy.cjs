const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(800);
  await p.evaluate(() => { const g = window.__game(); g.player.protectT = 0; g.damage(g.player, 9999, g.units.find(u => u.team === 1)); });
  const t0 = Date.now(); let frames0 = await p.evaluate(() => performance.now());
  await p.waitForTimeout(70000);
  const r = await p.evaluate(() => ({ alive: window.__game().player.alive, go: !!document.querySelector('.go'), resp: window.__game().player.respawnT }));
  console.log('after 70s', JSON.stringify(r));
  await p.click('.go'); await p.waitForTimeout(1500);
  console.log('after click alive', await p.evaluate(() => window.__game().player.alive), errs.length ? errs : 'no errors');
  await b.close();
})();
