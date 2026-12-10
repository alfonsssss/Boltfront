// Usage: node tools/p7.cjs <outDir> -> slide, vault, streak banner, radio, killcam, spawn map, last stand
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/p7';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(800);
  await p.evaluate(() => { const h = document.querySelector('.hint'); if (h) h.style.display = 'none'; });
  const step = (n) => p.evaluate((n) => { const g = window.__game(); for (let i = 0; i < n; i++) { if (g.player.alive) g.player.protectT = 1; g.update(1 / 60); g.updateCamera(1 / 60); } }, n);
  await step(240);
  // slide
  await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await step(30); await p.keyboard.press('KeyC'); await step(12);
  const sl = await p.evaluate(() => ({ slideT: window.__game().slideT, eye: window.__game().eyeDrop }));
  await p.screenshot({ path: `${out}/slide.png` });
  await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft'); await step(60);
  // dash
  const d0 = await p.evaluate(() => window.__game().player.pos.clone());
  await p.evaluate(() => { for (let i = 0; i < 2; i++) { dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' })); } }); await step(20); // (headless frames are too slow for a real double-tap)
  const dash = await p.evaluate((d0) => { const g = window.__game(); return { moved: Math.hypot(g.player.pos.x - d0.x, g.player.pos.z - d0.z).toFixed(2), cd: g.dashCd.toFixed(2) }; }, d0);
  // vault: stand in front of a cover wall at point A and jump
  const vault = await p.evaluate(() => {
    const g = window.__game(); const pl = g.player; let res = 'no wall';
    const obs = window.__obstacles ? window.__obstacles() : null; if (!obs) return 'no hook';
    for (const o of obs) { const gh = window.__height(o.x, o.z); if (o.top - gh < 1.0 || o.top - gh > 1.6 || o.r > 0.7) continue;
      for (const a of [0, 1.57, 3.14, 4.71]) { const x = o.x - Math.sin(a) * 1.4, z = o.z - Math.cos(a) * 1.4; if (Math.abs(window.__height(x, z) - gh) > 0.4) continue;
        pl.pos.set(x, window.__height(x, z), z); pl.vel.set(0, 0, 0); g.camYaw = a; pl.yaw = a; g.mantleT = -1;
        if (g.tryMantle(pl, Math.sin(a), Math.cos(a))) { for (let i = 0; i < 40; i++) { pl.protectT = 1; g.update(1 / 60); } return 'vaulted ' + Math.hypot(pl.pos.x - x, pl.pos.z - z).toFixed(2) + ' m'; } } }
    return res; });
  // streak banner + radio
  await p.evaluate(() => { const g = window.__game(); g.events.push({ type: 'streak', data: 5 }); g.radio(0, 'Point B is ours!'); g.radio(0, "They're taking C! Need backup!"); g.xp(100, 'KILL'); g.xp(50, 'HEADSHOT'); });
  await step(20); await p.screenshot({ path: `${out}/streak-radio.png` });
  // killcam
  await p.evaluate(() => { const g = window.__game(); const k = g.units.find((u) => u.team === 1 && u.alive && !u.vehicle); k.hp = 63; g.player.protectT = 0; g.kill(g.player, k, false); });
  await step(80); await p.screenshot({ path: `${out}/killcam.png` });
  await step(130); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/spawnmap.png` });
  const ov = await p.evaluate(() => !!document.querySelector('.smap'));
  // deploy, last stand
  await p.evaluate(() => { const g = window.__game(); g.player.respawnT = 0; }); await p.click('.go'); await step(5);
  await p.evaluate(() => { const g = window.__game(); g.tickets[0] = 29; });
  await step(30); await p.screenshot({ path: `${out}/laststand-banner.png` });
  await p.evaluate(async () => { const g = window.__game(); for (let i = 0; i < 9 * 60; i++) { g.player.protectT = 1; g.update(1 / 60); } });
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/laststand-sky.png` });
  console.log(JSON.stringify({ sl, dash, vault, ov }), errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
