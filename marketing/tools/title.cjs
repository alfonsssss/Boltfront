// node marketing/tools/title.cjs -> marketing/covers/*.png: puts the game title on the rendered cover plates
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), font = path.join(__dirname, '../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-900-italic.woff2');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const jobs = [
  // name, w, h, plate, title box css, font size (px), layout
  ['cover-landscape-1920x1080', 1920, 1080, 'cover-landscape.jpg', 'right:70px;bottom:60px;text-align:right', 190, 'stack'],
  ['cover-portrait-800x1200', 800, 1200, 'cover-portrait.jpg', 'left:0;right:0;top:318px;text-align:center', 128, 'stack'],
  ['cover-square-800x800', 800, 800, 'cover-square.jpg', 'left:0;right:0;top:22px;text-align:center', 112, 'line'],
];
(async () => {
  fs.mkdirSync(path.join(root, 'covers'), { recursive: true });
  const b = await chromium.launch();
  for (const [name, w, h, plate, box, fs1, lay] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const sep = lay === 'stack' ? '<br>' : ' ';
    await p.setContent(`<html><head><style>
      @font-face { font-family: T; src: url(data:font/woff2;base64,${b64(font)}); }
      html,body { margin:0; width:${w}px; height:${h}px; overflow:hidden; }
      .bg { position:absolute; inset:0; background:url(data:image/jpeg;base64,${b64(path.join(root, 'plates', plate))}) center/cover; filter: saturate(1.28) contrast(1.1) brightness(1.02); }
      .vig { position:absolute; inset:0; background: radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(20,12,40,.35) 100%); }
      .t { position:absolute; ${box}; font-family:T; font-size:${fs1}px; line-height:.86; letter-spacing:.01em; transform: rotate(-4deg); }
      .t span { display:inline-block; -webkit-text-stroke: ${fs1 * 0.11}px #1b1838; paint-order: stroke fill; filter: drop-shadow(0 ${fs1 * 0.06}px 0 #1b1838) drop-shadow(0 ${fs1 * 0.1}px ${fs1 * 0.12}px rgba(0,0,0,.45)); }
      .a { color:#fff6e4; background: linear-gradient(#ffffff, #d9f6ff); -webkit-background-clip:text; }
      .b { color:#ff8a1e; }
    </style></head><body><div class="bg"></div><div class="vig"></div><div class="t"><span class="a">SQUAD</span>${sep}<span class="b">ASSAULT</span></div></body></html>`);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(root, 'covers', name + '.png') });
    await p.close(); console.log(name);
  }
  await b.close();
})();
