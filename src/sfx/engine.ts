// Audio engine: buses, master limiter, room/echo per map, a 3D listener, and a fixed pool of voices.
//
//   Master ── limiter ── soft clip ── speakers
//     ├─ Effects ── tinnitus low-pass ── world (other people's sounds: ducked by big blasts, bus-compressed)
//     │                                └ own (the player's gun, hits, reloads: never ducked, a little more bass)
//     ├─ Music          ├─ Ambience          └─ UI
//   reverb send (convolver per map + slapback delay in canyons) returns into world.
//
// A voice is one sound source in the world: its layers (sample buffers or synthesis) share one distance low-pass,
// one occlusion gain and one panner (HRTF within 15 m, equal-power further out). At most MAX_VOICES play at once; a new
// sound takes the slot of the quietest lower-priority one (the player's own sounds > near > far), or is dropped.
export type P = { x: number; y?: number; z: number };
export type Bus = 'own' | 'world' | 'ui' | 'amb';

export let ctx: AudioContext | null = null;
export const B = {} as {
  master: GainNode; fx: GainNode; fxLP: BiquadFilterNode; world: GainNode; worldDuck: GainNode; own: GainNode; ownLP: BiquadFilterNode;
  music: GainNode; amb: GainNode; ambDuck: GainNode; ui: GainNode; verbIn: GainNode; verbOut: GainNode; slap: DelayNode; slapFb: GainNode; slapOut: GainNode;
  conv: ConvolverNode; out: AudioNode; hiCut: BiquadFilterNode;
};
export const listener = { x: 0, y: 0, z: 0, yaw: 0 };
export const MAX_VOICES = 32;
export let noiseBuf: AudioBuffer | null = null;

const vol = { master: 0.8, fx: 1, music: 0.6, muted: false, music_on: true };
export function setVolumes(v: { master?: number; fx?: number; music?: number; muted?: boolean; musicOn?: boolean }) {
  if (v.master !== undefined) vol.master = v.master; if (v.fx !== undefined) vol.fx = v.fx; if (v.music !== undefined) vol.music = v.music;
  if (v.muted !== undefined) vol.muted = v.muted; if (v.musicOn !== undefined) vol.music_on = v.musicOn;
  applyVolumes();
}
export const musicLevel = () => (vol.music_on ? vol.music : 0);
function applyVolumes() {
  if (!ctx) return; const t = ctx.currentTime;
  B.master.gain.setTargetAtTime(vol.muted ? 0 : vol.master * 0.9, t, 0.05);
  B.fx.gain.setTargetAtTime(vol.fx, t, 0.05);
  B.amb.gain.setTargetAtTime(0.55 * vol.fx, t, 0.2);
  B.music.gain.setTargetAtTime(0.32 * musicLevel(), t, 0.3);
}

export function initEngine() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; }
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' }) as AudioContext;
  } catch { ctx = null; return null; }
  const c = ctx;
  // the browser can suspend/interrupt the context (other audio, device change, tab switch): bring it back on its own
  const wake = () => { if (c.state !== 'running' && !document.hidden) c.resume().catch(() => {}); };
  c.addEventListener('statechange', () => setTimeout(wake, 250));
  for (const ev of ['pointerdown', 'keydown', 'visibilitychange']) addEventListener(ev, wake, { passive: true });

  // master: brick-wall-ish limiter, then a soft clipper whose curve tops out below full scale: big fights never clip
  const lim = c.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.18;
  const clip = c.createWaveShaper(); const N = 2048, curve = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
  clip.curve = curve;
  B.master = c.createGain(); B.master.connect(lim); lim.connect(clip); clip.connect(c.destination); B.out = clip;
  // effects: tinnitus low-pass, then world (ducked) and own (not ducked)
  B.fx = c.createGain(); B.fx.connect(B.master);
  B.fxLP = c.createBiquadFilter(); B.fxLP.type = 'lowpass'; B.fxLP.frequency.value = 20000; B.fxLP.Q.value = 0.5;
  B.hiCut = c.createBiquadFilter(); B.hiCut.type = 'highshelf'; B.hiCut.frequency.value = 4000; B.hiCut.gain.value = 0; // damped maps (snow/fog)
  const glue = c.createDynamicsCompressor(); glue.threshold.value = -20; glue.knee.value = 8; glue.ratio.value = 3; glue.attack.value = 0.005; glue.release.value = 0.25;
  B.world = c.createGain(); B.worldDuck = c.createGain();
  B.world.connect(B.hiCut); B.hiCut.connect(glue); glue.connect(B.worldDuck); B.worldDuck.connect(B.fxLP); B.fxLP.connect(B.fx);
  B.own = c.createGain(); B.own.gain.value = 1.15;
  const ownBass = c.createBiquadFilter(); ownBass.type = 'lowshelf'; ownBass.frequency.value = 160; ownBass.gain.value = 3;
  B.ownLP = c.createBiquadFilter(); B.ownLP.type = 'lowpass'; B.ownLP.frequency.value = 20000; B.ownLP.Q.value = 0.5;
  B.own.connect(ownBass); ownBass.connect(B.ownLP); B.ownLP.connect(B.fx);
  B.music = c.createGain(); B.music.connect(B.master);
  B.amb = c.createGain(); B.ambDuck = c.createGain(); B.amb.connect(B.ambDuck); B.ambDuck.connect(B.master);
  B.ui = c.createGain(); B.ui.gain.value = 0.9; B.ui.connect(B.master);
  // reverb + slapback (only canyon-like maps feed the delay)
  B.verbIn = c.createGain(); const vlp = c.createBiquadFilter(); vlp.type = 'lowpass'; vlp.frequency.value = 3600;
  B.conv = c.createConvolver(); B.verbOut = c.createGain(); B.verbIn.connect(vlp); vlp.connect(B.conv); B.conv.connect(B.verbOut); B.verbOut.connect(B.world);
  B.slap = c.createDelay(1); B.slapFb = c.createGain(); B.slapOut = c.createGain(); B.slapOut.gain.value = 0;
  const slp = c.createBiquadFilter(); slp.type = 'lowpass'; slp.frequency.value = 1800;
  vlp.connect(B.slap); B.slap.connect(slp); slp.connect(B.slapFb); B.slapFb.connect(B.slap); slp.connect(B.slapOut); B.slapOut.connect(B.world);
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setEnvironment(envName);
  applyVolumes();
  return c;
}

// ---------- rooms: one preset per map (keyed by the weather variant until the game has more maps) ----------
export type Env = 'island' | 'volcano' | 'canyon' | 'snow';
const ENV: Record<Env, { decay: number; damp: number; send: number; er: number; slap: number; fb: number; slapGain: number; hiCut: number }> = {
  island: { decay: 1.0, damp: 5200, send: 0.55, er: 0.5, slap: 0, fb: 0, slapGain: 0, hiCut: 0 },           // short echo off the hills and sea
  volcano: { decay: 1.2, damp: 4200, send: 0.55, er: 0.6, slap: 0, fb: 0, slapGain: 0, hiCut: 0 },          // short, a bit rockier
  canyon: { decay: 2.0, damp: 3000, send: 0.6, er: 0.8, slap: 0.31, fb: 0.32, slapGain: 0.55, hiCut: 0 },  // long slapback off rock walls
  snow: { decay: 0.7, damp: 1700, send: 0.35, er: 0.25, slap: 0, fb: 0, slapGain: 0, hiCut: -5 },          // snow and fog swallow the top end
};
let envName: Env = 'island';
export function setEnvironment(name: Env) {
  envName = name; if (!ctx) return;
  const e = ENV[name], c = ctx, sr = c.sampleRate, len = Math.floor(sr * (e.decay + 0.3)), ir = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const a = ir.getChannelData(ch); let lp = 0; const k = Math.exp(-2 * Math.PI * e.damp / sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr, n = Math.random() * 2 - 1; lp = lp * k + n * (1 - k); // darker as it decays
      const mix = Math.min(1, t / e.decay); a[i] = (n * (1 - mix) * 0.6 + lp * mix * 1.6) * Math.pow(1 - i / len, 2.6) * (i < 120 ? i / 120 : 1);
    }
    for (let r = 0; r < 9; r++) { const at = Math.floor(sr * (0.012 + Math.random() * 0.11)); if (at < len) a[at] += (Math.random() < 0.5 ? -1 : 1) * e.er * (1 - r / 10); } // early reflections
  }
  B.conv.buffer = ir; const t = c.currentTime;
  B.verbIn.gain.setTargetAtTime(e.send, t, 0.2);
  B.slap.delayTime.setTargetAtTime(Math.max(0.01, e.slap || 0.3), t, 0.05); B.slapFb.gain.setTargetAtTime(e.fb, t, 0.1); B.slapOut.gain.setTargetAtTime(e.slapGain, t, 0.2);
  B.hiCut.gain.setTargetAtTime(e.hiCut, t, 0.3);
}

// ---------- listener ----------
let frame = 0;
export function setListenerPos(x: number, y: number, z: number, yaw: number) {
  listener.x = x; listener.y = y; listener.z = z; listener.yaw = yaw;
  if (!ctx) return; const L = ctx.listener as any, fx = Math.sin(yaw), fz = Math.cos(yaw);
  if (L.positionX) { L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else { L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
  tick();
}
export const distTo = (p: P) => Math.hypot(p.x - listener.x, (p.y ?? listener.y) - listener.y, p.z - listener.z);
/** stereo pan -1..1 of a point (for simple looping voices) */
export function panOf(p?: P) {
  if (!p) return 0; const dx = p.x - listener.x, dz = p.z - listener.z, l = Math.hypot(dx, dz); if (l < 0.5) return 0;
  return ((dx * -Math.cos(listener.yaw) + dz * Math.sin(listener.yaw)) / l) * 0.85;
}

// ---------- occlusion: terrain or a building between the listener and the source muffles it ----------
type LosFn = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;
let los: LosFn | null = null;
export function setOcclusionTest(fn: LosFn) { los = fn; }
const occCache = new Map<string, { clear: boolean; f: number }>();
let occBudget = 0;
function clearPath(p: P, fresh = false) {
  if (!los) return true;
  const key = `${Math.round(p.x / 4)},${Math.round((p.y ?? 0) / 4)},${Math.round(p.z / 4)}|${Math.round(listener.x / 3)},${Math.round(listener.z / 3)}`;
  const c = occCache.get(key); if (c && frame - c.f < 20) return c.clear;
  if (!fresh && occBudget <= 0) return c?.clear ?? true; // out of raycasts this frame: the next tick fixes it
  occBudget--; const clear = los(listener.x, listener.y, listener.z, p.x, (p.y ?? listener.y) + 1.2, p.z);
  occCache.set(key, { clear, f: frame }); if (occCache.size > 600) occCache.clear();
  return clear;
}

// ---------- voices ----------
export interface Voice {
  prio: number; t: number; end: number; bus: Bus; dist: number; dead: boolean; key?: unknown;
  inp: GainNode; out: GainNode; lp?: BiquadFilterNode; og?: GainNode; pan?: PannerNode | StereoPannerNode; send?: GainNode;
  pos?: P; live: boolean; occ: boolean; baseLp: number; srcs: AudioScheduledSourceNode[]; hrtf: boolean;
}
export const voices: Voice[] = [];
let peakVoices = 0, dropped = 0, stolen = 0, hrtfN = 0;
export const voiceStats = () => ({ now: voices.length, peak: peakVoices, dropped, stolen });
export const resetVoiceStats = () => { peakVoices = voices.length; dropped = 0; stolen = 0; };

function release(v: Voice, when = ctx!.currentTime, fade = 0.03) {
  if (v.dead) return; v.dead = true; if (v.hrtf) hrtfN--;
  const t = Math.max(ctx!.currentTime, when);
  v.out.gain.cancelScheduledValues(t); v.out.gain.setValueAtTime(v.out.gain.value, t); v.out.gain.linearRampToValueAtTime(0, t + fade);
  for (const s of v.srcs) try { s.stop(t + fade + 0.02); } catch { /* not started yet / already stopped */ }
  const nodes: AudioNode[] = [v.out, v.inp]; if (v.pan) nodes.push(v.pan); if (v.send) nodes.push(v.send); if (v.lp) nodes.push(v.lp); if (v.og) nodes.push(v.og);
  setTimeout(() => { for (const n of nodes) try { n.disconnect(); } catch { /* gone */ } }, (t - ctx!.currentTime + fade + 0.1) * 1000);
}
export function stopVoice(v: Voice | null | undefined, fade = 0.08) { if (v && !v.dead && ctx) { release(v, ctx.currentTime, fade); const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); } }
/** a voice's sounds are over: let it go */
function reap() {
  const now = ctx!.currentTime;
  for (let i = voices.length - 1; i >= 0; i--) { const v = voices[i]; if (v.end < now) { release(v, now, 0.005); voices.splice(i, 1); } }
}
export interface VOpts {
  pos?: P | null; live?: boolean; bus?: Bus; level?: number; boost?: number; verb?: number; delay?: boolean; key?: unknown; dist?: number; lp?: boolean;
}
/** level = rough loudness at the listener (0..1) for the priority; own/UI sounds always win over the world */
export function voice(o: VOpts = {}): Voice | null {
  const c = ctx; if (!c || c.state === 'closed') return null;
  reap();
  const bus = o.bus ?? (o.pos ? 'world' : 'ui');
  const dist = o.dist ?? (o.pos ? distTo(o.pos) : 0);
  const prio = (bus === 'own' || bus === 'ui' ? 100 : 0) + 60 * Math.min(1, o.level ?? 0.5) + (o.boost ?? 0);
  if (voices.length >= MAX_VOICES) {
    let lo = -1; for (let i = 0; i < voices.length; i++) if (lo < 0 || voices[i].prio < voices[lo].prio || (voices[i].prio === voices[lo].prio && voices[i].t < voices[lo].t)) lo = i;
    if (lo < 0 || voices[lo].prio >= prio) { dropped++; return null; }
    release(voices[lo], c.currentTime, 0.015); voices.splice(lo, 1); stolen++;
  }
  const t = c.currentTime + (o.delay !== false && o.pos && bus === 'world' ? Math.min(0.35, dist / 343) : 0); // far sounds arrive later
  const inp = c.createGain(), out = c.createGain();
  const pos = o.pos ? (o.live ? o.pos : { x: o.pos.x, y: o.pos.y, z: o.pos.z }) : undefined; // callers reuse temp vectors
  const v: Voice = { prio, t, end: t + 0.05, bus, dist, dead: false, key: o.key, inp, out, pos, live: !!o.live, occ: false, baseLp: 20000, srcs: [], hrtf: false };
  const dest = bus === 'own' ? B.own : bus === 'amb' ? B.amb : bus === 'ui' ? B.ui : B.world;
  if (o.pos && bus !== 'own' && bus !== 'ui') {
    v.baseLp = Math.max(900, 17000 * Math.pow(0.965, dist));
    v.occ = dist > 4 && !clearPath(o.pos, true);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4; lp.frequency.value = v.occ ? Math.min(1200, v.baseLp) : v.baseLp;
    const og = c.createGain(); og.gain.value = v.occ ? 0.5 : 1;
    inp.connect(lp); lp.connect(og); og.connect(out); v.lp = lp; v.og = og;
    if (dist > 0.7) {
      const pn = c.createPanner(); pn.distanceModel = 'linear'; pn.rolloffFactor = 0; pn.refDistance = 1; pn.maxDistance = 10000;
      v.hrtf = dist < 15 && hrtfN < 4; if (v.hrtf) hrtfN++; // HRTF is a convolution per voice: only the closest few
      pn.panningModel = v.hrtf ? 'HRTF' : 'equalpower';
      setPannerPos(pn, o.pos); out.connect(pn); pn.connect(dest); v.pan = pn;
    } else out.connect(dest);
    const send = c.createGain(); send.gain.value = Math.min(0.9, (o.verb ?? 0.15) + dist / 160); (v.pan ?? out).connect(send); send.connect(B.verbIn); v.send = send;
  } else {
    inp.connect(out); out.connect(dest);
    if (bus === 'own' && (o.verb ?? 0.08) > 0) { const send = c.createGain(); send.gain.value = o.verb ?? 0.08; out.connect(send); send.connect(B.verbIn); v.send = send; }
  }
  voices.push(v); if (voices.length > peakVoices) peakVoices = voices.length;
  return v;
}
function setPannerPos(pn: PannerNode, p: P) {
  const y = (p.y ?? listener.y) + 1;
  if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = y; pn.positionZ.value = p.z; } else (pn as any).setPosition(p.x, y, p.z);
}
/** move a voice (loops that follow a vehicle) */
export function moveVoice(v: Voice, p: P) {
  if (v.dead || !ctx) return; v.pos = p; v.dist = distTo(p);
  if (v.pan && 'positionX' in v.pan) setPannerPos(v.pan as PannerNode, p);
  v.baseLp = Math.max(900, 17000 * Math.pow(0.965, v.dist));
  if (v.lp) v.lp.frequency.setTargetAtTime(v.occ ? Math.min(1200, v.baseLp) : v.baseLp, ctx.currentTime, 0.1);
  if (v.send) v.send.gain.setTargetAtTime(Math.min(0.9, 0.15 + v.dist / 160), ctx.currentTime, 0.2);
}

/** play a sample into a voice; returns the source (or null when the buffer isn't there) */
export function playBuf(v: Voice | null, b: AudioBuffer | null, vol = 1, rate = 1, when = 0, loop = false) {
  if (!ctx || !v || !b || v.dead || vol <= 0.0005) return null;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.loop = loop;
  const g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(v.inp);
  const t = v.t + when; s.start(t); v.srcs.push(s);
  v.end = loop ? Infinity : Math.max(v.end, t + b.duration / rate + 0.05);
  return { s, g };
}
export const rnd = (k: number) => 1 + (Math.random() - 0.5) * 2 * k;

// ---------- synthesis (fallback for missing samples, UI sounds) ----------
export function noiseTo(v: Voice | null, dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', when = 0, f1 = 0, attack = 0) {
  if (!ctx || !noiseBuf || !v || v.dead) return;
  const t = v.t + when;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q;
  const g = ctx.createGain();
  if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack); } else g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f); f.connect(g); g.connect(v.inp); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05); v.srcs.push(src);
  v.end = Math.max(v.end, t + dur + 0.06);
}
export function toneTo(v: Voice | null, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', when = 0) {
  if (!ctx || !v || v.dead) return;
  const t = v.t + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(v.inp); o.start(t); o.stop(t + dur + 0.05); v.srcs.push(o);
  v.end = Math.max(v.end, t + dur + 0.06);
}

// ---------- blasts: duck the world and the music, and near ones ring the ears ----------
export function duck(k: number, dur = 1.2) {
  if (!ctx || k < 0.1) return; const t = ctx.currentTime;
  for (const [g, depth] of [[B.worldDuck.gain, 0.45], [B.ambDuck.gain, 0.6], [B.music.gain, 0.6]] as const) {
    const base = g === B.music.gain ? 0.32 * musicLevel() : 1;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(base * (1 - Math.min(depth, k * depth)), t + 0.04); g.linearRampToValueAtTime(base, t + dur);
  }
}
/** under 10 m from a blast: the top end goes for ~0.8 s and a thin whistle rings */
export function tinnitus(k: number) {
  if (!ctx) return; const t = ctx.currentTime, low = 700 + (1 - k) * 2500;
  for (const [f, floor] of [[B.fxLP.frequency, low], [B.ownLP.frequency, Math.max(2500, low)]] as const) {
    f.cancelScheduledValues(t); f.setValueAtTime(20000, t); f.exponentialRampToValueAtTime(floor, t + 0.03); f.setValueAtTime(floor, t + 0.25); f.exponentialRampToValueAtTime(20000, t + 0.85);
  }
  const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 3600 + Math.random() * 600;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045 * k, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(g); g.connect(B.ui); o.start(t); o.stop(t + 1); setTimeout(() => g.disconnect(), 1200);
}

// ---------- per-frame upkeep ----------
type TickFn = (dt: number) => void;
const tickers: TickFn[] = [];
export const onTick = (f: TickFn) => tickers.push(f);
let lastT = 0, occI = 0;
function tick() {
  if (!ctx) return; frame++; occBudget = 4;
  const now = performance.now() / 1000, dt = Math.min(0.1, lastT ? now - lastT : 0.016); lastT = now;
  reap();
  // every 4th frame re-check occlusion for a few voices (cheap raycast against terrain + buildings)
  if (frame % 4 === 0 && voices.length) {
    occBudget += 6;
    for (let k = 0; k < Math.min(6, voices.length); k++) {
      const v = voices[(occI++) % voices.length]; if (!v.pos || !v.lp || v.dead) continue;
      if (v.live) moveVoice(v, v.pos);
      const occ = v.dist > 4 && !clearPath(v.pos);
      if (occ !== v.occ) { v.occ = occ; const t = ctx.currentTime; v.lp.frequency.setTargetAtTime(occ ? Math.min(1200, v.baseLp) : v.baseLp, t, 0.06); v.og!.gain.setTargetAtTime(occ ? 0.5 : 1, t, 0.06); }
    }
  }
  for (const f of tickers) f(dt);
}

// ---------- test meter: a worklet after the limiter counts peaks, clipped samples and render callbacks ----------
export async function installMeter() {
  if (!ctx || (window as any).__meterNode) return;
  const code = `class M extends AudioWorkletProcessor{constructor(){super();this.p=0;this.c=0;this.s=0;this.n=0;this.q=0;this.port.onmessage=()=>{this.port.postMessage({peak:this.p,clips:this.c,rms:Math.sqrt(this.s/Math.max(1,this.n)),quanta:this.q,t:currentTime});this.p=0;this.s=0;this.n=0;}}
  process(i){const ch=i[0];this.q++;if(ch)for(const d of ch)for(let k=0;k<d.length;k++){const a=Math.abs(d[k]);if(a>this.p)this.p=a;if(a>=0.999)this.c++;this.s+=d[k]*d[k];this.n++;}return true}}registerProcessor('m',M);`;
  const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(ctx, 'm', { numberOfInputs: 1, numberOfOutputs: 0 });
  B.out.connect(node); (window as any).__meterNode = node;
}
export function readMeter(): Promise<{ peak: number; clips: number; rms: number; quanta: number; t: number } | null> {
  const n = (window as any).__meterNode as AudioWorkletNode | undefined; if (!n) return Promise.resolve(null);
  return new Promise((res) => { n.port.onmessage = (e) => res(e.data); n.port.postMessage(0); });
}
