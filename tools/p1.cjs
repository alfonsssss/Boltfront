// Usage: node tools/p1.cjs <outDir> -> phase-1 checks: bots near the fronts after 60 s, spawn screen + spawning at a flag and at a squad mate, final battle shot
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shots/gameplay'; require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  // 1) fronts: share of living bots within 40 m of one of their team's (max 2) front points after 60 s
  const fr = await p.evaluate(() => { const g = window.__game(); const P = [{ x: -78, z: -40 }, { x: 70, z: -52 }, { x: 0, z: 0 }, { x: -70, z: 52 }, { x: 78, z: 40 }];
    g.autopilot = true; const shares = []; const share = () => { let n = 0, near = 0; for (const u of g.units) { if (!u.alive || u.isPlayer || u.squad) continue; n++; if (g.fronts[u.team].some((pi) => Math.hypot(P[pi].x - u.pos.x, P[pi].z - u.pos.z) < 40)) near++; } return near / n; };
    for (let i = 1; i <= 60 * 70; i++) { g.update(1 / 60); if (i >= 60 * 50 && i % 60 === 0) shares.push(share()); } g.autopilot = false; if (!g.player.alive) g.spawn(g.player);
    let n = 0, near = 0; const far = []; for (const u of g.units) { if (!u.alive || u.isPlayer || u.squad) continue; n++; const dmin = Math.min(...g.fronts[u.team].map((pi) => Math.hypot(P[pi].x - u.pos.x, P[pi].z - u.pos.z))); if (dmin < 40) near++; else far.push(`${u.team}:${Math.round(dmin)}${u.target ? 'T' : ''}${u.vehicle ? 'V' : u.claim ? 'C' : ''}${u.role}`); }
    return { n, near, share: near / n, avg50to70: +(shares.reduce((a, b) => a + b, 0) / shares.length).toFixed(2), fronts: g.fronts.map((f) => f.join('+')), far: far.join(' ') }; });
  console.log('fronts after 60s', JSON.stringify(fr), fr.avg50to70 >= 0.6 ? 'OK' : 'FAIL');
  // 2) spawn screen: kill the player, wait for the killcam, screenshot, then spawn at a squad mate
  await p.evaluate(() => { const g = window.__game(); const e = g.units.find((u) => u.team === 1 && u.alive); g.player.protectT = 0; g.damage(g.player, 999, e); });
  for (let i = 0; i < 12; i++) { await p.evaluate(() => { const g = window.__game(); for (let k = 0; k < 20; k++) g.update(1 / 60); }); await p.waitForTimeout(300); }
  await p.waitForSelector('.panel.death', { timeout: 15000 });
  await p.evaluate(() => { const g = window.__game(); for (const m of g.squad) { m.lastHurt = -99; } for (let k = 0; k < 200; k++) { g.player.respawnT = 0; g.update(1 / 60); } });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/spawn-screen.png` });
  const opts = await p.evaluate(() => window.__game().spawnOptions().map((o) => `${o.label}:${o.ok ? 'ok' : o.why}`));
  console.log('spawn options', opts.join(' '));
  const mate = await p.evaluate(() => { const g = window.__game(); const m = g.squad.find((q) => q.alive && !g.safeMate(q)); if (!m) return null; g.playerSpawnPoint = 100 + m.id; return m.name; });
  if (mate) { await p.click('.go'); await p.waitForTimeout(400);
    const d = await p.evaluate((n) => { const g = window.__game(); const m = g.units.find((u) => u.name === n); return { d: Math.hypot(m.pos.x - g.player.pos.x, m.pos.z - g.player.pos.z), alive: g.player.alive }; }, mate);
    console.log('spawned at squad mate', mate, JSON.stringify(d), d.alive && d.d < 4.5 ? 'OK' : 'FAIL'); }
  else console.log('no safe squad mate right now (all in combat)');
  // 3) spawn at a flag via the spawn screen
  await p.evaluate(() => { const g = window.__game(); g.points[3].owner = 0; g.points[3].ctl = 1; g.points[3].contested = false; const e = g.units.find((u) => u.team === 1 && u.alive); g.player.protectT = 0; g.damage(g.player, 999, e); g.killcamT = 9; });
  for (let i = 0; i < 8; i++) { await p.evaluate(() => { const g = window.__game(); g.points[3].owner = 0; g.points[3].contested = false; g.player.respawnT = 0; g.killcamT = 9; g.update(1 / 60); }); await p.waitForTimeout(250); }
  await p.waitForSelector('.panel.death', { timeout: 15000 });
  const fl = await p.evaluate(() => { const g = window.__game(); g.points[3].owner = 0; g.points[3].contested = false; const b = document.querySelector('.spot[data-pi="3"]'); if (b) b.click(); return !!b; });
  await p.click('.go'); await p.waitForTimeout(300);
  const fd = await p.evaluate(() => { const g = window.__game(); return Math.hypot(g.player.pos.x + 70, g.player.pos.z - 52); });
  console.log('spawned at flag D', fl, fd.toFixed(1), fd < 10 ? 'OK' : 'FAIL');
  // 4) final battle
  await p.evaluate(() => { const g = window.__game(); g.time = 239.5; for (let k = 0; k < 60 * 25; k++) { g.player.protectT = 1; g.update(1 / 60); } });
  await p.waitForTimeout(400); await p.screenshot({ path: `${out}/final-battle.png` });
  const fb = await p.evaluate(() => { const g = window.__game(); return { final: g.final, fp: g.finalPoint, fronts: g.fronts }; });
  console.log('final battle', JSON.stringify(fb));
  console.log(errs.length ? 'ERRORS: ' + errs.slice(0, 5).join(' | ') : 'no page errors');
  await b.close();
})();
