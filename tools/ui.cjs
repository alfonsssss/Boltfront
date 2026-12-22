// Pictures of every menu screen and the HUD.   node tools/ui.cjs <outDir> [--size=1280x720] [--touch] [--map=island] [--only=home,hud] [--fresh]
const { chromium } = require('playwright');
(async () => {
  const a = process.argv.slice(2), opt = Object.fromEntries(a.filter((x) => x.startsWith('--')).map((x) => x.slice(2).split('=')).map(([k, v]) => [k, v ?? true])), out = a.find((x) => !x.startsWith('--')) || '/tmp/ui';
  require('fs').mkdirSync(out, { recursive: true }); const [w, h] = (opt.size || '1280x720').split('x').map(Number), only = opt.only ? opt.only.split(',') : null;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(opt.touch ? { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36' } : {}) }), p = await c.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 500))); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 300)); });
  await p.addInitScript((fresh) => { if (!fresh && !localStorage.getItem('boltfront_v1')) localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, wins: 3, kills: 60, sens: 1, sound: false, prim: 'ak47', gad: 'rocket', kit: 'pilot', skin: 'standard', tut: true, owned: [], opts: { teamSize: 16, difficulty: 1, tickets: 230, vehicles: true, long: false, mode: 'conquest' } })); }, !!opt.fresh);
  await p.goto(`http://localhost:${opt.port || 5230}/?noauto&mapid=${opt.map || 'island'}&map=sunset`); await p.waitForFunction(() => window.__state && document.querySelector('.overlay.show .menu'), null, { timeout: 60000 }).catch(async () => { console.log('NO START', await p.evaluate(() => document.body.innerText.slice(0, 200))); process.exit(1); });
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => { window.__hold = true; });
  const frames = (n, dt = 33) => p.evaluate(([n, dt]) => { let t = (window.__tt ??= performance.now()); for (let i = 0; i < n; i++) window.__frame((t += dt)); window.__tt = t; }, [n, dt]);
  const shot = async (name) => { if (only && !only.includes(name)) return; await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 }); };
  const want = (...n) => !only || n.some((x) => only.includes(x));
  await frames(4); await shot('home');
  for (const [s, f] of [['battle', 'battle'], ['loadout', 'loadout'], ['skins', 'skins'], ['workshop', 'workshop'], ['challenges', 'challenges'], ['settings', 'settings']]) if (want(s)) {
    await p.evaluate((f) => window.__menu.open[f](), f); await p.waitForTimeout(260); await frames(8); await shot(s); await p.evaluate(() => { window.__menu.router.back(); }); await p.waitForTimeout(240);
  }
  if (want('hud', 'fight', 'dead', 'deadview', 'loadpanel', 'end', 'pause')) {
    await p.evaluate(() => { document.querySelector('.hplay').click(); }); await p.waitForTimeout(300); await frames(2); await shot('hud');
    // let the AI play the player for a while, so there is something going on, then hand the player back
    await p.evaluate(() => { const g = window.__game(); g.autopilot = true; for (let i = 0; i < 30 * 40; i++) g.update(1 / 30); for (let i = 0; i < 900 && !g.player.alive; i++) g.update(1 / 30); g.autopilot = false; g.events.length = 0; g.feed.length = Math.min(3, g.feed.length); const P = g.player; g.camYaw = P.yaw; g.camPitch = 0; P.vehicle = P.vehicle; }); await frames(6); await shot('fight');
    if (want('pause')) { await p.evaluate(() => { document.querySelector('.pausebtn') ? document.querySelector('.pausebtn').click() : dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' })); }); await p.waitForTimeout(260); await frames(2); await shot('pause'); await p.evaluate(() => document.querySelector('.presume')?.click()); await p.waitForTimeout(100); }
    await p.evaluate(() => { const g = window.__game(), P = g.player; P.protectT = 0; const e = g.units.filter((u) => u.alive && u.team === 1 && !u.vehicle).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0]; for (let i = 0; i < 40 && P.alive; i++) g.damage(P, 50, e); }); await frames(22, 45); await shot('dead');
    await p.evaluate(() => { window.__game().killcamT = 2.35; }); await frames(26, 50); await shot('deadview'); if (want('loadpanel')) { await p.evaluate(() => document.querySelector('.sload')?.click()); await frames(12); await shot('loadpanel'); }
    await p.evaluate(() => { const g = window.__game(); g.stats.kills = 9; g.stats.killsBy = { ak47: 7, m1911: 2 }; g.stats.caps = 2; g.stats.xp = 1450; g.tickets[1] = 0; g.tickets[0] = 14; }); await frames(6); await p.waitForTimeout(2500); await frames(2); await p.waitForTimeout(2600); await frames(1); await shot('end');
  }
  await b.close();
})();
