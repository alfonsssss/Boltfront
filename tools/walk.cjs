// Invisible barriers for feet: a body tries to walk a metre from thousands of places in eight directions; where it stops although nothing is drawn in front of it, it says which piece.
//   node tools/walk.cjs <map> [tries=40000] [port=5230]
const { chromium } = require('playwright');
(async () => {
  const m = process.argv[2] || 'volcano', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(`http://localhost:${process.argv[4] || 5230}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (N) => {
    const T = await import('/src/terrain.ts'), S = await import('/src/shots.ts'), So = await import('/src/solids.ts'), g = window.__game(), u = g.player; g.update = () => {}; let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const P = T.placed(), who = (x, y, z) => { let q = null, d = 1e9; for (const e of So.near(x, z)) { const dx = x - e.x, dz = z - e.z, a = Math.max(0, Math.abs(dx * e.c - dz * e.s) - e.hx), c = Math.max(0, Math.abs(dx * e.s + dz * e.c) - e.hz), h = Math.hypot(a, c); if (e.y + e.hy > y + 0.5 && e.y - e.hy < y + 1.7 && h < d) { d = h; q = e; } } if (!q || d > 0.9) return 'ground'; let n = 'other', bd = 1e9; for (const e of P) { const w = Math.hypot(e.m.elements[12] - q.x, e.m.elements[14] - q.z) - (window.__R?.[e.id] ?? 0); if (w < bd) { bd = w; n = e.id; } } return n; };
    const by = {}; let tried = 0, stop = 0, deck = 0;
    for (let i = 0; i < N; i++) {
      // half of the tries near something built
      const e = i & 1 ? So.solids[Math.floor(R() * So.solids.length)] : null, x = e ? e.x + (R() - 0.5) * (e.r * 2 + 4) : (R() - 0.5) * 230, z = e ? e.z + (R() - 0.5) * (e.r * 2 + 4) : (R() - 0.5) * 230, y = T.floorAt(x, z, e && R() < 0.6 ? e.y + e.hy + 0.1 : T.height(x, z) + 0.3); if (y < 1.5 || !So.fits(x, z, y)) continue;
      const a = Math.floor(R() * 8) * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a); let see = 9;
      for (const h of [0.6, 1.0, 1.5]) for (const w of [-0.42, 0, 0.42]) see = Math.min(see, S.rayShots(x - dz * w, y + h, z + dx * w, dx, 0, dz, 9)); if (see < 1.9) continue;
      const h1 = T.floorAt(x + dx, z + dz, y + 0.3); if (T.height(x + dx * 1.4, z + dz * 1.4) - y > 0.75 || h1 - y > 0.5 || h1 < 1.5) continue; tried++;
      u.pos.set(x, y, z); u.vel.set(0, 0, 0); u.vy = 0; u.onGround = true; u.crouch = 0; for (let k = 0; k < 24; k++) g.moveUnit(u, dx, dz, 5.2, 1 / 30, false);
      const go = (u.pos.x - x) * dx + (u.pos.z - z) * dz; if (go > 0.75) continue; stop++; const up = y - T.height(x, z) > 0.5; if (up) deck++;
      const k = (who(u.pos.x + dx * 0.5, u.pos.y, u.pos.z + dz * 0.5)) + (up ? ' (on a floor)' : ''); (by[k] ??= { n: 0, at: [] }).n++; if (by[k].at.length < 3) by[k].at.push([x, y, z, a * 57.3, go].map((v) => +v.toFixed(1)).join(','));
    }
    return { tried, stop, deck, by: Object.entries(by).sort((a, c) => c[1].n - a[1].n).slice(0, 16) };
  }, +(process.argv[3] || 40000));
  console.log(m, 'tries', r.tried, 'stopped by nothing visible', r.stop, `(${(r.stop / r.tried * 100).toFixed(2)} %), on floors`, r.deck); for (const [k, v] of r.by) console.log('  ', k, v.n, v.at.join(' | ')); await b.close();
})();
