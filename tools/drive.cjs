const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack.split('\n')[1]));
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000); await p.click('.go');
  await p.evaluate(() => { const g = window.__game(); const v = g.vehicles[0]; if (v.driver) g.exitVehicle(v.driver); if (v.claimedBy) { v.claimedBy.claim = null; v.claimedBy = null; } v.driver = null; g.player.pos.set(v.pos.x + 3, v.pos.y, v.pos.z); for (let i = 0; i < 10; i++) g.update(1 / 60); });
  await p.waitForTimeout(400); await p.screenshot({ path: 'shots/v0-near.png' });
  await p.keyboard.press('KeyF'); await p.waitForTimeout(300);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(2500); await p.keyboard.down('KeyD'); await p.waitForTimeout(800); await p.keyboard.up('KeyD');
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 60 * 6; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  const info = await p.evaluate(() => { const g = window.__game(); const v = g.player.vehicle; return v ? `in ${v.spec.name} at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)} speed ${v.speed.toFixed(1)} yaw ${v.yaw.toFixed(2)}` : 'not in vehicle'; });
  console.log(info);
  await p.screenshot({ path: 'shots/v1-drive.png' });
  await p.keyboard.up('KeyW');
  // fire cannon
  await p.evaluate(() => { const g = window.__game(); const v = g.player.vehicle; v.fireT = 0; const d = new (v.pos.constructor)(Math.sin(v.tYaw), 0.05, Math.cos(v.tYaw)); g.vehicleFire(v, g.player, d.normalize()); for (let i = 0; i < 20; i++) g.update(1/60); });
  await p.waitForTimeout(300); await p.screenshot({ path: 'shots/v2-fire.png' });
  await p.keyboard.press('KeyF'); await p.waitForTimeout(300);
  console.log(await p.evaluate(() => window.__game().player.vehicle ? 'still in' : 'exited ok'));
  await b.close();
})();
