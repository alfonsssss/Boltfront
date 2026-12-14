// Sound engine. Every voice is panned from the listener, muffled and delayed with distance (speed of sound), and sent
// to a shared generated-impulse reverb so far fights echo across the island.
// Weapons, explosions, footsteps, reloads, casings, bullet whizz and ricochets play recorded-style one-shots from
// public/audio/sfx.mp3 (rendered offline with the Pedalboard audio plugins by tools/audio/sfx.py, layered like real
// recordings: blast, crack, body, action, reflections, tail). Everything else (UI, music, ambience, streaks) is built
// from noise bursts and oscillators, and the sampled sounds fall back to those procedural voices until the file loads.
import { SFX_MAP } from './sfxmap';
type P = { x: number; y?: number; z: number } | undefined;

let ctx: AudioContext | null = null;
let master: GainNode | null = null, sfxBus: GainNode | null = null, musicBus: GainNode | null = null, ambBus: GainNode | null = null, verbIn: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false, musicOn = true;
const listener = { x: 0, y: 0, z: 0, yaw: 0 };

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  try {
    ctx = new AudioContext();
    // the browser can suspend/interrupt the context (other audio, device change, tab switch): bring it back on its own
    const wake = () => { if (ctx && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
    ctx.addEventListener('statechange', () => setTimeout(wake, 250));
    for (const ev of ['pointerdown', 'keydown', 'visibilitychange']) addEventListener(ev, wake, { passive: true });
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.3 : 0; musicBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.5; ambBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // reverb: 2.4 s of decaying stereo noise
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 400 ? i / 400 : 1); }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    verbIn = ctx.createGain(); verbIn.gain.value = 0.55; const vlp = ctx.createBiquadFilter(); vlp.type = 'lowpass'; vlp.frequency.value = 3200;
    verbIn.connect(vlp); vlp.connect(conv); conv.connect(sfxBus);
    startAmbience(); startMusic(); decodeSamples();
    // test aid: RMS level of the mix
    const an = ctx.createAnalyser(); an.fftSize = 2048; master.connect(an); const buf = new Float32Array(2048);
    (window as any).__voices = () => live.length; (window as any).__samples = (drop = false) => { const n = SAMPLES.size; if (drop) SAMPLES.clear(); return n; }; (window as any).__sfx = sfx; (window as any).__audioState = () => ctx?.state;
    (window as any).__audioLevel = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
  } catch { ctx = null; }
}
export function setMuted(m: boolean) { muted = m; if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.05); }
export function setMusic(on: boolean) { musicOn = on; if (musicBus && ctx) musicBus.gain.setTargetAtTime(on ? 0.3 : 0, ctx.currentTime, 0.3); }
/** camera position + yaw, set every frame */
export function setListener(x: number, y: number, z: number, yaw: number) { listener.x = x; listener.y = y; listener.z = z; listener.yaw = yaw; }

// ---------- voice chain: in -> distance lowpass -> pan -> dry + reverb send ----------
interface Ch { inp: GainNode; t: number }
// Voice budget: every sound builds a few short-lived nodes. In big fights 50+ robots fire at once; too many live nodes
// overload the audio thread and the browser drops the whole output for a moment. Far/quiet voices are skipped first.
const live: number[] = [];
function chain(dist: number, pan: number, verb = 0.15, vol = 1): Ch | null {
  if (!ctx || !sfxBus || !verbIn) return null;
  if (!Number.isFinite(dist)) dist = 0; if (!Number.isFinite(pan)) pan = 0;
  const now = ctx.currentTime; while (live.length && live[0] < now) live.shift();
  // tighter than before: on a laptop (Brave/Chrome on a MacBook Air) ~60+ voices at once made the audio thread drop out
  const n = live.length; if ((n > 36 && dist > 6) || (n > 24 && dist > 35) || (n > 14 && dist > 80) || n > 56) return null;
  live.push(now + 0.9);
  const t = ctx.currentTime + Math.min(0.35, dist / 343); // far shots arrive a little later
  const inp = ctx.createGain(); inp.gain.value = vol;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(900, 17000 * Math.pow(0.965, dist)); lp.Q.value = 0.4;
  const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
  inp.connect(lp); lp.connect(pn); pn.connect(sfxBus);
  const send = ctx.createGain(); send.gain.value = Math.min(0.9, verb + dist / 160); pn.connect(send); send.connect(verbIn);
  // unhook the voice once its sounds are over, so finished nodes don't keep running on the audio thread until GC
  setTimeout(() => { try { pn.disconnect(); send.disconnect(); } catch { /* already gone */ } }, (t - now + 4.5) * 1000);
  return { inp, t };
}
function noiseTo(c: Ch, dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', when = 0, f1 = 0, attack = 0) {
  if (!ctx || !noiseBuf) return;
  const t = c.t + when;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q;
  const g = ctx.createGain();
  if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack); } else g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f); f.connect(g); g.connect(c.inp);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
}
function toneTo(c: Ch, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', when = 0) {
  if (!ctx) return;
  const t = c.t + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(c.inp); o.start(t); o.stop(t + dur + 0.05);
}
// ---------- sampled one-shots (audio sprite) ----------
const SAMPLES = new Map<string, AudioBuffer>();
let spriteData: Promise<ArrayBuffer | null> | null = null;
/** start downloading the sprite right away (decoding waits for the AudioContext, which needs a user gesture) */
export function preloadSamples(url = './audio/sfx.mp3') {
  spriteData ??= fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
}
async function decodeSamples() {
  preloadSamples(); const data = await spriteData; if (!data || !ctx) return;
  try {
    const all = await ctx.decodeAudioData(data.slice(0)); const src = all.getChannelData(0), sr = all.sampleRate;
    for (const [name, [start, len]] of Object.entries(SFX_MAP)) {
      // MP3 encoders add a few ms of silence at the start; some browsers trim it, some don't: find the real onset
      let i0 = Math.floor(start * sr); const lim = Math.min(src.length, i0 + Math.floor(0.08 * sr));
      for (let i = i0; i < lim; i++) if (Math.abs(src[i]) > 0.012) { i0 = Math.max(0, i - 24); break; }
      const n = Math.min(Math.floor(len * sr), src.length - i0); if (n <= 0) continue;
      const b = ctx.createBuffer(1, n, sr); b.copyToChannel(src.subarray(i0, i0 + n), 0); SAMPLES.set(name, b);
    }
  } catch { /* undecodable: keep the procedural voices */ }
}
const pick = (base: string, n = 4) => { for (let k = 0; k < 3; k++) { const b = SAMPLES.get(base + '_' + Math.floor(Math.random() * n)); if (b) return b; } return SAMPLES.get(base + '_0') ?? SAMPLES.get(base); };
/** play a sampled one-shot into a voice chain; false if it isn't loaded */
function playTo(c: Ch | null, buf: AudioBuffer | undefined, vol: number, rate = 1, when = 0) {
  if (!ctx || !c || !buf) return false;
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(c.inp); s.start(c.t + when);
  return true;
}
const rnd = (k: number) => 1 + (Math.random() - 0.5) * 2 * k;
/** how a shot sounds from 100+ m away */
const FAR_OF: Record<string, string> = {
  m1911: 'far_light', m9: 'far_light', m93r: 'far_light', smg: 'far_light', mp5: 'far_light', sup: 'far_light',
  scatter: 'far_shotgun', m870: 'far_shotgun', lmg: 'far_heavy', m249: 'far_heavy', m24: 'far_heavy', rail: 'far_heavy', svd: 'far_heavy', dmr: 'far_heavy', magnum: 'far_heavy', revolver: 'far_heavy',
};
/** what the action does after the player's own shot: casings, shotgun hulls, pump or bolt work */
const AFTER: Record<string, string> = { m870: 'pump', scatter: 'pump', m24: 'bolt', rail: '', rifle: '', revolver: '', sup: 'casing' };
let casingT = 0;

/** UI / own-body sounds: centred, no distance */
const ui = () => chain(0, 0, 0.04);
const noise = (dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', when = 0) => { const c = ui(); if (c) noiseTo(c, dur, freq, q, vol, type, when); };
const tone = (f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', when = 0) => { const c = ui(); if (c) toneTo(c, f0, f1, dur, vol, type, when); };

/** distance-attenuated volume */
const att = (d: number, range = 140) => Math.max(0, 1 - d / range) ** 1.5;
function panOf(p: P) {
  if (!p) return 0;
  const dx = p.x - listener.x, dz = p.z - listener.z, l = Math.hypot(dx, dz); if (l < 0.5) return 0;
  // listener right vector for yaw (forward = sin/cos yaw)
  const rx = -Math.cos(listener.yaw), rz = Math.sin(listener.yaw);
  return ((dx * rx + dz * rz) / l) * 0.85;
}

// ---------- weapon voices: crack + mechanism + body + tail ----------
const GUN: Record<string, { crack: number; body: number; bodyF: number; mech: number; tail: number; len: number; vol: number }> = {
  rifle: { crack: 2600, body: 0.5, bodyF: 700, mech: 3200, tail: 0.25, len: 0.09, vol: 0.5 },
  smg: { crack: 3400, body: 0.35, bodyF: 900, mech: 4200, tail: 0.15, len: 0.06, vol: 0.42 },
  carbine: { crack: 2200, body: 0.55, bodyF: 600, mech: 2800, tail: 0.25, len: 0.1, vol: 0.52 },
  lmg: { crack: 1700, body: 0.7, bodyF: 420, mech: 2200, tail: 0.3, len: 0.12, vol: 0.6 },
  scatter: { crack: 1300, body: 1.0, bodyF: 260, mech: 1800, tail: 0.45, len: 0.3, vol: 0.9 },
  dmr: { crack: 3000, body: 0.7, bodyF: 520, mech: 3600, tail: 0.4, len: 0.15, vol: 0.7 },
  rail: { crack: 4200, body: 0.6, bodyF: 300, mech: 5200, tail: 0.5, len: 0.3, vol: 0.6 },
  mg: { crack: 2000, body: 0.55, bodyF: 500, mech: 2600, tail: 0.25, len: 0.08, vol: 0.45 },
  ak47: { crack: 2100, body: 0.72, bodyF: 520, mech: 2500, tail: 0.32, len: 0.11, vol: 0.6 },
  m4: { crack: 2900, body: 0.5, bodyF: 680, mech: 3300, tail: 0.26, len: 0.08, vol: 0.52 },
  mp5: { crack: 3200, body: 0.4, bodyF: 820, mech: 3900, tail: 0.16, len: 0.06, vol: 0.42 },
  m249: { crack: 1900, body: 0.7, bodyF: 460, mech: 2300, tail: 0.3, len: 0.1, vol: 0.6 },
  m870: { crack: 1200, body: 1.0, bodyF: 240, mech: 1600, tail: 0.5, len: 0.32, vol: 0.92 },
  svd: { crack: 2800, body: 0.75, bodyF: 480, mech: 3200, tail: 0.45, len: 0.15, vol: 0.72 },
  m24: { crack: 3600, body: 0.85, bodyF: 380, mech: 2600, tail: 0.6, len: 0.2, vol: 0.85 },
  m1911: { crack: 2400, body: 0.55, bodyF: 600, mech: 3400, tail: 0.2, len: 0.08, vol: 0.5 },
  m9: { crack: 3000, body: 0.45, bodyF: 750, mech: 3800, tail: 0.18, len: 0.07, vol: 0.45 },
  m93r: { crack: 3100, body: 0.42, bodyF: 780, mech: 4000, tail: 0.16, len: 0.06, vol: 0.44 },
  revolver: { crack: 2000, body: 0.8, bodyF: 420, mech: 2200, tail: 0.4, len: 0.14, vol: 0.7 },
  magnum: { crack: 1800, body: 0.95, bodyF: 360, mech: 2000, tail: 0.5, len: 0.17, vol: 0.8 },
  sup: { crack: 900, body: 0.3, bodyF: 700, mech: 3800, tail: 0.04, len: 0.05, vol: 0.22 },
};

export const sfx = {
  shoot(dist = 0, id = 'rifle', p?: P) {
    const a = att(dist, 170); if (a < 0.015) return;
    const v = GUN[id] ?? GUN.rifle, near = dist < 3;
    const c = chain(dist, near ? 0 : panOf(p), near ? 0.12 : 0.2); if (!c) return;
    const A = v.vol * a;
    if (SAMPLES.size) {
      // near shot crossfades into the distant boom-and-echo version (the chain's lowpass + reverb send do the rest)
      const f = Math.max(0, Math.min(1, (dist - 30) / 90));
      if (f < 0.98) playTo(c, pick('shot_' + (GUN[id] ? id : 'rifle'), 3), A * 1.6 * (1 - f * 0.85), rnd(0.035));
      if (f > 0.02) playTo(c, pick(FAR_OF[id] ?? 'far_rifle', 2), A * 2.4 * f, rnd(0.05));
      if (near && ctx) { // own gun: the action works, brass hits the ground
        const after = AFTER[id] ?? 'casing', now = ctx.currentTime;
        if (after === 'pump' || after === 'bolt') playTo(ui(), SAMPLES.get(after), 0.32, rnd(0.03), id === 'm24' ? 0.45 : 0.32);
        if (after !== '' && now > casingT && (id === 'm870' || id === 'scatter' || after === 'casing')) { casingT = now + 0.11; playTo(ui(), pick(id === 'm870' || id === 'scatter' ? 'shell' : 'casing', 3), 0.09, rnd(0.08), 0.42 + Math.random() * 0.25); }
      }
      return;
    }
    // 1. supersonic crack (sharp when close, gone when far: the lowpass in the chain eats it)
    noiseTo(c, 0.035 + v.len * 0.25, v.crack, 0.8, A * 0.9, 'highpass');
    // 2. body thump
    noiseTo(c, v.len * 1.6, v.bodyF, 0.7, A * v.body, 'lowpass');
    toneTo(c, v.bodyF * 0.35, 40, v.len * 1.5, A * 0.35 * v.body, 'sine');
    // 3. per-weapon colour
    if (id === 'rail') { toneTo(c, 2600, 140, 0.34, A * 0.35, 'sawtooth'); toneTo(c, 90, 40, 0.3, A * 0.4, 'sine'); }
    if (id === 'scatter' || id === 'm870') noiseTo(c, 0.45, 380, 0.5, A * 0.6, 'lowpass', 0.02);
    if (id === 'smg' || id === 'carbine') toneTo(c, 1400, 320, 0.05, A * 0.12, 'square');
    if (id === 'dmr') toneTo(c, 1900, 220, 0.12, A * 0.15, 'sawtooth');
    // 4. mechanical click of the action (only audible close)
    if (dist < 20) { toneTo(c, v.mech, v.mech * 0.7, 0.018, A * 0.12, 'square', 0.028); noiseTo(c, 0.025, v.mech * 1.2, 3, A * 0.15, 'bandpass', 0.03); }
    // 5. echo tail (mostly through the reverb send)
    noiseTo(c, 0.25 + v.tail, 900, 0.6, A * v.tail * (0.35 + Math.min(1, dist / 60)), 'lowpass', 0.05);
    if (near && id !== 'rail') toneTo(c, 140, 45, 0.08, 0.2, 'sine');
  },
  /** enemy bullet passing close by the player's head */
  whizz(pan = 0) {
    const c = chain(0, pan, 0.05); if (!c) return;
    if (playTo(c, pick('whizz', 2), 0.45, rnd(0.1))) return;
    noiseTo(c, 0.14, 4200, 6, 0.22, 'bandpass', 0, 1300, 0.02); toneTo(c, 2400, 900, 0.1, 0.03, 'sine');
  },
  /** metal robot footstep */
  step(dist = 0, p?: P, heavy = 1) {
    const a = att(dist, 35); if (a < 0.03) return;
    const c = chain(dist, dist < 1 ? 0 : panOf(p), 0.05); if (!c) return;
    if (playTo(c, pick('step', 4), 0.26 * a * heavy, rnd(0.08) / Math.sqrt(Math.max(0.5, heavy)))) return;
    const k = 0.9 + Math.random() * 0.2;
    noiseTo(c, 0.06, 2200 * k, 4, 0.11 * a * heavy, 'bandpass'); toneTo(c, 260 * k, 170 * k, 0.07, 0.07 * a * heavy, 'triangle'); noiseTo(c, 0.08, 300, 1, 0.12 * a * heavy, 'lowpass');
  },
  land() { const c = ui(); if (!c) return; if (playTo(c, SAMPLES.get('land'), 0.5, rnd(0.05))) return; noiseTo(c, 0.14, 260, 0.8, 0.35, 'lowpass'); toneTo(c, 180, 90, 0.1, 0.12, 'triangle'); noiseTo(c, 0.08, 2400, 3, 0.1); },
  dry() { if (!playTo(ui(), SAMPLES.get('dry'), 0.35, rnd(0.04))) tone(1200, 1000, 0.03, 0.08, 'square'); },
  slide() { noise(0.5, 900, 0.7, 0.2, 'bandpass'); noise(0.4, 200, 0.8, 0.15, 'lowpass'); },
  dash() { const c = ui(); if (!c) return; noiseTo(c, 0.3, 1800, 0.8, 0.28, 'highpass', 0, 600, 0.02); toneTo(c, 240, 80, 0.22, 0.12, 'sawtooth'); noiseTo(c, 0.35, 250, 0.7, 0.2, 'lowpass'); },
  mantle() { tone(160, 110, 0.08, 0.12, 'square'); noise(0.12, 2500, 2, 0.1); noise(0.1, 300, 1, 0.15, 'lowpass', 0.25); },
  thunder(near = 0.5) {
    const c = chain(40 - near * 30, (Math.random() - 0.5) * 1.2, 0.6); if (!c) return;
    noiseTo(c, 0.25, 2600, 0.6, 0.25 * near, 'highpass');
    noiseTo(c, 3.2, 140, 0.8, 0.6 * near + 0.2, 'lowpass', 0.1, 0, 0.15); toneTo(c, 52, 28, 2.4, 0.3 * near, 'sine', 0.1);
  },
  /** explosion: sub-bass + crackling body + debris rattle, big reverb */
  boom(dist = 0, p?: P) {
    const a = att(dist * 0.55, 140); if (a < 0.02) return;
    const c = chain(dist, panOf(p), 0.35); if (!c) return;
    if (playTo(c, pick('boom', 2), 1.25 * a, rnd(0.06))) { duck(0.6 * a); return; }
    noiseTo(c, 0.06, 3000, 0.5, 0.6 * a, 'highpass');
    toneTo(c, 95, 26, 1.1, 0.75 * a, 'sine');
    noiseTo(c, 1.0, 420, 0.6, 1.0 * a, 'lowpass', 0, 120);
    noiseTo(c, 0.6, 1200, 0.9, 0.35 * a, 'bandpass', 0.03);
    if (dist < 50) for (let i = 0; i < 6; i++) noiseTo(c, 0.04, 2500 + Math.random() * 2500, 5, 0.08 * a, 'bandpass', 0.25 + Math.random() * 0.7);
    duck(0.6 * a);
  },
  rocket(p?: P, dist = 0) { const c = chain(dist, panOf(p), 0.2); if (!c) return; noiseTo(c, 0.5, 900, 0.8, 0.4 * att(dist), 'bandpass', 0, 300, 0.01); toneTo(c, 320, 90, 0.35, 0.12 * att(dist), 'sawtooth'); },
  hit() { tone(1400, 1100, 0.05, 0.13, 'square'); noise(0.03, 5200, 2, 0.05, 'highpass'); },
  headshot() { tone(2100, 2600, 0.06, 0.12, 'triangle'); tone(1050, 1400, 0.09, 0.1, 'square', 0.015); noise(0.05, 7000, 3, 0.08, 'highpass'); },
  kill() { tone(700, 1400, 0.09, 0.14, 'square'); tone(1050, 2100, 0.12, 0.1, 'square', 0.07); },
  hurt() { noise(0.14, 500, 1.5, 0.35); tone(300, 140, 0.12, 0.08, 'sawtooth'); },
  clang(dist = 0, p?: P) { const a = att(dist); if (a < 0.02) return; const c = chain(dist, panOf(p), 0.2); if (!c) return; if (playTo(c, pick('ric', 2), 0.3 * a, rnd(0.08))) return; toneTo(c, 520, 260, 0.3, 0.12 * a, 'triangle'); toneTo(c, 1460, 1300, 0.25, 0.05 * a, 'sine'); noiseTo(c, 0.3, 3000, 2, 0.15 * a); },
  /** reload of the player's gun: magazine out, magazine in, bolt / slide (shotguns: shells, then the pump); dur = reload time */
  reload(dur = 0, id = '') {
    const c = ui();
    if (c && SAMPLES.size) {
      if (!dur) { playTo(c, SAMPLES.get('magin'), 0.4); return; } // ammo crate
      if (id === 'm870' || id === 'scatter') { for (let i = 0; i < 3; i++) playTo(c, SAMPLES.get('shellin'), 0.35, rnd(0.05), 0.15 + i * dur * 0.22); playTo(c, SAMPLES.get('pump'), 0.4, 1, dur * 0.8); return; }
      playTo(c, SAMPLES.get('magout'), 0.38, rnd(0.03), 0.05); playTo(c, SAMPLES.get('magin'), 0.42, rnd(0.03), dur * 0.5);
      if (id !== 'revolver' && id !== 'rail' && id !== 'rifle') playTo(c, SAMPLES.get('bolt'), 0.38, rnd(0.03), dur * 0.76);
      return;
    }
    tone(400, 300, 0.05, 0.1, 'square'); noise(0.04, 3000, 3, 0.08, 'bandpass', 0.1); tone(600, 700, 0.05, 0.1, 'square', 0.25);
  },
  capture(good: boolean) { if (good) { tone(520, 520, 0.1, 0.12, 'triangle'); tone(780, 780, 0.18, 0.12, 'triangle', 0.1); tone(1040, 1040, 0.25, 0.08, 'triangle', 0.22); } else { tone(400, 400, 0.1, 0.12, 'triangle'); tone(300, 300, 0.2, 0.12, 'triangle', 0.1); } },
  click() { tone(800, 600, 0.04, 0.08, 'square'); },
  deny() { tone(220, 160, 0.12, 0.1, 'square'); },
  /** air-raid style warning (airstrike incoming) */
  siren() { for (let i = 0; i < 3; i++) { tone(560, 880, 0.32, 0.07, 'sawtooth', i * 0.62); tone(880, 560, 0.28, 0.07, 'sawtooth', i * 0.62 + 0.32); } },
  /** jet flyby roar */
  jet(dist = 0, p?: P) { const c = chain(dist, panOf(p), 0.3); if (!c) return; noiseTo(c, 2.2, 700, 0.6, 0.35 * att(dist * 0.4), 'bandpass', 0, 2200, 1.2); toneTo(c, 180, 90, 2, 0.05 * att(dist * 0.4), 'sawtooth'); },
  /** EMP: falling electric whine + thump */
  emp(dist = 0, p?: P) { const a = att(dist * 0.5, 160); if (a < 0.02) return; const c = chain(dist, panOf(p), 0.4); if (!c) return; toneTo(c, 2400, 60, 0.9, 0.22 * a, 'sawtooth'); toneTo(c, 70, 30, 0.6, 0.5 * a, 'sine'); noiseTo(c, 0.5, 3000, 1.5, 0.25 * a, 'bandpass', 0, 400); },
  /** orbital laser hum/crackle, called a few times a second while it burns */
  laser(dist = 0, p?: P) { const a = att(dist * 0.6, 160); if (a < 0.02) return; const c = chain(dist, panOf(p), 0.3); if (!c) return; toneTo(c, 120, 110, 0.36, 0.25 * a, 'sawtooth'); toneTo(c, 880, 840, 0.36, 0.05 * a, 'square'); noiseTo(c, 0.36, 5000, 1, 0.18 * a, 'highpass'); },
  /** streak ready chime */
  ready() { tone(660, 660, 0.08, 0.1, 'triangle'); tone(990, 990, 0.16, 0.1, 'triangle', 0.09); },
  stinger(win: boolean) { const n = win ? [523, 659, 784, 1047] : [392, 349, 311, 262]; n.forEach((f, i) => { tone(f, f, 0.5, 0.09, 'triangle', i * 0.16); tone(f / 2, f / 2, 0.6, 0.06, 'sawtooth', i * 0.16); }); },
};

// ---------- ducking: big explosions push music/ambience down for a moment ----------
function duck(k: number) {
  if (!ctx || !musicBus || !ambBus || k < 0.15) return;
  const t = ctx.currentTime;
  for (const [b, base] of [[musicBus, musicOn ? 0.3 : 0], [ambBus, 0.5]] as const) { b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(base * (1 - Math.min(0.6, k)), t + 0.05); b.gain.linearRampToValueAtTime(base, t + 1.2); }
}

// ---------- ambience: wind, surf, rain, distant battle ----------
const amb = { wind: null as GainNode | null, windF: null as BiquadFilterNode | null, sea: null as GainNode | null, rain: null as GainNode | null, distT: 2, storm: false, coast: 0, birdT: 4 };
function loopNoise(freq: number, type: BiquadFilterType, q = 0.7) {
  if (!ctx || !noiseBuf || !ambBus) return null;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.5;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(ambBus); src.start();
  return { g, f };
}
function startAmbience() {
  const w = loopNoise(420, 'bandpass', 0.5); if (w) { amb.wind = w.g; amb.windF = w.f; }
  const s = loopNoise(600, 'lowpass'); if (s) amb.sea = s.g;
  const r = loopNoise(5200, 'highpass'); if (r) amb.rain = r.g;
}
/** per frame: coast = 0..1 closeness to the shore, storm = rain on, dt for random events */
export function updateAmbience(dt: number, coast: number, storm: boolean, fog: boolean) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, tm = performance.now() / 1000;
  if (amb.wind && amb.windF) { amb.wind.gain.setTargetAtTime(0.05 + 0.04 * Math.sin(tm * 0.21) + (storm ? 0.06 : 0), t, 0.5); amb.windF.frequency.setTargetAtTime(380 + 160 * Math.sin(tm * 0.13), t, 0.8); }
  if (amb.sea) amb.sea.gain.setTargetAtTime(coast * (0.1 + 0.07 * Math.max(0, Math.sin(tm * 0.55))), t, 0.4);
  if (amb.rain) amb.rain.gain.setTargetAtTime(storm ? 0.07 : 0, t, 0.8);
  // far-off battle on the other islands: muffled bursts and thumps
  amb.distT -= dt;
  if (amb.distT <= 0) {
    amb.distT = 1.5 + Math.random() * 4;
    const c = chain(110 + Math.random() * 60, (Math.random() - 0.5) * 1.6, 0.7, 0.5);
    if (c) { if (Math.random() < 0.4) { noiseTo(c, 1.2, 160, 0.7, 0.25, 'lowpass'); toneTo(c, 60, 30, 0.9, 0.12, 'sine'); } else for (let i = 0; i < 4 + Math.random() * 6; i++) noiseTo(c, 0.08, 700, 0.7, 0.12, 'lowpass', i * 0.09); }
  }
  // birds on calm maps
  if (!storm) { amb.birdT -= dt; if (amb.birdT <= 0) { amb.birdT = 5 + Math.random() * 9; const c = chain(25 + Math.random() * 30, (Math.random() - 0.5) * 1.6, 0.3, fog ? 0.5 : 0.8); if (c) for (let i = 0; i < 3; i++) { const f = 2600 + Math.random() * 1200; toneTo(c, f, f * 1.25, 0.07, 0.035, 'sine', i * 0.13); } } }
}

// ---------- dynamic music: procedural loop whose layers follow the fight ----------
const mus = { next: 0, step: 0, intensity: 0, target: 0, last: 0, menu: true, bar: 0 };
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function startMusic() { if (!ctx) return; mus.next = ctx.currentTime + 0.2; setInterval(schedule, 90); }
/** 0 = calm (menu / quiet), 0.5 = fighting, 1 = last stand */
export function setMusicState(intensity: number, menu = false) { mus.target = intensity; mus.menu = menu; }
function mNote(f: number, t: number, dur: number, vol: number, type: OscillatorType, cutoff: number, detune = 0) {
  if (!ctx || !musicBus) return;
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(lp); lp.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
}
function mHit(t: number, kind: 'kick' | 'hat' | 'snare', vol: number) {
  if (!ctx || !musicBus || !noiseBuf) return;
  if (kind === 'kick') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.25); return; }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hat' ? 0.05 : 0.15)); s.connect(f); f.connect(g); g.connect(musicBus); s.start(t, Math.random()); s.stop(t + 0.2);
}
function schedule() {
  if (!ctx || ctx.state !== 'running' || !musicOn) { if (ctx) mus.next = Math.max(mus.next, ctx.currentTime + 0.1); return; }
  mus.intensity += (mus.target - mus.intensity) * 0.04;
  const I = mus.menu ? 0.1 : mus.intensity, bpm = 92 + I * 34, s16 = 60 / bpm / 4;
  while (mus.next < ctx.currentTime + 0.25) {
    const t = mus.next, st = mus.step % 16, chord = CHORDS[Math.floor(mus.step / 32) % 4];
    if (st === 0 && mus.step % 32 === 0) for (const n of chord) { mNote(mtof(n), t, s16 * 32, 0.05, 'sawtooth', 500 + I * 1400, -7); mNote(mtof(n), t, s16 * 32, 0.05, 'sawtooth', 500 + I * 1400, 7); }
    if (I > 0.2 && st % 2 === 0) mNote(mtof(chord[0] - 24), t, s16 * 1.8, 0.11 * Math.min(1, I * 1.6), 'square', 220 + I * 500);
    if (I > 0.35) { if (st % 4 === 0) mHit(t, 'kick', 0.32 * I); if (st % 2 === 1) mHit(t, 'hat', 0.05 * I); }
    if (I > 0.6) { if (st === 4 || st === 12) mHit(t, 'snare', 0.12 * I); if ([0, 3, 6, 10, 13].includes(st)) mNote(mtof(chord[(st * 7) % 3] + 12), t, s16 * 1.5, 0.035 * I, 'triangle', 3000); }
    mus.next += s16; mus.step++;
  }
}

// ---------- FPV drone buzz: one looping voice (two detuned saw rotors + prop wash noise), pitch follows speed ----------
export interface Buzz { set(speed: number, vol: number, pan?: number): void; stop(): void }
export function droneBuzz(): Buzz | null {
  if (!ctx || !sfxBus || !noiseBuf) return null;
  const c = ctx, out = c.createGain(); out.gain.value = 0;
  const pn = c.createStereoPanner(); out.connect(pn); pn.connect(sfxBus);
  const am = c.createGain(); am.gain.value = 0.75; am.connect(out); // rotor wobble (amplitude modulation) before the volume
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(am);
  const oscs = [0, 7].map((det) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 170 + det; const g = c.createGain(); g.gain.value = 0.11; o.connect(g); g.connect(lp); o.start(); return o; });
  const wob = c.createOscillator(); wob.frequency.value = 23; const wg = c.createGain(); wg.gain.value = 0.25; wob.connect(wg); wg.connect(am.gain); wob.start();
  const ns = c.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.8;
  const ng = c.createGain(); ng.gain.value = 0.35; ns.connect(nf); nf.connect(ng); ng.connect(lp); ns.start();
  let dead = false;
  return {
    set(speed, vol, pan = 0) {
      if (dead) return; const t = c.currentTime, k = Math.max(0, Math.min(1, speed / 34));
      oscs[0].frequency.setTargetAtTime(150 + 160 * k, t, 0.12); oscs[1].frequency.setTargetAtTime(157 + 165 * k, t, 0.12);
      nf.frequency.setTargetAtTime(700 + 900 * k, t, 0.15); wob.frequency.setTargetAtTime(18 + 14 * k, t, 0.2);
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(Number.isFinite(vol) ? Math.max(0, vol) : 0, t, 0.08); out.gain.setTargetAtTime(0, t + 0.25, 0.1); // fades out by itself if the game stops updating it (pause) pn.pan.setTargetAtTime(Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) : 0, t, 0.05);
    },
    stop() {
      if (dead) return; dead = true; const t = c.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.05);
      for (const o of [...oscs, wob]) o.stop(t + 0.4); ns.stop(t + 0.4); setTimeout(() => pn.disconnect(), 600);
    },
  };
}
/** pan (-1..1) and distance of a world point from the listener, for looping voices */
export function panDist(p: { x: number; z: number; y?: number }) { return { pan: panOf(p), dist: Math.hypot(p.x - listener.x, p.z - listener.z, (p.y ?? listener.y) - listener.y) }; }
