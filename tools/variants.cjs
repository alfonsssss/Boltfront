// Usage: node tools/variants.cjs <outDir> -> the same two views in all three map variants
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/variants';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  for (const v of ['sunset', 'fog', 'storm']) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
    await p.goto('http://localhost:5230/?noauto&map=' + v); await p.waitForTimeout(3000);
    await p.click('.go'); await p.waitForTimeout(800);
    await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; });
    await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 60 * 20; i++) { g.player.protectT = 1; g.update(1 / 60); } });
    await p.evaluate(() => { const g = window.__game(); const pl = g.player; pl.pos.set(-50, 0, -75); pl.pos.y = window.__height(-50, -75); g.camYaw = 0.9; g.camPitch = 0.02; for (let i = 0; i < 30; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } });
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${v}-1.png` });
    await p.evaluate(() => { const g = window.__game(); const pl = g.player; pl.pos.set(60, 0, -30); pl.pos.y = window.__height(60, -30); g.camYaw = -2.6; g.camPitch = 0.05; for (let i = 0; i < 30; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } });
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${v}-2.png` });
    await p.close();
  }
  console.log(errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
