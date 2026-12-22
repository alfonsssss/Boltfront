// Walks a body in a straight line, both ways, over every bridge and walkway of a map and reports where it slows down or stops.   node tools/walkto.cjs <map> [port=5230]
const { chromium } = require('playwright');
const L = { volcano: [[0, -40, 0, 40], [-40, 0, 40, 0], [0, -40, 0, 0], [1, -36, 1, 36], [-36, -1, 36, -1]], canyon: [], island: [[0, -30, 0, 30], [2.5, -30, 2.5, 30], [-2.5, -30, -2.5, 30]] };
(async () => {
  const m = process.argv[2] || 'volcano', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(`http://localhost:${process.argv[3] || 5230}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(800);
  const out = await p.evaluate(async (L) => {
    const T = await import('/src/terrain.ts'), g = window.__game(), u = g.player; g.update = () => {}; const lines = L.slice();
    for (const q of T.placed()) if (/^(catwalk|ropebridge|bridge|pier|deck)$/.test(q.id)) { const e = q.m.elements, l = { catwalk: 6, ropebridge: 17, bridge: 22, pier: 6, deck: 6 }[q.id] - 0.5; lines.push([e[12] - e[8] * l, e[14] - e[10] * l, e[12] + e[8] * l, e[14] + e[10] * l, q.id, e[13]]); }
    const res = [];
    for (const [a, c, d, f, id, y0] of lines) for (const [x0, z0, x1, z1] of [[a, c, d, f], [d, f, a, c]]) {
      const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len; u.pos.set(x0, T.floorAt(x0, z0, (y0 ?? 21) + 1), z0); u.vel.set(0, 0, 0); u.vy = 0; u.onGround = true; u.crouch = 0; let t = 0, slow = 0, at = '', done = 0;
      while (t < len / 5.2 * 3 && done < len - 0.3) { const o = (u.pos.x - x0) * dx + (u.pos.z - z0) * dz; g.moveUnit(u, dx, dz, 5.2, 1 / 60, false); t += 1 / 60; done = (u.pos.x - x0) * dx + (u.pos.z - z0) * dz; if (t > 0.4 && done - o < 5.2 / 60 * 0.5) { slow += 1 / 60; at ||= [u.pos.x, u.pos.y, u.pos.z].map((v) => v.toFixed(1)).join(','); } }
      res.push([`${id ?? 'line'} ${x0.toFixed(0)},${z0.toFixed(0)} -> ${x1.toFixed(0)},${z1.toFixed(0)}`, done >= len - 0.3 ? 'ok' : 'STUCK at ' + [u.pos.x, u.pos.y, u.pos.z].map((v) => v.toFixed(1)).join(','), `slow ${slow.toFixed(1)} s`, at]);
    } return res;
  }, L[m] || []);
  const bad = out.filter((r) => r[1] !== 'ok' || parseFloat(r[2].slice(5)) > 0.15); console.log(m, out.length, 'walks,', bad.length, 'with trouble'); for (const r of bad) console.log('  ', r.join(' | ')); await b.close();
})();
