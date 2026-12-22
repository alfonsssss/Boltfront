import { nextUnlock } from '../progress';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { CUR } from '../maps';
import { ICON, LOGO, modeName, rankInfo } from './common';

/**
 * Home: the battlefield behind, your soldier on the right, one big PLAY on the left. A new player sees PLAY, the map,
 * the loadout and the settings; skins, workshop and challenges come after the first battle.
 */
export function homeScreen(n: Nav): Screen {
  const { ctx } = n;
  return {
    id: 'home', cls: 'home',
    html: () => {
      const s = ctx.save, r = rankInfo(s.xp), nx = nextUnlock(s.xp, s.owned), done = ctx.daily().done.filter(Boolean).length, old = s.battles > 0;
      const nav: [keyof Nav['open'], string, string][] = [['loadout', 'Loadout', ''], ...(old ? [['skins', 'Skins', ''], ['workshop', 'Workshop', ''], ['challenges', 'Challenges', `${done}/3`]] as [keyof Nav['open'], string, string][] : []), ['settings', 'Settings', '']];
      return `
      <div class="hleft">
        ${LOGO}
        ${old ? `<div class="hrank"><span>${r.name}</span><div class="xbar"><i style="width:${r.pct.toFixed(1)}%"></i></div>${nx ? `<em>${nx.left.toLocaleString('en')} XP to ${nx.u.name}</em>` : ''}</div>` : ''}
        <button class="hplay go">${ICON.play}<span>PLAY</span></button>
        <button class="hmap" data-go="battle" style="background-image:url(${ctx.mapImg(CUR.id)})"><span><b>${CUR.name}</b>${modeName(s.opts.mode)}</span><em>Change</em></button>
        <nav class="hnav">${nav.map(([go, label, badge]) => `<button data-go="${go}">${label}${badge ? `<i>${badge}</i>` : ''}</button>`).join('')}</nav>
      </div>
      <div class="hbay"><canvas data-robot="player" data-team="0" data-player="1" data-kit="${CUR.solo ? 'recon' : s.kit}" data-skin="${s.skin}" data-gun="${CUR.solo ? 'mp5|m:sup' : s.prim}"></canvas></div>`;
    },
    bind: (el) => {
      // battle settings changed on the battle screen: rebuild the battle behind the menu once, now
      if (ctx.dirty) { ctx.dirty = false; ctx.newGame(); }
      el.querySelector('.hplay')!.addEventListener('click', (e) => { e.stopPropagation(); ctx.startPlay(); });
      el.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); n.open[b.dataset.go as keyof Nav['open']](); }));
    },
  };
}
