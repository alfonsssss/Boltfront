// node tools/gunsheet.cjs out.png [view=side|tq|other] [low=0|1] -> contact sheet of all weapons (needs `npx vite` on :5230)
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gunsheet.png', view = process.argv[3] || 'side', low = process.argv[4] || '0';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 2200 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`http://localhost:5230/tools/gunsheet.html?view=${view}&low=${low}&${process.env.Q || ''}`); await p.waitForFunction(() => window.__done, null, { timeout: 120000 });
  await p.locator('#c').screenshot({ path: out }); console.log(JSON.stringify(await p.evaluate(() => window.__tris)));
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok'); await b.close();
})();
