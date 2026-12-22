// Ranks (30), XP curve and what each rank unlocks: classes, weapons, gadgets and uniforms.
export const RANKS = [
  'Recruit', 'Private', 'Private II', 'Corporal', 'Corporal II', 'Sergeant', 'Sergeant II', 'Staff Sergeant', 'Lieutenant', 'Lieutenant II',
  'First Lieutenant', 'Captain', 'Captain II', 'Senior Captain', 'Major', 'Major II', 'Senior Major', 'Colonel', 'Colonel II', 'Senior Colonel',
  'Commander', 'Commander II', 'Senior Commander', 'Brigadier', 'Brigadier II', 'General', 'General II', 'Field General', 'Marshal', 'Warlord',
];
/** XP needed for rank index i: the first rank inside the first battle, about one rank a battle for the first six, then slower */
export const rankXp = (i: number) => (i <= 0 ? 0 : Math.round((900 * i + 230 * i * i) / 50) * 50);
export function rankOf(xp: number) { let i = 0; while (i < RANKS.length - 1 && xp >= rankXp(i + 1)) i++; return i; }

export type UnlockKind = 'kit' | 'prim' | 'gad' | 'skin' | 'sec';
export interface Unlock { id: string; kind: UnlockKind; name: string; rank: number } // rank = index (0 = rank 1)
export const SKIN_NAMES: Record<string, string> = {
  standard: 'Tide Standard', desert: 'Desert Camo', arctic: 'Arctic Digital', night: 'Night Ops', jungle: 'Jungle Camo', crimson: 'Crimson Tiger',
  gunmetal: 'Gunmetal', urban: 'Urban Digital', hazard: 'Hazard Stripes', ocean: 'Ocean Camo', violet: 'Violet Visor', carbon: 'Carbon Weave',
  copper: 'Copper', bone: 'Bone & Gold', toxic: 'Toxic', steel: 'Brushed Steel', polar: 'Polar Digital', obsidian: 'Obsidian', chrome: 'Chrome',
  royal: 'Royal', gold: 'Solid Gold',
};
const U = (rank: number, kind: UnlockKind, ...list: [string, string?][]): Unlock[] => list.map(([id, name]) => ({ id, kind, rank, name: name ?? SKIN_NAMES[id] }));
// something new at every rank, and something to play with (not only a colour) up to rank 22
export const UNLOCKS: Unlock[] = [
  ...U(0, 'kit', ['assault', 'Assault class'], ['pilot', 'Drone Pilot class']), ...U(0, 'prim', ['m4', 'M4A1'], ['ak47', 'AK-47']), ...U(0, 'sec', ['m1911', 'M1911']), ...U(0, 'gad', ['rocket', 'Rocket launcher']), ...U(0, 'skin', ['standard']),
  ...U(1, 'prim', ['mp5', 'MP5']), ...U(1, 'kit', ['engineer', 'Engineer class']),
  ...U(2, 'prim', ['m870', 'M870 shotgun']), ...U(2, 'kit', ['medic', 'Medic class']),
  ...U(3, 'gad', ['grenade', 'Grenades']), ...U(3, 'prim', ['carbine', 'M16A4']),
  ...U(4, 'kit', ['recon', 'Recon class']), ...U(4, 'sec', ['m9', 'M9']),
  ...U(5, 'prim', ['lmg', 'RPK machine gun']), ...U(5, 'gad', ['smoke', 'Smoke grenades']),
  ...U(6, 'prim', ['dbl', 'Double barrel']), ...U(6, 'kit', ['heavy', 'Heavy class']),
  ...U(7, 'prim', ['svd', 'SVD']), ...U(7, 'sec', ['revolver', '.357 Revolver']),
  ...U(8, 'prim', ['smg', 'P90']), ...U(8, 'gad', ['charge', 'Remote charge']), ...U(8, 'skin', ['desert']),
  ...U(9, 'prim', ['rifle', 'AUG A3']), ...U(9, 'sec', ['m93r', 'M93R']),
  ...U(10, 'prim', ['lever', 'M1894 lever rifle']), ...U(10, 'skin', ['arctic']),
  ...U(11, 'prim', ['m24', 'M24 sniper rifle']), ...U(11, 'gad', ['ammobox', 'Ammo box']),
  ...U(12, 'prim', ['scatter', 'AA-12']), ...U(12, 'skin', ['night']),
  ...U(13, 'prim', ['g3', 'G3']), ...U(13, 'sec', ['sawn', 'Sawn-off']),
  ...U(14, 'prim', ['xbow', 'Crossbow']), ...U(14, 'skin', ['jungle']),
  ...U(15, 'prim', ['mac10', 'MAC-10']), ...U(15, 'gad', ['stinger', 'Stinger']),
  ...U(16, 'prim', ['m249', 'M249']), ...U(16, 'skin', ['crimson']),
  ...U(17, 'prim', ['dmr', 'VSS']), ...U(17, 'skin', ['gunmetal']),
  ...U(18, 'sec', ['magnum', '.50 Hand cannon']), ...U(18, 'skin', ['urban']),
  ...U(19, 'prim', ['m79', 'M79 grenade launcher']), ...U(19, 'skin', ['hazard']),
  ...U(20, 'prim', ['mg3', 'MG3']), ...U(20, 'skin', ['ocean']),
  ...U(21, 'skin', ['violet']), ...U(22, 'prim', ['rail', 'M82']), ...U(22, 'skin', ['carbon']),
  ...U(23, 'skin', ['copper'], ['bone']), ...U(24, 'skin', ['toxic']), ...U(25, 'skin', ['steel'], ['polar']), ...U(26, 'skin', ['obsidian']), ...U(27, 'skin', ['chrome']), ...U(28, 'skin', ['royal']), ...U(29, 'skin', ['gold']),
];
/** ranks things had before the arsenal was rebuilt: a profile from then keeps all it had reached */
const OLD: Record<string, number> = { rifle: 0, smg: 0, m9: 0, carbine: 2, mp5: 2, medic: 2, m870: 3, m93r: 3, recon: 3, grenade: 4, svd: 5, revolver: 5, scatter: 5, heavy: 6, m249: 7, lmg: 7, magnum: 8, desert: 8, m24: 9, dmr: 9, arctic: 10, rail: 11, night: 12, jungle: 13, crimson: 14, gunmetal: 15, urban: 16, hazard: 17, ocean: 18, violet: 19, carbon: 20, copper: 21, bone: 22, toxic: 23, steel: 24, polar: 25, obsidian: 26, chrome: 27, royal: 28, gold: 29, engineer: 1 };
export function oldUnlocks(xp: number) { let r = 0; while (r < 29 && xp >= Math.round((767 * (r + 1) + 433 * (r + 1) ** 2) / 50) * 50) r++; return Object.keys(OLD).filter((id) => OLD[id] <= r); }
export const unlockOf = (id: string) => UNLOCKS.find((u) => u.id === id);
/** unlocked by rank, or already owned from before the unlock system (old saves keep what they picked) */
export function isUnlocked(id: string, xp: number, owned: string[] = []) { const u = unlockOf(id); return !u || owned.includes(id) || u.rank <= rankOf(xp); }
export const unlocksAt = (rank: number) => UNLOCKS.filter((u) => u.rank === rank);
/** the next thing to unlock above the current rank */
export function nextUnlock(xp: number, owned: string[] = []) { const r = rankOf(xp); const u = UNLOCKS.find((q) => q.rank > r && !owned.includes(q.id)); return u ? { u, left: rankXp(u.rank) - xp } : null; }
