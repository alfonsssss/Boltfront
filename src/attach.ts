// Weapon workshop: attachments per gun (optic, muzzle, underbarrel, magazine). The choice is saved per weapon id
// (save.att[id]), earned with kills (ladder) and turned into a modified copy of the weapon (stats) plus a model key (guns.ts builds the parts).
import type { Weapon } from './game';
import { gunKey, defaultOptic, FINISHES, finishOf, type Att, type OpticId, type MuzzleId, type UnderId, type MagId } from './guns';

export interface AttOpt<T extends string> { id: T; name: string; desc: string }
export const OPTICS: AttOpt<OpticId>[] = [
  { id: 'iron', name: 'IRON SIGHTS', desc: 'Open view, fastest aim' },
  { id: 'dot', name: 'RED DOT', desc: 'Precise dot, thin round frame' },
  { id: 'holo', name: 'HOLO SIGHT', desc: 'Ring and dot in a wide window' },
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
export type Slot = 'o' | 'm' | 'u' | 'g' | 'f';
export const SLOTS: { k: Slot; name: string; list: AttOpt<string>[] }[] = [
  { k: 'o', name: 'OPTIC', list: OPTICS }, { k: 'm', name: 'MUZZLE', list: MUZZLES }, { k: 'u', name: 'UNDERBARREL', list: UNDERS }, { k: 'g', name: 'MAGAZINE', list: MAGS },
  { k: 'f', name: 'FINISH', list: [{ id: 'std', name: 'STANDARD', desc: 'As issued' }, ...Object.entries(FINISHES).map(([id, f]) => ({ id, name: f.name.toUpperCase(), desc: 'Only for soldiers who mastered this weapon' }))] },
];
const PISTOL_OPT: OpticId[] = ['iron', 'dot'];
/** which options a weapon accepts in a slot */
export function allowed(w: Weapon, k: Slot): string[] {
  const own = w.kind === 'bow' || w.kind === 'launcher' || w.id === 'dbl' || w.id === 'sawn'; // single and break-open guns: no muzzle, magazine or grip to change
  if (k === 'f') return ['std', finishOf(w.id)];
  if (k === 'o') return w.kind === 'launcher' || w.id === 'sawn' ? ['iron'] : w.pistol || w.kind === 'scatter' ? PISTOL_OPT : w.kind === 'smg' || w.kind === 'bow' ? ['iron', 'dot', 'holo', 'x3'] : OPTICS.map((o) => o.id);
  if (k === 'u') return own || w.brace || w.id === 'rail' ? ['none'] : w.pistol || w.kind === 'scatter' || ['rifle', 'smg', 'mac10', 'lever'].includes(w.id) ? ['none', 'laser'] : UNDERS.map((o) => o.id);
  if (k === 'm') return own || w.silent || w.id === 'rail' ? ['none'] : MUZZLES.map((o) => o.id);
  return own || w.id === 'lever' ? ['std'] : MAGS.map((o) => o.id);
}
/** what a weapon earns with kills, in order; the finish comes last */
const ORDER: [Slot, string][] = [['o', 'dot'], ['u', 'laser'], ['g', 'ext'], ['m', 'comp'], ['o', 'holo'], ['u', 'vg'], ['o', 'x3'], ['g', 'fast'], ['m', 'sup'], ['u', 'ag'], ['o', 'x8']];
const KILLS = [3, 8, 15, 24, 35, 48, 62, 78, 95, 112, 130];
export interface Step { k: Slot; id: string; name: string; kills: number }
export function ladder(w: Weapon): Step[] {
  const list = ORDER.filter(([k, id]) => allowed(w, k).includes(id) && !(k === 'o' && id === defaultOptic(w.id))); const nm = (k: Slot, id: string) => SLOTS.find((s) => s.k === k)!.list.find((o) => o.id === id)!.name.toLowerCase();
  const o: Step[] = list.map(([k, id], i) => ({ k, id, name: nm(k, id), kills: KILLS[i] })), f = finishOf(w.id);
  o.push({ k: 'f', id: f, name: `${FINISHES[f].name.toLowerCase()} finish`, kills: list.length ? KILLS[list.length - 1] + 20 : 30 }); return o;
}
export const stepOf = (w: Weapon, k: Slot, id: string) => ladder(w).find((s) => s.k === k && s.id === id);
export const nextStep = (w: Weapon, kills: number) => ladder(w).find((s) => s.kills > kills);

export const current = (w: Weapon, a: Att | undefined, k: Slot): string => (a?.[k] as string) ?? (k === 'o' ? defaultOptic(w.id) : k === 'm' || k === 'u' ? 'none' : 'std');

const FOV: Record<OpticId, number> = { iron: 48, dot: 42, holo: 42, x3: 30, x8: 18 };
const ADS: Record<OpticId, number> = { iron: 1.15, dot: 1, holo: 1, x3: 0.85, x8: 0.7 };
/** weapon with the attachments' effects applied (and the model key) */
export function applyAtt(base: Weapon, a: Att | undefined): Weapon {
  const at: Att = {}; for (const s of SLOTS) { const v = a?.[s.k]; if (v && allowed(base, s.k).includes(v)) (at as any)[s.k] = v; }
  const o = (at.o ?? defaultOptic(base.id)) as OpticId;
  const w: Weapon = { ...base, att: at, key: gunKey(base.id, at), zoomFov: base.pistol ? Math.max(FOV[o], 48) : at.o ? FOV[o] : base.zoomFov, adsMul: ADS[o] * (base.adsMul ?? 1), hipMul: o === 'x8' ? 1.2 : 1 };
  if (at.m === 'sup') { w.sup = true; w.falloff *= 0.85; w.range *= 0.92; }
  else if (at.m === 'comp') { w.kick *= 0.7; w.recoil *= 0.75; }
  if (at.u === 'vg') { w.kick *= 0.85; w.bloom *= 0.75; }
  else if (at.u === 'ag') w.adsMul = (w.adsMul ?? 1) * 1.3;
  else if (at.u === 'laser') w.hipMul = (w.hipMul ?? 1) * 0.65;
  if (at.g === 'ext') { w.mag = Math.round(base.mag * 1.5); w.reload *= 1.2; }
  else if (at.g === 'fast') w.reload *= 0.7;
  return w;
}
