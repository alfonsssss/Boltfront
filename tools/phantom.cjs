// Shapes that stop bullets where nothing is drawn (ghost), and drawn things bullets pass (leak), per kit module.   node tools/phantom.cjs [ids|all] [shots=1500] [boxes=1: the body shapes instead] (dev server on :5230)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); const ids = process.argv[2]; let shown = 0;
  await p.goto(`http://localhost:5230/tools/phantom.html?n=${process.argv[3] || 1500}&boxes=${process.argv[4] || 0}${ids && ids !== 'all' ? '&ids=' + ids : ''}`); await p.waitForFunction(() => window.__out, null, { timeout: 110000 }); const o = await p.evaluate(() => window.__out);
  for (const [id, r] of Object.entries(o).sort((a, c) => c[1].ghost - a[1].ghost)) if (r.ghost > 1.5 || ids !== 'all' || r.leak > 12) { shown++, console.log(id.padEnd(12), 'ghost', r.ghost, '% leak', r.leak, '%'); if (r.ghost > 1.5) for (const t of r.top) console.log('      ', t); }
  console.log(shown ? shown + ' modules' : 'every shot stops at something drawn, on all ' + Object.keys(o).length + ' modules'); await b.close();
})();
