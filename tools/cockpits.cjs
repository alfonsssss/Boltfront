// node tools/cockpits.cjs -> front views of the heli and mech (pilot visible behind the glass) to /tmp/heli.png and /tmp/mech.png
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 500 } }); await p.goto('http://localhost:5230/?noauto&map=sunset'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(500);
for (const kind of ['heli', 'mech']) {
await p.evaluate((kind) => { document.querySelector('#ui').style.visibility = 'hidden'; const g = window.__game(); g.update = () => {}; g.updateCamera = () => {}; g.viewGun.visible = false; if (g._v) g.scene.remove(g._v.root);
  const H = window.__height; const x = -30, z = -40; const v = g.makeVehicle(7777, kind, 0, x, z, 0); g.scene.add(v.root); v.root.position.set(x, H(x, z), z); v.root.rotation.y = Math.PI + 0.4; v.driverFig.visible = true; g._v = v;
  const c = g.camera; const d = kind === 'mech' ? 9 : 8; c.position.set(x - 2, H(x, z) + (kind === 'mech' ? 5.5 : 3.5), z - d); c.lookAt(x, H(x, z) + (kind === 'mech' ? 4.5 : 2), z); }, kind);
await p.waitForTimeout(500); await p.screenshot({ path: `/tmp/${kind}.png` }); }
await b.close(); })();
