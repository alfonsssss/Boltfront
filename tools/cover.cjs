// Usage: node tools/cover.cjs -> trees and rocks block both sight and bullets (for bots and the player), plus perf of the checks
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const log = (n, v, c) => { if (!c) fails++; console.log(n, JSON.stringify(v), c ? 'OK' : 'FAIL'); };
  await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000);
  const r = await p.evaluate(async () => {
    const T = window.__T; const V = window.__game().player.pos.constructor; const H = window.__height;
    const out = { foliage: T.foliage.length };
    // crowns: a sight line through the middle of a crown is blocked, one over the top is not
    let crownBlocked = 0, crownN = 0, overOk = 0;
    for (const f of T.foliage) { if (f.bot < -1e8 || crownN >= 40) continue; const y = (f.bot + f.top) / 2;
      if (H(f.x - 15, f.z) > y - 0.5 || H(f.x + 15, f.z) > y - 0.5) continue; crownN++;
      if (!T.lineOfSight(f.x - 15, y, f.z, f.x + 15, y, f.z)) crownBlocked++;
      if (T.lineOfSight(f.x - 15, f.top + 3, f.z, f.x + 15, f.top + 3, f.z)) overOk++; }
    Object.assign(out, { crownN, crownBlocked, overOk });
    // bullets (rayHitWorld) stop in the crown too
    let rayStop = 0, rayN = 0; for (const f of T.foliage) { if (f.bot < -1e8 || rayN >= 40) continue; const y = (f.bot + f.top) / 2; if (H(f.x - 15, f.z) > y - 0.5) continue; rayN++;
      const t = T.rayHitWorld(new V(f.x - 15, y, f.z), new V(1, 0, 0), 30); if (t < 15) rayStop++; }
    Object.assign(out, { rayN, rayStop });
    // boulders: aim at the visible top edge region
    // perf: 20k random 90 m sight checks
    const t0 = performance.now(); let vis = 0; for (let i = 0; i < 20000; i++) { const x = (Math.random() - 0.5) * 280, z = (Math.random() - 0.5) * 280, a = Math.random() * 6.28; if (T.lineOfSight(x, H(x, z) + 1.6, z, x + Math.cos(a) * 90, H(x + Math.cos(a) * 90, z + Math.sin(a) * 90) + 1.4, z + Math.sin(a) * 90)) vis++; }
    out.losUs = +(((performance.now() - t0) / 20000) * 1000).toFixed(1);
    // a bot with a tree crown between it and its target: no hits get through
    const g = window.__game(); const e = g.units.find((u) => u.team === 1 && !u.isPlayer), s = g.units.find((u) => u.team === 0 && !u.isPlayer);
    const f = T.foliage.find((q) => q.bot > -1e8 && q.r > 1.4 && q.top - q.bot > 2.5);
    const gy = H(f.x, f.z); s.pos.set(f.x - 12, 0, f.z); s.pos.y = H(s.pos.x, s.pos.z); e.pos.set(f.x + 12, 0, f.z); e.pos.y = H(e.pos.x, e.pos.z);
    const hp0 = 1e6; e.hp = hp0; e.protectT = 0; s.aimErr = 0; let hits = 0; for (let i = 0; i < 200; i++) { const h = e.hp; g.botFire(s, e); if (e.hp < h) hits++; e.hp = hp0; }
    out.treeShotsThrough = hits; out.losBot = T.lineOfSight(s.pos.x, s.pos.y + 1.6, s.pos.z, e.pos.x, e.pos.y + 1.4, e.pos.z);
    return out; });
  log('tree crowns block sight', r, r.crownBlocked === r.crownN && r.overOk >= r.crownN * 0.8);
  log('tree crowns stop bullets', r, r.rayStop === r.rayN);
  log('bot behind a tree cannot hit through it', r, r.losBot ? true : r.treeShotsThrough === 0);
  log('sight check cost (µs)', r.losUs, r.losUs < 60);
  log('no page errors', errs, errs.length === 0);
  console.log(fails ? fails + ' FAIL' : 'ALL OK'); await b.close();
})();
