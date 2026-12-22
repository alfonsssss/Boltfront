import { applyAtt, allowed, current, nextStep, stepOf, SLOTS, type Slot } from '../attach';
import { sfx } from '../audio';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { LOCK_SVG, ALLW, mstatBars, weaponFacts } from './common';

let slot: 'p' | 's' = 'p';

/** Workshop: attachments for the equipped primary and pistol (same options as before, on a screen of its own). */
export function workshopScreen(n: Nav): Screen {
  const { ctx } = n, s = () => ctx.save;
  const gunId = () => (slot === 'p' ? s().prim : s().sec ?? 'm1911');
  return {
    id: 'workshop', title: 'Workshop', cls: 'workshop',
    html: () => {
      const id = gunId(), base = ALLW.find((w) => w.id === id)!, a = s().att?.[id], w = applyAtt(base, a);
      const kills = s().wk?.[id] ?? 0, nx = nextStep(base, kills), open = (k: Slot, v: string) => { const st = stepOf(base, k, v); return !st || st.kills <= kills || current(base, a, k) === v; };
      const zoom = w.zoomFov <= 20 ? '8x' : w.zoomFov <= 32 ? '3x' : '1x';
      return `<div class="wsplit">
        <div class="wleft">
          <div class="wsw2">${(['p', 's'] as const).map((k) => { const q = ALLW.find((x) => x.id === (k === 'p' ? s().prim : s().sec ?? 'm1911'))!; return `<button data-ws="${k}" class="${slot === k ? 'sel' : ''}"><span>${k === 'p' ? 'Weapon' : 'Side arm'}</span><b>${q.name}</b></button>`; }).join('')}</div>
          <div class="dprev"><canvas data-gun="${w.key}" data-spin="1"></canvas></div>
          <div class="dfacts">${weaponFacts(w)}, zoom ${zoom}${w.sup ? ', suppressed' : ''}</div>
          ${mstatBars(w)}
          <div class="wkills"><b>${kills}</b> kill${kills === 1 ? '' : 's'} with it${nx ? `, ${nx.kills - kills} more for ${nx.name}<div class="xbar"><i style="width:${Math.round((kills / nx.kills) * 100)}%"></i></div>` : ', nothing left to earn'}</div>
          <button class="mbtn wsr">Remove all</button>
        </div>
        <div class="wright">${SLOTS.map((sl) => {
          const ok = allowed(base, sl.k); if (ok.length < 2) return ''; const cur = current(base, a, sl.k);
          return `<div class="wslot"><div class="mlabel">${sl.name}</div><div class="wopts">${sl.list.filter((o) => ok.includes(o.id)).map((o) => `<button data-sl="${sl.k}" data-v="${o.id}" class="${cur === o.id ? 'sel' : ''} ${open(sl.k, o.id) ? '' : 'locked'}"><b>${o.name}</b><span>${open(sl.k, o.id) ? o.desc : `${LOCK_SVG}${stepOf(base, sl.k, o.id)!.kills} kills`}</span></button>`).join('')}</div></div>`;
        }).join('')}</div>
      </div>`;
    },
    bind: (el, r) => {
      el.querySelectorAll<HTMLElement>('[data-ws]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); slot = b.dataset.ws as 'p' | 's'; r.refresh(); }));
      el.querySelectorAll<HTMLElement>('[data-sl]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); if (b.classList.contains('locked')) { sfx.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; } sfx.click();
        const id = gunId(); s().att ??= {}; const a = (s().att![id] ??= {}); (a as any)[b.dataset.sl as Slot] = b.dataset.v;
        ctx.persist(); ctx.pick(slot === 'p' ? 'p' : 'q', id); keepScroll(el, r);
      }));
      el.querySelector('.wsr')!.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); delete s().att?.[gunId()]; ctx.persist(); ctx.pick(slot === 'p' ? 'p' : 'q', gunId()); keepScroll(el, r); });
    },
  };
}
/** redraw after a change without jumping the attachment list back to the top */
function keepScroll(el: HTMLElement, r: { refresh(): void; root: HTMLElement | null }) {
  const y = el.querySelector('.wright')?.scrollTop ?? 0;
  r.refresh();
  const nw = r.root?.querySelector<HTMLElement>('.mscreen.workshop:not(.out) .wright'); if (nw) nw.scrollTop = y;
}
