import { sfx } from '../audio';
import type { Nav } from './ctx';
import { ICON, WEATHER } from './common';

const KEYS: [string, string][] = [
  ['W A S D', 'Move'], ['Mouse', 'Look'], ['Click', 'Fire'], ['Right / Q', 'Aim'], ['Shift', 'Sprint'], ['Space', 'Jump / vault'],
  ['C', 'Slide'], ['Shift Shift', 'Dash'], ['R', 'Reload'], ['1 / 2', 'Gun / pistol'], ['E', 'Gadget'], ['F', 'Vehicle'],
  ['X', 'Class ability'], ['Z', 'Streak reward'], ['T', 'Squad order'], ['N', 'Night vision'], ['H', 'Help'], ['P', 'Pause'],
];
const kbd = (k: string) => k.split(' ').map((p) => (p === '/' ? '/' : `<kbd>${p}</kbd>`)).join('');

/** Settings (a modal over the home screen and the pause screen): sound, controls, game and the default weather. */
export function openSettings(n: Nav, opts: { inBattle?: boolean } = {}) {
  const { ctx } = n, s = ctx.save, v = ctx.vol();
  const seg = (attr: string, vals: [string, string][], cur: string) => `<div class="mseg">${vals.map(([val, t]) => `<button ${attr}="${val}" class="${cur === val ? 'sel' : ''}">${t}</button>`).join('')}</div>`;
  const slider = (k: 'master' | 'fx' | 'music', label: string) => `<label class="mrow"><span>${label}</span><input type="range" data-vol="${k}" min="0" max="1" step="0.05" value="${v[k]}" aria-label="${label} volume"><output>${Math.round(v[k] * 100)}%</output></label>`;
  const html = `<div class="mdh"><h2>${ICON.settings}SETTINGS</h2><button class="mbtn mclose mdone">DONE</button></div>
    <div class="msets">
      <div class="mcol">
        <section><h3>SOUND</h3>
          <div class="mrow"><span>Sound</span>${seg('data-snd', [['1', 'On'], ['0', 'Off']], s.sound ? '1' : '0')}</div>
          ${slider('master', 'Master')}${slider('fx', 'Effects')}${slider('music', 'Music')}
        </section>
        <section><h3>GAME</h3>
          <div class="mrow"><span>Damage numbers</span>${seg('data-dn', [['1', 'On'], ['0', 'Off']], s.dn !== false ? '1' : '0')}</div>
          <div class="mrow"><span>Reduce motion</span>${seg('data-rm', [['0', 'Off'], ['1', 'On']], s.rm ? '1' : '0')}</div>
        </section>
      </div>
      <div class="mcol">
        <section><h3>CONTROLS</h3>
          <label class="mrow"><span>${ctx.touch ? 'Look' : 'Mouse'} sensitivity</span><input type="range" class="sens" min="0.3" max="2.5" step="0.05" value="${s.sens}" aria-label="Sensitivity"><output>${s.sens.toFixed(2)}</output></label>
          ${ctx.touch ? '' : `<div class="mkeys">${KEYS.map(([k, a]) => `<div>${kbd(k)}<span>${a}</span></div>`).join('')}</div>`}
        </section>
        <section><h3>DEFAULT WEATHER</h3>${seg('data-wx', WEATHER, s.weather ?? 'random')}</section>
      </div>
    </div>`;
  n.router.modal(html, (m) => {
    const segPick = (attr: string, f: (val: string) => void) => m.querySelectorAll<HTMLElement>(`[${attr}]`).forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); f(b.getAttribute(attr)!); ctx.persist(); sfx.click();
      b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
    }));
    segPick('data-snd', (x) => { s.sound = x === '1'; ctx.applySound(); });
    segPick('data-dn', (x) => { s.dn = x === '1'; const g = ctx.game(); if (g) g.dmgNumbers = s.dn; });
    segPick('data-rm', (x) => { s.rm = x === '1'; ctx.applyMotion(); });
    segPick('data-wx', (x) => { s.weather = x; if (!opts.inBattle) ctx.previewWeather(x); });
    m.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((r) => {
      r.addEventListener('input', () => {
        const k = r.dataset.vol as 'master' | 'fx' | 'music'; ctx.vol()[k] = +r.value;
        if (k === 'music') s.music = +r.value > 0;
        r.nextElementSibling!.textContent = Math.round(+r.value * 100) + '%'; ctx.persist(); ctx.applySound();
      });
      r.addEventListener('change', () => sfx.click());
    });
    const sens = m.querySelector<HTMLInputElement>('.sens')!;
    sens.addEventListener('input', () => { s.sens = +sens.value; const g = ctx.game(); if (g) g.sensitivity = s.sens; sens.nextElementSibling!.textContent = s.sens.toFixed(2); ctx.persist(); });
  });
}
