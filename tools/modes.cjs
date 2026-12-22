// Every mode on a map for two minutes with no drawing: page errors, does it move on?   node tools/modes.cjs <mapid>
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } }); let pe = 0;
  p.on('pageerror', (e) => { if (pe++ < 6) console.log('PAGEERROR', e.stack.slice(0, 400)); });
  for (const mode of ['conquest', 'frontline', 'waves']) {
    await p.addInitScript((m) => { window.__mode = m; }, mode);
    await p.goto(`http://localhost:5230/?noauto&mapid=${process.argv[2] || 'island'}&map=sunset`); await p.waitForFunction(() => window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
    console.log(mode, JSON.stringify(await p.evaluate((mode) => { window.__hold = true; window.__save().opts.mode = mode; window.__newGame(); const g = window.__game(); g.autopilot = true; let maxW = 0; for (let i = 0; i < 30 * 150 && !g.over; i++) { g.update(1 / 30); if (g.waves) maxW = g.waves.wave; } return { mode: g.mode, t: Math.round(g.time), tickets: g.tickets, own: g.points.map((s) => s.owner), kills: [0, 1].map((t) => g.units.filter((u) => u.team === t).reduce((s, u) => s + u.kills, 0)), wave: maxW, core: g.waves && Math.round(g.waves.coreHp), over: g.over }; }, mode)));
  }
  await b.close();
})();
