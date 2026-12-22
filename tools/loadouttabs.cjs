// node tools/loadouttabs.cjs [port] -> /tmp/l1..l3.jpg: the weapon, side arm and gadget tabs of the loadout screen with a save from before the new arsenal
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true, prim: 'smg', gad: 'rocket', kit: 'assault' })));
  await p.goto(`http://localhost:${process.argv[2] || 5230}/?noauto&map=sunset`);
  await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 }); await p.waitForTimeout(4000);
  await p.evaluate(() => window.__menu.open.loadout()); await p.waitForTimeout(500);
  for (const [i, n] of [[1, 'Weapon'], [2, 'Side arm'], [3, 'Gadget']]) {
    await p.evaluate((n) => [...document.querySelectorAll('.menu button')].find((q) => q.textContent.includes(n)).click(), n);
    await p.waitForTimeout(2500); await p.screenshot({ path: `/tmp/l${i}.jpg`, type: 'jpeg' });
  }
  console.log('kept from the old save:', await p.evaluate(() => window.__save().owned.join(' ')));
  await b.close();
})();
