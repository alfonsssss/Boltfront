// Sound for Boltfront. The engine lives in src/sfx/ (sample bank, buses, voices, rooms, occlusion) and every game sound
// in src/sfx/sounds.ts; this file keeps the game-facing API, the procedural music and the FPV drone buzz.
//   samples: public/sfx/*.mp3 + manifest.json, built by tools/build-sfx.mjs from recordings in ~/Boltfront/sfx-source
//            (or the Pedalboard renders from tools/audio/sfx.py). Anything missing plays runtime synthesis instead.
import { ctx, B, initEngine, setVolumes, setListenerPos, setEnvironment, setOcclusionTest, panOf, distTo, noiseBuf, musicLevel, voiceStats, resetVoiceStats, installMeter, readMeter, MAX_VOICES, type Env } from './sfx/engine';
import { loadManifest, loadPriority, loadAll, loadSlots, bankStats } from './sfx/bank';
import { sfx, gunSlots, updateVehicles, updateAmbience as ambience } from './sfx/sounds';
import { lineOfSight } from './terrain';

export { sfx, updateVehicles, setVolumes };

let bgStarted = false;
/** start fetching + decoding right away: the most common sounds first, the rest after the menu is up */
export function preloadSamples(weapon = 'rifle') {
  void loadPriority(gunSlots(weapon)).then(() => { if (!bgStarted) { bgStarted = true; setTimeout(() => void loadAll(), 1500); } });
}
/** before deploy: make sure the player's own weapon is decoded (waits at most `ms`) */
export function preloadWeapon(ids: string[], ms = 1500) {
  const p = loadSlots(ids.flatMap(gunSlots)); return Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
}
export function initAudio() {
  const fresh = !ctx;
  const c = initEngine(); if (!c) return;
  if (!fresh) return;
  setOcclusionTest(lineOfSight);
  void loadManifest(); preloadSamples();
  startMusic();
  // test hooks (headless audio test): live voices, peak voices, output level / clipping from a meter worklet
  const w = window as any;
  w.__voices = () => voiceStats().now; w.__voicesMax = () => voiceStats().peak; w.__voiceStats = voiceStats; w.__voiceReset = resetVoiceStats; w.__maxVoices = MAX_VOICES;
  w.__sfx = sfx; w.__audioState = () => ctx?.state; w.__bank = bankStats; w.__audioCtx = c;
  w.__audioMeter = installMeter; w.__audioRead = readMeter;
  const an = c.createAnalyser(); an.fftSize = 2048; B.out.connect(an); const buf = new Float32Array(2048);
  w.__audioLevel = () => { an.getFloatTimeDomainData(buf); let s = 0, pk = 0; for (const v of buf) { s += v * v; pk = Math.max(pk, Math.abs(v)); } w.__audioPeakLast = pk; return Math.sqrt(s / buf.length); };
}
export function setMuted(m: boolean) { setVolumes({ muted: m }); }
export function setMusic(on: boolean) { setVolumes({ musicOn: on }); }
/** camera position + yaw, set every frame */
export function setListener(x: number, y: number, z: number, yaw: number) { setListenerPos(x, y, z, yaw); }
export function updateAmbience(dt: number, coast: number, storm: boolean, fog: boolean) { ambience(dt, coast, storm, fog); }
/** room sound per map. The game has one island with four weathers, so the four map presets are keyed on the weather */
const ENV_OF: Record<string, Env> = { sunset: 'island', night: 'volcano', fog: 'snow', storm: 'canyon' };
let envNow = '';
export function setAudioMap(variant: string) { if (variant !== envNow && ctx) { envNow = variant; setEnvironment(ENV_OF[variant] ?? 'island'); } }

// ---------- dynamic music: procedural loop whose layers follow the fight ----------
const mus = { next: 0, step: 0, intensity: 0, target: 0, last: 0, menu: true, bar: 0 };
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let musicStarted = false;
function startMusic() { if (!ctx || musicStarted) return; musicStarted = true; mus.next = ctx.currentTime + 0.2; setInterval(schedule, 90); }
/** 0 = calm (menu / quiet), 0.5 = fighting, 1 = last stand */
export function setMusicState(intensity: number, menu = false) { mus.target = intensity; mus.menu = menu; }
function mNote(f: number, t: number, dur: number, vol: number, type: OscillatorType, cutoff: number, detune = 0) {
  if (!ctx || !B.music) return;
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(lp); lp.connect(g); g.connect(B.music); o.start(t); o.stop(t + dur + 0.05);
}
function mHit(t: number, kind: 'kick' | 'hat' | 'snare', vol: number) {
  if (!ctx || !B.music || !noiseBuf) return;
  if (kind === 'kick') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(B.music); o.start(t); o.stop(t + 0.25); return; }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hat' ? 0.05 : 0.15)); s.connect(f); f.connect(g); g.connect(B.music); s.start(t, Math.random()); s.stop(t + 0.2);
}
function schedule() {
  if (!ctx || ctx.state !== 'running' || !musicLevel()) { if (ctx) mus.next = Math.max(mus.next, ctx.currentTime + 0.1); return; }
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
  if (!ctx || !B.world || !noiseBuf) return null;
  const c = ctx, out = c.createGain(); out.gain.value = 0;
  const pn = c.createStereoPanner(); out.connect(pn); pn.connect(B.world);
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
export function panDist(p: { x: number; z: number; y?: number }) { return { pan: panOf(p), dist: distTo(p) }; }
