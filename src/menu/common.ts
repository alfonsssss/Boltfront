import { PRIMARIES, SECONDARIES, GADGETS, type Weapon, type GameMode, type BattleOpts } from '../game';
import { SKINS } from '../robot';
import { KITS } from '../kits';
import { RANKS, rankOf, rankXp, unlockOf, SKIN_NAMES } from '../progress';
import type { MenuCtx } from './ctx';

// Shared bits for the menu screens: names, lock tags, stat bars, icons and the mode illustrations.

export const MODES: { id: GameMode; name: string; line: string }[] = [
  { id: 'conquest', name: 'Conquest', line: 'Hold more of the five flags than the enemy.' },
  { id: 'frontline', name: 'Frontline', line: 'One flag at a time. Push the enemy back to their base.' },
  { id: 'waves', name: 'Waves', line: 'Defend the core and buy upgrades between the waves.' },
  { id: 'arms', name: 'Arms Race', line: 'Everyone for themselves. Each kill hands you the next gun, first through all 14 wins.' },
  { id: 'mission', name: 'Mission', line: 'You alone against a bunker full of guards. Get in and stop the launch.' },
];
export const modeName = (m: GameMode | undefined) => MODES.find((x) => x.id === (m ?? 'conquest'))!.name;
export const WEATHER: [string, string][] = [['random', 'Random'], ['sunset', 'Sunset'], ['fog', 'Mist'], ['storm', 'Storm'], ['night', 'Night']];
export const weatherName = (w: string | undefined) => (WEATHER.find(([v]) => v === (w ?? 'random')) ?? WEATHER[0])[1];
export const SETS: { key: keyof BattleOpts; label: string; vals: { v: any; t: string }[] }[] = [
  { key: 'teamSize', label: 'Soldiers per team', vals: [{ v: 8, t: '8' }, { v: 16, t: '16' }, { v: 22, t: '22' }, { v: 30, t: '30' }] },
  { key: 'difficulty', label: 'Difficulty', vals: [{ v: 0, t: 'Easy' }, { v: 1, t: 'Normal' }, { v: 2, t: 'Hard' }] },
  { key: 'tickets', label: 'Tickets', vals: [{ v: 150, t: '150' }, { v: 230, t: '230' }, { v: 350, t: '350' }] },
  { key: 'long', label: 'Match length', vals: [{ v: false, t: 'Short' }, { v: true, t: 'Long' }] },
  { key: 'vehicles', label: 'Vehicles', vals: [{ v: true, t: 'On' }, { v: false, t: 'Off' }] },
];

export const ALLW: Weapon[] = [...PRIMARIES, ...SECONDARIES];
export const weaponName = (id: string) => (ALLW.find((w) => w.id === id) ?? GADGETS.find((g) => g.id === id))?.name ?? id;
export const kitName = (id: string) => (KITS.find((k) => k.id === id) ?? KITS[0]).name;

// stat bars (relative to the best primary in each stat)
const st = (w: Weapon) => ({ dmg: Math.sqrt(w.dmg * w.pellets), rate: w.rate, range: w.range, ctl: 1 / (w.kick * 40 + w.spread * 30 + w.bloom * 60 + 0.2) });
const mx = { dmg: 0, rate: 0, range: 0, ctl: 0 };
for (const w of PRIMARIES) { const s = st(w); for (const k of Object.keys(mx) as (keyof typeof mx)[]) mx[k] = Math.max(mx[k], s[k]); }
export const statBars = (w: Weapon) => {
  const s = st(w);
  return `<div class="stats">${([['dmg', 'Damage'], ['rate', 'Fire rate'], ['range', 'Range'], ['ctl', 'Control']] as const).map(([k, l]) => `<div><span>${l}</span><i><em style="width:${Math.min(100, Math.round((s[k] / mx[k]) * 100))}%"></em></i></div>`).join('')}</div>`;
};

export const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/></svg>';
/** small "lock · Rank N" tag for a locked card */
export const lockTag = (ctx: MenuCtx, id: string) => ctx.unl(id) ? '' : `<div class="lock">${LOCK_SVG}Rank ${unlockOf(id)!.rank + 1}</div>`;
export const lk = (ctx: MenuCtx, id: string) => (ctx.unl(id) ? '' : 'locked');
export const swatch = (id: string) => `<i class="sw" style="background:linear-gradient(135deg,${SKINS[id].swatch[0]} 50%,${SKINS[id].swatch[1]} 50%)"></i>`;
export const skinName = (id: string) => SKIN_NAMES[id] ?? id;

export function rankInfo(xp: number) {
  const ri = rankOf(xp), last = ri >= RANKS.length - 1, next = last ? rankXp(ri) : rankXp(ri + 1), prev = rankXp(ri);
  return { ri, name: RANKS[ri], next, pct: last ? 100 : ((xp - prev) / (next - prev)) * 100 };
}
const s = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  play: s('<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z" fill="currentColor"/>'),
  loadout: s('<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>'),
  skins: s('<path d="M8.2 2.5 2.5 5.6l2.3 5.2 2.4-1.1V21.5h9.6V9.7l2.4 1.1 2.3-5.2-5.7-3.1c-.6 1.9-2.1 3.1-3.8 3.1s-3.2-1.2-3.8-3.1z" fill="currentColor"/>'),
  workshop: s('<path d="M15.2 2.8a5.2 5.2 0 0 0-5.6 6.9L2.9 16.4a2.3 2.3 0 0 0 3.3 3.3l6.7-6.7a5.2 5.2 0 0 0 6.9-5.6l-3.1 3.1-2.9-.8-.8-2.9z" fill="currentColor"/>'),
  challenges: s('<path d="M6.5 2.5h11V4h3.3v2.2a4.6 4.6 0 0 1-4.5 4.6A5.6 5.6 0 0 1 13.2 14v3.2h3.6v4.3H7.2v-4.3h3.6V14a5.6 5.6 0 0 1-3.1-3.2A4.6 4.6 0 0 1 3.2 6.2V4h3.3zm-1.2 3.6v.1a2.5 2.5 0 0 0 1.4 2.2 9 9 0 0 1-.2-2.3zm13.4 0h-1.2a9 9 0 0 1-.2 2.3 2.5 2.5 0 0 0 1.4-2.2z" fill="currentColor"/>'),
  settings: s('<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="4.2" stroke-dasharray="2.83 2.83"/><circle cx="12" cy="12" r="5.6" fill="none" stroke="currentColor" stroke-width="2.6"/>'),
  close: s('<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>'),
  back: s('<path d="M14.5 5 7.5 12l7 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  next: s('<path d="M9.5 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  clock: s('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 7v5.5l3.5 2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'),
  check: s('<path d="M4.5 12.5l5 5 10-11" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
};
/** two rank chevrons: the mark of the game (logo, boot screen, icon) */
export const MARK = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12.5 12 4l10 8.5v4L12 8 2 16.500zM2 19.500 12 11l10 8.500v4L12 15 2 23.500z" fill="currentColor"/></svg>';
export const LOGO = `<div class="mlogo">${MARK}<span>SQUAD ASSAULT</span></div>`;

/** stat bars in the new menu style (own class, so the old card styles don't apply) */
export const mstatBars = (w: Weapon) => statBars(w).replace('class="stats"', 'class="mstats"');
/** one line of facts under a weapon's name */
export const weaponFacts = (w: Weapon) => {
  const m = (w as any).mode as string, fire = m === 'auto' ? 'Automatic' : m === 'burst' ? `${(w as any).burst ?? 3}-round burst` : 'Semi-auto';
  return `${fire}, ${w.pellets > 1 ? `${w.pellets} pellets, ` : ''}${w.mag} rounds, reload ${w.reload.toFixed(1)} s`;
};
