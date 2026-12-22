// Counts every sound of a battle that is not a plain shot or step, for a player who runs about and fights: what repeats, and how often.   node tools/soundcount.cjs <map> [seconds=120] [port=5230]
const { chromium } = require('playwright');
(async () => {
  const m = process.argv[2] || 'volcano', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(`http://localhost:${process.argv[4] || 5230}/?noauto&mapid=${m}`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (S) => {
    const A = await import('/src/audio.ts'), g = window.__game(), up = g.update.bind(g), n = {}, by = {}; g.autopilot = true; g.update = () => {}; let t = 0;
    for (const k of Object.keys(A.sfx)) if (typeof A.sfx[k] === 'function') { const f = A.sfx[k]; A.sfx[k] = (...a) => { const d = typeof a[0] === 'number' ? a[0] : typeof a[1] === 'number' ? a[1] : 0, key = k + (k === 'impact' ? ':' + a[0] : k === 'step' ? ':' + a[3] : k === 'capture' ? ':' + a[0] : ''); if (d < 45) { n[key] = (n[key] ?? 0) + 1; const w = (new Error().stack.split('\n')[2] || '').match(/(\w+\.ts).*?:(\d+):/); const q = w ? w[1] + ':' + w[2] : '?'; (by[key] ??= {})[q] = (by[key][q] ?? 0) + 1; } return f(...a); }; }
    const T0 = performance.now(); while (t < S && performance.now() - T0 < 55000) { up(1 / 30); t += 1 / 30; if (!(Math.round(t * 30) % 60)) await new Promise((q) => setTimeout(q)); }
    return { t, n, by };
  }, +(process.argv[3] || 120)).catch((e) => ({ err: e.message }));
  if (r.err) console.log(r.err); else { console.log(m, r.t.toFixed(0), 's'); for (const [k, v] of Object.entries(r.n).sort((a, c) => c[1] - a[1])) console.log('  ', k, v, (v / r.t * 60).toFixed(1) + '/min', JSON.stringify(r.by[k])); } await b.close();
})();
