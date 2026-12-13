// Usage: node tools/jet.cjs -> assault jetpack: hold Space to fly, fuel drains and refills, X boost still works
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input; const H = window.__height;
    const st = () => { for (let i = 0; i < 1; i++) { u.protectT = 99; g.update(1 / 60); } };
    for (let i = 0; i < 30; i++) st();
    const out = { kit: u.kit };
    const y0 = u.pos.y - H(u.pos.x, u.pos.z);
    I.keys.add('Space'); I.jumpPressed = true; let maxAlt = 0, t = 0;
    for (; t < 3 && u.fuel > 0; t += 1 / 60) { st(); maxAlt = Math.max(maxAlt, u.pos.y - H(u.pos.x, u.pos.z)); }
    out.flightS = +t.toFixed(2); out.maxAlt = +maxAlt.toFixed(1); out.fuelEnd = +u.fuel.toFixed(2);
    I.keys.delete('Space');
    let land = 0; while (!u.onGround && land < 600) { st(); land++; }
    let refill = 0; while (u.fuel < 0.999 && refill < 1200) { st(); refill++; }
    out.landS = +(land / 60).toFixed(1); out.refillS = +(refill / 60).toFixed(1);
    // X boost uses 45 % fuel
    I.abilPressed = true; st(); out.boostFuel = +u.fuel.toFixed(2); out.boostVy = +u.vy.toFixed(1);
    return out; });
  log('hold Space flies, fuel drains', r, r.kit === 'assault' && r.flightS > 1.4 && r.maxAlt > 6);
  log('refuels on the ground in ~3 s', r, r.refillS > 1.5 && r.refillS < 4);
  log('X boost still works and costs fuel', r, r.boostFuel < 0.6 && r.boostVy > 10);
  await p.evaluate(() => { const g = window.__game(); window.__input.keys.add('Space'); for (let i = 0; i < 70; i++) { g.player.protectT = 99; g.update(1 / 60); } });
  await p.waitForTimeout(300); await p.screenshot({ path: 'shots/gameplay/jetpack-hold.png' });
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? fails + ' FAIL' : 'ALL OK'); await b.close();
})();
