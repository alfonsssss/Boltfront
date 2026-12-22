import { PRIMARIES, SECONDARIES, GADGETS } from '../game';
import { KITS } from '../kits';
import { RANKS, unlockOf } from '../progress';
import { sfx } from '../audio';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, LOCK_SVG, lockTag, lk, mstatBars, weaponFacts, weaponName, kitName } from './common';

type Tab = 'k' | 'p' | 'q' | 'g';
const TABS: [Tab, string][] = [['k', 'Class'], ['p', 'Weapon'], ['q', 'Side arm'], ['g', 'Gadget']];
let tab: Tab = 'k';
const focus: Record<Tab, string | null> = { k: null, p: null, q: null, g: null };

/**
 * Loadout: tabs CLASS · PRIMARY · PISTOL · GADGET, a grid of cards on the left (max 4 per row, locked ones
 * show their rank) and a big preview with name, description, stats and the class ability on the right.
 * Picking a card equips it at once (saved).
 */
export function loadoutScreen(n: Nav): Screen {
  const { ctx } = n, s = () => ctx.save;
  const cur = (t: Tab) => (t === 'k' ? s().kit : t === 'p' ? s().prim : t === 'q' ? s().sec ?? 'm1911' : s().gad);
  const curName = (t: Tab) => (t === 'k' ? kitName(cur(t)) : weaponName(cur(t)));
  const ids = (t: Tab) => (t === 'k' ? KITS : t === 'p' ? PRIMARIES : t === 'q' ? SECONDARIES : GADGETS).map((x) => x.id);
  const shown = () => focus[tab] ?? cur(tab);

  const card = (id: string) => {
    const sel = id === cur(tab) ? 'sel' : '', foc = id === shown() ? 'foc' : '';
    if (tab === 'k') { const k = KITS.find((x) => x.id === id)!; return `<button class="mc kit ${sel} ${foc} ${lk(ctx, id)}" data-id="${id}"><b>${k.name}</b><em>${k.abil}</em><span>${k.desc}</span>${lockTag(ctx, id)}</button>`; }
    return `<button class="mc ${sel} ${foc} ${lk(ctx, id)}" data-id="${id}"><canvas data-gun="${id}"></canvas><b>${weaponName(id)}</b>${lockTag(ctx, id)}</button>`;
  };
  const state = (id: string) => {
    if (!ctx.unl(id)) { const u = unlockOf(id)!; return `<div class="dstate lk">${LOCK_SVG}<span>Unlocks at rank ${u.rank + 1}, ${RANKS[u.rank]}</span></div>`; }
    return id === cur(tab) ? `<div class="dstate eq">${ICON.check}<span>Equipped</span></div>` : '';
  };
  const detail = () => {
    const id = shown();
    if (tab === 'k') {
      const k = KITS.find((x) => x.id === id)!;
      return `<div class="dprev bot"><canvas data-robot="kit" data-team="0" data-player="1" data-kit="${id}" data-skin="${s().skin}" data-gun="${s().prim}"></canvas></div>
        <div class="dtx"><h3>${k.name}</h3><div class="dabil">${k.abil}</div><p>${k.desc}.</p>${state(id)}</div>`;
    }
    if (tab === 'g') {
      const g = GADGETS.find((x) => x.id === id)!;
      return `<div class="dprev"><canvas data-gun="${id}" data-spin="1"></canvas></div>
        <div class="dtx"><h3>${g.name}</h3><p>${g.desc}.</p><div class="dfacts">${g.facts ?? `Blast radius ${g.radius} m, damage ${g.dmg}`}</div>${state(id)}</div>`;
    }
    const w = [...PRIMARIES, ...SECONDARIES].find((x) => x.id === id)!;
    return `<div class="dprev duo"><canvas data-robot="kit" data-team="0" data-player="1" data-kit="${s().kit}" data-skin="${s().skin}" data-gun="${id}"></canvas><canvas data-gun="${id}" data-spin="1"></canvas></div>
      <div class="dtx"><h3>${w.name}</h3><p>${w.desc}.</p><div class="dfacts">${weaponFacts(w)}</div>${mstatBars(w)}${state(id)}</div>`;
  };
  return {
    id: 'loadout', title: 'Loadout', cls: 'loadout',
    html: () => `<div class="ltab4" role="tablist">${TABS.map(([t, l]) => `<button role="tab" data-t="${t}" class="${t === tab ? 'sel' : ''}"><span>${l}</span><b>${curName(t)}</b></button>`).join('')}</div>
      <div class="lsplit">
        <div class="lgrid ${tab === 'k' ? 'kits' : ''}">${ids(tab).map(card).join('')}</div>
        <div class="ldetail"><div class="ldin">${detail()}</div><button class="mbig ldone"><span>Done</span></button></div>
      </div>`,
    bind: (el, r) => {
      el.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); sfx.click(); tab = b.dataset.t as Tab; focus[tab] = null; r.refresh();
      }));
      el.querySelectorAll<HTMLElement>('.lgrid [data-id]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = b.dataset.id!; focus[tab] = id;
        const ok = ctx.pick(tab, id);
        if (ok) sfx.click(); else { sfx.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
        el.querySelectorAll<HTMLElement>('.lgrid [data-id]').forEach((x) => { x.classList.toggle('sel', x.dataset.id === cur(tab)); x.classList.toggle('foc', x.dataset.id === id); });
        el.querySelector('.ldin')!.innerHTML = detail();
        const tb = el.querySelector(`[data-t="${tab}"] b`); if (tb) tb.textContent = curName(tab);
      }));
      el.querySelector('.ldone')!.addEventListener('click', (e) => { e.stopPropagation(); r.home(); });
    },
  };
}
