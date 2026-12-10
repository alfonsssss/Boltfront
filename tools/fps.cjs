// Usage: node tools/fps.cjs [port] [throttle] -> full quality with dynamic resolution, 28 robots: frame + update timings
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || '5230';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 0, battles: 5, wins: 0, kills: 0, sens: 1, sound: false, prim: 'rifle', gad: 'rocket', opts: { teamSize: Number(process.env.TEAM || 30), tickets: 220, difficulty: 1, vehicles: true } })));
  await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__game().autopilot = true; }); await p.waitForTimeout(15000);
  const cdp = await p.context().newCDPSession(p);
  if (process.argv[3] === 'throttle') await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await p.evaluate(async () => {
    const g = window.__game(); const n = g.units.length;
    let upd = 0; for (let i = 0; i < 120; i++) { const t = performance.now(); g.update(1 / 60); upd += performance.now() - t; }
    const frames = []; let last = performance.now();
    await new Promise((res) => { const f = (now) => { frames.push(now - last); last = now; if (frames.length < 90) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    frames.sort((a, b) => a - b);
    return { units: n, updateMs: +(upd / 120).toFixed(2), frameMedianMs: +frames[45].toFixed(1), renderScale: window.__rs ?? 1 };
  });
  console.log(JSON.stringify(r));
  await b.close();
})();
