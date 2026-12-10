// Usage: node tools/menu.cjs <outDir> -> start menu, HUD in battle, death screen, victory screen at 1280x720 and 800x450 (DPR 1)
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/menu';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  for (const [w, h] of [[1280, 720], [800, 450]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
    await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3500);
    await p.screenshot({ path: `${out}/menu-${w}.png` });
    await p.click('.go'); await p.waitForTimeout(600);
    await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; const g = window.__game(); const pl = g.player; pl.pos.set(-74, 0, -38); pl.pos.y = window.__height(-74, -38); for (let i = 0; i < 200; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } pl.hp = 64; pl.mag = 17; });
    await p.waitForTimeout(800); await p.screenshot({ path: `${out}/hud-${w}.png` });
    await p.evaluate(() => { const g = window.__game(); g.stats.kills = 7; g.stats.caps = 2; const pl = g.units.find(u => u.isPlayer); pl.kills = 7; pl.caps = 2; g.stats.xp = 1250; g.tickets[1] = 0; g.update(1 / 60); });
    await p.waitForTimeout(4500); await p.screenshot({ path: `${out}/victory-${w}.png` });
    await p.close();
  }
  console.log(errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
