// node tools/soldiers.cjs [outDir] -> soldier close-ups: each team in every class (front + 3/4 back), a run pose, damaged, and a 30 m team-read shot
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/soldiers'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/crazygames|403|Failed to load/.test(m.text())) errs.push(m.text()); });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => {
    document.querySelector('#ui').style.visibility = 'hidden';
    const g = window.__game(); g.update = () => {}; g.updateCamera = () => {};
    for (const u of g.units) u.model.root.visible = false;
    g.viewGun.visible = false;
  });
  const KITS = ['rifleman', 'assault', 'engineer', 'recon', 'heavy', 'medic', 'pilot'];
  const shots = [
    { name: 'tide-front', team: 0, yaw: Math.PI, dist: 4.2 }, { name: 'ember-front', team: 1, yaw: Math.PI, dist: 4.2 },
    { name: 'tide-back', team: 0, yaw: 0.5, dist: 4.2 }, { name: 'ember-back', team: 1, yaw: 0.5, dist: 4.2 },
    { name: 'run', team: -1, yaw: Math.PI * 0.6, dist: 4.2, run: 1 }, { name: 'damaged', team: -1, yaw: Math.PI * 0.85, dist: 4.2, dmg: 1 },
    { name: 'far30', team: -1, yaw: Math.PI, dist: 30 },
  ];
  for (const s of shots) {
    await p.evaluate(([s, KITS]) => {
      const g = window.__game(), S = window.__soldier, H = window.__height, cam = g.camera;
      (g._row || []).forEach((m) => m.root.parent?.remove(m.root));
      const cx = -30, cz = -40, n = 7, row = [];
      for (let i = 0; i < n; i++) {
        const team = s.team >= 0 ? s.team : i % 2, kit = s.team >= 0 ? KITS[i] : KITS[(i * 3) % 7];
        const m = S.buildRobot(team, false); S.setKitLook(m, kit, true); S.setGun(m, ['rifle', 'smg', 'lmg', 'dmr', 'scatter', 'carbine', 'rail'][i % 7]);
        const sp = s.dist > 20 ? 2.4 : 1.25, x = cx + (i - (n - 1) / 2) * sp, z = cz + s.dist;
        m.root.position.set(x, H(x, z), z); m.root.rotation.y = s.yaw; g.scene.add(m.root);
        if (s.dmg) S.setRobotDamaged(m, true);
        for (let f = 0; f < 3; f++) S.animateRobot(m, s.run ? 0.9 + i * 0.7 : 0, s.run ? 1 : 0, 0, 1 + f * 0.016);
        if (s.run) m.sprint = i % 2;
        S.animateRobot(m, s.run ? 0.9 + i * 0.7 : 0, s.run ? 1 : 0, 0, 2);
        row.push(m);
      }
      g._row = row;
      const ch = H(cx, cz);
      cam.position.set(cx, ch + (s.dist > 20 ? 2.2 : 1.45), cz); cam.lookAt(cx, ch + (s.dist > 20 ? 1.0 : 1.1), cz + s.dist);
    }, [s, KITS]);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${s.name}.png` });
  }
  // first-person view
  await p.evaluate(() => { const g = window.__game(); (g._row || []).forEach((m) => m.root.parent?.remove(m.root)); delete g.updateCamera; });
  await p.evaluate(() => { const g = window.__game(); g.updateCamera = Object.getPrototypeOf(g).updateCamera.bind(g); g.camYaw = 0.6; g.camPitch = -0.05; });
  await p.waitForTimeout(500); await p.screenshot({ path: `${out}/fp.png` });
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok'); await b.close();
})();
