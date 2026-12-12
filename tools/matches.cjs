// Usage: node tools/matches.cjs [n] [query] -> play n full autopilot battles with the default settings, report length + score
const { chromium } = require('playwright');
(async () => {
  const n = +(process.argv[2] || 4), q = process.argv[3] || '';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 480, height: 270 } });
  let pe = 0; p.on('pageerror', (e) => { if (pe++ < 3) console.log('PAGEERROR', e.message); });
  await p.goto('http://localhost:5230/?noauto' + q); await p.waitForTimeout(2500);
  const lens = [];
  for (let k = 0; k < n; k++) {
    const r = await p.evaluate(() => { const g = window.__game(); g.autopilot = true; let fin = -1;
      while (!g.over && g.time < 900) { g.update(1 / 30); if (g.final && fin < 0) fin = g.time; }
      return { t: g.time, tickets: g.tickets.slice(), fin, winner: g.winner, kills: g.units.reduce((a, u) => a + u.kills, 0) }; });
    console.log(`match ${k + 1}: ${Math.floor(r.t / 60)}:${String(Math.round(r.t % 60)).padStart(2, '0')} final@${Math.round(r.fin)}s tickets ${r.tickets} winner ${r.winner} kills ${r.kills}`);
    lens.push(r.t);
    await p.evaluate(() => window.__newGame());
  }
  const avg = lens.reduce((a, b) => a + b, 0) / lens.length;
  console.log(`AVG ${Math.floor(avg / 60)}:${String(Math.round(avg % 60)).padStart(2, '0')}`);
  await b.close();
})();
