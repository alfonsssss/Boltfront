import * as THREE from 'three';
import { Game, MATCH, FL_CAP, kindOf } from './game';
import { kitById, maxHp } from './kits';
import { STREAKS, streakById } from './streaks';
import { POINTS, MAP, height, WATER, roadAt } from './terrain';
import { solids } from './solids';
import { CUR, waveFlag } from './maps';
import { TEAM_COLORS, TEAM_NAMES } from './robot';
import { input } from './input';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;

// simple side-view silhouettes of each weapon (menus + killfeed)
const GOALS: Record<string, string> = {
  conquest: "Capture the flags. Hold more of them to drain the enemy's tickets.",
  frontline: 'One point at a time. Take the open point to push the front toward the enemy HQ.',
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
  tank: '<path d="M8 16h44l4 6H4zM18 10h18v6H18zM36 12h20v2H36z"/>',
  buggy: '<path d="M6 14h48v5H6zM18 8h20l4 6H14z"/><circle cx="14" cy="21" r="4"/><circle cx="46" cy="21" r="4"/>',
};
export const CONTROLS_HTML = `
  <div class="row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</div>
  <div class="row"><span class="mouse"></span> Look &nbsp;<b>Click</b> Fire &nbsp;<b>Right</b>/<kbd>Q</kbd> Aim</div>
  <div class="row"><kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump/vault <kbd>C</kbd> Slide <kbd>Shift</kbd><kbd>Shift</kbd> Dash</div>
  <div class="row"><kbd>R</kbd> Reload <kbd>1</kbd><kbd>2</kbd> Gun/pistol <kbd>E</kbd> Gadget <kbd>F</kbd> Vehicle</div>
  <div class="row"><kbd>X</kbd> Class ability <kbd>Z</kbd> Streak reward <kbd>T</kbd> Squad order <kbd>N</kbd> Night vision <kbd>H</kbd> Help</div>`;

import { RANKS, rankXp, rankOf, unlocksAt } from './progress';
export { RANKS, rankXp, rankOf };

const RING_HTML = '<svg class="ring" viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="46"/><circle class="rf" cx="50" cy="50" r="46" pathLength="100"/></svg>';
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
    <div class="hud">
      <div class="top">
        <div class="tk t0"><span class="tn">${TEAM_NAMES[0]}</span><div class="bar"><i></i></div><b>0</b></div>
        <div class="pts">${POINTS.map((p) => `<div class="pt" data-p="${p.name}"><svg viewBox="0 0 40 40"><circle class="bg" cx="20" cy="20" r="16"/><circle class="fill" cx="20" cy="20" r="16" pathLength="100"/></svg><span>${p.name}</span></div>`).join('')}</div>
        <div class="tk t1"><b>0</b><div class="bar"><i></i></div><span class="tn">${TEAM_NAMES[1]}</span></div>
      </div>
      <div class="compass"><div class="cticks">${Array.from({ length: 24 }, (_, i) => `<span class="${i % 6 === 0 ? 'card' : ''}">${['N', '', '', '', '', '', 'E', '', '', '', '', '', 'S', '', '', '', '', '', 'W', '', '', '', '', ''][i] || (i % 2 === 0 ? String(i * 15) : '·')}</span>`).join('')}</div>${POINTS.map((p) => `<div class="cpt" data-p="${p.name}"><b>${p.name}</b><em></em></div>`).join('')}<i class="cnd"></i></div>
      <div class="minfo"><span class="clk">0:00</span><span class="frt"></span></div>
      <canvas class="mini" width="300" height="300"></canvas>
      <div class="feed"></div>
      <div class="toast"><span></span></div>
      <div class="scope"><i></i></div>
      <div class="reticle"><i></i></div>
      <div class="cross"><i></i><i></i><i></i><i></i></div>
      <div class="hitm"></div>
      <div class="pops"></div><div class="xpf"></div>
      <div class="hurt"></div><div class="hdir"><i></i></div>
      <div class="sq"></div>
      <div class="radio"></div>
      <div class="killcam"><div class="kt">KILLED BY</div><div class="kn"></div><div class="kh"><i></i></div><div class="kw"></div></div>
      <div class="big-banner"><div class="bt"></div><div class="bs"></div></div>
      <div class="dash"><i></i></div>
      <div class="abil"><span class="an"></span><div class="cbtn"><svg class="ring" viewBox="0 0 100 100"><circle class="rb" cx="50" cy="50" r="46"/><circle class="rf" cx="50" cy="50" r="46" pathLength="100"/></svg><b class="ai"></b><kbd>X</kbd></div><div class="ab"><i></i></div></div>
      <div class="ks"></div>
      <div class="hp"><div class="lbl"><span>ARMOR</span><b class="hpn">100</b></div><div class="segs">${'<i><u></u></i>'.repeat(10)}</div></div>
      <div class="ammo"><div class="wn"><svg class="wic" viewBox="0 0 60 28" fill="currentColor"></svg><span></span></div><div class="cnt"><b></b><span></span></div><div class="rk"></div></div>
      <div class="capring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fg" cx="50" cy="50" r="44" pathLength="100"/></svg><div class="cl"></div></div>
      <div class="usep"></div>
      <button class="helpbtn" aria-label="Controls">?</button>
      <div class="hint">${CONTROLS_HTML}
        <div class="goal">Capture the flags. Hold more of them to drain the enemy's tickets.</div>
      </div>
      <div class="hintm"><div class="goal">Capture the flags. Hold more of them to drain the enemy's tickets.</div></div>
    </div>`;
    this.mm = $<HTMLCanvasElement>('.mini', root).getContext('2d')!;
    $('.helpbtn', root).addEventListener('click', (e) => { e.stopPropagation(); this.toggleHelp(); });
    addEventListener('keydown', (e) => { if (e.code === 'KeyH') this.toggleHelp(); });
  }
  private iconId = ''; goalMode = '';
  setIcon(id: string) { if (id === this.iconId) return; this.iconId = id; $('.wic', this.root).innerHTML = ICON[id] ?? ICON.rifle; }
  toggleHelp() { this.hintT = this.hintT > 0 ? 0 : 9999; }
  /** Show the controls at the start of a battle until the player has moved, shot and captured (max ~20 s). */
  startHints() { this.hintT = 20; this.moved = this.shot = this.capped = false; }

  /** Event banner: slides in on a band of the team colour (neutral = dark band). */
  toast(text: string, color = '', small = false) {
    const t = $('.toast', this.root); ($('span', t)).textContent = text;
    t.style.setProperty('--bc', color || 'rgba(24,20,28,.8)'); t.classList.toggle('neutral', !color); t.classList.toggle('small', small);
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  }

  update(dt: number) {
    const g = this.g, r = this.root, p = g.player;
    if (this.goalMode !== g.mode) { this.goalMode = g.mode; const t = GOALS[g.mode]; r.querySelectorAll('.goal').forEach((e) => (e.textContent = t)); if (!g.waves) { $('.t0 .tn', r).textContent = TEAM_NAMES[0]; $('.t1 .tn', r).textContent = TEAM_NAMES[1]; } }
    if (g.waves) { // waves: left = core health, right = enemies left this wave
      const W = g.waves; $('.t0 .tn', r).textContent = 'CORE'; $('.t1 .tn', r).textContent = `WAVE ${W.wave}`;
      $('.t0 b', r).textContent = Math.ceil((W.coreHp / W.coreMax) * 100) + '%'; $<HTMLElement>('.t0 .bar i', r).style.width = (W.coreHp / W.coreMax) * 100 + '%';
      $('.t1 b', r).textContent = W.state === 'break' ? '0' : String(W.left); $<HTMLElement>('.t1 .bar i', r).style.width = (W.state === 'break' ? 0 : (W.left / Math.max(1, W.total)) * 100) + '%';
    } else for (let t = 0; t < 2; t++) {
      $(`.t${t} b`, r).textContent = String(g.tickets[t]);
      $<HTMLElement>(`.t${t} .bar i`, r).style.width = (g.tickets[t] / g.opts.tickets) * 100 + '%';
    }
    g.points.forEach((s, i) => {
      const el = r.querySelectorAll<HTMLElement>('.pt')[i];
      const fill = el.querySelector('.fill') as SVGCircleElement;
      fill.style.strokeDashoffset = String(100 - Math.abs(s.ctl) * 100);
      fill.style.stroke = s.ctl > 0 ? TEAM_COLORS[0] : TEAM_COLORS[1];
      const cn = 'pt' + (s.owner === 0 ? ' own0' : s.owner === 1 ? ' own1' : '') + (s.contested ? ' cont' : '') + (g.mode === 'frontline' && g.locked(i) ? ' lock' : '') + (g.mode === 'waves' && i !== waveFlag() ? ' off' : '');
      if (el.className !== cn) el.className = cn;
    });
    // health / ammo
    const veh = p.vehicle;
    const hpPct = veh ? (veh.hp / veh.spec.hp) * 100 : (p.hp / maxHp(p)) * 100;
    // segmented armor: 10 cells, each fills its share
    r.querySelectorAll<HTMLElement>('.hp .segs u').forEach((u, i) => { u.style.width = Math.max(0, Math.min(1, hpPct / 10 - i)) * 100 + '%'; });
    $('.hp', r).classList.toggle('low', hpPct < 35);
    $('.hp .lbl span', r).textContent = veh ? veh.spec.name : 'ARMOR'; $('.hpn', r).textContent = String(Math.max(0, Math.ceil(veh ? hpPct : p.hp)));
    const up = $('.usep', r);
    const dr = g.fpv.drone;
    const dEmpty = dr.on && dr.ammo <= 0;
    const useTxt = dEmpty ? `OUT OF AMMO · ${input.touch ? 'tap the car button to detonate' : 'press F to detonate'} or fly into a target · ${Math.ceil(dr.t)} s` : dr.on ? `FPV DRONE · ${Math.ceil(dr.t)} s battery · ${input.touch ? 'tap the car button to detonate' : 'F detonate · W fast · S slow'}` : veh ? (input.touch ? '' : 'F  Exit vehicle') : g.nearVehicle ? (input.touch ? `Tap the car button to ${g.nearVehicle.driver ? 'take' : 'drive'} ${g.nearVehicle.spec.name}` : `F  ${g.nearVehicle.driver ? 'Take over' : 'Drive'} ${g.nearVehicle.spec.name}`) : '';
    up.textContent = useTxt; up.classList.toggle('show', !!useTxt && p.alive); up.classList.toggle('warn', dEmpty);
    document.body.classList.toggle('can-use', p.alive && (!!veh || !!g.nearVehicle || !!g.repairV || dr.on));
    if (veh) {
      $('.ammo .wn span', r).textContent = veh.spec.kind === 'mech' ? 'AUTOCANNON' : veh.spec.kind === 'heli' ? 'CHIN GUN' : veh.spec.kind === 'jet' ? 'NOSE GUNS' : veh.spec.kind === 'boat' ? 'BOW GUN' : veh.spec.shell ? 'MAIN CANNON' : 'TURRET GUN'; this.setIcon(veh.spec.kind === 'mech' ? 'mech' : veh.spec.kind === 'heli' ? 'heli' : veh.spec.kind === 'jet' ? 'jet' : veh.spec.kind === 'boat' ? 'boat' : veh.spec.kind === 'tank' ? 'tank' : 'buggy');
      $('.ammo .cnt b', r).textContent = veh.reloadT > 0 || (veh.spec.shell && veh.fireT > 0) ? '--' : veh.spec.shell ? 'READY' : String(veh.mag);
      $('.ammo .cnt span', r).textContent = veh.spec.shell ? '' : ` / ${veh.spec.mag}`;
      $('.ammo .rk', r).innerHTML = '';
    } else if (dr.on) {
      $('.ammo .wn span', r).textContent = 'FPV DRONE GUN'; this.setIcon('smg');
      $('.ammo .cnt b', r).textContent = dr.ammo > 0 ? String(dr.ammo) : 'EMPTY'; $('.ammo .cnt span', r).textContent = dr.ammo > 0 ? ' / 60' : '';
      $('.ammo', r).classList.toggle('lowres', dr.ammo < 15); $('.ammo .rk', r).innerHTML = '';
    } else {
    $('.ammo .wn span', r).textContent = p.weapon === 0 ? p.prim.name : p.gad.name; this.setIcon(p.weapon === 0 ? (ICON[p.prim.id] ? p.prim.id : kindOf(p.prim)) : p.gad.id);
    $('.ammo .cnt b', r).textContent = p.weapon === 0 ? (p.reloadT > 0 ? '--' : String(p.mag)) : String(p.rockets);
    $('.ammo .cnt span', r).textContent = p.weapon === 0 ? ` / ${g.reserve}` : ` / ${p.gad.count}`;
    $('.ammo', r).classList.toggle('lowres', p.weapon === 0 && g.reserve < p.prim.mag);
    $('.ammo .rk', r).innerHTML = Array.from({ length: p.gad.count }, (_, i) => `<i class="${i < p.rockets ? 'on' : ''}"></i>`).join('');
    }
    const onFoot = p.alive && !veh && p.weapon === 0;
    const st = g.sightType, ads = onFoot ? g.aimZoom : 0;
    const scoped = onFoot && (st === 'scope' || st === 'scope2') && ads > 0.8;
    const sc = $('.scope', r); sc.classList.toggle('show', scoped); sc.classList.toggle('dmr', st === 'scope2');
    const ret = $('.reticle', r); const gadAim = p.alive && !veh && p.weapon === 1 && g.aimZoom > 0.6; // rocket / grenade: own aiming reticle
    ret.className = gadAim ? 'reticle show ' + (p.gad.id === 'rocket' ? 'launcher' : 'lob') : 'reticle ' + st + (onFoot && !scoped && ads > 0.85 ? ' show' : '');
    // capture progress if standing in a point
    let inPt = -1;
    POINTS.forEach((pt, i) => { if (p.alive && Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) < pt.r) inPt = i; });
    const cr = $('.capring', r);
    const matters = inPt >= 0 && (g.points[inPt].contested || g.points[inPt].owner !== 0 || g.points[inPt].ctl < 0.999);
    if (matters) {
      const st2 = g.points[inPt], k = Math.abs(st2.ctl), fg = $<HTMLElement>('.capring .fg', r);
      cr.classList.add('show'); cr.classList.toggle('cont', st2.contested);
      fg.style.strokeDashoffset = String(100 - k * 100); fg.style.stroke = st2.ctl >= 0 ? TEAM_COLORS[0] : TEAM_COLORS[1];
      $('.capring .cl', r).textContent = st2.contested ? `${POINTS[inPt].name} CONTESTED` : st2.owner === 0 ? `${POINTS[inPt].name} SECURED` : `CAPTURING ${POINTS[inPt].name}`;
    } else cr.classList.remove('show');
    // compass: 120 degree window, point markers with distance
    { const cw = $<HTMLElement>('.compass', r).clientWidth || 1, FOV = (120 * Math.PI) / 180, yaw = g.camYaw, cam = g.camera.position;
      const place = (el: HTMLElement, bearing: number) => { let d = bearing - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; const x = (-d / FOV) * cw; el.style.transform = `translateX(${x}px)`; el.style.opacity = Math.abs(d) > FOV / 2 ? '0' : String(1 - Math.max(0, Math.abs(d) - FOV * 0.38) / (FOV * 0.12)); };
      r.querySelectorAll<HTMLElement>('.cticks span').forEach((el, i) => place(el, -(i * 15 * Math.PI) / 180));
      r.querySelectorAll<HTMLElement>('.cpt').forEach((el, i) => { const pt = POINTS[i], s2 = g.points[i]; place(el, Math.atan2(pt.x - cam.x, pt.z - cam.z)); el.className = 'cpt' + (s2.owner === 0 ? ' own0' : s2.owner === 1 ? ' own1' : '') + (s2.contested ? ' cont' : '') + (g.fronts[0].includes(i) ? ' front' : ''); (el.querySelector('em') as HTMLElement).textContent = Math.round(Math.hypot(pt.x - cam.x, pt.z - cam.z)) + 'm'; });
      $('.compass', r).classList.toggle('hide', !p.alive); }
    // match clock (counts down to the time limit) + current front
    { const mt = g.opts.long ? MATCH.long : MATCH.short, left = g.waves ? Math.ceil(g.waves.state === 'break' ? g.waves.breakT : g.time) : Math.max(0, Math.ceil((g.mode === 'frontline' ? FL_CAP : mt.cap) - g.time));
      const ck = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; const ce = $('.minfo .clk', r); if (ce.textContent !== ck) ce.textContent = ck;
      const ft = g.waves ? (g.waves.state === 'break' ? `NEXT WAVE ${g.waves.wave + 1} · SCRAP ${g.waves.scrap}` : `WAVE ${g.waves.wave} · ${g.waves.left} LEFT · SCRAP ${g.waves.scrap}`)
        : g.mode === 'frontline' ? `FRONTLINE: ${POINTS[g.fronts[0][0]].name}` : g.final ? `FINAL BATTLE: ${POINTS[g.finalPoint].name}` : 'FRONT: ' + g.fronts[0].map((i) => POINTS[i].name).join(' + ');
      const fe2 = $('.minfo .frt', r); if (fe2.textContent !== ft) fe2.textContent = ft;
      $('.minfo', r).classList.toggle('final', g.final); }
    // crosshair spread
    // the crosshair gap shows the real cone of the next shot (radians -> pixels at the current fov)
    const ph = innerHeight / 2 / Math.tan((g.camera.fov * Math.PI) / 360);
    const spread = Math.max(3, g.spreadNow() * ph * 1.15 + g.viewKick * 3);
    $<HTMLElement>('.cross', r).style.setProperty('--s', spread + 'px');
    $('.cross', r).style.display = p.alive && ads < 0.6 && !gadAim ? '' : 'none';
    const hm = $<HTMLElement>('.hitm', r); hm.style.opacity = String(Math.min(1, Math.max(g.hitMarker, g.killMark))); hm.classList.toggle('head', g.hitMarker > 1); hm.classList.toggle('kill', g.killMark > 0);
    $<HTMLElement>('.hurt', r).style.opacity = String(g.hurtFlash * (this.reduceMotion ? 0.35 : 0.8) + (p.alive && p.hp < 35 ? 0.35 : 0));
    const hd = $<HTMLElement>('.hdir', r); hd.style.opacity = String(g.hurtFlash); hd.style.transform = `translate(-50%,-50%) rotate(${-g.hurtDir}rad)`;
    // killfeed
    const fh = g.feed.map((f) => `<div class="${f.me ? 'me' : ''}"><b style="color:${TEAM_COLORS[f.kTeam]}">${f.killer}</b><svg viewBox="0 0 60 28" fill="currentColor">${ICON[f.w] ?? ICON.rifle}</svg><b style="color:${TEAM_COLORS[f.vTeam]}">${f.victim}</b></div>`).join('');
    const fe = $('.feed', r); if (fe.innerHTML !== fh) fe.innerHTML = fh;
    const ord = g.squadOrder === 'follow' ? 'FOLLOWING YOU' : g.squadOrder === 'hold' ? 'HOLDING POSITION' : `ATTACKING ${POINTS[g.squadPoint]?.name ?? ''}`;
    const sqHtml = `<div class="st">SQUAD <b>${ord}</b>${input.touch ? '' : ' <kbd>T</kbd>'}</div>` + g.squad.map((u) => `<span class="${u.alive ? '' : 'dead'}"><i style="width:${u.alive ? (u.vehicle ? 100 : Math.max(0, u.hp)) : 0}%"></i>${u.name}</span>`).join('');
    const sq = $('.sq', r); if (sq.innerHTML !== sqHtml) sq.innerHTML = sqHtml;
    this.drawMini(); this.updatePops(dt);
    // events
    for (const e of g.events.splice(0)) {
      if (e.type === 'captured') this.toast(e.data.team === 0 ? `POINT ${e.data.point} CAPTURED` : `POINT ${e.data.point} LOST`, TEAM_COLORS[e.data.team]);
      if (e.type === 'neutral' && e.data.team === 0) this.toast(`POINT ${e.data.point} IS BEING TAKEN`, TEAM_COLORS[1]);
      if (e.type === 'kill') this.toast(`DESTROYED ${String(e.data).toUpperCase()}`, '', true);
      if (e.type === 'order') this.toast(e.data, '', true);
      if (e.type === 'vkill') this.toast(`ENEMY ${e.data} DESTROYED`, '#ffcf6a', true);
      if (e.type === 'dmg') this.dmgPop(e.data.p, e.data.n, e.data.head);
      if (e.type === 'xp') {
        this.xpPop(e.data.n, e.data.label);
        const before = rankOf(this.baseXp + g.stats.xp - e.data.n), after = rankOf(this.baseXp + g.stats.xp);
        if (after > before) { const un = unlocksAt(after).map((u) => u.name).join(' · '); this.banner('PROMOTED', `Rank ${after + 1} · ${RANKS[after]}${un ? ' — UNLOCKED: ' + un : ''}`, '#ffcf6a'); }
      }
      if (e.type === 'streak') this.banner(`${e.data} KILL STREAK`, e.data >= 8 ? 'Unstoppable' : e.data >= 5 ? 'Rampage' : 'On a roll', '#ffcf6a');
      if (e.type === 'final') this.banner('FINAL BATTLE', `All forces converge on ${e.data}. Bleed doubled, faster respawns.`, '#ff5a3a');
      if (e.type === 'laststand') this.banner('LAST STAND', e.data === 0 ? 'Tide Corps is almost out. Hold the line!' : 'Ember Legion is breaking. Finish them!', e.data === 0 ? '#ff5a3a' : TEAM_COLORS[0]);
      if (e.type === 'radio') this.radioMsg(e.data.name, e.data.text);
      if (e.type === 'streakReady') this.banner(e.data + ' READY', input.touch ? 'Tap the star button to call it in' : 'Press Z to call it in', '#ffcf6a');
      if (e.type === 'enemyStreak') this.banner('WARNING', `Enemy ${e.data.toLowerCase()} incoming!`, '#ff5a3a');
      if (e.type === 'wave') this.banner(`WAVE ${e.data}`, e.data % 5 === 0 ? 'Boss wave! A mech is coming.' : 'Defend the core!', '#ff5a3a');
      if (e.type === 'waveClear') this.banner(`WAVE ${e.data} CLEARED`, 'Spend your scrap before the next wave', '#9fe07a');
      if (e.type === 'flmove') this.toast(`FRONTLINE MOVES TO ${e.data.point}`, TEAM_COLORS[e.data.team]);
      if (e.type === 'supply') this.toast('SUPPLIES  +ARMOR  +AMMO', '#9fe07a', true);
      if (e.type === 'died' || e.type === 'over' || e.type === 'laststand' || e.type === 'final' || e.type === 'pickstrike' || e.type === 'waveClear' || e.type === 'shopClose') this.onEvent?.(e);
    }
    // killcam card: who got you and how much armor they have left
    const kc = $('.killcam', r), kl = g.killer;
    const showKc = !p.alive && !!kl && g.killcamT < 3.2;
    kc.classList.toggle('show', showKc);
    if (showKc && kl) {
      $('.kn', kc).textContent = kl.name; $<HTMLElement>('.kn', kc).style.color = TEAM_COLORS[kl.team];
      const khp = kl.vehicle ? (kl.vehicle.hp / kl.vehicle.spec.hp) * 100 : kl.hp;
      $<HTMLElement>('.kh i', kc).style.width = Math.max(0, khp) + '%';
      $('.kw', kc).textContent = (kl.vehicle ? kl.vehicle.spec.name : kl.prim.name) + ` · ${Math.max(0, Math.round(khp))}% armor`;
    }
    // dash charge
    const dsh = $<HTMLElement>('.dash', r); dsh.style.display = p.alive && !p.vehicle && !input.touch ? '' : 'none';
    $<HTMLElement>('.dash i', r).style.width = (1 - g.dashCd / 4) * 100 + '%'; dsh.classList.toggle('ready', g.dashCd <= 0);
    // class ability meter
    { const ab = $<HTMLElement>('.abil', r), k = kitById(p.kit); ab.style.display = p.alive && !p.vehicle && !dr.on ? '' : 'none';
      const jet = p.kit === 'assault';
      const lbl = jet ? (p.jetOn ? 'JETPACK' : p.fuel < 0.999 ? 'JETPACK REFUELING' : input.touch ? 'JETPACK: HOLD JUMP' : 'JETPACK: HOLD SPACE') : p.shieldT > 0 ? `SHIELD ${Math.ceil(p.shieldT)}s` : g.repairV ? (input.touch ? 'HOLD CAR BUTTON: REPAIR' : 'HOLD F: REPAIR') : p.abilCd > 0 ? `${k.abil} ${Math.ceil(p.abilCd)}s` : k.abil;
      const an = $('.an', ab); if (an.textContent !== lbl) an.textContent = lbl;
      const fr = Math.max(0, Math.min(1, jet ? p.fuel : 1 - p.abilCd / k.cd));
      $<HTMLElement>('.ab i', ab).style.width = fr * 100 + '%'; ab.classList.toggle('ready', jet ? p.fuel > 0.45 : p.abilCd <= 0);
      ($('.rf', ab) as unknown as SVGElement).style.strokeDashoffset = String(100 - fr * 100);
      const ai = $('.ai', ab), short = k.abil.split(' ').pop()!; if (ai.textContent !== short) ai.textContent = short; }
    // kill streaks: earned rewards (Z) + progress to the next one; mech pilot info
    { const ks = $<HTMLElement>('.ks', r), st = g.streaks, m = st.mechOf(p.vehicle);
      let h = '';
      if (m) h = `<div class="mk"><b>TITAN MECH ${Math.ceil(m.t)}s</b><span class="${m.salvoCd > 0 ? '' : 'rdy'}">${input.touch ? 'ABILITY' : '<kbd>X</kbd>'} ROCKETS ${m.salvoCd > 0 ? Math.ceil(m.salvoCd) + 's' : ''}</span><span class="${m.stompCd > 0 ? '' : 'rdy'}">${input.touch ? 'JUMP' : '<kbd>Space</kbd>'} STOMP ${m.stompCd > 0 ? Math.ceil(m.stompCd) + 's' : ''}</span></div>`;
      else if (p.vehicle?.spec.kind === 'heli') { const v = p.vehicle, rc = v.hrocketT ?? 0;
        h = `<div class="mk"><b>HORNET GUNSHIP</b><span class="${rc > 0 ? '' : 'rdy'}">${input.touch ? 'ABILITY' : '<kbd>X</kbd>'} ROCKETS</span><span>${input.touch ? 'JUMP / CROUCH' : '<kbd>W</kbd><kbd>S</kbd>'} ALTITUDE</span><span>${input.touch ? 'STICK' : '<kbd>A</kbd><kbd>D</kbd>'} STRAFE</span></div>`; }
      else if (p.vehicle?.spec.kind === 'jet') { const v = p.vehicle, bc = v.bombT ?? 0;
        h = `<div class="mk"><b>ARROW JET${v.air ? '' : ' · W TO TAKE OFF'}</b><span class="${bc > 0 || !v.air ? '' : 'rdy'}">${input.touch ? 'ABILITY' : '<kbd>X</kbd>'} BOMB</span><span>${input.touch ? 'STICK' : '<kbd>W</kbd><kbd>S</kbd>'} THROTTLE</span><span>${input.touch ? 'DRAG' : 'MOUSE'} STEER</span></div>`; }
      else if (p.alive) {
        const nx = STREAKS.find((q) => q.kills > p.ks);
        const top = st.avail.length ? streakById(st.avail[st.avail.length - 1]) : null;
        const prev = [...STREAKS].reverse().find((q) => q.kills <= p.ks)?.kills ?? 0, prog = top ? 100 : nx ? Math.round(((p.ks - prev) / Math.max(1, nx.kills - prev)) * 100) : 100;
        h = `<div class="kbtn${top && !(top.id === 'spy' && st.spyWait(p.team) > 0) ? ' rdy' : ''}">${RING_HTML.replace('pathLength="100"/>', `pathLength="100" style="stroke-dashoffset:${100 - prog}"/>`)}<b>${top ? top.name.split(' ').pop() : nx ? nx.kills - p.ks : ''}</b><small>${top ? (top.id === 'spy' && st.spyWait(p.team) > 0 ? Math.ceil(st.spyWait(p.team)) + 's' : st.avail.length > 1 ? '+' + (st.avail.length - 1) : 'READY') : 'KILLS'}</small>${input.touch ? '' : '<kbd>Z</kbd>'}</div>`
          + (top ? `<div class="kr">${input.touch ? '' : '<kbd>Z</kbd>'}<b>${top.name}</b>${st.avail.length > 1 ? `<em>+${st.avail.length - 1}</em>` : ''}</div>` : '')
          + (nx ? `<div class="kn">${STREAKS.map((q) => `<i class="${p.ks >= q.kills ? 'on' : ''}">${q.kills}</i>`).join('')}<span>${nx.kills - p.ks} kill${nx.kills - p.ks > 1 ? 's' : ''} to ${nx.name}</span></div>` : '');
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
  /** big centre banner (kill streaks, last stand, rank up) */
  banner(title: string, sub: string, color: string) {
    const b = $('.big-banner', this.root); $('.bt', b).textContent = title; $('.bs', b).textContent = sub;
    b.style.setProperty('--bc', color); b.classList.remove('show'); void (b as HTMLElement).offsetWidth; b.classList.add('show');
  }
  radioLog: { el: HTMLElement; t: number }[] = [];
  radioMsg(name: string, text: string) {
    const el = document.createElement('div'); el.innerHTML = `<b>${name}</b> ${text}`; $('.radio', this.root).appendChild(el);
    this.radioLog.push({ el, t: 0 }); if (this.radioLog.length > 4) this.radioLog.shift()!.el.remove();
  }
  updateRadio(dt: number) {
    for (let i = this.radioLog.length - 1; i >= 0; i--) { const o = this.radioLog[i]; o.t += dt; if (o.t > 7) { o.el.remove(); this.radioLog.splice(i, 1); } else o.el.style.opacity = String(o.t > 6 ? 7 - o.t : 1); }
  }
  pops: { el: HTMLElement; p: THREE.Vector3; t: number; dx: number }[] = [];
  /** floating damage number at a world position */
  dmgPop(p: THREE.Vector3, n: number, head: boolean) {
    const el = document.createElement('div'); el.className = 'dmgn' + (head ? ' head' : ''); el.textContent = String(n);
    $('.pops', this.root).appendChild(el); this.pops.push({ el, p, t: 0, dx: (Math.random() - 0.5) * 30 });
    if (this.pops.length > 14) { const o = this.pops.shift()!; o.el.remove(); }
  }
  /** "+100 KILL" style XP popup under the crosshair */
  xpPop(n: number, label: string) {
    const el = document.createElement('div'); el.className = 'xpp'; el.innerHTML = `<b>+${n}</b> ${label}`;
    const box = $('.xpf', this.root); box.prepend(el); while (box.children.length > 4) box.lastElementChild!.remove();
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
    const N = 150, px = W / N, s = W / (MAP * 2);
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
    for (const q of solids) { if (q.hx * q.hz < 0.5 || Math.max(q.hx, q.hz) < 1) continue; c.save(); c.translate(W / 2 - q.x * s, W / 2 - q.z * s); c.rotate(-Math.atan2(q.s, q.c)); c.fillStyle = q.hx * q.hz > 20 ? 'rgba(58,50,46,.85)' : 'rgba(70,60,54,.8)'; c.fillRect(-q.hx * s, -q.hz * s, q.hx * 2 * s, q.hz * 2 * s); c.restore(); }
    c.fillStyle = 'rgba(24,20,28,.12)'; c.fillRect(0, 0, W, W);
    return cv;
  }

  drawMini() {
    const g = this.g, c = this.mm, W = 300;
    const s = W / (MAP * 2);
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.clip();
    if (!this.terrainImg) this.terrainImg = this.renderTerrain(W);
    c.globalAlpha = 0.88; c.drawImage(this.terrainImg, 0, 0); c.globalAlpha = 1;
    // map is drawn north-up with the player's team at the bottom
    const tx = (x: number) => W / 2 - x * s, tz = (z: number) => W / 2 + z * s;
    // pulsing ring on the current front(s)
    const pulse = (performance.now() / 1000) % 1.2 / 1.2;
    for (const i of g.fronts[0]) { const p = POINTS[i]; c.strokeStyle = `rgba(255,120,70,${1 - pulse})`; c.lineWidth = 4; c.beginPath(); c.arc(tx(p.x), tz(-p.z), 18 + pulse * 22, 0, Math.PI * 2); c.stroke(); }
    POINTS.forEach((p, i) => {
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
        if (!g.player.alive || u.pos.distanceTo(g.player.pos) > 45) continue;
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
    const p = g.player;
    if (p.alive) {
      c.save(); c.translate(tx(p.pos.x), tz(-p.pos.z)); c.rotate(-g.camYaw);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill();
      c.restore();
    }
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.stroke();
  }
}
