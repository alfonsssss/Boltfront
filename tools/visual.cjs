// Usage: node tools/visual.cjs <outDir> [query]  -> fixed set of comparison screenshots
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/now', q = process.argv[3] || '?noauto';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
  await p.goto('http://localhost:5230/' + q); await p.waitForTimeout(3000);
  const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${n}.png` }); };
  await shot('01-menu');
  await p.click('.go'); await p.waitForTimeout(800);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; });
  await shot('02-deploy');
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 60 * 25; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  await shot('03-battle-25s');
  await p.evaluate(() => { const g = window.__game(); const pl = g.player; pl.pos.set(-6, 0, -18); g.camYaw = 0.25; g.camPitch = -0.08; for (let i = 0; i < 30; i++) { pl.protectT = 1; g.update(1 / 60); } });
  await shot('04-point');
  await p.evaluate(() => { const g = window.__game(); const pl = g.player; const d = new pl.pos.constructor(Math.sin(g.camYaw) * 12, 1, Math.cos(g.camYaw) * 12); g.explode(pl.pos.clone().add(d), g.units[20]); g.update(1 / 60); g.update(1 / 60); g.update(1 / 60); });
  await shot('05-explosion');
  await p.evaluate(() => { const g = window.__game(); const v = g.vehicles[0]; if (!v) return; if (v.driver) g.exitVehicle(v.driver); v.driver = null; if (v.claimedBy) { v.claimedBy.claim = null; v.claimedBy = null; } if (!v.alive) g.resetVehicle(v); g.player.pos.copy(v.pos); g.enterVehicle(g.player, v); g.camYaw = 0.6; g.camPitch = -0.12; for (let i = 0; i < 30; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  await shot('06-vehicle');
  await p.evaluate(() => { const g = window.__game(); g.tickets[1] = 0; g.update(1 / 60); });
  await p.waitForTimeout(2600); await shot('07-victory');
  console.log(errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
