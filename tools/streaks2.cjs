// node tools/streaks2.cjs [port] -> new kill streaks (artillery 6, EMP 8, orbital laser 12) and Titan Mech bullets going to the crosshair
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto(`http://localhost:${port}/?noauto&map=sunset&streak=12`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
  await p.click('.go'); await p.waitForTimeout(300);
  const av = await p.evaluate(() => window.__game().streaks.avail.join(','));
  log('?streak=12 gives all 7 rewards', av, av === 'spy,drone,arty,air,emp,mech,laser');
  // put 6 enemies in a clump 40 m in front of the player, freeze the rest
  const setup = `const g = window.__game(), u = g.player; u.protectT = 1e9; g.autopilot = false;
    g.units.forEach((f) => { if (f.team === 0 && !f.isPlayer) { f.alive = false; f.respawnT = 1e9; f.model.root.visible = false; } });
    const en = g.units.filter((e) => e.team === 1); en.forEach((e, i) => { if (i < 6) { g.spawn(e); const x = u.pos.x + 40 + (i % 3) * 2, z = u.pos.z + Math.floor(i / 3) * 2; e.pos.set(x, window.__height(x, z), z); e.hp = 100; e.protectT = 0; e.thinkT = 99; } else { e.alive = false; e.respawnT = 1e9; } });
    const step = (n) => { for (let i = 0; i < n; i++) { u.protectT = 1e9; en.slice(0, 6).forEach((e, k) => { if (e.alive) { const x = u.pos.x + 40 + (k % 3) * 2, z = u.pos.z + Math.floor(k / 3) * 2; e.pos.set(x, window.__height(x, z), z); e.thinkT = 99; } }); g.update(1 / 30); } };
    const d0 = en.slice(0, 6).reduce((a, e) => a + e.deaths, 0); const dead = () => en.slice(0, 6).reduce((a, e) => a + e.deaths, 0) - d0;`;
  // laser (top of the queue): Z opens the picker, pick the clump
  const las = await p.evaluate(`(() => { ${setup} g.streaks.usePlayer(); const pick = g.streaks.picking && g.streaks.pickId; g.streaks.pickStrike(u.pos.x + 42, u.pos.z + 1); const n0 = g.streaks.lasers.length; step(30 * 9); return { pick, beams: n0, dead: dead(), left: g.streaks.avail.length }; })()`);
  await p.keyboard.press('Escape').catch(() => {});
  log('orbital laser: picker, beam burns the clump', las, las.pick === 'laser' && las.beams === 1 && las.dead >= 4);
  // mech is next in the queue: skip it, test EMP directly
  const emp = await p.evaluate(`(() => { ${setup} const v = g.vehicles.find((v) => v.alive && v.team === 1 && v.spec.kind !== 'heli'); if (v) { v.pos.set(u.pos.x + 30, v.pos.y, u.pos.z); }
    g.streaks.avail = ['emp']; g.streaks.usePlayer(); step(2);
    const e0 = en[0], r = { emped: en.slice(0, 6).filter((e) => e.empT > g.time).length, veh: v ? (v.empT ?? 0) > g.time : 'none', left: g.streaks.avail.length };
    const f0 = e0.fireT; g.botFire(e0, u); r.botBlocked = e0.fireT === 0.4; return r; })()`);
  log('EMP: enemies + vehicle near you go offline, bot cannot fire', emp, emp.emped === 6 && emp.veh === true && emp.botBlocked && emp.left === 0);
  const arty = await p.evaluate(`(() => { ${setup} en.forEach((e) => { e.empT = -99; }); g.streaks.avail = ['arty']; g.streaks.usePlayer(); const pick = g.streaks.pickId; g.streaks.pickStrike(u.pos.x + 42, u.pos.z + 1); step(30 * 7); return { pick, dead: dead(), active: g.streaks.artys.length }; })()`);
  log('artillery: picker, 12 shells hit the spot', arty, arty.pick === 'arty' && arty.dead >= 3 && arty.active === 0);
  // mech: bullets go from the muzzle to the point under the crosshair
  const mech = await p.evaluate(`(() => { const g = window.__game(), u = g.player; u.protectT = 1e9; g.streaks.avail = ['mech']; g.streaks.usePlayer(); for (let i = 0; i < 150; i++) { u.protectT = 1e9; g.update(1 / 30); g.updateCamera(1 / 30); }
    const m = g.streaks.mechs[0]; if (!m) return { none: true }; if (u.vehicle !== m.v) { if (m.v.driver) g.exitVehicle(m.v.driver); if (u.vehicle) g.exitVehicle(u); g.enterVehicle(u, m.v); } window.__dbg = [m.v.driver === u, m.v.alive];
    g.camYaw += 0.5; g.camPitch = -0.08; const I = window.__input; const errs = [];
    const orig = g.vehicleFire.bind(g); g.vehicleFire = (v, uu, dir) => { const o = g.camera.position.clone(), cd = new THREE_V(); };
    return { ok: true }; })()`.replace("const orig = g.vehicleFire.bind(g); g.vehicleFire = (v, uu, dir) => { const o = g.camera.position.clone(), cd = new THREE_V(); };", `
    let got = null; const orig = g.vehicleFire.bind(g); g.vehicleFire = (v, uu, dir, ao) => { if (uu === u) got = dir.clone(); return orig(v, uu, dir, ao); };
    for (let i = 0; i < 4; i++) { g.update(1 / 30); g.updateCamera(1 / 30); }
    I.fire = true; for (let i = 0; i < 20 && !got; i++) { g.update(1 / 30); g.updateCamera(1 / 30); } I.fire = false; g.vehicleFire = orig;
    const cd = g.camera.position.clone(); const dirC = cd.clone().set(0, 0, -1).applyQuaternion(g.camera.quaternion);
    const mz = cd.clone(); m.v.muzzle.getWorldPosition(mz); const hitT = Math.min(window.__T.rayHitWorld(g.camera.position, dirC, 300), 300); const aim = g.camera.position.clone().addScaledVector(dirC, Math.max(8, hitT));
    if (!got) return { fired: false, veh: u.vehicle && u.vehicle.spec.kind, ft: m.v.fireT, rl: m.v.reloadT, alive: u.alive, emp: m.v.empT, land: m.land, dbg: window.__dbg };
    // distance from the 120 m crosshair point to the bullet line
    const to = aim.clone().sub(mz), along = to.dot(got), miss = to.clone().sub(got.clone().multiplyScalar(along)).length();
    const to2 = g.vAim.clone().sub(mz), al2 = to2.dot(got), miss2 = to2.clone().sub(got.clone().multiplyScalar(al2)).length();
    return { fired: true, miss: +miss.toFixed(2), at: Math.round(hitT), missGameAim: +miss2.toFixed(2), gameAimDist: Math.round(g.vAim.distanceTo(g.camera.position)) };`));
  log('Titan Mech bullets go to the crosshair', mech, mech.fired && mech.miss < 1.5);
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})();
