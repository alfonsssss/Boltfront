import { sfx } from '../audio';
import { ICON } from './common';
import type { MenuCtx } from './ctx';

/** One menu screen: its HTML and the event wiring. Screens without a title have no header (home, pause). */
export interface Screen {
  id: string;
  title?: string;
  cls?: string;
  /** right side of the header (step counter, buttons) */
  extra?: () => string;
  html(): string;
  bind?(el: HTMLElement, r: Router): void;
}

/**
 * Tiny screen stack for the menu: go() pushes a screen, back() pops it (the "Back" button and the
 * Backspace key, never Escape), with a ~200 ms fade + slide. One modal (settings) can sit on top.
 */
export class Router {
  stack: Screen[] = [];
  root: HTMLElement | null = null;
  private modalEl: HTMLElement | null = null;
  private onModalClose: (() => void) | null = null;
  constructor(private ctx: MenuCtx) {
    addEventListener('keydown', (e) => {
      if (!this.root || e.code !== 'Backspace' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && ((t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text') || t.isContentEditable)) return;
      e.preventDefault(); this.back();
    });
  }
  get active() { return !!this.root; }
  get current() { return this.stack[this.stack.length - 1]; }
  /** take over the overlay with a root screen (home, pause) */
  open(s: Screen, cls = '') {
    const o = this.ctx.overlay;
    o.innerHTML = `<div class="menu ${cls}"><div class="mstage"></div></div>`;
    o.classList.add('show', 'has-menu');
    this.root = o.firstElementChild as HTMLElement; this.modalEl = null; this.onModalClose = null;
    this.stack = [s]; this.mount(s, 0);
  }
  go(s: Screen) { if (!this.root) return; sfx.click(); this.stack.push(s); this.mount(s, 1); }
  back(): boolean {
    if (!this.root) return false;
    if (this.modalEl) { this.closeModal(); return true; }
    if (this.stack.length < 2) return false;
    sfx.click(); this.stack.pop(); this.mount(this.current, -1); return true;
  }
  /** straight back to the root screen */
  home() { if (!this.root || this.stack.length < 2) return; sfx.click(); this.stack.length = 1; this.mount(this.current, -1); }
  /** draw the current screen again in place (no transition) */
  refresh() { if (this.root && this.current) this.mount(this.current, 0); }
  /** the overlay was taken over by something else (battle, death or victory screen) */
  close() { this.ctx.overlay.classList.remove('has-menu'); this.root = null; this.modalEl = null; this.onModalClose = null; this.stack = []; }

  modal(html: string, bind: (el: HTMLElement) => void, onClose?: () => void) {
    if (!this.root) return;
    this.closeModal(true);
    const m = document.createElement('div'); m.className = 'mmodal';
    m.innerHTML = `<div class="mdialog" role="dialog" aria-modal="true">${html}</div>`;
    this.root.appendChild(m); this.modalEl = m; this.onModalClose = onClose ?? null;
    m.addEventListener('click', (e) => { if (e.target === m) this.closeModal(); });
    m.querySelectorAll('.mclose').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.closeModal(); }));
    bind(m);
    if (!document.body.classList.contains('rm')) { m.classList.add('from'); void m.offsetWidth; m.classList.remove('from'); }
  }
  closeModal(silent = false) {
    if (!this.modalEl) return;
    this.modalEl.remove(); this.modalEl = null;
    const f = this.onModalClose; this.onModalClose = null;
    if (!silent) sfx.click(); f?.();
  }

  private header(s: Screen) {
    return `<header class="mhead"><button class="mback">${ICON.back}<span>Back</span></button><h2>${s.title}</h2><div class="mhx">${s.extra?.() ?? ''}</div></header>`;
  }
  private mount(s: Screen, dir: number) {
    const stage = this.root!.querySelector('.mstage')!;
    const old = [...stage.children].filter((c) => !c.classList.contains('out'));
    const el = document.createElement('section');
    el.className = `mscreen ${s.cls ?? ''}`; el.dataset.screen = s.id;
    el.innerHTML = (s.title ? this.header(s) : '') + `<div class="mbody">${s.html()}</div>`;
    const anim = dir !== 0 && !document.body.classList.contains('rm');
    if (anim) el.classList.add(dir > 0 ? 'from-r' : 'from-l');
    stage.appendChild(el); this.root!.classList.toggle('deep', !!s.title); // the plate behind lists is darker than on home and pause
    for (const o of old) {
      if (anim) { o.classList.add('out', dir > 0 ? 'to-l' : 'to-r'); setTimeout(() => o.remove(), 230); } else o.remove();
    }
    if (anim) { void el.offsetWidth; el.classList.remove('from-r', 'from-l'); }
    el.querySelector('.mback')?.addEventListener('click', (e) => { e.stopPropagation(); this.back(); });
    s.bind?.(el, this);
  }
}
