// Bullets through walls: every gun at an enemy behind a hotel wall, the same shot in the open, and a check that nothing thick lets a bullet through.   node tools/walls.cjs [map=hotel] [port=5230]
const { chromium } = require('playwright');
(async () => {
  const [m = 'hotel', port = 5230] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); let bad = 0; p.on('pageerror', (e) => { bad++; console.log('ERR', e.message); });
  await p.goto(`http://localhost:${port}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const T = await import('/src/terrain.ts'), S = await import('/src/solids.ts'), A = await import('/src/arms.ts'), g = window.__game(), u = g.player; g.update = () => {}; g.camera.up.set(0, 1, 0); let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const C = g.camera, V = (x, y, z) => C.position.clone().set(x, y, z), out = { thin: 0, thick: 0, leak: [], through: 0, none: 0 };
    // rays at everything built: a box that is thicker than 0.6 m (the default depth; a sniper rifle manages 0.95) along the ray must stop the bullet
    for (let i = 0; i < 30000; i++) {
      const e = S.solids[Math.floor(R() * S.solids.length)], a = R() * 6.283, d = V(Math.sin(a), (R() - 0.5) * 0.3, Math.cos(a)).normalize(), c = V(e.x + (R() - 0.5) * e.hx, e.y + (R() - 0.5) * e.hy, e.z + (R() - 0.5) * e.hz), o = c.clone().addScaledVector(d, -(e.r + 2.5));
      const t = T.rayHitWorld(o, d, 60); if (t >= 59) continue; const q = T.goThrough(o, d, t); if (!q) { out.none++; continue; } out.through++; const k = q.t - t; if (k > 0.62) out.leak.push([e.mat, k.toFixed(2)]);
      // behind the far side there must be air: a ray straight back has to meet the far side at once
      const x = o.clone().addScaledVector(d, q.t + 0.03), back = T.rayHitWorld(x, d.clone().negate(), 1); if (back > 0.12) out.leak.push(['hole', back.toFixed(2), x.toArray().map((v) => +v.toFixed(1)).join(',')]);
    }
    // an enemy 2 m behind the lobby wall, the player 2 m in front of it
    const P = [];
    if (g.units.length) {
      const y = T.floorAt(-5, -26, T.pointY(2) + 1), foe = g.units.find((q) => q.team === 1);
      for (const w of [...A.PRIMARIES, ...A.SECONDARIES]) {
        if (w.shot) continue; const row = [w.name];
        for (const wall of [0, 1]) { for (const q of g.units) if (q !== u && q !== foe) q.pos.set(200, 0, 200); const z = -26.5, dx = wall ? 4 : 1.4; u.alive = foe.alive = true; u.vehicle = foe.vehicle = null; foe.hp = 1e6; foe.protectT = u.protectT = 0; u.pos.set(-5, y, z); foe.pos.set(-5 - dx, y, z); u.prim = w; u.weapon = 0; u.mag = 30; u.reloadT = u.fireT = 0; g.bloomV = 0; C.position.set(-5, y + 1.25, z); const d = V(-1, 0, 0); let h0 = foe.hp; const sp = g.spreadNow; g.spreadNow = () => 0; C.lookAt(-10, y + 1.25, z); C.updateMatrixWorld(true); g.playerFire(); g.spreadNow = sp; row.push(+(h0 - foe.hp).toFixed(1)); }
        P.push(row);
      }
    }
    return { ...out, leaks: out.leak.length, leak: out.leak.slice(0, 8), P };
  });
  console.log(m, `stopped ${r.none}, went through ${r.through}, wrong ${r.leaks}`, JSON.stringify(r.leak)); for (const q of r.P) console.log('  ', q[0].padEnd(16), 'open', q[1], ' wall', q[2], ` ${Math.round(q[2] / q[1] * 100)} %`); await b.close(); process.exit(bad || r.leaks > r.through * 0.01 ? 1 : 0);
})();
