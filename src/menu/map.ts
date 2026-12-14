import type { BattleOpts } from '../game';
import type { Nav } from './ctx';
import type { Screen } from './router';
import { MODES, SETS, WEATHER, modeName } from './common';
import { MAPS, CUR } from '../maps';
import { sfx } from '../audio';
import { POINTS, BASES, MAP } from '../terrain';
import { TEAM_COLORS } from '../robot';

let advOpen = false;
// same top-down transform as the deploy map on the death screen
const smx = (x: number) => 50 - (x / (MAP * 2)) * 100, smz = (z: number) => 50 - (z / (MAP * 2)) * 100;
const pins = () => POINTS.map((p) => `<i class="mpin" style="left:${smx(p.x)}%;top:${smz(p.z)}%">${p.name}</i>`).join('')
  + BASES.map((b, t) => `<i class="mbase" style="left:${smx(b.x)}%;top:${smz(b.z)}%;background:${TEAM_COLORS[t]}"></i>`).join('');

/**
 * Play flow, step 2: the map (four maps; picking another one reloads the page, the world is built once at boot),
 * the weather as segment buttons, a folded "Advanced" box with the battle settings, and DEPLOY.
 * Every choice is saved for next time.
 */
export function mapScreen(n: Nav): Screen {
  const { ctx } = n;
  const segs = (attr: string, vals: { v: any; t: string }[], cur: any) =>
    `<div class="mseg">${vals.map((o) => `<button ${attr}="${o.v}" class="${cur === o.v ? 'sel' : ''}">${o.t}</button>`).join('')}</div>`;
  return {
    id: 'map', title: 'MAP & BATTLE', cls: 'map',
    extra: () => '<span class="mstep">STEP 2 OF 2</span>',
    html: () => {
      const s = ctx.save, mode = s.opts.mode ?? 'conquest', waves = mode === 'waves';
      return `<div class="mapgrid">
        <div class="mapcard">
          <div class="mapimg"><div class="mapsq"><img alt="${CUR.name} from above" src="${ctx.mapUrl()}">${pins()}</div></div>
          <div class="mapinfo"><b>${CUR.name.toUpperCase()}</b><span>${CUR.desc}</span></div>
          <div class="mpick">${MAPS.map((m) => `<button data-mapid="${m.id}" class="${m.id === CUR.id ? 'sel' : ''}">${m.name}</button>`).join('')}</div>
        </div>
        <div class="mapcol"><div class="mapside ${advOpen ? 'adv' : ''}">
          <div class="mgroup mmodeg"><div class="mlabel">MODE</div><div class="mmline"><b>${modeName(mode)}</b><span>${MODES.find((m) => m.id === mode)!.line}</span></div></div>
          <div class="mgroup"><div class="mlabel">WEATHER</div>${segs('data-wx', WEATHER.map(([v, t]) => ({ v, t })), s.weather ?? 'random')}</div>
          <div class="mgroup madv ${advOpen ? 'open' : ''}">
            <button class="madvt" aria-expanded="${advOpen}"><span>ADVANCED BATTLE SETTINGS</span><i>${advOpen ? '−' : '+'}</i></button>
            <div class="madvb">${waves ? '<div class="mnote">Waves always uses 8 defenders and no vehicles.</div>' : ''}${SETS.map((st) => `<div class="mrow"><span>${st.label}</span>${segs(`data-k="${st.key}" data-v`, st.vals, s.opts[st.key])}</div>`).join('')}</div>
          </div>
        </div>
        <button class="mbig mdeploy"><span>DEPLOY</span></button></div>
      </div>`;
    },
    bind: (el, r) => {
      el.querySelectorAll<HTMLElement>('[data-mapid]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); sfx.click(); if (b.dataset.mapid === CUR.id) return;
        // the world (terrain, nav, props) is built once at boot: a new map loads fresh and reopens this screen
        ctx.save.map = b.dataset.mapid; ctx.persist(); try { sessionStorage.setItem('bf_open', 'map'); } catch {}
        el.querySelectorAll('[data-mapid]').forEach((x) => x.classList.toggle('sel', x === b)); b.textContent = 'LOADING...';
        const u = new URL(location.href); u.searchParams.delete('mapid'); setTimeout(() => location.replace(u.toString()), 60);
      }));
      el.querySelectorAll<HTMLElement>('[data-wx]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); sfx.click(); ctx.save.weather = b.dataset.wx; ctx.persist(); ctx.previewWeather(ctx.save.weather!);
        b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      }));
      el.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation(); sfx.click();
        const k = b.dataset.k as keyof BattleOpts, raw = b.dataset.v!;
        (ctx.save.opts as any)[k] = raw === 'true' ? true : raw === 'false' ? false : +raw;
        ctx.persist(); ctx.dirty = true;
        b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      }));
      el.querySelector('.madvt')!.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); advOpen = !advOpen; r.refresh(); });
      el.querySelector('.mdeploy')!.addEventListener('click', (e) => {
        e.stopPropagation();
        if (ctx.dirty) { ctx.dirty = false; ctx.newGame(); }
        ctx.startPlay();
      });
    },
  };
}
