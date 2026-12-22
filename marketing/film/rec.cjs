// node marketing/film/rec.cjs <shot> <w> <h> <out dir> [every=1] [quality=93]
// w and h are the picture in pixels; the page is 2.25 times smaller, so the texts of the game are readable in a small player.
// Plays one scripted shot (shots.js) in the real game (npm run dev, port 5230) with a stepped 30 fps clock and saves every frame as JPEG.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const [shot, w, h, out, every = '1', q = '93'] = process.argv.slice(2);
const src = fs.readFileSync(path.join(__dirname, 'shots.js'), 'utf8'), meta = eval('(' + src.match(/\/\*META\*\/([\s\S]*?)\/\*END\*\//)[1] + ')')[shot];
const Z = 2.25;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const p = await b.newPage({ viewport: { width: Math.round(w / Z), height: Math.round(h / Z) }, deviceScaleFactor: Z }); p.on('pageerror', (e) => console.log(shot, 'PAGEERR', e.message));
  await p.addInitScript(([m]) => { // seeded chance, and timers that follow the stepped clock once a shot runs
    let x = m.seed ?? 7; Math.random = () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
    const st = window.setTimeout.bind(window); window.__vt = null; window.__tq = [];
    window.setTimeout = (f, t = 0, ...a) => (window.__vt === null || typeof f !== 'function' ? st(f, t, ...a) : (window.__tq.push([window.__vt + t, () => f(...a)]), 0));
    localStorage.setItem('boltfront_v1', JSON.stringify({ xp: 90000, xp10: true, arms2: true, battles: 6, sound: false, tut: true, dn: true, map: m.map, start: m.map, prim: m.gun ?? 'ak47', kit: m.kit ?? 'pilot', opts: { difficulty: 0, mode: m.mode ?? 'conquest', perTeam: 14 } }));
  }, [meta]);
  await p.goto(`http://localhost:5230/?noauto&mapid=${meta.map}&map=${meta.look ?? 'sunset'}`);
  await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 100000 });
  await p.click('.hplay'); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.__hold = 1; window.__renderer.setPixelRatio(devicePixelRatio); window.__post().setSize(innerWidth, innerHeight); }); await p.waitForTimeout(400);
  await p.addStyleTag({ content: '#ui .hud>*, #ui>*:not(.hud):not(.multi){visibility:hidden!important} #ui .hud>:is(.cross,.hitm,.pops,.xpf,.scope,.reticle){visibility:visible!important} .chip,.tut,#help{display:none!important}' });
  await p.addScriptTag({ content: src, type: 'text/javascript' });
  console.log(shot, 'setup', JSON.stringify(await p.evaluate((s) => window.__setup(s), shot)));
  const t0 = Date.now(), n = meta.n;
  for (let i = 0; i < n; i++) {
    await p.evaluate((i) => window.__step(i), i);
    if (i >= (meta.a ?? 0) && i % +every === 0) await p.screenshot({ path: `${out}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: +q });
  }
  console.log(shot, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(await p.evaluate(() => window.__done()))); await b.close();
})();
