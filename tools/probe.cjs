const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto('http://localhost:5230/'); await p.waitForTimeout(2000);
  const r = await p.evaluate(async () => { const T = await import('/src/terrain.ts');
    const rows = []; for (let z = -100; z >= -116; z -= 2) { let row = z + ': '; for (let x = -18; x <= -4; x += 2) row += T.height(x, z).toFixed(1).padStart(5); rows.push(row); }
    const obs = T.obstacles.filter((o) => Math.hypot(o.x + 10, o.z + 108) < 8).map((o) => `${o.x.toFixed(1)},${o.z.toFixed(1)} r${o.r.toFixed(1)} top${o.top.toFixed(1)}`);
    return rows.join('\n') + '\nobs: ' + obs.join(' | '); });
  console.log(r); await b.close();
})();
