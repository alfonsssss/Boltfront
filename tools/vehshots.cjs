// node tools/vehshots.cjs [outDir] -> close-ups of every vehicle kind (both teams) with a visible driver: tank, buggy, heli, mech
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/vehicles'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelector('#ui').style.visibility = 'hidden'; const g = window.__game(); g._upd = g.update; g.update = () => {}; g.updateCamera = () => {}; g.viewGun.visible = false;
    for (const u of g.units) u.model.root.visible = false; for (const v of g.vehicles) v.root.visible = false; });
  for (const [kind, dist, camY, side] of [['tank', 9, 2.6, 0.7], ['buggy', 6.5, 2.2, 0.7], ['heli', 9, 3.2, 0.35], ['mech', 9, 5.2, 0.3]]) {
    await p.evaluate(([kind, dist, camY, side]) => {
      const g = window.__game(), H = window.__height, cam = g.camera;
      (g._shown || []).forEach((v) => v.root.parent?.remove(v.root));
      const cx = -30, cz = -40, shown = [];
      for (const team of [0, 1]) {
        const x = cx + (team ? -1 : 1) * dist * 0.55, z = cz + dist;
        const base = Math.PI; const v = g.makeVehicle(5000 + team + kind.length * 10, kind, team, x, z, base + (team ? -side : side));
        v.pos.y = H(x, z) + (kind === 'heli' ? 0.4 : 0); v.root.position.copy(v.pos); v.root.rotation.y = base + (team ? -side : side); v.turret.rotation.y = 0;
        v.driverFig.visible = true; if (!v.root.parent) g.scene.add(v.root); v.root.visible = true; shown.push(v);
      }
      g._shown = shown;
      const ch = H(cx, cz); cam.position.set(cx, ch + camY, cz); cam.lookAt(cx, ch + camY * 0.55, cz + dist);
    }, [kind, dist, camY, side]);
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${kind}.png` });
  }
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok'); await b.close();
})();
