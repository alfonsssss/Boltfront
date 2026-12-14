// node tools/nightvision.cjs [port] -> Night map with and without night vision (N) -> shots/nightvision/
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  require('fs').mkdirSync('shots/nightvision', { recursive: true });
  await p.goto(`http://localhost:${port}/?noauto&map=night`); await p.waitForTimeout(3500);
  await p.screenshot({ path: 'shots/nightvision/menu.png' });
  await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; const g = window.__game(), pl = g.player; pl.pos.set(-74, window.__height(-74, -38), -38); g.camYaw = 0.6; for (let i = 0; i < 200; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } });
  await p.waitForTimeout(800); await p.screenshot({ path: 'shots/nightvision/off.png' });
  await p.keyboard.press('KeyN'); await p.waitForTimeout(800);
  const on = await p.evaluate(() => window.__style3d.nightVisionU.value);
  await p.screenshot({ path: 'shots/nightvision/on.png' });
  await p.keyboard.press('KeyN'); await p.waitForTimeout(300);
  const off = await p.evaluate(() => window.__style3d.nightVisionU.value);
  console.log('nv on', on, 'off', off, on === 1 && off === 0 ? 'OK' : 'FAIL', errs.length ? errs : 'no errors');
  await b.close();
})();
