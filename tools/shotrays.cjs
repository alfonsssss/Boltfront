// Shots on a real map: how often a bullet stops where nothing is drawn, how long a shot and a sight line take.   node tools/shotrays.cjs <map> [port=5230]
const { chromium } = require('playwright');
(async () => {
  const m = process.argv[2] || 'hotel', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true })));
  await p.goto(`http://localhost:${process.argv[3] || 5230}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(1200);
  console.log(m, await p.evaluate(async () => {
    const T = await import('/src/terrain.ts'), g = window.__game(), V = g.player.pos.constructor; let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, n = 20000, rays = [], span = T.CUR?.indoor ? 40 : 110;
    for (let i = 0; i < n; i++) { const x = (R() - 0.5) * 2 * 100, z = (R() - 0.5) * 2 * 100, o = new V(x, T.height(x, z) + 1.6, z), a = R() * 6.283, e = (R() - 0.5) * 0.4; rays.push([o, new V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))]); }
    let t = performance.now(); for (const [o, d] of rays) T.rayHitWorld(o, d, 200); const shot = performance.now() - t; t = performance.now(); for (const [o, d] of rays) T.lineOfSight(o.x, o.y, o.z, o.x + d.x * 80, o.y + d.y * 80, o.z + d.z * 80); return { shotUs: +(shot / n * 1000).toFixed(1), sightUs: +((performance.now() - t) / n * 1000).toFixed(1) };
  })); await b.close();
})();
