import * as THREE from 'three';
import { SUN_AZ, SUN_LIGHT_DIR, SUN_SKY_DIR, buildEnv, Post } from './gfx';
import { terrainWet, world, setWaterLook } from './terrain';
import { sfx } from './audio';
import { CUR } from './maps';
import { STYLE } from './style3d';
import { smokeLight } from './fx';

// Three looks for the same island, picked at random per battle (override with ?map=sunset|fog|storm).
// Only light, sky, fog and weather change: the map, cover and balance are identical in all three.
export type VariantId = 'sunset' | 'fog' | 'storm' | 'night';
export const VARIANTS: { id: VariantId; name: string }[] = [
  { id: 'sunset', name: 'Clear' }, { id: 'fog', name: 'Morning Mist' }, { id: 'storm', name: 'Storm' }, { id: 'night', name: 'Night' },
];
interface Look {
  sunEl: number; sunSkyEl: number; sun: string; sunI: number; hemiS: string; hemiG: string; hemiI: number; fill: string; fillI: number;
  top: string; mid: string; low: string; haze: string; cloudA: string; cloudB: string; sunCol: string; stars: number; cloud: number; disc: number;
  fogNear: number; fogFar: number; env: [string, string, string]; envI: number; exposure: number; warm: number; bloom: number;
  water: string; wet: number; rain: boolean;
}
/** each map has its own clear-weather light */
const MAP_LOOK: Record<string, Partial<Look>> = {
  ferry: { sunEl: 0.8, sunSkyEl: 0.36, sun: '#ffe9cc', sunI: 4.2, hemiS: '#dfe6e6', hemiG: '#b9b8aa', hemiI: 2.7, fillI: 0.9, top: '#2f6b9e', mid: '#84b4d0', low: '#dbe2dc', exposure: 0.88, water: '#5f93a6' },
  hotel: { sunEl: 0.85, sunSkyEl: 0.4, sunI: 4.6, hemiS: '#e6dccb', hemiG: '#cdb292', hemiI: 2.6, fillI: 0.9, top: '#3f78a8', mid: '#8dbad2', low: '#d9d8c8', exposure: 0.9 },
  snow: { sunEl: 0.42, sunSkyEl: 0.24, sun: '#ffe2c4', sunI: 3.3, hemiS: '#b4cbe8', hemiG: '#a9b6c8', hemiI: 1.7, fill: '#bcd0ee', fillI: 0.6, top: '#3f6fa3', mid: '#8db4d6', low: '#d9e0e6', haze: '#d3dce4', cloudA: '#b4bfcb', cloudB: '#fff4ea', exposure: 0.74, water: '#6f93a8', fogNear: 90, fogFar: 480 },
  canyon: { sunEl: 0.8, sunSkyEl: 0.5, sun: '#ffe3b4', sunI: 4.1, hemiS: '#a9c4e0', hemiG: '#c08a62', hemiI: 1.9, top: '#2f6aa6', mid: '#7fb0d2', low: '#e6d3b2', haze: '#e2c9a2', cloudB: '#fff3dc', cloud: 0.7, water: '#6fa3ac', fogNear: 120, fogFar: 640 },
  volcano: { sunEl: 0.4, sunSkyEl: 0.17, sun: '#ffb27a', sunI: 3.2, hemiS: '#a9a3a6', hemiG: '#8d6a56', hemiI: 2.5, fill: '#b9a7a0', fillI: 0.6, top: '#4a4650', mid: '#86706c', low: '#d99a68', haze: '#c2977a', cloudA: '#5c4f50', cloudB: '#e2a87c', sunCol: '#ff9a55', cloud: 1.5, exposure: 1.02, water: '#6a6a70', fogNear: 80, fogFar: 460, env: ['#5c5358', '#c89470', '#4a3a34'] },
};
/** the mission is always played at night: moonlight outside, dark rooms between the lamps (mission.ts lights the nearest ones) */
const SOLO_NIGHT: Partial<Look> = { sunEl: 0.9, sun: '#a9bcff', sunI: 0.95, hemiS: '#5b6da6', hemiG: '#39405c', hemiI: 0.95, fill: '#7484c4', fillI: 0.3, fogNear: 50, fogFar: 300, exposure: 1.0, bloom: 0.4 };
const LOOKS: Record<VariantId, Look> = {
  sunset: { // clear late afternoon: warm low sun, pale blue sky
    sunEl: 0.62, sunSkyEl: 0.34, sun: '#ffd9a6', sunI: 3.9, hemiS: '#c3d0dc', hemiG: '#a8927a', hemiI: 2.0, fill: '#d6dbe2', fillI: 0.7,
    top: '#4d7296', mid: '#8fabc0', low: '#cfcdbf', haze: '#d3cbb6', cloudA: '#a9adb0', cloudB: '#f6ead6', sunCol: '#ffd9a0', stars: 0, cloud: 1, disc: 0.7,
    fogNear: 110, fogFar: 620, env: ['#7f9dbb', '#d8ccb4', '#6b5b49'], envI: 0.95, exposure: 0.84, warm: 1, bloom: 0.2, water: '#7f9aa6', wet: 0, rain: false,
  },
  fog: {
    sunEl: 0.72, sunSkyEl: 0.32, sun: '#fff0d6', sunI: 2.5, hemiS: '#c2ccd6', hemiG: '#857b6c', hemiI: 1.35, fill: '#c0ccd8', fillI: 0.45,
    top: '#7a98bc', mid: '#b4c4d2', low: '#e0dfd6', haze: '#d4d8d4', cloudA: '#c8ccd2', cloudB: '#fff4e0', sunCol: '#fff0d0', stars: 0, cloud: 0.6, disc: 0.6,
    fogNear: 45, fogFar: 340, env: ['#8fa8c8', '#e4e2d8', '#6a6458'], envI: 0.9, exposure: 0.88, warm: 0.4, bloom: 0.2, water: '#9aa8b0', wet: 0.25, rain: false,
  },
  night: { // dark moonlit island: playable by eye up close, night-vision goggles (N) for range
    sunEl: 0.5, sunSkyEl: 0.35, sun: '#9fb4ff', sunI: 0.55, hemiS: '#40508a', hemiG: '#1a1a30', hemiI: 0.45, fill: '#5a6ab0', fillI: 0.25,
    top: '#02040c', mid: '#081024', low: '#142038', haze: '#0c1424', cloudA: '#141c30', cloudB: '#2a3450', sunCol: '#d8e4ff', stars: 1, cloud: 0.5, disc: 0.35,
    fogNear: 60, fogFar: 330, env: ['#141c34', '#1c2640', '#0c0c14'], envI: 0.35, exposure: 0.9, warm: 0, bloom: 0.65, water: '#0c1420', wet: 0.1, rain: false,
  },
  storm: {
    sunEl: 0.62, sunSkyEl: 0.25, sun: '#cbd6e6', sunI: 1.9, hemiS: '#93a3b6', hemiG: '#54504a', hemiI: 1.45, fill: '#9fb0c6', fillI: 0.6,
    top: '#27323e', mid: '#3f4d5a', low: '#66727a', haze: '#5d6970', cloudA: '#37424c', cloudB: '#6d7a84', sunCol: '#8094c0', stars: 0, cloud: 2.2, disc: 0.0,
    fogNear: 90, fogFar: 420, env: ['#4a5866', '#6c7880', '#3a3733'], envI: 0.85, exposure: 1.32, warm: 0, bloom: 0.25, water: '#3d4a52', wet: 1, rain: true,
  },
};

export interface VariantCtx {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; sky: THREE.Mesh; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; fill: THREE.DirectionalLight; post: () => Post | null;
}
let ctx: VariantCtx | null = null; let cur: VariantId = 'sunset'; let look = LOOKS.sunset;
let lastK = 0, lastTarget = 0; const tmpC = new THREE.Color();
let flashT = 0, nextBolt = 8, thunderT = -1, flashK = 0;

export function currentVariant() { return cur; }
export function pickVariant(pref?: string): VariantId {
  if (CUR.solo) return 'night';
  const m = location.search.match(/map=(sunset|fog|storm|night)/);
  if (m) return m[1] as VariantId;
  if (pref && VARIANTS.some((v) => v.id === pref)) return pref as VariantId;
  const r = Math.random(); return r < 0.7 ? 'sunset' : r < 0.85 ? 'fog' : 'storm'; // night only when chosen: it hides the map
}

export function applyVariant(id: VariantId, c: VariantCtx) {
  ctx = c; cur = id; const L = look = id === 'sunset' ? { ...LOOKS.sunset, ...MAP_LOOK[CUR.id] } : id === 'night' && CUR.solo ? { ...LOOKS.night, ...SOLO_NIGHT } : LOOKS[id];
  const el = L.sunEl; SUN_LIGHT_DIR.set(SUN_AZ.x, el, SUN_AZ.z).normalize(); SUN_SKY_DIR.set(SUN_AZ.x, L.sunSkyEl, SUN_AZ.z).normalize();
  c.sun.color.set(L.sun); c.sun.intensity = L.sunI;
  c.hemi.color.set(L.hemiS); c.hemi.groundColor.set(L.hemiG); c.hemi.intensity = L.hemiI;
  { const s = c.sun.color, h = c.hemi.color, m = (a: number, b: number) => Math.min(1, Math.max(0.05, (a * L.sunI * 0.5 + b * L.hemiI * 0.8) / 2.6)); smokeLight.value.setRGB(m(s.r, h.r), m(s.g, h.g), m(s.b, h.b)); }
  c.fill.color.set(L.fill); c.fill.intensity = L.fillI; c.fill.position.set(-SUN_LIGHT_DIR.x, 0.5, -SUN_LIGHT_DIR.z).multiplyScalar(100);
  const u = (c.sky.material as THREE.ShaderMaterial).uniforms;
  u.top.value.set(L.top); u.mid.value.set(L.mid); u.low.value.set(L.low); u.haze.value.set(L.haze); u.cloudA.value.set(L.cloudA); u.cloudB.value.set(L.cloudB); u.sunCol.value.set(L.sunCol);
  u.uStars.value = L.stars; u.uCloud.value = L.cloud; u.uSunDisc.value = L.disc; u.uFlash.value = 0;
  const fog = c.scene.fog as THREE.Fog; fog.color.set(L.haze); fog.near = L.fogNear; fog.far = L.fogFar; (c.scene.background as THREE.Color).set(L.haze);
  const old = c.scene.environment; c.scene.environment = buildEnv(c.renderer, ...L.env); old?.dispose(); (c.scene as any).environmentIntensity = L.envI;
  const p = c.post(); if (p) refreshPostLook(p);
  STYLE.uSun.value.set(L.sun);
  terrainWet.value = L.wet; setWaterLook(L.water, L.haze);
  if (L.rain) world.buildRain(); world.rainOn = L.rain;
  nextBolt = 5 + Math.random() * 6; flashT = 0;
}

export function refreshPostLook(p: Post) { p.grade.uniforms.uExposure.value = look.exposure; p.grade.uniforms.uWarm.value = look.warm; p.bloom.strength = look.bloom; }

/** last stand: sky, haze and sun drift toward an angry red (0 = normal, 1 = full) */
export function setLastStand(k: number) { lastTarget = k; if (k === 0) { lastK = 0; if (ctx) applyRed(0); } }
function applyRed(k: number) {
  if (!ctx) return; const L = look, u = (ctx.sky.material as THREE.ShaderMaterial).uniforms; const red = tmpC;
  const mix = (target: THREE.Color, base: string, r: string, f = 1) => target.set(base).lerp(red.set(r), k * f);
  mix(u.mid.value, L.mid, '#8a2a20'); mix(u.low.value, L.low, '#e0502a'); mix(u.haze.value, L.haze, '#c8603e', 0.7); mix(u.top.value, L.top, '#2a0e14', 0.6); mix(u.cloudB.value, L.cloudB, '#ff5a2a');
  const fog = ctx.scene.fog as THREE.Fog; fog.color.copy(u.haze.value); (ctx.scene.background as THREE.Color).copy(u.haze.value);
  mix(ctx.sun.color, L.sun, '#ff7a4a', 0.6);
}
/** storm lightning: sky + ambient flash, thunder a moment later */
export function updateVariant(dt: number) {
  if (ctx && Math.abs(lastK - lastTarget) > 0.001) { lastK += Math.sign(lastTarget - lastK) * Math.min(Math.abs(lastTarget - lastK), dt * 0.15); applyRed(lastK); }
  if (!ctx || cur !== 'storm') return;
  nextBolt -= dt;
  if (nextBolt <= 0) { nextBolt = 7 + Math.random() * 10; flashT = 0.45; flashK = 0.6 + Math.random() * 0.4; thunderT = 0.4 + Math.random() * 1.6; }
  if (thunderT > 0 && (thunderT -= dt) <= 0) sfx.thunder(flashK);
  if (flashT > 0) flashT -= dt;
  // double-strobe flicker
  const f = flashT > 0 ? flashK * (flashT > 0.3 ? 1 : flashT > 0.22 ? 0.15 : flashT / 0.22 * 0.8) : 0;
  (ctx.sky.material as THREE.ShaderMaterial).uniforms.uFlash.value = f;
  ctx.hemi.intensity = look.hemiI + f * 2.2;
}
