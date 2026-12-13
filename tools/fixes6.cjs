// node tools/fixes6.cjs [port] -> bots wait for deploy, capture ring only when it matters, take a vehicle from a bot, drone blast view, change loadout (redeploy)
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
  await p.evaluate(() => { window.__save().xp = 1e7; });
  const pos = () => p.evaluate(() => window.__game().units.filter((u) => !u.isPlayer).map((u) => [u.pos.x, u.pos.z]));
  const a = await pos(); await p.waitForTimeout(2500); const b2 = await pos();
  const moved = Math.max(...a.map((q, i) => Math.hypot(q[0] - b2[i][0], q[1] - b2[i][1])));
  log('bots stand still behind the start card', { moved: +moved.toFixed(2) }, moved < 0.05);
  await p.click('.go'); await p.waitForTimeout(2500);
  const c = await pos(); const moved2 = Math.max(...b2.map((q, i) => Math.hypot(q[0] - c[i][0], q[1] - c[i][1])));
  log('bots move after deploy', { moved: +moved2.toFixed(1) }, moved2 > 1);
  // capture ring: owned and quiet -> hidden; still capturing -> shown
  const ring = async (ctl, owner) => { await p.evaluate(([ctl, owner]) => { const g = window.__game(), u = g.player; u.protectT = 99; const pt = window.__points[1]; u.pos.set(pt.x, window.__height(pt.x, pt.z), pt.z);
      for (const un of g.units) if (un.team === 1) { un.alive = false; un.respawnT = 999; }
      const s = g.points[1]; s.ctl = ctl; s.owner = owner; }, [ctl, owner]); await p.waitForTimeout(150); return p.evaluate(() => document.querySelector('.capring').classList.contains('show')); };
  const r1 = await ring(1, 0), r2 = await ring(0.3, -1);
  log('capture ring hidden on a secured point, shown while capturing', { secured: r1, capturing: r2 }, !r1 && r2);
  // take a vehicle from a bot driver
  const tv = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input;
    const v = g.vehicles.find((v) => v.alive && v.team === 0 && v.spec.kind !== 'heli'); if (!v) return { none: true };
    const bot = g.units.find((x) => x.team === 0 && !x.isPlayer && x.alive && !x.vehicle); if (v.driver) g.exitVehicle(v.driver); g.enterVehicle(bot, v);
    u.pos.set(v.pos.x + v.spec.half[0] + 1.5, v.pos.y, v.pos.z); u.protectT = 99; g.update(1 / 60);
    const near = g.nearVehicle === v; I.usePressed = true; g.update(1 / 60);
    return { near, player: u.vehicle === v, botOut: bot.vehicle === null && bot.model.root.visible }; });
  log('F takes a vehicle from a bot (bot gets out)', tv, tv.near && tv.player && tv.botOut);
  await p.evaluate(() => { const g = window.__game(); g.exitVehicle(g.player); });
  // drone blast view
  const dr = await p.evaluate(() => { const g = window.__game(), u = g.player; u.protectT = 99; g.camYaw = 0.7; g.camPitch = 0;
    g.fpv.launch(u); for (let i = 0; i < 30; i++) { g.update(1 / 60); g.updateCamera(1 / 60); }
    g.fpv.endDrone(true); g.update(1 / 60); g.updateCamera(1 / 60);
    const cam = g.camera.position, during = { after: +g.fpv.after.toFixed(2), dist: +cam.distanceTo(u.pos).toFixed(1) };
    for (let i = 0; i < 90; i++) { u.protectT = 99; g.update(1 / 60); g.updateCamera(1 / 60); }
    return { during, after: g.fpv.after, yaw: +g.camYaw.toFixed(2), back: +g.camera.position.distanceTo(u.pos).toFixed(1) }; });
  log('drone blast is shown ~1.3 s, then back to the robot', dr, dr.during.after > 1 && dr.during.dist > 4 && dr.after === 0 && dr.yaw === 0.7 && dr.back < 3);
  // change loadout from the pause menu
  const t0 = await p.evaluate(() => ({ t: window.__game().tickets[0], k: window.__game().stats.kills, d: window.__game().stats.deaths }));
  await p.keyboard.press('KeyP'); await p.waitForTimeout(300);
  await p.click('.pause .reload'); await p.waitForTimeout(600);
  const h = await p.evaluate(() => document.querySelector('.panel.death h2')?.textContent);
  await p.screenshot({ path: 'shots/gameplay/redeploy.png' });
  const t1 = await p.evaluate(() => ({ t: window.__game().tickets[0], k: window.__game().stats.kills, d: window.__game().stats.deaths, alive: window.__game().player.alive }));
  log('CHANGE LOADOUT counts as a death', { h, t0, t1 }, h === 'REDEPLOY' && !t1.alive && t1.d === t0.d + 1 && t1.k === t0.k && t1.t <= t0.t - 1);
  await p.evaluate(() => { window.__pick('p', 'ak47'); window.__game().player.respawnT = 0; }); await p.waitForTimeout(300); await p.click('.panel.death .go');
  await p.waitForTimeout(400);
  const w = await p.evaluate(() => ({ alive: window.__game().player.alive, prim: window.__game().player.prim.id }));
  log('redeploys with the new gun', w, w.alive && w.prim === 'ak47');
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})();
