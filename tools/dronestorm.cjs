// node tools/dronestorm.cjs [port] [map] -> screenshots of the FPV drone view (thermal) per weather, looking at the enemy side
const { chromium } = require('playwright');
const port = process.argv[2] || 5230, maps = (process.argv[3] || 'storm,fog,sunset').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const m of maps) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    await p.goto(`http://localhost:${port}/?noauto&map=${m}`); await p.waitForTimeout(2500); await p.click('.go'); await p.waitForTimeout(300);
    const info = await p.evaluate(() => { const g = window.__game(), u = g.player; u.protectT = 999;
      for (let i = 0; i < 300; i++) { u.protectT = 999; g.update(1 / 30); }
      // fly up above C and look at the nearest enemy group ~120 m away
      const e = g.units.filter((x) => x.team === 1 && x.alive).sort((a, b) => Math.hypot(a.pos.x - u.pos.x, a.pos.z - u.pos.z) - Math.hypot(b.pos.x - u.pos.x, b.pos.z - u.pos.z))[0];
      g.fpv.launch(u); const d = g.fpv.drone; const dx = e.pos.x - u.pos.x, dz = e.pos.z - u.pos.z, L = Math.hypot(dx, dz);
      d.pos.set(e.pos.x - dx / L * 110, e.pos.y + 22, e.pos.z - dz / L * 110); g.camYaw = Math.atan2(dx, dz); g.camPitch = -Math.atan2(21, 110);
      d.t = 99; for (let i = 0; i < 3; i++) { g.update(1 / 60); d.pos.set(e.pos.x - dx / L * 110, e.pos.y + 22, e.pos.z - dz / L * 110); g.camYaw = Math.atan2(e.pos.x - d.pos.x, e.pos.z - d.pos.z); g.updateCamera(1 / 60); }
      return { dist: Math.round(d.pos.distanceTo(e.pos)) }; });
    await p.waitForTimeout(600);
    const scr = await p.evaluate(() => { const g = window.__game(), cam = g.camera; return g.units.filter((x) => x.team === 1 && x.alive).map((x) => { const v = x.pos.clone(); v.y += 1.2; const d = v.distanceTo(cam.position); v.project(cam); return [Math.round((v.x + 1) * 640), Math.round((1 - v.y) * 360), Math.round(d), v.z]; }).filter((q) => q[3] < 1 && q[0] > 0 && q[0] < 1280 && q[1] > 0 && q[1] < 720); });
    const buf = await p.screenshot({ path: `shots/gameplay/drone-${m}.png` });
    const { PNG } = (() => { try { return require('pngjs'); } catch { return {}; } })();
    console.log(m, info, scr.slice(0, 8).map((q) => q.slice(0, 3).join(',')).join(' | ')); await p.close();
  }
  await b.close();
})();
