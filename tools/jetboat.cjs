// node tools/jetboat.cjs [mapid] -> player flies the jet (takeoff, climb, bomb) and drives the boat; bots use theirs for 60 s (shots/jetboat/)
const { chromium } = require('playwright');
const mapid = process.argv[2] || 'island';
(async () => {
  require('fs').mkdirSync('shots/jetboat', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:5230/?noauto&map=sunset&mapid=${mapid}`); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(400);
  const step = (sec) => p.evaluate((sec) => { const g = window.__game(); for (let i = 0; i < Math.round(sec * 60); i++) { g.update(1 / 60); g.updateCamera(1 / 60); } }, sec);
  const out = {};
  // --- player jet
  out.jet0 = await p.evaluate(() => { const g = window.__game(), u = g.player; const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; u.protectT = 999;
    const v = g.vehicles.find((x) => x.team === 0 && x.spec.kind === 'jet'); g.enterVehicle(u, v); window.__input.keys.add('KeyW'); g.camPitch = 0.2; g.camYaw = v.yaw; return { x: Math.round(v.pos.x), z: Math.round(v.pos.z) }; });
  await step(3);
  out.jet3s = await p.evaluate(() => { const v = window.__game().player.vehicle; return v ? { air: v.air, speed: Math.round(v.speed), alt: Math.round(v.pos.y - window.__height(v.pos.x, v.pos.z)) } : 'not in jet'; });
  await step(3); await p.waitForTimeout(500); await p.screenshot({ path: 'shots/jetboat/jet-climb.jpg', type: 'jpeg', quality: 80 });
  out.jet6s = await p.evaluate(() => { const v = window.__game().player.vehicle; return v ? { air: v.air, speed: Math.round(v.speed), alt: Math.round(v.pos.y - window.__height(v.pos.x, v.pos.z)) } : 'not in jet'; });
  out.bomb = await p.evaluate(() => { const g = window.__game(), v = g.player.vehicle; if (!v) return 'no jet'; const n0 = g.rockets.length; g.camPitch = -0.1; window.__input.abilPressed = true; g.update(1 / 60); return g.rockets.length - n0; });
  await step(2.5); await p.waitForTimeout(300); await p.screenshot({ path: 'shots/jetboat/jet-bomb.jpg', type: 'jpeg', quality: 80 });
  // --- player boat
  out.boat = await p.evaluate(() => { const g = window.__game(), u = g.player; window.__input.keys.delete('KeyW'); if (u.vehicle) g.exitVehicle(u);
    const v = g.vehicles.find((x) => x.team === 0 && x.spec.kind === 'boat'); u.pos.set(v.pos.x, 3, v.pos.z); g.enterVehicle(u, v); window.__input.keys.add('KeyW'); g.camYaw = v.yaw; g.camPitch = -0.15; g._b0 = v.pos.clone(); return { x: Math.round(v.pos.x), z: Math.round(v.pos.z), h: +window.__height(v.pos.x, v.pos.z).toFixed(1) }; });
  await step(4); await p.waitForTimeout(500); await p.screenshot({ path: 'shots/jetboat/boat.jpg', type: 'jpeg', quality: 80 });
  out.boat4s = await p.evaluate(() => { const g = window.__game(), v = g.player.vehicle; return v ? { moved: Math.round(v.pos.distanceTo(g._b0)), speed: Math.round(v.speed), ground: +window.__height(v.pos.x, v.pos.z).toFixed(1) } : 'not in boat'; });
  // --- exit boat lands on dry ground
  out.exit = await p.evaluate(() => { const g = window.__game(), u = g.player; window.__input.keys.delete('KeyW'); g.exitVehicle(u); return { h: +window.__height(u.pos.x, u.pos.z).toFixed(1) }; });
  // --- bots: 60 s of autopilot battle
  out.bots = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; const log = { jetAirMax: [0, 0], jetCrash: 0, boatMoved: [0, 0], vkills: 0 };
    const jets = g.vehicles.filter((v) => v.spec.kind === 'jet'), boats = g.vehicles.filter((v) => v.spec.kind === 'boat'); const b0 = boats.map((v) => v.pos.clone());
    for (let i = 0; i < 60 * 60; i++) { g.update(1 / 60); jets.forEach((v) => { if (v.alive && v.air && v.driver && !v.driver.isPlayer) log.jetAirMax[v.team] = Math.max(log.jetAirMax[v.team], Math.round(v.pos.y - window.__height(v.pos.x, v.pos.z))); if (v.alive === false && v._c !== 1) { v._c = 1; log.jetCrash++; } if (v.alive) v._c = 0; });
      boats.forEach((v, k) => { log.boatMoved[v.team] = Math.max(log.boatMoved[v.team], Math.round(v.pos.distanceTo(b0[k]))); }); }
    log.drivers = g.vehicles.filter((v) => v.spec.kind === 'jet' || v.spec.kind === 'boat').map((v) => v.spec.kind + v.team + ':' + (v.driver ? 'manned' : 'empty') + (v.alive ? '' : ' (wreck)'));
    return log; });
  console.log(JSON.stringify(out), errs.length ? errs.slice(0, 3) : 'no errors'); await b.close();
})();
