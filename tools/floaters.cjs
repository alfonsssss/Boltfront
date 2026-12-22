// Which placed pieces hang in the air? For every piece: the largest gap between the ground and its lowest collision boxes.
//   node tools/floaters.cjs [map ...]
const { chromium } = require('playwright'); const KIT = require('../src/kit.json');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const map of process.argv.length > 2 ? process.argv.slice(2) : ['island', 'snow', 'canyon', 'volcano']) {
    const p = await b.newPage({ viewport: { width: 320, height: 180 } }); await p.goto(`http://localhost:5230/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 });
    const out = await p.evaluate(async (KIT) => {
      const T = await import(performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes('/src/terrain.ts'))), rows = [];
      for (const q of T.placed()) {
        const defs = (Array.isArray(KIT[q.id]) ? KIT[q.id] : KIT[q.id]?.solids ?? []).filter((d) => d[0] === 'b'); if (!defs.length) continue; const lo = Math.min(...defs.map((d) => d[2] - d[5])); if (lo > 1) continue;
        const e = q.m.elements, c = e[0], s = e[8], X = e[12], Y = e[13], Z = e[14]; let gap = -9;
        for (const [, px, py, pz, hx, hy, hz, r] of defs) { if (py - hy > lo + 0.4) continue; const cr = Math.cos(r), sr = Math.sin(r); for (const [a, f] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const lx = px + a * hx * cr + f * hz * sr, lz = pz - a * hx * sr + f * hz * cr, x = X + lx * c + lz * s, z = Z - lx * s + lz * c; gap = Math.max(gap, Y + py - hy - T.height(x, z)); } }
        if (gap > 0.45) rows.push([q.id, Math.round(X), Math.round(Z), +gap.toFixed(1)]);
      }
      return rows.sort((a, b) => b[3] - a[3]);
    }, KIT);
    console.log(map, out.length, out.map((r) => r.join(' ')).join(' | ')); await p.close();
  }
  await b.close();
})();
