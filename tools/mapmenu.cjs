// node tools/mapmenu.cjs -> the map buttons on the MAP & BATTLE screen switches the map (page reload) and the choice is saved
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000);
  await p.evaluate(() => window.__menu.open.map()); await p.waitForTimeout(500);
  await p.screenshot({ path: 'shots/maps/menu-maps.jpg', type: 'jpeg', quality: 80 });
  const before = await p.evaluate(() => window.__map());
  await p.click('[data-mapid="canyon"]'); await p.waitForTimeout(5000);
  const after = await p.evaluate(() => [window.__map(), window.__save().map, document.querySelector('.mpick button.sel')?.dataset.mapid]);
  console.log('map before', before, 'after', JSON.stringify(after), after[0] === 'canyon' && after[1] === 'canyon' && after[2] === 'canyon' ? 'OK' : 'FAIL', errs.length ? errs : 'no errors');
  await p.click('[data-mapid="island"]'); await p.waitForTimeout(4000); await b.close();
})();
