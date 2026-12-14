import './menu.css';
import type { MenuCtx, Nav } from './ctx';
import { Router } from './router';
import { homeScreen } from './home';
import { modeScreen } from './mode';
import { mapScreen } from './map';
import { loadoutScreen } from './loadout';
import { skinsScreen } from './skins';
import { workshopScreen } from './workshop';
import { challengesScreen } from './challenges';
import { openSettings } from './settings';
import { pauseScreen, type PauseActions } from './pause';
import { respawnLoadout } from './respawn';

export type { MenuCtx } from './ctx';
export { nextHtml } from './common';

/** The main menu (home + play flow + loadout, skins, workshop, challenges, settings) and the pause screen. */
export function createMenu(ctx: MenuCtx) {
  const router = new Router(ctx);
  const n: Nav = {
    ctx, router,
    open: {
      mode: () => router.go(modeScreen(n)),
      map: () => router.go(mapScreen(n)),
      loadout: () => router.go(loadoutScreen(n)),
      skins: () => router.go(skinsScreen(n)),
      workshop: () => router.go(workshopScreen(n)),
      challenges: () => router.go(challengesScreen(n)),
      settings: () => openSettings(n),
    },
  };
  (window as any).__menu = n; // test hook (screenshots)
  return {
    router,
    home: () => {
      router.open(homeScreen(n), 'mhome');
      let o: string | null = null; try { o = sessionStorage.getItem('bf_open'); sessionStorage.removeItem('bf_open'); } catch {}
      if (o === 'map') n.open.map(); // back on the map screen after a map change reload
    },
    pause: (a: PauseActions) => router.open(pauseScreen(n, a), 'mpause'),
    /** the overlay is about to show something else (death, victory) or nothing */
    close: () => router.close(),
    respawn: respawnLoadout(ctx),
  };
}
