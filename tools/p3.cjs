// Usage: node tools/p3.cjs <outDir> -> phase-3 checks: every kill-streak reward for the player (via ?streak=10) and for bots, mech, airstrike map, perf
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gameplay'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (name, val, c) => { if (!c) fails++; console.log(name, JSON.stringify(val), c ? 'OK' : 'FAIL'); };
  const step = (n, fn) => p.evaluate(([n, fn]) => { const g = window.__game(); const f = fn ? eval(fn) : null; for (let i = 0; i < n; i++) { if (f) f(g); g.update(1 / 60); } }, [n, fn ? fn.toString() : null]);
  await p.goto('http://localhost:5230/?noauto&map=sunset&streak=10'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(400);
  await step(120, (g) => { g.player.protectT = 99; });
  const av = await p.evaluate(() => window.__game().streaks.avail.join());
  log('?streak=10 gives all rewards', av, av === 'spy,drone,arty,air,emp,mech');
  await p.screenshot({ path: `${out}/streak-hud.png` });
  // --- mech (top of the queue)
  await p.evaluate(() => { const g = window.__game(); const u = g.player; u.pos.set(0, 0, 60); u.pos.y = window.__height(0, 60); u.yaw = g.camYaw = Math.PI; window.__input.streakPressed = true; });
  await step(25, (g) => { g.player.protectT = 99; });
  await p.waitForTimeout(300); await p.screenshot({ path: `${out}/mech-drop.png` });
  await step(260, (g) => { g.player.protectT = 99; });
  const mech = await p.evaluate(() => { const g = window.__game(), v = g.player.vehicle; return { kind: v && v.spec.kind, hp: v && v.hp, h: v && +v.root.position.y.toFixed(1) }; });
  log('mech lands and player pilots it', mech, mech.kind === 'mech' && mech.hp > 1300);
  // rockets + stomp + bots prioritise the mech
  const mw = await p.evaluate(() => { const g = window.__game(), v = g.player.vehicle, I = window.__input; const r0 = g.rockets.length; I.abilPressed = true; let mx = 0; for (let i = 0; i < 50; i++) { g.player.protectT = 99; g.update(1 / 60); mx = Math.max(mx, g.rockets.length - r0); }
    const e = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle); e.protectT = 0; e.hp = 100; e.pos.set(v.pos.x + 3, v.pos.y, v.pos.z); I.jumpPressed = true; g.update(1 / 60); const eh = e.alive ? e.hp : 0;
    // a bot that sees both a robot and the mech goes for the mech
    const bot = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle && q !== e); const near = g.units.find((q) => q.team === 0 && !q.isPlayer && q.alive && !q.vehicle);
    bot.pos.set(v.pos.x + 30, v.pos.y, v.pos.z); bot.yaw = -Math.PI / 2; near.pos.set(v.pos.x + 18, v.pos.y, v.pos.z + 2); near.protectT = 99;
    const t = g.findTarget(bot, 95);
    return { rockets: mx, stompHp: Math.round(eh), botTarget: t && t.vehicle ? t.vehicle.spec.kind : t ? 'robot' : null }; });
  log('mech salvo (6 rockets) + stomp + bots target mech', mw, mw.rockets >= 5 && mw.stompHp < 60 && mw.botTarget === 'mech');
  await step(30, (g) => { g.player.protectT = 99; }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/mech-pilot.png` });
  // mech lifetime ends -> blows up, player gets out, wreck removed later
  const life = await p.evaluate(() => { const g = window.__game(); const m = g.streaks.mechs[0]; m.t = 0.05; for (let i = 0; i < 10; i++) { g.player.protectT = 99; g.update(1 / 60); } const a = { alive: m.v.alive, inVeh: !!g.player.vehicle, playerAlive: g.player.alive };
    for (let i = 0; i < 60 * 15; i++) { g.player.protectT = 99; g.update(1 / 60); } a.removed = !g.vehicles.includes(m.v); return a; });
  log('mech expires (45 s), explodes, wreck removed', life, !life.alive && !life.inVeh && life.playerAlive && life.removed);
  // --- airstrike: Z opens the map, pick a spot
  await p.evaluate(() => { const st = window.__game().streaks; st.avail = st.avail.filter((x) => x !== 'emp' && x !== 'arty'); window.__input.streakPressed = true; }); // new streaks have their own test (streaks2.cjs)
  await step(2, (g) => { g.player.protectT = 99; }); await p.waitForTimeout(300);
  const pick = await p.evaluate(() => !!document.querySelector('.strike .sm'));
  await p.screenshot({ path: `${out}/airstrike-map.png` });
  log('airstrike map picker opens', pick, pick);
  const st = await p.evaluate(() => { const g = window.__game(); const T = g.units.filter((q) => q.team === 1 && q.alive && !q.vehicle).slice(0, 5); const cx = g.player.pos.x + 40, cz = g.player.pos.z - 20; T.forEach((q, i) => { q.pos.set(cx + (i - 2) * 3, window.__height(cx, cz), cz); q.protectT = 0; q.hp = 100; }); window.__strikeAt(cx, cz);
    return { strikes: g.streaks.strikes.length, avail: g.streaks.avail.join(), cx, cz, ids: T.map((q) => q.id), d0: T.map((q) => q.deaths) }; });
  await p.evaluate((st) => { window.__pin = st; }, st);
  const pin = (g) => { g.player.protectT = 99; const s = window.__pin; s.ids.forEach((id, i) => { const q = g.units[id]; if (q.alive && q.deaths === s.d0[i]) { q.pos.x = s.cx + (i - 2) * 2; q.pos.z = s.cz + (i % 2) * 2; } }); };
  await step(70, pin); await p.evaluate(() => { const g = window.__game(); const s = g.streaks.strikes[0]; g.camYaw = Math.atan2(s.x - g.player.pos.x, s.z - g.player.pos.z); g.camPitch = 0.12; });
  await step(60, pin); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/airstrike-jet.png` });
  await step(40, pin); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/airstrike-boom.png` });
  await step(300, pin);
  const sr = await p.evaluate((st) => { const g = window.__game(); return { left: g.streaks.strikes.length, dead: st.ids.filter((id, k) => g.units[id].deaths > st.d0[k]).length }; }, st);
  log('airstrike: 6 bombs in a line kill the group', { ...st, ...sr }, st.strikes === 1 && st.avail === 'spy,drone' && sr.left === 0 && sr.dead >= 4);
  // --- attack drone
  await p.evaluate(() => { const g = window.__game(); g.streaks.avail = ['spy', 'drone']; g.player.ks = 0; window.__input.streakPressed = true; });
  const dr = await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 2; i++) g.update(1 / 60); const d = g.streaks.drones.find((q) => q.alive);
    const e = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle); e.protectT = 0; e.hp = 100; let minHp = 100;
    for (let i = 0; i < 60 * 4; i++) { g.player.protectT = 99; e.pos.set(g.player.pos.x + 15, window.__height(g.player.pos.x + 15, g.player.pos.z), g.player.pos.z); e.protectT = 0; g.update(1 / 60); minHp = Math.min(minHp, e.alive ? e.hp : 0); if (!e.alive) break; }
    // shoot it down: a ray from an enemy's eye at the drone hits it
    const o = d.g.position.clone().add({ x: 0, y: -8, z: 0 }); const dir = d.g.position.clone().sub(o).normalize(); const r = g.rayTargets(o, dir, 50, 1);
    const shooter = g.units.find((q) => q.team === 1); for (let k = 0; k < 20 && d.alive; k++) g.streaks.hitDrone(d, 30, shooter);
    const wasDown = !d.alive; for (let i = 0; i < 60 * 4; i++) g.update(1 / 60);
    return { launched: !!d, enemyHp: Math.round(minHp), rayHitsDrone: r.drone === d, down: wasDown, avail: g.streaks.avail.join() }; });
  log('attack drone shoots enemies and can be shot down', dr, dr.launched && dr.enemyHp < 100 && dr.rayHitsDrone && dr.down && dr.avail === 'spy');
  // --- spy drone
  await p.evaluate(() => { window.__input.streakPressed = true; });
  await step(3, (g) => { g.player.protectT = 99; }); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/spy-drone-minimap.png` });
  const spy = await p.evaluate(() => { const g = window.__game(); return { left: +(g.streaks.spyT[0] - g.time).toFixed(1), avail: g.streaks.avail.length }; });
  log('spy drone: enemies on minimap 15 s', spy, spy.left > 14 && spy.avail === 0);
  // --- bots: streaks fire for bots, at most once a minute per team; enemy warning
  const bots = await p.evaluate(() => { const g = window.__game(); const ev = []; const push = g.events.push.bind(g.events); g.events.push = (e) => { ev.push(e.type + ':' + e.data); return push(e); };
    const b = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle); g.streaks.botCd[1] = 0; b.ks = 9; g.streaks.onKill(b); const m1 = g.streaks.mechs.filter((m) => m.v.team === 1 && m.v.alive).length;
    const b2 = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle && q !== b); b2.ks = 2; g.streaks.onKill(b2); const spy1 = g.streaks.spyT[1] > g.time;
    for (let i = 0; i < 60 * 8; i++) { g.player.protectT = 99; g.update(1 / 60); }
    const m = g.streaks.mechs.find((q) => q.v.team === 1); const pilot = m && m.v.driver ? m.v.driver.name : null; let salvo = false;
    for (let i = 0; i < 60 * 12 && m && m.v.alive; i++) { g.player.protectT = 99; g.update(1 / 60); if (m.salvoCd > 0) salvo = true; }
    g.events.push = push; return { mech: m1, pilot, salvoUsed: salvo, cooldownBlocksSecond: !spy1, warn: ev.filter((x) => x.startsWith('enemyStreak')).join() }; });
  log('bot team streak: mech piloted by bot, cooldown 60 s, enemy warning', bots, bots.mech === 1 && !!bots.pilot && bots.cooldownBlocksSecond && bots.warn.includes('TITAN MECH'));
  // --- perf: 30 v 30, airstrike + mech + drone vs plain
  await p.evaluate(() => { const s = window.__save(); s.opts.teamSize = 30; localStorage.setItem('boltfront_v1', JSON.stringify(s)); });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(300);
  const perf = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; for (let i = 0; i < 60 * 40; i++) g.update(1 / 60);
    const run = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) g.update(1 / 60); return (performance.now() - t0) / n; };
    const base = run(300);
    const e = g.units.filter((q) => q.team === 1 && q.alive); const c = e[0].pos; g.streaks.airstrike(g.player, c.x, c.z); g.streaks.dropMech(e[1] ?? e[0]); g.streaks.launchDrone(g.player); g.streaks.airstrike(e[2], g.player.pos.x, g.player.pos.z);
    const busy = run(300); g.autopilot = false; return { units: g.units.length, baseMs: +base.toFixed(2), busyMs: +busy.toFixed(2) }; });
  log('perf: update() cost with airstrike+mech+drone, 60 robots', perf, perf.units >= 60 && perf.busyMs < perf.baseMs * 1.5 + 0.5);
  await p.evaluate(() => { const s = window.__save(); s.opts.teamSize = 16; localStorage.setItem('boltfront_v1', JSON.stringify(s)); });
  console.log('page errors', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL OK');
  await b.close();
})();
