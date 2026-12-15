// Shared helpers for marketing captures: open the game with a manual (virtual) clock so frames can be stepped one by one.
const { chromium } = require('playwright');
const INIT = () => {
  const real = window.requestAnimationFrame.bind(window);
  window.__q = []; window.__manual = false; window.__vt = 0;
  window.requestAnimationFrame = (cb) => (window.__manual ? (window.__q.push(cb), 1) : real(cb));
  window.__tick = (ms) => { window.__vt += ms; const q = window.__q; window.__q = []; for (const c of q) c(window.__vt); };
  window.__goManual = () => { window.__manual = true; window.__vt = performance.now(); };
};
async function open({ w = 1920, h = 1080, qs = '', port = 5230 } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.addInitScript(INIT);
  await p.addInitScript(() => { try { const s = JSON.parse(localStorage.getItem('boltfront') || '{}'); } catch {} });
  await p.goto(`http://localhost:${port}/?noauto&${qs}`);
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 120000 });
  await p.waitForTimeout(500);
  return { b, p };
}
async function grab(p, path, q = 0.92) {
  const data = await p.evaluate((q) => { window.__tick(1000 / 30); return window.__renderer.domElement.toDataURL('image/jpeg', q); }, q);
  require('fs').writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
}
module.exports = { open, grab };
