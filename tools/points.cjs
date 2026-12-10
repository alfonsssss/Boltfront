// Usage: node tools/points.cjs <outDir> [query] -> one first-person shot looking at each capture point's landmark + ground close-up
const { chromium } = require('playwright');
const PTS = [['A', -78, -40], ['B', 70, -52], ['C', 0, 0], ['D', -70, 52], ['E', 78, 40]];
(async () => {
  const out = process.argv[2] || 'shots/points', q = process.argv[3] || '?noauto';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
  await p.goto('http://localhost:5230/' + q); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(800);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; document.querySelectorAll('.hud').forEach((e) => e.style.opacity = '0'); });
  for (const [n, x, z] of PTS) {
    await p.evaluate(([x, z]) => {
      const g = window.__game(); const pl = g.player; const L = Math.hypot(x, z) || 1; const ox = L > 1 ? x / L : 0.7071, oz = L > 1 ? z / L : 0.7071;
      const d = L > 1 ? -4 : -24; pl.pos.set(x + ox * d, 0, z + oz * d); pl.pos.y = window.__height(pl.pos.x, pl.pos.z);
      g.camYaw = Math.atan2(ox, oz); g.camPitch = 0.08;
      for (const u of g.units) if (!u.isPlayer && u.alive && u.pos.distanceTo(pl.pos) < 40) { u.pos.x += 200; }
      for (let i = 0; i < 40; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); }
    }, [x, z]);
    await p.waitForTimeout(400); await p.screenshot({ path: `${out}/point-${n}.png` });
  }
  await p.evaluate(() => { const g = window.__game(); const pl = g.player; pl.pos.set(-30, 0, -70); pl.pos.y = window.__height(-30, -70); g.camYaw = 2.2; g.camPitch = -0.35; for (let i = 0; i < 20; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } });
  await p.waitForTimeout(400); await p.screenshot({ path: `${out}/ground.png` });
  console.log(errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
