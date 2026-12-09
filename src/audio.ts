// Tiny synthesized sound kit (no audio files -> tiny build).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  try {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { ctx = null; }
}
export function setMuted(m: boolean) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }

function noise(dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', when = 0) {
  if (!ctx || !master || !noiseBuf) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', when = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

/** distance-attenuated volume */
const att = (d: number) => Math.max(0, 1 - d / 120) ** 1.6;

export const sfx = {
  shoot(dist = 0) { const a = att(dist); if (a < 0.02) return; noise(0.09, 1800, 0.9, 0.5 * a); tone(900, 180, 0.08, 0.12 * a, 'sawtooth'); },
  boom(dist = 0) { const a = att(dist * 0.6); if (a < 0.02) return; noise(0.7, 260, 0.6, 1.0 * a, 'lowpass'); tone(120, 35, 0.5, 0.4 * a, 'sine'); },
  rocket() { noise(0.35, 700, 0.8, 0.35, 'bandpass'); tone(300, 90, 0.3, 0.12, 'sawtooth'); },
  hit() { tone(1400, 1100, 0.05, 0.13, 'square'); },
  kill() { tone(700, 1400, 0.09, 0.14, 'square'); tone(1050, 2100, 0.12, 0.1, 'square', 0.07); },
  hurt() { noise(0.12, 500, 1.5, 0.35); },
  clang(dist = 0) { const a = att(dist); if (a < 0.02) return; tone(520, 260, 0.25, 0.12 * a, 'triangle'); noise(0.3, 3000, 2, 0.15 * a); },
  reload() { tone(400, 300, 0.05, 0.1, 'square'); tone(600, 700, 0.05, 0.1, 'square', 0.25); },
  capture(good: boolean) { if (good) { tone(520, 520, 0.1, 0.12, 'triangle'); tone(780, 780, 0.18, 0.12, 'triangle', 0.1); } else { tone(400, 400, 0.1, 0.12, 'triangle'); tone(300, 300, 0.2, 0.12, 'triangle', 0.1); } },
  click() { tone(800, 600, 0.04, 0.08, 'square'); },
};
