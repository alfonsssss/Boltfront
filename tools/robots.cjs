// node tools/robots.cjs [outDir] -> line-up of both teams x three classes, close (4 m) and far (30 m)
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/robots'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelector('#ui').style.visibility = 'hidden'; });
  for (const [name, dist, dmg] of [['close', 5.5, false], ['far', 30, false], ['damaged', 5.5, true]]) {
    await p.evaluate(([dist, dmg]) => {
      const g = window.__game(); const pl = g.player;
      if (g._upd) { g.update = g._upd; }
      pl.pos.set(-30, 0, -70); g.camYaw = 0; g.camPitch = dist > 20 ? -0.06 : -0.2;
      for (let i = 0; i < 3; i++) { pl.protectT = 1; g.update(1 / 60); }
      const guns = ['smg', 'rifle', 'lmg'];
      const picks = [...g.units.filter((u) => u.team === 0 && !u.isPlayer).slice(0, 3), ...g.units.filter((u) => u.team === 1).slice(0, 3)];
      picks.forEach((u, i) => {
        u.prim = g.constructor.PRIMS.find((w) => w.id === guns[i % 3]);
        if (!u.alive) g.spawn(u); u.vehicle = null;
        const x = -30 + (i - 2.5) * (dist > 20 ? 2.6 : 1.55), z = -70 + dist;
        u.pos.set(x, 0, z); u.pos.y = window.__height ? window.__height(x, z) : u.pos.y; u.yaw = Math.PI + (i - 2.5) * 0.15; u.pitch = 0; u.walk = i; u.moveAmt = 0;
        g.spawnSetGun ? 0 : 0; u.hp = dmg ? 30 : 100; u.protectT = 9;
      });
      g._picks = picks;
      for (let i = 0; i < 4; i++) { g.updateCamera(1 / 60); picks.forEach((u, j) => { u.pos.y = window.__height(u.pos.x, u.pos.z); u.target = null; u.moveAmt = 0; }); g.update(1 / 60); picks.forEach((u, j) => { const x = -30 + (j - 2.5) * (dist > 20 ? 2.6 : 1.55); u.pos.set(x, window.__height(x, -70 + dist), -70 + dist); u.yaw = Math.PI + (j - 2.5) * 0.15; u.model.root.position.copy(u.pos); u.model.root.rotation.y = u.yaw; }); }
      if (dmg) picks.forEach((u) => { u.protectT = 0; } ); if (dmg) picks.forEach((u) => g.damage(u, 0.01, g.units.find((o) => o.team !== u.team)));
      picks.forEach((u) => { u.model.uni.uFlash.value = 0; u.model.stagger = 0; }); g._upd = g.update; g.update = () => {};
      pl.pos.y = window.__height(pl.pos.x, pl.pos.z);
    }, [dist, dmg]);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/${name}.png` });
  }
  console.log(errs.length ? 'ERR ' + errs.join(' | ') : 'ok'); await b.close();
})();
