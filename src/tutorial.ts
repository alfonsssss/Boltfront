// First-battle tutorial: one line of text at the bottom, one tip at a time, never pauses the game. Each step clears itself as soon as the
// player does it (or after a few seconds for the info steps), and it can be skipped. Runs once per save (save.tut).
// After that, the first battle of every session only shows a small "H shows all keys" line for a few seconds.
import type { Game } from './game';
import { POINTS } from './terrain';

interface Step { id: string; text: (t: boolean, g: Game) => string; done: (s: TutState, g: Game) => boolean; minT?: number; maxT?: number }
interface TutState { t: number; moved: number; shots0: number; caps0: number; abil: boolean; start: { x: number; z: number } }

const STEPS: Step[] = [
  { id: 'move', text: (t) => t ? '<b>Left thumb</b> to run, <b>right thumb</b> to look around' : '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> to run, mouse to look around', done: (s) => s.moved > 8, maxT: 12 },
  { id: 'shoot', text: (t) => t ? 'Hold the big button to <b>fire</b>, the one above it to <b>aim</b>' : '<b>Click</b> to fire, hold <b>right click</b> or <kbd>Q</kbd> to aim', done: (s, g) => g.stats.shots > s.shots0, maxT: 14 },
  { id: 'flag', text: (_t, g) => g.mission ? 'The guards hold their rooms. Look for their feet and shoot <b>through thin walls</b>' : `Stand by <b>flag ${POINTS[g.fronts[0][0]]?.name ?? 'C'}</b> to take it. Holding more flags than the enemy wins the battle`, done: (s, g) => !g.mission && (g.stats.caps > s.caps0 || inRing(g)), minT: 3, maxT: 30 },
  { id: 'abil', text: (t) => t ? 'The <b>bolt button</b> uses your special equipment' : '<kbd>X</kbd> uses your special equipment, <kbd>H</kbd> shows all keys', done: (s) => s.abil, maxT: 10 },
];
function inRing(g: Game) { const p = g.player.pos; return POINTS.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r); }

export class Tutorial {
  el: HTMLDivElement; chip: HTMLDivElement;
  private i = -1; private s: TutState = { t: 0, moved: 0, shots0: 0, caps0: 0, abil: false, start: { x: 0, z: 0 } };
  private chipT = 0; private last = { x: 0, z: 0 };
  onDone?: () => void;
  constructor(root: HTMLElement, private touch: boolean) {
    this.el = document.createElement('div'); this.el.className = 'tut'; root.appendChild(this.el);
    this.chip = document.createElement('div'); this.chip.className = 'helpchip'; this.chip.innerHTML = '<kbd>H</kbd> shows all keys'; root.appendChild(this.chip);
    addEventListener('keydown', (e) => { if (e.code === 'KeyX') this.s.abil = true; });
    addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement)?.closest?.('.abil, .abilb')) this.s.abil = true; }, true);
  }
  get active() { return this.i >= 0; }
  /** start of a battle: tutorial on the very first battle, else the help chip on the first battle of the session */
  begin(firstEver: boolean, firstThisSession: boolean, g: Game) {
    if (firstEver) { this.i = 0; this.enter(g); }
    else if (firstThisSession && !this.touch) this.chipT = 7;
  }
  skip() { if (this.i < 0) return; this.i = -1; this.el.classList.remove('show'); this.onDone?.(); }
  /** the battle is over: hide the tips without counting them as read */
  stop() { this.i = -1; this.chipT = 0; this.el.classList.remove('show'); this.chip.classList.remove('show'); }
  private enter(g: Game) {
    const st = STEPS[this.i]; this.s.t = 0; this.s.moved = 0; this.s.shots0 = g.stats.shots; this.s.caps0 = g.stats.caps; this.s.abil = false;
    this.last = { x: g.player.pos.x, z: g.player.pos.z };
    this.el.innerHTML = `${st.text(this.touch, g)}<button class="tskip">Skip tips</button>`;
    this.el.querySelector('.tskip')!.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });
    this.el.classList.remove('show'); void this.el.offsetWidth; this.el.classList.add('show');
  }
  update(dt: number, g: Game, playing: boolean) {
    this.chipT -= dt; this.chip.classList.toggle('show', this.chipT > 0 && playing);
    if (this.i < 0) return;
    this.el.classList.toggle('hidden', !playing || !g.player.alive);
    if (!playing || !g.player.alive) return;
    const p = g.player.pos; this.s.moved += Math.hypot(p.x - this.last.x, p.z - this.last.z); this.last = { x: p.x, z: p.z };
    this.s.t += dt;
    const st = STEPS[this.i];
    if (this.s.t > 0.8 && ((this.s.t > (st.minT ?? 0) && st.done(this.s, g)) || this.s.t > (st.maxT ?? 99))) {
      this.i++;
      if (this.i >= STEPS.length) { this.i = -1; this.el.classList.remove('show'); this.onDone?.(); return; }
      this.enter(g);
    }
  }
}
