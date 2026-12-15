// node tools/sightcheck.cjs -> aims every gun (default sight) and raycasts the view gun around the aim point:
// 'above' = share of rays just above the aim point that hit the gun (must be ~0 so the target stays visible),
// 'ring' = share of a small ring around the aim point that is covered (iron sights may cover the bottom, optics none)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(4000);
  await p.evaluate(() => { const s = window.__save(); s.xp = 1e7; s.tut = true; });
  await p.click('.go'); await p.waitForTimeout(600);
  const list = (await p.evaluate(() => window.__weaponsList())).map(([id, sec]) => [id, sec ? 'sec' : 'prim']);
  const rows = [];
  for (const [id, kind] of list) {
    const r = await p.evaluate(([id, kind]) => {
      const g = window.__game(), pl = g.player, s = window.__save(), T = window.__THREE;
      s.att = s.att || {}; delete s.att[id]; window.__pick(kind === 'sec' ? 'q' : 'p', id); g.equipPlayer(); if (kind === 'sec') g.setSlot(1);
      g.firstPerson = true; pl.pos.set(-30, window.__height(-30, -70), -70); g.camYaw = 0.4; g.camPitch = 0.02;
      for (let i = 0; i < 40; i++) { pl.protectT = 1; g.update(1 / 60); g.aimZoom = 1; window.__input.aim = true; g.updateCamera(1 / 60); }
      g.scene.updateMatrixWorld(true);
      const meshes = []; g.viewGun.traverse((o) => { if (o.isMesh && o.visible && o.name !== 'outline' && !o.material.transparent) meshes.push(o); });
      const rc = new T.Raycaster(); const cam = g.camera; const asp = cam.aspect;
      const hit = (x, y) => { rc.setFromCamera(new T.Vector2(x, y), cam); return rc.intersectObjects(meshes, false).length > 0; };
      let ab = 0, an = 0; for (let dy = 0.015; dy <= 0.12; dy += 0.015) for (let dx = -0.06; dx <= 0.061; dx += 0.02) { an++; if (hit(dx / asp, dy)) ab++; }
      let rg = 0, rn = 0; for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) { rn++; if (hit(Math.cos(a) * 0.05 / asp, Math.sin(a) * 0.05)) rg++; }
      const sight = g.playerPrim && (kind === 'sec' ? g.playerSec : g.playerPrim);
      const hits = (x, y) => { rc.setFromCamera(new T.Vector2(x, y), cam); return rc.intersectObjects(meshes, false).map((h) => h.object.name + ':' + (h.object.material.name || h.object.material.type)).slice(0, 2).join(','); };
      return { what: hits(0, 0.03), id, above: +(ab / an).toFixed(2), ring: +(rg / rn).toFixed(2), center: hit(0, 0) };
    }, [id, kind]);
    rows.push(r); console.log(JSON.stringify(r), r.above > 0.05 ? 'BLOCKED' : 'ok');
  }
  await b.close();
})();
