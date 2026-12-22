// Every weapon and gadget: the numbers. Models are in guns.ts, attachments in attach.ts, what the gadgets do in gear.ts.
// Seven ids (rifle, smg, carbine, lmg, scatter, dmr, rail) are older than the guns behind them: saves use them, so they stay.
import type { FlashKind } from './fx';

export interface Weapon {
  id: string; name: string; desc: string; mag: number; rate: number; dmg: number; pellets: number; reload: number; spread: number;
  range: number; falloff: number; zoomFov: number; recoil: number; head: number;
  botRate: number; botDmg: number; botRange: number;
  mode: 'auto' | 'semi' | 'burst'; burst?: number; burstCd?: number; // burst: rounds per trigger pull + pause after
  kick: number; // camera kick per shot (radians, recovers)
  bloom: number; // extra spread added per shot (first shot is accurate)
  botW: number; // how often bots pick it
  kind: 'rifle' | 'smg' | 'carbine' | 'lmg' | 'scatter' | 'dmr' | 'rail' | 'pistol' | 'launcher' | 'bow'; // how it handles, looks and shows in the kill feed
  pistol?: boolean;
  res?: number; // spare rounds (default: five magazines, four for pistols)
  move?: number; // walking speed with it in the hands
  steady?: number; // how much walking opens the spread (1 = normal)
  brace?: boolean; // heavy gun: wild from the hip, calm when crouched or rested on cover
  silent?: boolean; // enemies who are hit rarely notice where it came from
  veh?: number; // damage to vehicles
  shot?: Gadget; // fires this instead of bullets
  // workshop (attach.ts): attachments, model key, ADS speed and hip-fire multipliers, suppressed
  att?: import('./guns').Att; key?: string; adsMul?: number; hipMul?: number; sup?: boolean;
}
export interface Gadget { id: string; name: string; desc: string; count: number; speed: number; grav: number; radius: number; dmg: number; vMul: number; bolt?: boolean; thrown?: boolean; facts?: string }

export const M79_SHOT: Gadget = { id: 'm79', name: 'M79', desc: '', count: 0, speed: 46, grav: 13, radius: 4.6, dmg: 105, vMul: 0.9 };
export const BOLT: Gadget = { id: 'xbow', name: 'CROSSBOW', desc: '', count: 0, speed: 95, grav: 7, radius: 0, dmg: 100, vMul: 0, bolt: true };

export const PRIMARIES: Weapon[] = [
  // assault rifles
  { id: 'm4', name: 'M4A1', desc: 'Accurate and easy to control', kind: 'rifle', mode: 'auto', mag: 30, rate: 11.5, dmg: 20, pellets: 1, reload: 1.6, spread: 0.006, bloom: 0.002, kick: 0.005, range: 270, falloff: 100, zoomFov: 47, recoil: 0.3, head: 2, botRate: 8, botDmg: 15, botRange: 100, botW: 24 },
  { id: 'ak47', name: 'AK-47', desc: 'Four hits are enough, but it climbs', kind: 'rifle', mode: 'auto', mag: 30, rate: 10, dmg: 26, pellets: 1, reload: 1.9, spread: 0.009, bloom: 0.003, kick: 0.0095, range: 260, falloff: 95, zoomFov: 50, recoil: 0.42, head: 2, botRate: 7, botDmg: 18, botRange: 95, botW: 24 },
  { id: 'carbine', name: 'M16A4', desc: 'Three-round bursts that hit far away', kind: 'carbine', mode: 'burst', burst: 3, burstCd: 0.3, mag: 30, rate: 16, dmg: 26, pellets: 1, reload: 1.7, spread: 0.0045, bloom: 0.0015, kick: 0.007, range: 300, falloff: 130, zoomFov: 44, recoil: 0.3, head: 2, botRate: 6.5, botDmg: 18, botRange: 105, botW: 14 },
  { id: 'rifle', name: 'AUG A3', desc: 'Stays accurate while you move', kind: 'rifle', mode: 'auto', mag: 30, rate: 10.5, dmg: 20, pellets: 1, reload: 2.1, spread: 0.0065, bloom: 0.0018, kick: 0.0045, range: 260, falloff: 90, zoomFov: 46, recoil: 0.26, head: 2, steady: 0.25, botRate: 7.5, botDmg: 16, botRange: 95, botW: 16 },
  { id: 'g3', name: 'G3', desc: 'Heavy battle rifle: three hits, hard kick', kind: 'rifle', mode: 'auto', mag: 20, rate: 8, dmg: 36, pellets: 1, reload: 2.2, spread: 0.006, bloom: 0.0045, kick: 0.017, range: 320, falloff: 140, zoomFov: 46, recoil: 0.65, head: 2, move: 0.96, botRate: 5, botDmg: 25, botRange: 110, botW: 8 },
  // submachine guns
  { id: 'mp5', name: 'MP5', desc: 'Smooth and quiet on the shoulder', kind: 'smg', mode: 'auto', mag: 30, rate: 13.5, dmg: 19, pellets: 1, reload: 1.5, spread: 0.011, bloom: 0.0016, kick: 0.0032, range: 200, falloff: 22, zoomFov: 50, recoil: 0.2, head: 1.7, move: 1.04, botRate: 11, botDmg: 11, botRange: 60, botW: 16 },
  { id: 'smg', name: 'P90', desc: '50 rounds, never stops firing', kind: 'smg', mode: 'auto', mag: 50, rate: 15, dmg: 17, pellets: 1, reload: 2.3, spread: 0.014, bloom: 0.0014, kick: 0.0036, range: 200, falloff: 20, zoomFov: 52, recoil: 0.2, head: 1.6, move: 1.04, botRate: 12, botDmg: 10, botRange: 60, botW: 10 },
  { id: 'mac10', name: 'MAC-10', desc: 'Empties itself in a second and a half', kind: 'smg', mode: 'auto', mag: 32, rate: 20, dmg: 17, pellets: 1, reload: 1.35, spread: 0.026, bloom: 0.0012, kick: 0.0062, range: 120, falloff: 12, zoomFov: 54, recoil: 0.26, head: 1.4, move: 1.08, adsMul: 1.25, botRate: 14, botDmg: 10, botRange: 34, botW: 6 },
  // shotguns and close work
  { id: 'm870', name: 'M870', desc: 'Pump shotgun, 7 shells', kind: 'scatter', mode: 'semi', mag: 7, rate: 1.25, dmg: 14, pellets: 8, reload: 2.6, spread: 0.055, bloom: 0, kick: 0.055, range: 75, falloff: 20, zoomFov: 56, recoil: 1.2, head: 1.3, botRate: 1.2, botDmg: 55, botRange: 28, botW: 12 },
  { id: 'dbl', name: 'DOUBLE BARREL', desc: 'Two barrels, one chance', kind: 'scatter', mode: 'semi', mag: 2, res: 26, rate: 4.5, dmg: 13, pellets: 14, reload: 2.0, spread: 0.07, bloom: 0, kick: 0.075, range: 60, falloff: 15, zoomFov: 58, recoil: 1.6, head: 1.2, botRate: 1, botDmg: 70, botRange: 22, botW: 0 },
  { id: 'scatter', name: 'AA-12', desc: 'Automatic shotgun with a drum', kind: 'scatter', mode: 'auto', mag: 14, rate: 4.4, dmg: 9, pellets: 9, reload: 3.0, spread: 0.075, bloom: 0.002, kick: 0.024, range: 60, falloff: 16, zoomFov: 56, recoil: 0.8, head: 1.2, move: 0.94, botRate: 3, botDmg: 26, botRange: 26, botW: 5 },
  { id: 'lever', name: 'M1894', desc: 'Lever rifle: two hits, one to the head', kind: 'dmr', mode: 'semi', mag: 8, res: 48, rate: 1.75, dmg: 58, pellets: 1, reload: 2.4, spread: 0.005, bloom: 0.002, kick: 0.03, range: 260, falloff: 85, zoomFov: 46, recoil: 0.9, head: 2, move: 1.04, adsMul: 1.2, botRate: 1.3, botDmg: 40, botRange: 80, botW: 5 },
  // machine guns
  { id: 'lmg', name: 'RPK', desc: 'A drum of 75 you can run with', kind: 'lmg', mode: 'auto', mag: 75, res: 225, rate: 10, dmg: 21, pellets: 1, reload: 3.0, spread: 0.011, bloom: 0.0014, kick: 0.007, range: 260, falloff: 95, zoomFov: 50, recoil: 0.32, head: 1.7, move: 0.95, botRate: 8, botDmg: 14, botRange: 90, botW: 9 },
  { id: 'm249', name: 'M249', desc: '100 rounds to keep heads down', kind: 'lmg', mode: 'auto', mag: 100, res: 300, rate: 13, dmg: 18, pellets: 1, reload: 4.0, spread: 0.015, bloom: 0.0012, kick: 0.0055, range: 240, falloff: 85, zoomFov: 50, recoil: 0.32, head: 1.6, move: 0.9, botRate: 9, botDmg: 12, botRange: 85, botW: 7 },
  { id: 'mg3', name: 'MG3', desc: 'Crouch or rest it on cover, then hold the trigger', kind: 'lmg', mode: 'auto', mag: 120, res: 240, rate: 19, dmg: 19, pellets: 1, reload: 4.6, spread: 0.02, bloom: 0.0012, kick: 0.0085, range: 300, falloff: 120, zoomFov: 50, recoil: 0.4, head: 1.6, move: 0.82, brace: true, botRate: 12, botDmg: 11, botRange: 95, botW: 4 },
  // long range
  { id: 'svd', name: 'SVD', desc: 'Marksman rifle with a 3x scope', kind: 'dmr', mode: 'semi', mag: 10, rate: 3.5, dmg: 51, pellets: 1, reload: 2.2, spread: 0.003, bloom: 0.0045, kick: 0.024, range: 360, falloff: 170, zoomFov: 30, recoil: 0.85, head: 2.1, botRate: 1.6, botDmg: 34, botRange: 115, botW: 8 },
  { id: 'dmr', name: 'VSS', desc: 'Silent: few will know where it came from', kind: 'dmr', mode: 'auto', mag: 20, rate: 7.5, dmg: 30, pellets: 1, reload: 2.0, spread: 0.005, bloom: 0.004, kick: 0.012, range: 220, falloff: 70, zoomFov: 30, recoil: 0.45, head: 2, silent: true, sup: true, botRate: 3, botDmg: 24, botRange: 95, botW: 5 },
  { id: 'm24', name: 'M24', desc: 'Bolt-action sniper rifle, 8x scope', kind: 'rail', mode: 'semi', mag: 5, res: 30, rate: 0.8, dmg: 95, pellets: 1, reload: 2.8, spread: 0.002, bloom: 0, kick: 0.065, range: 420, falloff: 999, zoomFov: 18, recoil: 1.5, head: 1.8, botRate: 0.7, botDmg: 50, botRange: 130, botW: 7 },
  { id: 'rail', name: 'M82', desc: 'Half-inch rounds: stops soldiers and trucks', kind: 'rail', mode: 'semi', mag: 5, res: 20, rate: 1.1, dmg: 130, pellets: 1, reload: 3.6, spread: 0.0025, bloom: 0, kick: 0.095, range: 420, falloff: 999, zoomFov: 18, recoil: 1.6, head: 1.5, move: 0.8, adsMul: 0.8, veh: 2.2, botRate: 0.8, botDmg: 45, botRange: 130, botW: 0 },
  // something else
  { id: 'xbow', name: 'CROSSBOW', desc: 'One silent bolt that drops with distance', kind: 'bow', mode: 'semi', mag: 1, res: 18, rate: 3, dmg: 100, pellets: 1, reload: 1.5, spread: 0.002, bloom: 0, kick: 0.012, range: 200, falloff: 999, zoomFov: 44, recoil: 0.4, head: 2, move: 1.03, silent: true, shot: BOLT, botRate: 1, botDmg: 40, botRange: 60, botW: 0 },
  { id: 'm79', name: 'M79', desc: 'Lobs one grenade at a time', kind: 'launcher', mode: 'semi', mag: 1, res: 11, rate: 3, dmg: 105, pellets: 1, reload: 2.3, spread: 0.004, bloom: 0, kick: 0.04, range: 160, falloff: 999, zoomFov: 54, recoil: 1.3, head: 1, move: 0.96, shot: M79_SHOT, botRate: 1, botDmg: 40, botRange: 60, botW: 0 },
];
/** side arms: key 2, own magazine and spare rounds; bots don't use them */
export const SECONDARIES: Weapon[] = [
  { id: 'm1911', name: 'M1911', desc: '8 heavy rounds', kind: 'pistol', pistol: true, mode: 'semi', mag: 8, rate: 6, dmg: 32, pellets: 1, reload: 1.3, spread: 0.008, bloom: 0.006, kick: 0.018, range: 160, falloff: 40, zoomFov: 55, recoil: 0.5, head: 2, move: 1.08, botRate: 3, botDmg: 14, botRange: 50, botW: 0 },
  { id: 'm9', name: 'M9', desc: '15 rounds, quick to fire', kind: 'pistol', pistol: true, mode: 'semi', mag: 15, rate: 7.5, dmg: 24, pellets: 1, reload: 1.3, spread: 0.008, bloom: 0.004, kick: 0.012, range: 160, falloff: 40, zoomFov: 55, recoil: 0.4, head: 2, move: 1.08, botRate: 3, botDmg: 12, botRange: 50, botW: 0 },
  { id: 'm93r', name: 'M93R', desc: 'Three-round bursts from one hand', kind: 'pistol', pistol: true, mode: 'burst', burst: 3, burstCd: 0.28, mag: 20, rate: 18, dmg: 18, pellets: 1, reload: 1.5, spread: 0.01, bloom: 0.004, kick: 0.01, range: 150, falloff: 35, zoomFov: 55, recoil: 0.35, head: 1.8, move: 1.08, botRate: 3, botDmg: 12, botRange: 50, botW: 0 },
  { id: 'revolver', name: '.357 REVOLVER', desc: '6 rounds, two hits', kind: 'pistol', pistol: true, mode: 'semi', mag: 6, rate: 2.6, dmg: 54, pellets: 1, reload: 2.2, spread: 0.006, bloom: 0.01, kick: 0.035, range: 180, falloff: 55, zoomFov: 54, recoil: 0.9, head: 2, move: 1.06, botRate: 2, botDmg: 20, botRange: 50, botW: 0 },
  { id: 'sawn', name: 'SAWN-OFF', desc: 'A shotgun in the pocket, two shells', kind: 'scatter', pistol: true, mode: 'semi', mag: 2, res: 12, rate: 5, dmg: 13, pellets: 12, reload: 1.9, spread: 0.095, bloom: 0, kick: 0.08, range: 35, falloff: 8, zoomFov: 60, recoil: 1.5, head: 1.1, move: 1.05, botRate: 1, botDmg: 50, botRange: 18, botW: 0 },
  { id: 'magnum', name: '.50 HAND CANNON', desc: '7 rounds, huge kick', kind: 'pistol', pistol: true, mode: 'semi', mag: 7, rate: 2.2, dmg: 62, pellets: 1, reload: 1.8, spread: 0.007, bloom: 0.012, kick: 0.045, range: 190, falloff: 60, zoomFov: 54, recoil: 1.1, head: 2, move: 1.05, botRate: 2, botDmg: 22, botRange: 55, botW: 0 },
];
export const GADGETS: Gadget[] = [
  { id: 'rocket', name: 'ROCKET LAUNCHER', desc: 'Three rockets for vehicles and walls', count: 3, speed: 70, grav: 2, radius: 6.5, dmg: 130, vMul: 2.2 },
  { id: 'grenade', name: 'GRENADES', desc: 'Five grenades to throw', count: 5, speed: 26, grav: 22, radius: 5.5, dmg: 110, vMul: 1.2, thrown: true },
  { id: 'smoke', name: 'SMOKE GRENADES', desc: 'Nobody sees through the cloud, bots included', count: 3, speed: 24, grav: 20, radius: 6, dmg: 0, vMul: 0, thrown: true, facts: 'Covers 12 m for 14 seconds' },
  { id: 'charge', name: 'REMOTE CHARGE', desc: 'Throw it, walk away, fire again to set it off', count: 3, speed: 13, grav: 20, radius: 7.5, dmg: 190, vMul: 2.6, thrown: true },
  { id: 'stinger', name: 'STINGER', desc: 'Follows helicopters and jets, flies straight otherwise', count: 3, speed: 62, grav: 0, radius: 5.5, dmg: 120, vMul: 4 },
  { id: 'ammobox', name: 'AMMO BOX', desc: 'Refills you and everyone around it', count: 2, speed: 6, grav: 20, radius: 4, dmg: 0, vMul: 0, thrown: true, facts: 'Stays for 40 seconds, reaches 4 m' },
];
export const SHELL: Gadget = { id: 'shell', name: 'SHELL', desc: '', count: 0, speed: 120, grav: 5, radius: 7, dmg: 220, vMul: 1.6 };
export const gadgetById = (id: string) => GADGETS.find((g) => g.id === id) ?? GADGETS[0];
export const NADE = GADGETS[1], SMOKE = GADGETS[2];
export const RIFLE = PRIMARIES[0];
export const primById = (id: string) => PRIMARIES.find((w) => w.id === id) ?? RIFLE;

export const kindOf = (w: Weapon) => w.kind;
/** model key (gun + attachments) */
export const gk = (w: Weapon) => w.key ?? w.id;
/** spare rounds a fresh soldier carries */
export const spare = (w: Weapon) => w.res ?? w.mag * (w.pistol ? 4 : 5);
const FLASH: Record<Weapon['kind'], FlashKind> = { rifle: 'rifle', smg: 'smg', carbine: 'carbine', lmg: 'lmg', scatter: 'scatter', dmr: 'dmr', rail: 'rail', pistol: 'smg', launcher: 'lmg', bow: 'smg' };
export const fxKind = (w: Weapon): FlashKind => FLASH[w.kind];
/** which way a gun is fired: how much of its spread is left when aiming, and how wild it is from the hip */
export const aimSpread = (w: Weapon) => w.kind === 'rail' ? 0 : w.kind === 'scatter' ? 0.75 : w.kind === 'dmr' ? 0.15 : w.kind === 'smg' ? 0.45 : 0.3;
export const hipSpread = (w: Weapon) => (w.kind === 'rail' ? 14 : w.kind === 'dmr' ? 5 : w.kind === 'scatter' ? 1 : w.kind === 'smg' || w.kind === 'pistol' ? 1.15 : w.kind === 'lmg' ? 1.9 : 1.7) * (w.hipMul ?? 1);

/** a gun for a bot, only among those whose model has arrived */
export function botGun(ready: (id: string) => boolean): Weapon {
  const list = PRIMARIES.filter((w) => w.botW > 0 && ready(w.id)); if (!list.length) return RIFLE;
  let r = Math.random() * list.reduce((a, w) => a + w.botW, 0); for (const w of list) if ((r -= w.botW) <= 0) return w; return list[0];
}
