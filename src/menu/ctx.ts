import type { Game } from '../game';
import type { Save } from '../save';
import type { DailySave } from '../daily';

/** Everything the menu screens need from the game shell (main.ts). */
export interface MenuCtx {
  readonly save: Save;
  persist(): void;
  overlay: HTMLElement;
  touch: boolean;
  /** is an item (class, weapon, gadget, skin) unlocked for this profile */
  unl(id: string): boolean;
  /** equip an item; false (and nothing changes) while it is locked */
  pick(kind: 'p' | 'q' | 'g' | 'k' | 's', id: string): boolean;
  game(): Game;
  /** rebuild the battle behind the menu (mode / battle settings changed) */
  newGame(): void;
  /** leave the menu and start playing (one click from home) */
  startPlay(): void;
  applySound(): void;
  vol(): { master: number; fx: number; music: number };
  applyMotion(): void;
  /** show a weather variant on the live island behind the menu */
  previewWeather(id: string): void;
  /** swap the map in place (terrain, nav, decor, a fresh battle behind the menu) */
  switchMap(id: string): Promise<void>;
  /** picture of a map (rendered from the game, public/maps) */
  mapImg(id: string): string;
  daily(): DailySave;
  rewardText(k: number): string;
  /** battle options changed in the menu: the battle is rebuilt on DEPLOY or when home shows again */
  dirty: boolean;
}

/** what a screen can open (wired in menu/index.ts, so screens don't import each other) */
export interface Nav {
  ctx: MenuCtx;
  router: import('./router').Router;
  open: { battle(): void; loadout(): void; skins(): void; workshop(): void; challenges(): void; settings(): void };
}
