// Usage: node tools/p4.cjs <outDir> -> phase-4 checks: each game mode playable from the menu to its end screen, frontline locks/spawns, waves shop/boss
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gameplay'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (name, val, c) => { if (!c) fails++; console.log(name, JSON.stringify(val), c ? 'OK' : 'FAIL'); };
  const run = (n, extra = '') => p.evaluate(([n, extra]) => { const g = window.__game(); for (let i = 0; i < n; i++) { g.player.protectT = 99; if (extra) eval(extra); g.update(1 / 60); } }, [n, extra]);
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  for (const mode of ['conquest', 'frontline', 'waves']) {
    await p.click(`.modes button[data-m="${mode}"]`); await p.waitForTimeout(600);
    const m0 = await p.evaluate(() => ({ mode: window.__game().mode, saved: window.__save().opts.mode }));
    if (mode === 'frontline') await p.screenshot({ path: `${out}/mode-select.png` });
    await p.click('.go'); await p.waitForTimeout(400);
    await run(240);
    if (mode === 'frontline') {
      const fl = await p.evaluate(() => { const g = window.__game(); const lockedA = g.locked(0), activeC = !g.locked(2);
        // stand on a locked enemy point: no capture progress
        const D = g.points[3]; const c0 = D.ctl; const u = g.player; u.pos.set(-70, window.__height(-70, 52), 52); for (let i = 0; i < 120; i++) { g.player.protectT = 99; u.pos.x = -70; u.pos.z = 52; g.update(1 / 60); }
        const opts = g.spawnOptions().map((o) => o.label).join(',');
        return { lockedA, activeC, dCtlChange: +(D.ctl - c0).toFixed(2), opts, front: g.fronts[0].join() }; });
      log('frontline: only the active point is capturable, spawns = HQ + nearest own', fl, fl.lockedA && fl.activeC && fl.dCtlChange === 0 && /^HQ,[AB]$/.test(fl.opts) && fl.front === '2,2');
      const mv = await p.evaluate(() => { const g = window.__game(); g.flCaptured(0); return { k: g.flK, e: g.points[4].owner, front: g.fronts[0][0] }; });
      log('frontline: capturing C moves the line to E (neutral)', mv, mv.k === 3 && mv.e === -1 && mv.front === 4);
      await run(60); await p.evaluate(() => { const g = window.__game(); g.camYaw = Math.atan2(78 - g.player.pos.x, 40 - g.player.pos.z); }); await run(5);
      await p.waitForTimeout(300); await p.screenshot({ path: `${out}/frontline.png` });
      await p.evaluate(() => { const g = window.__game(); g.flCaptured(0); g.flCaptured(0); });
    }
    if (mode === 'waves') {
      await run(60 * 9); // first wave starts after 8 s
      const w1 = await p.evaluate(() => { const g = window.__game(); return { wave: g.waves.wave, alive: g.units.filter((u) => u.team === 1 && u.alive).length, fort: g.waves.root.children.length }; });
      log('waves: wave 1 spawns at the edges, fort built', w1, w1.wave === 1 && w1.alive > 0 && w1.fort > 20);
      await run(60 * 6); await p.evaluate(() => { const g = window.__game(); const e = g.units.find((u) => u.team === 1 && u.alive); if (e) { g.camYaw = Math.atan2(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z); } }); await run(3);
      await p.waitForTimeout(300); await p.screenshot({ path: `${out}/waves-fight.png` });
      // clear the wave -> shop opens; buy turret + damage
      // kill twice: a robot that was mid-spawn on the first pass can still be standing
      for (let k = 0; k < 3; k++) { await p.evaluate(() => { const g = window.__game(); g.waves.queue.length = 0; for (const u of g.units) if (u.team === 1 && u.alive) { u.protectT = 0; g.damage(u, 9999, g.player); } }); await run(30); }
      await p.waitForTimeout(400);
      const shop = await p.evaluate(() => { const g = window.__game(); g.waves.scrap = 1000; const d0 = g.playerPrim.dmg; document.querySelector('.shop .it[data-id="turret"]').click(); document.querySelector('.shop .it[data-id="dmg"]').click(); document.querySelector('.shop .it[data-id="bot"]').click();
        return { open: !!document.querySelector('.shop'), turrets: g.waves.turrets.length, dmgUp: +(g.playerPrim.dmg / d0).toFixed(2), bots: g.units.filter((u) => u.team === 0).length, scrap: g.waves.scrap }; });
      log('waves: shop opens between waves and upgrades work', shop, shop.open && shop.turrets === 1 && shop.dmgUp === 1.15 && shop.bots === 9);
      await p.screenshot({ path: `${out}/waves-shop.png` });
      await p.click('.shop .go2'); await run(30);
      const w2 = await p.evaluate(() => { const g = window.__game(); return { wave: g.waves.wave, shop: !!document.querySelector('.shop') }; });
      log('waves: START WAVE closes the shop and starts wave 2', w2, w2.wave === 2 && !w2.shop);
      // jump to wave 5: boss mech
      await p.evaluate(() => { const g = window.__game(); g.waves.queue.length = 0; for (const u of g.units) if (u.team === 1 && u.alive) { u.protectT = 0; g.damage(u, 9999, g.player); } g.waves.wave = 4; });
      await run(10); await p.evaluate(() => { window.__game().waves.breakT = 0; document.querySelector('.shop .go2')?.click(); }); await run(60 * 6);
      const boss = await p.evaluate(() => { const g = window.__game(); const m = g.streaks.mechs.find((q) => q.v.team === 1); return { wave: g.waves.wave, boss: !!m, hp: m && m.v.hp, kinds: [...new Set(g.units.filter((u) => u.team === 1 && u.alive).map((u) => u.etype))].join() }; });
      log('waves: wave 5 has a boss mech and scrap robots', boss, boss.wave === 5 && boss.boss && boss.kinds.includes('scrap'));
      await p.evaluate(() => { const g = window.__game(); const m = g.streaks.mechs.find((q) => q.v.team === 1); if (m) { g.camYaw = Math.atan2(m.v.pos.x - g.player.pos.x, m.v.pos.z - g.player.pos.z); g.camPitch = 0.1; } }); await run(3);
      await p.waitForTimeout(300); await p.screenshot({ path: `${out}/waves-boss.png` });
      await p.evaluate(() => { window.__game().waves.coreHp = 1; window.__game().waves.coreHp = -1; });
    }
    if (mode === 'conquest') await p.evaluate(() => { window.__game().tickets[1] = 0; });
    await run(5);
    await p.waitForSelector('.overfull', { timeout: 20000 });
    await p.waitForTimeout(1500);
    const end = await p.evaluate(() => ({ title: document.querySelector('.otitle').textContent, sub: document.querySelector('.osub').textContent, best: window.__save().waveBest ?? null }));
    log(`${mode}: menu -> battle -> end screen`, { ...m0, ...end }, m0.mode === mode && m0.saved === mode && !!end.title);
    await p.screenshot({ path: `${out}/end-${mode}.png` });
    await p.click('.overfull .go'); await p.waitForTimeout(1200);
    await p.reload(); await p.waitForTimeout(3000); // back to the main menu
  }
  console.log('page errors', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL OK');
  await b.close();
})();
