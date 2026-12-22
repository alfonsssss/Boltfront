// A new player's way through the game with real clicks and keys: play, die, deploy with Space, win, next battle, pause, menu, saved progress.
//   node tools/flow.cjs [port]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }); let bad = 0;
  p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.stack.slice(0, 400)); }); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) { bad++; console.log('CONSOLE', m.text().slice(0, 300)); } });
  const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x); }, st = () => p.evaluate(() => window.__state()), S = () => p.evaluate(() => ({ s: window.__state(), map: window.__save().map, xp: window.__save().xp, b: window.__save().battles }));
  const until = (f, ms = 30000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  await p.goto(`http://localhost:${process.argv[2] || 5230}/?mapid=island&map=sunset`); await until(() => !document.getElementById('pre') && document.querySelector('.hplay')); await until(() => !document.getElementById('boot') || getComputedStyle(document.getElementById('boot')).opacity === '0');
  ok('new player sees few choices', (await p.$$('.hnav button')).length === 2); await p.click('.hplay'); ok('PLAY starts at once', (await st()) === 'play');
  await p.evaluate(() => { const g = window.__game(); g.player.protectT = 0; g.damage(g.player, 999, g.units.find((u) => u.team === 1)); for (let i = 0; i < 12 && g.player.alive; i++) g.damage(g.player, 999, g.units.find((u) => u.team === 1)); });
  ok('death strip', await until(() => window.__state() === 'dead' && document.querySelector('.sgo')));
  await p.waitForTimeout(700); await p.keyboard.press('Space'); ok('Space deploys after the countdown', await until(() => window.__state() === 'play' && window.__game().player.alive));
  ok('tips at the bottom', await p.evaluate(() => { const r = document.querySelector('.tut').getBoundingClientRect(); return r.top > innerHeight * 0.6; }));
  await p.evaluate(() => { const g = window.__game(); g.tickets[1] = 0; }); ok('result screen', await until(() => document.querySelector('.enext'))); const a = await S(); ok('battle saved', a.b === 1 && a.xp > 0, JSON.stringify(a));
  await p.click('.enext'); ok('next battle on the next map', await until(() => window.__state() === 'play', 60000), JSON.stringify(await S()));
  ok('the last battle\'s VICTORY is gone', await p.evaluate(() => { const e = document.querySelector('.big-banner'); return getComputedStyle(e).opacity === '0' && getComputedStyle(e).backgroundImage === 'none' && !document.querySelector('.enext') && !/ending|battle-over/.test(document.body.className); }));
  await p.keyboard.press('KeyP'); await p.waitForTimeout(400); if ((await st()) === 'play') { await p.evaluate(() => document.exitPointerLock()); } ok('pause', await until(() => document.querySelector('.pmenu'))); await p.click('.pmenu'); ok('back to the menu', await until(() => !document.getElementById('pre') && document.querySelector('.hplay')));
  await p.waitForTimeout(300); ok('everything open after the first battle', (await p.$$('.hnav button')).length === 5); await p.reload(); await until(() => !document.getElementById('pre') && document.querySelector('.hplay')); const c = await S(); ok('progress is still there after a reload', c.xp === a.xp && c.map === 'snow', JSON.stringify(c));
  console.log(bad ? `${bad} problems` : 'all good'); await b.close();
})();
