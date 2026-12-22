// How long the first frames take after PLAY was pressed during loading, and what new shaders they still had to build.   node tools/firstframes.cjs [port=5232]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } });
  await p.addInitScript(() => { window.__ft = []; const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); const d = performance.now() - a; if (d > 4) window.__ft.push([Math.round(a), Math.round(d), window.__renderer ? window.__renderer.info.programs.length : 0]); });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lt = window.__lt || []).push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); });
  await p.goto(`http://localhost:${process.argv[2] || 5232}/${process.argv[3] || ''}`, { waitUntil: 'commit' }); await p.waitForSelector('.hplay'); await p.click('.hplay'); await p.waitForTimeout(9000);
  console.log('boot', JSON.stringify(await p.evaluate(() => window.__bootT))); console.log('frames [start, ms, programs]', JSON.stringify(await p.evaluate(() => window.__ft.slice(0, 26)))); console.log('long tasks', JSON.stringify(await p.evaluate(() => window.__lt.slice(0, 40)))); await b.close();
})();
