// What every game event sounds like: weapons in layers, bullets, impacts per surface, casings, timed reloads,
// explosions, boots, vehicles and ambience. Samples come from the bank (public/sfx); whatever isn't loaded (or has no
// file) plays the old procedural voice instead, so the game is never silent.
import { buf, hasSlot } from './bank';
import {
  ctx, B, voice, playBuf, noiseTo, toneTo, rnd, distTo, listener, stopVoice, moveVoice, duck, tinnitus, onTick, noiseBuf,
  type P, type Voice,
} from './engine';
import { surfaceAt, type Surface } from './surface';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** loudness falloff with distance: ~-6 dB per doubling past 20 m, faded to nothing at the audible range */
const distGain = (d: number, range: number) => Math.pow(20 / (20 + d), 0.9) * (1 - clamp01((d - range * 0.75) / (range * 0.25)));
const att = (d: number, range: number) => Math.max(0, 1 - d / range) ** 1.5;

// ================= weapons =================
type GunT = 'pistol' | 'rifle' | 'smg' | 'carbine' | 'lmg' | 'shotgun' | 'dmr' | 'sniper' | 'rocket';
interface Gun { t: GunT; rate?: number; gain?: number; auto?: boolean; close?: string; range: number; super?: boolean }
const G = (t: GunT, range: number, o: Partial<Gun> = {}): Gun => ({ t, range, super: t !== 'pistol' && t !== 'smg' && t !== 'shotgun', ...o });
export const GUNS: Record<string, Gun> = {
  rifle: G('rifle', 420, { auto: true }), ak47: G('rifle', 440, { rate: 0.93, gain: 1.1, auto: true }), m4: G('rifle', 420, { rate: 1.04, auto: true }),
  smg: G('smg', 320, { rate: 1.04, auto: true }), mp5: G('smg', 300, { rate: 0.97, auto: true }),
  carbine: G('carbine', 420, { auto: true }), lmg: G('lmg', 480, { auto: true }), m249: G('lmg', 480, { rate: 1.02, auto: true }), mg: G('lmg', 460, { rate: 0.95, auto: true }),
  scatter: G('shotgun', 360, { rate: 0.95 }), m870: G('shotgun', 360), dmr: G('dmr', 500, { rate: 1.03 }), svd: G('dmr', 500, { rate: 0.96 }),
  rail: G('sniper', 600, { close: 'rail_close' }), m24: G('sniper', 600),
  m1911: G('pistol', 300, { rate: 0.94 }), m9: G('pistol', 280, { rate: 1.04 }), m93r: G('pistol', 280, { rate: 1.06 }),
  revolver: G('pistol', 340, { rate: 0.86, gain: 1.2 }), magnum: G('pistol', 360, { rate: 0.8, gain: 1.3 }),
  sup: G('smg', 70, { close: 'suppressed_close', gain: 0.8 }),
  rocket: G('rocket', 450),
};
/** gun id -> the type whose slots it uses (for preloading the player's weapon) */
export const gunSlots = (id: string) => { const g = GUNS[id] ?? GUNS.rifle; return [g.close ?? `${g.t}_close`, `${g.t}_mech`, `${g.t}_distant`, `${g.t}_far`, `${g.t}_tail`]; };

interface Emitter { last: number; closeV?: Voice | null; tailV?: Voice | null; tailG?: GainNode | null }
const emitters = new Map<unknown, Emitter>();
const shotLog: number[] = [];

// old procedural gunshot, used until the samples are in
const SYN: Record<string, { crack: number; body: number; bodyF: number; mech: number; tail: number; len: number; vol: number }> = {
  pistol: { crack: 2400, body: 0.55, bodyF: 600, mech: 3400, tail: 0.2, len: 0.08, vol: 0.5 }, rifle: { crack: 2600, body: 0.6, bodyF: 600, mech: 3000, tail: 0.3, len: 0.1, vol: 0.55 },
  smg: { crack: 3400, body: 0.38, bodyF: 850, mech: 4000, tail: 0.15, len: 0.06, vol: 0.42 }, carbine: { crack: 2200, body: 0.55, bodyF: 600, mech: 2800, tail: 0.25, len: 0.1, vol: 0.52 },
  lmg: { crack: 1800, body: 0.7, bodyF: 440, mech: 2200, tail: 0.3, len: 0.11, vol: 0.6 }, shotgun: { crack: 1250, body: 1.0, bodyF: 250, mech: 1700, tail: 0.5, len: 0.3, vol: 0.9 },
  dmr: { crack: 2900, body: 0.72, bodyF: 500, mech: 3400, tail: 0.42, len: 0.15, vol: 0.7 }, sniper: { crack: 3600, body: 0.85, bodyF: 380, mech: 2600, tail: 0.6, len: 0.2, vol: 0.85 },
  rocket: { crack: 900, body: 0.9, bodyF: 300, mech: 1500, tail: 0.5, len: 0.3, vol: 0.7 },
};
function synthShot(v: Voice, t: GunT, A: number, dist: number) {
  const s = SYN[t] ?? SYN.rifle;
  noiseTo(v, 0.035 + s.len * 0.25, s.crack, 0.8, A * 0.9, 'highpass');
  noiseTo(v, s.len * 1.6, s.bodyF, 0.7, A * s.body, 'lowpass'); toneTo(v, s.bodyF * 0.35, 40, s.len * 1.5, A * 0.35 * s.body, 'sine');
  if (dist < 20) { toneTo(v, s.mech, s.mech * 0.7, 0.018, A * 0.12, 'square', 0.028); noiseTo(v, 0.025, s.mech * 1.2, 3, A * 0.15, 'bandpass', 0.03); }
  noiseTo(v, 0.25 + s.tail, 900, 0.6, A * s.tail * (0.35 + Math.min(1, dist / 60)), 'lowpass', 0.05);
}

/**
 * A shot. dist = metres from the listener (0 = the player's own gun), p = where (absent for the player), key = who fired
 * (an object or id), so automatic fire from one gun cuts its previous shot short and rides one looping echo tail.
 */
function shoot(dist = 0, id = 'rifle', p?: P, key?: unknown) {
  const now = performance.now() / 1000; shotLog.push(now, Math.min(1, dist / 80));
  const c = ctx; if (!c) return;
  const g = GUNS[id] ?? GUNS.rifle, own = dist < 3 && !p;
  if (!own && dist > g.range) return;
  const a = own ? 1 : distGain(dist, g.range); if (a < 0.008) return;
  const ek = key ?? (own ? 'player' : null);
  let em = ek !== null ? emitters.get(ek) : undefined;
  const rapid = !!em && now - em.last < 0.3, interval = em ? now - em.last : 1;
  const v = voice({ pos: own ? null : p, bus: own ? 'own' : 'world', level: a, key: ek, verb: own ? 0.1 : 0.15 }); if (!v) return;
  const A = a * (g.gain ?? 1), rate = (g.rate ?? 1) * rnd(0.04), T = g.t;
  // layer weights: close fades into distant between 20 and 40 m, distant into far between 130 and 170 m (equal power)
  const x1 = clamp01((dist - 20) / 20), x2 = clamp01((dist - 130) / 40);
  const wc = own ? 1 : Math.cos(x1 * Math.PI / 2), wd = own ? 0 : Math.sin(x1 * Math.PI / 2) * Math.cos(x2 * Math.PI / 2), wf = own ? 0 : Math.sin(x2 * Math.PI / 2);
  const wm = own ? 0.9 : clamp01(1 - dist / 15) * 0.7;
  const close = buf(g.close ?? `${T}_close`);
  if (close) {
    playBuf(v, close, A * wc * (own ? 1.0 : 1.15), rate);
    if (wm > 0.01) playBuf(v, buf(`${T}_mech`), A * wm * 0.8, rnd(0.03));
    if (wd > 0.01) playBuf(v, buf(`${T}_distant`) ?? close, A * wd * 1.25, rate);
    if (wf > 0.01) playBuf(v, buf(`${T}_far`) ?? buf(`${T}_distant`), A * wf * 1.5, rate * rnd(0.03));
  } else synthShot(v, T, A * 1.1, dist);
  if (own && T === 'shotgun') playBuf(v, buf('reload_pump'), 0.45, rnd(0.03), 0.3);      // rack the pump between shots
  if (own && id === 'm24') playBuf(v, buf('reload_bolt'), 0.45, rnd(0.03), 0.42);         // work the bolt
  // automatic fire: the previous shot's tail is cut, one looping echo tail rides under the burst and fades on release
  if (ek !== null) {
    if (!em) { em = { last: now }; emitters.set(ek, em); }
    if (rapid && em.closeV && !em.closeV.dead) { const pv = em.closeV; pv.out.gain.setTargetAtTime(0, v.t + 0.02, 0.03); pv.end = Math.min(pv.end, v.t + 0.2); }
    em.closeV = v;
    if (g.auto && rapid && hasSlot(`${T}_tail`)) {
      if (!em.tailV || em.tailV.dead) {
        em.tailV = voice({ pos: own ? null : p, bus: own ? 'own' : 'world', level: a * 0.7, key: ek, verb: 0.05 });
        const r = playBuf(em.tailV, buf(`${T}_tail`), 0, 1, 0, true); em.tailG = r?.g ?? null;
        if (em.tailG && c) em.tailG.gain.setValueAtTime(0, em.tailV!.t);
      } else if (p && !own) moveVoice(em.tailV, p);
      if (em.tailG && em.tailV) {
        const t = Math.max(c.currentTime, v.t), L = A * (own ? 0.55 : 0.75) * (wc + wd * 0.8 + wf * 0.5);
        em.tailG.gain.cancelScheduledValues(t); em.tailG.gain.setTargetAtTime(L, t, 0.05);
        em.tailG.gain.setTargetAtTime(0, t + Math.min(0.25, interval * 1.6) + 0.04, 0.28); // release: fades out by itself when the shots stop
      }
    }
    em.last = now;
  }
}
// drop idle emitters and their tails
onTick(() => {
  const now = performance.now() / 1000;
  for (const [k, e] of emitters) if (now - e.last > 2.5) { stopVoice(e.tailV, 0.2); emitters.delete(k); }
  while (shotLog.length && shotLog[0] < now - 4) shotLog.splice(0, 2);
});

// ================= bullets, impacts, casings =================
/** an enemy round passing within ~3 m of the head: supersonic rifles crack, pistols and SMGs whizz */
function whizz(pan = 0, id = 'rifle') {
  const g = GUNS[id] ?? GUNS.rifle, sup = !!g.super;
  const p = { x: listener.x - Math.cos(listener.yaw) * pan * 2, y: listener.y - 1, z: listener.z + Math.sin(listener.yaw) * pan * 2 };
  const v = voice({ pos: p, bus: 'world', level: 0.9, boost: 15, delay: false, verb: 0.05 }); if (!v) return;
  const w = buf('whizz'), cr = sup ? buf('crack') : null;
  if (cr) playBuf(v, cr, 0.75, rnd(0.06));
  if (w) playBuf(v, w, sup ? 0.3 : 0.5, rnd(0.1), sup ? 0.005 : 0);
  if (!w && !cr) { noiseTo(v, 0.14, 4200, 6, 0.22, 'bandpass', 0, 1300, 0.02); toneTo(v, 2400, 900, 0.1, 0.03, 'sine'); }
}
export type ImpactKind = Surface | 'body' | 'auto';
function impact(p: P, kind: ImpactKind = 'auto', own = false) {
  const d = distTo(p); if (d > 50) return;
  const s = kind === 'auto' ? surfaceAt(p.x, p.y, p.z) : kind, slot = s === 'grass' ? 'impact_dirt' : `impact_${s}`;
  const a = att(d, 50) * (own ? 1 : 0.85); if (a < 0.02) return;
  const v = voice({ pos: p, level: a * 0.6, verb: 0.1 }); if (!v) return;
  const b = buf(slot) ?? buf('impact_dirt');
  if (b) {
    playBuf(v, b, 0.7 * a, rnd(0.07));
    if ((s === 'stone' || s === 'metal') && Math.random() < 0.22) playBuf(v, buf('ricochet'), 0.35 * a, rnd(0.1), 0.01);
  } else if (s === 'metal') { toneTo(v, 520, 260, 0.3, 0.12 * a, 'triangle'); noiseTo(v, 0.2, 3000, 2, 0.12 * a); }
  else noiseTo(v, 0.12, s === 'body' ? 300 : 900, 0.8, 0.25 * a, 'lowpass');
}
let casingT = 0;
/** a spent case (or shotgun hull / energy cell) landing near the listener */
function casing(p: P, kind: 'brass' | 'shell' | 'cell' = 'brass', own = false) {
  if (!ctx) return;
  const d = own ? 0 : distTo(p); if (d > 10) return;
  const now = ctx.currentTime; if (own && now < casingT) return; if (own) casingT = now + 0.07;
  const s = surfaceAt(p.x, own ? undefined : p.y, p.z); if (s === 'water') return;
  const hard = s === 'stone' ? 'stone' : s === 'metal' || s === 'wood' ? 'metal' : 'grass';
  const slot = kind === 'shell' ? (hard === 'grass' ? 'shell_grass' : 'shell_stone') : `casing_${hard}`;
  const v = voice({ pos: own ? null : p, bus: own ? 'own' : 'world', level: own ? 0.2 : 0.1 * (1 - d / 10), verb: 0.03 }); if (!v) return;
  const when = 0.38 + Math.random() * 0.22, vol = (own ? 0.32 : 0.4 * (1 - d / 10)) * (kind === 'cell' ? 0.7 : 1);
  if (!playBuf(v, buf(slot), vol, rnd(0.08) * (kind === 'cell' ? 0.8 : 1), when)) toneTo(v, 4200, 4000, 0.05, vol * 0.2, 'sine', when);
}

// ================= reloads, timed to the reload animation =================
// The view-model magazine eases out over the first 45 % of the reload, stays out until 75 %, slides home by 100 %.
function reload(dur = 0, id = '', empty = true, missing = 0) {
  const v = voice({ bus: 'own', level: 0.6, verb: 0.04 }); if (!v) return;
  const g = GUNS[id] ?? GUNS.rifle, T = g.t;
  const P = (slot: string, at: number, vol = 0.55, r = 1) => playBuf(v, buf(slot), vol, r * rnd(0.03), Math.max(0, at));
  if (!dur) { if (!P('reload_rifle_in', 0, 0.5)) synthReload(v); return; } // ammo crate
  if (!hasSlot('reload_rifle_in')) { synthReload(v); return; }
  if (T === 'shotgun') {
    const n = Math.max(1, Math.min(8, missing || 4)); // one shell per missing round, spread over the animation
    for (let i = 0; i < n; i++) P('reload_shell', dur * (0.1 + 0.72 * (i / Math.max(1, n - 1 || 1))), 0.5, 1 + (i % 2) * 0.03);
    if (empty) P('reload_pump', dur - 0.32, 0.6);
    return;
  }
  if (T === 'pistol') {
    const rev = id === 'revolver' || id === 'magnum';
    P('reload_pistol_out', dur * 0.08, 0.5, rev ? 0.85 : 1);
    if (rev) for (let i = 0; i < 3; i++) P('reload_shell', dur * (0.4 + i * 0.1), 0.35, 1.25);
    P('reload_pistol_in', dur * 0.9 - 0.05, 0.6, rev ? 0.85 : 1);
    if (empty && !rev) P('reload_pistol_slide', dur - 0.15, 0.55);
    return;
  }
  if (T === 'lmg') {
    P('reload_lmg_open', dur * 0.04, 0.55); P('reload_rifle_out', dur * 0.2, 0.5, 0.9);
    P('reload_rifle_in', dur * 0.9 - 0.075, 0.6, 0.9); P('reload_lmg_close', dur - 0.36, 0.6);
    return;
  }
  const r = id === 'rail' ? 1.3 : 1; // energy cell: lighter, higher clicks
  P('reload_rifle_out', dur * 0.08, 0.5, r);
  P('reload_rifle_in', dur * 0.92 - 0.075, 0.6, r);
  if (T === 'sniper' && id !== 'rail') P('reload_bolt', dur - 0.5, 0.6);
  else if (empty) P('reload_rifle_charge', dur - 0.22, 0.55, r);
}
function synthReload(v: Voice) { toneTo(v, 400, 300, 0.05, 0.1, 'square'); noiseTo(v, 0.04, 3000, 3, 0.08, 'bandpass', 0.1); toneTo(v, 600, 700, 0.05, 0.1, 'square', 0.25); }
function dry() { const v = voice({ bus: 'own', level: 0.5 }); if (!playBuf(v, buf('dry_click'), 0.5, rnd(0.04))) toneTo(v, 1200, 1000, 0.03, 0.08, 'square'); }

// ================= explosions =================
function boom(dist = 0, p?: P) {
  const a = Math.max(distGain(dist * 0.6, 900), 0); if (a < 0.01) return;
  const v = voice({ pos: p, level: Math.min(1, a * 1.5), boost: 25, verb: 0.3 }); if (!v) return;
  const x1 = clamp01((dist - 25) / 30), x2 = clamp01((dist - 110) / 60);
  const wc = Math.cos(x1 * Math.PI / 2), wm = Math.sin(x1 * Math.PI / 2) * Math.cos(x2 * Math.PI / 2), wf = Math.sin(x2 * Math.PI / 2);
  const c = buf('explosion_close');
  if (c) {
    if (wc > 0.01) playBuf(v, c, a * wc * 1.1, rnd(0.05));
    if (wm > 0.01) playBuf(v, buf('explosion_mid') ?? c, a * wm * 1.3, rnd(0.05));
    if (wf > 0.01) playBuf(v, buf('explosion_far') ?? buf('explosion_mid'), a * wf * 1.5, rnd(0.05));
    if (dist < 45) playBuf(v, buf('debris'), a * 0.5 * clamp01(1 - dist / 45), rnd(0.08), 0.25 + Math.random() * 0.15);
  } else {
    noiseTo(v, 0.06, 3000, 0.5, 0.6 * a, 'highpass'); toneTo(v, 95, 26, 1.1, 0.75 * a, 'sine');
    noiseTo(v, 1.0, 420, 0.6, 1.0 * a, 'lowpass', 0, 120); noiseTo(v, 0.6, 1200, 0.9, 0.35 * a, 'bandpass', 0.03);
  }
  duck(0.7 * Math.min(1, a * 1.4));
  if (dist < 10) tinnitus(1 - dist / 10);
}

// ================= boots =================
function step(dist = 0, p?: P, heavy = 1, run = false) {
  const own = dist < 0.5;
  if (heavy >= 2.5) { // the mech
    const v = voice({ pos: p, level: att(dist, 80), verb: 0.2 }); if (!v) return;
    if (!playBuf(v, buf('mech_step'), 0.9 * att(dist, 80), rnd(0.06))) { noiseTo(v, 0.3, 200, 0.8, 0.5 * att(dist, 80), 'lowpass'); toneTo(v, 90, 40, 0.3, 0.4 * att(dist, 80), 'sine'); }
    return;
  }
  const a = own ? 1 : att(dist, 35); if (a < 0.03) return;
  const s = p ? surfaceAt(p.x, p.y, p.z) : 'dirt';
  const v = voice({ pos: own ? null : p, bus: own ? 'own' : 'world', level: own ? 0.15 : a * 0.35, verb: 0.03 }); if (!v) return;
  const vol = (own ? 0.34 : 0.5 * a) * Math.min(1.5, 0.6 + heavy * 0.4) * (run ? 1.15 : 1);
  const b = buf(`step_${s}_${run ? 'run' : 'walk'}`) ?? buf(`step_dirt_${run ? 'run' : 'walk'}`);
  if (b) {
    playBuf(v, b, vol, rnd(0.06) / Math.sqrt(Math.max(0.6, heavy)));
    if (run && Math.random() < 0.4) playBuf(v, buf('gear'), vol * 0.45, rnd(0.08), 0.03);
  } else { // boot synth: heel thump + grit (no more robot clank)
    noiseTo(v, 0.07, 260, 0.8, vol * 0.5, 'lowpass'); noiseTo(v, 0.09, 2800, 0.7, vol * 0.12, 'bandpass', 0.005); noiseTo(v, 0.05, 240, 0.8, vol * 0.25, 'lowpass', 0.06);
  }
}
function land(p?: P) {
  const s = surfaceAt(p?.x ?? listener.x, p?.y, p?.z ?? listener.z);
  const v = voice({ bus: 'own', level: 0.4 }); if (!v) return;
  if (playBuf(v, buf(`land_${s}`) ?? buf('land_dirt'), 0.6, rnd(0.05))) { playBuf(v, buf('gear'), 0.3, rnd(0.08), 0.02); return; }
  noiseTo(v, 0.14, 260, 0.8, 0.35, 'lowpass'); toneTo(v, 180, 90, 0.1, 0.12, 'triangle');
}

// ================= vehicles: engine loops follow speed and revs =================
interface VehLike { id: number; pos: P; speed: number; alive: boolean; driver: unknown; spec: { kind: string; maxSpeed: number }; hvy?: number }
interface VSound { v: Voice | null; g: GainNode | null; s: AudioBufferSourceNode | null; v2: Voice | null; g2: GainNode | null; s2: AudioBufferSourceNode | null; on: number }
const vsounds = new Map<number, VSound>();
const VSLOT: Record<string, [string, string | null, number]> = { buggy: ['veh_buggy', null, 170], tank: ['veh_tank_engine', 'veh_tank_tracks', 200], heli: ['veh_heli', null, 300], mech: ['veh_mech_servo', null, 90] };
export function updateVehicles(list: VehLike[], mine: VehLike | null) {
  if (!ctx) return; const t = ctx.currentTime;
  // only the closest few running vehicles get a voice
  const running = list.filter((v) => v.alive && (v.driver || (v.spec.kind === 'heli' && Math.abs(v.speed) > 0.5)))
    .map((v) => ({ v, d: distTo(v.pos) })).filter((o) => o.d < VSLOT[o.v.spec.kind]?.[2]).sort((a, b) => a.d - b.d).slice(0, 4);
  const keep = new Set(running.map((o) => o.v.id));
  for (const [id, s] of vsounds) if (!keep.has(id)) { stopVoice(s.v, 0.4); stopVoice(s.v2, 0.4); vsounds.delete(id); }
  for (const { v: veh, d } of running) {
    const [slot, slot2, range] = VSLOT[veh.spec.kind];
    let s = vsounds.get(veh.id);
    if (!s) {
      if (!hasSlot(slot)) continue;
      const pos = { x: veh.pos.x, y: veh.pos.y, z: veh.pos.z };
      const v = voice({ pos, level: 0.5, boost: veh === mine ? 40 : 5, key: veh, verb: 0.08 });
      const r = playBuf(v, buf(slot), 0, 1, Math.random() * 0.5, true);
      let v2: Voice | null = null, r2: ReturnType<typeof playBuf> = null;
      if (slot2 && hasSlot(slot2)) { v2 = voice({ pos, level: 0.4, boost: veh === mine ? 35 : 0, key: veh, verb: 0.05 }); r2 = playBuf(v2, buf(slot2), 0, 1, 0, true); }
      s = { v, g: r?.g ?? null, s: r?.s ?? null, v2, g2: r2?.g ?? null, s2: r2?.s ?? null, on: t }; vsounds.set(veh.id, s);
    }
    const k = clamp01(Math.abs(veh.speed) / veh.spec.maxSpeed), a = att(d, range) * (veh === mine ? 1.2 : 1);
    if (s.v && !s.v.dead) moveVoice(s.v, veh.pos); if (s.v2 && !s.v2.dead) moveVoice(s.v2, veh.pos);
    const kind = veh.spec.kind;
    const rate = kind === 'buggy' ? 0.72 + 1.15 * k : kind === 'tank' ? 0.78 + 0.45 * k : kind === 'heli' ? 0.94 + 0.1 * k : 0.9 + 0.3 * k;
    const lvl = kind === 'mech' ? a * (0.15 + 0.6 * k) : a * (kind === 'heli' ? 0.75 : 0.45 + 0.35 * k);
    s.s?.playbackRate.setTargetAtTime(rate, t, 0.12); s.g?.gain.setTargetAtTime(lvl, t, 0.15);
    if (s.s2 && s.g2) { s.s2.playbackRate.setTargetAtTime(0.55 + 0.8 * k, t, 0.15); s.g2.gain.setTargetAtTime(a * 0.7 * Math.pow(k, 0.7), t, 0.12); }
  }
}
/** jet flyby: follows the jet, pans with it and bends with Doppler */
const jets: { p: P; v: Voice; s: AudioBufferSourceNode; g: GainNode; d: number; t: number }[] = [];
function jet(dist = 0, p?: P) {
  if (!ctx || !p) return;
  const v = voice({ pos: p, live: true, level: 0.8, boost: 20, delay: false, verb: 0.3 }); if (!v) return;
  const r = playBuf(v, buf('veh_jet'), 0, 1, 0, true);
  if (!r) { noiseTo(v, 2.2, 700, 0.6, 0.35 * att(dist * 0.4, 140), 'bandpass', 0, 2200, 1.2); toneTo(v, 180, 90, 2, 0.05 * att(dist * 0.4, 140), 'sawtooth'); return; }
  jets.push({ p, v, s: r.s, g: r.g, d: distTo(p), t: 0 });
}
onTick((dt) => {
  if (!ctx) return; const t = ctx.currentTime;
  for (let i = jets.length - 1; i >= 0; i--) {
    const j = jets[i]; j.t += dt; const d = distTo(j.p), vr = (d - j.d) / Math.max(0.001, dt); j.d = d;
    moveVoice(j.v, j.p);
    const dop = Math.max(0.6, Math.min(1.6, 343 / (343 + Math.max(-250, Math.min(250, vr))))); // approaching: higher
    j.s.playbackRate.setTargetAtTime(dop, t, 0.08); j.g.gain.setTargetAtTime(0.9 * Math.pow(60 / (60 + d), 1.1) * Math.min(1, j.t * 2), t, 0.1);
    if (j.t > 9 || (j.t > 2 && d > 500)) { stopVoice(j.v, 0.6); jets.splice(i, 1); }
  }
});

// ================= ambience: beds per map + a battle rumble that follows the shooting =================
interface Bed { s: AudioBufferSourceNode; g: GainNode }
const beds: Record<string, Bed | null> = {};
const synthBed: Record<string, GainNode | null> = {};
const amb = { birdT: 4, started: false, battle: 0 };
function bed(slot: string): Bed | null {
  if (beds[slot] !== undefined && beds[slot] !== null) return beds[slot];
  const b = buf(slot); if (!b || !ctx) return null;
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const g = ctx.createGain(); g.gain.value = 0;
  s.connect(g); g.connect(B.amb); s.start(ctx.currentTime, Math.random() * b.duration);
  return (beds[slot] = { s, g });
}
function synthLoop(freq: number, type: BiquadFilterType, q = 0.7) {
  if (!ctx || !noiseBuf) return null;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.5;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(B.amb); src.start();
  return g;
}
export function updateAmbience(dt: number, coast: number, storm: boolean, fog: boolean) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, tm = performance.now() / 1000;
  if (!amb.started) { amb.started = true; synthBed.wind = synthLoop(420, 'bandpass', 0.5); synthBed.sea = synthLoop(600, 'lowpass'); synthBed.rain = synthLoop(5200, 'highpass'); }
  const want = { wind: (0.55 + 0.25 * Math.sin(tm * 0.21)) * (storm ? 1.6 : fog ? 0.7 : 1), waves: coast * 0.9, rain: storm ? 0.75 : 0 };
  // battle somewhere else on the island: louder the more people are shooting (far shots count most)
  let w = 0; for (let i = 1; i < shotLog.length; i += 2) w += 0.3 + shotLog[i]; amb.battle += (Math.min(1, w / 4 / 18) - amb.battle) * Math.min(1, dt * 0.8);
  const set: [string, string, number][] = [['amb_wind', 'wind', want.wind], ['amb_waves', 'sea', want.waves], ['amb_rain', 'rain', want.rain], ['amb_battle', '', 0.12 + amb.battle * 0.55]];
  for (const [slot, syn, lvl] of set) {
    const b = bed(slot);
    if (b) { b.g.gain.setTargetAtTime(lvl * 0.8, t, 0.6); if (syn && synthBed[syn]) synthBed[syn]!.gain.setTargetAtTime(0, t, 0.5); }
    else if (syn && synthBed[syn]) synthBed[syn]!.gain.setTargetAtTime(syn === 'wind' ? lvl * 0.09 : syn === 'sea' ? lvl * 0.15 : lvl * 0.09, t, 0.6);
  }
  // birds on calm maps
  if (!storm) {
    amb.birdT -= dt;
    if (amb.birdT <= 0) {
      amb.birdT = 5 + Math.random() * 9; const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 30;
      const p = { x: listener.x + Math.cos(a) * r, y: listener.y + 4, z: listener.z + Math.sin(a) * r };
      const v = voice({ pos: p, level: 0.05, verb: 0.3 });
      if (!playBuf(v, buf('amb_bird'), fog ? 0.25 : 0.4, rnd(0.08))) for (let i = 0; i < 3; i++) { const f = 2600 + Math.random() * 1200; toneTo(v, f, f * 1.25, 0.07, 0.035, 'sine', i * 0.13); }
    }
  }
}
function thunder(near = 0.5) {
  const v = voice({ pos: { x: listener.x + (Math.random() - 0.5) * 80, y: listener.y + 30, z: listener.z + (Math.random() - 0.5) * 80 }, level: 0.3 + near * 0.5, delay: false, verb: 0.5 }); if (!v) return;
  if (playBuf(v, buf('thunder'), 0.35 + near * 0.6, rnd(0.06))) return;
  noiseTo(v, 0.25, 2600, 0.6, 0.25 * near, 'highpass'); noiseTo(v, 3.2, 140, 0.8, 0.6 * near + 0.2, 'lowpass', 0.1, 0, 0.15); toneTo(v, 52, 28, 2.4, 0.3 * near, 'sine', 0.1);
}

// ================= UI and stylised feedback (kept synthetic on purpose) =================
const ui = () => voice({ bus: 'ui', level: 1 });
const noise = (dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', when = 0) => noiseTo(ui(), dur, freq, q, vol, type, when);
const tone = (f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', when = 0) => toneTo(ui(), f0, f1, dur, vol, type, when);

export const sfx = {
  shoot, whizz, impact, casing, reload, dry, boom, step, land, jet, thunder,
  /** old name: a bullet hitting a body or armour (kills, vehicle hits) */
  clang(dist = 0, p?: P) { if (p) impact(p, dist < 1 ? 'metal' : 'body'); else impact({ x: listener.x, y: listener.y, z: listener.z }, 'metal', true); },
  slide() { noise(0.5, 900, 0.7, 0.2, 'bandpass'); noise(0.4, 200, 0.8, 0.15, 'lowpass'); },
  dash() { const v = ui(); noiseTo(v, 0.3, 1800, 0.8, 0.28, 'highpass', 0, 600, 0.02); toneTo(v, 240, 80, 0.22, 0.12, 'sawtooth'); noiseTo(v, 0.35, 250, 0.7, 0.2, 'lowpass'); },
  mantle() { tone(160, 110, 0.08, 0.12, 'square'); noise(0.12, 2500, 2, 0.1); noise(0.1, 300, 1, 0.15, 'lowpass', 0.25); },
  rocket(p?: P, dist = 0) {
    const own = !p, a = own ? 1 : distGain(dist, 450); if (a < 0.01) return;
    const v = voice({ pos: p, bus: own ? 'own' : 'world', level: a, boost: 10, verb: 0.2 }); if (!v) return;
    const x1 = clamp01((dist - 20) / 20), x2 = clamp01((dist - 130) / 40);
    const c = buf('rocket_close');
    if (c) { playBuf(v, c, a * Math.cos(x1 * Math.PI / 2), rnd(0.04)); if (!own) { playBuf(v, buf('rocket_distant'), a * Math.sin(x1 * Math.PI / 2) * Math.cos(x2 * Math.PI / 2) * 1.2, rnd(0.04)); playBuf(v, buf('rocket_far'), a * Math.sin(x2 * Math.PI / 2) * 1.4, rnd(0.04)); } }
    else { noiseTo(v, 0.5, 900, 0.8, 0.4 * a, 'bandpass', 0, 300, 0.01); toneTo(v, 320, 90, 0.35, 0.12 * a, 'sawtooth'); }
    if (own) playBuf(v, buf('reload_rocket'), 0.5, 1, 0.45); // next rocket goes in (warhead shows at 60 % of the 0.9 s cycle)
  },
  grenade() { const v = voice({ bus: 'own', level: 0.5 }); if (!playBuf(v, buf('grenade_close'), 0.6, rnd(0.04))) tone(800, 600, 0.04, 0.08, 'square'); },
  hit() { tone(1400, 1100, 0.05, 0.13, 'square'); noise(0.03, 5200, 2, 0.05, 'highpass'); },
  headshot() { tone(2100, 2600, 0.06, 0.12, 'triangle'); tone(1050, 1400, 0.09, 0.1, 'square', 0.015); noise(0.05, 7000, 3, 0.08, 'highpass'); },
  kill() { tone(700, 1400, 0.09, 0.14, 'square'); tone(1050, 2100, 0.12, 0.1, 'square', 0.07); },
  hurt() { noise(0.14, 500, 1.5, 0.35); tone(300, 140, 0.12, 0.08, 'sawtooth'); const v = voice({ bus: 'own', level: 0.4 }); playBuf(v, buf('impact_body'), 0.4, rnd(0.08)); },
  capture(good: boolean) { if (good) { tone(520, 520, 0.1, 0.12, 'triangle'); tone(780, 780, 0.18, 0.12, 'triangle', 0.1); tone(1040, 1040, 0.25, 0.08, 'triangle', 0.22); } else { tone(400, 400, 0.1, 0.12, 'triangle'); tone(300, 300, 0.2, 0.12, 'triangle', 0.1); } },
  click() { tone(800, 600, 0.04, 0.08, 'square'); },
  deny() { tone(220, 160, 0.12, 0.1, 'square'); },
  siren() { for (let i = 0; i < 3; i++) { tone(560, 880, 0.32, 0.07, 'sawtooth', i * 0.62); tone(880, 560, 0.28, 0.07, 'sawtooth', i * 0.62 + 0.32); } },
  emp(dist = 0, p?: P) { const a = att(dist * 0.5, 160); if (a < 0.02) return; const v = voice({ pos: p, level: a, verb: 0.4 }); toneTo(v, 2400, 60, 0.9, 0.22 * a, 'sawtooth'); toneTo(v, 70, 30, 0.6, 0.5 * a, 'sine'); noiseTo(v, 0.5, 3000, 1.5, 0.25 * a, 'bandpass', 0, 400); },
  laser(dist = 0, p?: P) { const a = att(dist * 0.6, 160); if (a < 0.02) return; const v = voice({ pos: p, level: a, verb: 0.3 }); toneTo(v, 120, 110, 0.36, 0.25 * a, 'sawtooth'); toneTo(v, 880, 840, 0.36, 0.05 * a, 'square'); noiseTo(v, 0.36, 5000, 1, 0.18 * a, 'highpass'); },
  ready() { tone(660, 660, 0.08, 0.1, 'triangle'); tone(990, 990, 0.16, 0.1, 'triangle', 0.09); },
  stinger(win: boolean) { const n = win ? [523, 659, 784, 1047] : [392, 349, 311, 262]; n.forEach((f, i) => { tone(f, f, 0.5, 0.09, 'triangle', i * 0.16); tone(f / 2, f / 2, 0.6, 0.06, 'sawtooth', i * 0.16); }); },
};
