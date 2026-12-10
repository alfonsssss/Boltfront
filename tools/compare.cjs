// Usage: node tools/compare.cjs <beforeDir> <afterDir> <outDir> -> side-by-side before|after image for each file present in both
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const [bd, ad, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 470 } });
  for (const f of fs.readdirSync(bd).filter((f) => f.endsWith('.png') && fs.existsSync(path.join(ad, f)))) {
    const u = (d) => 'data:image/png;base64,' + fs.readFileSync(path.join(d, f)).toString('base64');
    await p.setContent(`<body style="margin:0;background:#18141c;font:bold 18px sans-serif;color:#fff;display:flex;gap:10px;padding:10px">
      <div><div>FÖRE</div><img src="${u(bd)}" width="785"></div><div><div>EFTER</div><img src="${u(ad)}" width="785"></div></body>`);
    await p.screenshot({ path: path.join(out, f) });
  }
  await b.close(); console.log('ok');
})();
