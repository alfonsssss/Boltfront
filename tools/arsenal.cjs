// node tools/arsenal.cjs [port] [ttk|gear|all] -> time to kill for every gun at 10/30/80 m (through the game's own shots) and a run through spade, crouch and gadgets
const { chromium } = require('playwright'); const fs = require('fs');
const port = process.argv[2] || 5230, what = process.argv[3] || 'all';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}/?noauto&map=sunset`); await p.waitForFunction(() => window.__save && !document.getElementById('pre'), null, { timeout: 90000 });
  await p.evaluate(() => { const s = window.__save(); s.xp = 1e7; s.tut = true; }); await p.click('.hplay'); await p.waitForTimeout(6000);
  await p.evaluate(() => { const g = window.__game(); g._upd = g.update.bind(g); g.update = () => {}; window.__foe = () => { const e = g.units.find((u) => u.team === 1 && !u.vehicle); for (const u of g.units) if (u !== e && !u.isPlayer) u.pos.y = -400; e.alive = true; e.kit = 'assault'; e.protectT = 0; e.hp = 100; return e; }; });
  if (what !== 'gear') {
    const rows = await p.evaluate(() => {
      const g = window.__game(), u = g.player, out = [], G = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15, N = 40;
      for (const [id, sec] of window.__weaponsList()) {
        window.__pick(sec ? 'q' : 'p', id); g.equipPlayer(); if (sec) g.setSlot(1); const w = u.prim, row = [w.name];
        for (const D of [10, 30, 80]) {
          let sum = 0, n = 0, shots = 0;
          for (let k = 0; k < N; k++) {
            const e = window.__foe(); u.pos.set(0, 90, 0); e.pos.set(0, 90, D); let t = 0, s = 0; u.mag = w.mag; u.onGround = true; u.moveAmt = 0; u.crouch = 0; g.aimZoom = 1; g.bloomV = 0; g.braced = !!w.brace; u.weapon = 0;
            const fly = w.shot ? D / w.shot.speed : 0;
            while (t < 12) {
              if (u.mag <= 0) { t += w.reload; u.mag = w.mag; u.reloadT = 0; }
              const err = 0.003 + (0.1 + 0.02 * Math.min(8, s)) * w.kick * (w.brace ? 0.4 : 1); g.camera.position.set(0, 91.6, 0); g.camera.lookAt(G() * err * D, 91.25 + G() * err * D, D); g.camera.updateMatrixWorld(true);
              s++; if (w.shot) { u.mag--; if (Math.random() < (D < 40 ? 0.85 : 0.45)) { e.hp -= w.shot.dmg; } } else { g.reserve = 999; g.playerFire(); }
              if (!e.alive || e.hp <= 0) { sum += t + fly; n++; shots += s; break; }
              const gap = w.mode === 'burst' && s % w.burst === 0 ? w.burstCd : 1 / w.rate; t += gap; g.bloomV = Math.max(0, g.bloomV - gap * 0.03);
            }
          }
          row.push(n < N * 0.6 ? '-' : (sum / n).toFixed(2) + ' s (' + (shots / n).toFixed(1) + ')');
        }
        out.push(row);
      }
      return out;
    });
    console.log('| Weapon | 10 m | 30 m | 80 m |\n| --- | --- | --- | --- |\n' + rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n'));
  }
  if (what !== 'ttk') {
    const res = await p.evaluate(() => {
      const g = window.__game(), u = g.player, o = {}, step = (n) => { for (let i = 0; i < n; i++) { u.protectT = 0; u.hp = 100; g._upd(1 / 60); } };
      const X = -30, Z = -70, H = window.__height; const home = () => { u.pos.set(X, H(X, Z), Z); g.camYaw = 0.4; g.camPitch = 0; u.fireT = 0; };
      home(); g.vehicles.forEach((v) => { v.pos.y = -300; });
      for (const behind of [true, false]) { const e = window.__foe(); home(); e.pos.set(X + Math.sin(0.4) * 1.4, u.pos.y, Z + Math.cos(0.4) * 1.4); e.yaw = behind ? 0.4 : 0.4 + Math.PI; e.hp = 100; g.gear.meleeT = 0; g.gear.swing(); const f = g.units.indexOf(e); for (let i = 0; i < 16; i++) { e.pos.set(X + Math.sin(0.4) * 1.4, u.pos.y, Z + Math.cos(0.4) * 1.4); e.yaw = behind ? 0.4 : 0.4 + Math.PI; step(1); } o['spade ' + (behind ? 'behind' : 'front')] = e.alive ? Math.round(e.hp) : 'down'; }
      const use = (id, n = 90) => { window.__pick('g', id); g.equipPlayer(); home(); step(5); u.weapon = 1; u.rockets = u.gad.count; u.fireT = 0; g.updateCamera(1 / 60); const c = u.rockets; g.playerFire(); step(n); return c - u.rockets; };
      o.smoke = use('smoke') + ' thrown'; step(60);
      o.charge = use('charge') + ' thrown, lying ' + g.gear.mine().length; u.fireT = 0; u.weapon = 1; g.playerFire(); o.chargeAfter = 'lying ' + g.gear.mine().length;
      o.ammobox = use('ammobox', 60) + ' put down, boxes ' + g.gear.boxes.length; g.reserve = 0; step(200); o.ammoAfter = g.reserve;
      { window.__pick('g', 'stinger'); g.equipPlayer(); home(); const air = (v) => ['heli', 'jet'].includes(v.spec.kind), a = g.vehicles.find((v) => air(v) && v.team === 1); if (a) { a.alive = true; a.driver = null; const hp0 = a.hp; a.team = 1; u.weapon = 1; u.rockets = 3; let ok = 0; for (let i = 0; i < 260; i++) { u.pos.y = H(X, Z) + 30; u.hp = 100; a.driver = null; a.pos.set(X + 60, u.pos.y + 15, Z + 40); u.weapon = 1; const d = a.pos.clone().sub(g.camera.position); g.camYaw = Math.atan2(d.x, d.z); g.camPitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); g.updateCamera(1 / 60); step(1); if (g.gear.locked && !ok) { ok = i; u.fireT = 0; g.playerFire(); } } o.stinger = 'locked after ' + ok + ' frames, aircraft ' + Math.round(hp0) + ' -> ' + (a.alive ? Math.round(a.hp) : 'down'); } else o.stinger = 'no aircraft'; }
      for (const id of ['xbow', 'm79']) { window.__pick('p', id); g.equipPlayer(); home(); const e = window.__foe(); u.weapon = 0; u.mag = 1; const at = () => e.pos.set(X + Math.sin(0.4) * 14, H(X + Math.sin(0.4) * 14, Z + Math.cos(0.4) * 14), Z + Math.cos(0.4) * 14); at(); step(2); at(); g.camera.position.set(X, u.pos.y + 1.6, Z); g.camera.lookAt(e.pos.x, e.pos.y + 1.2, e.pos.z); g.camera.updateMatrixWorld(true); u.fireT = 0; g.playerFire(); for (let i = 0; i < 60 && e.alive; i++) { at(); step(1); } o[id] = e.alive ? 'missed, hp ' + Math.round(e.hp) : 'down'; }
      o.killsBy = JSON.stringify(g.stats.killsBy); return o;
    });
    console.log(res);
    fs.mkdirSync('shots/gear', { recursive: true });
    const shot = async (n, fn) => { await p.evaluate(fn); await p.waitForTimeout(350); await p.screenshot({ path: `shots/gear/${n}.jpg`, type: 'jpeg' }); };
    const pre = "document.querySelector('.hud').style.display='none';const g=window.__game(),u=g.player;for(const v of g.vehicles)v.pos.y=-300;u.hp=100;const X=-30,Z=-70;u.pos.set(X,window.__height(X,Z),Z);g.camYaw=0.4;g.camPitch=0.02;";
    for (const [n, s] of [['spade1', "window.__pick('p','m4');g.equipPlayer();g.gear.meleeT=0;g.gear.swing();for(let i=0;i<8;i++)g._upd(1/60);"], ['spade2', 'for(let i=0;i<5;i++)g._upd(1/60);'], ['spade3', 'for(let i=0;i<5;i++)g._upd(1/60);'], ['smoke', "window.__pick('g','smoke');g.equipPlayer();u.weapon=1;for(let i=0;i<4;i++)g._upd(1/60);u.fireT=0;g.playerFire();for(let i=0;i<240;i++){u.hp=100;g._upd(1/60)}"], ['smokein', "for(const c of g.smokeList?.()??[])0;u.pos.x+=Math.sin(0.4)*15;u.pos.z+=Math.cos(0.4)*15;for(let i=0;i<3;i++)g._upd(1/60);"], ['charge', "window.__pick('g','charge');g.equipPlayer();u.weapon=1;for(let i=0;i<4;i++)g._upd(1/60);u.fireT=0;g.playerFire();for(let i=0;i<120;i++){u.hp=100;g._upd(1/60)}"], ['ammobox', "window.__pick('g','ammobox');g.equipPlayer();u.weapon=1;for(let i=0;i<4;i++)g._upd(1/60);u.fireT=0;g.playerFire();g.camPitch=-0.3;for(let i=0;i<60;i++){u.hp=100;g._upd(1/60)}"]]) await shot(n, `(()=>{${pre}${s}})()`);
  }
  console.log(errs.length ? 'ERR ' + [...new Set(errs)].slice(0, 5).join(' | ') : 'no errors'); await b.close();
})();
