// node tools/mapmenu.cjs -> the map buttons on the MAP & BATTLE screen swap the map in place (no page reload), the choice is saved,
// the old map is gone from the scene, bots can still reach every flag, and a battle runs on the new map
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(4000);
  await p.evaluate(() => { window.__marker = 1; window.__menu.open.map(); }); await p.waitForTimeout(500);
  const info = () => p.evaluate(() => { const sc = window.__game().scene; let maps = 0; sc.traverse((o) => { if (o.name === 'map') maps++; });
    const reach = window.__points.every((pt, i) => window.__walk(i, 0, -128) && window.__walk(i, 0, 128));
    return { map: window.__map(), saved: window.__save().map, sel: document.querySelector('.mpick button.sel')?.dataset.mapid, maps, obst: window.__obstacles().length, h: +window.__height(60, 40).toFixed(2), noReload: window.__marker === 1, reach, progs: window.__renderer.info.programs.length }; });
  const before = await info();
  for (const id of ['canyon', 'volcano', 'snow', 'island']) {
    const t0 = Date.now(); await p.click(`[data-mapid="${id}"]`);
    await p.waitForFunction((id) => window.__map() === id && !document.querySelector('.map.busy, .busy'), id, { timeout: 60000 });
    const r = await info(); r.ms = Date.now() - t0;
    console.log(id, JSON.stringify(r), r.map === id && r.saved === id && r.sel === id && r.maps === 1 && r.noReload && r.reach ? 'OK' : 'FAIL');
    if (id === 'volcano') await p.screenshot({ path: 'shots/maps/menu-switch-volcano.jpg', type: 'jpeg', quality: 80 });
  }
  console.log('before', JSON.stringify(before));
  // a battle on the new map: deploy and step it
  await p.click('[data-mapid="canyon"]'); await p.waitForFunction(() => window.__map() === 'canyon' && !document.querySelector('.busy'), null, { timeout: 60000 });
  await p.click('.mdeploy'); await p.waitForTimeout(500);
  const mv = await p.evaluate(() => { const g = window.__game(); const bots = g.units.filter((u) => !u.isPlayer); const p0 = bots.map((u) => u.pos.clone()); for (let i = 0; i < 600; i++) g.update(1 / 60); return bots.reduce((s, u, i) => s + u.pos.distanceTo(p0[i]), 0) / bots.length; });
  console.log('bots move on the switched map', mv.toFixed(1), mv > 5 ? 'OK' : 'FAIL', errs.length ? errs : 'no errors');
  await b.close();
})();
