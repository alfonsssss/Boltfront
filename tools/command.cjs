// Usage: node tools/command.cjs [port] -> command center at HQ: F opens the map, team orders (attack/hold/auto), FPV drone
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  // 1. command center stands at the HQ, F opens it
  const a = await p.evaluate(() => { const g = window.__game(), u = g.player, C = g.command, H = window.__height;
    for (let i = 0; i < 20; i++) { u.protectT = 99; g.update(1 / 60); }
    const spawn = Math.hypot(u.pos.x - C.pos.x, u.pos.z - C.pos.z);
    u.pos.set(C.pos.x + 3.2, H(C.pos.x + 3.2, C.pos.z) + 0.1, C.pos.z); u.vel?.set?.(0, 0, 0);
    for (let i = 0; i < 5; i++) { u.protectT = 99; g.update(1 / 60); }
    const near = g.nearCommand; window.__input.usePressed = true; u.protectT = 99; g.update(1 / 60);
    return { spawn: +spawn.toFixed(1), near }; });
  await p.waitForTimeout(400);
  const open = await p.evaluate(() => !!window.__cmd());
  log('command center near the spawn, F opens it', { ...a, open }, a.spawn < 30 && a.near && open);
  await p.screenshot({ path: 'shots/gameplay/command-map.png' });
  // 2. ATTACK an enemy point
  const tgt = await p.evaluate(() => { const g = window.__game(); return g.points.findIndex((s, i) => s.owner !== 0 && !g.locked(i)); });
  await p.click(`.cmd .pt[data-pt="${tgt}"]`); await p.click('.cmd .atk'); await p.waitForTimeout(200);
  const atk = await p.evaluate((t) => { const g = window.__game(); for (let i = 0; i < 30; i++) { g.player.protectT = 99; g.update(1 / 60); }
    const o = g.tactics.orders[0]; const bots = g.units.filter((u) => u.team === 0 && u.alive && !u.isPlayer && g.tactics.orderOf(u));
    return { order: g.command.order, groups: o.map((x) => x.pt + ':' + x.tactic), botsOnIt: bots.filter((u) => g.tactics.orderOf(u).pt === t).length, bots: bots.length, closed: !window.__cmd() }; }, tgt);
  log('ATTACK sends every group to the point', atk, atk.order && atk.order.kind === 'attack' && atk.botsOnIt === atk.bots && atk.closed);
  // let them walk there a bit: average distance to the point should fall
  const walk = await p.evaluate((t) => { const g = window.__game(), o = g.tactics.orders[0].find((x) => x.pt === t && x.tactic === 'assault'), P = { x: o.wx, z: o.wz };
    const dist = () => { const bs = g.units.filter((u) => u.team === 0 && u.alive && !u.isPlayer && !u.squad); return bs.reduce((s, u) => s + Math.hypot(u.pos.x - P.x, u.pos.z - P.z), 0) / Math.max(1, bs.length); };
    const d0 = dist(); for (let i = 0; i < 60 * 15; i++) { g.player.protectT = 99; g.update(1 / 60); } return { d0: Math.round(d0), d15: Math.round(dist()) }; }, tgt);
  log('team moves toward the ordered point', walk, walk.d15 < walk.d0 - 15);
  // 3. HOLD + AUTO
  const hold = await p.evaluate(() => { const g = window.__game(); const own = g.points.findIndex((s) => s.owner === 0); const pt = own >= 0 ? own : 2;
    g.command.setOrder({ pt, kind: 'hold' }); g.update(1 / 60);
    const o = g.tactics.orders[0]; const r = { pt, defend: o.filter((x) => x.pt === pt && x.tactic === 'defend').length, groups: o.length };
    g.command.setOrder(null); g.update(1 / 60); r.autoKinds = [...new Set(g.tactics.orders[0].map((x) => x.tactic))]; return r; });
  log('HOLD makes most groups defend, AUTO hands back', hold, hold.defend >= Math.floor(hold.groups / 2) && hold.autoKinds.length > 0);
  // 4. FPV drone: launch, thermal, gun, crash
  const C0 = await p.evaluate(() => { const g = window.__game(), C = g.command, u = g.player, H = window.__height;
    u.pos.set(C.pos.x + 3.2, H(C.pos.x + 3.2, C.pos.z) + 0.1, C.pos.z); u.hp = 100; u.protectT = 99; g.update(1 / 60); window.__input.usePressed = true; g.update(1 / 60); return 1; });
  await p.waitForTimeout(300); await p.click('.cmd .fpv'); await p.waitForTimeout(200);
  const d = await p.evaluate(() => { const g = window.__game(), C = g.command, D = C.drone, I = window.__input;
    const r = { on: D.on, thermal: document.body.classList.contains('thermal') };
    g.update(1 / 60); r.enemyWhite = g.units.filter((u) => u.alive && u.team === 1).every((u) => u.model.uni.uFlash.value > 0.8);
    // put an enemy 25 m in front of the drone and shoot it
    const e = g.units.find((u) => u.alive && u.team === 1 && !u.vehicle);
    g.camPitch = 0; const fx = Math.sin(g.camYaw), fz = Math.cos(g.camYaw);
    const H = window.__height;
    e.pos.set(D.pos.x + fx * 16, 0, D.pos.z + fz * 16); e.pos.y = H(e.pos.x, e.pos.z);
    const dy = e.pos.y + 1.2 - D.pos.y; g.camPitch = Math.atan2(dy, 25);
    const hp0 = e.hp; I.fire = true; const a0 = D.ammo;
    for (let i = 0; i < 60; i++) { g.player.protectT = 99; e.pos.set(D.pos.x + fx * 16, 0, D.pos.z + fz * 16); e.pos.y = H(e.pos.x, e.pos.z); e.vel.set(0, 0, 0); e.vy = 0; D.pos.y = Math.max(H(D.pos.x, D.pos.z) + 1, e.pos.y + 2.5); g.camPitch = Math.atan2(e.pos.y + 1.2 - D.pos.y, 16); D.speed = 0.01; g.update(1 / 60); }
    I.fire = false; r.ammoUsed = a0 - D.ammo; r.hits = D.hits; r.enemyHurt = !e.alive || e.hp < hp0;
    r.dbg = { dist: +Math.hypot(e.pos.x - D.pos.x, e.pos.z - D.pos.z).toFixed(1), dy: +(e.pos.y - D.pos.y).toFixed(1), alive: e.alive, veh: !!e.vehicle };
    return r; });
  await p.waitForTimeout(400); await p.screenshot({ path: 'shots/gameplay/fpv-thermal.png' });
  log('drone launches with thermal view, enemies white', d, d.on && d.thermal && d.enemyWhite);
  log('drone gun: 60 rounds, hits enemies', d, d.ammoUsed > 5 && d.ammoUsed <= 20 && d.hits > 0 && d.enemyHurt);
  const crash = await p.evaluate(() => { const g = window.__game(), C = g.command, D = C.drone; g.camPitch = -1.2; let t = 0;
    const booms = g.fx ? 0 : 0; const near = () => g.units.filter((u) => u.alive && u.team === 1).length;
    while (D.on && t < 20) { g.player.protectT = 99; g.update(1 / 60); t += 1 / 60; }
    return { off: !D.on, t: +t.toFixed(1), cd: Math.round(C.droneCd), thermal: document.body.classList.contains('thermal') }; });
  log('drone explodes when it hits the ground, cooldown starts', crash, crash.off && crash.cd > 40 && !crash.thermal);
  // 5. ramming an enemy explodes and kills it
  const ram = await p.evaluate(() => { const g = window.__game(), C = g.command, D = C.drone, H = window.__height; C.droneCd = 0;
    if (!C.launch()) return { launched: false };
    const e = g.units.find((u) => u.alive && u.team === 1 && !u.vehicle); g.camPitch = 0;
    D.pos.y = H(D.pos.x, D.pos.z) + 8; const fx = Math.sin(g.camYaw), fz = Math.cos(g.camYaw);
    const ex = D.pos.x + fx * 12, ez = D.pos.z + fz * 12, ey = D.pos.y - 1.2;
    let t = 0; while (D.on && t < 6) { e.pos.set(ex, ey, ez); e.protectT = 0; g.player.protectT = 99; g.update(1 / 60); t += 1 / 60; }
    return { launched: true, off: !D.on, t: +t.toFixed(2), enemyDead: !e.alive }; });
  log('ramming an enemy detonates the drone and kills it', ram, ram.launched && ram.off && ram.enemyDead && ram.t < 1.5);
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? fails + ' FAIL' : 'ALL OK'); await b.close();
})();
