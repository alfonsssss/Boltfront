// Three battles in a row (win, loss, win) in every mode, through NEXT BATTLE and through the main menu: nothing from the last battle may be left.
//   node tools/rematch.cjs [port=5230]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
  const run = async (mode, viaMenu) => {
    const p = await b.newPage({ viewport: { width: 400, height: 225 } }); p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.stack.slice(0, 300)); });
    const until = (f, a) => p.waitForFunction(f, a, { timeout: 60000 }).then(() => true, () => false), port = process.argv[2] || 5230;
    await p.addInitScript((m) => { if (!localStorage.boltfront_v1) localStorage.boltfront_v1 = JSON.stringify({ tut: true, xp10: true, battles: 1, xp: 3000, prim: 'ak47', sec: 'm1911', gad: 'rocket', kit: 'pilot', skin: 'standard', owned: [], opts: { mode: m, long: false, tickets: 230, teamSize: 8, difficulty: 1, vehicles: true } }); }, mode);
    await p.goto(`http://localhost:${port}/?mapid=island`); await until(() => window.__state && window.__state() === 'start' && document.querySelector('.hplay')); await p.click('.hplay'); await until(() => window.__state() === 'play');
    for (const win of [true, false, true]) {
      await p.evaluate((w) => { const g = window.__game(); window.__old = g; g.events.push({ type: 'radio', data: { name: 'OLD', text: 'OLD' } }, { type: 'order', data: 'OLD' }); g.feed.push({ killer: 'OLD', victim: 'OLD', kTeam: 0, vTeam: 1, w: 'rifle', t: 99 }); if (g.waves) { g.waves.coreHp = 0; } else if (g.mode === 'frontline') g.tickets[w ? 1 : 0] = 0; else g.tickets[w ? 1 : 0] = 0; }, win);
      if (!(await until(() => document.querySelector('.enext')))) { bad++; console.log('FAIL', mode, 'no result', await p.evaluate(() => [window.__state(), window.__game().over])); break; }
      const verdict = await p.evaluate(() => document.querySelector('.end h1').textContent);
      await p.click(viaMenu ? '.emenu' : '.enext'); if (viaMenu) { await until(() => !document.getElementById('pre') && document.querySelector('.hplay')); await p.click('.hplay'); }
      await until(() => window.__state() === 'play' && window.__game() !== window.__old); await p.waitForTimeout(400);
      const left = await p.evaluate(() => { const o = [], g = window.__game(), B = document.querySelector('.big-banner'); if (+getComputedStyle(B).opacity > 0.01 && /Victory|Defeat|Overrun/.test(B.textContent)) o.push('banner'); if (/OLD/.test(document.querySelector('#ui').textContent)) o.push('old text'); if (/ending|battle-over|is-dead|in-menu/.test(document.body.className)) o.push(document.body.className); if (document.querySelector('.end, .strip, .shop, .strike')) o.push('old screen'); if (g.over || g.overT || g.time > 8) o.push('old clock'); if (g.camera.position.distanceTo(g.player.pos) > 15) o.push('camera far away'); if (g.lastStand.some(Boolean)) o.push('last stand'); return o; });
      if (left.length) bad++; console.log(left.length ? 'FAIL' : 'ok  ', mode, viaMenu ? 'main menu' : 'next battle', 'after', verdict, left.join(', '));
    }
    await p.close();
  };
  const jobs = ['conquest', 'frontline', 'waves'].flatMap((m) => [[m, false], [m, true]]).filter((j) => !process.argv[3] || process.argv[3] === j[0]);
  await Promise.all([0, 1].map(async (k) => { for (let i = k; i < jobs.length; i += 2) await run(...jobs[i]); })); console.log(bad ? bad + ' problems' : 'all good'); await b.close();
})();
