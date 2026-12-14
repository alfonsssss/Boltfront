// node tools/tutorial.cjs -> first battle on a fresh save runs the 6-step tutorial (steps clear when done), saved as done;
// next battle: no tutorial, no controls panel; reload: 'Press H for help' chip only (shots/tutorial/)
const { chromium } = require('playwright');
(async () => {
  require('fs').mkdirSync('shots/tutorial', { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5230/?noauto'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(3000);
  await p.click('.go'); await p.waitForTimeout(500);
  const step = (sec) => p.evaluate((sec) => { const g = window.__game(); for (let i = 0; i < sec * 30; i++) { g.player.protectT = 9; g.update(1 / 30); window.__tut.update(1 / 30, g, true); } }, sec); // headless rAF is slow: drive game + tutorial by hand
  const card = () => p.evaluate(() => { const t = document.querySelector('.tut'); return t.classList.contains('show') ? t.querySelector('b').textContent : '-'; });
  const res = [];
  res.push(await card()); await p.screenshot({ path: 'shots/tutorial/1-move.jpg', type: 'jpeg', quality: 80 });
  await p.keyboard.down('KeyW'); await step(2.5); await p.keyboard.up('KeyW'); await step(0.5); await p.waitForTimeout(300); res.push(await card());
  await p.evaluate(() => { window.__game().stats.shots++; }); await step(1); await p.waitForTimeout(300); res.push(await card()); await p.screenshot({ path: 'shots/tutorial/3-flag.jpg', type: 'jpeg', quality: 80 });
  await p.evaluate(() => { const g = window.__game(), q = window.__points[g.fronts[0][0]]; g.player.pos.set(q.x, window.__height(q.x, q.z), q.z); }); await step(3); await p.waitForTimeout(300); res.push(await card());
  await p.keyboard.press('KeyX'); await step(1); await p.waitForTimeout(300); res.push(await card());
  await step(8); await p.waitForTimeout(300); res.push(await card()); await p.screenshot({ path: 'shots/tutorial/6-ready.jpg', type: 'jpeg', quality: 80 });
  await step(6); await p.waitForTimeout(300); res.push(await card());
  const saved = await p.evaluate(() => window.__save().tut);
  // second battle in the same session: nothing
  await p.evaluate(() => { window.__newGame?.(); }); await p.waitForTimeout(800); if (await p.$('.go')) await p.click('.go'); await p.waitForTimeout(800);
  const second = await p.evaluate(() => [document.querySelector('.tut').classList.contains('show'), document.querySelector('.helpchip').classList.contains('show'), document.querySelector('.hint').classList.contains('show')]);
  // new session: help chip only
  await p.reload(); await p.waitForTimeout(3000); await p.click('.go'); await p.waitForTimeout(800);
  const session = await p.evaluate(() => [document.querySelector('.tut').classList.contains('show'), document.querySelector('.helpchip').classList.contains('show'), document.querySelector('.hint').classList.contains('show')]);
  await p.screenshot({ path: 'shots/tutorial/chip.jpg', type: 'jpeg', quality: 80 });
  const ok = res.join() === 'MOVE,SHOOT,CAPTURE A FLAG,CLASS ABILITY,VEHICLES,YOU ARE READY,-' && saved === true && second.join() === 'false,false,false' && session.join() === 'false,true,false';
  console.log(JSON.stringify({ res, saved, second, session }), ok ? 'OK' : 'FAIL', errs.length ? errs : 'no errors'); await b.close();
})();
