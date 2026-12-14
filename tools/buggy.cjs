// node tools/buggy.cjs [tag] -> close-up shots of the Scout Buggy from two sides (shots/buggy/)
const { chromium } = require('playwright');
const tag = process.argv[2] || 'now';
(async () => {
  require('fs').mkdirSync('shots/buggy', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('boltfront_v1') || '{}'); s.tut = true; localStorage.setItem('boltfront_v1', JSON.stringify(s)); }); await p.reload(); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(300);
  for (const [k, a] of [['front', 0.6], ['side', 2.2]]) {
    await p.evaluate((a) => { const g = window.__game(), u = g.player, H = window.__height; document.querySelector('#ui').style.visibility = 'hidden';
      const v = g.vehicles.find((x) => x.team === 0 && x.spec.kind === 'buggy'); g._u ??= g.update; g.update = () => {};
      const fy = v.yaw + a, x = v.pos.x + Math.sin(fy) * 5.5, z = v.pos.z + Math.cos(fy) * 5.5; u.pos.set(x, H(x, z), z); g.camYaw = Math.atan2(v.pos.x - x, v.pos.z - z); g.camPitch = -0.2;
      for (const o of g.units) if (o !== u) o.pos.set(300 + o.id, 0, 300);
      for (let i = 0; i < 3; i++) { g._u(1 / 60); u.pos.set(x, H(x, z), z); g.updateCamera(1 / 60); } }, a);
    await p.waitForTimeout(600); await p.screenshot({ path: `shots/buggy/${tag}-${k}.jpg`, type: 'jpeg', quality: 85 });
  }
  await b.close();
})();
