import { Platform } from './platform';
import { DEFAULT_OPTS, type BattleOpts } from './game';
import type { Att } from './guns';
import type { DailySave } from './daily';

/** The saved profile. New fields are always optional, so old saves load unchanged. */
export interface Save {
  /** start = the map picked by hand; without one every visit begins on the first map (Hotel Miramar). map = the one played last */
  tut?: boolean; map?: string; start?: string; weather?: string; startIn?: string; music?: boolean; xp10?: boolean; gfx?: number; rm?: boolean; dn?: boolean;
  xp: number; battles: number; wins: number; kills: number; sens: number; sound: boolean;
  prim: string; sec?: string; att?: Record<string, Att>; gad: string; kit: string; skin: string; owned: string[];
  waveBest?: number; back?: string; mis?: number[]; // back: the battle map to return to after the mission; mis: best mission time (s) per difficulty
   arms2?: boolean; wk?: Record<string, number>; // arms2: unlocks moved to the new arsenal; wk: kills with each weapon
  daily?: DailySave; opts: BattleOpts;
  vol?: { master: number; fx: number; music: number };
}
export const SAVE_KEY = 'boltfront_v1';
export function loadSave(): Save {
  const d: Save = { xp: 0, battles: 0, wins: 0, kills: 0, sens: 1, sound: true, prim: 'ak47', gad: 'rocket', kit: 'pilot', skin: 'standard', owned: undefined as any, opts: { ...DEFAULT_OPTS } };
  try { const s = Platform.getItem(SAVE_KEY); if (s) return { ...d, ...JSON.parse(s) }; } catch {}
  return d;
}
