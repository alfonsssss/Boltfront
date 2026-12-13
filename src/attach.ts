// Weapon workshop: attachments per gun (optic, muzzle, underbarrel, magazine). The choice is saved per weapon id
// (save.att[id]) and turned into a modified copy of the weapon (stats) plus a model key (guns.ts builds the parts).
import type { Weapon } from './game';
import { gunKey, defaultOptic, type Att, type OpticId, type MuzzleId, type UnderId, type MagId } from './guns';

export interface AttOpt<T extends string> { id: T; name: string; desc: string }
export const OPTICS: AttOpt<OpticId>[] = [
  { id: 'iron', name: 'IRON SIGHTS', desc: 'Open view, fastest aim' },
  { id: 'dot', name: 'RED DOT', desc: 'Small dot, clear view' },
  { id: 'holo', name: 'HOLO SIGHT', desc: 'Ring reticle in a wide window' },
  { id: 'x3', name: '3x SCOPE', desc: 'Mid-range zoom, slower aim' },
  { id: 'x8', name: '8x SCOPE', desc: 'Long-range zoom, slow aim' },
];
export const MUZZLES: AttOpt<MuzzleId>[] = [
  { id: 'none', name: 'STANDARD', desc: 'No muzzle device' },
  { id: 'sup', name: 'SUPPRESSOR', desc: 'Quiet shots, small flash, less range' },
  { id: 'comp', name: 'COMPENSATOR', desc: '30% less recoil kick' },
];
export const UNDERS: AttOpt<UnderId>[] = [
  { id: 'none', name: 'NONE', desc: 'Nothing under the barrel' },
  { id: 'vg', name: 'VERTICAL GRIP', desc: 'Less recoil and spread climb' },
  { id: 'ag', name: 'ANGLED GRIP', desc: 'Aim down sights 30% faster' },
  { id: 'laser', name: 'LASER', desc: 'Tighter hip fire' },
];
export const MAGS: AttOpt<MagId>[] = [
  { id: 'std', name: 'STANDARD MAG', desc: 'Normal size and reload' },
  { id: 'ext', name: 'EXTENDED MAG', desc: '+50% rounds, slower reload' },
  { id: 'fast', name: 'FAST MAG', desc: '30% faster reload' },
];
export type Slot = 'o' | 'm' | 'u' | 'g';
export const SLOTS: { k: Slot; name: string; list: AttOpt<string>[] }[] = [
  { k: 'o', name: 'OPTIC', list: OPTICS }, { k: 'm', name: 'MUZZLE', list: MUZZLES }, { k: 'u', name: 'UNDERBARREL', list: UNDERS }, { k: 'g', name: 'MAGAZINE', list: MAGS },
];
const PISTOL_OPT: OpticId[] = ['iron', 'dot'];
/** which options a weapon accepts in a slot */
export function allowed(w: Weapon, k: Slot): string[] {
  if (k === 'o') return w.pistol ? PISTOL_OPT : OPTICS.map((o) => o.id);
  if (k === 'u') return w.pistol ? ['none', 'laser'] : w.kind === 'scatter' && w.id !== 'scatter' ? ['none', 'laser'] : UNDERS.map((o) => o.id);
  if (k === 'm') return MUZZLES.map((o) => o.id);
  return MAGS.map((o) => o.id);
}
export const current = (w: Weapon, a: Att | undefined, k: Slot): string => (a?.[k] as string) ?? (k === 'o' ? defaultOptic(w.id) : k === 'm' || k === 'u' ? 'none' : 'std');

const FOV: Record<OpticId, number> = { iron: 50, dot: 47, holo: 46, x3: 30, x8: 18 };
const ADS: Record<OpticId, number> = { iron: 1.15, dot: 1, holo: 1, x3: 0.85, x8: 0.7 };
/** weapon with the attachments' effects applied (and the model key) */
export function applyAtt(base: Weapon, a: Att | undefined): Weapon {
  const at: Att = {}; for (const s of SLOTS) { const v = a?.[s.k]; if (v && allowed(base, s.k).includes(v)) (at as any)[s.k] = v; }
  const o = (at.o ?? defaultOptic(base.id)) as OpticId;
  const w: Weapon = { ...base, att: at, key: gunKey(base.id, at), zoomFov: base.pistol ? Math.max(FOV[o], 52) : FOV[o], adsMul: ADS[o], hipMul: o === 'x8' ? 1.2 : 1 };
  if (at.m === 'sup') { w.sup = true; w.falloff *= 0.85; w.range *= 0.92; }
  else if (at.m === 'comp') { w.kick *= 0.7; w.recoil *= 0.75; }
  if (at.u === 'vg') { w.kick *= 0.85; w.bloom *= 0.75; }
  else if (at.u === 'ag') w.adsMul = (w.adsMul ?? 1) * 1.3;
  else if (at.u === 'laser') w.hipMul = (w.hipMul ?? 1) * 0.65;
  if (at.g === 'ext') { w.mag = Math.round(base.mag * 1.5); w.reload *= 1.2; }
  else if (at.g === 'fast') w.reload *= 0.7;
  return w;
}
