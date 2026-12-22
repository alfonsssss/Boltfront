// The drone pilot's tablet with a real press of X: pictures on the way up and down, and what must hold.   node tools/tablet.cjs <out prefix> [map] [port=5230]
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || '/tmp/tab', m = process.argv[3] || 'island', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } }); let bad = 0;
  p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.message); }); p.on('console', (q) => { if (q.type() === 'error' && !/ERR_|Failed to load/.test(q.text())) { bad++; console.log('CONSOLE', q.text().slice(0, 400)); } }); const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x); };
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true, kit: 'pilot' })));
  await p.goto(`http://localhost:${process.argv[4] || 5230}/?noauto&mapid=${m}&map=sunset`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(1500);
  await p.evaluate(() => { const g = window.__game(); window.__up = g.update.bind(g); g.update = () => {}; window.__go = (s) => { for (let i = 0; i < Math.round(s * 60); i++) { g.player.protectT = 9; window.__up(1 / 60); } }; window.__go(0.3); });
  await p.keyboard.press('KeyX'); await p.evaluate(() => window.__go(0.034)); const S = () => p.evaluate(() => { const g = window.__game(), f = g.fpv; return { up: +f.tablet.up.toFixed(2), down: +f.tablet.down.toFixed(2), on: f.drone.on, gun: g.viewGun.visible, tab: f.tablet.root.visible, th: document.body.classList.contains('thermal'), shots: g.stats.shots }; });
  let s = await S(); ok('X takes up the tablet, not the drone', s.up > 0 && !s.on, JSON.stringify(s)); let t = 0;
  for (const at of [0.2, 0.36, 0.55, 0.78, 0.95, 1.06]) { await p.evaluate((d) => window.__go(d), at - t); t = at; await p.waitForTimeout(350); await p.screenshot({ path: `${out}_${String(at * 100 | 0).padStart(3, '0')}.png` }); }
  await p.evaluate(() => window.__go(0.15)); await p.waitForTimeout(350); s = await S(); ok('then you fly', s.on && s.th && !s.tab, JSON.stringify(s)); await p.screenshot({ path: `${out}_fly.png` });
  await p.evaluate(() => { window.__go(0.5); window.__game().fpv.endDrone(false); window.__go(0.12); }); await p.waitForTimeout(350); s = await S(); ok('the tablet goes away afterwards', !s.on && !s.th && s.down > 0 && s.tab, JSON.stringify(s)); await p.screenshot({ path: `${out}_down.png` });
  await p.evaluate(() => window.__go(0.6)); s = await S(); ok('the gun is back', s.gun && !s.tab, JSON.stringify(s));
  await p.evaluate(() => { const g = window.__game(); g.player.abilCd = 0; g.fpv.takeUp(g.player); window.__go(0.4); g.player.protectT = 0; for (let i = 0; i < 9 && g.player.alive; i++) g.damage(g.player, 999, g.units.find((u) => u.team === 1)); window.__up(1 / 60); }); s = await S(); ok('shot while it comes up: no drone, no tablet left', !s.on && !s.tab && !s.th, JSON.stringify(s));
  console.log(bad ? bad + ' problems' : 'all good'); await b.close();
})();
