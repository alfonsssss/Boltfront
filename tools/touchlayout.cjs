// node tools/touchlayout.cjs [w] [h] -> mobile HUD in battle (device=mobile), lists overlapping HUD boxes; expect OVERLAPS 0
const { chromium } = require('playwright');
const [W, H] = [+(process.argv[2]||800), +(process.argv[3]||450)];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: true });
  await p.goto('http://localhost:5230/?noauto&device=mobile&fresh'); await p.waitForTimeout(6000);
  await p.evaluate(() => { window.__save().tut = false; window.__game().streaks.avail = ['spy']; window.__game().kills = 3; document.body.classList.add('has-streak','can-use'); });
  await p.locator('.mplay').click(); await p.waitForTimeout(800);
  await p.evaluate(() => { const g = window.__game(); for (let i = 0; i < 30; i++) g.update(1/60); document.body.classList.add('has-streak','can-use'); });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const sel = ['.tb.fire','.tb.jump','.tb.swap','.tb.reload','.tb.use','.tb.order','.tb.streak','.tb.abil','.ammo','.abil','.ks','.tut','.hp','.sq','.pausebtn','.feed','.top','.mini','.compass','.stick'];
    const out = [];
    for (const s of sel) for (const e of document.querySelectorAll(s)) { const c = e.getBoundingClientRect(); if (c.width && c.height && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden') out.push([s, Math.round(c.left), Math.round(c.top), Math.round(c.right), Math.round(c.bottom)]); }
    const ov = []; for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const a = out[i], c = out[j]; const x = Math.min(a[3], c[3]) - Math.max(a[1], c[1]), y = Math.min(a[4], c[4]) - Math.max(a[2], c[2]); if (x > 2 && y > 2) ov.push(a[0] + ' x ' + c[0] + ' ' + x + 'x' + y); }
    return { out, ov };
  });
  console.log(JSON.stringify(r.out)); console.log('OVERLAPS', r.ov.length, r.ov.join(' | '));
  await p.screenshot({ path: `/tmp/touch-${W}.png` }); await b.close();
})();
