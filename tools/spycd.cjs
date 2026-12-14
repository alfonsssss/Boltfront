// node tools/spycd.cjs [port] -> spy drone: one per team every 120 s (player blocked + keeps reward, bots blocked too)
const { chromium } = require('playwright');
const port = process.argv[2] || 5230;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?noauto`); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const g = window.__game(), st = g.streaks, pl = g.player, bot = g.units.find((u) => u.team === 0 && !u.isPlayer), en = g.units.find((u) => u.team === 1);
    st.avail = ['spy']; st.usePlayer(); const first = { left: st.avail.length, on: st.spyT[0] > g.time };
    st.avail = ['spy']; st.usePlayer(); const second = { kept: st.avail.length, wait: Math.round(st.spyWait(0)), btn: document.querySelector('.kbtn small')?.textContent };
    const botOk = st.activate(bot, 'spy'); const enemyOk = st.activate(en, 'spy');
    g.time += 121; st.usePlayer(); const later = { left: st.avail.length };
    return { first, second, botOk, enemyOk, later };
  });
  await p.waitForTimeout(300);
  const ok = r.first.left === 0 && r.first.on && r.second.kept === 1 && r.second.wait === 120 && !r.botOk && r.enemyOk && r.later.left === 0;
  console.log(JSON.stringify(r), ok ? 'OK' : 'FAIL', errs.length ? errs : 'no errors');
  await b.close();
})();
