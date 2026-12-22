import type { BattleOpts, GameMode } from '../game';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON, MODES, SETS, WEATHER } from './common';
import { BATTLE_MAPS, CUR } from '../maps';
import { LIVES } from '../mission';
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
      const best = s.mis?.[s.opts.difficulty ?? 1] ?? 0, briefing = `<div class="bmaps bmission"><div class="bmap sel"><img alt="" src="${ctx.mapImg('silo')}"><span><b>Silo 9</b>A rocket is about to launch and nobody else is here. Clear the rooms, get to the computer behind the rocket and stop it.</span></div>
        <ul><li><b>No team.</b> Crouch and stay in the dark. A guard who sees you calls in more after 30 seconds, a wounded one after 15.</li><li><b>${LIVES[s.opts.difficulty ?? 1]} lives.</b> Every new part of the bunker is a checkpoint.</li><li><b>You are Recon.</b> MP5 and M9 with suppressors, grenades, ammo box. N turns on night vision.</li><li>${best ? `<b>Best time ${Math.floor(best / 60)}:${String(best % 60).padStart(2, '0')}</b> on this difficulty.` : '<b>Not finished yet</b> on this difficulty.'}</li></ul></div>`;
      return `${mode === 'mission' ? briefing : `<div class="bmaps">${BATTLE_MAPS.map((m) => `<button class="bmap ${m.id === CUR.id ? 'sel' : ''}" data-mapid="${m.id}"><img alt="" src="${ctx.mapImg(m.id)}"><span><b>${m.name}</b>${m.desc}</span></button>`).join('')}</div>`}
        <div class="bmodes">${MODES.map((m) => `<button class="bmode ${m.id === mode ? 'sel' : ''}" data-m="${m.id}"><b>${m.name}${m.id === 'waves' && s.waveBest ? ` <em>best: wave ${s.waveBest}</em>` : ''}</b><span>${m.line}</span></button>`).join('')}</div>
        ${more ? `<div class="bmore">${mode === 'mission' ? '' : `<div class="mrow"><span>Weather</span>${segs('data-wx', WEATHER.map(([v, t]) => ({ v, t })), s.weather ?? 'random')}</div>`}${mode === 'waves' ? '' : SETS.filter((q) => (mode !== 'arms' && mode !== 'mission') || q.key === 'difficulty').map((st) => `<div class="mrow"><span>${st.label}</span>${segs(`data-k="${st.key}" data-v`, st.vals, s.opts[st.key])}</div>`).join('')}</div>` : ''}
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
      on('[data-m]', async (b) => {
        const s = ctx.save, m = b.dataset.m as GameMode, was = s.opts.mode ?? 'conquest'; if (was === m || el.classList.contains('busy')) return; sfx.click();
        s.opts.mode = m; ctx.dirty = true;
        if ((m === 'mission') !== (was === 'mission')) { // the mission has its own building; the battle map comes back afterwards
          let to = 'silo'; if (m === 'mission') { s.back = CUR.id; s.start = to; } else { to = BATTLE_MAPS.some((q) => q.id === s.back) ? s.back! : 'hotel'; s.start = to; }
          el.classList.add('busy'); mark(b); el.querySelector('.bmaps')?.classList.add('loading'); await new Promise((ok) => setTimeout(ok, 40)); await ctx.switchMap(to); ctx.dirty = false;
        }
        ctx.persist(); r.refresh();
      });
      on('[data-wx]', (b) => { sfx.click(); ctx.save.weather = b.dataset.wx; ctx.persist(); ctx.previewWeather(ctx.save.weather!); mark(b); });
      on('[data-k]', (b) => {
        sfx.click(); const raw = b.dataset.v!; (ctx.save.opts as any)[b.dataset.k as keyof BattleOpts] = raw === 'true' ? true : raw === 'false' ? false : +raw;
        ctx.persist(); ctx.dirty = true; if (b.dataset.k === 'vehicles' || ctx.save.opts.mode === 'mission') r.refresh(); else mark(b);
      });
      on('[data-ride]', (b) => { sfx.click(); ctx.save.startIn = b.dataset.ride; ctx.persist(); mark(b); });
      on('.bmoret', () => { sfx.click(); more = !more; r.refresh(); });
      on('.bplay', () => { if (el.classList.contains('busy')) return; if (ctx.dirty) { ctx.dirty = false; ctx.newGame(); } ctx.startPlay(); });
    },
  };
}
