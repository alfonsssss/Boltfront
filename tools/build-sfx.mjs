// Builds the game's sound bank: public/sfx/<slot>_<n>.mp3 + public/sfx/manifest.json.
//
//   node tools/build-sfx.mjs            (npm run sfx)       needs ffmpeg + ffprobe on PATH
//   node tools/build-sfx.mjs --list     only show which source file would go into which slot
//   node tools/build-sfx.mjs --m4a      write AAC .m4a instead of MP3 (if a browser ever refuses the MP3s)
//   SFX_SOURCE=/some/dir node tools/build-sfx.mjs
//
// Each slot in tools/audio/slots.json is filled from, in order:
//   1. recordings in ~/Boltfront/sfx-source (WAV, also FLAC/AIFF/OGG/MP3), picked by file name and length,
//   2. the offline renders in .models/sfx-gen (python tools/audio/sfx.py, Pedalboard),
//   3. the file already in public/sfx from an earlier build (so a machine without Python keeps the renders),
// and anything still missing plays the game's runtime synthesis instead.
// Every file is run through ffmpeg: silence trimmed off both ends (not for loops), down-mixed to mono (ambience stays
// stereo), resampled to 44.1 kHz, loudness-normalised per category, short fades, seamless crossfade for loops, MP3 96 kbps.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/audio/slots.json'), 'utf8'));
const SRC = process.env.SFX_SOURCE || path.join(os.homedir(), 'Boltfront', 'sfx-source');
const GEN = path.join(ROOT, '.models', 'sfx-gen');
const OUT = path.join(ROOT, 'public', 'sfx');
const PLAN = path.join(ROOT, 'AUDIO_MENU_PLAN.md');
const SR = 44100, KBPS = 96, BUDGET = 4 * 1024 * 1024;
const LIST = process.argv.includes('--list'), M4A = process.argv.includes('--m4a'), EXT = M4A ? 'm4a' : 'mp3';

const run = (cmd, args, input) => {
  const r = spawnSync(cmd, args, { input, maxBuffer: 1 << 30 });
  if (r.error) throw new Error(`${cmd} not found: install ffmpeg (it brings ffprobe) and put it on PATH`);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};

// ---------- choosing recordings by file name ----------
// Each slot name is made of parts (rifle + close, step + grass + run ...). A part matches a file when one of its words is
// in the file name. Files that name another value of the same kind (rifle_close vs "ak47_far.wav") are rejected.
const SYN = {
  pistol: ['pistol', 'handgun', 'glock', 'm9', 'm1911', '1911', 'colt', 'beretta', '9mm', '45acp', 'revolver', 'magnum', 'deagle'],
  rifle: ['rifle', 'ak', 'ak47', 'akm', 'm4', 'm16', 'ar15', 'assault', '556', '762'],
  smg: ['smg', 'mp5', 'uzi', 'mp7', 'submachine', 'vector', 'p90'],
  carbine: ['carbine', 'sbr', 'ump', 'aug'],
  lmg: ['lmg', 'm249', 'saw', 'pkm', 'm60', 'machinegun', 'mg', 'mg42'],
  shotgun: ['shotgun', 'm870', '870', 'remington', '12ga', '12gauge', 'scatter', 'spas'],
  dmr: ['dmr', 'svd', 'dragunov', 'marksman', 'm14', 'sks', 'm110'],
  sniper: ['sniper', 'm24', 'awp', '308', 'barrett', '50cal', 'boltaction'],
  rail: ['rail', 'railgun', 'laser', 'energy'],
  suppressed: ['suppressed', 'silenced', 'silencer', 'suppressor', 'sup'],
  rocket: ['rocket', 'rpg', 'launcher', 'at4', 'bazooka', 'missile', 'law'],
  grenade: ['grenade', 'frag', 'pin'],
  close: ['close', 'near', 'closeup', 'cu', 'fp', '1p', 'firstperson', 'pov'], shot: ['shot', 'fire', 'single', 'gunshot', 'firing'],
  mech: ['mech', 'mechanism', 'mechanical', 'action', 'trigger', 'foley', 'handling', 'cycle'],
  distant: ['distant', 'dist', 'mid', 'medium', '50m', '100m', 'outdoor'],
  far: ['far', 'faraway', 'verydistant', 'long', '200m', '300m', '500m', '1km', 'km'],
  tail: ['tail', 'loop', 'auto', 'sustained', 'burst', 'echo'],
  whizz: ['whizz', 'whiz', 'flyby', 'bulletby', 'passby', 'zip', 'whoosh'],
  crack: ['crack', 'snap', 'supersonic', 'bulletcrack'],
  impact: ['impact', 'hit', 'bulletimpact'],
  ricochet: ['ricochet', 'ric', 'rico'],
  debris: ['debris', 'rubble', 'falling', 'dirtrain'],
  casing: ['casing', 'brass', 'case', 'cases'], shell: ['shell', 'hull', 'shotgunshell', 'shells'],
  dirt: ['dirt', 'earth', 'soil', 'ground', 'mud', 'gravel'], sand: ['sand', 'beach', 'dune'],
  stone: ['stone', 'rock', 'concrete', 'brick', 'asphalt', 'tile'], metal: ['metal', 'steel', 'iron', 'tin', 'deck'],
  wood: ['wood', 'wooden', 'timber', 'plank', 'board'], water: ['water', 'splash', 'puddle', 'wade', 'shallow'],
  snow: ['snow', 'ice', 'frost'], body: ['body', 'flesh', 'thud', 'bodyhit', 'cloth'], grass: ['grass', 'lawn', 'foliage', 'leaves'],
  reload: ['reload', 'reloading', 'mag', 'magazine'],
  out: ['out', 'magout', 'eject', 'release', 'remove', 'drop'], in: ['in', 'magin', 'insert', 'seat'],
  charge: ['charge', 'charging', 'chargehandle', 'chamber'], slide: ['slide', 'rack'], open: ['open', 'cover', 'feed'],
  bolt: ['bolt', 'boltaction', 'cycle'], pump: ['pump', 'rack'], dry: ['dry', 'empty', 'dryfire'], click: ['click', 'clack', 'dry'],
  explosion: ['explosion', 'explode', 'blast', 'boom', 'detonation', 'detonate', 'bomb'],
  step: ['step', 'steps', 'footstep', 'footsteps', 'foot', 'boot', 'boots'], walk: ['walk', 'walking', 'slow'], run: ['run', 'running', 'sprint', 'jog'],
  land: ['land', 'landing', 'jumpland', 'jump'],
  gear: ['gear', 'equipment', 'rattle', 'kit', 'webbing', 'jingle'],
  veh: ['vehicle', 'engine', 'motor', 'veh'], buggy: ['buggy', 'car', 'jeep', 'atv', 'quad', 'offroad'], tank: ['tank', 'armor', 'apc'],
  engine: ['engine', 'diesel', 'idle', 'motor'], tracks: ['tracks', 'track', 'treads', 'squeal'], heli: ['heli', 'helicopter', 'rotor', 'chopper'],
  servo: ['servo', 'hydraulic', 'robot'], jet: ['jet', 'plane', 'fighter', 'flyby', 'aircraft'], boat: ['boat', 'outboard', 'speedboat'],
  amb: ['ambience', 'ambient', 'amb', 'atmos', 'atmosphere', 'bg', 'background', 'roomtone'],
  wind: ['wind', 'windy', 'gust'], waves: ['waves', 'wave', 'surf', 'sea', 'ocean', 'shore'], rain: ['rain', 'raining', 'drizzle'],
  battle: ['battle', 'war', 'warfare', 'combat', 'firefight'], lava: ['lava', 'magma', 'bubbling'], bird: ['bird', 'birds', 'seagull', 'gull', 'chirp'],
  thunder: ['thunder', 'thunderstorm', 'lightning'],
};
// parts of the same kind: a file that names one of the others is not used for this slot
const KINDS = [
  ['pistol', 'rifle', 'smg', 'carbine', 'lmg', 'shotgun', 'dmr', 'sniper', 'rail', 'suppressed', 'rocket', 'grenade'],
  ['close', 'mech', 'distant', 'far', 'tail'],
  ['dirt', 'sand', 'stone', 'metal', 'wood', 'water', 'snow', 'body', 'grass'],
  ['walk', 'run', 'land'],
  ['wind', 'waves', 'rain', 'battle', 'snow', 'lava', 'bird', 'thunder'],
  ['buggy', 'tank', 'heli', 'servo', 'jet', 'boat'],
];
// what a slot needs in a file name (need), what only helps (opt). An "ak47_01.wav" is taken as a close shot, a
// "boots_sand.wav" as a walk, a "mag_in.wav" as a rifle magazine.
function partsOf(slot) {
  const p = slot.split('_');
  if (KINDS[0].includes(p[0]) && p.length === 2) return p[1] === 'close' ? { need: [p[0]], opt: ['close', 'shot'] } : { need: [p[0], p[1]] };
  if (p[0] === 'impact') return p[1] === 'body' ? { need: ['body'], opt: ['impact'] } : { need: [p[1], 'impact'] };
  if (p[0] === 'casing' || p[0] === 'shell') return { need: [p[0], p[1]] };
  if (p[0] === 'reload') {
    const act = p[p.length - 1], gun = p.length > 2 ? p[1] : null;
    const need = act === 'out' || act === 'in' ? ['reload', act] : [act === 'shell' ? 'shell' : act];
    if (act === 'shell') need.push('reload');
    return gun && gun !== 'rifle' ? { need: [...need, gun] } : { need, opt: gun ? [gun, 'reload'] : ['reload'] };
  }
  if (slot === 'dry_click') return { need: ['dry'], opt: ['click'] };
  if (p[0] === 'explosion') return p[1] === 'close' ? { need: ['explosion'], opt: ['close'] } : { need: ['explosion', p[1] === 'mid' ? 'distant' : 'far'] };
  if (p[0] === 'step') return p[2] === 'walk' ? { need: ['step', p[1]], opt: ['walk'] } : { need: ['step', p[1], p[2]] };
  if (p[0] === 'land') return { need: ['land', p[1]] };
  if (slot === 'mech_step') return { need: ['servo', 'step'] };
  if (p[0] === 'veh') return { need: p.slice(1) };
  if (p[0] === 'amb') return { need: [p[1]], opt: ['amb'] };
  return { need: p };
}
const tokens = (f) => {
  const base = path.basename(f).replace(/\.[^.]+$/, '');
  const raw = base.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const out = new Set(raw);
  for (const t of raw) for (const m of t.match(/[a-z]+|[0-9]+/g) ?? []) out.add(m);
  return out;
};
const has = (tk, word) => (SYN[word] ?? [word]).some((w) => tk.has(w));
const FOLEY = ['reload', 'charge', 'slide', 'pump', 'dry', 'casing', 'shell', 'step', 'land', 'impact', 'whizz', 'crack', 'ricochet'];

function pick(slot, spec, files) {
  const { need, opt = [] } = partsOf(slot);
  const mineAll = new Set([...need, ...opt]);
  const cat = SPEC.categories[spec.cat], [dmin, dmax] = cat.dur, mid = (dmin + dmax) / 2;
  const shot = spec.cat.startsWith('gun_');
  const scored = [];
  for (const f of files) {
    if (!need.every((w) => has(f.tk, w))) continue;
    // a file that names another value of the same kind (another gun, distance, surface, gait) belongs to that slot instead
    let bad = KINDS.some((K) => {
      const mine = K.filter((k) => mineAll.has(k)); if (!mine.length) return false;
      return K.some((k) => !mine.includes(k) && !(k === 'rifle' && K === KINDS[0]) && has(f.tk, k));
    });
    if (shot && FOLEY.some((w) => has(f.tk, w))) bad = true;              // "rifle_reload.wav" is not a shot
    if (!shot && spec.cat !== 'explosion' && spec.cat !== 'ambience' && (has(f.tk, 'far') || has(f.tk, 'distant')) && !need.includes('far') && !need.includes('distant')) bad = true;
    if (bad || f.dur < dmin * 0.6 || f.dur > dmax * 1.6) continue;
    const score = need.length + opt.filter((w) => has(f.tk, w)).length - Math.abs(Math.log(f.dur / mid)) * 0.2;
    scored.push({ f, score });
  }
  scored.sort((a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name));
  return scored.slice(0, spec.n).map((s) => s.f);
}

// ---------- audio processing ----------
const db = (x) => 10 ** (x / 20);
function decode(file, ch, trim) {
  const af = [`aresample=${SR}`];
  if (trim) af.push('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.003', 'areverse', 'silenceremove=start_periods=1:start_threshold=-62dB:start_silence=0.02', 'areverse');
  const buf = run('ffmpeg', ['-v', 'error', '-i', file, '-ac', String(ch), '-af', af.join(','), '-f', 'f32le', '-']);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4).slice();
}
/** integrated loudness (BS.1770 K-weighting, no gating: fine for steady ambience beds) */
function lufs(x, ch) {
  const n = x.length / ch; let sum = 0;
  for (let c = 0; c < ch; c++) {
    // stage 1: high shelf +4 dB @ ~1.5 kHz, stage 2: high-pass @ 38 Hz (coefficients for 44.1 kHz)
    const s1 = [1.5308412300503478, -2.650979995154729, 1.1690790799215869, -1.6636551132560204, 0.7125954280732254];
    const s2 = [1.0, -2.0, 1.0, -1.9891696736297957, 0.9891990357870394];
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < n; i++) {
      const v = x[i * ch + c];
      const y = s1[0] * v + s1[1] * a1 + s1[2] * a2 - s1[3] * b1 - s1[4] * b2; a2 = a1; a1 = v; b2 = b1; b1 = y;
      const z = s2[0] * y + s2[1] * c1 + s2[2] * c2 - s2[3] * d1 - s2[4] * d2; c2 = c1; c1 = y; d2 = d1; d1 = z;
      sum += z * z;
    }
  }
  return -0.691 + 10 * Math.log10(sum / n + 1e-12);
}
function levels(x) { let p = 0, s = 0; for (const v of x) { const a = Math.abs(v); if (a > p) p = a; s += v * v; } return { peak: 20 * Math.log10(p + 1e-9), rms: 10 * Math.log10(s / x.length + 1e-12) }; }
function shape(x, ch, cat, loop) {
  const L = levels(x); let g;
  if (cat.lufs !== undefined) g = Math.min(cat.lufs - lufs(x, ch), cat.peak - L.peak);
  else g = Math.min(cat.peak - L.peak, (cat.rms ?? 0) - L.rms + 6); // peak target, but long dense sounds can't end up much louder than short ones
  const k = db(g); for (let i = 0; i < x.length; i++) x[i] *= k;
  const n = x.length / ch;
  if (loop) { // seamless: crossfade the last 120 ms into the start, then drop it
    const m = Math.min(Math.floor(0.12 * SR), Math.floor(n / 4)), y = new Float32Array((n - m) * ch);
    y.set(x.subarray(0, (n - m) * ch));
    for (let i = 0; i < m; i++) { const a = Math.sin((i / m) * Math.PI / 2), b = Math.cos((i / m) * Math.PI / 2); for (let c = 0; c < ch; c++) y[i * ch + c] = x[i * ch + c] * a + x[(n - m + i) * ch + c] * b; }
    return { pcm: y, gain: g, ...L };
  }
  const fi = Math.min(Math.floor(0.0015 * SR), n), fo = Math.min(Math.floor(0.02 * SR), n); // tiny fade-in (no click), 20 ms fade-out
  for (let i = 0; i < fi; i++) for (let c = 0; c < ch; c++) x[i * ch + c] *= i / fi;
  for (let i = 0; i < fo; i++) for (let c = 0; c < ch; c++) x[(n - 1 - i) * ch + c] *= i / fo;
  return { pcm: x, gain: g, ...L };
}
function encode(pcm, ch, out) {
  const codec = M4A ? ['-c:a', 'aac', '-b:a', `${KBPS}k`, '-movflags', '+faststart'] : ['-c:a', 'libmp3lame', '-b:a', `${KBPS}k`];
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(ch), '-i', '-', ...codec, out], Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

// ---------- main ----------
const AUDIO = /\.(wav|wave|flac|aif|aiff|ogg|mp3)$/i;
function walk(dir) { const out = []; if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) out.push(...walk(p)); else if (AUDIO.test(e.name)) out.push(p); } return out; }
const probe = (f) => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim() || 0;

const rec = walk(SRC).map((p) => ({ path: p, name: path.relative(SRC, p).replaceAll('\\', '/'), tk: tokens(p), dur: probe(p) }));
console.log(`recordings: ${rec.length} file(s) in ${SRC}${fs.existsSync(SRC) ? '' : ' (folder not found)'}`);
const old = fs.existsSync(path.join(OUT, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')) : { slots: {} };
if (!LIST) fs.mkdirSync(OUT, { recursive: true });

const manifest = { version: 1, built: new Date().toISOString(), ext: EXT, sampleRate: SR, kbps: KBPS, slots: {}, missing: [], unused: [] };
const used = [], keep = new Set(['manifest.json']);
for (const [slot, spec] of Object.entries(SPEC.slots)) {
  const cat = SPEC.categories[spec.cat], loop = !!cat.loop, ch = cat.stereo ? 2 : 1;
  if (spec.unused) { manifest.unused.push(slot); if (!LIST) continue; } // nothing in the game plays it yet: not shipped
  const recs = pick(slot, spec, rec);
  let srcs, kind;
  if (recs.length) { srcs = recs.map((r) => r.path); kind = 'rec'; }
  else {
    srcs = []; for (let v = 0; v < spec.n; v++) { const g = path.join(GEN, `${slot}_${v}.wav`); if (fs.existsSync(g)) srcs.push(g); }
    kind = 'gen';
  }
  if (LIST) { console.log(`${slot.padEnd(22)} ${kind === 'rec' ? recs.map((r) => r.name).join(', ') : srcs.length ? '(render)' : '(missing)'}`); continue; }
  if (!srcs.length) {
    const o = old.slots?.[slot];
    if (o && o.files.every((f) => fs.existsSync(path.join(OUT, f)))) { manifest.slots[slot] = { ...o, src: o.src === 'rec' ? 'rec' : 'kept' }; o.files.forEach((f) => keep.add(f)); continue; }
    manifest.missing.push(slot); continue;
  }
  const entry = { cat: spec.cat, files: [], dur: [], loop: loop || undefined, stereo: ch === 2 || undefined, pre: spec.pre ? 1 : undefined, src: kind, from: kind === 'rec' ? recs.map((r) => r.name) : undefined };
  srcs.forEach((s, v) => {
    const { pcm, gain } = shape(decode(s, ch, !loop), ch, cat, loop);
    const name = `${slot}_${v}.${EXT}`; encode(pcm, ch, path.join(OUT, name)); keep.add(name);
    entry.files.push(name); entry.dur.push(+(pcm.length / ch / SR).toFixed(4));
    if (kind === 'rec') used.push(`${slot}_${v}  <-  ${recs[v].name}  (${recs[v].dur.toFixed(2)} s, ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB)`);
  });
  manifest.slots[slot] = entry;
}
if (LIST) process.exit(0);
for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) fs.rmSync(path.join(OUT, f)); // stale files from renamed slots
let total = 0; for (const f of keep) if (f !== 'manifest.json') total += fs.statSync(path.join(OUT, f)).size;
manifest.bytes = total;
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));

const nRec = Object.values(manifest.slots).filter((s) => s.src === 'rec').length;
const live = Object.keys(SPEC.slots).filter((s) => !SPEC.slots[s].unused);
const noRec = live.filter((s) => manifest.slots[s]?.src !== 'rec');
console.log(`${Object.keys(manifest.slots).length} slots built (${nRec} from recordings), ${manifest.missing.length} missing, ${(total / 1024).toFixed(0)} KB${total > BUDGET ? '  OVER THE 4 MB BUDGET' : ''}`);

// keep the plan's sound section current
if (fs.existsSync(PLAN)) {
  const md = [
    `_Byggd ${manifest.built.slice(0, 16).replace('T', ' ')} UTC av \`npm run sfx\`: ${Object.keys(manifest.slots).length} platser, ${(total / 1024 / 1024).toFixed(2)} MB ${EXT.toUpperCase()} (budget 4 MB)._`,
    '', `**Inspelningar som används** (${used.length} filer från \`${SRC.replace(os.homedir(), '~')}\`):`, '',
    ...(used.length ? used.map((u) => `- \`${u}\``) : ['- inga ännu: mappen var tom eller fanns inte']),
    '', `**Platser som saknar inspelning** (${noRec.length} st; de spelar Pedalboard-renderingen från tools/audio/sfx.py, och runtime-syntesen om även den saknas). Döp en WAV efter platsen, t.ex. \`pistol_close_01.wav\`, \`shotgun_far.wav\`, \`step_grass_run_2.wav\`, och kör \`npm run sfx\`:`, '',
    noRec.map((s) => `\`${s}\``).join(', '),
    ...(manifest.missing.length ? ['', `**Ingen fil alls** (runtime-syntes): ${manifest.missing.map((s) => `\`${s}\``).join(', ')}`] : []),
    ...(manifest.unused.length ? ['', `**Skeppas inte** (renderas av sfx.py men kartan/fordonet finns inte i spelet än): ${manifest.unused.map((s) => `\`${s}\``).join(', ')}`] : []),
  ].join('\n');
  const txt = fs.readFileSync(PLAN, 'utf8');
  const a = '<!-- sfx:begin -->', b = '<!-- sfx:end -->';
  if (txt.includes(a) && txt.includes(b)) fs.writeFileSync(PLAN, txt.slice(0, txt.indexOf(a) + a.length) + '\n' + md + '\n' + txt.slice(txt.indexOf(b)));
}
