// Gaps between furniture that look open but are too narrow to walk through (or so narrow that you catch on both sides).
// A gap counts when a straight step through it (under 2 m) is free for the eye, but a soldier needs a detour of more than 5 m, or has no way at all.
// node tools/gaps.cjs [map=ferry] [radius=0.5] [port=5230]     radius 0.4 = the soldier's own body; 0.5 leaves a hand's width on each side. Also draws the floor plans: /tmp/gaps_<map>_<floor>.png
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [m = 'ferry', rad = 0.5, port = 5230] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } });
  await p.goto(`http://localhost:${port}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 });
  const r = await p.evaluate(async (R) => {
    window.__hold = 1; const T = await import('/src/terrain.ts'), S = await import('/src/solids.ts'), M = await import('/src/maps.ts'); const [x0, z0, x1, z1] = M.CUR.plan ?? (M.CUR.id === 'ferry' ? [-16, -50, 16, 50] : [-26, -36, 26, 36]), up = M.CUR.rooms?.[2] ?? 4.1, Q = 0.2, W = Math.round((x1 - x0) / Q), H = Math.round((z1 - z0) / Q), out = [], pics = [];
    for (const f of [0, 1]) {
      const y0 = T.pointY(2) + f * up, y = new Float32Array(W * H), k = new Uint8Array(W * H), X = (i) => x0 + (i % W + 0.5) * Q, Z = (i) => z0 + (Math.floor(i / W) + 0.5) * Q; // k: 0 solid, 1 only the eye gets through, 2 a soldier does
      for (let i = 0; i < W * H; i++) { const x = X(i), z = Z(i), h = T.floorAt(x, z, y0 + 0.3); y[i] = h; if (Math.abs(h - y0) > 0.7) continue; k[i] = S.fits(x, z, h, R) ? 2 : S.fits(x, z, h, 0.12) ? 1 : 0; }
      const mark = new Int32Array(W * H); let st = 0; const near = (a, b2, max) => { st++; let q = [a]; mark[a] = st; for (let d = 0; d < max && q.length; d++) { const n = []; for (const c of q) { if (c === b2) return true; for (const o of [1, -1, W, -W]) { const e = c + o; if (e < 0 || e >= W * H || mark[e] === st || k[e] !== 2) continue; mark[e] = st; n.push(e); } } q = n; } return false; };
      const hits = [];
      for (let i = 0; i < W * H; i++) { if (k[i] !== 1 || hits.some((h) => Math.hypot(h[0] - X(i), h[1] - Z(i)) < 1)) continue;
        for (const o of [1, W, W + 1, W - 1]) { let a = i, c = i, n = 0; while (k[a] === 1 && n++ < 7) a -= o; while (k[c] === 1 && n++ < 9) c += o; if (k[a] !== 2 || k[c] !== 2) continue; if (!near(a, c, 25)) { hits.push([+X(i).toFixed(1), +Z(i).toFixed(1)]); break; } } }
      out.push(hits); const cv = document.createElement('canvas'); cv.width = W * 4; cv.height = H * 4; const g = cv.getContext('2d'); for (let i = 0; i < W * H; i++) { g.fillStyle = ['#222', '#d33', '#dfe8d8'][k[i]]; g.fillRect((i % W) * 4, Math.floor(i / W) * 4, 4, 4); } g.strokeStyle = '#06f'; g.lineWidth = 3; g.font = '22px sans-serif'; g.fillStyle = '#04c'; for (const h of hits) { const a = (h[0] - x0) / Q * 4, c = (h[1] - z0) / Q * 4; g.beginPath(); g.arc(a, c, 16, 0, 7); g.stroke(); g.fillText(h.join(','), a + 18, c + 6); } pics.push(cv.toDataURL('image/png'));
    }
    return { out, pics };
  }, +rad);
  r.pics.forEach((d, i) => fs.writeFileSync(`/tmp/gaps_${m}_${i}.png`, Buffer.from(d.split(',')[1], 'base64'))); console.log(m, `radius ${rad}`); r.out.forEach((h, i) => console.log(`  floor ${i}: ${h.length} gaps`, JSON.stringify(h))); await b.close();
})();
