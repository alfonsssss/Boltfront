// node tools/fight.cjs <outDir> <map> [shots] [--size=800x450] [--seed=n] -> what the player sees in a normal fight (autopilot plays; HUD on), with draw calls and triangles per frame
const { chromium } = require('playwright');
(async () => {
  const a = process.argv.slice(2), opt = Object.fromEntries(a.filter((x) => x.startsWith('--')).map((x) => x.slice(2).split('='))), [out, map, n = 6] = a.filter((x) => !x.startsWith('--')); require('fs').mkdirSync(out, { recursive: true });
  const [w, h] = (opt.size || '800x450').split('x').map(Number), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/crazygames|403|Failed to load|ERR_/.test(m.text())) errs.push(m.text().slice(0, 500)); });
  await p.addInitScript((s) => { Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, +(opt.seed || 7));
  await p.goto(`http://localhost:5230/?noauto&mapid=${map}&map=${opt.wx || 'sunset'}`); await p.waitForFunction(() => window.__frame && window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
  await p.evaluate(() => { document.querySelector('.go').click(); });
  await p.waitForTimeout(400); await p.evaluate(() => { window.__hold = true; window.__game().autopilot = true; });
  let clock = 1e6, k = 0;
  for (let i = 0; i < 60 && k < +n; i++) {
    const r = await p.evaluate(([clock]) => {
      const g = window.__game(), u = g.player; for (let q = 0; q < 45; q++) g.update(1 / 30);
      if (window.__state() !== 'play' || !u.alive) { for (let q = 0; q < 4; q++) window.__frame(clock + q * 33); document.querySelector('.overlay.show .go, .deploy, .overlay.show button')?.click(); return null; }
      if (!u.target) return null;
      const R = window.__renderer; for (let q = 0; q < 3; q++) window.__frame(clock + q * 33); R.info.autoReset = false; R.info.reset(); window.__frame(clock + 120); const o = [R.info.render.calls, R.info.render.triangles]; R.info.autoReset = true; return o;
    }, [clock]); clock += 2000;
    if (r) { await p.screenshot({ path: `${out}/${k}.jpg`, type: 'jpeg', quality: 86 }); console.log(k++, r.join(' ')); }
  }
  console.log(errs.length ? [...new Set(errs)].slice(0, 5).join('\n') : 'ok', await p.evaluate(() => window.__state())); await b.close();
})();
