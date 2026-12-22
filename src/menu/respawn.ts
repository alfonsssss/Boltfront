import { PRIMARIES, SECONDARIES, GADGETS } from '../game';
import { KITS } from '../kits';
import { sfx } from '../audio';
import type { MenuCtx } from './ctx';

/** The loadout panel over the deploy strip: only what the player has unlocked, one tap to change, opened on demand. */
export function respawnLoadout(ctx: MenuCtx) {
  const s = () => ctx.save, cur = (k: string) => (k === 'k' ? s().kit : k === 'p' ? s().prim : k === 'q' ? s().sec : s().gad);
  const row = (kind: 'k' | 'p' | 'q' | 'g', name: string, list: { id: string; name: string }[]) => `<div class="lt">${name}</div><div class="row">${list.filter((x) => ctx.unl(x.id)).map((x) =>
    `<button class="wpn ${x.id === cur(kind) ? 'sel' : ''}" data-kind="${kind}" data-id="${x.id}">${kind === 'k' ? '' : `<canvas data-gun="${x.id}"></canvas>`}<b>${x.name}</b>${kind === 'k' ? `<em>${(x as (typeof KITS)[number]).abil.toLowerCase()}</em>` : ''}</button>`).join('')}</div>`;
  return {
    html: () => `<div class="load">${row('p', 'Weapon', PRIMARIES)}${row('q', 'Side arm', SECONDARIES)}${row('k', 'Class', KITS)}${row('g', 'Gadget', GADGETS)}</div>`,
    bind: (root: HTMLElement) => root.querySelectorAll<HTMLElement>('.wpn').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); if (!ctx.pick(b.dataset.kind as 'p', b.dataset.id!)) { sfx.deny(); return; }
      sfx.click(); b.parentElement!.querySelectorAll('.wpn').forEach((x) => x.classList.toggle('sel', x === b));
    })),
  };
}
