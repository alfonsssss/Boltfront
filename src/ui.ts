import { clouds } from './smoke';
import * as THREE from 'three';
import { Game, MATCH, FL_CAP, MULTI, kindOf } from './game';
import { kitById, maxHp } from './kits';
import { RACE_GUNS, RACE_CAP } from './race';
import { HOLD, LIVES, SECTIONS } from './mission';
import { nextStreak, streakById } from './streaks';
import { POINTS, MAP, viewR, pointY, height, WATER, roadAt } from './terrain';
import { solids } from './solids';
import { CUR, waveFlag } from './maps';
import { TEAM_COLORS, TEAM_NAMES } from './robot';
import { input } from './input';

/** 'ARROW JET' -> 'Arrow jet' */
const cap = (t: string) => (t.charAt(0) + t.slice(1).toLowerCase()).replace(/^(Fpv|Emp)/, (m) => m.toUpperCase());
const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;

// simple side-view silhouettes of each weapon (menus + killfeed)
const GOALS: Record<string, string> = {
  conquest: "Capture the flags. Hold more of them to drain the enemy's tickets.",
  frontline: 'One point at a time. Take the open point to push the front toward the enemy HQ.',
  arms: 'Everyone for themselves. Each kill hands you the next gun. A spade kill also knocks the victim back one.',
  mission: 'You are alone. Stop whoever sees you before he calls for help. Clear the rooms, reach the launch computer behind the rocket and stop the launch.',
  waves: 'Defend the core at C. Kill every wave, spend scrap in the shop between waves.',
};
export const ICON: Record<string, string> = {
  streak: '<path d="M30 2l6 9 11 2-8 8 2 11-11-5-11 5 2-11-8-8 11-2z"/>',
  heli: '<path d="M4 6h52v2H4zM28 8h4v4h-4zM14 12h22l6 4h14v3H42l-6 4H18l-6-5z"/>',
  jet: '<path d="M2 15l10-2 8-8h5l-4 8h17l6-6h4l-2 8 2 8h-4l-6-6H21l4 8h-5l-8-8-10-2z"/>',
  boat: '<path d="M4 16h52l-6 8H12zM20 8h14v8H20zM36 11h12v2H36z"/>',
  mech: '<path d="M22 2h16v8h6v8h-6v4l4 6h-6l-4-6h-4l-4 6h-6l4-6v-4h-6v-8h6z"/>',
  rifle: '<path d="M4 14h40l4-3h10v4H48l-2 2H30l-3 6h-6l2-6H4z"/>',
  smg: '<path d="M14 13h26l3-2h6v4h-7l-2 2h-8l-2 7h-5l1-7h-6l-1 3h-4z"/>',
  scatter: '<path d="M2 12h44v6H32l-3 6h-7l2-6H2zM46 13h12v4H46z"/>',
  rail: '<path d="M0 14h52v3H38l-2 2H26l-3 5h-5l2-5H8l-2 3H2zM20 9h14v3H20z"/>',
  carbine: '<path d="M4 14h42l3-3h9v4H48l-2 2H34l2 5-4 1-3-6h-4l-3 7h-6l2-7H4zM24 9h8v3h-8z"/>',
  lmg: '<path d="M2 13h50l2-2h4v5h-6l-2 2H30v3a5 5 0 0 1-10 0v-3H2zM22 8h16v3H22z"/>',
  dmr: '<path d="M0 14h56v3H40l-2 2H28l-3 5h-5l2-5H10l-3 3H2zM22 9h16v3H22zM34 17h3v4h-3z"/>',
  pistol: '<path d="M14 9h30v6H28l-2 2h-3l-3 9h-7l3-11h-2z"/>',
  rocket: '<path d="M6 11h44l6 4-6 4H6zM18 19h5v5h-5z"/>',
  grenade: '<circle cx="30" cy="16" r="7"/><path d="M27 7h6v3h-6z"/>',
  spade: '<path d="M4 13h32v4H4zM36 9h12l10 6-10 6H36z"/>',
  bow: '<path d="M4 14h42v3H4zM40 4c8 4 8 19 0 23l-2-2c5-5 5-14 0-19zM10 17h8l-3 7h-4z"/>',
  launcher: '<path d="M4 14l16-2h6V8h28v10H26l-2 1H14L8 24H2z"/>',
  charge: '<path d="M18 12h24v12H18zM24 6h2v6h-2zM30 8h8v4h-8z"/>',
  tank: '<path d="M8 16h44l4 6H4zM18 10h18v6H18zM36 12h20v2H36z"/>',
  buggy: '<path d="M6 14h48v5H6zM18 8h20l4 6H14z"/><circle cx="14" cy="21" r="4"/><circle cx="46" cy="21" r="4"/>',
};
export const CONTROLS_HTML = `
  <div class="row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</div>
  <div class="row"><span class="mouse"></span> Look &nbsp;<b>Click</b> Fire &nbsp;<b>Right</b>/<kbd>Q</kbd> Aim</div>
  <div class="row"><kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump/vault <kbd>C</kbd> Crouch/slide <kbd>Shift</kbd><kbd>Shift</kbd> Dash</div>
  <div class="row"><kbd>R</kbd> Reload <kbd>V</kbd> Spade <kbd>1</kbd><kbd>2</kbd> Gun/pistol <kbd>E</kbd> Gadget <kbd>F</kbd> Vehicle</div>
  <div class="row"><kbd>X</kbd> Class ability <kbd>Z</kbd> Streak reward <kbd>T</kbd> Squad order <kbd>N</kbd> Night vision <kbd>H</kbd> Help</div>`;

import { RANKS, rankXp, rankOf, unlocksAt } from './progress';
export { RANKS, rankXp, rankOf };

export class HUD {
  root: HTMLElement;
  g!: Game;
  mm: CanvasRenderingContext2D;
  toastT = 0;
  hintT = 0; moved = false; shot = false; capped = false; reduceMotion = false;
  terrainImg: HTMLCanvasElement | null = null;
  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
    <div class="veil"></div><div class="hud">
      <div class="top">
        <div class="tk t0"><b>0</b><div class="bar"><i></i></div><span class="tn"></span></div>
        <div class="compass"><div class="cticks">${Array.from({ length: 12 }, (_, i) => `<span class="${i % 3 ? 'dot' : ''}">${i % 3 ? '·' : 'NESW'[i / 3]}</span>`).join('')}</div>
          ${POINTS.map((p) => `<div class="cpt"><b><svg viewBox="0 0 40 40"><circle class="bg" cx="20" cy="20" r="17"/><circle class="fill" cx="20" cy="20" r="17" pathLength="100"/></svg><span>${p.name}</span></b><em></em></div>`).join('')}<div class="cev"><i></i><em></em></div><i class="cnd"></i></div>
        <div class="tk t1"><b>0</b><div class="bar"><i></i></div><span class="tn"></span></div>
      </div>
      <div class="minfo"><span class="clk">0:00</span><span class="frt"></span></div>
      <canvas class="mini" width="300" height="300"></canvas>
      <div class="feed"></div>
      <div class="capring"><div class="cl"></div><div class="cb"><i></i></div></div>
      <div class="toast"><span></span></div>
      <div class="scope"><i></i></div>
      <div class="reticle"><i></i></div>
      <div class="cross"><i></i><i></i><i></i><i></i></div>
      <div class="hitm"></div>
      <div class="pops"></div><div class="xpf"></div>
      <div class="hurt"></div><div class="hdir"><i></i></div>
      <div class="big-banner"><div class="bt"></div><div class="bs"></div></div>
      <div class="radio"></div>
      <div class="sq"></div>
      <div class="hp"><div class="lbl"><b class="hpn">100</b><span></span></div><div class="hb"><i></i></div></div>
      <div class="act"><div class="ks"></div><div class="abil"><span class="an"></span><div class="ab"><i></i></div></div></div>
      <div class="ammo"><div class="wn"><span></span></div><div class="cnt"><b></b><span></span></div><div class="rk"></div></div>
      <div class="dash"><i></i></div>
      <div class="usep"></div>
      <div class="hint">${CONTROLS_HTML}<div class="goal"></div></div>
      <div class="hintm"><div class="goal"></div></div>
    </div>`;
    this.mm = $<HTMLCanvasElement>('.mini', root).getContext('2d')!;
    addEventListener('keydown', (e) => { if (e.code === 'KeyH') this.toggleHelp(); });
  }
  goalMode = ''; private ord = ''; private ordT = 0;
  toggleHelp() { this.hintT = this.hintT > 0 ? 0 : 9999; }
  /** Show the controls at the start of a battle until the player has moved, shot and captured (max ~20 s). */
  startHints() { this.hintT = 20; this.moved = this.shot = this.capped = false; }

  /** Event banner: slides in on a band of the team colour (neutral = dark band). */
  toast(text: string, color = '', small = false) {
    const t = $('.toast', this.root); ($('span', t)).textContent = text;
    t.style.setProperty('--bc', color || 'var(--bone)'); t.classList.toggle('small', small);
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  }

  update(dt: number) {
    const g = this.g, r = this.root, p = g.player;
    if (this.goalMode !== g.mode) { this.goalMode = g.mode; const t = GOALS[g.mode]; r.querySelectorAll('.goal').forEach((e) => (e.textContent = t)); r.classList.toggle('waves', !!g.waves); $('.hud', r).classList.toggle('waves', !!g.waves); $('.hud', r).classList.toggle('arms', !!g.race); $('.hud', r).classList.toggle('mission', !!g.mission); document.body.classList.toggle('arms', !!g.race); $('.t0 .tn', r).textContent = $('.t1 .tn', r).textContent = ''; }
    if (g.waves) { // waves: left = core health, right = enemies left this wave
      const W = g.waves; $('.t0 .tn', r).textContent = 'Core'; $('.t1 .tn', r).textContent = `Enemies left`;
      $('.t0 b', r).textContent = Math.ceil((W.coreHp / W.coreMax) * 100) + '%'; $<HTMLElement>('.t0 .bar i', r).style.width = (W.coreHp / W.coreMax) * 100 + '%';
      $('.t1 b', r).textContent = W.state === 'break' ? '0' : String(W.left); $<HTMLElement>('.t1 .bar i', r).style.width = (W.state === 'break' ? 0 : (W.left / Math.max(1, W.total)) * 100) + '%';
    } else if (g.race) { // Arms Race: left = your gun number, right = the best rival's
      const R = g.race, n = RACE_GUNS.length, best = R.table().find((u) => !u.isPlayer)!, me = R.at(p), it = R.at(best);
      $('.t0 .tn', r).textContent = `Your gun, of ${n}`; $('.t1 .tn', r).textContent = best.name;
      $('.t0 b', r).textContent = String(Math.min(n, me + 1)); $<HTMLElement>('.t0 .bar i', r).style.width = (me / n) * 100 + '%';
      $('.t1 b', r).textContent = String(Math.min(n, it + 1)); $<HTMLElement>('.t1 .bar i', r).style.width = (it / n) * 100 + '%'; $('.t1', r).classList.toggle('crit', it >= n - 2 && !g.over); $('.t0', r).classList.remove('crit');
    } else if (g.mission) { // left = lives, right = guards still standing
      const M = g.mission, all = LIVES[g.opts.difficulty];
      $('.t0 .tn', r).textContent = M.lives === 1 ? 'Life left' : 'Lives'; $('.t1 .tn', r).textContent = 'Guards left';
      $('.t0 b', r).textContent = String(M.lives); $<HTMLElement>('.t0 .bar i', r).style.width = (M.lives / all) * 100 + '%'; $('.t0', r).classList.toggle('crit', M.lives <= 1 && !g.over);
      $('.t1 b', r).textContent = String(M.left); $<HTMLElement>('.t1 .bar i', r).style.width = (M.left / M.total) * 100 + '%'; $('.t1', r).classList.remove('crit');
    } else for (let t = 0; t < 2; t++) {
      $(`.t${t} b`, r).textContent = String(g.tickets[t]);
      $<HTMLElement>(`.t${t} .bar i`, r).style.width = (g.tickets[t] / g.opts.tickets) * 100 + '%';
      $(`.t${t}`, r).classList.toggle('crit', g.tickets[t] <= 30 && !g.over);
    }
    // health / ammo
    const veh = p.vehicle;
    const hpPct = veh ? (veh.hp / veh.spec.hp) * 100 : (p.hp / maxHp(p)) * 100;
    $<HTMLElement>('.hp .hb i', r).style.width = Math.max(0, Math.min(100, hpPct)) + '%';
    $('.hp', r).classList.toggle('low', hpPct < 35);
    $('.hp .lbl span', r).textContent = veh ? cap(veh.spec.name) : ''; $('.hpn', r).textContent = String(Math.max(0, Math.ceil(veh ? hpPct : p.hp)));
    const up = $('.usep', r);
    const dr = g.fpv.drone;
    const dEmpty = dr.on && dr.ammo <= 0;
    const T = input.touch, det = T ? 'tap the vehicle button' : 'press F', nv = g.nearVehicle;
    const useTxt = dEmpty ? `Out of ammo: ${det} to detonate (${Math.ceil(dr.t)} s)` : dr.on ? `Drone battery ${Math.ceil(dr.t)} s. ${T ? 'Tap the vehicle button' : 'Press F'} to detonate${T ? '' : ', hold S to slow down'}`
      : veh ? (T ? '' : veh.air ? '' : 'F  Get out') : nv ? `${T ? 'Vehicle button:' : 'F '} ${nv.driver ? 'take over' : 'drive'} ${cap(nv.spec.name)}` : g.mission?.near && !g.over ? (T ? 'Hold the vehicle button to stop the launch' : 'Hold F to stop the launch') : '';
    up.textContent = useTxt; up.classList.toggle('show', !!useTxt && p.alive); up.classList.toggle('warn', dEmpty);
    document.body.classList.toggle('can-use', p.alive && (!!veh || !!g.nearVehicle || !!g.repairV || dr.on || !!g.mission?.near));
    if (veh) {
      $('.ammo .wn span', r).textContent = veh.spec.kind === 'mech' ? 'Autocannon' : veh.spec.kind === 'heli' ? 'Chin gun' : veh.spec.kind === 'jet' ? 'Nose guns' : veh.spec.kind === 'boat' ? 'Bow gun' : veh.spec.shell ? 'Main cannon' : 'Turret gun'; 
      $('.ammo .cnt b', r).textContent = veh.reloadT > 0 || (veh.spec.shell && veh.fireT > 0) ? '...' : veh.spec.shell ? 'Ready' : String(veh.mag);
      $('.ammo .cnt span', r).textContent = veh.spec.shell ? '' : ` / ${veh.spec.mag}`;
      $('.ammo .rk', r).innerHTML = '';
    } else if (dr.on) {
      $('.ammo .wn span', r).textContent = 'Drone gun'; 
      $('.ammo .cnt b', r).textContent = dr.ammo > 0 ? String(dr.ammo) : '0'; $('.ammo .cnt span', r).textContent = dr.ammo > 0 ? ' / 60' : '';
      $('.ammo', r).classList.toggle('lowres', dr.ammo < 15); $('.ammo .rk', r).innerHTML = '';
    } else {
    $('.ammo .wn span', r).textContent = p.weapon === 0 ? p.prim.name : p.gad.name; 
    $('.ammo .cnt b', r).textContent = p.weapon === 0 ? (p.reloadT > 0 ? '...' : String(p.mag)) : String(p.rockets);
    $('.ammo .cnt span', r).textContent = p.weapon === 0 ? ` / ${g.reserve}` : ` / ${p.gad.count}`;
    $('.ammo', r).classList.toggle('lowres', p.weapon === 0 && g.reserve < p.prim.mag);
    $('.ammo .rk', r).innerHTML = Array.from({ length: p.gad.count }, (_, i) => `<i class="${i < p.rockets ? 'on' : ''}"></i>`).join('');
    }
    const onFoot = p.alive && !veh && p.weapon === 0;
    const st = g.sightType, ads = onFoot ? g.aimZoom : 0;
    const scoped = onFoot && (st === 'scope' || st === 'scope2') && ads > 0.8;
    const sc = $('.scope', r); sc.classList.toggle('show', scoped); sc.classList.toggle('dmr', st === 'scope2');
    const ret = $('.reticle', r); const gadAim = p.alive && !veh && p.weapon === 1 && g.aimZoom > 0.6; // rocket / grenade: own aiming reticle
    ret.className = gadAim ? 'reticle show ' + (p.gad.thrown ? 'lob' : 'launcher' + (g.gear.locked ? ' locked' : '')) : 'reticle ' + st + (onFoot && !scoped && ads > 0.85 ? ' show' : '');
    // capture progress if standing in a point
    let inPt = -1;
    if (!g.race && !g.mission) POINTS.forEach((pt, i) => { if (p.alive && Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) < pt.r) inPt = i; });
    const cr = $('.capring', r);
    const matters = inPt >= 0 && (g.points[inPt].contested || g.points[inPt].owner !== 0 || g.points[inPt].ctl < 0.999);
    if (matters) {
      const st2 = g.points[inPt], k = Math.abs(st2.ctl), fg = $<HTMLElement>('.capring .cb i', r);
      cr.classList.add('show'); cr.classList.toggle('cont', st2.contested);
      fg.style.width = k * 100 + '%'; fg.style.background = st2.ctl >= 0 ? TEAM_COLORS[0] : TEAM_COLORS[1];
      $('.capring .cl', r).textContent = st2.contested ? `Clear flag ${POINTS[inPt].name} to take it` : st2.owner === 0 ? `Flag ${POINTS[inPt].name} secured` : `Taking flag ${POINTS[inPt].name}`;
    } else if (g.mission && !g.mission.near && g.mission.noticed > 0.08) {
      const fg = $<HTMLElement>('.capring .cb i', r), k = g.mission.noticed; cr.classList.add('show'); cr.classList.remove('cont'); fg.style.width = k * 100 + '%'; fg.style.background = k > 0.6 ? '#ff7a55' : '#f3ead6'; $('.capring .cl', r).textContent = 'A guard is looking your way';
    } else if (g.mission && g.mission.hold > 0) {
      const fg = $<HTMLElement>('.capring .cb i', r); cr.classList.add('show'); cr.classList.remove('cont'); fg.style.width = (g.mission.hold / HOLD) * 100 + '%'; fg.style.background = '#ffb03a'; $('.capring .cl', r).textContent = 'Stopping the launch';
    } else cr.classList.remove('show');
    // compass and flags in one: straight ahead is to scale, everything outside +-60 degrees is squeezed in at the ends, so all flags always show
    { const cw = $<HTMLElement>('.compass', r).clientWidth || 1, yaw = g.camYaw, camp = g.camera.position, A = Math.PI / 3;
      const place = (el: HTMLElement, bearing: number, fade: boolean) => { let d = bearing - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; const a = Math.abs(d), x = a < A ? (a / A) * 0.38 : 0.38 + ((a - A) / (Math.PI - A)) * 0.09; el.style.transform = `translateX(${-Math.sign(d) * x * cw}px)`; el.style.opacity = a > A ? (fade ? '0' : '.75') : '1'; return a; };
      r.querySelectorAll<HTMLElement>('.cticks span').forEach((el, i) => place(el, -(i * 30 * Math.PI) / 180, true));
      r.querySelectorAll<HTMLElement>('.cpt').forEach((el, i) => {
        const pt = POINTS[i], s2 = g.points[i], dist = Math.round(Math.hypot(pt.x - camp.x, pt.z - camp.z)), a = place(el, Math.atan2(pt.x - camp.x, pt.z - camp.z), false); el.style.zIndex = String(999 - dist);
        const cn = 'cpt' + (s2.owner === 0 ? ' own0' : s2.owner === 1 ? ' own1' : '') + (s2.contested ? ' cont' : '') + (g.fronts[0].includes(i) ? ' front' : '') + (g.mode === 'frontline' && g.locked(i) ? ' lock' : '') + (g.mode === 'waves' && i !== waveFlag() ? ' off' : '');
        if (el.className !== cn) el.className = cn;
        const f = el.querySelector('.fill') as SVGCircleElement, on = Math.abs(s2.ctl) < 0.999; f.style.strokeDashoffset = String(on ? 100 - Math.abs(s2.ctl) * 100 : 100); f.style.stroke = s2.owner < 0 ? (s2.ctl > 0 ? TEAM_COLORS[0] : TEAM_COLORS[1]) : '#f1eadb';
        const t = a < A && g.fronts[0].includes(i) ? `${dist} m` : ''; const em = el.querySelector('em')!; if (em.textContent !== t) em.textContent = t;
      });
      { const to = g.mission ? g.mission.next : g.moments?.kind ? [g.moments.pos.x, g.moments.pos.z] : null, el = $<HTMLElement>('.cev', r); el.classList.toggle('on', !!to); if (to) { const dist = Math.round(Math.hypot(to[0] - camp.x, to[1] - camp.z)); place(el, Math.atan2(to[0] - camp.x, to[1] - camp.z), false); const t = `${dist} m`, em = el.querySelector('em')!; if (em.textContent !== t) em.textContent = t; } }
      $('.compass', r).classList.toggle('hide', !p.alive); }
    // match clock (counts down to the time limit) + current front
    { const mt = g.opts.long ? MATCH.long : MATCH.short, left = g.mission ? Math.floor(g.time) : g.waves ? Math.ceil(g.waves.state === 'break' ? g.waves.breakT : g.time) : Math.max(0, Math.ceil((g.race ? RACE_CAP : g.mode === 'frontline' ? FL_CAP : mt.cap) - g.time));
      const ck = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; const ce = $('.minfo .clk', r); if (ce.textContent !== ck) ce.textContent = ck;
      const ft = g.waves ? (g.waves.state === 'break' ? `Next wave: ${g.waves.wave + 1}. Scrap ${g.waves.scrap}` : `Wave ${g.waves.wave}. Scrap ${g.waves.scrap}`)
        : g.race ? (g.race.next(p) ? `${['', '1st', '2nd', '3rd'][g.race.place(p)] ?? g.race.place(p) + 'th'} of ${g.units.length}. Next: ${g.race.next(p)!.name}` : 'Last gun: one more kill wins')
        : g.mission ? (g.mission.caller ? `Stop the marked guard before help is called: ${Math.ceil(g.mission.callT)} s` : g.mission.at === SECTIONS.length - 1 ? 'Stop the launch: computer behind the rocket' : `${g.mission.section.name}: fight your way through`)
        : g.mode === 'frontline' ? `Fight for flag ${POINTS[g.fronts[0][0]].name}` : g.final ? `Final battle at ${POINTS[g.finalPoint].name}` : g.moments?.line() ?? '';
      const fe2 = $('.minfo .frt', r); if (fe2.textContent !== ft) fe2.textContent = ft;
      $('.minfo', r).classList.toggle('final', g.final || !!g.mission?.caller); }
    // crosshair spread
    // the crosshair gap shows the real cone of the next shot (radians -> pixels at the current fov)
    const ph = innerHeight / 2 / Math.tan((g.camera.fov * Math.PI) / 360);
    const spread = Math.max(3, g.spreadNow() * ph * 1.15 + g.viewKick * 3);
    $<HTMLElement>('.cross', r).style.setProperty('--s', spread + 'px');
    $('.cross', r).style.display = p.alive && ads < 0.6 && !gadAim && !g.fpv.tablet.busy ? '' : 'none';
    const hm = $<HTMLElement>('.hitm', r); hm.style.opacity = String(Math.min(1, Math.max(g.hitMarker, g.killMark))); hm.classList.toggle('head', g.hitMarker > 1); hm.classList.toggle('kill', g.killMark > 0);
    { let v = 0; const c = g.camera.position; if (p.alive && !veh) for (const q of clouds) { const d = Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z) / (q.r * Math.min(1, q.t * 1.6)); v = Math.max(v, Math.min(1, (1 - d) * 2.4) * Math.min(1, (q.life - q.t) / 2)); } $<HTMLElement>('.veil', r).style.opacity = String(Math.max(0, v) * 0.78); }
    $<HTMLElement>('.hurt', r).style.opacity = String(g.hurtFlash * (this.reduceMotion ? 0.35 : 0.8) + (p.alive && p.hp < 35 ? 0.35 : 0));
    const hd = $<HTMLElement>('.hdir', r); hd.style.opacity = String(g.hurtFlash); hd.style.transform = `translate(-50%,-50%) rotate(${-g.hurtDir}rad)`;
    // killfeed
    const fh = g.feed.map((f) => `<div class="${f.me ? 'me' : ''}"><b style="color:${TEAM_COLORS[f.kTeam]}">${f.killer}</b><svg viewBox="0 0 60 28" fill="currentColor">${ICON[({ xbow: 'bow', m79: 'launcher', stinger: 'rocket' } as Record<string, string>)[f.w] ?? f.w] ?? ICON.rifle}</svg><b style="color:${TEAM_COLORS[f.vTeam]}">${f.victim}</b></div>`).join('');
    const fe = $('.feed', r); if (fe.innerHTML !== fh) fe.innerHTML = fh;
    const ord = g.squadOrder === 'follow' ? 'following you' : g.squadOrder === 'hold' ? 'holding here' : `attacking ${POINTS[g.squadPoint]?.name ?? ''}`;
    if (ord !== this.ord) { this.ord = ord; this.ordT = 5; } this.ordT -= dt; // the squad line shows when the order changes, then it goes away
    const sq = $('.sq', r); sq.classList.toggle('show', this.ordT > 0 && !g.race && !g.mission);
    if (this.ordT > 0) { const h = `<div class="st">Squad<b>${ord}</b>${input.touch ? '' : ' <kbd>T</kbd>'}</div>` + g.squad.map((u) => `<span class="${u.alive ? '' : 'dead'}">${u.name}</span>`).join(''); if (sq.innerHTML !== h) sq.innerHTML = h; }
    this.drawMini(); this.updatePops(dt);
    // events
    for (const e of g.events.splice(0)) {
      if (e.type === 'captured') this.toast(e.data.team === 0 ? `Flag ${e.data.point} is ours` : `Flag ${e.data.point} lost`, TEAM_COLORS[e.data.team]);
      if (e.type === 'neutral' && e.data.team === 0) this.toast(`They are taking flag ${e.data.point}`, TEAM_COLORS[1]);
      if (e.type === 'kill') this.xpPop(100, `${e.data} down`, true);
      if (e.type === 'section') this.banner(e.data.name, e.data.n === SECTIONS.length - 1 ? 'The launch computer is behind the rocket' : 'Checkpoint. You start again here if you go down', '#ffc466');
      if (e.type === 'moment') this.toast(e.data, '#ffc466');
      if (e.type === 'momentEnd') this.toast(e.data.text, e.data.team >= 0 ? TEAM_COLORS[e.data.team] : '');
      if (e.type === 'gun') this.toast(cap(e.data), '#ffc466', true);
      if (e.type === 'lastgun') this.toast(e.data ? `${e.data} is on the last gun` : 'Last gun: one more kill wins', e.data ? TEAM_COLORS[1] : '#ffc466');
      if (e.type === 'order') this.toast(cap(e.data), '', true);
      if (e.type === 'vkill') this.toast(`Enemy ${cap(e.data)} destroyed`, '#ffc466', true);
      if (e.type === 'dmg') this.dmgPop(e.data.p, e.data.n, e.data.head);
      if (e.type === 'xp') {
        if (e.data.label !== 'KILL' && !MULTI.includes(e.data.label)) this.xpPop(e.data.n, cap(e.data.label)); // a kill already shows with the name
        const before = rankOf(this.baseXp + g.stats.xp - e.data.n), after = rankOf(this.baseXp + g.stats.xp);
        if (after > before) { const un = unlocksAt(after).map((u) => u.name).join(', '); this.banner('Promoted', `${RANKS[after]}${un ? `. New: ${un}` : ''}`, '#ffc466'); }
      }
      if (e.type === 'multi') this.multiPop(e.data);
      if (e.type === 'streak') this.toast(`${e.data} kills in a row`, '#ffc466');
      if (e.type === 'final') this.banner('Final battle', `Everyone to flag ${e.data}. Tickets drain twice as fast.`, '#ff8a66');
      if (e.type === 'laststand') this.banner(e.data === 0 ? 'Last stand' : 'Finish them', e.data === 0 ? 'We are almost out of tickets. Hold the flags!' : 'Ember Legion is almost out of tickets.', e.data === 0 ? '#ff8a66' : '#7fe0e8');
      if (e.type === 'radio') this.radioMsg(e.data.name, e.data.text);
      if (e.type === 'streakReady') this.banner(cap(e.data) + ' ready', input.touch ? 'Tap the star button to call it in' : 'Press Z to call it in', '#ffc466');
      if (e.type === 'enemyStreak') this.toast(`Enemy ${e.data.toLowerCase()} incoming`, '#e2492f');
      if (e.type === 'wave') this.banner(`Wave ${e.data}`, e.data % 5 === 0 ? 'Boss wave! A mech is coming.' : 'Defend the core!', '#ff5a3a');
      if (e.type === 'waveClear') this.banner(`Wave ${e.data} cleared`, 'Spend your scrap before the next wave', '#9fe07a');
      if (e.type === 'flmove') this.toast(`The front moves to flag ${e.data.point}`, TEAM_COLORS[e.data.team]);
      if (e.type === 'supply') this.toast('Health and ammo refilled', '#9cc06a', true);
      if (e.type === 'died' || e.type === 'over' || e.type === 'laststand' || e.type === 'final' || e.type === 'pickstrike' || e.type === 'waveClear' || e.type === 'shopClose') this.onEvent?.(e);
    }
    // dash charge
    const dsh = $<HTMLElement>('.dash', r); dsh.style.display = p.alive && !p.vehicle && !input.touch ? '' : 'none';
    $<HTMLElement>('.dash i', r).style.width = (1 - g.dashCd / 4) * 100 + '%'; dsh.classList.toggle('ready', g.dashCd <= 0);
    // class ability: one line, there while it can be used, is running or (jetpack) is refuelling
    if (input.touch) document.body.classList.toggle('can-spade', p.alive && !p.vehicle && g.units.some((e) => e.alive && e.team !== p.team && !e.vehicle && e.pos.distanceToSquared(p.pos) < 9));
    { const ab = $<HTMLElement>('.abil', r), k = kitById(p.kit), jet = p.kit === 'assault', key = (q: string) => (input.touch ? '' : `<kbd>${q}</kbd> `);
      const run = p.shieldT > 0 ? `Shield ${Math.ceil(p.shieldT)} s` : '', rep = !!g.repairV, rdy = jet ? p.fuel > 0.45 : p.abilCd <= 0;
      const on = p.alive && !p.vehicle && !dr.on && (rdy || !!run || rep || jet), h = jet ? key('Space') + (input.touch ? 'Hold jump: jetpack' : 'hold: jetpack') : run || (rep ? (input.touch ? 'Hold the vehicle button: repair' : key('F') + 'hold: repair') : key('X') + cap(k.abil));
      ab.classList.toggle('on', on); ab.classList.toggle('ready', rdy && !run && !(jet && p.fuel < 0.98));
      const an = $('.an', ab); if (on && an.innerHTML !== h) an.innerHTML = h;
      $<HTMLElement>('.ab i', ab).style.width = Math.max(0, Math.min(1, jet ? p.fuel : 1 - p.abilCd / k.cd)) * 100 + '%'; }
    // streak rewards: only when one is earned or the next is one kill away; the controls of special vehicles share the spot
    { const ks = $<HTMLElement>('.ks', r), st = g.streaks, m = st.mechOf(p.vehicle), T = input.touch;
      const act = (key: string, touch: string, name: string, cd: number) => `<span class="${cd > 0 ? '' : 'rdy'}">${T ? touch : `<kbd>${key}</kbd>`} ${name}${cd > 0 ? ` ${Math.ceil(cd)} s` : ''}</span>`;
      let h = '';
      if (m) h = `<div class="mk"><b>Titan mech, ${Math.ceil(m.t)} s left</b>${act('X', 'Bolt:', 'rockets', m.salvoCd)}${act('Space', 'Jump:', 'stomp', m.stompCd)}</div>`;
      else if (p.vehicle?.spec.kind === 'heli') h = `<div class="mk">${act('X', 'Bolt:', 'rockets', p.vehicle.hrocketT ?? 0)}<span>${T ? 'Jump: up' : '<kbd>W</kbd> <kbd>S</kbd> up, down'}</span></div>`;
      else if (p.vehicle?.spec.kind === 'jet') h = `<div class="mk">${p.vehicle.air ? '' : `<b>${T ? 'Push the stick' : 'Hold W'} to take off</b>`}${act('X', 'Bolt:', 'bomb', p.vehicle.bombT ?? 0)}<span>${T ? 'Stick: speed' : '<kbd>W</kbd> <kbd>S</kbd> speed'}</span></div>`;
      else if (p.alive) {
        const nx = nextStreak(p.ks), top = st.avail.length ? streakById(st.avail[st.avail.length - 1]) : null, wait = top?.id === 'spy' ? Math.ceil(st.spyWait(p.team)) : 0;
        if (top) h = `<div class="kr">${T ? '' : '<kbd>Z</kbd> '}${cap(top.name)}${wait > 0 ? ` <em>${wait} s</em>` : st.avail.length > 1 ? ` <em>+${st.avail.length - 1}</em>` : ''}</div>`;
        else if (nx && nx.kills - p.ks === 1 && p.ks > 0) h = `<div class="kn">1 more kill: ${streakById(nx.id).name.toLowerCase()}</div>`;
      }
      if (ks.innerHTML !== h) ks.innerHTML = h;
      document.body.classList.toggle('emped', p.alive && p.empT > g.time);
      document.body.classList.toggle('has-streak', p.alive && st.avail.length > 0 && !p.vehicle); }
    this.updateRadio(dt);
    const hint = $('.hint', r), hm2 = $('.hintm', r);
    if (p.moveAmt > 0.3) this.moved = true; if (g.stats.shots > 0) this.shot = true; if (g.stats.caps > 0) this.capped = true;
    if (this.moved && this.shot && this.capped && this.hintT < 100) this.hintT = Math.min(this.hintT, 0.5);
    this.hintT -= dt;
    hint.classList.toggle('show', this.hintT > 0 && !input.touch && p.alive); hm2.classList.toggle('show', this.hintT > 0 && input.touch && p.alive);
  }
  onEvent?: (e: { type: string; data?: any }) => void;
  baseXp = 0; // saved XP at the start of the battle (for rank-up during play)
  /** big centre banner (last stand, rank up); end = stays up while the battle is decided */
  banner(title: string, sub: string, color: string, end = false) {
    const b = $('.big-banner', this.root); $('.bt', b).textContent = title; $('.bs', b).textContent = sub;
    b.style.setProperty('--bc', color); b.classList.remove('show', 'verdict'); void (b as HTMLElement).offsetWidth; b.classList.add(end ? 'verdict' : 'show');
  }
  clearVerdict() { $('.big-banner', this.root).classList.remove('verdict'); }
  /** a new battle: nothing from the last one may stay on screen */
  reset() {
    const r = this.root; $('.big-banner', r).classList.remove('show', 'verdict'); $('.toast', r).classList.remove('show');
    for (const o of this.radioLog) o.el.remove(); this.radioLog = []; for (const o of this.pops) o.el.remove(); this.pops = []; $('.xpf', r).innerHTML = ''; $('.feed', r).innerHTML = '';
    this.ord = ''; this.ordT = 0; this.hintT = 0; $('.capring', r).classList.remove('show');
    for (const q of ['.hurt', '.hdir', '.hitm']) $<HTMLElement>(q, r).style.opacity = '0';
  }
  radioLog: { el: HTMLElement; t: number }[] = [];
  /** two or more in quick succession: big, short, right under the crosshair */
  private multiEl: HTMLElement | null = null;
  multiPop(n: number) {
    this.multiEl?.remove(); const el = this.multiEl = document.createElement('div'); el.className = 'multi' + (n > 3 ? ' big' : ''); el.innerHTML = `${cap(MULTI[Math.min(5, n)])}<i>+${25 * Math.min(6, n)}</i>`;
    this.root.appendChild(el); setTimeout(() => el.remove(), 1700);
  }
  radioMsg(name: string, text: string) {
    const el = document.createElement('div'); el.innerHTML = `<b>${name}</b> ${text}`; $('.radio', this.root).appendChild(el);
    this.radioLog.push({ el, t: 0 }); if (this.radioLog.length > 2) this.radioLog.shift()!.el.remove();
  }
  updateRadio(dt: number) {
    for (let i = this.radioLog.length - 1; i >= 0; i--) { const o = this.radioLog[i]; o.t += dt; if (o.t > 4) { o.el.remove(); this.radioLog.splice(i, 1); } else o.el.style.opacity = String(o.t > 3 ? 4 - o.t : 1); }
  }
  pops: { el: HTMLElement; p: THREE.Vector3; t: number; dx: number }[] = [];
  /** floating damage number at a world position */
  dmgPop(p: THREE.Vector3, n: number, head: boolean) {
    const el = document.createElement('div'); el.className = 'dmgn' + (head ? ' head' : ''); el.textContent = String(n);
    $('.pops', this.root).appendChild(el); this.pops.push({ el, p, t: 0, dx: (Math.random() - 0.5) * 30 });
    if (this.pops.length > 14) { const o = this.pops.shift()!; o.el.remove(); }
  }
  /** "+100 KILL" style XP popup under the crosshair */
  xpPop(n: number, label: string, kill = false) {
    const el = document.createElement('div'); el.className = 'xpp' + (kill ? ' k' : ''); el.innerHTML = `<b>+${n}</b> ${label}`;
    const box = $('.xpf', this.root); box.prepend(el); while (box.children.length > 3) box.lastElementChild!.remove();
    setTimeout(() => el.classList.add('out'), 1300); setTimeout(() => el.remove(), 1700);
  }
  updatePops(dt: number) {
    const cam = this.g.camera, v = new THREE.Vector3();
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const o = this.pops[i]; o.t += dt;
      if (o.t > 0.9) { o.el.remove(); this.pops.splice(i, 1); continue; }
      v.copy(o.p); v.y += o.t * 1.2; v.project(cam);
      if (v.z > 1) { o.el.style.opacity = '0'; continue; }
      const x = (v.x * 0.5 + 0.5) * innerWidth + o.dx * o.t, y = (-v.y * 0.5 + 0.5) * innerHeight;
      o.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${o.t < 0.1 ? 1.4 - o.t * 4 : 1})`;
      o.el.style.opacity = String(o.t < 0.6 ? 1 : 1 - (o.t - 0.6) / 0.3);
    }
  }

  /** Pre-rendered height map (north-up, same transform as drawMini). */
  renderTerrain(W: number) {
    const cv = document.createElement('canvas'); cv.width = cv.height = W; const c = cv.getContext('2d')!;
    const N = 150, px = W / N, s = W / (viewR() * 2);
    const img = c.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (W / 2 - (i + 0.5) * px) / s, z = (W / 2 - (j + 0.5) * px) / s;
      const h = height(x, z); let col: number[];
      if (h < WATER - 3) col = [34, 74, 104]; else if (h < WATER) col = [52, 128, 140];
      else if (h < WATER + 1.2) col = [236, 214, 170];
      else { const k = Math.min(1, (h - 1) / 22), [lo, hi] = CUR.mini; col = [lo[0] + (hi[0] - lo[0]) * k, lo[1] + (hi[1] - lo[1]) * k + (h < 11 && CUR.id === 'island' ? 14 : 0), lo[2] + (hi[2] - lo[2]) * k]; }
      // hill shading from the slope
      const dh = height(x - 2, z - 2) - h; const sh = Math.max(-30, Math.min(30, dh * 9));
      const o = (j * N + i) * 4; img.data[o] = col[0] + sh; img.data[o + 1] = col[1] + sh; img.data[o + 2] = col[2] + sh; img.data[o + 3] = 255;
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = N; tmp.getContext('2d')!.putImageData(img, 0, 0);
    c.imageSmoothingEnabled = true; c.drawImage(tmp, 0, 0, W, W);
    // roads and buildings from above
    c.fillStyle = 'rgba(226,206,164,.5)'; for (let j = 0; j < 150; j++) for (let i = 0; i < 150; i++) if (roadAt((W / 2 - (i + 0.5) * px) / s, (W / 2 - (j + 0.5) * px) / s) > 0.5) c.fillRect(i * px, j * px, px + 0.4, px + 0.4);
    const cut = CUR.indoor ? pointY(2) + 1.2 : null; // a building is drawn as a floor plan: only what stands at chest height on the ground floor
    if (cut !== null) { c.fillStyle = 'rgba(150,104,70,.9)'; const [x0, z0, x1, z1] = CUR.plan ?? [-26, -36, 26, 36]; c.fillRect(W / 2 - x1 * s, W / 2 - z1 * s, (x1 - x0) * s, (z1 - z0) * s); }
    for (const q of solids) { if (cut !== null ? cut < q.y - q.hy || cut > q.y + q.hy || q.ramp : q.hx * q.hz < 0.5 || Math.max(q.hx, q.hz) < 1) continue; c.save(); c.translate(W / 2 - q.x * s, W / 2 - q.z * s); c.rotate(-Math.atan2(q.s, q.c)); c.fillStyle = q.hx * q.hz > 20 ? 'rgba(58,50,46,.85)' : 'rgba(70,60,54,.8)'; c.fillRect(-q.hx * s, -q.hz * s, q.hx * 2 * s, q.hz * 2 * s); if (cut !== null && Math.min(q.hx, q.hz) < 0.3) { c.strokeStyle = '#2b211c'; c.lineWidth = 2; c.strokeRect(-q.hx * s, -q.hz * s, q.hx * 2 * s, q.hz * 2 * s); } c.restore(); }
    c.fillStyle = 'rgba(24,20,28,.12)'; c.fillRect(0, 0, W, W);
    return cv;
  }

  drawMini() {
    const g = this.g, c = this.mm, W = 300;
    // indoors the map is a close-up that follows you, outdoors the whole island
    const K = CUR.indoor ? 2.3 : 1, near = K > 1 && g.player.alive, ox = near ? g.player.pos.x : 0, oz = near ? g.player.pos.z : 0;
    const s = (W / (viewR() * 2)) * K;
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.clip();
    if (!this.terrainImg) this.terrainImg = this.renderTerrain(CUR.indoor ? W * 2 : W);
    c.globalAlpha = 0.88; c.drawImage(this.terrainImg, W / 2 + ox * s - (W * K) / 2, W / 2 + oz * s - (W * K) / 2, W * K, W * K); c.globalAlpha = 1;
    // map is drawn north-up with the player's team at the bottom
    const tx = (x: number) => W / 2 - (x - ox) * s, tz = (z: number) => W / 2 + (z + oz) * s;
    // pulsing ring on the current front(s)
    const pulse = (performance.now() / 1000) % 1.2 / 1.2;
    if (!g.race && !g.mission) for (const i of g.fronts[0]) { const p = POINTS[i]; c.strokeStyle = `rgba(255,120,70,${1 - pulse})`; c.lineWidth = 4; c.beginPath(); c.arc(tx(p.x), tz(-p.z), 18 + pulse * 22, 0, Math.PI * 2); c.stroke(); }
    if (!g.race && !g.mission) POINTS.forEach((p, i) => {
      const st = g.points[i];
      c.fillStyle = st.owner === 0 ? TEAM_COLORS[0] : st.owner === 1 ? TEAM_COLORS[1] : '#e8e2d4';
      c.strokeStyle = '#141018'; c.lineWidth = 3;
      c.beginPath(); c.arc(tx(p.x), tz(-p.z), 14, 0, Math.PI * 2); c.fill(); c.stroke();
      if (Math.abs(st.ctl) < 1 && Math.abs(st.ctl) > 0.01) { c.strokeStyle = st.ctl > 0 ? TEAM_COLORS[0] : TEAM_COLORS[1]; c.lineWidth = 4; c.beginPath(); c.arc(tx(p.x), tz(-p.z), 18, -Math.PI / 2, -Math.PI / 2 + Math.abs(st.ctl) * Math.PI * 2); c.stroke(); }
      c.fillStyle = '#141018'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(p.name, tx(p.x), tz(-p.z) + 1);
    });
    for (const u of g.units) {
      if (!u.alive || u.isPlayer || u.vehicle) continue;
      const spotted = u.team === 1 && (u.markT > g.time || g.streaks.spyT[0] > g.time);
      if (u.team === 1 && !spotted) { // enemies only show when close to you, or spotted by a drone
        if (!g.player.alive || u.pos.distanceTo(g.player.pos) > (CUR.indoor ? 15 : 45)) continue;
      }
      c.fillStyle = spotted ? '#ff3a2a' : u.squad ? '#d8ffff' : TEAM_COLORS[u.team]; c.strokeStyle = '#141018'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(tx(u.pos.x), tz(-u.pos.z), u.squad ? 5.5 : 4.5, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      if (v.team === 1 && g.streaks.spyT[0] < g.time && v.spec.kind !== 'mech' && (!g.player.alive || v.pos.distanceTo(g.player.pos) > 70)) continue;
      const s2 = v.spec.kind === 'mech' ? 9 : v.spec.kind === 'tank' ? 7 : 5;
      c.fillStyle = TEAM_COLORS[v.team]; c.strokeStyle = '#141018'; c.lineWidth = 2;
      c.fillRect(tx(v.pos.x) - s2, tz(-v.pos.z) - s2, s2 * 2, s2 * 2); c.strokeRect(tx(v.pos.x) - s2, tz(-v.pos.z) - s2, s2 * 2, s2 * 2);
    }
    if (g.moments?.kind || g.mission) { const q = g.mission ? { x: g.mission.next[0], z: g.mission.next[1] } : g.moments!.pos; c.save(); c.translate(tx(q.x), tz(-q.z)); c.rotate(Math.PI / 4); c.fillStyle = '#ffc04a'; c.strokeStyle = '#141018'; c.lineWidth = 2.5; const e = 8 + pulse * 3; c.fillRect(-e, -e, e * 2, e * 2); c.strokeRect(-e, -e, e * 2, e * 2); c.restore(); }
    const p = g.player;
    if (p.alive) {
      c.save(); c.translate(tx(p.pos.x), tz(-p.pos.z)); c.rotate(-g.camYaw);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill();
      c.restore();
    }
    c.restore();
    c.strokeStyle = 'rgba(22,25,21,.7)'; c.lineWidth = 5; c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.stroke();
  }
}
