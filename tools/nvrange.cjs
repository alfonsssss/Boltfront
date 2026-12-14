// node tools/nvrange.cjs [tag] -> Night map, night vision on, enemy soldiers at 25/50/80/120 m: full shot + crops (shots/thermal/nv-*)
const { chromium } = require('playwright');
const tag = process.argv[2] || 'now';
(async () => {
  require('fs').mkdirSync('shots/thermal', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto&map=night'); await p.waitForTimeout(2500); await p.click('.go'); await p.waitForTimeout(300);
  await p.keyboard.press('KeyN');
  const pts = await p.evaluate(() => {
    const h = document.querySelector('.hint'); if (h) h.style.display = 'none';
    const g = window.__game(), u = g.player, H = window.__height; u.protectT = 999;
    const x0 = 0, z0 = -40, R = [25, 50, 80, 120];
    const en = g.units.filter((x) => x.team === 1 && x.alive && !x.vehicle).slice(0, 4);
    for (const o of g.units) if (!en.includes(o) && o !== u) o.pos.set(300 + o.id, 0, 300);
    g._u = g.update; g.update = () => {};
    const place = () => { u.pos.set(x0, H(x0, z0), z0); g.camYaw = 0; g.camPitch = -0.02; en.forEach((e, k) => { const z = z0 + R[k], x = x0 + (k - 1.5) * 6; e.pos.set(x, H(x, z), z); e.yaw = Math.PI / 2; e.protectT = 99; }); };
    for (let i = 0; i < 4; i++) { place(); g._u(1 / 60); place(); g.updateCamera(1 / 60); }
    return en.map((e) => { const v = e.pos.clone(); v.y += 0.9; v.project(g.camera); return [Math.round((v.x + 1) * 640), Math.round((1 - v.y) * 360)]; });
  });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `shots/thermal/nv-${tag}-full.png` });
  for (let i = 0; i < 4; i++) { const [x, y] = pts[i]; await p.screenshot({ path: `shots/thermal/nv-${tag}-${[25, 50, 80, 120][i]}m.png`, clip: { x: Math.max(0, x - 40), y: Math.max(0, y - 40), width: 80, height: 80 } }); }
  console.log(JSON.stringify(pts), errs.length ? errs : 'no errors'); await b.close();
})();
