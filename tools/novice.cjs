// A beginner on Normal (the AI plays the player, aims badly, enemies go as easy on it as on a real person): no drawing.
//   node tools/novice.cjs <mapid> [matches=6] [seed=1] [difficulty=1]
// Prints wins, average life, seconds until the first enemy is in sight and until the first kill of a match.
const { chromium } = require('playwright');
(async () => {
  const [map = 'island', n = 6, seed = 1, diff = 1] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 400)));
  await p.addInitScript((sd) => { let s = 1234 + sd * 7919; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, +seed);
  await p.goto(`http://localhost:5230/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
  for (let m = 0; m < +n; m++) console.log(JSON.stringify(await p.evaluate((diff) => {
    window.__hold = true; window.__save().opts.difficulty = diff; window.__newGame(); const g = window.__game(), P = g.player; g.autopilot = g.novice = true; let sight = 0, kill = 0, born = 0, was = true, extra = 0; const lives = [];
    while (!g.over && g.time < 460) {
      g.update(1 / 30); if (P.alive && g.time - P.lastHurt > 5) P.hp = Math.min(100, P.hp + 0.6); // the real player heals when left alone
      if (!sight && P.alive && g.units.some((u) => u.alive && u.team === 1 && u.pos.distanceTo(P.pos) < 75 && window.__los(P.pos, u.pos))) sight = g.time;
      if (!kill && P.kills) kill = g.time;
      if (was && !P.alive) { lives.push(g.time - born); P.respawnT += 2.5; } if (!was && P.alive) born = g.time; was = P.alive; // a person also reads the deploy strip for a moment
    }
    return { win: g.tickets[0] > g.tickets[1], t: Math.round(g.time), tick: g.tickets, sight: +sight.toFixed(1), kill: +kill.toFixed(1), k: P.kills, d: P.deaths, life: +(lives.reduce((a, c) => a + c, 0) / (lives.length || 1)).toFixed(1) };
  }, +diff)));
  await b.close();
})();
