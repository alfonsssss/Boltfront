// node tools/maps.cjs [ids] -> per map: reachability of every flag from both bases + around, flag heights, shots (shots/maps/)
const { chromium } = require('playwright');
const ids = (process.argv[2] || 'island,snow,canyon,volcano').split(',');
(async () => {
  require('fs').mkdirSync('shots/maps', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const id of ids) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`http://localhost:5230/?noauto&map=sunset&mapid=${id}`); await p.waitForTimeout(3500);
    await p.screenshot({ path: `shots/maps/${id}-menu.jpg`, type: 'jpeg', quality: 80 });
    await p.click('.go'); await p.waitForTimeout(400);
    const info = await p.evaluate(() => {
      const g = window.__game(), P = window.__points, W = window.__walk, H = window.__height;
      const bases = [[0, -128], [0, 128]];
      const reach = P.map((pt, i) => bases.map(([x, z]) => { for (let r = 0; r < 20; r += 3) for (let a = 0; a < 6.28; a += 0.8) if (W(i, x + Math.cos(a) * r, z + Math.sin(a) * r)) return 1; return 0; }).join(''));
      // share of walkable land cells that can reach C (catches cut-off plateaus)
      let land = 0, ok = 0; for (let x = -150; x <= 150; x += 6) for (let z = -150; z <= 150; z += 6) { if (H(x, z) < 1.2) continue; land++; if (W(2, x, z)) ok++; }
      return { map: window.__map(), reach, flagsH: P.map((q) => q.name + Math.round(H(q.x, q.z))), reachShare: Math.round(ok / land * 100) };
    });
    // ground shots: from C looking at A, and from base 0 looking at C
    const shot = async (name, x, z, tx, tz, up = 1.7) => {
      await p.evaluate(([x, z, tx, tz, up]) => { const g = window.__game(), u = g.player, H = window.__height; const h = document.querySelector('.hint'); if (h) h.style.display = 'none';
        g._u ??= g.update; g.update = () => {}; u.protectT = 99; u.pos.set(x, H(x, z), z); g.camYaw = Math.atan2(tx - x, tz - z); g.camPitch = up > 5 ? -0.35 : -0.03;
        for (let i = 0; i < 3; i++) { g._u(1 / 60); u.pos.set(x, H(x, z) + (up > 5 ? up : 0), z); g.updateCamera(1 / 60); } }, [x, z, tx, tz, up]);
      await p.waitForTimeout(700); await p.screenshot({ path: `shots/maps/${id}-${name}.jpg`, type: 'jpeg', quality: 80 });
    };
    const P = await p.evaluate(() => window.__points.map((q) => [q.x, q.z]));
    await shot('base', 0, -120, 0, 0);
    await shot('c-to-a', P[2][0] + 6, P[2][1] + 6, P[0][0], P[0][1]);
    await shot('high', 0, -150, 0, 0, 45);
    console.log(id, JSON.stringify(info), errs.length ? errs : 'no errors'); await p.close();
  }
  await b.close();
})();
