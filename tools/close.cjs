// Soldiers close to the eye: an enemy and a teammate at 6 to 0.6 m on a map. An enemy must be drawn in full at every distance and never come nearer than 0.9 m. Then the player runs into enemies all over the map.   node tools/close.cjs <map> [port=5230] [picture folder]
const { chromium } = require('playwright');
(async () => {
  const [m = 'island', port = 5230, dir] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }); let bad = 0; p.on('pageerror', (e) => { bad++; console.log('ERR', e.message); });
  await p.goto(`http://localhost:${port}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const g = window.__game(); window.__up = g.update.bind(g); g.update = () => {}; });
  const out = [];
  for (const team of [1, 0]) for (const d of [6, 3, 2, 1.4, 1, 0.6]) {
    const [f, gap] = await p.evaluate(([team, d]) => {
      const g = window.__game(), u = g.player, o = g.units.find((q) => q.team === team && !q.isPlayer && q.alive && !q.vehicle); u.hp = o.hp = 100; const at = window.__at ??= { p: u.pos.clone(), y: u.yaw };
      for (const q of g.units) if (q !== u && q !== o) q.pos.set(at.p.x + 300, 0, at.p.z);
      u.pos.copy(at.p); o.pos.set(at.p.x + Math.sin(at.y) * d, at.p.y, at.p.z + Math.cos(at.y) * d); g.camYaw = at.y; g.camPitch = -0.12; g.keepApart(); o.model.root.position.copy(o.pos); o.model.root.rotation.y = at.y + Math.PI; o.model.root.updateMatrixWorld(true); g.updateCamera(1 / 60); return [+(o.model.root.visible ? o.model.uni.uFade.value : 0).toFixed(2), Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z)];
    }, [team, d]);
    await p.waitForTimeout(250); if (dir) await p.screenshot({ path: `${dir}/close-${m}-${team}-${d}.jpg`, type: 'jpeg', quality: 80 });
    if (team === 1 && (f < 1 || gap < 0.9)) bad++; if (team === 0 && f < 0.3) bad++; out.push(`${team ? 'enemy' : 'mate'} ${d} m: ${f}`);
  }
  // straight into enemies, in the open and against walls; the enemy walks too
  const r = await p.evaluate(async () => {
    const T = await import('/src/terrain.ts').catch(() => null), g = window.__game(), u = g.player, o = g.units.find((q) => q.team === 1 && q.alive && !q.vehicle); if (!T) return null; let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, So = await import('/src/solids.ts');
    let n = 0, near = 0, worst = 9; const P = [...g.units.map((q) => q.pos.clone()), ...T.POINTS.map((q) => u.pos.clone().set(q.x, 0, q.z))];
    for (let i = 0; i < 4000 && n < 600; i++) { const c = T.POINTS[Math.floor(R() * T.POINTS.length)], x = c.x + (R() - 0.5) * 40, z = c.z + (R() - 0.5) * 40, y = T.floorAt(x, z, T.pointY(T.POINTS.indexOf(c)) + 1); if (y < 1.5 || !So.fits(x, z, y)) continue; const a = R() * 6.28, ox = x + Math.sin(a) * 1.6, oz = z + Math.cos(a) * 1.6, oy = T.floorAt(ox, oz, y + 0.3); if (Math.abs(oy - y) > 0.4 || !So.fits(ox, oz, oy)) continue; n++;
      for (const q of g.units) if (q !== u && q !== o) q.pos.set(300, 0, 300); u.pos.set(x, y, z); o.pos.set(ox, oy, oz); u.vel.set(0, 0, 0); o.vel.set(0, 0, 0); u.vy = o.vy = 0; u.onGround = o.onGround = true; let w = 9;
      for (let k = 0; k < 90; k++) { g.keepApart(); g.moveUnit(u, Math.sin(a), Math.cos(a), 5.2, 1 / 60, false); g.moveUnit(o, -Math.sin(a), -Math.cos(a), 4.5, 1 / 60, false); if (Math.abs(o.pos.y - u.pos.y) < 1.5) w = Math.min(w, Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z)); }
      if (w < 0.7) near++; worst = Math.min(worst, w); }
    return { n, near, worst };
  });
  if (r) { console.log(`   ${r.n} runs into an enemy: nearest ${r.worst.toFixed(2)} m, under 0.7 m ${r.near}`); if (r.near > r.n * 0.01) bad++; }
  console.log(m, out.join(', '), bad ? 'BAD ' + bad : 'ok'); await b.close(); process.exit(bad ? 1 : 0);
})();
