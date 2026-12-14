import { SKINS } from '../robot';
import { RANKS, unlockOf } from '../progress';
import { skinReward } from '../daily';
import { sfx } from '../audio';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, LOCK_SVG, lockTag, lk, skinName, swatch } from './common';

let focus: string | null = null;

/** Skins: a grid of swatches on the left, the soldier wearing the picked (or looked-at) skin on the right. */
export function skinsScreen(n: Nav): Screen {
  const { ctx } = n, s = () => ctx.save;
  const shown = () => focus ?? s().skin;
  const state = (id: string) => {
    if (!ctx.unl(id)) {
      const u = unlockOf(id)!, rw = skinReward(s().xp, s().owned);
      return `<div class="dstate lk">${LOCK_SVG}<span>Unlocks at rank ${u.rank + 1} · ${RANKS[u.rank]}${rw?.id === id ? ', or finish today\'s hard challenge' : ''}</span></div>`;
    }
    return id === s().skin ? `<div class="dstate eq">${ICON.check}<span>EQUIPPED</span></div>` : '';
  };
  const detail = () => {
    const id = shown();
    return `<div class="dprev bot"><canvas data-robot="skin" data-team="0" data-player="1" data-skin="${id}" data-kit="${s().kit}" data-gun="${s().prim}"></canvas></div>
      <div class="dtx"><h3>${skinName(id)}</h3>${state(id)}</div>`;
  };
  return {
    id: 'skins', title: 'SKINS', cls: 'skins',
    extra: () => `<span class="mstep">${Object.keys(SKINS).filter((id) => ctx.unl(id)).length} / ${Object.keys(SKINS).length} UNLOCKED</span>`,
    html: () => `<div class="lsplit">
        <div class="lgrid skg">${Object.keys(SKINS).map((id) => `<button class="mc skn ${id === s().skin ? 'sel' : ''} ${id === shown() ? 'foc' : ''} ${lk(ctx, id)}" data-id="${id}">${swatch(id)}<b>${skinName(id)}</b>${lockTag(ctx, id)}</button>`).join('')}</div>
        <div class="ldetail"><div class="ldin">${detail()}</div><button class="mbig ldone"><span>DONE</span></button></div>
      </div>`,
    bind: (el, r) => {
      el.querySelectorAll<HTMLElement>('.lgrid [data-id]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = b.dataset.id!; focus = id;
        if (ctx.pick('s', id)) sfx.click(); else { sfx.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
        el.querySelectorAll<HTMLElement>('.lgrid [data-id]').forEach((x) => { x.classList.toggle('sel', x.dataset.id === s().skin); x.classList.toggle('foc', x.dataset.id === id); });
        el.querySelector('.ldin')!.innerHTML = detail();
      }));
      el.querySelector('.ldone')!.addEventListener('click', (e) => { e.stopPropagation(); focus = null; r.home(); });
    },
  };
}
