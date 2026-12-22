// Pictures for the first screen (public/maps/home_<map>.jpg): the real start menu without its texts.   node tools/homeshot.cjs [map ...]
const { chromium } = require('playwright');
(async () => {
  const maps = process.argv.slice(2); if (!maps.length) maps.push('island', 'snow', 'canyon', 'volcano');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const m of maps) {
    const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); await p.goto(`http://localhost:5230/?noauto&mapid=${m}&map=sunset`); await p.waitForFunction(() => window.__state && !document.getElementById('pre'), null, { timeout: 90000 }); await p.waitForTimeout(1500);
    await p.addStyleTag({ content: '.hleft,.hud{visibility:hidden!important}.menu{background:none!important}' }); await p.waitForTimeout(400);
    await p.screenshot({ path: `public/maps/home_${m}.jpg`, type: 'jpeg', quality: 68 }); await p.close(); console.log(m);
  }
  await b.close();
})();
