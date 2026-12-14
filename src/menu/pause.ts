import type { Nav } from './ctx';
import type { Screen } from './router';
import { ICON } from './common';
import { openSettings } from './settings';

export interface PauseActions { canRedeploy: boolean; resume(): void; redeploy(): void; restart(): void; mainMenu(): void }

/** In-battle pause: same card style as the menu, and the same settings modal. */
export function pauseScreen(n: Nav, a: PauseActions): Screen {
  return {
    id: 'pause', cls: 'pause',
    html: () => `<div class="pcard">
        <h2>PAUSED</h2>
        <div class="pbody">
          <button class="mbig presume go">${ICON.play}<span>RESUME</span></button>
          <div class="pbtns">
            <button class="mbtn pset">${ICON.settings}<span>SETTINGS</span></button>
            ${a.canRedeploy ? `<button class="mbtn pload">${ICON.loadout}<span>CHANGE LOADOUT<small>counts as a death</small></span></button>` : ''}
            <button class="mbtn prestart"><span>RESTART BATTLE</span></button>
            <button class="mbtn pmenu"><span>MAIN MENU</span></button>
          </div>
        </div>
      </div>`,
    bind: (el) => {
      const on = (sel: string, f: () => void) => el.querySelector(sel)?.addEventListener('click', (e) => { e.stopPropagation(); f(); });
      on('.presume', a.resume);
      on('.pset', () => openSettings(n, { inBattle: true }));
      on('.pload', a.redeploy);
      on('.prestart', a.restart);
      on('.pmenu', a.mainMenu);
    },
  };
}
