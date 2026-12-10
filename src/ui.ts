import { Game } from './game';
import { POINTS, MAP } from './terrain';
import { TEAM_COLORS, TEAM_NAMES } from './robot';
import { input } from './input';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;

export const RANKS = ['Recruit', 'Private', 'Corporal', 'Sergeant', 'Lieutenant', 'Captain', 'Major', 'Colonel', 'Commander', 'Warlord'];
export const rankXp = (i: number) => Math.round(400 * i * (1 + i * 0.35));
export function rankOf(xp: number) { let i = 0; while (i < RANKS.length - 1 && xp >= rankXp(i + 1)) i++; return i; }

export class HUD {
  root: HTMLElement;
  g!: Game;
  mm: CanvasRenderingContext2D;
  toastT = 0;
  hintT = 0;
  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
    <div class="hud">
      <div class="top">
        <div class="tk t0"><span class="tn">${TEAM_NAMES[0]}</span><div class="bar"><i></i></div><b>0</b></div>
        <div class="pts">${POINTS.map((p) => `<div class="pt" data-p="${p.name}"><svg viewBox="0 0 40 40"><circle class="bg" cx="20" cy="20" r="16"/><circle class="fill" cx="20" cy="20" r="16" pathLength="100"/></svg><span>${p.name}</span></div>`).join('')}</div>
        <div class="tk t1"><b>0</b><div class="bar"><i></i></div><span class="tn">${TEAM_NAMES[1]}</span></div>
      </div>
      <canvas class="mini" width="300" height="300"></canvas>
      <div class="feed"></div>
      <div class="toast"></div>
      <div class="scope"><i></i></div>
      <div class="cross"><i></i><i></i><i></i><i></i></div>
      <div class="hitm"></div>
      <div class="hurt"></div><div class="hdir"><i></i></div>
      <div class="hp"><div class="lbl">ARMOR</div><div class="bar"><i></i></div></div>
      <div class="ammo"><div class="wn"></div><div class="cnt"><b></b><span></span></div><div class="rk"></div></div>
      <div class="cap"><div class="ct"></div><div class="bar"><i></i></div></div>
      <div class="hint">
        <div class="row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</div>
        <div class="row"><span class="mouse"></span> Look &nbsp;<b>Click</b> Fire &nbsp;<b>Right</b>/<kbd>Q</kbd> Aim</div>
        <div class="row"><kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>R</kbd> Reload <kbd>E</kbd> Gadget</div>
        <div class="goal">Capture the flags. Hold more of them to drain the enemy's tickets.</div>
      </div>
      <div class="hintm"><div class="goal">Capture the flags. Hold more of them to drain the enemy's tickets.</div></div>
    </div>`;
    this.mm = $<HTMLCanvasElement>('.mini', root).getContext('2d')!;
  }

  toast(text: string, color = '#fff') {
    const t = $('.toast', this.root); t.textContent = text; t.style.color = color; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  }

  update(dt: number) {
    const g = this.g, r = this.root, p = g.player;
    for (let t = 0; t < 2; t++) {
      $(`.t${t} b`, r).textContent = String(g.tickets[t]);
      $<HTMLElement>(`.t${t} .bar i`, r).style.width = (g.tickets[t] / 220) * 100 + '%';
    }
    g.points.forEach((s, i) => {
      const el = r.querySelectorAll<HTMLElement>('.pt')[i];
      const fill = el.querySelector('.fill') as SVGCircleElement;
      fill.style.strokeDashoffset = String(100 - Math.abs(s.ctl) * 100);
      fill.style.stroke = s.ctl > 0 ? TEAM_COLORS[0] : TEAM_COLORS[1];
      el.className = 'pt' + (s.owner === 0 ? ' own0' : s.owner === 1 ? ' own1' : '') + (s.contested ? ' cont' : '');
    });
    // health / ammo
    $<HTMLElement>('.hp .bar i', r).style.width = Math.max(0, p.hp) + '%';
    $('.hp', r).classList.toggle('low', p.hp < 35);
    $('.ammo .wn', r).textContent = p.weapon === 0 ? p.prim.name : p.gad.name;
    $('.ammo .cnt b', r).textContent = p.weapon === 0 ? (p.reloadT > 0 ? '--' : String(p.mag)) : String(p.rockets);
    $('.ammo .cnt span', r).textContent = p.weapon === 0 ? ` / ${p.prim.mag}` : ` / ${p.gad.count}`;
    $('.ammo .rk', r).innerHTML = Array.from({ length: p.gad.count }, (_, i) => `<i class="${i < p.rockets ? 'on' : ''}"></i>`).join('');
    const scoped = p.alive && p.weapon === 0 && p.prim.id === 'rail' && g.aimZoom > 0.75;
    $('.scope', r).classList.toggle('show', scoped);
    // capture progress if standing in a point
    let inPt = -1;
    POINTS.forEach((pt, i) => { if (p.alive && Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) < pt.r) inPt = i; });
    const cap = $('.cap', r);
    if (inPt >= 0) {
      const s = g.points[inPt];
      cap.classList.add('show');
      $('.cap .ct', r).textContent = s.contested ? `POINT ${POINTS[inPt].name}: CONTESTED` : s.owner === 0 ? `POINT ${POINTS[inPt].name}: SECURED` : `CAPTURING ${POINTS[inPt].name}`;
      const bi = $<HTMLElement>('.cap .bar i', r);
      bi.style.width = ((s.ctl + 1) / 2) * 100 + '%';
    } else cap.classList.remove('show');
    // crosshair spread
    const spread = (p.prim.id === 'scatter' ? 26 : p.prim.id === 'smg' ? 12 : 8) + p.moveAmt * 8 + g.recoil * 10 - g.aimZoom * 5;
    $<HTMLElement>('.cross', r).style.setProperty('--s', spread + 'px');
    $('.cross', r).style.display = p.alive && !scoped ? '' : 'none';
    const hm = $<HTMLElement>('.hitm', r); hm.style.opacity = String(Math.min(1, g.hitMarker)); hm.classList.toggle('head', g.hitMarker > 1);
    $<HTMLElement>('.hurt', r).style.opacity = String(g.hurtFlash * 0.8 + (p.alive && p.hp < 35 ? 0.35 : 0));
    const hd = $<HTMLElement>('.hdir', r); hd.style.opacity = String(g.hurtFlash); hd.style.transform = `translate(-50%,-50%) rotate(${-g.hurtDir}rad)`;
    // killfeed
    $('.feed', r).innerHTML = g.feed.map((f) => `<div><b style="color:${TEAM_COLORS[f.kTeam]}">${f.killer}</b><i class="${f.rocket ? 'rkt' : 'gun'}"></i><b style="color:${TEAM_COLORS[f.vTeam]}">${f.victim}</b></div>`).join('');
    this.drawMini();
    // events
    for (const e of g.events.splice(0)) {
      if (e.type === 'captured') this.toast(e.data.team === 0 ? `POINT ${e.data.point} CAPTURED` : `POINT ${e.data.point} LOST`, TEAM_COLORS[e.data.team]);
      if (e.type === 'neutral' && e.data.team === 0) this.toast(`POINT ${e.data.point} IS BEING TAKEN`, TEAM_COLORS[1]);
      if (e.type === 'kill') this.toast(`DESTROYED ${String(e.data).toUpperCase()}`, '#fff');
      if (e.type === 'died' || e.type === 'over') this.onEvent?.(e);
    }
    const hint = $('.hint', r), hm2 = $('.hintm', r);
    this.hintT -= dt;
    hint.classList.toggle('show', this.hintT > 0 && !input.touch); hm2.classList.toggle('show', this.hintT > 0 && input.touch);
  }
  onEvent?: (e: { type: string; data?: any }) => void;

  drawMini() {
    const g = this.g, c = this.mm, W = 300;
    const s = W / (MAP * 2);
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2); c.clip();
    c.fillStyle = 'rgba(30,22,26,.55)'; c.fillRect(0, 0, W, W);
    // map is drawn north-up with the player's team at the bottom
    const tx = (x: number) => W / 2 - x * s, tz = (z: number) => W / 2 + z * s;
    // island silhouette
    c.fillStyle = 'rgba(227,183,124,.35)'; c.beginPath(); c.arc(W / 2, W / 2, MAP * 0.9 * s, 0, Math.PI * 2); c.fill();
    POINTS.forEach((p, i) => {
      const st = g.points[i];
      c.fillStyle = st.owner === 0 ? TEAM_COLORS[0] : st.owner === 1 ? TEAM_COLORS[1] : '#e8e2d4';
      c.beginPath(); c.arc(tx(p.x), tz(-p.z), 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#141018'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(p.name, tx(p.x), tz(-p.z) + 1);
    });
    for (const u of g.units) {
      if (!u.alive || u.isPlayer) continue;
      if (u.team === 1) { // enemies only show when close to you or fighting
        if (!g.player.alive || u.pos.distanceTo(g.player.pos) > 45) continue;
      }
      c.fillStyle = TEAM_COLORS[u.team];
      c.beginPath(); c.arc(tx(u.pos.x), tz(-u.pos.z), 4, 0, Math.PI * 2); c.fill();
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
