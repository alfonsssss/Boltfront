// node marketing/cover/title.cjs <layer dir> <out dir> [land|port|square ...]: sky, town (a frame of the game), fireballs (fire.py), hero (scene.py) and the title -> the three covers
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const [dir, out, ...only] = process.argv.slice(2); const font = path.join(__dirname, '../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-900-italic.woff2');
const uri = (f) => `data:image/${f.endsWith('g') && !f.endsWith('jpg') ? 'png' : 'jpeg'};base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
// fires: file, centre x, centre y, size (px), turn (deg), flip
const F = {
  land: { name: 'cover-landscape-1920x1080', w: 1920, h: 1080, env: 'width:2200px;left:-120px;top:-60px', fires: [['f2.png', 1500, 560, 1150, 20, 1], ['f1.png', 800, 520, 1500, 0, 1]], title: 'right:64px;bottom:58px;text-align:right', fs: 250, flash: null, scrim: 'radial-gradient(ellipse 60% 55% at 84% 92%, rgba(8,14,26,.72), transparent 75%)' },
  port: { name: 'cover-portrait-800x1200', w: 800, h: 1200, env: 'height:1300px;left:-900px;top:-40px', fires: [['f2.png', 660, 760, 760, 20, 1], ['f1.png', 380, 470, 1120, 0, 1]], title: 'left:0;right:14px;bottom:52px;text-align:center', fs: 216, scrim: 'linear-gradient(transparent 58%, rgba(8,14,26,.8) 88%)' },
  square: { name: 'cover-square-800x800', w: 800, h: 800, env: 'height:900px;left:-560px;top:-40px', fires: [['f2.png', 680, 460, 620, 20, 1], ['f1.png', 360, 360, 1000, 0, 1]], title: 'left:0;right:10px;bottom:30px;text-align:center', fs: 178, scrim: 'linear-gradient(transparent 50%, rgba(8,14,26,.8) 90%)' },
};
(async () => {
  fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch();
  await Promise.all(Object.entries(F).filter(([k]) => !only.length || only.includes(k)).map(async ([k, c]) => {
    const p = await b.newPage({ viewport: { width: c.w, height: c.h } }); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, u = c.h / 1080;
    const sparks = Array.from({ length: 90 }, () => { const a = rnd() * 6.28, d = (.18 + rnd() * .62) * c.h, x = c.fires[1][1] + Math.cos(a) * d * 1.25, y = c.fires[1][2] + Math.sin(a) * d * .8, l = (6 + rnd() * 34) * u; return `<i style="left:${x}px;top:${y}px;width:${l}px;height:${(2 + rnd() * 3.4) * u}px;transform:rotate(${a}rad);opacity:${.5 + rnd() * .5}"></i>`; }).join('');
    await p.setContent(`<style>
      @font-face { font-family: T; src: url(data:font/woff2;base64,${fs.readFileSync(font).toString('base64')}); }
      body { margin:0; width:${c.w}px; height:${c.h}px; overflow:hidden; background:#1c86c8; } body>* { position:absolute; }
      .env { ${c.env}; filter:blur(${5 * u}px) saturate(1.35) contrast(1.08); } .in { inset:0; }
      .hero { left:0; top:0; width:${c.w}px; height:${c.h}px; }
      i { background:linear-gradient(90deg, rgba(255,120,20,0), #ffd98a); border-radius:9px; box-shadow:0 0 ${8 * u}px #ff7a18; }
      .t { ${c.title}; font-family:T; font-size:${c.fs}px; line-height:.8; letter-spacing:-.005em; transform:rotate(-4deg); }
      .t span { display:inline-block; padding:.05em .06em .2em; margin:-.05em 0 -.2em; } .t span:first-of-type { position:relative; z-index:1; } .t .o { position:absolute; inset:0; z-index:-1; -webkit-text-stroke:${c.fs * .13}px #0d1626; color:#0d1626; filter:drop-shadow(0 ${c.fs * .05}px 0 #0d1626) drop-shadow(0 ${c.fs * .05}px ${c.fs * .1}px rgba(0,0,0,.6)); }
      .a { background:linear-gradient(#fff 35%, #a9e8ff); -webkit-background-clip:text; color:transparent; } .b { background:linear-gradient(#ffd34a 15%, #ff7a12 80%); -webkit-background-clip:text; color:transparent; }
    </style>
    <img class="env" src="${uri('env.jpg')}">
    <div class="in" style="background:linear-gradient(rgba(10,120,215,.62), rgba(20,150,220,.25) 55%, rgba(120,50,10,.5))"></div>
    <div class="in" style="background:radial-gradient(circle ${c.fires[1][3] * .75}px at ${c.fires[1][1]}px ${c.fires[1][2]}px, rgba(255,150,40,.85), rgba(255,110,20,.35) 55%, transparent)"></div>
    ${c.fires.map(([f, x, y, s, a, fl]) => `<img src="${uri(f)}" style="left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;transform:rotate(${a}deg) scaleX(${fl});filter:saturate(1.3) brightness(.9) blur(${2.2 * u}px)">`).join('')}
    ${sparks}
    <div class="in" style="background:radial-gradient(ellipse at 45% 45%, transparent 45%, rgba(10,14,30,.5))"></div>
    <img class="hero" src="${uri('p_' + k + '.png')}" style="filter:drop-shadow(0 0 ${16 * u}px rgba(255,150,50,.75)) saturate(1.3) contrast(1.05) brightness(1.08)">
    <div class="in" style="background:${c.scrim}"></div>
    <div class="t"><div class="o"><span>SQUAD</span><br><span>ASSAULT</span></div><span class="a">SQUAD</span><br><span class="b">ASSAULT</span></div>`);
    await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, c.name + '.png') });
  }));
  await b.close();
})();
