import * as THREE from 'three';
import { SUN_AZ, SUN_LIGHT_DIR, SUN_SKY_DIR, buildEnv, Post } from './gfx';
import { terrainWet, world, setWaterLook } from './terrain';
import { sfx } from './audio';

// Three looks for the same island, picked at random per battle (override with ?map=sunset|fog|storm).
// Only light, sky, fog and weather change: the map, cover and balance are identical in all three.
export type VariantId = 'sunset' | 'fog' | 'storm';
export const VARIANTS: { id: VariantId; name: string }[] = [
  { id: 'sunset', name: 'Sunset' }, { id: 'fog', name: 'Morning Mist' }, { id: 'storm', name: 'Storm Night' },
];
interface Look {
  sunEl: number; sunSkyEl: number; sun: string; sunI: number; hemiS: string; hemiG: string; hemiI: number; fill: string; fillI: number;
  top: string; mid: string; low: string; haze: string; cloudA: string; cloudB: string; sunCol: string; stars: number; cloud: number; disc: number;
  fogNear: number; fogFar: number; env: [string, string, string]; envI: number; exposure: number; warm: number; bloom: number;
  water: string; wet: number; rain: boolean;
}
const LOOKS: Record<VariantId, Look> = {
  sunset: {
    sunEl: 0.55, sunSkyEl: 0.1, sun: '#ffbf78', sunI: 3.2, hemiS: '#93a9d6', hemiG: '#6a5a4a', hemiI: 1.15, fill: '#a8b8f0', fillI: 1.05,
    top: '#263a6a', mid: '#b88470', low: '#f2a868', haze: '#f0b88e', cloudA: '#7a6a6c', cloudB: '#ffb070', sunCol: '#ff9a50', stars: 1, cloud: 1, disc: 1,
    fogNear: 160, fogFar: 520, env: ['#4a5a8a', '#f0b07a', '#5a4a3c'], envI: 1.05, exposure: 0.95, warm: 1, bloom: 0.42, water: '#8a86a8', wet: 0, rain: false,
  },
  fog: {
    sunEl: 0.72, sunSkyEl: 0.32, sun: '#fff0d6', sunI: 2.5, hemiS: '#b9c8da', hemiG: '#7a7262', hemiI: 1.15, fill: '#a8bcd8', fillI: 0.5,
    top: '#7a98bc', mid: '#b4c4d2', low: '#e0dfd6', haze: '#d4d8d4', cloudA: '#c8ccd2', cloudB: '#fff4e0', sunCol: '#fff0d0', stars: 0, cloud: 0.6, disc: 0.6,
    fogNear: 45, fogFar: 340, env: ['#8fa8c8', '#e4e2d8', '#6a6458'], envI: 0.9, exposure: 1.0, warm: 0.4, bloom: 0.35, water: '#9aa8b0', wet: 0.25, rain: false,
  },
  storm: {
    sunEl: 0.62, sunSkyEl: 0.25, sun: '#9fb6e6', sunI: 1.25, hemiS: '#5c6c8e', hemiG: '#2e2a2a', hemiI: 0.75, fill: '#7d90c0', fillI: 0.45,
    top: '#070b16', mid: '#151d2e', low: '#2a3446', haze: '#263040', cloudA: '#1c2232', cloudB: '#3c465a', sunCol: '#8094c0', stars: 0, cloud: 2.2, disc: 0.0,
    fogNear: 90, fogFar: 420, env: ['#1e2840', '#3a465c', '#1c1a1a'], envI: 0.7, exposure: 1.15, warm: 0, bloom: 0.5, water: '#2c3848', wet: 1, rain: true,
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
  const m = location.search.match(/map=(sunset|fog|storm)/);
  if (m) return m[1] as VariantId;
  if (pref && VARIANTS.some((v) => v.id === pref)) return pref as VariantId;
  return VARIANTS[Math.floor(Math.random() * VARIANTS.length)].id;
}

export function applyVariant(id: VariantId, c: VariantCtx) {
  ctx = c; cur = id; const L = look = LOOKS[id];
  const el = L.sunEl; SUN_LIGHT_DIR.set(SUN_AZ.x, el, SUN_AZ.z).normalize(); SUN_SKY_DIR.set(SUN_AZ.x, L.sunSkyEl, SUN_AZ.z).normalize();
  c.sun.color.set(L.sun); c.sun.intensity = L.sunI;
  c.hemi.color.set(L.hemiS); c.hemi.groundColor.set(L.hemiG); c.hemi.intensity = L.hemiI;
  c.fill.color.set(L.fill); c.fill.intensity = L.fillI; c.fill.position.set(-SUN_LIGHT_DIR.x, 0.5, -SUN_LIGHT_DIR.z).multiplyScalar(100);
  const u = (c.sky.material as THREE.ShaderMaterial).uniforms;
  u.top.value.set(L.top); u.mid.value.set(L.mid); u.low.value.set(L.low); u.haze.value.set(L.haze); u.cloudA.value.set(L.cloudA); u.cloudB.value.set(L.cloudB); u.sunCol.value.set(L.sunCol);
  u.uStars.value = L.stars; u.uCloud.value = L.cloud; u.uSunDisc.value = L.disc; u.uFlash.value = 0;
  const fog = c.scene.fog as THREE.Fog; fog.color.set(L.haze); fog.near = L.fogNear; fog.far = L.fogFar; (c.scene.background as THREE.Color).set(L.haze);
  const old = c.scene.environment; c.scene.environment = buildEnv(c.renderer, ...L.env); old?.dispose(); (c.scene as any).environmentIntensity = L.envI;
  const p = c.post(); if (p) refreshPostLook(p);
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
