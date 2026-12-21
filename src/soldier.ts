// Soldiers in the Avalanche Launch style: chibi proportions (big round helmeted head), puffy jacket with a cream fur hem,
// chunky boots and mittens, combat vest, backpack with radio antenna and team emblem, and a scarf that flutters with speed.
// Every soldier is ONE skinned mesh (all parts merged, one bone per part) + its inverted-hull outline + the scarf
// + the gun -> ~4-5 draw calls. Same exported API as the old robot.ts (robot.ts re-exports this module), and the
// same joint positions, so animation, muzzle positions and the hitboxes in game.ts are unchanged.
import * as THREE from 'three';
import { buildGun } from './guns';
import { rimMaterial, addOutline, mergeSmooth, mat, rbox as rboxS, sph, cap, cyl, tor, tube, Part } from './style3d';
// soldier boxes: one bevel segment (soft enough under the outline, ~1/3 of the triangles)
const rbox = (x: number, y: number, z: number, r: number) => rboxS(x, y, z, r, 1);

export const TEAM_COLORS = ['#19c9d6', '#ff7a1f'];
export const TEAM_NAMES = ['TIDE CORPS', 'EMBER LEGION'];

// Weapon classes stay in the API (bots and HUD use them) but no longer change the body: the kit decides the silhouette.
export type RobotClass = 'light' | 'medium' | 'heavy';
const SIDEARMS = ['m1911', 'm9', 'm93r', 'revolver', 'magnum'], LIGHT = ['smg', 'carbine', 'mp5'], HEAVY = ['lmg', 'scatter', 'rail', 'm249', 'm870', 'm24'];
export const classOf = (key: string): RobotClass => { const gun = key.split('|')[0]; return LIGHT.includes(gun) ? 'light' : HEAVY.includes(gun) ? 'heavy' : 'medium'; };
export type KitLook = 'rifleman' | 'assault' | 'engineer' | 'recon' | 'heavy' | 'medic' | 'pilot';

// ---------- palettes ----------
interface Pal { jacket: string; trim: string; pants: string; vest: string; helmet: string; stripe: string; accent: string; boots: string; scarf: [string, string]; emblem: string; metal: number }
const PALS: Pal[] = [
  { jacket: '#1fb2bf', trim: '#f4e6c8', pants: '#27345e', vest: '#2f4a5c', helmet: '#f3efe6', stripe: '#19b8c6', accent: '#f2b632', boots: '#2a2230', scarf: ['#f2b632', '#f4e6c8'], emblem: '#f2b632', metal: 0 },
  { jacket: '#e2642a', trim: '#f4e6c8', pants: '#4a3226', vest: '#5a3e2c', helmet: '#4a4d57', stripe: '#ff7a1f', accent: '#ffd23a', boots: '#2a1e1c', scarf: ['#ffd23a', '#c9452a'], emblem: '#ffd23a', metal: 0 },
];
const RIM = ['#7ff0ff', '#ffb070'];
const SKIN_TONES = ['#f2c8a2', '#e0ab80', '#b9805a', '#7e5438'];
const GOLD = '#e8b33a';

// Player skins: clothing looks (jacket, pattern on jacket + trousers via uPat, metal helmet and gear for chrome/gold, scarf)
interface Skin { jacket?: string; pants?: string; helmet?: string; vest?: string; metal?: number; scarf?: [string, string]; pat?: number; patCol?: string; swatch: string[] }
export const SKINS: Record<string, Skin> = {
  standard: { swatch: ['#1fb2bf', '#f4e6c8'] },
  desert: { jacket: '#c9a66e', pants: '#8a6a3c', vest: '#9a7a4a', pat: 1, patCol: '#8a6a3c', scarf: ['#e8d2a0', '#8a6a3c'], swatch: ['#c9a66e', '#8a6a3c'] },
  arctic: { jacket: '#e8ecef', pants: '#9aa8b4', vest: '#c4ccd4', pat: 2, patCol: '#9aa8b4', scarf: ['#9fd8ff', '#ffffff'], swatch: ['#e8ecef', '#9aa8b4'] },
  night: { jacket: '#2a2d36', pants: '#1a1c22', vest: '#3a3d46', helmet: '#24262c', scarf: ['#ff4a3a', '#2a2d36'], swatch: ['#24262b', '#ff4a3a'] },
  jungle: { jacket: '#5f7044', pants: '#3b4a2c', vest: '#4a5634', pat: 1, patCol: '#2f3b24', scarf: ['#a8c060', '#2f3b24'], swatch: ['#5f7044', '#2f3b24'] },
  crimson: { jacket: '#b0302a', pants: '#2a1c1c', pat: 3, patCol: '#1c1414', scarf: ['#ffb06a', '#1c1414'], swatch: ['#9c2a24', '#1c1414'] },
  gunmetal: { jacket: '#4a5058', pants: '#2a2e34', helmet: '#5a6068', metal: 0.6, swatch: ['#4a5058', '#2a2e34'] },
  urban: { jacket: '#8d9197', pants: '#3e4248', pat: 2, patCol: '#3e4248', swatch: ['#8d9197', '#3e4248'] },
  hazard: { jacket: '#f0c020', pants: '#24242a', vest: '#18181a', pat: 5, patCol: '#18181a', scarf: ['#18181a', '#f0c020'], swatch: ['#e8b822', '#18181a'] },
  ocean: { jacket: '#3f7fa8', pants: '#1f3a52', pat: 1, patCol: '#1f3a52', scarf: ['#9ff0ff', '#ffffff'], swatch: ['#3f6f8f', '#1f3a52'] },
  violet: { jacket: '#9a6ad8', pants: '#3a2a5a', scarf: ['#e0b0ff', '#ffffff'], swatch: ['#d8d0e0', '#c07aff'] },
  carbon: { jacket: '#2b2d31', pants: '#1c1d20', pat: 4, patCol: '#45484e', swatch: ['#2b2d31', '#45484e'] },
  copper: { jacket: '#b06a3e', pants: '#4a3426', helmet: '#c07a48', metal: 0.8, scarf: ['#ffd09a', '#6a4a34'], swatch: ['#b06a3e', '#6a4a34'] },
  bone: { jacket: '#efe7d2', pants: '#7a6a52', helmet: '#efe7d2', scarf: [GOLD, '#ffffff'], swatch: ['#efe7d2', GOLD] },
  toxic: { jacket: '#4a5a3a', pants: '#22261f', pat: 3, patCol: '#22261f', scarf: ['#8aff4a', '#22261f'], swatch: ['#3a3f38', '#8aff4a'] },
  steel: { jacket: '#8a949e', pants: '#4a525a', helmet: '#c8d0d8', metal: 1, swatch: ['#a8b0b8', '#6c747c'] },
  polar: { jacket: '#f2f6fa', pants: '#7fb4e0', pat: 2, patCol: '#7fb4e0', scarf: ['#bfefff', '#ffffff'], swatch: ['#f2f6fa', '#7fb4e0'] },
  obsidian: { jacket: '#1c1c24', pants: '#14141a', helmet: '#2a2836', metal: 0.7, scarf: ['#b06aff', '#1c1c24'], swatch: ['#14141a', '#b06aff'] },
  chrome: { jacket: '#c8ccd2', pants: '#5a5e64', helmet: '#e4e8ec', metal: 1, scarf: ['#ffffff', '#9aa0a6'], swatch: ['#e4e8ec', '#9aa0a6'] },
  royal: { jacket: '#3a2466', pants: '#22163a', helmet: GOLD, metal: 1, scarf: [GOLD, '#ffffff'], swatch: ['#3a2466', GOLD] },
  gold: { jacket: '#d8a838', pants: '#6a4a1a', helmet: GOLD, vest: '#8a6a2a', metal: 1, scarf: ['#fff1b8', GOLD], swatch: [GOLD, '#fff1b8'] },
};
let playerSkin = 'standard';
export function setPlayerSkin(id: string) { playerSkin = SKINS[id] ? id : 'standard'; }
function palOf(team: number, skin: string): Pal {
  const k = SKINS[skin], b = PALS[team]; if (team !== 0 || !k || skin === 'standard') return b;
  return { ...b, jacket: k.jacket ?? b.jacket, pants: k.pants ?? b.pants, vest: k.vest ?? b.vest, helmet: k.helmet ?? b.helmet, scarf: k.scarf ?? b.scarf, metal: k.metal ?? 0 };
}

// ---------- rig ----------
// Same joints as the old robot: hips 0.92, torso 1.34, neck 1.84, shoulders (+-0.5, 1.52), hips (+-0.16, 0.84), knees 0.40.
// Elbows are new (0.36 under the shoulder).
const BONES = ['body', 'torso', 'head', 'armL', 'elbowL', 'armR', 'elbowR', 'legL', 'kneeL', 'legR', 'kneeR'] as const;
type BoneName = typeof BONES[number];
const BI: Record<BoneName, number> = Object.fromEntries(BONES.map((b, i) => [b, i])) as any;
const PARENT: Record<BoneName, BoneName | null> = { body: null, torso: 'body', head: 'torso', armL: 'torso', elbowL: 'armL', armR: 'torso', elbowR: 'armR', legL: 'body', kneeL: 'legL', legR: 'body', kneeR: 'legR' };
const LOCAL: Record<BoneName, [number, number, number]> = {
  body: [0, 0.92, 0], torso: [0, 0.42, 0], head: [0, 0.5, 0], armL: [-0.5, 0.18, 0], elbowL: [0, -0.36, 0], armR: [0.5, 0.18, 0], elbowR: [0, -0.36, 0],
  legL: [-0.16, -0.08, 0], kneeL: [0, -0.44, 0], legR: [0.16, -0.08, 0], kneeR: [0, -0.44, 0],
};
const restWorld = (b: BoneName): THREE.Vector3 => { const p = new THREE.Vector3(...LOCAL[b]); let q = PARENT[b]; while (q) { p.add(new THREE.Vector3(...LOCAL[q])); q = PARENT[q]; } return p; };

// material kinds (vertex attribute mk): 0 cloth, 1 skin (per-soldier tone), 2 lens (glossy), 3 jacket (pattern + soot), 4 trousers (pattern + soot), 5 metal sheen, 6 glow
type BP = [geo: THREE.BufferGeometry, color: string, m: THREE.Matrix4 | undefined, bone: BoneName, mk?: number];

interface Look { team: number; kit: KitLook; player: boolean; skin: string; goggles: 'up' | 'down'; lo: boolean }
function soldierParts(L: Look): BP[] {
  const P = palOf(L.team, L.player ? L.skin : 'standard');
  // segment budget: full soldier ~7k triangles (it is drawn twice with its outline, 60 on screen in a big fight)
  const lo = L.lo, S = (r: number, w = 14, h = 10) => sph(r, lo ? 7 : Math.max(6, Math.round(w * 0.7)), lo ? 5 : Math.max(4, Math.round(h * 0.7))), C = (r: number, l: number) => lo ? new THREE.CapsuleGeometry(r, l, 2, 6) : new THREE.CapsuleGeometry(r, l, 3, 8);
  const T = (r: number, t: number, ts = 18) => tor(r, t, lo ? 4 : 5, lo ? 8 : Math.max(8, Math.round(ts * 0.62)));
  const out: BP[] = [];
  const add = (bone: BoneName, geo: THREE.BufferGeometry, color: string, m?: THREE.Matrix4, mk = 0) => out.push([geo, color, m, bone, mk]);
  const heavy = L.kit === 'heavy', bulk = heavy ? 1.14 : 1;
  const jacket = L.kit === 'pilot' ? '#8a5a3a' : P.jacket, jacketLo = new THREE.Color(jacket).multiplyScalar(0.78).getStyle();
  const metal = P.metal > 0.5 ? 5 : 0;
  // ---- hips + trousers
  add('body', S(0.3), P.pants, mat(0, -0.02, 0, 0, 0, 0, 1.12 * bulk, 0.72, 0.92), 4);
  add('body', T(0.27, 0.06), '#3a2a22', mat(0, 0.1, 0, Math.PI / 2, 0, 0, 1.1 * bulk, 1, 0.92));                 // belt
  add('body', rbox(0.12, 0.09, 0.05, 0.02), P.accent, mat(0, 0.1, 0.27), metal || 5);                           // buckle
  if (L.kit === 'engineer') for (const x of [-0.22, 0.22]) add('body', rbox(0.12, 0.14, 0.1, 0.04), '#6a4a2a', mat(x, 0.02, 0.2));
  if (L.kit === 'medic') { add('body', rbox(0.2, 0.2, 0.12, 0.05), '#f4f4f0', mat(0.3, 0.0, 0.08, 0, 0.3, 0)); add('body', rbox(0.1, 0.03, 0.02, 0.008), '#38c060', mat(0.33, 0.0, 0.15, 0, 0.3, 0)); add('body', rbox(0.03, 0.1, 0.02, 0.008), '#38c060', mat(0.33, 0.0, 0.15, 0, 0.3, 0)); }
  // ---- legs: thigh, knee, shin, big boots with a cuff
  for (const s of ['L', 'R'] as const) {
    const leg = ('leg' + s) as BoneName, knee = ('knee' + s) as BoneName;
    add(leg, C(0.15 * bulk, 0.2), P.pants, mat(0, -0.2, 0.01), 4);
    add(knee, S(0.14 * bulk), P.pants, mat(0, 0, 0.01), 4);
    add(knee, C(0.135 * bulk, 0.12), P.pants, mat(0, -0.13, 0.01), 4);
    add(knee, rbox(0.27, 0.2, 0.4, 0.09), P.boots, mat(0, -0.33, 0.06));
    add(knee, T(0.14, 0.045, 12), P.trim, mat(0, -0.22, 0.02, Math.PI / 2, 0, 0, 1, 1, 0.9));
    add(knee, rbox(0.28, 0.05, 0.42, 0.02), '#18141a', mat(0, -0.42, 0.06));                                     // sole
  }
  // ---- torso: puffy jacket with fur hem and collar, combat vest with pockets, backpack, scarf wrap
  add('torso', S(0.43, 18, 14), jacket, mat(0, 0.0, 0, 0, 0, 0, 1.0 * bulk, 1.02, 0.84 * bulk), 3);
  add('torso', T(0.36, 0.075, 20), P.trim, mat(0, -0.34, 0, Math.PI / 2, 0, 0, 1.06 * bulk, 0.9 * bulk, 1));       // fur hem
  add('torso', T(0.38, 0.035, 22), jacketLo, mat(0, -0.12, 0, Math.PI / 2, 0, 0, 1.08 * bulk, 0.92 * bulk, 1), 3);
  add('torso', rbox(0.62 * bulk, 0.44, 0.2, 0.08), P.vest, mat(0, 0.0, 0.24 * bulk), 0);                            // vest front
  add('torso', rbox(0.66 * bulk, 0.4, 0.16, 0.07), P.vest, mat(0, 0.0, -0.26 * bulk), 0);                          // vest back
  for (const x of [-0.18, 0, 0.18]) add('torso', rbox(0.15, 0.15, 0.08, 0.035), new THREE.Color(P.vest).multiplyScalar(0.82).getStyle(), mat(x * bulk, -0.1, 0.35 * bulk));
  add('torso', rbox(0.1, 0.03, 0.02, 0.01), P.accent, mat(0.2 * bulk, 0.14, 0.35 * bulk), 5);                       // rank tab
  if (L.player) add('torso', S(0.045, 8, 6), GOLD, mat(-0.2 * bulk, 0.14, 0.35 * bulk), 5);                           // gold pin
  // backpack with bedroll, team emblem and radio
  const packZ = -0.42 * bulk;
  if (L.kit !== 'assault') {
    add('torso', rbox(0.5, 0.52, 0.26, 0.11), P.pants, mat(0, 0.02, packZ));
    add('torso', C(0.09, 0.44), P.trim, mat(0, 0.32, packZ, 0, 0, Math.PI / 2));                                     // bedroll
    add('torso', rbox(0.16, 0.16, 0.03, 0.03), P.emblem, mat(0, 0.04, packZ - 0.14, 0, 0, Math.PI / 4), 5);           // emblem diamond
    const ant = L.kit === 'recon' ? 1.05 : 0.6;
    add('torso', cyl(0.012, 0.012, ant, lo ? 3 : 6), '#2a2a30', mat(0.16, 0.24 + ant / 2, packZ - 0.04));
    add('torso', S(0.03, 6, 5), L.team === 0 ? '#7ff0ff' : '#ffb06a', mat(0.16, 0.24 + ant, packZ - 0.04), 6);
  } else { // jetpack: two tanks with nozzles
    for (const x of [-0.15, 0.15]) {
      add('torso', C(0.12, 0.34), '#eef1f8', mat(x, 0.04, -0.46));
      add('torso', cyl(0.1, 0.14, 0.14, lo ? 5 : 9), '#5a6070', mat(x, -0.28, -0.46), 5);
      add('torso', T(0.12, 0.025, 12), P.accent, mat(x, 0.16, -0.46, Math.PI / 2, 0, 0), 5);
      add('torso', S(0.06, 8, 6), '#ffa030', mat(x, -0.37, -0.46), 6);
    }
    add('torso', rbox(0.46, 0.12, 0.14, 0.05), P.pants, mat(0, 0.24, -0.4));
  }
  if (L.kit === 'recon') { add('torso', rbox(0.22, 0.1, 0.1, 0.04), '#2a2a30', mat(0, 0.12, 0.38)); for (const x of [-0.06, 0.06]) add('torso', cyl(0.035, 0.035, 0.06, 8), '#7fa8d8', mat(x, 0.12, 0.44, Math.PI / 2, 0, 0), 2); }
  if (L.kit === 'pilot') add('torso', T(0.3, 0.1, 18), '#f4e6c8', mat(0, 0.34, 0, Math.PI / 2, 0, 0, 1.15, 1, 1));      // fur collar
  add('torso', T(0.2, 0.085, 16), P.scarf[0], mat(0, 0.4, 0, Math.PI / 2, 0, 0));                                     // scarf wrap
  // ---- head: face, nose, mouth/eyes, helmet with team stripe, ear pads, goggles
  const face = '#f2c8a2';
  add('head', S(0.3, 16, 12), face, mat(0, 0.1, 0.03), 1);
  add('head', S(0.05, 8, 6), face, mat(0, 0.06, 0.33), 1);                                                          // nose
  for (const x of [-0.11, 0.11]) add('head', S(0.06, 8, 6), face, mat(x * 2.3, 0.08, 0.02, 0, 0, 0, 0.6, 1, 1), 1);  // ears
  const eyeY = 0.13;
  if (L.goggles === 'up' || L.kit === 'engineer' || L.kit === 'heavy') for (const x of [-0.1, 0.1]) { add('head', S(0.04, 8, 6), '#141820', mat(x, eyeY, 0.29)); add('head', S(0.014, 6, 4), '#ffffff', mat(x + 0.015, eyeY + 0.018, 0.325)); }
  if (L.team === 0) add('head', tube([[-0.09, 0.0, 0.29], [0, -0.035, 0.31], [0.09, 0.0, 0.29]], 0.016, lo ? 4 : 8), '#8a3a2a');   // smile
  else {
    add('head', rbox(0.11, 0.022, 0.03, 0.01), '#8a3a2a', mat(0, -0.02, 0.3));                                     // firm mouth
    for (const s of [-1, 1]) add('head', rbox(0.11, 0.03, 0.03, 0.012), '#3a2418', mat(s * 0.1, eyeY + 0.075, 0.29, 0, 0, -s * 0.32)); // determined brows
  }
  const hatR = heavy ? 0.4 : 0.36;
  if (L.kit === 'pilot') { // aviator cap with ear flaps
    add('head', new THREE.SphereGeometry(0.35, lo ? 8 : 13, lo ? 5 : 9, 0, Math.PI * 2, 0, 1.6), '#6a4430', mat(0, 0.14, -0.01));
    for (const s of [-1, 1]) add('head', rbox(0.08, 0.26, 0.16, 0.06), '#6a4430', mat(s * 0.31, 0.0, 0.0));
    add('head', T(0.345, 0.05), '#f4e6c8', mat(0, 0.16, -0.01, Math.PI / 2 + 0.2, 0, 0));
  } else {
    const shell = L.kit === 'engineer' ? '#f2c230' : L.kit === 'medic' ? '#f6f6f2' : P.helmet;
    add('head', new THREE.SphereGeometry(hatR, lo ? 8 : 14, lo ? 5 : 10, 0, Math.PI * 2, 0, 1.72), shell, mat(0, 0.16, -0.02, -0.12, 0, 0), L.player && P.metal > 0.5 ? 5 : P.metal > 0.5 ? 5 : 0);
    add('head', T(hatR - 0.01, 0.045, 24), shell, mat(0, 0.12, -0.03, Math.PI / 2 - 0.12, 0, 0));                  // rim
    if (L.kit !== 'medic' && L.kit !== 'engineer') add('head', tor(hatR + 0.005, 0.05, lo ? 4 : 6, lo ? 8 : 16, Math.PI), P.stripe, mat(0, 0.16, -0.02, 0, Math.PI / 2, 0, 1, 1, 1.15)); // team stripe nose-to-neck
    if (L.kit === 'medic') { add('head', rbox(0.18, 0.06, 0.03, 0.015), '#38c060', mat(0, 0.36, 0.28, -0.7, 0, 0)); add('head', rbox(0.06, 0.18, 0.03, 0.015), '#38c060', mat(0, 0.36, 0.28, -0.7, 0, 0)); }
    if (L.kit === 'engineer') { add('head', cyl(0.06, 0.07, 0.07, lo ? 5 : 10), '#5a5a60', mat(0, 0.34, 0.25, -0.9, 0, 0), 5); add('head', S(0.05, 8, 6), '#fff2b0', mat(0, 0.37, 0.29), 6); add('head', T(0.37, 0.03), shell, mat(0, 0.13, 0, Math.PI / 2, 0, 0, 1, 1.12, 1)); }
    if (heavy) add('head', rbox(0.5, 0.12, 0.1, 0.05), '#2a3040', mat(0, 0.04, 0.3), 2);                              // visor
    if (L.kit === 'recon') add('head', new THREE.SphereGeometry(hatR + 0.04, lo ? 8 : 13, lo ? 5 : 9, Math.PI * 0.15, Math.PI * 1.7, 0, 1.9), jacketLo, mat(0, 0.14, -0.03, 0, Math.PI, 0)); // hood over the helmet
    if (L.player) add('head', rbox(0.1, 0.1, 0.03, 0.02), GOLD, mat(0, 0.36, 0.25, -0.75, 0, Math.PI / 4), 5);      // gold emblem
    for (const s of [-1, 1]) add('head', S(0.1, 10, 8), '#22242e', mat(s * 0.33, 0.06, 0, 0, 0, 0, 0.6, 1.1, 1));   // ear pads
  }
  // goggles: down over the eyes (eyes painted on the glossy lens) or pushed up on the helmet
  if (!heavy) {
    const welding = L.kit === 'engineer', down = L.goggles === 'down' && !welding, big = L.kit === 'pilot';
    const gy = down ? 0.13 : 0.3, gz = down ? 0.29 : 0.24, tilt = down ? 0 : -0.55;
    add('head', T(hatR + 0.005, 0.03, 24), '#1a1c26', mat(0, gy - 0.02, -0.02, Math.PI / 2 + tilt * 0.3, 0, 0, 1, 1.02, 1));
    for (const x of [-0.1, 0.1]) {
      add('head', cyl(big ? 0.1 : 0.085, big ? 0.1 : 0.085, 0.07, lo ? 6 : 10), '#3a3c48', mat(x, gy, gz, Math.PI / 2 + tilt, 0, 0), 5);
      add('head', cyl(big ? 0.082 : 0.07, big ? 0.082 : 0.07, 0.02, lo ? 6 : 10), welding ? '#2a2a30' : L.team === 0 ? '#9fe6ff' : '#ffc88a', mat(x, gy + (down ? 0 : 0.02), gz + 0.035, Math.PI / 2 + tilt, 0, 0), 2);
      if (down) { add('head', S(0.032, 8, 6), '#141820', mat(x, gy, gz + 0.05)); add('head', S(0.012, 6, 4), '#ffffff', mat(x + 0.02, gy + 0.02, gz + 0.06)); }
    }
  }
  // ---- arms: puffy sleeves, cream cuffs, mittens
  for (const s of ['L', 'R'] as const) {
    const arm = ('arm' + s) as BoneName, el = ('elbow' + s) as BoneName, sx = s === 'L' ? -1 : 1;
    add(arm, S(0.17 * bulk), jacket, mat(0, 0, 0), 3);
    add(arm, C(0.13 * bulk, 0.16), jacket, mat(0, -0.18, 0), 3);
    if (heavy) add(arm, rbox(0.3, 0.14, 0.34, 0.06), P.vest, mat(sx * 0.04, 0.12, 0, 0, 0, sx * 0.25));               // shoulder pad
    add(el, S(0.12 * bulk), jacket, mat(0, 0, 0), 3);
    add(el, C(0.12 * bulk, 0.1), jacket, mat(0, -0.12, 0), 3);
    add(el, T(0.115 * bulk, 0.045, 12), P.trim, mat(0, -0.21, 0, Math.PI / 2, 0, 0));
    add(el, S(0.13), P.accent, mat(0, -0.3, 0.01, 0, 0, 0, 1.0, 1.1, 1.15));
    add(el, S(0.055, 8, 6), P.accent, mat(-sx * 0.1, -0.26, 0.05));                                                    // thumb
  }
  return out;
}

// ---------- material ----------
/** FPV thermal camera on: enemy soldiers (uFlash = 1) are drawn hot (magenta HDR sentinel, see gfx.ts) through fog and darkness */
export { thermalU } from './style3d';
import { thermalU, nightVisionU } from './style3d';
export interface RobotUniforms { uFlash: { value: number }; uRim: { value: THREE.Color }; uFade: { value: number }; uPat: { value: number }; uPatCol: { value: THREE.Color }; uBase: { value: THREE.Color }; uSkin: { value: THREE.Color }; uDirt: { value: number } }

function soldierMat(u: RobotUniforms) {
  return rimMaterial(0.42, {
    key: 'soldier',
    extra: (s) => {
      Object.assign(s.uniforms, { uTherm: thermalU, uNV: nightVisionU, uFlash: u.uFlash, uRim: u.uRim, uFade: u.uFade, uPat: u.uPat, uPatCol: u.uPatCol, uSkin: u.uSkin, uDirt: u.uDirt });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float mk; varying float vMk; varying vec3 vOP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMk = mk; vOP = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uFlash, uTherm, uNV, uFade, uPat, uDirt; uniform vec3 uRim, uPatCol, uSkin; varying float vMk; varying vec3 vOP;
          float rh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float vn3(vec3 q){ vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y), mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('void main() {', `void main() {
          if (uFade < 0.99) { vec2 q = mod(floor(gl_FragCoord.xy), 4.0); float b = mod(q.x * 2.0 + q.y * 3.0 + floor(q.x / 2.0) * 5.0, 16.0) / 16.0; if (b >= uFade) discard; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vMk > 0.5 && vMk < 1.5) diffuseColor.rgb = uSkin;
          if (uPat > 0.5 && vMk > 2.5 && vMk < 4.5) { // clothing skin pattern on jacket + trousers
            vec3 q = vOP; float pm = 0.0;
            if (uPat < 1.5) pm = step(0.56, vn3(q * 5.0));
            else if (uPat < 2.5) pm = step(0.62, rh(floor(q * 18.0)));
            else if (uPat < 3.5) pm = step(0.72, fract((q.y * 1.3 + q.x * 0.6) * 6.0 + sin(q.z * 11.0 + q.x * 7.0) * 0.35));
            else if (uPat < 4.5) pm = 0.7 * step(0.5, fract((floor(q.x * 40.0) + floor(q.y * 40.0)) * 0.5));
            else pm = step(0.5, fract((q.x + q.y) * 5.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, uPatCol, pm);
          }
          if (uDirt > 0.01 && (vMk < 0.5 || vMk > 2.5 && vMk < 4.5)) { // under half health: soot and mud patches on the clothes
            float d = smoothstep(0.36, 0.6, vn3(vOP * 4.5 + 3.7)) * uDirt;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.11), d * 0.85);
          }`)
        .replace('#include <opaque_fragment>', `
          vec3 Vv = normalize(vViewPosition), Nn = normalize(normal);
          if (vMk > 1.5 && vMk < 2.5) outgoingLight += vec3(0.9) * pow(max(dot(reflect(-Vv, Nn), normalize(vec3(0.3, 0.8, 0.5))), 0.0), 24.0) + diffuseColor.rgb * 0.25; // glossy lens
          if (vMk > 4.5 && vMk < 5.5) outgoingLight += diffuseColor.rgb * pow(1.0 - abs(dot(Vv, Nn)), 1.5) * 0.6 + vec3(0.5) * pow(max(dot(reflect(-Vv, Nn), normalize(vec3(0.3, 0.8, 0.5))), 0.0), 16.0); // metal sheen
          if (vMk > 5.5) outgoingLight = diffuseColor.rgb * 2.2;                                                       // small lights
          float tr = pow(clamp(1.0 - abs(dot(Nn, Vv)), 0.0, 1.0), 3.0);
          outgoingLight += uRim * tr * 0.18 + vec3(uFlash * 0.9);
          #include <opaque_fragment>`)
        .replace('#include <fog_fragment>', '#include <fog_fragment>\n          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(2.0 + 2.5 * clamp(0.25 + 0.75 * abs(dot(normalize(normal), normalize(vViewPosition))) + step(0.5, vMk) * step(vMk, 1.5) * 0.3, 0.0, 1.0)) * vec3(1.0, 0.0, 1.0), max(uTherm, uNV) * step(0.95, uFlash)); // night vision uses the same marker (drawn green there) // thermal: heat as magenta 2..4.5, hottest facing the camera + skin');
    },
  });
}

// ---------- geometry cache ----------
const geoCache = new Map<string, THREE.BufferGeometry>();
function lookKey(L: Look) { return [L.team, L.kit, L.player ? 'p' + L.skin : '', L.goggles, L.lo ? 'lo' : ''].join(':'); }
/** skinned body geometry: every vertex rigidly bound to its part's bone */
function bodyGeo(L: Look) {
  const key = lookKey(L); let g = geoCache.get(key); if (g) return g;
  const parts = soldierParts(L);
  const list: Part[] = parts.map(([geo, col, m, bone, mk]) => {
    const t = restWorld(bone); const mm = (m ?? new THREE.Matrix4()).clone().premultiply(new THREE.Matrix4().makeTranslation(t.x, t.y, t.z));
    return [geo, col, mm, { mk: mk ?? 0, bone: BI[bone] }];
  });
  g = mergeSmooth(list);
  const b = g.getAttribute('bone') as THREE.BufferAttribute, n = b.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = b.getX(i); sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.deleteAttribute('bone');
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 1.6);
  geoCache.set(key, g); return g;
}
/** far LOD: low-poly, rest pose with the arms up as if holding a rifle, not skinned, no outline */
const lodCache = new Map<string, THREE.BufferGeometry>();
function lodGeo(L: Look) {
  const key = lookKey({ ...L, lo: true }); let g = lodCache.get(key); if (g) return g;
  const pose: Partial<Record<BoneName, [number, number]>> = { armR: [-1.5, 0], armL: [-1.2, 0.5], elbowL: [-0.4, 0] };
  const world = new Map<BoneName, THREE.Matrix4>();
  for (const b of BONES) {
    const [rx, rz] = pose[b] ?? [0, 0];
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...LOCAL[b]), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1));
    const par = PARENT[b]; world.set(b, par ? world.get(par)!.clone().multiply(local) : local);
  }
  const parts = soldierParts({ ...L, lo: true });
  g = mergeSmooth(parts.filter(([geo]) => { geo.computeBoundingSphere(); return (geo.boundingSphere?.radius ?? 1) > 0.04; }).map(([geo, col, m, bone, mk]) => [geo, col, world.get(bone)!.clone().multiply(m ?? new THREE.Matrix4()), { mk: mk ?? 0 }]));
  lodCache.set(key, g); return g;
}

// ---------- scarf tails (port of the Avalanche scarf: flutter in the vertex shader, flow from running speed) ----------
function scarfGeo(c1: string, c2: string, w: number, len: number, z: number) {
  const g = new THREE.PlaneGeometry(1, w, 10, 1); g.rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv'), n = uv.count, arr = new Float32Array(n * 3), col = new Float32Array(n * 3), a = new THREE.Color(c1), b = new THREE.Color(c2);
  for (let i = 0; i < n; i++) { const u = 1 - uv.getX(i); arr[i * 3] = u; arr[i * 3 + 1] = len; arr[i * 3 + 2] = z; const c = Math.floor(u * 10) % 4 === 3 ? b : a; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('aT', new THREE.BufferAttribute(arr, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function scarfMat(flow: { value: number }, t: { value: number }, fade: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x2a1800 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlow = flow; sh.uniforms.uT = t; sh.uniforms.uFade = fade;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aT; uniform float uFlow, uT;')
      .replace('#include <begin_vertex>', `float su = aT.x, a = mix(1.3, 0.25, uFlow);
        vec3 transformed = vec3(position.z * 0.0 + aT.z + sin(uT * 10.0 - su * 5.0) * 0.1 * su * (0.15 + uFlow), -su * aT.y * sin(a) + sin(uT * 14.0 - su * 7.0 + aT.z * 9.0) * 0.12 * su * (0.15 + uFlow), -su * aT.y * cos(a) - 0.16);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFade;').replace('void main() {', 'void main() { if (uFade < 0.5) discard;');
  };
  m.customProgramCacheKey = () => 'scarf';
  return m;
}

// ---------- model ----------
export interface RobotModel {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  kneeL: THREE.Group; kneeR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  elbowL: THREE.Group; elbowR: THREE.Group;
  muzzle: THREE.Object3D;
  gun: THREE.Group;
  parts: THREE.Mesh[];
  segs: Record<string, THREE.Mesh>;
  loose: THREE.Mesh[]; damaged: boolean;
  uni: RobotUniforms;
  cape: THREE.Mesh | null;
  kick: number; // arm recoil 0..1
  fade: number; // 1 = fully visible
  stagger: number; reload: number; sprint: number; footL: number; footR: number;
  mats: THREE.Material[];
  team: number; gunId: string; gunModel: THREE.Group | null; cls: RobotClass; isPlayer: boolean; skin: string;
  // soldier extras
  mesh: THREE.SkinnedMesh; kit: KitLook; goggles: 'up' | 'down';
  scarf: { flow: { value: number }; t: { value: number } }; scarfMesh: THREE.Group; flame: THREE.Mesh;
  hitX: number; hitZ: number; air: number; jet: boolean; slide: number; throwT: number; dying: Dying | null; look: number; lookT: number;
}
interface Dying { t: number; vx: number; vz: number; spin: number; side: number; helmet: THREE.Mesh | null; hv: THREE.Vector3; puffed: boolean }

function bone(): THREE.Group { return new THREE.Bone() as unknown as THREE.Group; }

export function buildRobot(team: number, isPlayer = false, skinId?: string): RobotModel {
  const skin = isPlayer && team === 0 ? skinId ?? playerSkin : 'standard', sk = SKINS[skin] ?? SKINS.standard;
  const P = palOf(team, skin);
  const uni: RobotUniforms = {
    uFlash: { value: 0 }, uRim: { value: new THREE.Color(RIM[team]) }, uFade: { value: 1 }, uPat: { value: sk.pat ?? 0 }, uPatCol: { value: new THREE.Color(sk.patCol ?? '#000') },
    uBase: { value: new THREE.Color(P.jacket) }, uSkin: { value: new THREE.Color(SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)]) }, uDirt: { value: 0 },
  };
  const material = soldierMat(uni);
  const root = new THREE.Group();
  const bones: Record<string, THREE.Group> = {};
  for (const b of BONES) { const o = bone(); o.name = b; o.position.set(...LOCAL[b]); bones[b] = o; const par = PARENT[b]; if (par) bones[par].add(o); }
  const goggles: 'up' | 'down' = Math.random() < 0.4 ? 'up' : 'down';
  const look: Look = { team, kit: 'rifleman', player: isPlayer, skin, goggles, lo: false };
  const mesh = new THREE.SkinnedMesh(bodyGeo(look), material); mesh.castShadow = true; mesh.frustumCulled = false;
  mesh.add(bones.body as unknown as THREE.Bone); root.add(mesh);
  const skel = new THREE.Skeleton(BONES.map((b) => bones[b] as unknown as THREE.Bone));
  root.updateMatrixWorld(true); mesh.bind(skel);
  addOutline(mesh, 0.024);
  // scarf tails at the neck (flutter with speed)
  const flow = { value: 0 }, t = { value: 0 };
  const scarfMesh = new THREE.Group(); scarfMesh.position.set(0, 0.36, -0.16); bones.torso.add(scarfMesh);
  const sm = scarfMat(flow, t, uni.uFade), sc = isPlayer ? ['#ff5a4a', '#f4e6c8'] : P.scarf;
  for (const [w, len, z] of [[0.16, 0.8, 0.07], [0.13, 0.6, -0.07]] as const) { const m = new THREE.Mesh(scarfGeo(sc[0], sc[1], w, len, z), sm); m.frustumCulled = false; scarfMesh.add(m); }
  // jetpack flame (shown while the jetpack fires)
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, 0.35), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  flame.rotation.x = Math.PI; flame.position.set(0, -0.62, -0.46); flame.visible = false; bones.torso.add(flame);
  const gun = new THREE.Group(); gun.position.set(0, -0.29, 0.03); gun.rotation.x = Math.PI / 2 + 0.15; bones.elbowR.add(gun); // grip in the right mitten
  const muzzle = new THREE.Object3D(); gun.add(muzzle);
  const m: RobotModel = {
    root, body: bones.body, torso: bones.torso, head: bones.head, legL: bones.legL, legR: bones.legR, kneeL: bones.kneeL, kneeR: bones.kneeR,
    armL: bones.armL, armR: bones.armR, elbowL: bones.elbowL, elbowR: bones.elbowR, muzzle, gun, parts: [mesh], segs: { body: mesh }, loose: [], damaged: false,
    uni, cape: null, kick: 0, fade: 1, stagger: 0, reload: -1, sprint: 0, footL: 0, footR: 0, mats: [material], team, gunId: '', gunModel: null, cls: 'medium', isPlayer, skin,
    mesh, kit: 'rifleman', goggles, scarf: { flow, t }, scarfMesh, flame, hitX: 0, hitZ: -1, air: 0, jet: false, slide: 0, throwT: 0, dying: null, look: 0, lookT: Math.random() * 5,
  };
  setGun(m, 'rifle');
  return m;
}

/** Class look from the kit (assault without the jetpack for bots: only the player has one). */
export function setKitLook(m: RobotModel, kit: string, jetpack = true) {
  const k = (kit === 'assault' && !jetpack ? 'rifleman' : kit) as KitLook;
  if (m.kit === k) return;
  m.kit = k; m.mesh.geometry = bodyGeo({ team: m.team, kit: k, player: m.isPlayer, skin: m.skin, goggles: m.goggles, lo: false });
  { const o = m.mesh.children.find((c) => c.name === 'outline') as THREE.Mesh | undefined; if (o) o.geometry = m.mesh.geometry; }
  if ((m as any).lod) { m.root.remove((m as any).lod); (m as any).lod = null; }
  if ((m as any).xray) { m.root.remove((m as any).xray); (m as any).xray = null; }
}

/** Under 50 % health: soot and mud on the clothes and a slight limp (nothing comes off: returns no debris). */
export function setRobotDamaged(m: RobotModel, on: boolean): THREE.Mesh[] {
  if (on === m.damaged) return [];
  m.damaged = on; m.uni.uDirt.value = on ? 1 : 0;
  return [];
}

/**
 * Run cycle with bounce and a little squash & stretch, walk/sprint lean, idle breathing + looking around + weight shift,
 * aim pitch shared by chest and head, two-handed rifle grip, recoil, reload (left hand to the magazine), throw, air pose,
 * hit stagger toward the hit direction, and a limp when hurt. phase in radians, amount 0..1
 */
export function animateRobot(m: RobotModel, phase: number, amount: number, pitch: number, time = 0) {
  if (m.dying) return;
  const sp = m.sprint, k = m.kick, limp = m.damaged ? 1 : 0, air = m.air;
  const run = amount * (1 - air);
  const s = Math.sin(phase), c = Math.cos(phase);
  const stride = (0.62 + sp * 0.25) * run;
  m.legL.rotation.x = s * stride * (1 - limp * 0.35) - m.footL * 0.6 - air * 0.5;
  m.legR.rotation.x = -s * stride - m.footR * 0.6 - air * 0.2;
  m.kneeL.rotation.x = Math.max(0, -c) * (0.9 + sp * 0.4) * run + Math.max(0, m.footL) * 1.3 + air * 0.9;
  m.kneeR.rotation.x = Math.max(0, c) * (0.9 + sp * 0.4) * run + Math.max(0, m.footR) * 1.3 + air * 0.4;
  const sink = Math.min(0.12, Math.max(0, Math.max(m.footL, m.footR)) * 0.5);
  const bounce = Math.abs(c) * 0.07 * run * (1 + sp * 0.5);
  m.body.position.y = 0.92 - (1 - Math.abs(c)) * 0.06 * run + bounce * 0.5 - sink - limp * Math.max(0, s) * 0.04 * run - m.slide * 0.35;
  // squash on the contact, stretch in the flight phase of the stride
  const sq = (Math.abs(c) - 0.5) * 0.08 * run;
  m.root.scale.y = (m.root.userData.sy ?? 1) * (1 + sq); m.root.scale.x = m.root.scale.z = (m.root.userData.sy ?? 1) * (1 - sq * 0.5);
  m.body.rotation.z = s * 0.06 * run + Math.sin(time * 0.37 + m.team * 2) * 0.03 * (1 - amount); // weight shift (idle: from foot to foot)
  m.body.rotation.y = s * 0.08 * run;
  const breath = Math.sin(time * 1.9 + m.team) * (1 - amount);
  // idle: every few seconds glance to the side
  m.lookT -= 0.016; if (m.lookT < 0) { m.lookT = 2.5 + Math.random() * 4; m.look = amount < 0.2 ? (Math.random() - 0.5) * 1.1 : 0; }
  const hit = m.stagger;
  m.torso.position.y = 0.42 + breath * 0.014;
  m.torso.rotation.x = sp * 0.34 + run * 0.08 - pitch * 0.35 + hit * 0.3 * m.hitZ + breath * 0.02 + m.slide * -0.3;
  m.torso.rotation.z = hit * 0.3 * m.hitX;
  m.body.rotation.x = hit * 0.1 * m.hitZ - m.slide * 0.5;
  m.torso.rotation.y = m.head.rotation.y * 0.2;
  m.head.rotation.x = -pitch * 0.45 - sp * 0.2;
  m.head.rotation.y += ((m.look) - m.head.rotation.y) * 0.05;
  // arms: rifle up with both hands; sprint lowers it across the chest; reload brings the left hand to the magazine; throw winds up
  const rl = m.reload >= 0 ? Math.sin(Math.min(1, m.reload) * Math.PI) : 0;
  const th = m.throwT > 0 ? Math.sin(Math.min(1, m.throwT / 0.5) * Math.PI) : 0;
  const lowered = sp * 0.55;
  m.armR.rotation.x = (-1.5 - pitch * 0.65 + k * 0.25) * (1 - lowered) + rl * 0.35 - th * 1.2; m.armR.rotation.z = rl * 0.15 - air * 0.2;
  m.elbowR.rotation.x = -0.15 - lowered * 0.5;
  m.armL.rotation.set((-1.05 - pitch * 0.65 + k * 0.15) * (1 - lowered * 0.9) + rl * 0.5, 0, 0.62 - rl * 0.25 + air * 0.4);
  m.elbowL.rotation.set(-0.55 - rl * 0.6 - lowered * 0.6, 0, 0);
  m.gun.position.z = 0.03 - k * 0.06; m.gun.rotation.z = sp * 0.6;
  // scarf: flows back with speed
  m.scarf.flow.value += ((Math.min(1, amount * (0.6 + sp * 0.6) + air)) - m.scarf.flow.value) * 0.1; m.scarf.t.value = time;
  m.flame.visible = m.jet; if (m.jet) m.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1);
  // two-handed grip: left mitten reaches the handguard (2-bone IK), faded out while sprinting / reloading / throwing
  const w = (1 - lowered * 1.6) * (1 - rl) * (1 - th);
  if (w > 0.02 && m.gunModel) leftHandIK(m, Math.min(1, w));
}

const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0), UPPER = 0.36, FORE = 0.3;
function leftHandIK(m: RobotModel, w: number) {
  const g = m.gunModel!, mt = g.userData.mount as { under: [number, number] } | null;
  const fore = g.userData.fore ?? (g.userData.fore = SIDEARMS.includes(g.userData.id) ? new THREE.Vector3(0, -0.07, -0.02) : mt ? new THREE.Vector3(0, mt.under[0] - 0.03, mt.under[1]) : new THREE.Vector3(0, -0.03, g.userData.muzzle.z * 0.45));
  m.root.updateMatrixWorld(true);
  g.localToWorld(_t.copy(fore)); m.torso.worldToLocal(_t);
  const S = m.armL.position; _d.subVectors(_t, S); const len = Math.min(UPPER + FORE - 0.002, Math.max(0.08, _d.length())); _d.normalize();
  const cosA = (UPPER * UPPER + len * len - FORE * FORE) / (2 * UPPER * len), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _p.set(-0.8, -0.7, -0.1); _p.addScaledVector(_d, -_p.dot(_d)).normalize(); // elbow points down and out
  _e.copy(S).addScaledVector(_d, cosA * UPPER).addScaledVector(_p, sinA * UPPER);
  _q.setFromUnitVectors(DOWN, _p.subVectors(_e, S).normalize());
  m.armL.quaternion.slerp(_q, w);
  _p.subVectors(_t, _e).normalize().applyQuaternion(_q2.copy(m.armL.quaternion).invert());
  _q.setFromUnitVectors(DOWN, _p); m.elbowL.quaternion.slerp(_q, w);
}

/** Fade a soldier (camera too close): screen-door dither in the shader. */
export function setRobotFade(m: RobotModel, f: number) {
  if (Math.abs(f - m.fade) < 0.01) return;
  m.fade = f; m.uni.uFade.value = f;
  if (m.gunModel) m.gunModel.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && (me.material as THREE.Material).type === 'MeshBasicMaterial') me.visible = f > 0.99; });
  m.root.visible = f > 0.05;
}

/** Put the weapon model in the soldier's hands (muzzle moves to the model's barrel end). */
export function setGun(m: RobotModel, id: string) {
  if (m.gunId === id) return;
  if (id !== 'rocket' && id !== 'grenade' && !SIDEARMS.includes(id.split('|')[0])) m.cls = classOf(id);
  if (m.gunModel) { m.gun.remove(m.gunModel); }
  const g = buildGun(id, m.team === 0 ? '#8ff8ff' : '#ffc07a', true, TEAM_COLORS[m.team]);
  g.scale.setScalar(1.35); g.position.set(0, 0.02, 0.05);
  m.gun.add(g); m.gunModel = g; m.gunId = id;
  m.muzzle.position.copy(g.userData.muzzle).multiplyScalar(1.35).add(g.position);
  if (m.fade < 0.99) { const f = m.fade; m.fade = -1; setRobotFade(m, f); }
}

/** Show the far LOD (true) or the full animated soldier (false). */
export function setRobotLod(m: RobotModel & { lod?: THREE.Mesh | null; lodKey?: string }, far: boolean) {
  if (far && !m.lod) {
    m.lod = new THREE.Mesh(lodGeo({ team: m.team, kit: m.kit, player: m.isPlayer, skin: m.skin, goggles: m.goggles, lo: true }), m.mats[0]); m.lod.castShadow = true; m.root.add(m.lod);
  }
  m.mesh.visible = !far; m.gun.visible = !far; m.scarfMesh.visible = !far; if (m.lod) m.lod.visible = far;
}

// ---------- x-ray silhouette (enemies marked by a spotter drone are seen through walls) ----------
const xrayMat = new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
export function setXray(m: RobotModel & { xray?: THREE.Mesh | null }, on: boolean) {
  if (!on) { if (m.xray) m.xray.visible = false; return; }
  if (!m.xray) { m.xray = new THREE.Mesh(lodGeo({ team: m.team, kit: m.kit, player: false, skin: 'standard', goggles: m.goggles, lo: true }), xrayMat); m.xray.renderOrder = 10; m.xray.scale.setScalar(1.03); m.root.add(m.xray); }
  m.xray.visible = true;
}

// ---------- hit reaction direction ----------
/** Direction the hit came from (world x/z): the stagger pushes the body away from it. */
export function setHitFrom(m: RobotModel, dx: number, dz: number, yaw: number) {
  const l = Math.hypot(dx, dz) || 1, cx = dx / l, cz = dz / l;
  // into the soldier's frame (forward = +z)
  const lx = cx * Math.cos(yaw) - cz * Math.sin(yaw), lz = cx * Math.sin(yaw) + cz * Math.cos(yaw);
  m.hitX = lx; m.hitZ = lz;
}

// ---------- death (PEGI 12): tumble over, helmet pops off, then a cartoon smoke puff with stars and the soldier is gone ----------
const dying = new Set<RobotModel>();
const helmetGeo = new Map<string, THREE.BufferGeometry>();
const helmetMat = rimMaterial(0.42, { key: 'helm' });
export interface DeathFx { puff(p: THREE.Vector3): void; dust(p: THREE.Vector3): void }
export function startDeath(m: RobotModel, push: THREE.Vector3, scene: THREE.Scene) {
  const yaw = m.root.rotation.y, l = Math.hypot(push.x, push.z) || 1;
  const fx = push.x / l, fz = push.z / l;
  // fall away from the hit, in the soldier's frame
  const lx = fx * Math.cos(yaw) - fz * Math.sin(yaw), lz = fx * Math.sin(yaw) + fz * Math.cos(yaw);
  const P = palOf(m.team, m.isPlayer ? m.skin : 'standard');
  const hk = m.team + P.helmet + m.kit; let hg = helmetGeo.get(hk);
  if (!hg) {
    const col = m.kit === 'engineer' ? '#f2c230' : m.kit === 'medic' ? '#f6f6f2' : m.kit === 'pilot' ? '#6a4430' : P.helmet;
    hg = mergeSmooth([[new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, 1.72), col], [tor(0.35, 0.045, 6, 20), col, mat(0, -0.04, 0, Math.PI / 2, 0, 0)], [tor(0.365, 0.05, 6, 20, Math.PI), P.stripe, mat(0, 0, 0, 0, Math.PI / 2, 0, 1, 1, 1.15)]]);
    helmetGeo.set(hk, hg);
  }
  const helmet = new THREE.Mesh(hg, helmetMat); helmet.castShadow = true; addOutline(helmet, 0.024);
  m.head.updateWorldMatrix(true, false); helmet.position.setFromMatrixPosition(m.head.matrixWorld).add(new THREE.Vector3(0, 0.18, 0)); helmet.rotation.y = yaw;
  scene.add(helmet);
  m.dying = { t: 0, vx: lx, vz: lz, spin: (Math.random() - 0.5) * 0.6, side: Math.random() < 0.5 ? -1 : 1, helmet, hv: new THREE.Vector3(fx * 2.5 + (Math.random() - 0.5) * 2, 5.5 + Math.random() * 2, fz * 2.5 + (Math.random() - 0.5) * 2), puffed: false };
  m.flame.visible = false; m.uni.uFlash.value = 0.6;
  dying.add(m);
}
/** Stop a death animation (the unit respawned): pose back to standing. */
export function resetSoldier(m: RobotModel) {
  const d = m.dying; if (!d) return;
  if (d.helmet) { d.helmet.parent?.remove(d.helmet); }
  m.dying = null; dying.delete(m);
  m.root.rotation.x = m.root.rotation.z = 0; m.root.scale.setScalar(m.root.userData.sy ?? 1); m.body.position.set(0, 0.92, 0); m.body.rotation.set(0, 0, 0);
  for (const b of [m.torso, m.head, m.armL, m.armR, m.elbowL, m.elbowR, m.legL, m.legR, m.kneeL, m.kneeR]) b.rotation.set(0, 0, 0);
  m.root.visible = true;
}
/** Per frame: tumble, helmet bounce, puff at 1.5 s, remove at ~1.7 s. */
export function updateDying(dt: number, ground: (x: number, z: number, y: number) => number, fx: DeathFx) {
  for (const m of dying) {
    const d = m.dying!; d.t += dt; const t = d.t;
    const fall = Math.min(1, t / 0.55), ease = fall * fall * (3 - 2 * fall);
    // ragdoll-ish: whole body tips over away from the hit (pivot at the feet), knees and arms go loose
    m.root.rotation.x = -ease * 1.45 * (Math.abs(d.vz) > 0.3 ? Math.sign(d.vz) : 0.6);
    m.root.rotation.z = ease * 1.2 * (d.vx || d.side * 0.4);
    m.body.position.y = 0.92 - ease * 0.25;
    m.kneeL.rotation.x = ease * 1.1; m.kneeR.rotation.x = ease * 0.5;
    m.armL.rotation.x = -0.4 - ease * 1.6; m.armL.rotation.z = ease * 0.9; m.armR.rotation.x = -0.8 - ease * 1.3; m.armR.rotation.z = -ease * 0.7;
    m.head.rotation.x = ease * 0.5; m.torso.rotation.x = -ease * 0.3 + Math.sin(t * 18) * 0.05 * (1 - fall);
    if (fall >= 1 && t < 0.75) { const b = Math.sin((t - 0.55) / 0.2 * Math.PI) * 0.06; m.root.position.y += b * dt * 10; }
    m.uni.uFlash.value = Math.max(0, m.uni.uFlash.value - dt * 3);
    // helmet: flies off, bounces twice, rolls
    const h = d.helmet;
    if (h) {
      d.hv.y -= 20 * dt; h.position.addScaledVector(d.hv, dt); h.rotation.x += d.hv.z * dt * 2; h.rotation.z -= d.hv.x * dt * 2;
      const gy = ground(h.position.x, h.position.z, h.position.y) + 0.2;
      if (h.position.y < gy) { h.position.y = gy; if (d.hv.y < -2) { d.hv.y *= -0.45; d.hv.x *= 0.6; d.hv.z *= 0.6; fx.dust(h.position); } else { d.hv.y = 0; d.hv.x *= 0.9; d.hv.z *= 0.9; } }
    }
    if (t > 1.5 && !d.puffed) { d.puffed = true; m.root.updateWorldMatrix(true, false); const p = new THREE.Vector3().setFromMatrixPosition(m.body.matrixWorld); fx.puff(p); if (h) fx.puff(h.position.clone()); }
    if (t > 1.62) {
      m.root.parent?.remove(m.root); if (h) h.parent?.remove(h); d.helmet = null;
      dying.delete(m); // pose is reset when the unit spawns again
      m.root.visible = false;
    }
  }
}

// ---------- first-person mittens and sleeves (in the team colour, cream cuff, outline) ----------
const fpCache = new Map<string, THREE.BufferGeometry>();
export function buildViewArms(team: number, skin = 'standard'): { right: THREE.Mesh; left: THREE.Mesh } {
  const P = palOf(team, skin), key = team + skin;
  let g = fpCache.get(key);
  if (!g) {
    // one arm, pointing along +z (toward the hand at the origin), sleeve back toward the camera
    g = mergeSmooth([
      [cap(0.075, 0.42), P.jacket, mat(0, 0, -0.32, Math.PI / 2, 0, 0)],
      [tor(0.07, 0.03, 7, 14), P.trim, mat(0, 0, -0.08)],
      [sph(0.085, 14, 10), P.accent, mat(0, 0, 0.0, 0, 0, 0, 1.0, 0.85, 1.25)],
      [sph(0.035, 8, 6), P.accent, mat(-0.06, 0.03, 0.02)],
    ]);
    fpCache.set(key, g);
  }
  const m1 = rimMaterial(0.42, { key: 'fparm' });
  const right = new THREE.Mesh(g, m1), left = new THREE.Mesh(g, m1);
  for (const a of [right, left]) { addOutline(a, 0.005); a.renderOrder = 5; a.traverse((o) => { (o as THREE.Mesh).renderOrder = 5; }); }
  return { right, left };
}

/** Outlines are under a pixel wide past ~28 m: hide them there so the vertex work (skinning twice) is skipped. Toggles only on change. */
export function setRobotOutline(m: RobotModel & { olOn?: boolean; olGun?: string }, on: boolean) {
  if (m.olOn === on && m.olGun === m.gunId) return;
  m.olOn = on; m.olGun = m.gunId;
  m.root.traverse((o) => { if (o.name === 'outline') o.visible = on; });
}
