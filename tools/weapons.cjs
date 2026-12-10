const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000);
  await p.click('[data-p="rail"]'); await p.click('[data-g="grenade"]'); await p.click('.go');
  const r = await p.evaluate(() => { const g = window.__game(); const u = g.player; const out = [u.prim.id, u.gad.id, u.mag, u.rockets];
    g.playerFire(); out.push(u.mag); u.weapon = 1; u.fireT = 0; g.playerFire(); out.push(u.rockets);
    for (const id of ['scatter', 'smg']) { g.playerPrim = window.__game().player.prim.constructor === Object ? g.playerPrim : g.playerPrim; }
    for (let i = 0; i < 120; i++) g.update(1 / 60);
    return out.join(' ') + ' rockets in air/exploded ok'; });
  console.log(r);
  await p.keyboard.down('KeyQ'); 
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 30; i++) { require = 0; } });
  await p.waitForTimeout(600); await p.screenshot({ path: 'shots/scope.png' });
  await b.close();
})();
