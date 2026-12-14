// node tools/style1.cjs [outDir] -> phase-1 test scene: a box, a ball and a capsule with the shared rim material + outline, per weather
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/style1'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const map of ['sunset', 'fog', 'storm']) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`http://localhost:5230/?noauto&map=${map}`); await p.waitForTimeout(2500); await p.click('.go'); await p.waitForTimeout(400);
    await p.evaluate(() => {
      document.querySelector('#ui').style.visibility = 'hidden';
      const g = window.__game(), S = window.__style3d, T = g.scene.children[0].constructor; const u = g.player; u.protectT = 1e9;
      u.pos.set(-30, window.__height(-30, -70), -70); g.camYaw = 0; g.camPitch = -0.12;
      for (const x of g.units) if (!x.isPlayer) { x.alive = false; x.respawnT = 1e9; x.model.root.visible = false; }
      const THREE = { Mesh: g.scene.children.find((c) => c.isMesh)?.constructor };
      const cols = [0x19c9d6, 0xff7a1f, 0xf3e6c8];
      const geos = [S.rbox(1.1, 1.1, 1.1, 0.22), S.sph(0.65, 28, 20), S.cap(0.42, 0.7)];
      geos.forEach((geo, i) => { const m = S.solid([[geo, cols[i]]]); const x = u.pos.x + (i - 1) * 1.8, z = u.pos.z + 5; m.position.set(x, window.__height(x, z) + 0.7, z); m.rotation.y = 0.6; g.scene.add(m); });
      for (let i = 0; i < 4; i++) { u.protectT = 1e9; g.update(1 / 60); g.updateCamera(1 / 60); }
    });
    await p.waitForTimeout(800); await p.screenshot({ path: `${out}/${map}.png` });
    if (errs.length) console.log(map, errs.slice(0, 3)); await p.close();
  }
  await b.close(); console.log('done');
})();
