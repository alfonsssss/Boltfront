// node tools/drawcalls.cjs -> draw calls / triangles of one frame mid-battle + scene object counts
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 600; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => { const rd = window.__renderer; rd.info.autoReset = false; rd.info.reset(); return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => { const i = rd.info.render; let meshes = 0; window.__game().scene.traverse((o) => { if (o.isMesh) meshes++; }); res({ calls: i.calls, tris: i.triangles, meshes }); rd.info.autoReset = true; }))); });
  console.log(JSON.stringify(r)); await b.close();
})();
