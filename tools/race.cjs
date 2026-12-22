// Arms Race with no drawing: how long, who wins, how even, do bots get stuck, and how a beginner does.   node tools/race.cjs <mapid> [races=4] [seed=1] [difficulty=1]
const { chromium } = require('playwright');
(async () => {
  const [map = 'hotel', n = 4, seed = 1, diff = 1] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); let pe = 0; p.on('pageerror', (e) => { if (pe++ < 5) console.log('PAGEERROR', e.stack.slice(0, 500)); });
  await p.addInitScript((sd) => { let s = 1234 + sd * 7919; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, +seed);
  await p.goto(`http://localhost:5230/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 });
  for (let m = 0; m < +n; m++) console.log(JSON.stringify(await p.evaluate((diff) => {
    window.__hold = true; const o = window.__save().opts; o.difficulty = diff; o.mode = 'arms'; window.__newGame(); const g = window.__game(), P = g.player, R = g.race; g.autopilot = g.novice = true; const st = new Map(); let stuck = 0, n = 0, up = 0, was = true, first = 0; const lead = [], t0 = performance.now();
    while (!g.over && g.time < 400) {
      g.update(1 / 30); if (P.alive && g.time - P.lastHurt > 5) P.hp = Math.min(100, P.hp + 0.6); if (was && !P.alive) P.respawnT += 1.5; was = P.alive; if (!first && g.units.some((u) => u.kills)) first = g.time;
      const k = Math.floor(g.time / 60); if (lead.length <= k) lead.push(R.at(R.table()[0]));
      for (const u of g.units) { if (!u.alive) { st.delete(u); continue; } n++; if (u.pos.y > 8) up++; const q = st.get(u); if (!q || u.target || Math.hypot(q.x - u.pos.x, q.z - u.pos.z) > 1.2) st.set(u, { x: u.pos.x, z: u.pos.z, t: g.time }); else if (g.time - q.t > 5) stuck++; }
    }
    return { t: Math.round(g.time), first: +first.toFixed(1), winner: R.winner && R.winner.name, place: R.place(P), steps: R.table().map((u) => R.at(u) + (u.isPlayer ? 'P' : '')).join(' '), k: P.kills, d: P.deaths, lead: lead.join(), stuck: +(100 * stuck / n).toFixed(1), upstairs: +(100 * up / n).toFixed(0), ms: +((performance.now() - t0) / g.time / 30).toFixed(2) };
  }, +diff)));
  await b.close();
})();
