// node marketing/tools/rec.cjs <shot> <w> <h> <frames> <outDir> [every=1] [seed]
// Plays one scripted shot from shots.js in the real game with a stepped 30 fps clock and saves JPEG frames.
const fs = require('fs'), path = require('path');
const { open } = require('./lib.cjs');
const [shot, w, h, frames, out, every = '1', seed = '7'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { b, p } = await open({ w: +w, h: +h, qs: 'map=sunset' });
  await p.evaluate((s) => { let x = +s; Math.random = () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; }, seed);
  await p.click('.go'); await p.waitForTimeout(400);
  await p.evaluate((a) => { window.__asp = a; }, +w / +h);
  await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'shots.js'), 'utf8') });
  const info = await p.evaluate((s) => window.__setupShot(s), shot); console.log('setup', JSON.stringify(info));
  const t0 = Date.now();
  for (let i = 0; i < +frames; i++) {
    const keep = i % +every === 0 || i === +frames - 1;
    const data = await p.evaluate(([i, keep]) => { window.__frameShot(i); window.__tick(1000 / 30); return keep ? window.__renderer.domElement.toDataURL('image/jpeg', 0.94) : null; }, [i, keep]);
    if (data) fs.writeFileSync(`${out}/f${String(i).padStart(4, '0')}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  }
  console.log('done', shot, frames, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  await b.close();
})();
