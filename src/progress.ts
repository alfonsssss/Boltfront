// Ranks (30), XP curve and what each rank unlocks: classes, weapons, gadgets and robot skins.
export const RANKS = [
  'Recruit', 'Private', 'Private II', 'Corporal', 'Corporal II', 'Sergeant', 'Sergeant II', 'Staff Sergeant', 'Lieutenant', 'Lieutenant II',
  'First Lieutenant', 'Captain', 'Captain II', 'Senior Captain', 'Major', 'Major II', 'Senior Major', 'Colonel', 'Colonel II', 'Senior Colonel',
  'Commander', 'Commander II', 'Senior Commander', 'Brigadier', 'Brigadier II', 'General', 'General II', 'Field General', 'Marshal', 'Warlord',
];
/** XP needed for rank index i: rank 2 inside the first battle (~1.2k), rank 5 after ~5 battles (~10k) */
export const rankXp = (i: number) => (i <= 0 ? 0 : Math.round((767 * i + 433 * i * i) / 50) * 50);
export function rankOf(xp: number) { let i = 0; while (i < RANKS.length - 1 && xp >= rankXp(i + 1)) i++; return i; }

export type UnlockKind = 'kit' | 'prim' | 'gad' | 'skin' | 'sec';
export interface Unlock { id: string; kind: UnlockKind; name: string; rank: number } // rank = index (0 = rank 1)
export const SKIN_NAMES: Record<string, string> = {
  standard: 'Tide Standard', desert: 'Desert Camo', arctic: 'Arctic Digital', night: 'Night Ops', jungle: 'Jungle Camo', crimson: 'Crimson Tiger',
  gunmetal: 'Gunmetal', urban: 'Urban Digital', hazard: 'Hazard Stripes', ocean: 'Ocean Camo', violet: 'Violet Visor', carbon: 'Carbon Weave',
  copper: 'Copper', bone: 'Bone & Gold', toxic: 'Toxic', steel: 'Brushed Steel', polar: 'Polar Digital', obsidian: 'Obsidian', chrome: 'Chrome',
  royal: 'Royal', gold: 'Solid Gold',
};
export const UNLOCKS: Unlock[] = [
  { id: 'assault', kind: 'kit', name: 'Assault class', rank: 0 }, { id: 'rifle', kind: 'prim', name: 'Pulse Rifle', rank: 0 }, { id: 'smg', kind: 'prim', name: 'Storm SMG', rank: 0 },
  { id: 'm4', kind: 'prim', name: 'M4A1', rank: 0 }, { id: 'm1911', kind: 'sec', name: 'M1911', rank: 0 }, { id: 'm9', kind: 'sec', name: 'M9', rank: 0 },
  { id: 'ak47', kind: 'prim', name: 'AK-47', rank: 1 }, { id: 'mp5', kind: 'prim', name: 'MP5', rank: 2 }, { id: 'medic', kind: 'kit', name: 'Medic class', rank: 2 },
  { id: 'm870', kind: 'prim', name: 'M870', rank: 3 }, { id: 'm93r', kind: 'sec', name: 'M93R', rank: 3 }, { id: 'pilot', kind: 'kit', name: 'Drone Pilot class', rank: 4 },
  { id: 'svd', kind: 'prim', name: 'SVD', rank: 5 }, { id: 'revolver', kind: 'sec', name: '.357 Revolver', rank: 5 }, { id: 'm249', kind: 'prim', name: 'M249', rank: 7 },
  { id: 'magnum', kind: 'sec', name: '.50 Hand Cannon', rank: 8 }, { id: 'm24', kind: 'prim', name: 'M24', rank: 9 },
  { id: 'rocket', kind: 'gad', name: 'Rocket Launcher', rank: 0 }, { id: 'standard', kind: 'skin', name: SKIN_NAMES.standard, rank: 0 },
  { id: 'engineer', kind: 'kit', name: 'Engineer class', rank: 1 },
  { id: 'carbine', kind: 'prim', name: 'Trident Carbine', rank: 2 },
  { id: 'recon', kind: 'kit', name: 'Recon class', rank: 3 },
  { id: 'grenade', kind: 'gad', name: 'Arc Grenades', rank: 4 },
  { id: 'scatter', kind: 'prim', name: 'Scatter Cannon', rank: 5 },
  { id: 'heavy', kind: 'kit', name: 'Heavy class', rank: 6 },
  { id: 'lmg', kind: 'prim', name: 'Heavy Repeater', rank: 7 },
  { id: 'desert', kind: 'skin', name: SKIN_NAMES.desert, rank: 8 },
  { id: 'dmr', kind: 'prim', name: 'Volt Marksman', rank: 9 },
  { id: 'arctic', kind: 'skin', name: SKIN_NAMES.arctic, rank: 10 },
  { id: 'rail', kind: 'prim', name: 'Rail Lance', rank: 11 },
  ...['night', 'jungle', 'crimson', 'gunmetal', 'urban', 'hazard', 'ocean', 'violet', 'carbon', 'copper', 'bone', 'toxic', 'steel', 'polar', 'obsidian', 'chrome', 'royal', 'gold']
    .map((id, k) => ({ id, kind: 'skin' as UnlockKind, name: SKIN_NAMES[id], rank: 12 + k })),
];
export const unlockOf = (id: string) => UNLOCKS.find((u) => u.id === id);
/** unlocked by rank, or already owned from before the unlock system (old saves keep what they picked) */
export function isUnlocked(id: string, xp: number, owned: string[] = []) { const u = unlockOf(id); return !u || owned.includes(id) || u.rank <= rankOf(xp); }
export const unlocksAt = (rank: number) => UNLOCKS.filter((u) => u.rank === rank);
/** the next thing to unlock above the current rank */
export function nextUnlock(xp: number) { const r = rankOf(xp); const u = UNLOCKS.find((q) => q.rank > r); return u ? { u, left: rankXp(u.rank) - xp } : null; }
