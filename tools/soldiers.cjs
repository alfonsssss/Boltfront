// node tools/soldiers.cjs [outDir] [shot,shot] -> soldier pose sheet: every class, run cycle, aim, reload, crouch, hit, death, and how both teams read at 60 m
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || '/tmp/soldiers', only = (process.argv[3] || '').split(',').filter(Boolean); require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 480 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/crazygames|403|Failed to load|ERR_/.test(m.text())) errs.push(m.text().slice(0, 600)); });
  await p.goto('http://localhost:5230/?noauto&map=sunset&mapid=canyon'); await p.waitForFunction(() => window.__game && window.__game(), null, { timeout: 60000 });
  await p.waitForFunction(() => window.__frame && window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
  await p.evaluate(() => { window.__hold = true; document.querySelector('#ui').style.display = 'none'; });
  const GUNS = ['ak47', 'm4', 'm249', 'mp5', 'm870', 'svd', 'm24', 'm9'], KITS = ['rifleman', 'assault', 'engineer', 'recon', 'heavy', 'medic', 'pilot', 'rifleman'];
  const shots = {
    front: { yaw: Math.PI - 0.25 }, back: { yaw: 0.5 }, side: { yaw: Math.PI / 2, amt: 0 }, run: { yaw: Math.PI / 2, amt: 0.75, cyc: 1 }, sprint: { yaw: Math.PI / 2, amt: 1, cyc: 1, sprint: 1 }, walk: { yaw: Math.PI / 2, amt: 0.35, cyc: 1, aim: 0 },
    strafe: { yaw: Math.PI, amt: 0.7, cyc: 1, mx: 1, mz: 0 }, reload: { yaw: Math.PI - 0.6, reload: 1 }, crouch: { yaw: Math.PI / 2 + 0.4, crouch: 1 }, hit: { yaw: Math.PI / 2, hit: 1 }, death: { yaw: Math.PI / 2, death: 1 }, seat: { yaw: Math.PI / 2 + 0.3, seat: 1 }, far: { yaw: Math.PI, dist: 60, fov: 14 },
  };
  for (const [name, s] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    await p.evaluate(([s, KITS, GUNS]) => {
      const g = window.__game(), S = window.__soldier, T = window.__T, sc = window.__scene; (window._row || []).forEach((m) => sc.remove(m.root));
      for (const u of g.units) u.model.root.visible = false; for (const v of g.vehicles) v.root.visible = false;
      const cx = 0, cz = -113, d = s.dist || 6.6, row = window._row = [], y = T.floorAt(cx, cz + d, 40);
      for (let i = 0; i < 8; i++) {
        const m = S.buildRobot(i % 2, false); S.setKitLook(m, KITS[i], true); S.setGun(m, GUNS[i]); const x = (i - 3.5) * (s.death ? 1.6 : 1.28), q = i / 8;
        m.root.position.set(cx + x, y, cz + d); m.root.rotation.y = s.yaw; sc.add(m.root);
        m.aim = s.aim ?? 1; m.sprint = s.sprint || 0; m.crouch = s.crouch || 0; m.mx = s.mx ?? 0; m.mz = s.mz ?? 1; m.lookT = 99; if (s.reload) m.reload = 0.05 + q; if (s.hit) { m.stagger = 1; m.hitX = Math.sin(i * 0.8); m.hitZ = Math.cos(i * 0.8); }
        if (s.seat) S.seatRobot(m); else S.animateRobot(m, s.cyc ? q * Math.PI * 2 : 0, s.amt || 0, 0, 1);
        if (s.death) { S.startDeath(m, { x: Math.cos(i * 0.9) * 5, y: 1, z: Math.sin(i * 0.9) * 5, length() { return 5; } }, sc); }
        row.push(m);
      }
      if (s.death) for (let i = 0; i < 8; i++) { const dt = 1 / 60, m = window._row[i]; for (let t = 0; t < (i + 1) * 0.28; t += dt) S.updateDying(dt, T.floorAt, { puff() {}, dust() {} }, m); }
      const L = [cx, y + (s.death ? 0.7 : 0.93), cz + d]; g.update = () => {}; g.viewGun.visible = false;
      window.__view = (c) => { c.position.set(cx, y + 1.5, cz + (s.dist ? 0 : -1.4)); c.lookAt(...L); c.fov = s.fov || 32; c.updateProjectionMatrix(); g.viewGun.visible = false; };
    }, [s, KITS, GUNS]);
    await p.evaluate(() => { const t = performance.now(); window.__frame(t); window.__frame(t + 1); window.__frame(t + 2); }); await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
  }
  console.log(errs.length ? errs.slice(0, 5).join('\n') : 'ok'); await b.close();
})();
