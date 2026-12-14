// node tools/audiotest.cjs [port] [seconds]
// Big-battle audio test: 22 v 22 soldiers fighting around the player for 60 s with the sample engine running. Headless
// software rendering slows the game simulation down, so 40 extra "soldiers" (emitters 5-260 m away) also fire bursts at
// real rates (~10 rounds/s, 3-8 round bursts), with grenades and footsteps, to load the mixer like a real big fight.
// Logs the most voices at once (cap 32, __voicesMax), the __audioLevel top (RMS of a 2048-sample window after the limiter), the output peak after the limiter, clipped samples, how fast the audio thread
// renders compared with the wall clock (a render that falls behind = dropouts), and checks the sound bank: every slot in
// the manifest loads, nothing is missing except the documented fallbacks.
const { chromium } = require('playwright');
const port = process.argv[2] || 5230, secs = +(process.argv[3] || 60), BASE = process.env.BASELINE === '1'; // BASELINE=1: no sound at all, to compare the render rate
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--enable-blink-features=AudioContextPlayoutStats'] });
  const p = await b.newPage({ viewport: { width: 800, height: 450 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|crazygames/i.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(() => localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 0, battles: 5, wins: 0, kills: 0, sens: 1, sound: true, prim: 'ak47', gad: 'rocket', xp10: true, owned: ['ak47', 'rocket'], opts: { teamSize: 22, tickets: 900, difficulty: 1, vehicles: true, mode: 'conquest', long: true } })));
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.waitForTimeout(3500);
  await p.click('.go'); await p.waitForTimeout(800);
  const setup = await p.evaluate(async (BASE) => {
    const g = window.__game(); g.autopilot = true; g.player.protectT = 1e9; g.lowGfx = true;
    // everyone fights around C, the player in the middle
    for (const q of g.units) if (q.alive && !q.vehicle && !q.isPlayer) { const a = Math.random() * 6.28, r = 10 + Math.random() * 60; q.pos.set(Math.cos(a) * r, 0, Math.sin(a) * r); q.pos.y = window.__height(q.pos.x, q.pos.z); }
    const sfx = window.__sfx, orig = sfx.shoot; window.__shots = 0; sfx.shoot = (...a) => { window.__shots++; return orig(...a); };
    await window.__audioMeter();
    // the bank: wait for everything to load (background loading)
    const t0 = performance.now(); while (performance.now() - t0 < 20000) { const s = window.__bank(); if (s.requested >= 200 && s.loaded >= s.requested - 3) break; await new Promise((r) => setTimeout(r, 250)); }
    // 40 extra shooters at real fire rates
    const ids = ['ak47', 'm4', 'mp5', 'm249', 'svd', 'm870', 'rifle', 'smg', 'lmg', 'm1911'];
    const sh = Array.from({ length: 40 }, (_, i) => ({ a: Math.random() * 6.28, r: 5 + Math.pow(Math.random(), 1.5) * 255, id: ids[i % ids.length], next: Math.random() * 2, left: 0, key: {} }));
    let last = performance.now() / 1000;
    window.__stress = setInterval(() => { const now = performance.now() / 1000, dt = now - last; last = now; const c = g.camera.position;
      for (const s of sh) { s.next -= dt; if (s.next > 0) continue;
        const p = { x: c.x + Math.cos(s.a) * s.r, y: c.y - 1.5, z: c.z + Math.sin(s.a) * s.r };
        if (s.left <= 0) { s.left = 3 + Math.floor(Math.random() * 6); }
        window.__sfx.shoot(Math.hypot(p.x - c.x, p.z - c.z), s.id, p, s.key); s.left--;
        s.next = s.left > 0 ? 0.1 : 0.5 + Math.random() * 1.5;
        if (Math.random() < 0.01) window.__sfx.boom(s.r, p);
        if (s.r < 30 && Math.random() < 0.3) window.__sfx.step(s.r, p, 1, true);
      } }, 25);
    if (BASE) { clearInterval(window.__stress); for (const k of Object.keys(sfx)) sfx[k] = () => {}; window.__sfx.updateAmbience = () => {}; }
    window.__voiceReset();
    return { units: g.units.filter((u) => u.alive).length, bank: window.__bank(), playout: 'playoutStats' in window.__audioCtx, sr: window.__audioCtx.sampleRate };
  }, BASE);
  console.log('setup', JSON.stringify(setup));
  const series = [];
  let peak = 0, clips = 0, maxV = 0, q0 = null, t0 = null, shots0 = 0, lvlMax = 0, lpkMax = 0;
  const tEnd = Date.now() + secs * 1000;
  while (Date.now() < tEnd) {
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const g = window.__game(); g.player.protectT = 1e9; if (!g.player.alive) g.respawn?.(g.player);
      // keep the fight around the player
      if (Math.random() < 0.1) for (const q of g.units) if (q.alive && !q.vehicle && !q.isPlayer && Math.hypot(q.pos.x, q.pos.z) > 90) { const a = Math.random() * 6.28, r = 15 + Math.random() * 50; q.pos.set(Math.cos(a) * r, 0, Math.sin(a) * r); q.pos.y = window.__height(q.pos.x, q.pos.z); }
      const m = await window.__audioRead(); const vs = window.__voiceStats();
      return { m, lvl: window.__audioLevel(), lpk: window.__audioPeakLast, v: vs.now, vmax: vs.peak, dropped: vs.dropped, stolen: vs.stolen, shots: window.__shots, wall: performance.now() / 1000, alive: g.units.filter((u) => u.alive).length };
    });
    peak = Math.max(peak, r.m.peak); clips += r.m.clips; maxV = Math.max(maxV, r.vmax); lvlMax = Math.max(lvlMax, r.lvl); lpkMax = Math.max(lpkMax, r.lpk ?? 0);
    if (q0 === null) { q0 = r.m.quanta; t0 = r.wall; shots0 = r.shots; continue; }
    series.push(r);
  }
  const last = series[series.length - 1], wall = last.wall - t0;
  // render rate: audio frames rendered per wall-clock second, relative to the sample rate (1.0 = real time, no dropouts)
  let minRate = 9; for (let i = 4; i < series.length; i += 4) { const a = series[i - 4], c = series[i]; minRate = Math.min(minRate, ((c.m.quanta - a.m.quanta) * 128 / setup.sr) / (c.wall - a.wall)); }
  const totalRate = ((last.m.quanta - q0) * 128 / setup.sr) / wall;
  const res = { seconds: +wall.toFixed(1), shotsPerSec: +((last.shots - shots0) / wall).toFixed(1), voicesMax: maxV, voiceCap: 32, dropped: last.dropped, stolen: last.stolen,
    peak: +peak.toFixed(3), peakDb: +(20 * Math.log10(peak || 1e-9)).toFixed(2), clippedSamples: clips, audioLevelMax: +lvlMax.toFixed(3), audioLevelPeakMax: +lpkMax.toFixed(3), renderRealtime: +totalRate.toFixed(3), renderWorst2s: +minRate.toFixed(3), soldiers: last.alive };
  console.log(JSON.stringify(res));
  const bank = await p.evaluate(() => window.__bank());
  const ok = { voicesCapped: maxV <= 32, noClipping: clips === 0 && peak < 1, keepsUp: totalRate > 0.97, bankComplete: bank.loaded >= bank.requested && bank.missing.length === 0, noErrors: errs.length === 0 };
  console.log('bank', JSON.stringify(bank)); console.log('checks', JSON.stringify(ok)); if (errs.length) console.log('errors', errs.slice(0, 5));
  console.log(Object.values(ok).every(Boolean) ? 'ALL OK' : 'FAILED');
  await b.close();
})();
