// node tools/loadout.cjs [port] -> pistols (slot switch), workshop attachments, Medic beacon, Drone Pilot (player + bot kamikaze)
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.evaluate(() => { window.__save().xp = 1e7; });
  // workshop tab: pick M4, put a 3x scope + suppressor + extended mag on it
  await p.click('.ltabs [data-tab="gear"]'); await p.click('.wpn[data-p="m4"]');
  await p.click('.ltabs [data-tab="work"]'); await p.waitForTimeout(200);
  await p.click('.ws [data-sl="o"][data-v="x3"]'); await p.click('.ws [data-sl="m"][data-v="sup"]'); await p.click('.ws [data-sl="g"][data-v="ext"]');
  await p.waitForTimeout(400); await p.screenshot({ path: 'shots/gameplay/workshop.png' });
  const ws = await p.evaluate(() => ({ att: window.__save().att.m4, prim: window.__game().playerPrim }));
  log('workshop saves attachments and changes the gun', { att: ws.att, key: ws.prim.key, mag: ws.prim.mag, fov: ws.prim.zoomFov, sup: ws.prim.sup }, ws.att.o === 'x3' && ws.prim.key === 'm4|o:x3|m:sup|g:ext' && ws.prim.mag === 45 && ws.prim.zoomFov === 30 && ws.prim.sup);
  await p.click('.ltabs [data-tab="gear"]'); await p.click('.wpn[data-k="medic"]'); await p.click('.wpn[data-q="revolver"]');
  await p.click('.go'); await p.waitForTimeout(500);
  const sl = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input; const st = (n) => { for (let i = 0; i < n; i++) { u.protectT = 99; g.update(1 / 60); } };
    st(20); const r = { p0: u.prim.id, mag0: u.mag };
    u.mag = 10; I.slotReq = 1; st(2); r.p1 = u.prim.id; r.mag1 = u.mag; u.mag = 3;
    I.slotReq = 0; st(2); r.back = u.prim.id; r.magBack = u.mag; I.slotReq = 1; st(2); r.secKept = u.mag;
    I.wheel = 1; st(1); r.wheelTo = u.weapon; I.wheel = 1; st(1); r.wheel2 = u.prim.id + '/' + u.weapon;
    return r; });
  log('key 1/2 switch gun and pistol, each keeps its magazine', sl, sl.p0 === 'm4' && sl.p1 === 'revolver' && sl.mag1 === 6 && sl.back === 'm4' && sl.magBack === 10 && sl.secKept === 3 && sl.wheelTo === 1 && sl.wheel2 === 'm4/0');
  const fire = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input; g.setSlot(1); u.fireT = 0; const m0 = u.mag; I.fire = true; for (let i = 0; i < 3; i++) { u.protectT = 99; g.update(1 / 60); } I.fire = false; for (let i = 0; i < 30; i++) g.update(1 / 60); return { shot: m0 - u.mag }; });
  log('pistol fires', fire, fire.shot === 1);
  // medic beacon heals
  const med = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input;
    const mate = g.units.find((o) => o.team === 0 && !o.isPlayer && o.alive && !o.vehicle); mate.pos.copy(u.pos).x += 2; u.hp = 40; mate.hp = 30;
    u.abilCd = 0; I.abilPressed = true; for (let i = 0; i < 60 * 3; i++) { u.protectT = 99; mate.protectT = 99; mate.pos.set(u.pos.x + 2, u.pos.y, u.pos.z); g.update(1 / 60); }
    return { kit: u.kit, hp: Math.round(u.hp), mate: Math.round(mate.hp), cd: Math.round(u.abilCd) }; });
  log('medic beacon repairs you and teammates', med, med.kit === 'medic' && med.hp > 75 && med.mate > 65 && med.cd > 10);
  // drone pilot: player flies an FPV drone from where it stands
  const pil = await p.evaluate(() => { const g = window.__game(); g.playerKit = 'pilot'; const u = g.player; u.alive = false; g.spawn(u); g.equipPlayer();
    const I = window.__input; for (let i = 0; i < 10; i++) { u.protectT = 99; g.update(1 / 60); }
    const p0 = u.pos.clone(); u.abilCd = 0; I.abilPressed = true; g.update(1 / 60);
    const r = { kit: u.kit, on: g.fpv.drone.on, thermal: document.body.classList.contains('thermal'), cd: Math.round(u.abilCd) };
    g.camPitch = 0.1; for (let i = 0; i < 60; i++) { u.protectT = 99; g.update(1 / 60); }
    r.flew = Math.round(g.fpv.drone.pos.distanceTo(p0)); r.bodyStayed = u.pos.distanceTo(p0) < 0.5;
    I.usePressed = true; g.update(1 / 60); r.off = !g.fpv.drone.on; r.yawBack = Math.abs(g.camYaw - g.fpv.drone.yaw0) < 1e-6; return r; });
  log('drone pilot: X flies the FPV drone, F detonates', pil, pil.kit === 'pilot' && pil.on && pil.thermal && pil.cd >= 39 && pil.flew > 15 && pil.bodyStayed && pil.off && pil.yawBack);
  // bot pilot: kamikaze drone homes in and explodes on its target
  const kam = await p.evaluate(() => { const g = window.__game(), H = window.__height;
    const bot = g.units.find((o) => o.team === 1 && o.alive && !o.vehicle), t = g.units.find((o) => o.team === 0 && !o.isPlayer && o.alive && !o.vehicle);
    t.pos.set(bot.pos.x + 30, 0, bot.pos.z); t.pos.y = H(t.pos.x, t.pos.z); t.hp = 100;
    g.fpv.launchBot(bot, t); let s = 0; while (g.fpv.kamis.some((k) => k.alive) && s < 600) { t.pos.set(bot.pos.x + 30, H(bot.pos.x + 30, bot.pos.z), bot.pos.z); t.protectT = 0; g.update(1 / 60); s++; }
    return { secs: +(s / 60).toFixed(1), targetHurt: !t.alive || t.hp < 100 }; });
  log('bot pilot drone flies to its target and explodes', kam, kam.secs < 4 && kam.targetHurt);
  const shoot = await p.evaluate(() => { const g = window.__game(); const bot = g.units.find((o) => o.team === 1 && o.alive && !o.vehicle);
    g.fpv.launchBot(bot, g.player); const k = g.fpv.kamis.find((q) => q.alive); const o = k.pos.clone().add({ x: 0, y: 0, z: -10 }); const d = { x: 0, y: 0, z: 1 };
    const r = g.rayTargets(o, new o.constructor(0, 0, 1), 50, 0); const hitIt = r.kami === k; g.fpv.hitKami(k, 40); return { hitIt, down: !k.alive }; });
  log('kamikaze drones can be shot down', shoot, shoot.hitIt && shoot.down);
  const bots = await p.evaluate(() => { const g = window.__game(); const ks = {}; for (const u of g.units) if (!u.isPlayer) ks[u.kit] = (ks[u.kit] || 0) + 1; const guns = {}; for (const u of g.units) if (!u.isPlayer) guns[u.prim.id] = 1; return { ks, guns: Object.keys(guns).length }; });
  log('bots use all classes and many guns', bots, Object.keys(bots.ks).length === 6 && bots.guns >= 6);
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? fails + ' FAIL' : 'ALL OK'); await b.close();
})();
