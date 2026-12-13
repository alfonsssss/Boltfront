// node tools/audio6.cjs [port] -> drone buzz voice exists while flying and is released after; voice budget caps live voices in a huge fight
// (headless audio renders too slowly to measure real levels/dropouts, so this checks the graph logic)
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto(`http://localhost:${port}/?noauto`); await p.waitForTimeout(2500); await p.click('.go'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const g = window.__game(), f = g.fpv; g.player.protectT = 1e9;
    f.launch(g.player); f.sound(); const flying = !!f.buzz; f.endDrone(false); f.sound(); const after = !!f.buzz;
    // kamikaze near the listener gets a panned buzz
    const bot = g.units.find((u) => u.team === 1); bot.alive = true; f.launchBot(bot, g.player); const k = f.kamis.find((k) => k.alive); if (k) k.pos.set(g.camera.position.x + 20, g.camera.position.y, g.camera.position.z); f.sound();
    const kb = !!f.kBuzz;
    // huge fight: 40 shots every call, 60 calls without waiting -> live voices must stay capped
    const sfx = window.__sfx, u = g.player; let max = 0;
    for (let t = 0; t < 60; t++) { for (let i = 0; i < 40; i++) sfx.shoot(5 + Math.random() * 120, 'ak47', { x: u.pos.x + 20, z: u.pos.z }); max = Math.max(max, window.__voices()); }
    return { state: window.__audioState(), flying, after, kamikazeBuzz: kb, maxLive: max }; });
  log('drone buzz on while flying, released after; kamikaze buzz near you', r, r.flying && !r.after && r.kamikazeBuzz);
  log('voice budget caps live voices', r, r.maxLive <= 110);
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})();
