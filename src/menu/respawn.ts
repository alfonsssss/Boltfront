import { PRIMARIES, SECONDARIES, GADGETS } from '../game';
import { KITS } from '../kits';
import { SKINS } from '../robot';
import { SKIN_NAMES } from '../progress';
import { applyAtt, allowed, current, SLOTS, type Slot } from '../attach';
import { sfx } from '../audio';
import type { MenuCtx } from './ctx';
import { ALLW, lockTag, lk, statBars } from './common';

/**
 * The compact loadout on the death / redeploy screen (LOADOUT · WORKSHOP · SKINS tabs under the deploy map).
 * Same behaviour as before the menu rework; it lives next to the deploy map, so it keeps its own small layout.
 */
export function respawnLoadout(ctx: MenuCtx) {
  let loadTab: 'gear' | 'work' | 'skins' = 'gear'; let wsSlot: 'p' | 's' = 'p';
  const s = () => ctx.save, o = ctx.overlay;
  const wsHtml = () => {
    const id = wsSlot === 'p' ? s().prim : s().sec!, base = ALLW.find((w) => w.id === id)!, a = s().att![id], w = applyAtt(base, a);
    const zoom = w.zoomFov <= 20 ? '8x' : w.zoomFov <= 32 ? '3x' : '1x';
    return `<div class="ws"><div class="wsw">${(['p', 's'] as const).map((k) => { const q = ALLW.find((x) => x.id === (k === 'p' ? s().prim : s().sec))!; return `<button data-ws="${k}" class="${wsSlot === k ? 'sel' : ''}"><span>${k === 'p' ? 'PRIMARY' : 'PISTOL'}</span><b>${q.name}</b></button>`; }).join('')}</div>
      <div class="wsg"><canvas class="wsc" data-gun="${w.key}"></canvas><div class="wsd">Zoom ${zoom} · Mag ${w.mag} · Reload ${w.reload.toFixed(1)} s${w.sup ? ' · Suppressed' : ''}</div></div>
      ${SLOTS.map((sl) => { const ok = allowed(base, sl.k), cur = current(base, a, sl.k); return `<div class="slot"><div class="lt">${sl.name}</div><div class="opts">${sl.list.filter((x) => ok.includes(x.id)).map((x) => `<button data-sl="${sl.k}" data-v="${x.id}" class="${cur === x.id ? 'sel' : ''}"><b>${x.name}</b><span>${x.desc}</span></button>`).join('')}</div></div>`; }).join('')}
      <button class="wsr">RESET TO FACTORY</button></div>`;
  };
  const skinsHtml = () => `<div class="row skins">${Object.keys(SKINS).map((id) => `<button class="wpn skn ${id === s().skin ? 'sel' : ''} ${lk(ctx, id)}" data-s="${id}"><i class="sw" style="background:linear-gradient(135deg,${SKINS[id].swatch[0]} 50%,${SKINS[id].swatch[1]} 50%)"></i><b>${SKIN_NAMES[id]}</b>${lockTag(ctx, id)}</button>`).join('')}</div>`;
  const html = () => `<div class="load">
      <div class="ltabs"><button data-tab="gear" class="${loadTab === 'gear' ? 'sel' : ''}">LOADOUT</button><button data-tab="work" class="${loadTab === 'work' ? 'sel' : ''}">WORKSHOP</button><button data-tab="skins" class="${loadTab === 'skins' ? 'sel' : ''}">SKINS</button></div>
      ${loadTab === 'skins' ? skinsHtml() : loadTab === 'work' ? wsHtml() : `<div class="lt">CLASS</div>
      <div class="row kits">${KITS.map((k) => `<button class="wpn kit ${k.id === s().kit ? 'sel' : ''} ${lk(ctx, k.id)}" data-k="${k.id}"><b>${k.name}</b><em>${k.abil}</em><span>${k.desc}</span>${lockTag(ctx, k.id)}</button>`).join('')}</div>
      <div class="lt">PRIMARY WEAPON</div>
      <div class="row">${PRIMARIES.map((w) => `<button class="wpn ${w.id === s().prim ? 'sel' : ''} ${lk(ctx, w.id)}" data-p="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${statBars(w)}${lockTag(ctx, w.id)}</button>`).join('')}</div>
      <div class="lt">PISTOL</div>
      <div class="row">${SECONDARIES.map((w) => `<button class="wpn ${w.id === s().sec ? 'sel' : ''} ${lk(ctx, w.id)}" data-q="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${statBars(w)}${lockTag(ctx, w.id)}</button>`).join('')}</div>
      <div class="lt">GADGET</div>
      <div class="row g2">${GADGETS.map((w) => `<button class="wpn ${w.id === s().gad ? 'sel' : ''} ${lk(ctx, w.id)}" data-g="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${lockTag(ctx, w.id)}</button>`).join('')}</div>`}
    </div>`;
  const rerender = () => { const l = o.querySelector('.load'); if (!l) return; l.outerHTML = html(); bind(); };
  const bind = () => {
    o.querySelectorAll<HTMLElement>('.ws [data-ws]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); wsSlot = b.dataset.ws as 'p' | 's'; rerender(); }));
    o.querySelectorAll<HTMLElement>('.ws [data-sl]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); const id = wsSlot === 'p' ? s().prim : s().sec!;
      const a = (s().att![id] ??= {}); (a as any)[b.dataset.sl as Slot] = b.dataset.v; ctx.pick(wsSlot === 'p' ? 'p' : 'q', id); rerender();
    }));
    o.querySelector('.ws .wsr')?.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); const id = wsSlot === 'p' ? s().prim : s().sec!; delete s().att![id]; ctx.pick(wsSlot === 'p' ? 'p' : 'q', id); rerender(); });
    o.querySelectorAll<HTMLElement>('.ltabs button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); loadTab = b.dataset.tab as typeof loadTab; rerender(); }));
    o.querySelectorAll<HTMLElement>('.load .wpn').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const kind = b.dataset.p ? 'p' : b.dataset.q ? 'q' : b.dataset.g ? 'g' : b.dataset.k ? 'k' : 's';
      const id = b.dataset.p ?? b.dataset.q ?? b.dataset.g ?? b.dataset.k ?? b.dataset.s!;
      if (!ctx.pick(kind, id)) { sfx.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; }
      sfx.click();
      o.querySelectorAll<HTMLElement>('.load .wpn').forEach((x) => x.classList.toggle('sel', x.dataset.p === s().prim || x.dataset.q === s().sec || x.dataset.g === s().gad || x.dataset.k === s().kit || x.dataset.s === s().skin));
    }));
  };
  return { html, bind };
}
