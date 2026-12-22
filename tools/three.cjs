// Three whole battles in a row as a brand-new player (the AI steers and aims like a beginner), with pictures along the way.
//   node tools/three.cjs <out-prefix> [port]     writes <out-prefix>1.jpg .. 3.jpg
const { chromium } = require('playwright'); const { execFileSync } = require('child_process');
(async () => {
  const [out = '/tmp/three', port = 5230] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } }); let bad = 0;
  p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.stack.slice(0, 400)); }); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) { bad++; console.log('CONSOLE', m.text().slice(0, 300)); } });
  await p.goto(`http://localhost:${port}/?map=sunset`); await p.waitForFunction(() => !document.getElementById('pre') && document.querySelector('.hplay'), null, { timeout: 90000 }); await p.waitForTimeout(1500); await p.click('.hplay');
  for (let n = 1; n <= 3; n++) {
    await p.waitForFunction(() => window.__state() === 'play', null, { timeout: 60000 }); const files = [], shot = async () => { const f = `${out}_${files.length}.jpg`; await p.screenshot({ path: f, type: 'jpeg' }); files.push(f); };
    const run = (t) => p.evaluate((t) => { const g = window.__game(); g.autopilot = g.novice = true; while (g.time < t && !g.over) { g.update(1 / 30); if (g.events.length > 40) g.events.splice(0, 20); } g.autopilot = false; g.novice = false; return { over: g.over, t: g.time }; }, t);
    await p.waitForTimeout(1200); await shot(); for (const t of [25, 70, 120, 180, 235]) { const r = await run(t); await p.waitForTimeout(900); await shot(); if (r.over) break; } await run(500);
    const ok = await p.waitForFunction(() => window.__state() === 'over' && document.querySelector('.overlay.show button'), null, { timeout: 60000 }).then(() => true, () => false); await p.waitForTimeout(2500); await shot();
    console.log(n, ok ? 'result' : 'NO RESULT', await p.evaluate(() => { const g = window.__game(), s = g.stats; return JSON.stringify({ map: window.__save().map, mode: g.mode, t: Math.round(g.time), tickets: g.tickets.map(Math.round), k: s.kills, d: s.deaths, multi: s.multi, xp: window.__save().xp }); }));
    execFileSync('python3', ['tools/montage.py', `${out}${n}.jpg`, '2', '960', ...files]);
    if (n < 3) { const btn = await p.$('.overlay.show .mbig, .overlay.show .go, .overlay.show button'); await btn.click(); await p.waitForTimeout(1500); if (await p.$eval('.big-banner', (e) => e.classList.contains('show') && /VICTORY|DEFEAT/i.test(e.textContent)).catch(() => false)) { bad++; console.log('VICTORY LEFT OVER'); } }
  }
  console.log(bad ? bad + ' problems' : 'all good'); await b.close();
})();
