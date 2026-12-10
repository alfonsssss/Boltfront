// node tools/ads.cjs -> aim-down-sights screenshot of each weapon
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; });
  const ids = ['rifle', 'smg', 'carbine', 'lmg', 'scatter', 'dmr', 'rail'];
  require('fs').mkdirSync('shots/guns', { recursive: true });
  for (const id of ids) for (const fp of [true]) {
    const r = await p.evaluate(([id, fp]) => {
      const g = window.__game(); const pl = g.player;
      if (g._upd) g.update = g._upd;
      g.playerPrim = g.constructor.PRIMS.find((w) => w.id === id); g.equipPlayer(); g.firstPerson = true; window.__ads = fp;
      pl.pos.set(-30, 0, -70); g.camYaw = 0.4; g.camPitch = 0.02;
      for (let i = 0; i < 10; i++) { pl.protectT = 1; g.update(1 / 60); g.aimZoom = 1; g.aimZoom = 1; g.updateCamera(1 / 60); }
      g.aimZoom = 1; g.updateCamera(1 / 60); g._upd = g.update; g.update = () => {};
      const m = new pl.pos.constructor(); g.muzzlePos(pl, m); return [m.x, m.y, m.z].map((v) => v.toFixed(2)).join(',');
    }, [id, fp]);
    await p.waitForTimeout(150); await p.evaluate(() => window.__game().ui && 0);
    await p.screenshot({ path: `shots/guns/${id}-ads.png` });
  }
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await b.close();
})();
