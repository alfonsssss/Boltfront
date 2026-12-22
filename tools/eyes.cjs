// Pictures from chosen spots at eye height, without a battle in the way.
//   node tools/eyes.cjs <map> <out.jpg> "x,z,yaw[,floor height above ground[,pitch]];..." [port] [weather]
const { chromium } = require('playwright'); const { execFileSync } = require('child_process');
(async () => {
  const [map, out, spots, port = 5230, wx = 'sunset'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 300)); });
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true })));
  await p.goto(`http://localhost:${port}/?noauto&mapid=${map}&map=${wx}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 });
  await p.click('.hplay'); await p.waitForTimeout(2500);
  await p.evaluate(() => { const g = window.__game(); g._up = g.update.bind(g); g.update = () => {}; g.updateCamera = () => {}; document.head.insertAdjacentHTML('beforeend', '<style>.hud, .hud ~ *, .hchip { visibility: hidden !important }</style>'); g.viewGun.visible = false; });
  const files = [];
  for (const s of spots.split(';')) {
    const [x, z, yaw, up = 0, pitch = 0] = s.split(',').map(Number), f = `/tmp/eye${files.length}.jpg`;
    await p.evaluate(([x, z, yaw, up, pitch]) => { const c = window.__game().camera, y = window.__height(x, z) + up + 1.65; c.position.set(x, y, z); c.lookAt(x + Math.sin(yaw) * Math.cos(pitch), y + Math.sin(pitch), z + Math.cos(yaw) * Math.cos(pitch)); c.updateMatrixWorld(true); window.__game().player.pos.set(x, y - 1.6, z); }, [x, z, yaw * Math.PI / 180, up, pitch * Math.PI / 180]);
    await p.waitForTimeout(700); await p.screenshot({ path: f, type: 'jpeg' }); files.push(f);
  }
  execFileSync('python3', ['tools/montage.py', out, files.length > 4 ? '3' : '2', files.length > 4 ? '640' : '960', ...files]); await b.close();
})();
