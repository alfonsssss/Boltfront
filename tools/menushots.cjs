// node tools/menushots.cjs [port] -> screenshots of every menu screen at 1280x720 and 800x450 (DPR 1) into shots/menu-after/,
// plus checks: nothing scrolls on home, nothing sticks out of the screen, no text under 13 px, buttons at least 36 px (44 px on touch),
// and one click on PLAY starts the battle.
const { chromium } = require('playwright');
const fs = require('fs');
const port = process.argv[2] || 5230;
const OUT = 'shots/menu-after';
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[1280, 720], [800, 450]];

// runs in the page: measure the visible menu screen
const audit = () => {
  const vw = innerWidth, vh = innerHeight, scr = [...document.querySelectorAll('.mscreen:not(.out)')].pop();
  const modal = document.querySelector('.mmodal');
  const roots = [scr, modal].filter(Boolean);
  const bad = { out: [], small: [], tiny: [], scroll: [], clip: [] };
  const touch = document.body.classList.contains('is-touch'), minTap = touch ? 44 : 36;
  for (const root of roots) for (const el of root.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    // inside a scroll box is fine as long as the box itself is on screen
    let sc = el.parentElement, inScroll = false; while (sc && sc !== root) { const o = getComputedStyle(sc).overflowY; if (o === 'auto' || o === 'scroll') { inScroll = true; break; } sc = sc.parentElement; }
    if (!inScroll && (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)) bad.out.push(el.className || el.tagName);
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && parseFloat(cs.fontSize) < 12.95) bad.small.push(`${el.tagName}.${el.className} ${cs.fontSize} "${el.textContent.trim().slice(0, 20)}"`);
    if (el.tagName === 'BUTTON' && r.height < minTap - 0.5) bad.tiny.push(`${el.className || el.textContent.trim().slice(0, 16)} ${Math.round(r.height)}px`);
    const oy = cs.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2) bad.scroll.push(el.className);
    if (own && (cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis')) {
      const rg = document.createRange(); rg.selectNodeContents(el); const tw = rg.getBoundingClientRect().width;
      if (el.scrollWidth > el.clientWidth + 1 || tw > el.clientWidth + 1) bad.clip.push(`${el.className} "${el.textContent.trim().slice(0, 24)}"`);
    }
  }
  return { screen: scr?.dataset.screen, ...bad };
};

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = []; let fails = 0;
  for (const [w, h] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => errs.push(`${w}x${h} ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/crazygames|ERR_TUNNEL|net::/i.test(m.text())) errs.push(`${w}x${h} console: ${m.text()}`); });
    await p.goto(`http://localhost:${port}/?noauto`); await p.evaluate(() => localStorage.clear()); await p.reload();
    await p.waitForFunction(() => !document.getElementById('boot') && document.querySelector('.mscreen.home'), null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    const shot = async (name, wait = 1200) => {
      await p.waitForTimeout(wait);
      // the software renderer here is slow: let the 200 ms slide finish before measuring
      await p.waitForFunction(() => !document.querySelector('.mscreen.out') && [...document.querySelectorAll('.mscreen')].every((x) => { const t = getComputedStyle(x).transform; return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; }), null, { timeout: 8000 }).catch(() => {});
      const a = await p.evaluate(audit);
      const issues = ['out', 'small', 'tiny', 'clip'].filter((k) => a[k].length);
      if (name.startsWith('home') && a.scroll.length) issues.push('scroll');
      console.log(`${w}x${h} ${name.padEnd(16)} ${issues.length ? 'CHECK ' + issues.map((k) => `${k}: ${a[k].slice(0, 4).join(' | ')}`).join(' ; ') : 'OK'}${a.scroll.length && !name.startsWith('home') ? `  (scroll box: ${a.scroll.join(',')})` : ''}`);
      if (issues.length) fails++;
      await p.screenshot({ path: `${OUT}/${name}-${w}x${h}.png` });
    };
    const nav = (k) => p.evaluate((k) => window.__menu.open[k](), k);
    const home = () => p.evaluate(() => window.__menu.router.home());
    await shot('home-new');
    // a mid-rank profile: some things unlocked, some locked, one challenge done
    await p.evaluate(() => { const s = window.__save(); s.xp = 14000; s.daily = window.__daily(); s.daily.done[0] = true; s.daily.prog[1] = 3; window.__menu.router.refresh(); });
    await shot('home');
    await nav('mode'); await shot('mode');
    await nav('map'); await shot('map');
    await p.click('.madvt'); await shot('map-advanced', 600); await p.click('.madvt');
    await home();
    await nav('loadout');
    for (const [t, n] of [['k', 'class'], ['p', 'primary'], ['q', 'pistol'], ['g', 'gadget']]) { await p.click(`.ltab4 [data-t="${t}"]`); await shot(`loadout-${n}`, 1500); }
    await home(); await nav('skins'); await p.click('.lgrid [data-id="jungle"]'); await shot('skins', 1500);
    await home(); await nav('workshop'); await shot('workshop', 1500);
    await home(); await nav('challenges'); await shot('challenges');
    await home(); await nav('settings'); await shot('settings', 600);
    await p.keyboard.press('Backspace'); await p.waitForTimeout(300);
    const modalGone = await p.evaluate(() => !document.querySelector('.mmodal'));
    console.log(`${w}x${h} Backspace closes settings: ${modalGone ? 'OK' : 'FAIL'}`); if (!modalGone) fails++;
    await nav('loadout'); await p.waitForTimeout(300); await p.keyboard.press('Backspace'); await p.waitForTimeout(400);
    const backHome = await p.evaluate(() => window.__menu.router.current.id);
    console.log(`${w}x${h} Backspace from loadout -> ${backHome} ${backHome === 'home' ? 'OK' : 'FAIL'}`); if (backHome !== 'home') fails++;
    // one click from home into the battle
    await p.click('.mplay'); await p.waitForTimeout(800);
    const inGame = await p.evaluate(() => ({ overlay: document.querySelector('.overlay').classList.contains('show'), menu: !!document.querySelector('.menu') }));
    console.log(`${w}x${h} one click PLAY -> battle: ${!inGame.overlay && !inGame.menu ? 'OK' : 'FAIL ' + JSON.stringify(inGame)}`); if (inGame.overlay) fails++;
    // pause (same style + settings modal)
    await p.keyboard.press('KeyP'); await p.waitForTimeout(200);
    await shot('pause', 900);
    await p.click('.pset'); await shot('pause-settings', 500);
    await p.close();
  }
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no page errors');
  console.log(fails ? `${fails} screen(s) to check` : 'ALL OK');
  await b.close();
})();
