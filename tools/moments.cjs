// The moments in the middle of a Conquest battle: does each one run its course, who gets it, and what does it look like?
//   node tools/moments.cjs <mapid> sim [runs=3]            every kind with bots, no drawing
//   node tools/moments.cjs <mapid> shot <out.jpg>           pictures: crate in the air, crate, gun, truck
const { chromium } = require('playwright'); const { execFileSync } = require('child_process');
(async () => {
  const [map = 'island', what = 'sim', arg] = process.argv.slice(2), sim = what === 'sim', b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: sim ? { width: 320, height: 180 } : { width: 960, height: 540 } }); let pe = 0; p.on('pageerror', (e) => { if (pe++ < 5) console.log('PAGEERROR', e.stack.slice(0, 500)); });
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 24000, xp10: true, battles: 6, sound: false, tut: true })));
  await p.goto(`http://localhost:5230/?noauto&mapid=${map}&map=sunset`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 60000 });
  if (sim) for (let r = 0; r < +(arg || 3); r++) for (const kind of map === 'hotel' ? ['crate'] : ['crate', 'convoy', 'gun']) console.log(map, kind, JSON.stringify(await p.evaluate((kind) => {
    window.__hold = true; window.__save().opts.mode = 'conquest'; window.__newGame(); const g = window.__game(), M = g.moments; g.autopilot = true; M.nextT = 1e9; for (let i = 0; i < 30 * 50; i++) g.update(1 / 30);
    const t0 = g.time, k0 = [...g.tickets], ok = M.start(kind); if (!ok) return 'no place'; const at = [M.pos.x, M.pos.y, M.pos.z].map(Math.round), log = []; let l = '', busy = 0, n = 0;
    while (M.kind && g.time - t0 < 200 && !g.over) { g.update(1 / 30); for (const e of g.events.splice(0)) if (e.type === 'momentEnd') log.push(`${Math.round(g.time - t0)}s ${e.data.text}`); n++; if (g.units.some((u) => u.task)) busy++; }
    return { at, took: Math.round(g.time - t0), log, tickets: [k0, g.tickets].join(' -> '), bots: Math.round(100 * busy / n) + '%' };
  }, kind)));
  else {
    await p.click('.hplay'); await p.waitForTimeout(3500); const files = [];
    for (const [kind, wait] of [['crate', 60], ['crate', 330], ['gun', 140], ['convoy', 260]]) {
      await p.evaluate(([kind, wait]) => { const g = window.__game(), M = g.moments; window.__hold = true; g.player.protectT = 1e9; if (M.kind) { M.finish(-1, ''); } M.start(kind); for (let i = 0; i < wait; i++) g.update(1 / 30); g.events.length = 0;
        const c = g.camera, q = M.pos, d = kind === 'convoy' ? 12 : 9; let a = 0.7; for (let i = 0; i < 16; i++) { a = 0.7 + i * 0.4; if (window.__los({ x: q.x + Math.sin(a) * d, y: q.y + 0.6, z: q.z + Math.cos(a) * d }, { x: q.x, y: q.y + 1, z: q.z })) break; }
        const x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; g.updateCamera = () => {}; g.viewGun.visible = false; c.position.set(x, Math.max(window.__height(x, z), q.y) + 2.2, z); c.lookAt(q.x, q.y + (wait === 60 ? 14 : 1.4), q.z); c.updateMatrixWorld(); g.update = () => {}; window.__hold = false; }, [kind, wait]);
      await p.waitForTimeout(1200); const f = `/tmp/moment${files.length}.jpg`; await p.screenshot({ path: f, type: 'jpeg' }); files.push(f); await p.evaluate(() => { const g = window.__game(); delete g.update; });
    }
    execFileSync('python3', ['tools/montage.py', arg || '/tmp/moments.jpg', '2', '960', ...files]);
  }
  await b.close();
})();
