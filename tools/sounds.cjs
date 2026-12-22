// Nothing can be heard in the cloud, so the sounds are rendered to a buffer and measured: peak, loudness, and how much lies in the bass.
//   node tools/sounds.cjs [port] [made]   (made = without the recordings)
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || 5230, made = process.argv[3] === 'made', b = await chromium.launch(), p = await b.newPage(); if (made) await p.route('**/audio/*.mp3', (r) => r.abort()); p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`http://localhost:${port}/privacy-none.html`).catch(() => {}); await p.setContent('<p>');
  const rows = await p.evaluate(async ([port, made]) => {
    const list = [...['m4', 'ak47', 'mp5', 'm249', 'm1911', 'm870', 'm24', 'rail', 'sup'].map((g) => [g, (s) => s.shoot(0, g)]), ['m24 40 m', (s) => s.shoot(40, 'm24', { x: 0, y: 0, z: 40 })], ['m870 40 m', (s) => s.shoot(40, 'm870', { x: 0, y: 0, z: 40 })], ['m24 indoors', (s, a) => { a.setRoom(1); s.shoot(0, 'm24'); a.setRoom(0); }], ['rifle indoors', (s, a) => { a.setRoom(1); s.shoot(0, 'rifle'); }], ['rifle 40 m', (s, a) => { a.setRoom(0); s.shoot(40, 'rifle', { x: 0, y: 0, z: 40 }); }],
      ...['stone', 'wood', 'metal', 'sand', 'grass', 'snow'].flatMap((m) => [[`step ${m}`, (s) => s.step(0, undefined, 0.6, m)], [`impact ${m}`, (s) => s.impact(m, 6, { x: 0, y: 0, z: 6 })]]), ['crack', (s) => s.crack(5)], ['hit', (s) => s.hit()], ['headshot', (s) => s.headshot()], ['kill', (s) => s.kill(1)], ['kill x3', (s) => s.kill(3)]];
    const SR = 44100, GAP = 2, off = new OfflineAudioContext(2, SR * GAP * (list.length + 1), SR); window.AudioContext = function () { return off; };
    const a = await import(`http://localhost:${port}/src/audio.ts`); a.initAudio(); const vol = a.setMusic && a.setMusic(false); if (!made) await a.samplesReady; else await new Promise((r) => setTimeout(r, 300));
    list.forEach(([, f], i) => off.suspend((i + 1) * GAP).then(() => { try { f(a.sfx, a); } catch (e) { console.log(e); } off.resume(); }));
    const buf = await off.startRendering(), L = buf.getChannelData(0);
    return list.map(([n], i) => {
      const s = Math.floor((i + 1) * GAP * SR), seg = L.subarray(s, s + SR * 1.9 | 0); let pk = 0, e = 0, lo = 0, y = 0, y2 = 0; const k = 1 - Math.exp(-2 * Math.PI * 160 / SR);
      let early = 0; for (let j = 0; j < seg.length; j++) { const v = seg[j]; pk = Math.max(pk, Math.abs(v)); e += v * v; if (j < SR * 0.3) early += v * v; y += (v - y) * k; y2 += (y - y2) * k; lo += y2 * y2; }
      let rms = 0; for (let j = 0; j + 2205 < SR * 0.4; j += 1102) { let q = 0; for (let m = 0; m < 2205; m++) q += seg[j + m] ** 2; rms = Math.max(rms, Math.sqrt(q / 2205)); }
      return `${n.padEnd(16)} peak ${pk.toFixed(2)}  loud ${(20 * Math.log10(rms + 1e-6)).toFixed(1).padStart(6)} dB  bass ${(100 * lo / (e + 1e-12)).toFixed(0).padStart(3)} %  after 0.3 s ${(100 * (1 - early / (e + 1e-12))).toFixed(0)} %`;
    });
  }, [port, made]);
  console.log(rows.join('\n')); await b.close();
})();
