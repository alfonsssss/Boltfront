import type { BattleOpts, GameMode } from '../game';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, MODES, SETS, WEATHER } from './common';
import { MAPS, CUR } from '../maps';
import { sfx } from '../audio';

let more = false;
const RIDES = [['', 'On foot'], ['jet', 'Jet'], ['heli', 'Gunship'], ['tank', 'Tank'], ['buggy', 'Buggy']];

/** Battle: the four maps as pictures, the mode, and (folded) weather and battle settings. Every choice is saved. */
export function battleScreen(n: Nav): Screen {
  const { ctx } = n;
  const segs = (attr: string, vals: { v: any; t: string }[], cur: any) => `<div class="mseg">${vals.map((o) => `<button ${attr}="${o.v}" class="${cur === o.v ? 'sel' : ''}">${o.t}</button>`).join('')}</div>`;
  return {
    id: 'battle', title: 'Battle', cls: 'battle',
    html: () => {
      const s = ctx.save, mode = s.opts.mode ?? 'conquest';
      return `<div class="bmaps">${MAPS.map((m) => `<button class="bmap ${m.id === CUR.id ? 'sel' : ''}" data-mapid="${m.id}"><img alt="" src="${ctx.mapImg(m.id)}"><span><b>${m.name}</b>${m.desc}</span></button>`).join('')}</div>
        <div class="bmodes">${MODES.map((m) => `<button class="bmode ${m.id === mode ? 'sel' : ''}" data-m="${m.id}"><b>${m.name}${m.id === 'waves' && s.waveBest ? ` <em>best: wave ${s.waveBest}</em>` : ''}</b><span>${m.line}</span></button>`).join('')}</div>
        ${more ? `<div class="bmore"><div class="mrow"><span>Weather</span>${segs('data-wx', WEATHER.map(([v, t]) => ({ v, t })), s.weather ?? 'random')}</div>${mode === 'waves' ? '' : SETS.filter((q) => mode !== 'arms' || q.key === 'difficulty').map((st) => `<div class="mrow"><span>${st.label}</span>${segs(`data-k="${st.key}" data-v`, st.vals, s.opts[st.key])}</div>`).join('')}</div>` : ''}
        <div class="mfoot">${CUR.indoor || mode === 'arms' || !s.opts.vehicles ? '' : `<div class="mrow bride"><span>Start in</span>${segs('data-ride', RIDES.map(([v, t]) => ({ v, t })), s.startIn ?? '')}</div>`}<button class="b2 bmoret" aria-expanded="${more}">${more ? 'Fewer settings' : 'More settings'}</button><button class="go bplay">${ICON.play}<span>PLAY</span></button></div>`;
    },
    bind: (el, r) => {
      const on = (sel: string, f: (b: HTMLElement) => void) => el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); f(b); }));
      const mark = (b: HTMLElement) => b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      on('[data-mapid]', async (b) => {
        sfx.click(); if (b.dataset.mapid === CUR.id || el.classList.contains('busy')) return;
        el.classList.add('busy'); mark(b); b.classList.add('loading');
        await new Promise((ok) => setTimeout(ok, 40)); // let the picture dim before the rebuild
        ctx.save.start = b.dataset.mapid; await ctx.switchMap(b.dataset.mapid!); ctx.persist(); ctx.dirty = false; r.refresh();
      });
      on('[data-m]', (b) => { sfx.click(); const m = b.dataset.m as GameMode; if ((ctx.save.opts.mode ?? 'conquest') !== m) { ctx.save.opts.mode = m; ctx.persist(); ctx.dirty = true; r.refresh(); } });
      on('[data-wx]', (b) => { sfx.click(); ctx.save.weather = b.dataset.wx; ctx.persist(); ctx.previewWeather(ctx.save.weather!); mark(b); });
      on('[data-k]', (b) => {
        sfx.click(); const raw = b.dataset.v!; (ctx.save.opts as any)[b.dataset.k as keyof BattleOpts] = raw === 'true' ? true : raw === 'false' ? false : +raw;
        ctx.persist(); ctx.dirty = true; if (b.dataset.k === 'vehicles') r.refresh(); else mark(b);
      });
      on('[data-ride]', (b) => { sfx.click(); ctx.save.startIn = b.dataset.ride; ctx.persist(); mark(b); });
      on('.bmoret', () => { sfx.click(); more = !more; r.refresh(); });
      on('.bplay', () => { if (el.classList.contains('busy')) return; if (ctx.dirty) { ctx.dirty = false; ctx.newGame(); } ctx.startPlay(); });
    },
  };
}
