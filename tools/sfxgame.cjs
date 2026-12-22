// Do the recordings load and play in a real battle, and are they in the built game?   node tools/sfxgame.cjs [port]
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || 5232, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 800, height: 450 } }), err = [], got = [];
  p.on('pageerror', (e) => err.push(e.message)); p.on('response', (r) => { if (/audio\//.test(r.url())) got.push(r.status()); });
  await p.addInitScript(() => { window.__played = 0; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer && this.buffer.duration < 1.95) window.__played++; return s.apply(this, a); }; });
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !document.getElementById('pre') && document.querySelector('.hplay'), null, { timeout: 60000 }); await p.click('.hplay'); await p.waitForFunction(() => window.__state() === 'play'); await p.waitForTimeout(2000);
  const n = await p.evaluate(async () => { const g = window.__game(); g.autopilot = true; for (let i = 0; i < 30; i++) { for (let k = 0; k < 30; k++) g.update(1 / 30); await new Promise((r) => setTimeout(r, 60)); } return window.__played; });
  console.log('files', got.length, got.every((s) => s === 200) ? 'all 200' : got, '| recordings played in 30 s of battle', n, '| errors', err.length ? err : 'none'); await b.close();
})();
