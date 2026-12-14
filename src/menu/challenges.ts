import { chById, skinReward } from '../daily';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, swatch } from './common';

const TIER = ['EASY', 'MEDIUM', 'HARD'];
/** time until the next local midnight (new challenges), as "5 h 12 min" */
function untilMidnight(now = new Date()) {
  const m = new Date(now); m.setHours(24, 0, 0, 0);
  const min = Math.max(1, Math.ceil((m.getTime() - now.getTime()) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

/** Daily challenges: today's three as big cards with progress, reward and the time left. */
export function challengesScreen(n: Nav): Screen {
  const { ctx } = n;
  return {
    id: 'challenges', title: 'DAILY CHALLENGES', cls: 'challenges',
    extra: () => { const d = ctx.daily(); return `<span class="mstep">${d.done.filter(Boolean).length} / 3 DONE</span>`; },
    html: () => {
      const d = ctx.daily();
      return `<div class="chgrid">${d.ids.map((id, k) => {
        const c = chById(id), v = Math.min(c.n, d.prog[k]), done = d.done[k];
        const sk = k === 2 && !done ? skinReward(ctx.save.xp, ctx.save.owned) : null;
        return `<div class="chc ch${k} ${done ? 'done' : ''}">
          <div class="chh"><span class="tier">${TIER[k]}</span>${done ? `<span class="chdone">${ICON.check}DONE</span>` : ''}</div>
          <div class="ct">${c.text}</div>
          <div class="cbar"><u style="width:${done ? 100 : (v / c.n) * 100}%"></u></div>
          <div class="cnum"><b>${done ? c.n : v}<small> / ${c.n}</small></b><span>${done ? 'Completed' : `${Math.round((v / c.n) * 100)}%`}</span></div>
          <div class="crew">${sk ? swatch(sk.id) : ''}<span>REWARD</span><b>${done && k === 2 ? 'Collected' : ctx.rewardText(k)}</b></div>
        </div>`;
      }).join('')}</div>
      <div class="chfoot">${ICON.clock}<span>New challenges in <b class="chleft">${untilMidnight()}</b> · progress is saved while you play</span></div>`;
    },
    bind: (el) => {
      const t = setInterval(() => { if (!el.isConnected) { clearInterval(t); return; } const b = el.querySelector('.chleft'); if (b) b.textContent = untilMidnight(); }, 20000);
    },
  };
}
