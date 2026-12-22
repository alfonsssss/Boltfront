// How long NEXT BATTLE takes after reading the result for a few seconds, and right away.   node tools/nextmap.cjs [port=5232]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 300)));
  await p.goto(`http://localhost:${process.argv[2] || 5232}/`); await p.click('.hplay'); await p.waitForFunction(() => window.__state && window.__state() === 'play', null, { timeout: 60000 });
  for (const wait of [9000, 0]) {
    await p.evaluate(() => { window.__old = window.__game(); window.__old.tickets[1] = 0; }); await p.waitForSelector('.enext', { timeout: 60000 }); await p.waitForTimeout(wait); if (process.argv[3]) await p.screenshot({ path: process.argv[3] + wait + '.jpg', type: 'jpeg' });
    const t = Date.now(); await p.click('.enext'); await p.waitForFunction(() => window.__state() === 'play' && window.__game() !== window.__old, null, { timeout: 60000 }); console.log('read for', wait, 'ms: next battle', Date.now() - t, 'ms', await p.evaluate(() => window.__save().map));
  }
  await b.close();
})();
