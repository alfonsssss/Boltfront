// Usage: node tools/modes.cjs <mode> <runs> -> autopilot sims of a game mode; prints match length (conquest/frontline) or wave reached (waves)
const { chromium } = require('playwright');
(async () => {
  const mode = process.argv[2] || 'frontline', runs = +(process.argv[3] || 3);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(2500);
  const res = [];
  for (let r = 0; r < runs; r++) {
    const o = await p.evaluate((mode) => { const s = window.__save(); s.opts.mode = mode; window.__newGame(); const g = window.__game(); g.autopilot = true; g.player.protectT = 0;
      let t = 0; const log = []; while (!g.over && g.time < 1500) { g.update(1 / 30); if (mode === 'frontline' && Math.floor(g.time) % 30 === 0 && Math.floor(g.time) !== t) { t = Math.floor(g.time); log.push(t + ':' + g.flK); } }
      return { t: Math.round(g.time), winner: g.winner, tickets: g.tickets.join('/'), wave: g.waves ? g.waves.wave : 0, core: g.waves ? Math.round(g.waves.coreHp) : 0, fl: log.join(' ') }; }, mode);
    res.push(o); console.log(JSON.stringify(o));
  }
  if (mode === 'waves') console.log('avg wave', (res.reduce((a, b) => a + b.wave, 0) / res.length).toFixed(1));
  else console.log('avg', (res.reduce((a, b) => a + b.t, 0) / res.length / 60).toFixed(2), 'min');
  console.log('errors', errs.length ? errs.slice(0, 3) : 'none'); await b.close();
})();
