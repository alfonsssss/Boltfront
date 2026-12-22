// Draw calls and triangles per frame through the player's eyes in a normal fight (shadows included): median and worst.   node tools/perf.cjs <mapid> [samples=16]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }), map = process.argv[2] || 'island'; p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 400)));
  await p.goto(`http://localhost:${process.argv[4] || 5230}/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => !document.getElementById('pre') && document.querySelector('.hplay'), null, { timeout: 60000 });
  const r = await p.evaluate((n) => {
    window.__hold = true; document.querySelector('.hplay').click(); const g = window.__game(), R = window.__renderer; g.autopilot = true; const o = []; let t = performance.now(), js = 0, k = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 30 * 9; j++) { const a = performance.now(); g.update(1 / 30); js += performance.now() - a; k++; } for (let j = 0; j < 600 && !g.player.alive; j++) g.update(1 / 30); if (g.over) break;
      g.camYaw = g.player.yaw; g.camPitch = 0; const u = g.update; g.update = () => {}; window.__frame((t += 16)); R.info.autoReset = false; R.info.reset(); window.__frame((t += 16)); window.__frame((t += 16)); o.push([Math.round(R.info.render.calls / 2), Math.round(R.info.render.triangles / 2)]); R.info.autoReset = true; g.update = u;
    }
    return { o, js: js / k };
  }, +(process.argv[3] || 16));
  const q = (i) => r.o.map((x) => x[i]).sort((x, y) => x - y), c = q(0), t = q(1), m = (a) => a[a.length >> 1];
  console.log(map, 'frames', c.length, '| draw calls median', m(c), 'worst', c.at(-1), '| triangles median', m(t), 'worst', t.at(-1), '| game logic', r.js.toFixed(1), 'ms/frame'); await b.close();
})();
