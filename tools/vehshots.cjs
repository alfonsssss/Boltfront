// node tools/vehshots.cjs [outDir] -> every vehicle of both teams, front and back
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || '/tmp/veh'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1280, height: 560 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/crazygames|403|Failed to load|ERR_/.test(m.text())) errs.push(m.text().slice(0, 600)); });
  await p.goto('http://localhost:5230/?noauto&map=sunset&mapid=island'); await p.waitForFunction(() => window.__frame && window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
  await p.evaluate(() => { window.__hold = true; document.querySelector('#ui').style.display = 'none'; });
  for (const [name, yaw, team] of [['front', 2.6, 0], ['back', -0.7, 1]]) {
    await p.evaluate(([yaw, team]) => {
      const g = window.__game(), V = window.__vehicles, sc = window.__scene; g.update = () => {}; g.viewGun.visible = false; for (const u of g.units) u.model.root.visible = false; for (const v of g.vehicles) v.root.visible = false; (window._row || []).forEach((o) => sc.remove(o));
      const y = 40, row = window._row = []; let x = -19;
      for (const [k, w] of [['buggy', 5], ['tank', 7], ['mech', 7], ['heli', 9], ['jet', 9], ['boat', 6]]) { const v = V.buildVehicle(k, team); x += w / 2; v.root.position.set(x, y + (k === 'mech' ? -1 : 0), 0); v.root.rotation.y = yaw; x += w / 2; v.driverFig.visible = true; sc.add(v.root); row.push(v.root); }
      window.__view = (c) => { c.position.set(2, y + 9, -34); c.lookAt(2, y + 1.6, 0); c.fov = 32; c.updateProjectionMatrix(); g.viewGun.visible = false; };
      const t = performance.now(); for (let i = 0; i < 3; i++) window.__frame(t + i);
    }, [yaw, team]); await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
  }
  console.log(errs.length ? errs.slice(0, 5).join('\n') : 'ok'); await b.close();
})();
