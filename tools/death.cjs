// node tools/death.cjs [outDir] -> a soldier dies in front of the camera: tumble + helmet pop (0.4 s), poof (1.55 s), gone (1.8 s); respawn resets the pose
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/death'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(600);
  const r0 = await p.evaluate(() => {
    document.querySelector('#ui').style.visibility = 'hidden';
    const g = window.__game(), pl = g.player, H = window.__height; g._upd = g.update; g.update = () => {};
    pl.pos.set(-30, H(-30, -70), -70); g.camYaw = 0; g.camPitch = -0.15; pl.protectT = 99;
    const v = g.units.find((u) => u.team === 1); v.vehicle = null; v.pos.set(-30, H(-30, -65), -65); v.yaw = Math.PI; v.protectT = 0; v.hp = 10;
    for (const u of g.units) if (u !== v && u !== pl) { u.pos.set(200 + u.id, 0, 200); }
    for (let i = 0; i < 4; i++) g._upd(1 / 60);
    v.pos.set(-30, H(-30, -65), -65); v.protectT = 0;
    g.damage(v, 50, pl); g._v = v; return { alive: v.alive, inScene: !!v.model.root.parent };
  });
  const step = (t) => p.evaluate((t) => { const g = window.__game(); for (let i = 0; i < Math.round(t * 60); i++) g._upd(1 / 60); const v = g._v; return { t, inScene: !!v.model.root.parent, rotX: +v.model.root.rotation.x.toFixed(2), rotZ: +v.model.root.rotation.z.toFixed(2) }; }, t);
  const log = [r0];
  log.push(await step(0.4)); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/1-tumble.png` });
  log.push(await step(1.15)); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/2-poof.png` });
  log.push(await step(0.3)); await p.screenshot({ path: `${out}/3-gone.png` });
  const re = await p.evaluate(() => { const g = window.__game(), v = g._v; g.spawn(v); return { alive: v.alive, inScene: !!v.model.root.parent, rotX: v.model.root.rotation.x, vis: v.model.root.visible }; });
  log.push(re);
  console.log(JSON.stringify(log));
  const ok = !r0.alive && log[1].inScene && Math.abs(log[1].rotX) + Math.abs(log[1].rotZ) > 0.5 && !log[3].inScene && re.inScene && re.rotX === 0 && re.vis;
  console.log(ok ? 'death OK' : 'death FAIL', errs.length ? 'ERR ' + errs.join(' | ') : 'no errors'); await b.close();
})();
