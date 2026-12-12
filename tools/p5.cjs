// Usage: node tools/p5.cjs <outDir> -> phase-5 checks: building blown down, heli fly/shoot down/crash, bot pilots, daily rotation, chaos
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gameplay'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (name, val, c) => { if (!c) fails++; console.log(name, JSON.stringify(val), c ? 'OK' : 'FAIL'); };
  const step = (n, fn) => p.evaluate(([n, fn]) => { const g = window.__game(); const f = fn ? eval(fn) : null; for (let i = 0; i < n; i++) { if (f) f(g); g.update(1 / 60); } }, [n, fn ? fn.toString() : null]);
  const prot = (g) => { g.player.protectT = 99; };
  // --- daily challenges rotate by date
  const days = {};
  for (const d of ['2026-12-12', '2026-12-13', '2026-12-14']) {
    await p.goto(`http://localhost:5230/?noauto&map=sunset&day=${d}`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(2500);
    days[d] = await p.evaluate(() => window.__daily().ids.join());
  }
  const vals = Object.values(days);
  log('daily challenges differ per date', days, new Set(vals).size === 3 && new Set(vals.map((v) => v.split(',')[1] + v.split(',')[2])).size > 1 && vals.every((v) => v.split(',').length === 3));
  await p.goto('http://localhost:5230/?noauto&map=sunset&day=2026-12-12'); await p.waitForTimeout(2500);
  const same = await p.evaluate(() => window.__daily().ids.join());
  log('same date gives same challenges (stable)', same, same === days['2026-12-12']);
  await p.screenshot({ path: `${out}/daily-garage.png` });
  // --- start battle
  await p.click('.go'); await p.waitForTimeout(400);
  await step(60, prot);
  // daily progress: fake stats so challenge 1 completes -> payout
  const dp = await p.evaluate(() => { const g = window.__game(), d = window.__daily(); const xp0 = window.__save().xp; const st = g.stats;
    st.kills += 60; st.heads += 30; st.caps += 20; st.vkills += 10; st.streaks += 10; st.abil += 30; st.assists += 30; st.killsBy = { smg: 30, rocket: 30, rifle: 30 };
    return { xp0, ids: d.ids }; });
  await p.evaluate(() => window.__dailyCheck()); await p.waitForTimeout(500);
  const dp2 = await p.evaluate(() => ({ done: window.__daily().done, xp: window.__save().xp, owned: (window.__save().owned || []).length }));
  log('daily challenges complete in battle and pay out', { ...dp, ...dp2 }, dp2.done.filter(Boolean).length >= 2 && dp2.xp > dp.xp0);
  await p.screenshot({ path: `${out}/daily-banner.png` });
  // --- building: blast it down
  const bl = await p.evaluate(() => { const g = window.__game(), B = g.buildings; const bld = B.list[0]; const n = bld.blocks.length;
    const obs0 = window.__obsCount ? 0 : 0; const ground = bld.blocks.filter((q) => q.obs).length;
    const c = new (g.player.pos.constructor)(bld.x, bld.gy + 2, bld.z);
    g.player.pos.set(bld.x + 22, window.__height(bld.x + 22, bld.z), bld.z); g.camYaw = Math.atan2(bld.x - g.player.pos.x, bld.z - g.player.pos.z); g.camPitch = 0.05;
    return { n, ground, blds: B.list.length, x: bld.x, z: bld.z, gy: bld.gy }; });
  await step(5, prot); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/building-before.png` });
  await p.evaluate((bl) => { const g = window.__game(); const V = g.player.pos.constructor; for (let i = 0; i < 4; i++) g.buildings.blast(new V(bl.x + (i % 2 ? 2 : -2), bl.gy + 1.5, bl.z + (i < 2 ? 2 : -2)), 6, 400, g.fx); }, bl);
  await step(20, prot); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/building-falling.png` });
  await step(300, prot);
  const bl2 = await p.evaluate(() => { const g = window.__game(), B = g.buildings, bld = B.list[0]; return { down: bld.blocks.filter((q) => q.state !== 0).length, total: bld.blocks.length, falling: B.falling, obsLeft: bld.blocks.filter((q) => q.obs).length }; });
  log('building blown down into walkable ruin', bl2, bl2.down === bl2.total && bl2.obsLeft === 0);
  await p.waitForTimeout(300); await p.screenshot({ path: `${out}/building-ruin.png` });
  // rocket (gadget) explosion through game.explode also damages buildings
  const rk = await p.evaluate(() => { const g = window.__game(), B = g.buildings, bld = B.list[1]; const V = g.player.pos.constructor; const d0 = bld.blocks.filter((q) => q.state !== 0).length; for (let i = 0; i < 6; i++) g.explode(new V(bld.x, bld.gy + 1.5, bld.z), g.player, g.playerGad.id === 'rocket' ? g.playerGad : { id: 'rocket', radius: 5, dmg: 140, vMul: 2 }); return { d0, d1: bld.blocks.filter((q) => q.state !== 0).length }; });
  log('explosions (rockets) damage buildings', rk, rk.d1 > rk.d0);
  // --- heli: player flies it
  const hs = await p.evaluate(() => { const g = window.__game(); const h = g.vehicles.find((v) => v.spec.kind === 'heli' && v.team === 0); if (h.driver) g.exitVehicle(h.driver); if (h.claimedBy) { h.claimedBy.claim = null; h.claimedBy = null; } g.resetVehicle(h); g.player.pos.copy(h.pos); g.enterVehicle(g.player, h); const y0 = h.pos.y; window.__input.keys.add('KeyW'); return { y0, has: !!h, cnt: g.vehicles.filter((v) => v.spec.kind === 'heli').length }; });
  await step(180, prot);
  const hs2 = await p.evaluate(() => { const g = window.__game(), h = g.player.vehicle; window.__input.keys.delete('KeyW'); return { kind: h && h.spec.kind, y: h && +h.pos.y.toFixed(1), x: +h.pos.x.toFixed(1), z: +h.pos.z.toFixed(1) }; });
  log('player takes off in heli (W climbs)', { ...hs, ...hs2 }, hs.cnt === 2 && hs2.kind === 'heli' && hs2.y > hs.y0 + 8);
  // strafe + forward (nose down) moves it
  const mv = await p.evaluate(() => { const g = window.__game(), h = g.player.vehicle; const a = h.pos.clone(); g.camPitch = -0.4; window.__input.keys.add('KeyD'); for (let i = 0; i < 120; i++) { g.player.protectT = 99; g.update(1 / 60); } window.__input.keys.delete('KeyD'); g.camPitch = -0.15; return { moved: +a.distanceTo(h.pos).toFixed(1) }; });
  log('heli flies forward and strafes', mv, mv.moved > 15);
  await p.waitForTimeout(300); await p.screenshot({ path: `${out}/heli-fly.png` });
  // rockets
  const rr = await p.evaluate(() => { const g = window.__game(); const r0 = g.rockets.length; window.__input.abilPressed = true; let mx = 0; for (let i = 0; i < 5; i++) { g.player.protectT = 99; g.update(1 / 60); mx = Math.max(mx, g.rockets.length - r0); } return { rockets: mx }; });
  log('heli fires rocket pair (X)', rr, rr.rockets >= 2);
  await step(10, prot); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/heli-rockets.png` });
  // shot down -> crash spin -> explode -> respawns
  const sd = await p.evaluate(() => { const g = window.__game(), h = g.player.vehicle; const e = g.units.find((q) => q.team === 1); g.damageVehicle(h, 5000, e, true); const s = { crashing: h.crash >= 0, alive: h.alive, inVeh: !!g.player.vehicle }; let yaw0 = h.yaw, spun = 0, t = 0;
    for (let i = 0; i < 60 * 9 && h.crash >= 0; i++) { g.update(1 / 60); spun += Math.abs(h.yaw - yaw0); yaw0 = h.yaw; t += 1 / 60; } s.spun = +spun.toFixed(1); s.fallTime = +t.toFixed(1); s.endCrash = h.crash; window.__heli = h; return s; });
  log('heli shot down: crash spin, explodes on impact', sd, sd.crashing && !sd.alive && sd.spun > 3 && sd.endCrash < 0);
  await step(60 * 60, () => {});
  const rs = await p.evaluate(() => { const h = window.__heli; return { alive: h.alive, y: +h.pos.y.toFixed(1), hp: h.hp }; });
  log('heli respawns at base', rs, rs.alive && rs.hp > 800);
  // crash screenshot: shoot down the enemy heli in view
  // --- bot pilots fly helis
  await p.evaluate(() => { const g = window.__game(); if (!g.player.alive) g.respawnPlayer && g.respawnPlayer(); });
  const bp = await p.evaluate(() => { const g = window.__game(); let maxAlt = 0, piloted = 0; for (let i = 0; i < 60 * 60; i++) { g.player.protectT = 99; g.update(1 / 60); for (const v of g.vehicles) if (v.spec.kind === 'heli' && v.driver && !v.driver.isPlayer && v.alive) { piloted++; maxAlt = Math.max(maxAlt, v.pos.y - window.__height(v.pos.x, v.pos.z)); } } return { piloted, maxAlt: +maxAlt.toFixed(1) }; });
  log('bots claim and fly helis', bp, bp.piloted > 60 && bp.maxAlt > 12);
  const bh = await p.evaluate(() => { const g = window.__game(); const h = g.vehicles.find((v) => v.spec.kind === 'heli' && v.driver && !v.driver.isPlayer && v.alive); if (!h) return null; const pl = g.player; if (!pl.alive) return { h: 1 }; pl.vehicle && g.exitVehicle(pl); pl.pos.set(h.pos.x + 30, window.__height(h.pos.x + 30, h.pos.z), h.pos.z); g.camYaw = Math.atan2(h.pos.x - pl.pos.x, h.pos.z - pl.pos.z); g.camPitch = Math.atan2(h.pos.y - pl.pos.y, 30) * 0.9; g.damageVehicle(h, 5000, pl, true); window.__heli2 = h; return { crash: h.crash }; });
  if (bh) { await step(30, prot); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/heli-crash.png` }); }
  // --- chaos: jets and artillery happen (visual only)
  const ch = await p.evaluate(() => { const g = window.__game(), c = g.chaos; c.jetT = 0.01; c.artT = 0.01; let jets = 0, fl = 0; for (let i = 0; i < 60 * 3; i++) { g.player.protectT = 99; g.update(1 / 60); jets = Math.max(jets, c.jets.filter((j) => j.on).length); fl = Math.max(fl, c.flashes.filter((f) => f.on).length); } return { jets, flashes: fl }; });
  log('background chaos: jets + artillery flashes', ch, ch.jets === 2 && ch.flashes >= 1);
  // perf: update cost with everything on
  const perf = await p.evaluate(() => { const g = window.__game(); const t0 = performance.now(); for (let i = 0; i < 300; i++) { g.player.protectT = 99; g.update(1 / 60); } return +((performance.now() - t0) / 300).toFixed(2); });
  log('update ms/frame (helis+buildings+chaos)', perf, perf < 4);
  await p.evaluate(() => { const g = window.__game(); g.player.alive && !g.player.vehicle && (g.camPitch = 0.25); g.chaos.jetT = 0.01; });
  await step(200, prot); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/chaos-sky.png` });
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? `${fails} FAIL` : 'ALL OK');
  await b.close();
})();
