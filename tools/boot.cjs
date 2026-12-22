// Where the start time goes: the marks the game sets while it boots, in ms.   node tools/boot.cjs [port=5231] [mbit=20, 0 = no limit]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }), mb = +(process.argv[3] ?? 20);
  const c = await p.context().newCDPSession(p); await c.send('Network.enable'); if (mb) await c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: mb * 1e6 / 8, uploadThroughput: 6e5 });
  await p.goto(`http://localhost:${process.argv[2] || 5231}/`); await p.waitForSelector('.hplay', { timeout: 60000 }); const t = Date.now(); await p.click('.hplay'); await p.waitForFunction(() => window.__state && window.__state() === 'play'); console.log('click to battle', Date.now() - t); await p.waitForTimeout(2500);
  console.log(JSON.stringify(await p.evaluate(() => window.__bootT))); await b.close();
})();
