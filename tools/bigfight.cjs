// Usage: node tools/bigfight.cjs [port] -> 30 v 30 at full quality; on builds with streaks also airstrike + Titan Mech + helis.
// Frame + update timings while the fight is on (compare against the pre-gameplay build on another port).
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || '5230';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 0, battles: 5, wins: 0, kills: 0, sens: 1, sound: false, prim: 'rifle', gad: 'rocket', opts: { teamSize: 30, tickets: 400, difficulty: 1, vehicles: true, mode: 'conquest' } })));
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__game().autopilot = true; }); await p.waitForTimeout(12000);
  const ex = await p.evaluate(() => { const g = window.__game(); g.autopilot = false; const u = g.player; u.protectT = 999; if (!u.alive) return 'dead';
    // move all robots toward C so the fight is on screen
    for (const q of g.units) if (q.alive && !q.vehicle && !q.isPlayer) { const a = Math.random() * 6.28, r = 8 + Math.random() * 30; q.pos.set(Math.cos(a) * r, 0, Math.sin(a) * r); q.pos.y = window.__height(q.pos.x, q.pos.z); }
    u.pos.set(0, 0, -42); u.pos.y = window.__height(0, -42); g.camYaw = 0; g.camPitch = 0.05;
    const has = !!g.streaks; if (has) { g.streaks.avail = ['air', 'mech']; window.__input.streakPressed = true; }
    return has ? 'streaks' : 'base'; });
  await p.waitForTimeout(1500);
  if (ex === 'streaks') await p.evaluate(() => { const g = window.__game(); if (g.player.vehicle) g.exitVehicle(g.player); window.__strikeAt(0, 10); g.streaks.avail = ['air']; window.__input.streakPressed = true; });
  await p.waitForTimeout(500); if (ex === 'streaks') await p.evaluate(() => { try { window.__strikeAt(10, -5); } catch (e) {} });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const g = window.__game(); g.player.protectT = 999;
    const frames = []; let last = performance.now();
    await new Promise((res) => { const f = (now) => { frames.push(now - last); last = now; if (frames.length < 150) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    let upd = 0; for (let i = 0; i < 120; i++) { const t = performance.now(); g.update(1 / 60); upd += performance.now() - t; }
    frames.sort((a, b) => a - b);
    return { alive: g.units.filter((q) => q.alive).length, vehicles: g.vehicles.filter((v) => v.alive).length, mech: g.vehicles.some((v) => v.spec.kind === 'mech'), strikes: g.streaks ? g.streaks.strikes.length : 0,
      updateMs: +(upd / 120).toFixed(2), frameMedianMs: +frames[75].toFixed(1), frameP90Ms: +frames[135].toFixed(1), renderScale: window.__rs ?? 1 };
  });
  await p.screenshot({ path: `shots/gameplay/bigfight-${port}.png` });
  console.log(ex, JSON.stringify(r), 'errors', errs.length ? errs.slice(0, 2) : 'none');
  await b.close();
})();
