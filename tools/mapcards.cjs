// Pictures for the map picker (public/maps/<map>.jpg): the middle flag from above, half a minute into a battle.   node tools/mapcards.cjs [map ...]
const { chromium } = require('playwright'); const { execFileSync } = require('child_process');
const VIEW = { island: [[-38, 30, -46], [2, 6, 4]], snow: [[-34, 22, -44], [2, 4, 4]], canyon: [[-14, 34, -62], [2, 6, 0]], volcano: [[-44, 42, -52], [0, 16, 2]], ferry: [[-33, 19, -56], [1, 6, -14]], silo: [[-13, 8.6, 46.5], [1.5, 8.2, 59]] };
(async () => {
  const maps = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(VIEW), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const m of maps) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true })));
    await p.goto(`http://localhost:5230/?noauto&mapid=${m}&map=sunset`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 }); await p.click('.hplay'); await p.waitForTimeout(1500);
    await p.evaluate(([e, t]) => { const g = window.__game(); g.autopilot = true; while (g.time < 34) { g.update(1 / 30); g.events.length = 0; } g.autopilot = false; const up = g.update.bind(g); g.update = () => {}; g.updateCamera = () => {}; const c = g.camera; c.position.set(...e); for (let i = 0; i < 40; i++) g.mission?.shine(0.05); c.fov = 58; c.updateProjectionMatrix(); c.lookAt(...t); c.updateMatrixWorld(true); g.viewGun.visible = false;
      document.head.insertAdjacentHTML('beforeend', '<style>.hud, .hud ~ *, .overlay { visibility: hidden !important }</style>'); }, VIEW[m]);
    await p.waitForTimeout(2500); await p.screenshot({ path: `/tmp/card_${m}.png` }); await p.close();
    execFileSync('python3', ['-c', `from PIL import Image; Image.open('/tmp/card_${m}.png').convert('RGB').crop((0, 50, 1280, 690)).resize((800, 400), Image.LANCZOS).save('public/maps/${m}.jpg', quality=82)`]);
  }
  await b.close();
})();
