// Battle maps. Every map keeps the same layout rules so all game code works unchanged:
//  - point-symmetric terrain (terrain.ts averages h(x,z) and h(-x,-z)), C in the middle, D = -B, E = -A
//  - bases at (0, -128) for Tide and (0, 128) for Ember, island falling off into the sea at the edge
// A map only changes the ground shape, the flag positions, the ground palette and the decoration mix.
// The map is picked in BATTLE SETTINGS; changing it reloads the page (the world is built once at boot).

export type MapId = 'island' | 'snow' | 'canyon' | 'volcano';

type RGB = [number, number, number];
export interface MapDef {
  id: MapId; name: string; desc: string;
  A: { x: number; z: number }; B: { x: number; z: number };
  /** ground height before the island falloff (metres, ~0..30) */
  shape: (x: number, z: number, fbm: (x: number, z: number) => number) => number;
  pal: { sand: RGB; wet: RGB; dry: RGB; grass: RGB; grass2: RGB; rock: RGB; rock2: RGB; lava?: number };
  /** decoration: tree kind weights [pine, broad, dead, cypress], tree height band, count; palms, grass and bush amounts 0..1 */
  decor: { trees: [number, number, number, number]; band: [number, number]; count: number; palms: number; grass: number; grassTint?: RGB; bushes: [number, number, number]; grassBand: [number, number] };
  /** minimap colours: low ground, high ground */
  mini: [RGB, RGB];
}

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const MAPS: MapDef[] = [
  {
    id: 'island', name: 'Sunset Island', desc: 'Rolling hills, mesas and beaches. The classic.',
    A: { x: -78, z: -40 }, B: { x: 70, z: -52 },
    shape: (x, z, fbm) => {
      let h = fbm(x * 0.012 + 11, z * 0.012 + 7) * 22 - 4;
      const m = fbm(x * 0.02 + 40, z * 0.02 - 13);
      if (m > 0.6) { const t = Math.min(1, (m - 0.6) * 5); h += t * t * (3 - 2 * t) * 8; }
      return h;
    },
    pal: { sand: [0.86, 0.71, 0.48], wet: [0.56, 0.45, 0.34], dry: [0.76, 0.58, 0.40], grass: [0.36, 0.56, 0.25], grass2: [0.56, 0.68, 0.30], rock: [0.66, 0.63, 0.70], rock2: [0.50, 0.48, 0.58] },
    decor: { trees: [1, 1, 1, 1], band: [5, 18], count: 260, palms: 1, grass: 1, bushes: [1, 1, 1], grassBand: [2.6, 16] },
    mini: [[200, 164, 96], [160, 110, 66]],
  },
  {
    id: 'snow', name: 'Snow Pass', desc: 'A winding valley between snowy peaks. Pine forests and open snowfields.',
    A: { x: -48, z: -62 }, B: { x: 58, z: -30 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.014 + 3, z * 0.014 - 9);
      const vx = Math.abs(x + 24 * Math.sin(z * 0.021)); // the pass snakes from base to base
      const peaks = 0.65 + 0.7 * fbm(x * 0.03 - 20, z * 0.03 + 5);
      return 3 + n * 9 + ss(48, 118, vx) * 24 * peaks;
    },
    pal: { sand: [0.86, 0.88, 0.92], wet: [0.62, 0.66, 0.72], dry: [0.90, 0.93, 0.98], grass: [0.95, 0.97, 1.0], grass2: [0.84, 0.89, 0.97], rock: [0.62, 0.64, 0.72], rock2: [0.44, 0.46, 0.56] },
    decor: { trees: [3, 0, 0, 1], band: [3, 30], count: 360, palms: 0, grass: 0, bushes: [0.25, 0, 0], grassBand: [99, 99] },
    mini: [[232, 238, 248], [150, 156, 176]],
  },
  {
    id: 'canyon', name: 'Canyon Run', desc: 'Red rock canyons cut through a high plateau. Fight in the gorges or on the cliffs.',
    A: { x: -86, z: -38 }, B: { x: 46, z: -78 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.016 - 5, z * 0.016 + 21);
      const plat = 13 + n * 5;
      // two gorges (one along each axis); where the walls are wide they are gentle ramps, elsewhere cliffs
      const d1 = Math.abs(x - 28 * Math.sin(z * 0.022)), d2 = Math.abs(z - 16 * Math.sin(x * 0.03));
      const w1 = 6 + 20 * (0.5 + 0.5 * Math.sin(z * 0.06 + 1.0)), w2 = 6 + 20 * (0.5 + 0.5 * Math.sin(x * 0.055 + 2.0));
      const m = Math.min(ss(12, 12 + w1, d1), ss(10, 10 + w2, d2));
      return 3.2 + n * 1.5 + (plat - 3.2) * m;
    },
    pal: { sand: [0.90, 0.66, 0.44], wet: [0.58, 0.38, 0.28], dry: [0.86, 0.52, 0.32], grass: [0.66, 0.58, 0.30], grass2: [0.78, 0.62, 0.36], rock: [0.80, 0.46, 0.32], rock2: [0.62, 0.32, 0.24] },
    decor: { trees: [0, 0.4, 1, 0], band: [3, 30], count: 110, palms: 0, grass: 0.3, grassTint: [1.25, 1.0, 0.55], bushes: [0.2, 1, 0], grassBand: [2.6, 30] },
    mini: [[214, 140, 90], [168, 86, 60]],
  },
  {
    id: 'volcano', name: 'Volcano Isle', desc: 'Black ash slopes and glowing lava cracks around a crater. The middle flag sits on top.',
    A: { x: -84, z: -30 }, B: { x: 64, z: -70 },
    shape: (x, z, fbm) => {
      const n = fbm(x * 0.013 + 17, z * 0.013 + 2);
      const r = Math.hypot(x, z);
      const cone = 24 * Math.pow(Math.max(0, 1 - r / 105), 1.3);
      return 1 + n * 10 + cone;
    },
    pal: { sand: [0.34, 0.31, 0.31], wet: [0.16, 0.15, 0.16], dry: [0.17, 0.16, 0.17], grass: [0.26, 0.32, 0.20], grass2: [0.22, 0.24, 0.20], rock: [0.30, 0.28, 0.30], rock2: [0.20, 0.19, 0.22], lava: 1 },
    decor: { trees: [0, 0.3, 1, 0], band: [3, 14], count: 120, palms: 0.7, grass: 0.35, bushes: [0.5, 1, 0], grassBand: [2.6, 9] },
    mini: [[90, 84, 84], [60, 54, 56]],
  },
];

export let CUR: MapDef = MAPS[0];
export function pickMap(id: string | undefined) { CUR = MAPS.find((m) => m.id === id) ?? MAPS[0]; return CUR; }
/** ?mapid=snow overrides the saved map (tests) */
export function mapFromUrl(): string | null { try { return new URLSearchParams(location.search).get('mapid'); } catch { return null; } }
