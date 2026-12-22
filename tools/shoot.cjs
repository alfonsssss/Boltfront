// Fixed-camera pictures of a map with the clock stopped (fast on a CPU renderer), plus draw calls and triangles per frame.
//   node tools/shoot.cjs <outDir> <mapid> [name=x,y,z,yawDeg,pitchDeg[,fov] ...] [--sim=seconds] [--hud] [--size=1280x720] [--wx=sunset] [--port=5230]
// y may be '+1.8' (above the floor). Without views the map's standard set is used.
const { chromium } = require('playwright');
const SETS = {
  snow: { over: '0,190,-200,0,-46,50', base: '3,+1.8,-112,2,2', village: '-50,+1.8,-84,0,1', lake: '6,+1.8,-34,-4,2', station: '58,+1.8,-46,40,4', sawmill: '-62,+1.8,8,-10,3', weather: '34,+1.8,56,60,4', pass: '40,+16,-60,-40,-12' },
  canyon: { over: '0,190,-200,0,-46,50', base: '3,+1.8,-112,2,2', gorge: '2,+1.8,-66,-3,12', bridge: '-24,+1.8,0,90,-4', town: '-47,+1.8,-74,-20,3', mine: '50,+1.8,-30,140,8', ore: '-54,+1.8,28,-30,4', powder: '46,+1.8,36,40,3', crossing: '-19,+1.8,-44,60,-14' },
  volcano: { over: '0,190,-200,0,-46,50', base: '3,+1.8,-112,2,2', rim: '4,+1.8,-38,-4,-4', deck: '0,22.8,-17,0,-6', plant: '-60,+1.8,-26,-130,4', pump: '58,+1.8,-34,120,6', camp: '-60,+1.8,40,-60,2', fort: '62,+1.8,54,120,3', crater: '-30,+6,-30,45,-20' },
  island: { over: '0,190,-200,0,-46,50', base: '3,+1.8,-124,2,2', town: '-52,+1.8,-70,-20,2', square: '-52,+1.8,-46,-75,0', harbour: '88,+1.8,-46,125,2', crane: '104,+8,-90,20,-8', bridge: '2,+1.8,-34,-3,2', ravine: '-26,+1.8,0,85,8', shipyard: '-88,+1.8,50,-70,2', bunker: '58,+1.8,8,8,8', hill: '70,+7,60,215,-14', roof: '-46,+4.6,-47,-70,-8' },
};
(async () => {
  const a = process.argv.slice(2), opt = Object.fromEntries(a.filter((x) => x.startsWith('--')).map((x) => x.slice(2).split('=')).map(([k, v]) => [k, v ?? true])), pos = a.filter((x) => !x.startsWith('--'));
  const [out, map, ...vs] = pos, views = vs.length ? Object.fromEntries(vs.map((v) => v.split('='))) : SETS[map] || {}; require('fs').mkdirSync(out, { recursive: true });
  const [w, h] = (opt.size || '1280x720').split('x').map(Number), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: w, height: h } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errs.push(m.text().slice(0, 1500)); });
  p.on('response', (r) => { if (r.status() >= 500) { console.log('SERVER ERROR', r.url()); process.exit(1); } });
  await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; });
  await p.goto(`http://localhost:${opt.port || 5230}/?noauto&mapid=${map}&map=${opt.wx || 'sunset'}`);
  await p.waitForFunction(() => window.__frame && window.__state && document.querySelector('.overlay.show, .menu'), null, { timeout: 45000 }).catch(async () => { console.log('NO START', errs.slice(0, 5).join('\n'), JSON.stringify(await p.evaluate(() => window.__bootT))); process.exit(1); }); await p.evaluate(() => { window.__hold = true; }); await p.waitForTimeout(300);
  console.log(JSON.stringify(await p.evaluate(() => ({ boot: window.__bootT, nav: window.__T.navStats(), solids: window.__T.solids.solids.length }))));
  await p.evaluate(([sim, hud]) => { if (!hud) document.getElementById('ui').style.display = 'none'; const g = window.__game(); g.viewGun.visible = false; g.autopilot = sim > 0; for (let i = 0; i < sim * 30; i++) g.update(1 / 30); }, [+(opt.sim || 0), !!opt.hud]);
  for (const [n, v] of Object.entries(views)) {
    const info = await p.evaluate((v) => {
      const [x, y, z, yaw, pitch, fov] = v.split(','), T = window.__T, X = +x, Z = +z, Y = y[0] === '+' ? T.floorAt(X, Z, +y > 4 ? 60 : window.__height(X, Z) + 0.5) + +y : +y;
      window.__view = (c) => { c.position.set(X, Y, Z); const a = yaw * Math.PI / 180, q = pitch * Math.PI / 180; c.lookAt(X + Math.sin(a) * Math.cos(q), Y + Math.sin(q), Z + Math.cos(a) * Math.cos(q)); if (c.fov !== +(fov || 70)) { c.fov = +(fov || 70); c.updateProjectionMatrix(); } };
      const r = window.__renderer, g = window.__game(), pl = g.player.pos.clone(); g.player.pos.set(X, Y - 1.8, Z); const u = g.update; g.update = () => {}; let t = performance.now(); window.__frame(t); window.__frame(t + 1);
      r.info.autoReset = false; r.info.reset(); window.__frame(t + 2); window.__frame(t + 3); const o = { calls: Math.round(r.info.render.calls / 2), tris: Math.round(r.info.render.triangles / 2) }; r.info.autoReset = true; g.player.pos.copy(pl); g.update = u; return o;
    }, v);
    await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n, JSON.stringify(info));
  }
  console.log(errs.length ? 'ERRORS: ' + [...new Set(errs)].slice(0, 6).join('\n') : 'no errors'); await b.close();
})();
