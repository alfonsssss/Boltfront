// Usage: node tools/fxshots.cjs <outDir> -> explosion sequence at 12 m, tank + buggy close-ups, damaged vehicle, burning wreck
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/fx';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(800);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; });
  const step = (n) => p.evaluate((n) => { const g = window.__game(); for (let i = 0; i < n; i++) { g.player.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } }, n);
  // explosion at 12 m in front of the player, frames at 0.05 / 0.3 / 1.0 / 2.5 s
  await p.evaluate(() => { const g = window.__game(); const pl = g.player; pl.pos.set(-20, 0, -95); pl.pos.y = window.__height(-20, -95); g.camYaw = 0.6; g.camPitch = 0.05; for (const u of g.units) if (!u.isPlayer) u.pos.x += 300; for (let i = 0; i < 20; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } });
  await p.evaluate(() => { const g = window.__game(); const pl = g.player; const d = new pl.pos.constructor(Math.sin(g.camYaw) * 12, 0, Math.cos(g.camYaw) * 12); const e = pl.pos.clone().add(d); e.y = window.__height(e.x, e.z) + 0.5; g.explode(e, g.units[20]); });
  const white = async () => p.evaluate(() => { const c = document.querySelector('canvas'); const t = document.createElement('canvas'); t.width = 320; t.height = 180; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 320, 180); const d = x.getImageData(0, 0, 320, 180).data; let w = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) w++; return (w / (320 * 180) * 100).toFixed(1) + '%'; });
  const res = {};
  for (const [n, f] of [['a', 3], ['b', 15], ['c', 42], ['d', 90]]) { await step(f); await p.screenshot({ path: `${out}/boom-${n}.png` }); res['boom-' + n] = await white(); }
  // tank close-up with commander, then damaged (fire), then destroyed (burning wreck)
  const veh = async (idx, name, yaw) => {
    await p.evaluate(([idx, yaw]) => { const g = window.__game(); const v = g.vehicles[idx]; if (!v.alive) g.resetVehicle(v); if (v.driver) g.exitVehicle(v.driver); v.driver = null;
      const bot = g.units.find((u) => u.team === v.team && !u.isPlayer && u.alive); g.enterVehicle(bot, v); bot.thinkT = 99;
      v.pos.set(6, 0, -108); v.pos.y = window.__height(6, -108); v.yaw = 2.0; v.tYaw = 2.0;
      const pl = g.player; pl.pos.set(v.pos.x + Math.sin(yaw) * -8, 0, v.pos.z + Math.cos(yaw) * -8); pl.pos.y = window.__height(pl.pos.x, pl.pos.z); g.camYaw = yaw; g.camPitch = -0.08; }, [idx, yaw]);
    await step(20); await p.screenshot({ path: `${out}/${name}.png` });
  };
  const tank = await p.evaluate(() => window.__game().vehicles.findIndex((v) => v.spec.kind === 'tank'));
  const bug = await p.evaluate(() => window.__game().vehicles.findIndex((v) => v.spec.kind === 'buggy'));
  await veh(tank, 'tank', 0.4);
  await p.evaluate((i) => { const g = window.__game(); const v = g.vehicles[i]; v.hp = v.spec.hp * 0.2; }, tank); await step(60); await p.screenshot({ path: `${out}/tank-burning.png` });
  await p.evaluate((i) => { const g = window.__game(); const v = g.vehicles[i]; g.destroyVehicle(v, g.player); }, tank); await step(90); await p.screenshot({ path: `${out}/tank-wreck.png` });
  await veh(bug, 'buggy', 0.9);
  console.log(JSON.stringify(res), errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
