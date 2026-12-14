// node tools/vehwait.cjs -> bots leave all vehicles alone for the first 5 s of a battle, then take them
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); await p.goto('http://localhost:5230/?noauto'); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const g = window.__game(); const used = () => g.vehicles.filter((v) => v.driver || v.claimedBy).length; const out = [];
    for (let i = 0; i < 60 * 9; i++) { g.update(1 / 60); if (i === 60 * 3) out.push(['3s', +g.time.toFixed(1), used()]); } out.push(['9s', +g.time.toFixed(1), used()]); return out; });
  console.log(JSON.stringify(r), r[0][2] === 0 && r[1][2] > 0 ? 'OK' : 'FAIL'); await b.close();
})();
