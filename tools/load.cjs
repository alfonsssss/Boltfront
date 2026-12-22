// How long a new visitor waits: the built game on a 20 Mbit/s line until PLAY can be pressed and until the battle runs; also lists page errors and failed files.   node tools/load.cjs [port=5231]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }); let kb = 0;
  p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 300))); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 200))); p.on('response', async (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); });
  const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 }); c.on('Network.loadingFinished', (e) => (kb += e.encodedDataLength / 1024));
  const t = Date.now(), s = () => ((Date.now() - t) / 1000).toFixed(1) + ' s'; await p.goto(`http://localhost:${process.argv[2] || 5231}/`); await p.waitForSelector('.hplay', { timeout: 60000 }); console.log('PLAY visible after', s(), Math.round(kb), 'kB'); await p.click('.hplay'); await p.waitForFunction(() => window.__state && window.__state() === 'play'); console.log('in the battle after', s()); await b.close();
})();
