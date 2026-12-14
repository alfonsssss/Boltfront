// What is underfoot (or under a bullet) at a point: read from the terrain (height, slope, shoreline) and the point
// landmarks (decks, docks and buildings). Used for footsteps, landings, bullet impacts and casings.
import { height, normalAt, POINTS, WATER } from '../terrain';
import { themeAt } from '../world';
import * as THREE from 'three';

export type Surface = 'sand' | 'grass' | 'dirt' | 'stone' | 'metal' | 'wood' | 'snow' | 'water';
const n = new THREE.Vector3();
/** cheap value noise so grass and bare earth come in patches */
function patch(x: number, z: number) { const s = Math.sin(x * 0.091 + Math.sin(z * 0.057) * 2.1) + Math.sin(z * 0.083 + Math.sin(x * 0.049) * 1.7); return s * 0.25 + 0.5; }

export function surfaceAt(x: number, y: number | undefined, z: number): Surface {
  const h = height(x, z);
  if (y !== undefined && y > h + 0.6) { // standing on something: a deck, a dock or a building
    const th = themeAt(x, z);
    return th === 'ship' || th === 'refinery' || th === 'radar' ? 'metal' : th === 'harbor' ? 'wood' : 'stone';
  }
  if (h < WATER + 0.35) return 'water';
  if (h < 2.6) return 'sand';
  normalAt(x, z, n);
  if (n.y < 0.72 || h > 17.5) return 'stone';
  for (const p of POINTS) if (Math.hypot(p.x - x, p.z - z) < p.r + 2) return 'dirt'; // trampled ground at the points
  return patch(x, z) > 0.55 ? 'grass' : 'dirt';
}
