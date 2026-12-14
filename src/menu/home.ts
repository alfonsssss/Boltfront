import { nextUnlock } from '../progress';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { CUR } from '../maps';
import { ICON, LOGO, modeName, rankInfo, kitName, weaponName } from './common';

const WX_LINE: Record<string, string> = { random: 'Random weather', sunset: 'Sunset', fog: 'Mist', storm: 'Storm', night: 'Night' };

/**
 * Home: the only thing a new player sees. Logo + their soldier on the left, one big PLAY on the right
 * (last mode and weather; Conquest on Sunset Island for a new profile), and a row of secondary buttons.
 * Nothing on it scrolls.
 */
export function homeScreen(n: Nav): Screen {
  const { ctx } = n;
  const navBtn = (go: keyof Nav['open'], label: string, badge = '') =>
    `<button data-go="${go}">${ICON[go as keyof typeof ICON]}<span>${label}</span>${badge}</button>`;
  return {
    id: 'home', cls: 'home',
    html: () => {
      const s = ctx.save, r = rankInfo(s.xp), nx = nextUnlock(s.xp), d = ctx.daily(), done = d.done.filter(Boolean).length;
      return `
      <div class="htop">
        ${LOGO}
        <div class="hprof">
          <div class="hrank"><b class="rk" title="Rank">${r.ri + 1}</b><div class="rt"><div class="rn"><b>${r.name}</b><span>${s.xp.toLocaleString('en')} / ${r.next.toLocaleString('en')} XP</span></div><div class="rbar"><i style="width:${r.pct.toFixed(1)}%"></i></div></div></div>
          ${nx ? `<div class="hchip"><span>NEXT UNLOCK</span><b>${nx.u.name}</b><em>RANK ${nx.u.rank + 1}</em></div>` : '<div class="hchip"><b>EVERYTHING UNLOCKED</b></div>'}
        </div>
      </div>
      <div class="hmain">
        <div class="hbay">
          <canvas data-robot="player" data-team="0" data-player="1" data-kit="${s.kit}" data-skin="${s.skin}" data-gun="${s.prim}"></canvas>
          <div class="hname"><b>${kitName(s.kit)}</b><span>${weaponName(s.prim)}</span></div>
        </div>
        <div class="hplay">
          <button class="mplay go">${ICON.play}<span>PLAY</span></button>
          <div class="hmode"><span><b>${modeName(s.opts.mode)}</b> · ${CUR.name} · ${WX_LINE[s.weather ?? 'random'] ?? 'Random weather'}</span><button class="hchange">CHANGE</button></div>
          <nav class="hnav">
            ${navBtn('loadout', 'LOADOUT')}${navBtn('skins', 'SKINS')}${navBtn('workshop', 'WORKSHOP')}
            ${navBtn('challenges', 'CHALLENGES', `<i class="bdg ${done === 3 ? 'all' : ''}">${done}/3</i>`)}${navBtn('settings', 'SETTINGS')}
          </nav>
        </div>
      </div>`;
    },
    bind: (el) => {
      // battle settings changed on the play screens: rebuild the battle behind the menu once, now
      if (ctx.dirty) { ctx.dirty = false; ctx.newGame(); }
      el.querySelector('.mplay')!.addEventListener('click', (e) => { e.stopPropagation(); ctx.startPlay(); });
      el.querySelector('.hchange')!.addEventListener('click', (e) => { e.stopPropagation(); n.open.mode(); });
      el.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); n.open[b.dataset.go as keyof Nav['open']]();
      }));
    },
  };
}
