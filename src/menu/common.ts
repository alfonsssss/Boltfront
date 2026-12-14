import { PRIMARIES, SECONDARIES, GADGETS, type Weapon, type GameMode, type BattleOpts } from '../game';
import { SKINS } from '../robot';
import { KITS } from '../kits';
import { RANKS, rankOf, rankXp, unlockOf, nextUnlock, SKIN_NAMES } from '../progress';
import type { MenuCtx } from './ctx';

// Shared bits for the menu screens: names, lock tags, stat bars, icons and the mode illustrations.

/** the island (the game has one map; the weather changes its look, light and sound) */
export const MODES: { id: GameMode; name: string; line: string }[] = [
  { id: 'conquest', name: 'CONQUEST', line: 'Capture and hold the five flags. Every flag you hold drains the enemy tickets.' },
  { id: 'frontline', name: 'FRONTLINE', line: 'One flag at a time. Push the front line across the island, or hold it.' },
  { id: 'waves', name: 'WAVES', line: 'Defend the core against growing waves. Buy upgrades between them.' },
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
const st = (w: Weapon) => ({ dmg: w.dmg * w.pellets, rate: w.rate, range: w.range, ctl: 1 / (w.kick * 40 + w.spread * 30 + w.bloom * 60 + 0.2) });
const mx = { dmg: 0, rate: 0, range: 0, ctl: 0 };
for (const w of PRIMARIES) { const s = st(w); for (const k of Object.keys(mx) as (keyof typeof mx)[]) mx[k] = Math.max(mx[k], s[k]); }
export const statBars = (w: Weapon) => {
  const s = st(w);
  return `<div class="stats">${([['dmg', 'DAMAGE'], ['rate', 'FIRE RATE'], ['range', 'RANGE'], ['ctl', 'CONTROL']] as const).map(([k, l]) => `<div><span>${l}</span><i><em style="width:${Math.min(100, Math.round((s[k] / mx[k]) * 100))}%"></em></i></div>`).join('')}</div>`;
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
/** the old "next unlock" box (death and victory screens) */
export const nextHtml = (xp: number) => {
  const n = nextUnlock(xp); if (!n) return '<div class="nxt">Everything unlocked</div>';
  const sw = n.u.kind === 'skin' ? swatch(n.u.id) : n.u.kind === 'kit' ? '' : `<canvas data-gun="${n.u.id}"></canvas>`;
  return `<div class="nxt">${sw}<div><span>NEXT UNLOCK · RANK ${n.u.rank + 1}</span><b>${n.u.name}</b><em>${n.left} XP left</em></div></div>`;
};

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
export const BOLT_SVG = '<svg class="bolt" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l3.2 6.6 7.3 1-5.3 5.1 1.3 7.2L12 18l-6.5 3.4 1.3-7.2L1.5 9.1l7.3-1z" fill="#ffc534" stroke="#1c2340" stroke-width="1.6" stroke-linejoin="round"/></svg>';
export const LOGO = `<div class="mlogo">SQUAD${BOLT_SVG}<i>ASSAULT</i></div>`;

// mode card illustrations (flat, same ink outline as the rest of the UI)
const ink = '#1c2340', t0 = '#19c9d6', t1 = '#ff7a1f';
const flag = (x: number, y: number, c: string) => `<path d="M${x} ${y}v-22" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/><path d="M${x + 1} ${y - 22}h15l-4 5 4 5h-15z" fill="${c}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
export const MODE_ART: Record<GameMode, string> = {
  conquest: `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice"><rect width="160" height="100" fill="#8fd0f5"/><circle cx="134" cy="22" r="10" fill="#ffc534" stroke="${ink}" stroke-width="2"/><path d="M-4 76q30-24 60-9t54-7 54 4v40H-4z" fill="#6fcf8a" stroke="${ink}" stroke-width="2.4"/><path d="M-4 88q42-11 84-2t84-4v22H-4z" fill="#f3dca0" stroke="${ink}" stroke-width="2.4"/>${flag(30, 72, t0)}${flag(78, 64, '#f8fbff')}${flag(124, 68, t1)}</svg>`,
  frontline: `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice"><rect width="160" height="100" fill="#9cc6ec"/><path d="M-4 70h168v34H-4z" fill="#e8cf8f" stroke="${ink}" stroke-width="2.4"/><path d="M80 8v92" stroke="${ink}" stroke-width="3" stroke-dasharray="7 5"/><path d="M16 46h38l-8-9m8 9-8 9" fill="none" stroke="${ink}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 46h38l-8-9m8 9-8 9" fill="none" stroke="${t0}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${flag(80, 70, '#ffc534')}<path d="M144 56h-38l8-9m-8 9 8 9" fill="none" stroke="${ink}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M144 56h-38l8-9m-8 9 8 9" fill="none" stroke="${t1}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  waves: `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice"><rect width="160" height="100" fill="#3d4f86"/><circle cx="80" cy="60" r="46" fill="none" stroke="${t1}" stroke-width="3" stroke-dasharray="6 6" opacity=".7"/><circle cx="80" cy="60" r="31" fill="none" stroke="${t1}" stroke-width="3" stroke-dasharray="6 6"/><path d="M-4 80h168v24H-4z" fill="#2a355f" stroke="${ink}" stroke-width="2"/><path d="M67 80V57l13-11 13 11v23z" fill="#f8fbff" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="80" cy="64" r="6" fill="${t0}" stroke="${ink}" stroke-width="2"/>${[[26, 44], [134, 40], [44, 20], [116, 18], [18, 70], [142, 68]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${t1}" stroke="${ink}" stroke-width="2"/>`).join('')}</svg>`,
};

/** stat bars in the new menu style (own class, so the old card styles don't apply) */
export const mstatBars = (w: Weapon) => statBars(w).replace('class="stats"', 'class="mstats"');
/** one line of facts under a weapon's name */
export const weaponFacts = (w: Weapon) => {
  const m = (w as any).mode as string, fire = m === 'auto' ? 'Automatic' : m === 'burst' ? `${(w as any).burst ?? 3}-round burst` : 'Semi-auto';
  return `${fire} · ${w.pellets > 1 ? `${w.pellets} pellets · ` : ''}Mag ${w.mag} · Reload ${w.reload.toFixed(1)} s`;
};
