// node tools/sights.cjs [port] [ids] -> aim-down-sights screenshot of every gun with every optic it accepts (+ hip view)
// writes shots/sights/<gun>-<optic>.png and a contact sheet shots/sights/sheet-<n>.jpg (needs python3 + PIL)
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?noauto&fresh&map=sunset`); await p.waitForFunction(() => window.__game && document.querySelector('.hplay'), null, { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => { const s = window.__save(); s.xp = 1e7; s.tut = true; const g = window.__game(); for (const u of g.units) if (!u.isPlayer) { u.alive = false; u.respawnT = 1e9; u.model.root.visible = false; } });
  await p.evaluate(() => [...document.querySelectorAll('.hplay')].pop().click()); await p.waitForFunction(() => window.__state() === 'play', null, { timeout: 30000 }); await p.waitForTimeout(600);
  await p.evaluate(() => { for (const q of document.querySelectorAll('.hint,.feed,.radio')) q.style.display = 'none'; });
  const list = await p.evaluate(() => window.__weaponsList());
  if (process.argv[3] === 'list') { console.log(list.map((l) => l[0]).join(',')); await b.close(); return; }
  const skipHip = process.argv[4] === 'nohip';
  const only = process.argv[3] ? process.argv[3].split(',') : null;
  require('fs').mkdirSync('shots/sights', { recursive: true });
  const shots = [];
  for (const [id, sec, optics] of list) {
    if (only && !only.includes(id)) continue;
    for (const o of [...optics, 'hip']) {
      if (skipHip && (o === 'hip' || o === 'x8')) continue;
      await p.evaluate(([id, sec, o]) => {
        const g = window.__game(), pl = g.player, s = window.__save();
        s.att = s.att || {}; s.att[id] = o === 'hip' ? {} : { o };
        window.__pick(sec ? 'q' : 'p', id); g.equipPlayer(); if (sec) g.setSlot(1);
        if (g._upd) g.update = g._upd;
        g.firstPerson = true; pl.pos.set(-30, window.__height(-30, -70), -70); g.camYaw = 0.4; g.camPitch = 0.02;
        const z = o === 'hip' ? 0 : 1;
        for (let i = 0; i < 12; i++) { pl.protectT = 1; g.update(1 / 60); g.aimZoom = z; g.updateCamera(1 / 60); }
        g._upd = g.update; g.update = () => {};
      }, [id, sec, o]);
      await p.waitForTimeout(250);
      const f = `shots/sights/${id}-${o}.png`; await p.screenshot({ path: f }); shots.push(f);
    }
  }
  require('fs').writeFileSync('shots/sights/list.json', JSON.stringify(shots));
  console.log(shots.length, 'shots', errs.length ? 'ERR ' + errs.join(' | ') : 'no errors');
  await b.close();
})();
