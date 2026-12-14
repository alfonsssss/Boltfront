// Sample bank: reads public/sfx/manifest.json (written by tools/build-sfx.mjs), fetches and decodes the files into an
// AudioBuffer cache. Decoding runs on an OfflineAudioContext, so it can start before the player's first click (the real
// AudioContext may only start after a user gesture). Loading is in priority order: the player's weapon and the most
// common sounds before deploy, everything else in the background once the menu is up.

export interface SlotInfo { cat: string; files: string[]; dur: number[]; loop?: boolean; stereo?: boolean; pre?: number; src: string }
interface Manifest { ext: string; sampleRate: number; slots: Record<string, SlotInfo>; missing: string[] }

const BASE = './sfx/';
let manifest: Manifest | null = null;
let manifestP: Promise<Manifest | null> | null = null;
const bufs = new Map<string, (AudioBuffer | null)[]>();
const slotP = new Map<string, Promise<void>>();
const last = new Map<string, number>();
let decoder: OfflineAudioContext | null = null;
let bytes = 0;

export function loadManifest() {
  manifestP ??= fetch(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : null)).then((m: Manifest | null) => (manifest = m)).catch(() => null);
  return manifestP;
}
export const slotInfo = (s: string) => manifest?.slots[s];

function dec() {
  if (decoder) return decoder;
  const AC = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  decoder = new AC(1, 1, manifest?.sampleRate ?? 44100);
  return decoder!;
}
/** MP3 adds encoder delay/padding that some browsers keep: cut the buffer to the length the manifest promises */
function trim(b: AudioBuffer, dur: number, loop: boolean) {
  const want = Math.round(dur * b.sampleRate); if (!want || b.length <= want + 16) return b;
  const d0 = b.getChannelData(0); let peak = 0; for (let i = 0; i < Math.min(d0.length, 8192); i++) peak = Math.max(peak, Math.abs(d0[i]));
  const thr = Math.max(1e-4, peak * (loop ? 0.02 : 0.004)), lim = Math.min(b.length - want, 4096);
  let lead = 0; while (lead < lim && Math.abs(d0[lead]) < thr) lead++;
  if (!loop) lead = Math.max(0, lead - 8);
  const out = new AudioBuffer({ length: want, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate });
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(lead, lead + want), c);
  return out;
}
async function fetchOne(slot: string, i: number, info: SlotInfo) {
  try {
    const r = await fetch(BASE + info.files[i]); if (!r.ok) return;
    const data = await r.arrayBuffer(); bytes += data.byteLength;
    const b = await new Promise<AudioBuffer>((res, rej) => dec().decodeAudioData(data, res, rej));
    bufs.get(slot)![i] = trim(b, info.dur[i], !!info.loop);
  } catch { /* undecodable: the slot falls back to runtime synthesis */ }
}
export function loadSlot(slot: string) {
  let p = slotP.get(slot); if (p) return p;
  const info = manifest?.slots[slot]; if (!info) return Promise.resolve();
  bufs.set(slot, info.files.map(() => null));
  p = Promise.all(info.files.map((_, i) => fetchOne(slot, i, info))).then(() => {});
  slotP.set(slot, p); return p;
}
/** load slots with a few requests in flight at a time */
export async function loadSlots(slots: string[], conc = 6) {
  await loadManifest(); if (!manifest) return;
  const q = slots.filter((s) => manifest!.slots[s] && !slotP.has(s));
  await Promise.all(Array.from({ length: conc }, async () => { for (let s = q.shift(); s; s = q.shift()) await loadSlot(s); }));
}
/** everything marked "pre" in the manifest plus the given extra slots (the player's weapon) */
export async function loadPriority(extra: string[] = []) {
  await loadManifest(); if (!manifest) return;
  await loadSlots([...extra, ...Object.entries(manifest.slots).filter(([, s]) => s.pre).map(([k]) => k)]);
}
export async function loadAll() { await loadManifest(); if (manifest) await loadSlots(Object.keys(manifest.slots), 4); }

/** a decoded variant of a slot (random, never the same one twice in a row), or null while it isn't loaded */
export function buf(slot: string): AudioBuffer | null {
  const a = bufs.get(slot); if (!a) { if (manifest?.slots[slot]) void loadSlot(slot); return null; }
  const n = a.length; if (!n) return null;
  let i = Math.floor(Math.random() * n);
  if (n > 1 && i === last.get(slot)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  for (let k = 0; k < n; k++) { const b = a[(i + k) % n]; if (b) { last.set(slot, (i + k) % n); return b; } }
  return null;
}
export const hasSlot = (slot: string) => !!bufs.get(slot)?.some(Boolean);
export function bankStats() {
  let loaded = 0, total = 0; for (const a of bufs.values()) { total += a.length; loaded += a.filter(Boolean).length; }
  return { slots: manifest ? Object.keys(manifest.slots).length : 0, loaded, requested: total, bytes, missing: manifest?.missing ?? [] };
}
