// Battle maps. Rules every map keeps, so the game code works unchanged:
//  - point-symmetric ground (terrain.ts mixes h(x,z) and h(-x,-z)), C in the middle, D = -B, E = -A
//  - bases at (0, -128) for Tide and (0, 128) for Ember, land falling off into the sea at the edge
//  - `half` is placed twice (turned 180 degrees around the middle), `one` once: every flag has its own place, at mirrored
//    distances, and tools/sim.cjs checks that neither team gains from the difference
// Layout units are metres, angles degrees; module names come from tools/blender/kit.py.
export type MapId = 'island' | 'snow' | 'canyon' | 'volcano' | 'hotel' | 'ferry' | 'silo';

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
  /** radius of the lava lake in the middle; it rises and falls (see lavaTide in terrain.ts) */
  lava?: number;
  /** radius of the frozen lake in the middle: little grip on it */
  ice?: number;
  /** colour of what lies on roofs and other upward faces (snow) */
  cap?: RGB | null;
  /** tint of loose rocks and cliffs */
  stone?: string;
  /** indoor map: no vehicles, nothing from the sky; smaller teams (soldiers per side at most) */
  indoor?: number;
  /** width and length of the building and the height of its upper floor (default: the hotel's) */
  rooms?: [number, number, number];
  /** where the two teams start (distance from the middle), radius of the flags, half size of the small map: only for small maps */
  base?: number; flagR?: number; view?: number;
  /** the flag that is defended in WAVES (one with houses and cover around it); default the middle one */
  waves?: number;
  /** only for the mission (src/mission.ts): not among the battle maps, never next in line */
  solo?: boolean;
  /** indoor maps: outline of the building on the minimap (x0, z0, x1, z1) */
  plan?: [number, number, number, number];
  layout: Layout;
  /** how well the enemy hits the player's team here, set with tools/novice.cjs so that a beginner wins about half on Normal on every map */
  foe?: number;
  /** minimap colours: low ground, high ground */
  mini: [RGB, RGB];
}

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * (1 - ss(r * 0.35, r, Math.hypot(x - cx, z - cz)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** both headquarters look alike: vehicle shelters left and right of the way out, gate, command post, helicopter pad, hangar, tents, watch tower.
 * The vehicles stand where game.ts puts them (`layout` in the constructor). Signs: A to the right, B to the left, C through the gate, on every map. */
const HQ: Place[] = [
  ['carport', -14, -119.5, 0], ['carport', 13, -119.5, 0], ['truck', -17.6, -119.4, 0], ['gate', 0, -108, 0], ['helipad', -3, -137, 0], ['command', 9.4, -131.5, -60], ['sign_a', -9, -109.6, 8], ['sign_b', 9, -109.6, -8],
  ['hangar', -29, -137, 0], ['tower', 31, -121, 0], ['tent', -30, -120, 90], ['tent', -38, -120, 90], ['gen', -24.5, -124, 90], ['tank', 30, -138, 90], ['crates', -20, -129.5, 30], ['pallets', -22, -126.5, 0], ['mast', -42, -134, 0],
  ['hesco', -21, -109, 0], ['hesco', 21, -109, 0], ['sandring', -27, -108, 0], ['sandring', 28, -109, 0], ['lamp', -23.4, -113, 180], ['lamp', 22, -113.5, 180],
];
const C1 = '#b5523a', C2 = '#3f7f86', C3 = '#d9a441', C4 = '#5d6f7a', C5 = '#7f8a56';

/** heights counted from the lower deck of a ship instead of from the ground under each piece */
const afloat = (y0: number, l: Place[]): Place[] => l.map(([id, x, z, ry, y = 0, tint]): Place => [id, x, z, ry, `=${y0 + +y}`, tint]);

/** the grounds of the hotel: a terrace for each team behind its own garden walls */
const YARD: Place[] = [
  ...[-24, -20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20, 24].map((x): Place => ['wall_high', x, -60, 0]),
  ...[-37.9, -41.9, -45.9, -49.9, -53.9, -57.9].flatMap((z): Place[] => [['wall_high', -26, z, 90], ['wall_high', 26, z, 90]]),
  ['car', -8, -50, 60, 0, '#d9b04a'], ['truck', 17, -52, 75], ['fountain', 0, -52, 0], ['sandbags', -6, -43, 0], ['sandbags', 7, -44, 0], ['hesco', -19, -45, 0], ['crates', 13, -44, 20], ['lamp', -5, -42, 180], ['lamp', 5, -42, 180],
  ['h_plant', -3.2, -36.9, 0], ['h_plant', 3.2, -36.9, 0], ['h_luggage', 5.8, -40, 30], ['crates', -23, -50, 0], ['pallets', 22, -42, 0], ['tent', -19, -56, 0], ['gen', 23, -57, 0],
];

export const MAPS: MapDef[] = [
  {
    id: 'hotel', foe: 0.96, name: 'Hotel Miramar', desc: 'Close quarters: two floors, a ballroom, a bar and a hall under a glass roof.',
    A: { x: -16, z: -24.3 }, B: { x: 19, z: 0 }, indoor: 10, base: 46, flagR: 5, view: 74,
    shape: () => 1.5, post: (x, z) => mix(4.5, -6, ss(0, 14, Math.max(Math.abs(x) - 30, Math.abs(z) - 64))),
    ground: { base: ['sand', [1.0, 0.95, 0.86]], alt: ['grass', [1.1, 0.95, 0.8]], rock: ['rock', [1.1, 1.02, 0.92]], beach: ['sand', [1, 0.97, 0.92]], road: ['paving', [1, 0.95, 0.88]], patch: 0.35, grass: 0, grassCol: ['#6f7238', '#b3a862'] },
    waves: 2,
    layout: {
      cover: [], trees: {}, treeCount: 0, bush: 0, palms: 26,
      pads: [{ x: 0, z: 0, hx: 27, hz: 60, h: 4.5, fall: 3, pave: 'stone' }], roads: [],
      half: [
        ...YARD, ['h_north', 0, -24.5, 0], ['h_side', 19, 0, 0],
        // lobby
        ['h_plant', -6.2, -34.8, 0, 0.1], ['h_plant', 6.2, -34.8, 90, 0.1], ['h_plant', -4.6, -13.9, 0, 0.1], ['h_plant', 4.6, -13.9, 40, 0.1],
        // atrium
        ['h_sofa', 4.4, -5.4, 215, 0.1], ['h_over', -3.6, -7.6, 20, 0.1], ['h_plant', 10.9, -11.9, 0, 0.1], ['h_plant', 10.9, 3, 0, 0.1], ['crates', 9.6, -4.6, 80, 0.1], ['h_table', -9.6, -7.2, 30, 0.1],
        // galleries and corridors upstairs
        ['h_plant', 11.2, -12.2, 0, 4.2], ['h_sofa', 11.3, 0.3, -90, 4.2], ['h_sofa', -11.3, 9.6, 90, 4.2], ['crate', 10.6, -8.4, 10, 4.2],
        ['h_sofa', -5.6, -24, 90, 4.2], ['h_sofa', 5.6, -26, -90, 4.2], ['h_table', 0, -22, 0, 4.2], ['h_over', -3, -31, 60, 4.2], ['h_plant', 6.2, -35, 0, 4.2], ['h_shelf', 2.4, -28.6, 90, 4.2],
        ['h_bed', 10, -34, 0, 4.2], ['h_wardrobe', 8, -27, 90, 4.2], ['h_over', 13, -25, 100, 4.2], ['h_bed', 19, -34, 0, 4.2], ['h_wardrobe', 17, -26, 90, 4.2], ['h_sofa', 22, -22, 180, 4.2], ['crates', 9, -20.4, 0, 4.2],
        ['h_bed', 24, -11.2, 0, 4.2], ['h_wardrobe', 15.4, -12.3, 0, 4.2], ['h_sofa', 21, -4, 20, 4.2], ['h_bed', 24, 11.2, 180, 4.2], ['h_wardrobe', 18, 12.3, 180, 4.2], ['h_over', 17, 6, 70, 4.2],
        ['sandbags', -22.4, -17, 0, 4.2], ['h_sofa', -24.6, -24, 90, 4.2], ['h_plant', -25, -35, 0, 4.2], ['h_table', -14, -33, 0, 4.2], ['h_shelf', -9.2, -23, 90, 4.2], ['crates', -9.5, -15.4, 0, 4.2], ['h_over', -18, -16.6, 0, 4.2],
      ],
      one: [
        ['h_atrium', 0, 0, 0],
        ['h_desk', -4.2, -23, 90, 0.1], ['h_luggage', 4.4, -30, 80, 0.1], ['h_sofa', 5.6, -21.8, -90, 0.1], ['h_over', 3.2, -17.4, 100, 0.1],
        ['h_desk', 4.2, 23, -90, 0.1], ['h_shelf', -3.6, 28.6, 0, 0.1], ['h_sofa', -5.6, 21.8, 90, 0.1], ['crates', -3.4, 17.2, 0, 0.1],
        // A: the ballroom, dance floor with a grand piano
        ['h_piano', -22.6, -33, 40, 0.1], ['h_table', -10, -33.6, 0, 0.1], ['h_table', -23.6, -26, 60, 0.1], ['h_over', -12.4, -25.2, 80, 0.1], ['h_table', -23.4, -16.6, 0, 0.1], ['h_over', -16.4, -16.6, 0, 0.1], ['h_over', -19.4, -28.6, 40, 0.1], ['h_sofa', -8.1, -25, 90, 0.1], ['h_chandelier', -16, -24.3, 0, 8.2], ['h_plant', -25.2, -35.2, 0, 0.1],
        // E: the other ballroom has become a store and a field post
        ['crates', 12.2, 28.4, 0, 0.1], ['crates', 20.4, 20, 60, 0.1], ['hesco', 16, 16.6, 0, 0.1], ['sandbags', 12.4, 23, 90, 0.1], ['sandbags', 20.6, 28.8, 40, 0.1], ['crate', 23.8, 25, 0, 0.1], ['pallets', 9, 33.6, 0, 0.1], ['crates', 23.6, 33.4, 90, 0.1], ['gen', 24, 15.4, 90, 0.1], ['h_chandelier', 16, 24.3, 0, 8.2],
        // restaurants and kitchens
        ['h_table', 10.4, -21.8, 0, 0.1], ['h_over', 14.6, -20, 70, 0.1], ['h_table', 19, -22, 40, 0.1], ['h_table', 23.6, -17.4, 90, 0.1], ['h_over', 11.6, -15.6, 10, 0.1], ['h_kitchen', 14, -30.4, 0, 0.1], ['h_shelf', 19.6, -33, 90, 0.1], ['h_wardrobe', 8, -34.8, 0, 0.1],
        ['h_table', -10.4, 21.8, 0, 0.1], ['h_table', -15.4, 18.6, 70, 0.1], ['h_over', -20, 21, 40, 0.1], ['h_over', -23, 16.4, 100, 0.1], ['h_table', -11.6, 15.6, 10, 0.1], ['h_kitchen', -14, 30.4, 0, 0.1], ['crates', -19.6, 33, 90, 0.1], ['h_wardrobe', -8, 34.8, 180, 0.1],
        // B: the bar with its billiard table
        ['h_bar', 23, 0, -90, 0.1], ['h_billiard', 16.6, -8.8, 90, 0.1], ['h_table', 22.4, -9.6, 0, 0.1], ['h_table', 22.6, 9.8, 50, 0.1], ['h_over', 16.4, 4.4, 30, 0.1], ['h_sofa', 16, 11.8, 180, 0.1], ['h_plant', 25, -12, 0, 0.1],
        // D: the library
        ['h_shelf', -16.4, -3.4, 0, 0.1], ['h_shelf', -22, -3.4, 0, 0.1], ['h_shelf', -16.4, 3.4, 0, 0.1], ['h_shelf', -22, 3.4, 0, 0.1], ['h_shelf', -24.8, 9, 90, 0.1], ['h_shelf', -24.8, -9, 90, 0.1], ['h_table', -17, 9.4, 0, 0.1], ['h_sofa', -16, -11.8, 0, 0.1], ['h_over', -21.6, -8.4, 60, 0.1],
      ],
    },
    mini: [[196, 178, 140], [196, 178, 140]],
  },
  {
    id: 'ferry', foe: 0.96, name: 'Aurora Ferry', desc: 'Even closer: cabins, narrow corridors and a car deck on a ship at sea.',
    A: { x: -11.4, z: -24 }, B: { x: 10.6, z: 0 }, indoor: 10, rooms: [28, 70, 3.5], base: 42, flagR: 3.6, view: 58,
    // the land is only a core inside the hull: the decks carry themselves and the ship stands in open water
    shape: () => 1.5, post: (x, z) => { const X = Math.abs(x), Z = Math.abs(z); return mix(4.5, -7, ss(0, 3.2, Math.max(X - Math.min(11.7, 11.7 - (Z - 40) * 0.6), Z - 46))); },
    ground: { base: ['paving', [0.6, 0.66, 0.64]], alt: ['paving', [0.6, 0.66, 0.64]], rock: ['rock', [0.4, 0.42, 0.44]], beach: ['sand', [0.4, 0.42, 0.44]], road: ['paving', [0.6, 0.66, 0.64]], patch: 0, grass: 0, grassCol: ['#6f7238', '#b3a862'] },
    waves: 2,
    layout: {
      cover: [], trees: {}, treeCount: 0, bush: 0, palms: 0, pads: [], roads: [],
      half: afloat(4.5, [
        ['f_end', 0, -24, 0], ['f_bow', 0, -43, 0],
        // the bow
        ['crates', -9.4, -41.6, 20, 0.1], ['crates', 9.2, -42.2, 70, 0.1], ['sandbags', -4.6, -39.4, 0, 0.1], ['pallets', 3.2, -46.4, 10, 0.1], ['cont', -11.4, -38.2, 0, 0.1, C2],
        // car deck
        ['car', -3.2, -31.4, 8, 0.1, '#d9b04a'], ['car', 2.8, -20, 176, 0.1, '#7fa3a8'], ['pallets', -4.4, -16, 0, 0.1], ['crates', 4.6, -33.6, 0, 0.1], ['car', 3.6, -28.2, 184, 0.1, '#a8b0a4'], ['barrier', 0.4, -14.6, 0, 0.1],
        // stores, corridor, mess and crew room
        ['f_locker', -10.2, -35.4, 0, 0.1], ['crate', -14, -31.4, 10, 0.1], ['f_locker', -14.6, -20.4, 90, 0.1], ['f_bunk', -14.3, -13.4, 0, 0.1], ['f_locker', -12.9, -17.4, 0, 0.1],
        // engine room
        ['f_engine', 11, -30, 90, 0.1], ['f_engine', 9.4, -19.4, 90, 0.1], ['f_locker', 14.6, -33.6, -90, 0.1], ['gen', 7.6, -34.4, 0, 0.1],
        // cabins
        ['f_bunk', 5.2, -34.6, 0, 3.5], ['f_bunk', 10.3, -34.6, 0, 3.5], ['f_bunk', 1.9, -28.8, 0, 3.5], ['f_locker', 8.8, -24.5, 180, 3.5], ['f_bunk', 5.2, -19.4, 0, 3.5], ['f_bunk', 10.3, -19.4, 0, 3.5], ['f_locker', 3.6, -12.5, 180, 3.5], ['f_bunk', 10.3, -13.6, 0, 3.5],
        ['f_bunk', -10.3, -34.6, 0, 3.5], ['f_bunk', -1.9, -34.6, 0, 3.5], ['f_locker', -4.2, -24.5, 180, 3.5], ['f_bunk', -10.3, -25.4, 0, 3.5],
        ['h_over', 3.5, -32.4, 100, 3.5], ['h_wardrobe', 10, -30.5, 180, 3.5], ['f_locker', 6.5, -28.6, 90, 3.5], ['h_table', 8.6, -26.6, 0, 3.5], ['h_sofa', 4.2, -29.4, 0, 3.5], ['f_locker', 1.8, -19.6, 90, 3.5], ['h_over', 8.5, -21.7, 90, 3.5], ['f_bunk', 6.6, -23, 0, 3.5], ['h_table', 3.6, -15.8, 0, 3.5], ['h_wardrobe', 6.5, -14.4, 90, 3.5],
        ['h_over', -8.6, -31.4, 60, 3.5], ['f_locker', -6.5, -31, -90, 3.5], ['h_sofa', -5.4, -31.4, 90, 3.5], ['h_table', -8.4, -28.4, 0, 3.5], ['f_bunk', -5.4, -25.2, 0, 3.5],
        // cafe and promenade
        ['f_counter', -7.1, -22.2, 0, 3.5], ['f_mess', -8.4, -18, 90, 3.5], ['f_mess', -4, -14.6, 0, 3.5], ['h_over', -8.4, -14, 20, 3.5], ['crate', -14, -30, 0, 3.5], ['sandbags', -11.4, -20, 90, 3.5], ['crate', 12, -30.4, 0, 3.5], ['f_locker', 14.6, -13.6, -90, 3.5],
        // lounge
        ['h_sofa', 7.2, -4.4, 0, 3.5], ['h_table', 7.4, -8.4, 0, 3.5], ['h_over', 7, 1.8, 80, 3.5], ['h_sofa', 10.4, 8, -90, 3.5], ['h_plant', 10.3, 11.2, 0, 3.5], ['sandbags', 11.4, -7.6, 90, 3.5],
        // around the flag
        ['car', 0.6, -9, 96, 0.1, '#b5523a'], ['barrier', 1.6, -5, 12, 0.1],
      ]),
      one: afloat(4.5, [
        ['f_mid', 0, 0, 0],
        // A: the crew mess
        ['f_mess', -11.7, -26.8, 0, 0.1], ['f_mess', -10.4, -21.4, 90, 0.1], ['h_shelf', -14.6, -24, 90, 0.1], ['f_locker', -10, -29.6, 0, 0.1],
        // E: the same room as a field post
        ['crates', 14.1, 27.4, 90, 0.1], ['sandbags', 10.4, 21.4, 90, 0.1], ['f_locker', 14.6, 24, -90, 0.1], ['h_over', 11.8, 25.6, 240, 0.1],
        // B: the workshop
        ['f_mess', 12.4, -1.7, 90, 0.1], ['f_locker', 14.6, 2.2, -90, 0.1], ['crate', 8, 3.2, 0, 0.1], ['pallets', 6.9, -2.9, 0, 0.1],
        // D: the luggage room
        ['h_luggage', -12.6, 2.4, 90, 0.1], ['f_locker', -14.6, -2.2, 90, 0.1], ['h_luggage', -8.2, -3.2, 0, 0.1], ['pallets', -6.9, 2.9, 0, 0.1],
        // side rooms: parts store and laundry
        ['gen', 11, -9.4, 0, 0.1], ['h_shelf', 11, 8.6, 0, 0.1], ['f_locker', 10.2, 11.5, 180, 0.1], ['h_shelf', -11, -8.6, 0, 0.1], ['crates', -11, 9.4, 0, 0.1], ['f_locker', -10.2, -11.5, 0, 0.1],
      ]),
    },
    mini: [[92, 122, 130], [160, 176, 172]],
  },
  {
    id: 'island', foe: 1.27, name: 'Sunset Island', desc: 'Old town, harbour, shipyard and a bunker hill around the red bridge.',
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
      flagC: 8.2, cover: ['rock_a', 'farm', 'rock_a', 'nest', 'wall_low', 'rock_a', 'farm'], trees: { pine: 3, olive: 4, cypress: 2, dead: 0.4 }, treeCount: 230, bush: 420, palms: 46,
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
    id: 'snow', foe: 1.16, name: 'Snow Pass', desc: 'A trawler frozen into a mountain lake, a ski station and log cabins.',
    A: { x: -50, z: -62 }, B: { x: 66, z: -28 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.014 + 3, z * 0.014 - 9), vx = Math.abs(x + 18 * Math.sin(z * 0.022)); // the pass snakes from base to base
      const peaks = 0.65 + 0.7 * fbm(x * 0.03 - 20, z * 0.03 + 5);
      return mix(3.5 + n * 9 + ss(76, 122, vx) * 26 * peaks, 2, 1 - ss(33, 52, Math.hypot(x, z * 1.12)));
    },
    ground: { base: ['snow', [0.97, 0.98, 1]], alt: ['snow', [0.84, 0.88, 0.94]], rock: ['rock', [0.74, 0.82, 0.96]], beach: ['snow', [0.8, 0.84, 0.9]], road: ['snow', [0.6, 0.62, 0.66]], patch: 0.5, grass: 0, grassCol: ['#5c6b2c', '#a9a354'] },
    ice: 35, cap: [0.9, 0.94, 1], stone: '#b9c6da', waves: 0,
    layout: {
      cover: ['rock_a', 'snowbank', 'camp', 'rock_a', 'snowbank', 'nest'], trees: { fir: 1 }, treeCount: 420, bush: 0, palms: 0,
      pads: [
        { x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: null },
        { x: -50, z: -62, hx: 19, hz: 17, h: 8.5, fall: 16, pave: null, one: true }, { x: 66, z: -28, hx: 17, hz: 17, h: 11, fall: 18, pave: 'concrete', one: true },
        { x: -66, z: 28, hx: 17, hz: 17, h: 11, fall: 18, pave: 'dirt', one: true }, { x: 50, z: 62, hx: 18, hz: 17, h: 8.5, fall: 16, pave: null, one: true },
      ],
      roads: [
        { pts: [[0, -112], [6, -92], [2, -70], [0, -44]], w: 5.5 }, { pts: [[-8, -112], [-28, -96], [-42, -80], [-50, -62]], w: 4.5 },
        { pts: [[-50, -62], [-66, -44], [-76, -18], [-70, 10], [-66, 28]], w: 4.5 }, { pts: [[10, -112], [38, -100], [56, -76], [64, -48], [66, -28]], w: 4.5 },
        { pts: [[-50, -62], [-34, -46], [-24, -34]], w: 4 }, { pts: [[66, -28], [48, -24], [36, -18]], w: 4 },
      ],
      half: [
        ...HQ,
        ['cabin', 16, -84, 90], ['logs', -5, -84, 20], ['snowbank', 9, -66, 0], ['truck', -9, -72, 15], ['wall_low', 3, -58, 0], ['sandbags', -6, -46, 0], ['crates', 14, -52, 0], ['hesco', 1, -96, 0], ['pole', 12, -100, 0], ['pole', 8, -76, 0], ['pole', 12, -56, 0],
        ['car', -26, -104, 40, 0, '#8fa0a8'], ['logs', -36, -92, 60], ['cliff', -22, -78, 30], ['snowbank', -30, -66, 90],
        ['cabin', 40, -86, 210], ['truck', 52, -96, 120], ['logs', 60, -64, 0], ['cliff', 40, -62, 0], ['rock_a', 48, -48, 0], ['snowbank', 52, -36, 90], ['wall_low', 44, -30, 90],
        ['cabin', -90, -30, 90], ['logs', -72, -36, 100], ['snowbank', -82, -4, 0], ['rock_a', -62, -12, 30], ['wall_low', -72, 4, 90], ['cliff', -52, -12, 60],
        // on the ice: fishing gear, drifts and stacked ice for cover
        ['snowbank', -12, -20, 20], ['snowbank', 14, -24, 100], ['crates', -20, -8, 30], ['snowbank', -27, 6, 70], ['snowbank', 6, -31, 0], ['crate', -4, -13, 0], ['sandbags', 21, -12, 60], ['pallets', -14, 12, 0],
      ],
      one: [
        ['hull', 3.5, 3.5, 35], // the frozen trawler: landmark of C
        // A: the log-cabin village
        ['cabin', -62, -72, 0], ['cabin', -38, -74, 180], ['cabin', -64, -50, 90], ['cabin', -37, -50, 300], ['logs', -50, -73, 0], ['logs', -55, -62, 80], ['wall_low', -44, -57, 20], ['crates', -46, -67, 0], ['snowbank', -58, -56, 40], ['lamp', -50, -53, 180], ['gen', -69, -61, 90], ['stall', -51, -46, 180],
        // B: ski station
        ['station', 77, -30, 90], ['pylon', 92, -30, 90], ['gondola', 66, -38, 20], ['gondola', 58, -20, 100], ['crates', 62, -30, 0], ['hesco', 58, -36, 60], ['cont', 70, -14, 90, 0, C1], ['snowbank', 60, -14, 0], ['lamp', 56, -42, 40], ['gen', 74, -44, 0], ['sandbags', 54, -28, 90],
        // D: the sawmill
        ['warehouse', -79, 32, 90], ['logs', -66, 18, 0], ['logs', -60, 24, 90], ['logs', -58, 38, 40], ['logs', -70, 42, 0], ['crane', -60, 47, 90], ['pallets', -64, 30, 20], ['truck', -56, 30, 100], ['crates', -68, 23, 0], ['lamp', -58, 14, 220], ['cont_open', -52, 20, 20, 0, C4],
        // E: the weather station
        ['dome', 60, 72, 0], ['houseflat', 40, 74, 180], ['mast', 66, 56, 0], ['tower', 36, 50, 90], ['tent', 50, 78, 90], ['hesco', 50, 52, 0], ['crates', 56, 60, 30], ['snowbank', 44, 62, 90], ['gen', 64, 48, 0], ['sandring', 38, 62, 90], ['tank', 70, 66, 90],
      ],
    },
    mini: [[232, 238, 248], [150, 156, 176]],
  },
  {
    id: 'canyon', foe: 1.2, name: 'Canyon Run', desc: 'A red gorge under swaying rope bridges and an old mining town.',
    A: { x: -58, z: -50 }, B: { x: 62, z: -46 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.016 - 5, z * 0.016 + 21), az = Math.abs(z), top = mix(17, 9.5, ss(84, 116, az)) + (n - 0.5) * 3;
      const gx = 7 * Math.sin(z * 0.05), w = 12 + 5 * Math.sin(az * 0.09), rock = 2.4 * fbm(x * 0.11, z * 0.11);
      const floor = mix(4 + n * 1.5, 7, ss(92, 112, az));
      let h = mix(floor, top, ss(w - rock, w + 6 - rock * 0.5, Math.abs(x - gx)));
      const s = x * z < 0 ? 1 : -1, X = Math.abs(x), Z = az; // ramps from the gorge up to the plateau, on both sides
      for (const [x0, z0, x1, z1] of s > 0 ? [[10, 22, 40, 27]] : [[10, 64, 40, 70]]) {
        const l2 = (x1 - x0) ** 2 + (z1 - z0) ** 2, t = Math.max(0, Math.min(1, ((X - x0) * (x1 - x0) + (Z - z0) * (z1 - z0)) / l2)), d = Math.hypot(X - x0 - (x1 - x0) * t, Z - z0 - (z1 - z0) * t);
        h = mix(h, mix(floor, top, t), 1 - ss(4.5, 8, d));
      }
      return h;
    },
    ground: { base: ['dirt', [1.42, 0.92, 0.68]], alt: ['sand', [1.0, 0.72, 0.52]], rock: ['rock', [1.75, 0.98, 0.68]], beach: ['sand', [1, 0.8, 0.62]], road: ['dirt', [1.55, 1.14, 0.9]], patch: 0.5, grass: 0.28, grassCol: ['#8a7a3a', '#cdb468'] },
    cap: null, stone: '#d8ab8e', waves: 0,
    layout: {
      cover: ['rock_a', 'claim', 'rock_a', 'wall_low', 'nest', 'rock_a'], trees: { dead: 1 }, treeCount: 70, bush: 260, palms: 0,
      pads: [
        { x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: 'dirt' },
        { x: -58, z: -50, hx: 20, hz: 20, h: 20, fall: 14, pave: 'dirt', one: true }, { x: 62, z: -46, hx: 20, hz: 20, h: 20, fall: 14, pave: 'dirt', one: true },
        { x: -62, z: 46, hx: 20, hz: 20, h: 20, fall: 14, pave: 'dirt', one: true }, { x: 58, z: 50, hx: 20, hz: 20, h: 20, fall: 14, pave: 'dirt', one: true },
        { x: -21.5, z: 0, hx: 4, hz: 5, h: 20, fall: 5, pave: null }, { x: -22, z: -44, hx: 3.6, hz: 5, h: 20, fall: 5, pave: null }, { x: 22, z: -44, hx: 3.6, hz: 5, h: 20, fall: 5, pave: null },
      ],
      roads: [
        { pts: [[0, -112], [4, -84], [-6, -52], [4, -24], [0, 0]], w: 6 }, { pts: [[-10, -112], [-34, -96], [-50, -76], [-58, -50]], w: 4.5 }, { pts: [[10, -112], [36, -96], [54, -72], [62, -46]], w: 4.5 },
        { pts: [[-58, -50], [-70, -22], [-70, 14], [-62, 46]], w: 4.5 }, { pts: [[-58, -50], [-38, -44], [-24, -44]], w: 4 }, { pts: [[62, -46], [40, -44], [24, -44]], w: 4 }, { pts: [[-66, 0], [-40, -2], [-23, 0]], w: 4 },
        { pts: [[4, -24], [20, -23], [40, -28], [56, -38]], w: 4 },
      ],
      half: [
        ...HQ,
        ['ropebridge', 0, -44, 90, '=20.05'],
        // gorge floor
        ['wagon', -5, -92, 10], ['wagon', 6, -70, 80], ['rock_a', -6, -78, 0], ['crates', -9, -62, 0], ['wagon', -4, -36, 20], ['rock_a', 9, -40, 0], ['sandbags', 0, -52, 0], ['rock_a', -9, -22, 40], ['wagon', 7, -14, 60], ['crates', -7, -10, 0], ['hesco', 1, -100, 0],
        // plateau edge and the ways up
        ['rock_a', -30, -92, 0], ['wall_low', -38, -84, 40], ['truck', -44, -92, 120], ['shack', -30, -70, 40], ['rock_a', -36, -60, 0], ['wagon', 30, -88, 30], ['shack', 44, -88, 150], ['wall_low', 46, -74, 40], ['rock_a', 34, -62, 0],
        ['shack', -84, -18, 90], ['wall_low', -64, -16, 0], ['rock_a', -76, 0, 0], ['wagon', -60, 8, 0], ['crates', -46, -6, 0], ['wall_low', -34, 3, 90], ['rock_a', -30, -8, 0], ['cliff', -50, 18, 60], ['pole', -64, -28, 0], ['pole', -66, 2, 0], ['wall_low', -28, -38, 90], ['crates', 30, -50, 0], ['rock_a', 34, -36, 20],
      ],
      one: [
        ['ropebridge', 0, 0, 90, '=20.05'],
        // A: the mining town, one street
        ['saloon', -52, -64, 0], ['shack', -66, -64, 0], ['saloon', -70, -46, 90], ['shack', -44, -36, 180], ['watertower', -58, -36, 0], ['shack', -42, -60, 270], ['stall', -60, -57, 0], ['crates', -53, -46, 0], ['wall_low', -64, -51, 90], ['wagon', -50, -53, 60], ['pallets', -62, -42, 0], ['lamp', -48, -44, 200],
        // B: the pit head
        ['headframe', 66, -56, 0], ['warehouse', 75, -40, 90], ['wagon', 58, -52, 0], ['wagon', 60, -40, 90], ['shack', 50, -56, 90], ['crates', 66, -36, 0], ['gen', 54, -36, 0], ['logs', 60, -30, 0], ['rock_a', 52, -46, 0], ['pallets', 67, -46, 20], ['cont', 48, -34, 60, 0, C1],
        // D: the ore station
        ['shipshed', -72, 38, 0], ['wagon', -72, 34, 0], ['wagon', -72, 42, 0], ['watertower', -50, 58, 0], ['shack', -62, 62, 180], ['logs', -56, 40, 90], ['crates', -58, 50, 0], ['wagon', -52, 34, 30], ['truck', -48, 46, 0], ['wall_low', -64, 54, 0], ['tank', -76, 56, 90], ['pallets', -60, 34, 0],
        // E: the powder camp
        ['bunker', 60, 63, 180], ['tent', 70, 46, 90], ['tent', 70, 38, 90], ['tower', 45, 60, 0], ['hesco', 52, 42, 0], ['crates', 56, 48, 20], ['sandring', 48, 48, 90], ['sandbags', 62, 40, 0], ['cont_open', 56, 34, 90, 0, C5], ['gen', 68, 54, 0], ['truck', 76, 58, 0], ['crate', 62, 48, 0],
      ],
    },
    mini: [[214, 140, 90], [168, 86, 60]],
  },
  {
    id: 'volcano', foe: 1.4, name: 'Volcano Isle', desc: 'A power plant around a crater where the lava rises and falls.',
    A: { x: -78, z: -40 }, B: { x: 74, z: -46 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.02 + 17, z * 0.02 + 2), r = Math.hypot(x, z), rough = (fbm(x * 0.09, z * 0.09) - 0.5) * 3;
      let h = 3 + n * 6 + 15 * (1 - ss(38, 84, r)); // the cone
      h = mix(12.6 + (fbm(x * 0.12 + 5, z * 0.12) - 0.5) * 8, mix(h, 18, 1 - ss(37, 46, r)), ss(24, 29, r + rough * 0.6)); // crater inside a level rim
      return h;
    },
    ground: { base: ['ash', [1.0, 0.97, 0.98]], alt: ['ash', [0.72, 0.69, 0.7]], rock: ['rock', [0.6, 0.56, 0.56]], beach: ['ash', [0.75, 0.72, 0.72]], road: ['ash', [1.75, 1.6, 1.48]], patch: 0.5, grass: 0.14, grassCol: ['#5c5f36', '#9a9150'] },
    lava: 27, cap: null, stone: '#8a7f7c', waves: 0,
    layout: {
      flagC: 21.2, cover: ['rock_a', 'valve', 'rock_a', 'nest', 'rock_a', 'wall_low'], trees: { dead: 1 }, treeCount: 110, bush: 120, palms: 0,
      pads: [
        { x: 0, z: -128, hx: 36, hz: 20, h: 8, fall: 16, pave: null },
        { x: 0, z: -32, hx: 5, hz: 3, h: 21, fall: 5, pave: null }, { x: -32, z: 0, hx: 3, hz: 5, h: 21, fall: 5, pave: null },
        { x: -78, z: -40, hx: 21, hz: 19, h: 9, fall: 14, pave: 'concrete', one: true }, { x: 74, z: -46, hx: 18, hz: 18, h: 8, fall: 14, pave: 'concrete', one: true },
        { x: -74, z: 46, hx: 18, hz: 18, h: 8, fall: 14, pave: null, one: true }, { x: 78, z: 40, hx: 19, hz: 18, h: 9, fall: 14, pave: 'dirt', one: true },
      ],
      roads: [
        { pts: [[0, -112], [8, -88], [4, -62], [0, -36]], w: 5.5 }, { pts: [[-8, -112], [-36, -96], [-62, -72], [-78, -40]], w: 4.5 }, { pts: [[10, -112], [40, -98], [62, -74], [74, -46]], w: 4.5 },
        { pts: [[-78, -40], [-88, -12], [-84, 20], [-74, 46]], w: 4.5 }, { pts: [[-78, -40], [-56, -26], [-36, -6]], w: 4 }, { pts: [[74, -46], [54, -32], [36, -8]], w: 4 }, { pts: [[0, -36], [22, -30], [36, -8]], w: 4 }, { pts: [[0, -36], [-22, -30], [-36, -6]], w: 4 },
      ],
      half: [
        ...HQ,
        ['catwalk', 0, -12.4, 0, '=21.05'], ['catwalk', 0, -24.3, 0, '=21.05'], ['catwalk', -12.4, 0, 90, '=21.05'], ['catwalk', -24.3, 0, 90, '=21.05'],
        ['pipes', 6, -37, 0], ['crates', -7, -36, 0], ['pipes', -30, -20, 60], ['sandbags', 22, -34, 40], ['rock_a', 33, -20, 0], ['wall_low', -37, 7, 90], ['crates', -36, -13, 0],
        ['house1', 18, -76, 90], ['pipes', 0, -78, 90], ['pipes', 13, -62, 0], ['truck', -6, -66, 20], ['rock_a', -4, -90, 0], ['cliff', -18, -78, 40], ['hesco', 1, -99, 0], ['sandbags', -5, -52, 0], ['crates', 10, -50, 0], ['rock_a', 16, -56, 0],
        ['tank', -36, -86, 60], ['pipes', -48, -90, 30], ['rock_a', -46, -72, 0], ['pipes', -56, -58, 100], ['cliff', -34, -54, 0], ['rock_a', -52, -36, 0], ['pipes', -58, -20, 30],
        ['house1', 38, -84, 210], ['rock_a', 52, -90, 0], ['pipes', 52, -68, 60], ['wall_low', 44, -56, 40], ['cliff', 40, -44, 60], ['pipes', 58, -42, 90],
        ['ruin', -100, -14, 90], ['pipes', -84, -4, 90], ['rock_a', -76, 8, 0], ['wall_low', -92, 10, 90], ['pipes', -80, 24, 0], ['rock_a', -66, 20, 0],
      ],
      one: [
        ['deck', 0, 0, 0, '=21.05'],
        // A: the geothermal plant
        ['plant', -88, -50, 90], ['dome', -66, -52, 0], ['tank', -72, -26, 0], ['tank', -80, -24, 0], ['pipes', -76, -47, 0], ['pipes', -70, -40, 90], ['pipes', -84, -32, 90], ['gen', -72, -32, 0], ['crates', -80, -38, 0], ['cont', -62, -38, 90, 0, C5], ['lamp', -88, -26, 120], ['scaffold', -94, -34, 90],
        // B: the pump house
        ['warehouse', 86, -50, 90], ['tank', 72, -60, 90], ['tank', 72, -65, 90], ['crane', 66, -38, 0], ['pipes', 74, -52, 0], ['pipes', 78, -40, 90], ['cont2', 60, -50, 0, 0, C2], ['crates', 70, -48, 0], ['cont', 76, -32, 90, 0, C3], ['pallets', 68, -56, 0], ['gen', 62, -62, 90],
        // D: the research camp
        ['dome', -84, 54, 0], ['dome', -84, 42, 0], ['houseflat', -66, 58, 180], ['tent', -64, 36, 90], ['mast', -74, 62, 0], ['crates', -74, 40, 0], ['pipes', -72, 52, 0], ['hesco', -66, 46, 90], ['gen', -76, 34, 0], ['truck', -60, 50, 0], ['sandbags', -80, 48, 90],
        // E: the old fortress
        ['bunker', 78, 28, 0], ['bunker', 88, 48, 270], ['tower', 66, 50, 90], ['sandring', 68, 36, 90], ['hesco', 78, 50, 0], ['crates', 74, 42, 0], ['tent', 76, 57, 0], ['wall_high', 64, 28, 90], ['sandbags', 82, 38, 60], ['cont_open', 92, 34, 0, 0, C1], ['pallets', 70, 46, 0],
      ],
    },
    mini: [[90, 84, 84], [60, 54, 56]],
  },
  {
    id: 'silo', solo: true, name: 'Silo 9', desc: 'Alone into a bunker full of guards. Stop the launch.',
    A: { x: -14.5, z: -50 }, B: { x: 17, z: -26 }, indoor: 10, rooms: [36, 100, 3.5], plan: [-22, -60, 22, 72], base: 66, flagR: 3, view: 84,
    // a level shelf in the hills, high ground on every side
    shape: () => 1.5, post: (x, z, h) => { const d = Math.max(Math.abs(x) - 30, Math.abs(z) - 90); return mix(4.5, 4.5 + 26 * ss(0, 34, d) + 5 * Math.sin(x * 0.11) * Math.cos(z * 0.09) * ss(4, 20, d), ss(0, 6, d)) + 0 * h; },
    ground: { base: ['dirt', [0.9, 0.9, 0.86]], alt: ['grass', [0.86, 0.92, 0.8]], rock: ['rock', [0.82, 0.84, 0.86]], beach: ['sand', [0.8, 0.8, 0.78]], road: ['concrete', [0.8, 0.8, 0.78]], patch: 0.5, grass: 0, grassCol: ['#6f7238', '#b3a862'] },
    waves: 2,
    layout: {
      cover: [], trees: { pine: 1 }, treeCount: 150, bush: 0, palms: 0, pads: [{ x: 0, z: 0, hx: 26, hz: 84, h: 4.5, fall: 4, pave: 'concrete' }], roads: [],
      half: [],
      one: afloat(4.5, [
        ['s_gate', 0, -52, 0], ['s_cells', 0, -32, 0], ['s_depot', 0, -6, 0], ['s_labs', 0, 25, 0], ['s_shaft', 0, 57, 0],
        // the yard behind its fence
        ...[-22, -18, -14, -10, -6, -2, 2, 6, 10, 14, 18, 22].map((x): Place => ['wall_high', x, -82, 0]), ...[-62, -66, -70, -74, -78, -80].flatMap((z): Place[] => [['wall_high', -24, z, 90], ['wall_high', 24, z, 90]]),
        ['truck', -6.4, -76, 12], ['crates', 5, -74.4, 20], ['hesco', -9.6, -66.4, 0], ['barrier', 4.4, -67.4, 8], ['barrier', -3.4, -64.6, -6], ['sandbags', 10.6, -65, 0], ['cont', 17, -73, 90, 0, C5], ['gen', -19, -63.6, 0], ['pallets', -17, -72, 20], ['lamp', -11, -61.4, 180], ['lamp', 9.4, -61.4, 180], ['tent', 16, -64.6, 0],
        // gatehouse
        ['s_desk', -4.6, -53.4, 90, 0.1], ['barrier', 1.6, -52.6, 0, 0.1], ['h_sofa', 6.9, -57, -90, 0.1], ['crates', -6.4, -46.2, 0, 0.1],
        ['f_locker', -20.4, -44.9, 180, 0.1], ['f_locker', -17.4, -44.9, 180, 0.1], ['f_locker', -11.6, -47.6, 90, 0.1], ['f_mess', -13, -56, 90, 0.1], ['f_locker', -21.4, -56, 90, 0.1], ['crate', -9.4, -58.6, 0, 0.1],
        ['f_bunk', 21.2, -58.4, 0, 0.1], ['f_bunk', 21.2, -55, 0, 0.1], ['f_mess', 12.4, -57, 0, 0.1], ['f_locker', 11, -51.5, 0, 0.1], ['s_desk', 18, -47.4, 180, 0.1], ['h_shelf', 21.4, -47, -90, 0.1],
        ['s_part', -3, -49.4, 0, 0.1], ['s_part', 3.8, -56.4, 90, 0.1], ['s_part', -17, -50, 90, 0.1], ['s_part', 16.4, -55.6, 90, 0.1], ['s_part', 17, -49.6, 90, 0.1],
        // cells
        ...[-42.6, -36.6, -30.6, -24.6].map((z): Place => ['f_bunk', -21, z, 0, 0.1]), ['f_bunk', -8.9, -36.8, 0, 0.1], ['f_bunk', -8.9, -24.8, 0, 0.1], ['crate', -15.4, -31.6, 0, 0.1], ['crates', -9.6, -39, 0, 0.1], ['barrier', -13.4, -26.4, 0, 0.1],
        // offices
        ['s_desk', -5, -40.6, 90, 0.1], ['s_desk', -1.4, -36.8, 0, 0.1], ['f_locker', 5.4, -43.5, 0, 0.1], ['h_over', -5.6, -34.4, 20, 0.1], ['s_desk', 8, -40.6, 0, 0.1], ['s_desk', 12.6, -40.6, 0, 0.1], ['s_desk', 8, -35.8, 180, 0.1], ['s_desk', 18.6, -37.4, 90, 0.1], ['h_shelf', 21.4, -41, -90, 0.1], ['h_shelf', 12.4, -32.5, 180, 0.1],
        ['h_table', -4, -27.2, 0, 0.1], ['h_sofa', -6.8, -23, 90, 0.1], ['h_shelf', 1.4, -20.6, 180, 0.1], ['f_locker', -5, -31.5, 0, 0.1], ['s_desk', 9.6, -28, 90, 0.1], ['h_over', 15.4, -22.4, 70, 0.1], ['s_desk', 19.8, -28.6, -90, 0.1], ['sandbags', 12.2, -21.7, 90, 0.1], ['f_locker', 21.5, -24, -90, 0.1],
        ['s_part', -3.2, -40.4, 90, 0.1], ['s_part', 1.8, -34.2, 0, 0.1], ['s_part', 10.4, -42.2, 90, 0.1], ['s_part', 10.4, -37.4, 90, 0.1], ['s_part', 15.4, -39.6, 90, 0.1], ['s_part', 17.4, -35, 0, 0.1], ['s_part', -1, -29.6, 90, 0.1], ['s_part', -1.4, -23.4, 90, 0.1], ['s_part', 7.4, -29.8, 90, 0.1], ['s_part', 12, -27, 0, 0.1], ['s_part', 16.2, -25.4, 0, 0.1], ['s_part', 17.4, -30, 90, 0.1],
        // depot
        ['s_shelf', -18, -12.4, 0, 0.1], ['s_shelf', -11.4, -12.4, 0, 0.1], ['s_shelf', -4.8, -12.4, 0, 0.1], ['cont', 3.4, -10.6, 90, 0.1, C1], ['s_shelf', -15, -6.4, 0, 0.1], ['s_shelf', -8.4, -6.4, 0, 0.1], ['cont', 8, -5, 0, 0.1, C2], ['cont', -4.4, -1, 90, 0.1, C3], ['s_shelf', -14.4, -0.4, 0, 0.1], ['crates', 1.6, -4.6, 30, 0.1], ['pallets', 3.6, 0.4, 0, 0.1], ['crates', -20, -17.4, 0, 0.1], ['crate', 9.8, -16.6, 0, 0.1], ['sandbags', -10.4, 2.6, 0, 0.1],
        ['crates', -14, 6.9, 0, 3.5], ['sandbags', -5, 5, 0, 3.5], ['crate', 4.4, 6.6, 0, 3.5],
        ['gen', 20.4, -14, 90, 0.1], ['gen', 15, -17.8, 0, 0.1], ['f_locker', 13, -8.4, 90, 0.1], ['crates', 20.6, -7.6, 0, 0.1], ['f_engine', 18.6, 0.2, 90, 0.1], ['h_shelf', 13, 5.4, 90, 0.1], ['pallets', 14, -3.6, 0, 0.1],
        // servers
        ...[-19, -15.4].flatMap((x): Place[] => [['s_rack', x, 11.6, 90, 0.1], ['s_rack', x, 16, 90, 0.1]]), ['s_rack', -9, 17, 0, 0.1], ['s_rack', -20.5, 23.6, 0, 0.1], ['s_rack', -13.4, 23.6, 0, 0.1], ['s_rack', -13.4, 28, 0, 0.1], ['gen', -8.4, 30.4, 0, 0.1], ['s_desk', -6.65, 23.4, -90, 0.1],
        ['s_part', -12.6, 12, 90, 0.1], ['s_part', -12.4, 18.4, 90, 0.1], ['s_part', -10, 25.4, 0, 0.1], ['s_part', -17, 30, 90, 0.1],
        // laboratories
        ['s_bench', -2.6, 10.2, 0, 0.1], ['s_bench', 3.4, 15.4, 0, 0.1], ['s_bench', -3, 17.2, 0, 0.1], ['s_tank', 5.6, 9.8, 0, 0.1], ['s_bench', -2.6, 24, 90, 0.1], ['s_bench', 4.6, 27.4, 90, 0.1], ['s_tank', 6.4, 21.6, 0, 0.1], ['s_tank', -4.6, 30.4, 0, 0.1], ['barrier', 1.2, 26.6, 0, 0.1],
        ['s_tank', 11, 17.6, 0, 0.1], ['s_tank', 14, 17.6, 0, 0.1], ['s_bench', 20, 13, 90, 0.1], ['s_bench', 14, 12, 0, 0.1], ['s_bench', 13, 25.6, 0, 0.1], ['s_bench', 19, 29.3, 0, 0.1], ['s_tank', 20.6, 21.6, 0, 0.1], ['f_locker', 11, 31.5, 180, 0.1],
        ['s_part', 0.4, 13, 90, 0.1], ['s_part', -1, 22.4, 90, 0.1], ['s_part', 4, 24, 0, 0.1], ['s_part', 16.4, 15, 90, 0.1], ['s_part', 12.4, 14.4, 0, 0.1], ['s_part', 16.6, 21.8, 90, 0.1], ['s_part', 16, 26.6, 90, 0.1],
        // control rooms
        ['s_console', -5.4, 40.4, 180, 0.1], ['s_console', 5.4, 40.4, 180, 0.1], ['s_desk', -4.6, 35.6, 0, 0.1], ['s_desk', 6, 35.6, 0, 0.1], ['crates', -13, 40.4, 0, 0.1], ['f_locker', -21.4, 35.6, 90, 0.1], ['barrier', -16.6, 38, 0, 0.1], ['crates', 20.9, 33.5, 0, 0.1], ['barrier', 16, 37.4, 0, 0.1], ['gen', 11.6, 33.4, 0, 0.1],
        // the launch shaft; the console on the far side of the rocket
        ['s_console', 0, 66.2, 0, 0.1], ['sandbags', -5.4, 63.8, 0, 0.1], ['sandbags', 5.4, 63.8, 0, 0.1], ['crates', -9, 48.4, 0, 0.1], ['crates', 9, 48.8, 40, 0.1], ['cont', -12, 57, 0, 0.1, C1], ['cont', 12, 58, 0, 0.1, C4], ['barrier', -6.6, 51, 40, 0.1], ['barrier', 6.6, 51, -40, 0.1], ['pallets', -13, 65.6, 0, 0.1], ['crates', 13, 65.8, 0, 0.1], ['sandbags', -3.4, 69, 0, 3.5], ['sandbags', 4.4, 69, 0, 3.5],
      ]),
    },
    mini: [[112, 116, 108], [84, 96, 78]],
  },
];

/** the maps for battles, in the order they are played */
export const BATTLE_MAPS = MAPS.filter((m) => !m.solo);
export let CUR: MapDef = MAPS[0];
export function pickMap(id: string | undefined) { CUR = MAPS.find((m) => m.id === id) ?? MAPS[0]; return CUR; }
/** ?mapid=snow overrides the saved map (tests) */
export function mapFromUrl(): string | null { try { return new URLSearchParams(location.search).get('mapid'); } catch { return null; } }
export const waveFlag = () => CUR.waves ?? 2;
