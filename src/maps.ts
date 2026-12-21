// Battle maps. Rules every map keeps, so the game code works unchanged:
//  - point-symmetric ground (terrain.ts mixes h(x,z) and h(-x,-z)), C in the middle, D = -B, E = -A
//  - bases at (0, -128) for Tide and (0, 128) for Ember, land falling off into the sea at the edge
//  - `half` is placed twice (turned 180 degrees around the middle), `one` once: every flag has its own place, at mirrored
//    distances, and tools/sim.cjs checks that neither team gains from the difference
// Layout units are metres, angles degrees; module names come from tools/blender/kit.py.
export type MapId = 'island' | 'snow' | 'canyon' | 'volcano';

type RGB = [number, number, number];
/** module, x, z, turn, [height above the ground (or absolute with '=')], [tint] */
export type Place = [string, number, number, number, (number | string)?, string?];
export interface Pad { x: number; z: number; hx: number; hz: number; ry?: number; h?: number; fall?: number; pave?: 'stone' | 'concrete' | 'dirt' | null; one?: boolean }
export interface Road { pts: [number, number][]; w: number; kind?: 'dirt' | 'concrete' | 'stone' }
export type Tree = 'pine' | 'olive' | 'cypress' | 'palm' | 'dead' | 'fir';
export interface Layout {
  half: Place[]; one: Place[]; pads: Pad[]; roads: Road[];
  /** random filling between the hand-placed things: cover modules, trees per kind, how many trees */
  cover: string[]; trees: Partial<Record<Tree, number>>; treeCount: number; bush: number; palms: number;
  /** height of the C flag's floor when it is not on the ground */
  flagC?: number;
}
export interface MapDef {
  id: MapId; name: string; desc: string;
  A: { x: number; z: number }; B: { x: number; z: number };
  /** ground height before the island falloff (metres above the beach) */
  shape: (x: number, z: number, fbm: (x: number, z: number) => number) => number;
  /** last word on the height (harbour basins) */
  post?: (x: number, z: number, h: number) => number;
  /** ground: texture layer + tint for the main cover, the patches in it, slopes, beach, roads */
  ground: { base: [string, RGB]; alt: [string, RGB]; rock: [string, RGB]; beach: [string, RGB]; road: [string, RGB]; patch: number; grass: number; grassCol: [string, string] };
  lava?: number;
  /** the flag that is defended in WAVES (one with houses and cover around it); default the middle one */
  waves?: number;
  layout: Layout;
  /** minimap colours: low ground, high ground */
  mini: [RGB, RGB];
}

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * (1 - ss(r * 0.35, r, Math.hypot(x - cx, z - cz)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** both headquarters look alike: hangar, tents, watch tower, vehicle park (kept clear for tanks and aircraft) */
const HQ: Place[] = [
  ['hangar', -29, -137, 0], ['tower', 31, -121, 0], ['tent', -30, -120, 90], ['tent', -38, -120, 90], ['gen', -20, -121, 20], ['truck', -14, -141, 80],
  ['tank', 30, -138, 90], ['crates', -19, -130, 30], ['hesco', -12, -110, 0], ['hesco', 13, -110, 0], ['sandring', -22, -108, 0], ['sandring', 24, -109, 0], ['barrier', 5, -107, 90], ['barrier', -5, -107, 90],
  ['lamp', -17, -114, 180], ['lamp', 20, -115, 180], ['pallets', -22, -127, 0], ['mast', -42, -134, 0],
];
const C1 = '#b5523a', C2 = '#3f7f86', C3 = '#d9a441', C4 = '#5d6f7a', C5 = '#7f8a56';

export const MAPS: MapDef[] = [
  {
    id: 'island', name: 'Sunset Island', desc: 'Old town, harbour, shipyard and a bunker hill around the red bridge.',
    A: { x: -62, z: -44 }, B: { x: 104, z: -62 },
    shape: (x, z, fbm) => {
      let h = 5.2 + (fbm(x * 0.014 + 11, z * 0.014 + 7) - 0.5) * 7;
      for (const s of [1, -1]) h += bump(x * s, z * s, -118, -96, 46, 17) + bump(x * s, z * s, 66, -132, 30, 9) + bump(x * s, z * s, -118, -14, 30, 10) + bump(x * s, z * s, 34, -62, 22, 4);
      // the ravine: steep walls, a gentle way down at both ends and one path on each side
      const d = Math.abs(z - 5 * Math.sin(x * 0.06)), side = z > 0 ? 1 : -1;
      const top = 16 + 20 * (1 - ss(4, 13, Math.abs(x * side - 29)));
      const k = (1 - ss(8, top, d)) * (1 - ss(44, 72, Math.abs(x)));
      return mix(h, -1.7 + 0.5 * fbm(x * 0.05, z * 0.05), k);
    },
    post: (x, z, h) => { const s = x > 0 ? 1 : -1, k = ss(123.5, 128, x * s) * (1 - ss(38, 50, Math.abs(z * s + 62))); return mix(h, -4.5, k); },
    ground: { base: ['grass', [1.22, 0.92, 0.86]], alt: ['dirt', [1.0, 0.93, 0.82]], rock: ['rock', [1.12, 1.04, 0.94]], beach: ['sand', [1, 0.97, 0.92]], road: ['dirt', [1.14, 1.06, 0.96]], patch: 0.42, grass: 1, grassCol: ['#6f7238', '#b3a862'] },
    waves: 0,
    layout: {
      flagC: 8.2, cover: ['rock_a', 'wall_low', 'rock_a', 'sandbags', 'crates', 'wall_low', 'hesco', 'rock_a'], trees: { pine: 3, olive: 4, cypress: 2, dead: 0.4 }, treeCount: 230, bush: 420, palms: 46,
      pads: [
        { x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: 'dirt' }, { x: 0, z: -29, hx: 9, hz: 8, h: 8.1, fall: 9, pave: null },
        { x: -62, z: -44, hx: 29, hz: 25, h: 8.4, fall: 16, pave: null, one: true }, { x: -62, z: -44, hx: 14, hz: 12, h: 8.4, fall: 1, pave: 'stone', one: true },
        { x: 104, z: -62, hx: 20, hz: 29, h: 2.3, fall: 24, pave: 'concrete', one: true }, { x: -104, z: 62, hx: 20, hz: 29, h: 2.3, fall: 24, pave: 'concrete', one: true },
        { x: 62, z: 44, hx: 17, hz: 16, h: 10, fall: 17, pave: 'dirt', one: true },
      ],
      roads: [
        { pts: [[0, -112], [9, -94], [9, -72], [2, -48], [0, -20]], w: 5.5 },
        { pts: [[-8, -112], [-34, -98], [-52, -80], [-56, -58]], w: 4.5 },
        { pts: [[-66, -34], [-74, -18], [-68, 2], [-82, 28], [-92, 44]], w: 4.5 },
        { pts: [[10, -112], [42, -100], [72, -88], [92, -74]], w: 4.5 },
        { pts: [[-46, -44], [-26, -46], [0, -42]], w: 4 }, { pts: [[84, -58], [50, -46], [2, -46]], w: 4 },
      ],
      half: [
        ...HQ,
        ['quay', 124.5, -84, 90, '=2.3'], ['quay', 124.5, -74, 90, '=2.3'], ['quay', 124.5, -64, 90, '=2.3'], ['quay', 124.5, -54, 90, '=2.3'], ['quay', 124.5, -44, 90, '=2.3'],
        // main road and the bridge heads
        ['sandbags', -5.5, -26, 0], ['sandbags', 5.5, -30, 0], ['barrier', 2.6, -12, 20, '=8.27'], ['crates', -2.8, -5, 0, '=8.27'], ['car', 2.2, 3, 12, '=8.27', '#c7a27a'],
        ['ruin', 20, -84, 90], ['house1', -8, -84, 90], ['wall_low', -4, -76, 90], ['wall_low', -9, -66, 0], ['truck', 15, -60, 15], ['house1', 24, -44, -90], ['wall_low', 17, -39, 0], ['wall_low', 13, -52, 90],
        ['hesco', 1, -96, 0], ['car', 14, -100, 60, 0, '#a9b7b4'], ['pole', 14, -88, 0], ['pole', 14, -66, 0], ['pole', 6, -44, 0], ['pole', -6, -100, 0],
        // west road, fords
        ['wall_low', -30, -92, 35], ['ruin', -40, -100, 40], ['cliff', -22, -70, 30], ['rock_a', -30, -78, 0], ['stall', -44, -78, 40], ['wall_low', -36, -58, 0], ['wall_low', -40, -52, 90],
        ['house1', -84, -8, 90], ['wall_low', -76, -4, 0], ['hesco', -66, 8, 80], ['rock_a', -58, -4, 40], ['sandbags', -72, 12, 90], ['ruin', -96, 24, 0], ['car', -78, 22, 30, 0, '#c98b5a'],
        // east road
        ['house2', 44, -88, 200], ['wall_low', 52, -92, 30], ['wall_low', 36, -94, 30], ['truck', 62, -92, 110], ['rock_a', 56, -76, 0], ['cliff', 34, -66, 0], ['crates', 48, -62, 0], ['hesco', 72, -76, 60], ['wall_low', 64, -52, 90], ['house1', 74, -44, 180], ['rock_a', 58, -36, 90],
        // down in the ravine
        ['rock_a', -10, 2, 0], ['rock_a', 14, -5, 70], ['crates', -22, 3, 20], ['cliff', -38, 9, 180], ['rock_a', 32, 0, 30], ['sandbags', 4, 6, 80], ['rock_a', -46, -3, 10], ['car', -30, -5, 70, 0, '#8a6a52'],
      ],
      one: [
        ['bridge', 0, 0, 0, '=8.25'],
        // A: the old town around its square
        ['house2', -79, -40, 90], ['houseflat', -46, -45, -90], ['shop', -64, -60, 0], ['house2', -70, -26, 180], ['house1', -58, -27, 180], ['ruin', -44, -30, -90], ['house1', -80, -55, 90], ['houseflat', -46, -62, 0], ['archway', -55, -61, 0],
        ['fountain', -56, -38, 0], ['stall', -69, -49, 20], ['stall', -58, -51, -10], ['car', -70, -35, 75, 0, '#b0563c'], ['wall_low', -52, -52, 90], ['lamp', -71, -54, 40], ['lamp', -51, -36, 220], ['crate', -66, -40, 10], ['pallets', -53, -43, 0], ['wall_high', -83, -48, 90], ['wall_high', -86, -34, 90], ['wall_high', -64, -24, 0], ['wall_low', -88, -44, 90],
        // B: container harbour
        ['warehouse', 84, -64, 90], ['crane', 113, -64, 0], ['cont2', 95, -72, 90, 0, C1], ['cont', 95, -55, 90, 0, C2], ['cont_open', 102, -77, 0, 0, C3], ['cont2', 111, -75, 0, 0, C4], ['cont2', 116, -52, 90, 0, C2], ['cont', 107, -47, 0, 0, C1], ['cont', 99, -44, 0, 0, C5], ['cont', 104, -84, 0, 0, C1], ['cont2', 113, -86, 90, 0, C3], ['cont_open', 92, -86, 90, 0, C4],
        ['crates', 100, -66, 10], ['crates', 108, -57, 80], ['crate', 114, -81, 0], ['barrier', 98, -62, 90], ['pallets', 109, -68, 0], ['gen', 90, -49, 0], ['pier', 134, -49, 90, '=2.3'], ['lamp', 120, -70, -90], ['lamp', 120, -48, -90], ['truck', 84, -84, 0],
        // D: the shipyard
        ['shipshed', -112, 48, -90], ['hull', -114, 48, -90], ['hull', -108, 72, 25], ['scaffold', -104, 80, 25], ['warehouse', -84, 64, -90], ['cont_open', -96, 82, 0, 0, C2], ['cont', -99, 60, 90, 0, C3], ['crates', -104, 58, 0], ['crates', -112, 62, 40], ['crate', -98, 72, 0], ['gen', -93, 50, 90], ['tank', -90, 80, 0], ['pallets', -101, 68, 30], ['pallets', -116, 60, 0], ['barrier', -96, 66, 60], ['hesco', -92, 90, 0], ['pier', -134, 49, 90, '=2.3'], ['lamp', -119, 60, 90], ['lamp', -96, 42, 180], ['truck', -84, 82, 180],
        // E: the bunker hill
        ['bunker', 62, 32, 180], ['mast', 75, 54, 0], ['tower', 48, 53, 180], ['hesco', 49, 38, 60], ['hesco', 76, 37, -60], ['cliff', 47, 25, 20], ['rock_a', 70, 25, 40], ['sandring', 76, 60, 30], ['tent', 62, 57, 0], ['gen', 68, 50, 0], ['crates', 56, 43, 0], ['crates', 69, 43, 50], ['sandbags', 62, 50, 0], ['truck', 78, 47, 10], ['cont', 50, 45, 90, 0, C5], ['sandbags', 44, 32, 40], ['sandbags', 80, 26, -40],
      ],
    },
    mini: [[178, 160, 104], [112, 124, 66]],
  },
  {
    id: 'snow', name: 'Snow Pass', desc: 'A frozen lake between snowy peaks, a ski station and log cabins.',
    A: { x: -48, z: -62 }, B: { x: 58, z: -30 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.014 + 3, z * 0.014 - 9);
      const vx = Math.abs(x + 24 * Math.sin(z * 0.021)); // the pass snakes from base to base
      const peaks = 0.65 + 0.7 * fbm(x * 0.03 - 20, z * 0.03 + 5);
      return 3 + n * 9 + ss(48, 118, vx) * 24 * peaks;
    },
    ground: { base: ['snow', [1, 1, 1]], alt: ['snow', [0.9, 0.93, 0.98]], rock: ['rock', [0.8, 0.84, 0.92]], beach: ['snow', [0.86, 0.88, 0.92]], road: ['dirt', [0.8, 0.8, 0.86]], patch: 0.5, grass: 0, grassCol: ['#5c6b2c', '#a9a354'] },
    layout: { half: [...HQ], one: [], pads: [{ x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: null }], roads: [], cover: ['rock_a', 'snowbank'], trees: { fir: 1 }, treeCount: 300, bush: 0, palms: 0 },
    mini: [[232, 238, 248], [150, 156, 176]],
  },
  {
    id: 'canyon', name: 'Canyon Run', desc: 'Red gorges, hanging bridges and an old mining town.',
    A: { x: -86, z: -38 }, B: { x: 46, z: -78 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.016 - 5, z * 0.016 + 21);
      const plat = 13 + n * 5;
      const d1 = Math.abs(x - 28 * Math.sin(z * 0.022)), d2 = Math.abs(z - 16 * Math.sin(x * 0.03));
      const w1 = 6 + 20 * (0.5 + 0.5 * Math.sin(z * 0.06 + 1.0)), w2 = 6 + 20 * (0.5 + 0.5 * Math.sin(x * 0.055 + 2.0));
      const m = Math.min(ss(12, 12 + w1, d1), ss(10, 10 + w2, d2));
      return 3.2 + n * 1.5 + (plat - 3.2) * m;
    },
    ground: { base: ['dirt', [1.25, 0.86, 0.66]], alt: ['sand', [1.02, 0.78, 0.6]], rock: ['rock', [1.45, 0.86, 0.62]], beach: ['sand', [1, 0.8, 0.62]], road: ['dirt', [1.4, 1.02, 0.8]], patch: 0.5, grass: 0.25, grassCol: ['#8a7a3a', '#cdb468'] },
    layout: { half: [...HQ], one: [], pads: [{ x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: null }], roads: [], cover: ['rock_a'], trees: { dead: 1 }, treeCount: 70, bush: 160, palms: 0 },
    mini: [[214, 140, 90], [168, 86, 60]],
  },
  {
    id: 'volcano', name: 'Volcano Isle', desc: 'A geothermal plant on a black crater where the lava rises and falls.',
    A: { x: -84, z: -30 }, B: { x: 64, z: -70 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.013 + 17, z * 0.013 + 2);
      const r = Math.hypot(x, z);
      const cone = 24 * Math.pow(Math.max(0, 1 - r / 105), 1.3);
      return 1 + n * 10 + cone;
    },
    ground: { base: ['ash', [1, 0.98, 0.98]], alt: ['ash', [0.72, 0.7, 0.72]], rock: ['rock', [0.55, 0.52, 0.52]], beach: ['ash', [0.8, 0.78, 0.78]], road: ['dirt', [0.62, 0.56, 0.52]], patch: 0.5, grass: 0.12, grassCol: ['#4c4f2e', '#8a8148'] },
    lava: 1,
    layout: { half: [...HQ], one: [], pads: [{ x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: null }], roads: [], cover: ['rock_a'], trees: { dead: 1 }, treeCount: 80, bush: 60, palms: 0 },
    mini: [[90, 84, 84], [60, 54, 56]],
  },
];

export let CUR: MapDef = MAPS[0];
export function pickMap(id: string | undefined) { CUR = MAPS.find((m) => m.id === id) ?? MAPS[0]; return CUR; }
/** ?mapid=snow overrides the saved map (tests) */
export function mapFromUrl(): string | null { try { return new URLSearchParams(location.search).get('mapid'); } catch { return null; } }
export const waveFlag = () => CUR.waves ?? 2;
