// Bot matches with no drawing: who wins, how long, and where bots get stuck.
//   node tools/match.cjs <mapid> [matches=1] [maxSeconds=420] [seed=1] [--port=5230]
const { chromium } = require('playwright');
(async () => {
  const a = process.argv.slice(2).filter((x) => !x.startsWith('--')), port = (process.argv.find((x) => x.startsWith('--port=')) || '=5230').split('=')[1];
  const [map = 'island', n = 1, max = 420, seed = 1] = a, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); let pe = 0; p.on('pageerror', (e) => { if (pe++ < 4) console.log('PAGEERROR', e.stack.slice(0, 500)); });
  await p.addInitScript((sd) => { let s = 1234 + sd * 7919; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, +seed);
  // --patch=<js> changes the layout L (and map M) before it is built: a quick way to find out what makes one side strong
  const patch = (process.argv.find((x) => x.startsWith('--patch=')) || '').slice(8);
  if (patch) await p.route('**/src/maps.ts*', async (r) => { const q = await r.fetch(); await r.fulfill({ response: q, body: (await q.text()) + `\n;{ const M = MAPS.find((m) => m.id === '${map}'), L = M.layout; const away = (x, z, r) => { L.one = L.one.filter((o) => o[0] === 'bridge' || Math.hypot(o[1] - x, o[2] - z) > r); }; ${patch}; }` }); });
  await p.goto(`http://localhost:${port}/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 60000 }); await p.evaluate(() => { window.__hold = true; });
  for (let m = 0; m < +n; m++) {
    const r = await p.evaluate(([max, m, sw]) => {
      if (sw.includes('swap')) { const B = window.__bases; B[0].z = -B[0].z; B[1].z = -B[1].z; } if (m || sw.includes('swap')) window.__newGame(); const g = window.__game(); g.autopilot = true; if (sw.includes('nosquad')) { for (const u of g.units) u.squad = false; g.squad = []; g.groups = [0, 1].map((t) => { const q = g.units.filter((u) => u.team === t && !u.isPlayer), o = []; q.forEach((u, i) => { u.grp = Math.floor(i / 4); (o[u.grp] ||= []).push(u); }); return o; }); } if (sw.includes('noveh')) { for (const v of g.vehicles) { v.alive = false; v.root.visible = false; v.respawnT = 1e9; } } if (sw.includes('rev')) g.units.reverse(); const t0 = performance.now(), st = new Map(), spots = {}; let stuck = 0, samples = 0, first = 0; const flips = [0, 0];
      const hold = g.points.map(() => [0, 0]), dl = g.points.map(() => [0, 0]), was = new Map(); let own = g.points.map((q) => q.owner);
      while (!g.over && g.time < max) {
        for (let i = 0; i < 30; i++) g.update(1 / 30);
        if (!first && g.units.some((u) => u.kills)) first = g.time;
        g.points.forEach((q, i) => { if (q.owner !== own[i] && q.owner >= 0) flips[q.owner]++; own[i] = q.owner; });
        g.points.forEach((q, i) => { if (q.owner >= 0) hold[i][q.owner]++; });
        for (const u of g.units) { if (was.get(u) && !u.alive) { let b = 0, bd = 1e9; window.__points.forEach((q, i) => { const d = Math.hypot(q.x - u.pos.x, q.z - u.pos.z); if (d < bd) { bd = d; b = i; } }); dl[b][u.team]++; } was.set(u, u.alive); }
        for (const u of g.units) {
          if (!u.alive || u.vehicle) { st.delete(u); continue; } samples++;
          const q = st.get(u), busy = u.target || u.cover || Math.hypot(u.pos.x - u.goal.x, u.pos.z - u.goal.z) < 4;
          if (!q || busy || Math.hypot(q.x - u.pos.x, q.z - u.pos.z) > 1.5) { st.set(u, { x: u.pos.x, z: u.pos.z, t: g.time }); continue; }
          if (g.time - q.t > 5) { stuck++; const k = `${Math.round(u.pos.x / 3) * 3},${Math.round(u.pos.y)},${Math.round(u.pos.z / 3) * 3}`; (spots[k] ||= [0, u.goalPoint, [u.goal.x, u.goal.y, u.goal.z].map(Math.round).join(','), u.order ? 'o' : '-'])[0]++; }
        }
      }
      const K = (t) => g.units.filter((u) => u.team === t).reduce((s, u) => s + u.kills, 0);
      const A = (f) => { const q = g.units.filter(f); return +(q.reduce((s, u) => s + u.kills, 0) / (q.length || 1)).toFixed(1); }; const per = [A((u) => u.isPlayer), A((u) => u.squad), A((u) => u.team === 0 && !u.squad && !u.isPlayer), A((u) => u.team === 1)]; return { hold, dl, per, win: g.over ? (g.tickets[0] > g.tickets[1] ? 'Tide' : 'Ember') : 'time', t: Math.round(g.time), tickets: g.tickets.map(Math.round), kills: [K(0), K(1)], flips, firstKill: first, stuckPct: +(100 * stuck / samples).toFixed(1), msPerS: Math.round((performance.now() - t0) / g.time), spots: Object.entries(spots).sort((x, y) => y[1][0] - x[1][0]).slice(0, 10).map(([k, v]) => k + ' x' + v[0] + ' p' + v[1] + ' goal ' + v[2] + v[3]) };
    }, [+max, m, process.argv.slice(2).filter((x) => x.startsWith('--')).join()]);
    console.log(JSON.stringify(r));
  }
  await b.close();
})();
