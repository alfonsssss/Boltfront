// node tools/guncloseup.cjs [outDir] -> side close-up of every weapon model + first-person hip view while firing
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/guns2'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto' + (process.env.MAP ? '&map=' + process.env.MAP : '')); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelector('#ui').style.visibility = 'hidden'; });
  const ids = process.env.IDS ? process.env.IDS.split(',') : ['rifle', 'smg', 'carbine', 'lmg', 'scatter', 'dmr', 'rail', 'rocket', 'grenade'];
  for (const id of ids) {
    for (const mode of ['side', 'fp']) {
      await p.evaluate(([id, mode]) => {
        const g = window.__game(); const pl = g.player;
        if (g._upd) { g.update = g._upd; g.updateCamera = g._cam; }
        const gad = id === 'rocket' || id === 'grenade';
        if (gad) { g.playerGad = g.constructor.GADS.find((w) => w.id === id); g.equipPlayer(); pl.weapon = 1; pl.rockets = 3; }
        else { g.playerPrim = g.constructor.PRIMS.find((w) => w.id === id); g.equipPlayer(); pl.weapon = 0; }
        g.firstPerson = true; pl.pos.set(-30, 0, -70); g.camYaw = 2.2; g.camPitch = 0.12;
        for (let i = 0; i < 10; i++) { pl.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); }
        if (mode === 'fp') { pl.fireT = 0; g.playerFire(); }
        g._upd = g.update; g._cam = g.updateCamera; g.update = () => {};
        const cam = g._cam.bind(g);
        g.updateCamera = (dt) => { cam(dt); if (mode === 'side') { g.viewGun.position.set(0.0, -0.06, -0.85); g.viewGun.rotation.set(0.08, -1.45, 0); } };
      }, [id, mode]);
      await p.waitForTimeout(mode === 'fp' ? 60 : 300);
      await p.screenshot({ path: `${out}/${id}-${mode}.png` });
    }
  }
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok'); await b.close();
})();
