// Usage: node tools/p2.cjs <outDir> -> phase-2 checks: each class ability works for the player and for bots, unlocks save/load, locked items can't be picked
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gameplay'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const ok = (c) => (c ? 'OK' : 'FAIL'); let fails = 0; const log = (name, val, c) => { if (!c) fails++; console.log(name, JSON.stringify(val), ok(c)); };
  // fresh save (rank 1) to test locks
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.screenshot({ path: `${out}/class-select.png` });
  const lock = await p.evaluate(() => { const s = window.__save(); return { rail: window.__pick('p', 'rail'), heavy: window.__pick('k', 'heavy'), gold: window.__pick('s', 'gold'), prim: s.prim, kit: s.kit, skin: s.skin, eng: window.__pick('k', 'engineer') }; });
  log('locked items refused at rank 1', lock, !lock.rail && !lock.heavy && !lock.gold && lock.prim === 'rifle' && lock.kit === 'assault' && !lock.eng);
  await p.click('.wpn[data-p="rail"]'); await p.waitForTimeout(200);
  const ui = await p.evaluate(() => ({ prim: window.__save().prim, lockTxt: document.querySelector('.wpn[data-p="rail"] .lock')?.textContent, next: document.querySelector('.nxt b')?.textContent }));
  log('click on locked card does nothing + lock label + next unlock', ui, ui.prim === 'rifle' && ui.lockTxt === 'Rank 12' && ui.next === 'AK-47');
  // earn XP -> unlocks; save survives a reload
  await p.evaluate(() => { const s = window.__save(); s.xp = 15000; window.__pick('k', 'heavy'); window.__pick('p', 'lmg'); window.__pick('k', 'recon'); window.__pick('p', 'scatter'); window.__pick('s', 'desert'); });
  await p.reload(); await p.waitForTimeout(3000);
  const ld = await p.evaluate(() => { const s = window.__save(); return { xp: s.xp, kit: s.kit, prim: s.prim, skin: s.skin, rail: window.__pick('p', 'rail') }; });
  log('unlocks saved + loaded (xp 15000 = rank 6)', ld, ld.xp === 15000 && ld.kit === 'recon' && ld.prim === 'scatter' && ld.skin === 'standard' && !ld.rail);
  // old save migration: weapons picked before the unlock system stay unlocked
  await p.evaluate(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 500, xp10: true, battles: 3, wins: 1, kills: 9, sens: 1, sound: true, prim: 'rail', gad: 'grenade', opts: { teamSize: 16, tickets: 230, difficulty: 1, vehicles: true, long: false } })));
  await p.reload(); await p.waitForTimeout(3000);
  const mg = await p.evaluate(() => { const s = window.__save(); return { prim: s.prim, gad: s.gad, owned: s.owned, dmr: window.__pick('p', 'dmr'), rail: window.__pick('p', 'rail') }; });
  log('migration keeps old picks', mg, mg.prim === 'rail' && mg.gad === 'grenade' && mg.rail && !mg.dmr);
  // abilities, player: unlock all and test each
  await p.evaluate(() => { const s = window.__save(); s.xp = 99999; });
  await p.click('.ltabs button[data-tab="skins"]'); await p.waitForTimeout(400); await p.click('.wpn[data-s="desert"]'); await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/skins-tab.png` });
  await p.click('.ltabs button[data-tab="gear"]'); await p.waitForTimeout(300);
  await p.click('.go'); await p.waitForTimeout(500);
  const respawnAs = async (kit) => p.evaluate((kit) => { window.__pick('k', kit); const g = window.__game(); g.spawn(g.player); g.player.protectT = 99; g.player.abilCd = 0; for (let i = 0; i < 30; i++) g.update(1 / 60); return g.player.kit; }, kit);
  // assault jetpack
  await respawnAs('assault');
  const jet = await p.evaluate(() => { const g = window.__game(), u = g.player; const y0 = u.pos.y, x0 = u.pos.x, z0 = u.pos.z; window.__input.abilPressed = true; let top = 0; for (let i = 0; i < 120; i++) { g.update(1 / 60); top = Math.max(top, u.pos.y - y0); } return { kit: u.kit, up: +top.toFixed(1), fwd: +Math.hypot(u.pos.x - x0, u.pos.z - z0).toFixed(1), cd: +u.abilCd.toFixed(1), fuel: +u.fuel.toFixed(2) }; });
  log('player jetpack', jet, jet.up >= 6 && jet.up <= 11 && jet.fwd > 4 && jet.fuel < 0.8); // X boost costs fuel (no cooldown since the hold-Space jetpack)
  // engineer mines + repair
  await respawnAs('engineer');
  const eng = await p.evaluate(() => { const g = window.__game(), u = g.player, I = window.__input; const saved = g.units.filter((q) => !q.isPlayer && q.kit === 'engineer'); for (const q of saved) q.kit = 'assault'; const mines = () => g.kits.mines.filter((m) => m.alive && m.owner === u).length;
    let placed = []; for (let k = 0; k < 4; k++) { u.abilCd = 0; u.pos.x += 3; I.abilPressed = true; g.update(1 / 60); placed.push(mines()); }
    const v = g.vehicles.find((q) => q.team === 0 && q.alive); if (v.driver) g.exitVehicle ? g.exitVehicle(v.driver) : (v.driver = null); v.hp = v.spec.hp * 0.4; const hp0 = v.hp;
    u.pos.set(v.pos.x + (v.spec.half[2] + 1.2), v.pos.y, v.pos.z); u.vel.set(0, 0, 0); I.useHeld = true; I.usePressed = true;
    for (let i = 0; i < 90; i++) { u.pos.x = v.pos.x + v.spec.half[2] + 1.2; u.pos.z = v.pos.z; g.update(1 / 60); } I.useHeld = false; g.update(1 / 60); for (const q of saved) q.kit = 'engineer';
    return { placed, rep: +(v.hp - hp0).toFixed(0), inVeh: !!u.vehicle }; });
  log('player mines (max 3) + repair 25 hp/s', eng, eng.placed.join() === '1,2,3,3' && eng.rep >= 25 && eng.rep <= 40 && !eng.inVeh);
  // mine goes off under an enemy
  const boom = await p.evaluate(() => { const g = window.__game(), u = g.player; const m = g.kits.mines.find((q) => q.alive && q.owner === u); m.arm = 0; const e = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle); e.protectT = 0; e.hp = 100; e.pos.set(m.p.x, m.p.y, m.p.z); g.update(1 / 60); return { mineGone: !m.alive, enemyHp: e.alive ? e.hp : 0 }; });
  log('mine triggers on enemy', boom, boom.mineGone && boom.enemyHp < 100);
  // recon drone marks enemies within 35 m
  await respawnAs('recon');
  const rec = await p.evaluate(() => { const g = window.__game(), u = g.player; const e = g.units.filter((q) => q.team === 1 && q.alive && !q.vehicle).slice(0, 3); const c = { x: u.pos.x + 30, z: u.pos.z };
    e[0].pos.set(c.x + 10, e[0].pos.y, c.z); e[1].pos.set(c.x - 20, e[1].pos.y, c.z + 15); e[2].pos.set(c.x + 60, e[2].pos.y, c.z);
    for (const q of e) { q.protectT = 99; q.respawnT = 0; } g.kits.use(u, { x: c.x, y: 0, z: c.z }); let marked = [];
    for (let i = 0; i < 240; i++) { e[0].pos.x = c.x + 10; e[0].pos.z = c.z; e[1].pos.x = c.x - 20; e[1].pos.z = c.z + 15; e[2].pos.x = c.x + 60; e[2].pos.z = c.z; g.update(1 / 60); }
    marked = e.map((q) => q.markT > g.time); const xray = e.map((q) => !!(q.model.xray && q.model.xray.visible)); return { marked, xray, cd: +u.abilCd.toFixed(0) }; });
  log('recon drone marks (35 m) + x-ray', rec, rec.marked[0] && rec.marked[1] && !rec.marked[2] && rec.xray[0] && rec.cd >= 15);
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 6; i++) g.update(1 / 60); g.updateCamera?.(1 / 60); });
  await p.waitForTimeout(400); await p.screenshot({ path: `${out}/recon-drone.png` });
  // heavy shield: front bullets blocked, explosions not; 125 hp, 10 % slower
  await respawnAs('heavy');
  const hv = await p.evaluate(() => { const g = window.__game(), u = g.player; u.protectT = 0; const hp0 = u.hp; const e = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle);
    u.yaw = g.camYaw = 0; e.pos.set(u.pos.x, u.pos.y, u.pos.z + 20); window.__input.abilPressed = true; g.update(1 / 60);
    g.damage(u, 30, e, false); const afterBullet = u.hp; g.damage(u, 20, e, true); const afterBoom = u.hp; const shieldHp = u.shieldHp; u.protectT = 99;
    return { hp0, afterBullet, afterBoom, shieldHp, shieldT: +u.shieldT.toFixed(1) }; });
  log('heavy shield', hv, hv.hp0 === 125 && hv.afterBullet === 125 && hv.afterBoom === 105 && hv.shieldHp === 370 && hv.shieldT > 4);
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 6; i++) g.update(1 / 60); });
  await p.waitForTimeout(400); await p.screenshot({ path: `${out}/heavy-shield.png` });
  // bots: run 120 s with autopilot and count ability uses per class
  const bots = await p.evaluate(() => { const g = window.__game(); const n = { engineer: 0, recon: 0, heavy: 0, medic: 0, pilot: 0 }; const orig = g.kits.use.bind(g.kits);
    g.kits.use = (u, a) => { const r = orig(u, a); if (r && !u.isPlayer && u.kit in n) n[u.kit]++; return r; };
    let rep = 0; const v = g.vehicles.filter((q) => q.alive); for (let i = 0; i < 60 * 120; i++) { if (i % 600 === 0) for (const q of v) if (q.alive && !q.driver) q.hp = Math.min(q.hp, q.spec.hp * 0.5); g.update(1 / 60); for (const u of g.units) if (!u.isPlayer && u.repairing > 0.15) rep++; }
    // deterministic: an engineer bot next to a damaged parked vehicle welds it
    const en = g.units.find((u) => !u.isPlayer && u.alive && !u.vehicle && u.kit === 'engineer'); const pv = en && g.vehicles.find((q) => q.alive && q.team === en.team); if (pv && pv.driver) g.exitVehicle(pv.driver);
    let weld = -1; if (en && pv) { pv.hp = pv.spec.hp * 0.3; const h0 = pv.hp; en.pos.set(pv.pos.x + 8, en.pos.y, pv.pos.z); en.target = null; en.protectT = 99; const hold = { alive: true, claim: pv, vehicle: null }; for (let i = 0; i < 240; i++) { en.target = null; pv.claimedBy = hold; g.update(1 / 60); } pv.claimedBy = null; weld = Math.round(pv.hp - h0); }
    g.kits.use = orig; const kits = {}; for (const u of g.units) kits[u.kit] = (kits[u.kit] || 0) + 1; return { uses: n, botRepairFrames: rep, botWeldHp: weld, kits }; });
  log('bots use all abilities', bots, Object.values(bots.uses).every((x) => x > 0) && bots.botWeldHp > 20);
  await p.screenshot({ path: `${out}/bots-abilities.png` });
  console.log('page errors', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL OK');
  await b.close();
})();
