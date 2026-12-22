// node tools/aimall.cjs [port] -> hip + aim screenshot of every primary, pistol and gadget (default optic) -> shots/aim/
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForFunction(() => !document.getElementById('pre'), null, { timeout: 60000 }); await p.waitForTimeout(6000);
  await p.evaluate(() => { const s = window.__save(); s.xp = 1e7; });
  await p.click('.hplay'); await p.waitForTimeout(600);
  await p.evaluate(() => { for (const q of document.querySelectorAll('.hint,.feed,.radio')) q.style.display = 'none'; });
  const list = (await p.evaluate(() => window.__weaponsList())).map(([id, sec]) => [id, sec ? 'sec' : 'prim']);
  for (const id of ['rocket', 'grenade', 'smoke', 'charge', 'stinger', 'ammobox']) list.push([id, 'gad']); const only = process.argv[3]?.split(','); if (only) list.splice(0, list.length, ...list.filter((q) => only.includes(q[0])));
  require('fs').mkdirSync('shots/aim', { recursive: true });
  const shots = [];
  for (const [id, kind] of list) for (const z of [0, 1]) {
    await p.evaluate(([id, kind, z]) => {
      const g = window.__game(), pl = g.player, s = window.__save();
      if (g._upd) g.update = g._upd;
      if (kind === 'gad') { window.__pick('g', id); g.equipPlayer(); pl.weapon = 1; pl.rockets = pl.gad.count; }
      else { s.att = s.att || {}; delete s.att[id]; window.__pick(kind === 'sec' ? 'q' : 'p', id); g.equipPlayer(); if (kind === 'sec') g.setSlot(1); }
      g.firstPerson = true; pl.pos.set(-30, window.__height(-30, -70), -70); g.camYaw = 0.4; g.camPitch = 0.02;
      for (let i = 0; i < 14; i++) { pl.protectT = 1; g.update(1 / 60); g.aimZoom = z; window.__input && (window.__input.aim = !!z); g.updateCamera(1 / 60); }
      g._upd = g.update; g.update = () => {};
    }, [id, kind, z]);
    await p.waitForTimeout(250);
    const f = `shots/aim/${id}-${z ? 'aim' : 'hip'}.jpg`; await p.screenshot({ path: f, type: 'jpeg' }); shots.push(f);
  }
  console.log(shots.length, 'shots', errs.length ? 'ERR ' + errs.join(' | ') : 'no errors');
  await b.close();
})();
