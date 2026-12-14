// First-battle tutorial: one small coach card at the top, never pauses the game. Each step clears itself as soon as the
// player does it (or after a few seconds for the info steps), and it can be skipped. Runs once per save (save.tut).
// After that, the first battle of every session only shows a small "Press H for help" chip for a few seconds.
import type { Game } from './game';
import { POINTS } from './terrain';

interface Step { id: string; title: (t: boolean) => string; text: (t: boolean, g: Game) => string; done: (s: TutState, g: Game) => boolean; minT?: number; maxT?: number }
interface TutState { t: number; moved: number; shots0: number; caps0: number; abil: boolean; start: { x: number; z: number } }

const STEPS: Step[] = [
  { id: 'move', title: () => 'MOVE', text: (t) => t ? 'Left stick to run, drag on the right side to look around.' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to run, move the mouse to look around.', done: (s) => s.moved > 8, maxT: 14 },
  { id: 'shoot', title: () => 'SHOOT', text: (t) => t ? 'Tap FIRE to shoot, AIM to look down the sight.' : '<b>Click</b> to shoot. Hold <b>right click</b> or <kbd>Q</kbd> to aim down the sight.', done: (s, g) => g.stats.shots > s.shots0, maxT: 14 },
  { id: 'flag', title: () => 'CAPTURE A FLAG', text: (_t, g) => `Run to flag <b>${POINTS[g.fronts[0][0]]?.name ?? 'C'}</b> (marked on the compass) and stand in the ring. More flags = enemy tickets drain faster.`, done: (s, g) => g.stats.caps > s.caps0 || inRing(g), minT: 2, maxT: 30 },
  { id: 'abil', title: () => 'CLASS ABILITY', text: (t) => t ? 'Tap the round ABILITY button. Every class has its own trick.' : 'Press <kbd>X</kbd> for your class ability. Every class has its own trick.', done: (s) => s.abil, maxT: 14 },
  { id: 'veh', title: () => 'VEHICLES', text: (t) => `Tanks, buggies, a helicopter, a jet and a boat wait at your base. Walk up and ${t ? 'tap the vehicle button' : 'press <kbd>F</kbd>'} to drive.`, done: () => false, maxT: 7 },
  { id: 'help', title: () => 'YOU ARE READY', text: (t) => t ? 'Win by holding more flags. Good luck, soldier!' : 'Press <kbd>H</kbd> any time to see all controls. Good luck, soldier!', done: () => false, maxT: 5 },
];
function inRing(g: Game) { const p = g.player.pos; return POINTS.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r); }

export class Tutorial {
  el: HTMLDivElement; chip: HTMLDivElement;
  private i = -1; private s: TutState = { t: 0, moved: 0, shots0: 0, caps0: 0, abil: false, start: { x: 0, z: 0 } };
  private chipT = 0; private last = { x: 0, z: 0 };
  onDone?: () => void;
  constructor(root: HTMLElement, private touch: boolean) {
    this.el = document.createElement('div'); this.el.className = 'tut'; root.appendChild(this.el);
    this.chip = document.createElement('div'); this.chip.className = 'helpchip'; this.chip.innerHTML = touch ? 'Tap <b>?</b> in the pause menu for help' : 'Press <kbd>H</kbd> for help'; root.appendChild(this.chip);
    addEventListener('keydown', (e) => { if (e.code === 'KeyX') this.s.abil = true; });
    addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement)?.closest?.('.abil, .t-abil')) this.s.abil = true; }, true);
  }
  get active() { return this.i >= 0; }
  /** start of a battle: tutorial on the very first battle, else the help chip on the first battle of the session */
  begin(firstEver: boolean, firstThisSession: boolean, g: Game) {
    if (firstEver) { this.i = 0; this.enter(g); }
    else if (firstThisSession && !this.touch) this.chipT = 7;
  }
  skip() { if (this.i < 0) return; this.i = -1; this.el.classList.remove('show'); this.onDone?.(); }
  private enter(g: Game) {
    const st = STEPS[this.i]; this.s.t = 0; this.s.moved = 0; this.s.shots0 = g.stats.shots; this.s.caps0 = g.stats.caps; this.s.abil = false;
    this.last = { x: g.player.pos.x, z: g.player.pos.z };
    this.el.innerHTML = `<div class="tn">${this.i + 1} / ${STEPS.length}</div><b>${st.title(this.touch)}</b><p>${st.text(this.touch, g)}</p><button class="tskip">Skip tutorial</button>`;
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
