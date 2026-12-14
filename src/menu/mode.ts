import type { GameMode } from '../game';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, MODES, MODE_ART } from './common';

/** Play flow, step 1: three big mode cards. Picking one saves it and moves on to the map. */
export function modeScreen(n: Nav): Screen {
  const { ctx } = n;
  return {
    id: 'mode', title: 'GAME MODE', cls: 'mode',
    extra: () => '<span class="mstep">STEP 1 OF 2</span>',
    html: () => {
      const cur = ctx.save.opts.mode ?? 'conquest';
      return `<div class="mcards3">${MODES.map((m) => `<button class="mcard ${cur === m.id ? 'sel' : ''}" data-m="${m.id}">
          <div class="mart">${MODE_ART[m.id]}${cur === m.id ? `<em class="mtick">${ICON.check}SELECTED</em>` : ''}</div>
          <b>${m.name}</b><p>${m.line}${m.id === 'waves' && ctx.save.waveBest ? ` <u>Best: wave ${ctx.save.waveBest}</u>` : ''}</p></button>`).join('')}</div>
        <div class="mfoot"><button class="mbig mnext"><span>NEXT: MAP</span>${ICON.next}</button></div>`;
    },
    bind: (el) => {
      el.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = b.dataset.m as GameMode;
        if ((ctx.save.opts.mode ?? 'conquest') !== m) { ctx.save.opts.mode = m; ctx.persist(); ctx.dirty = true; }
        n.open.map();
      }));
      el.querySelector('.mnext')!.addEventListener('click', (e) => { e.stopPropagation(); n.open.map(); });
    },
  };
}
