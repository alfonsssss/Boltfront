import { thermalU, nightVisionU } from './style3d';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

/** Shared animated uniforms for every custom shader (wind, waves, clouds). */
export const shared = { uTime: { value: 0 }, uLow: { value: 0 } };
export type Quality = 0 | 1 | 2; // Low, Medium, High

// One sun direction for both the light and the sky disc (same azimuth, the disc sits lower for the sunset look).
export const SUN_AZ = new THREE.Vector3(-0.92, 0, 0.4).normalize();
export const SUN_LIGHT_DIR = new THREE.Vector3(SUN_AZ.x, 0.55, SUN_AZ.z).normalize();
export const SUN_SKY_DIR = new THREE.Vector3(SUN_AZ.x, 0.1, SUN_AZ.z).normalize();
export const HAZE = new THREE.Color('#f3a77e');

export function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: shared.uTime, uLow: shared.uLow,
      top: { value: new THREE.Color('#1c2152') }, mid: { value: new THREE.Color('#7a4f8c') }, low: { value: new THREE.Color('#e9827a') }, haze: { value: HAZE.clone() },
      sun: { value: SUN_SKY_DIR }, cloudA: { value: new THREE.Color(0.42, 0.36, 0.46) }, cloudB: { value: new THREE.Color(1.0, 0.66, 0.42) },
      uStars: { value: 1 }, uCloud: { value: 1 }, uFlash: { value: 0 }, sunCol: { value: new THREE.Color(1.0, 0.55, 0.28) }, uSunDisc: { value: 1 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `
      uniform vec3 top, mid, low, haze, sun, cloudA, cloudB, sunCol; uniform float uTime, uLow, uStars, uCloud, uFlash, uSunDisc; varying vec3 vP;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += n2(p) * a; p *= 2.07; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vP); float h = d.y;
        vec3 c = mix(low, mid, smoothstep(0.02, 0.28, h));
        c = mix(c, top, smoothstep(0.28, 0.85, h));
        // horizon haze, thicker toward the sun
        float sd = max(dot(d, sun), 0.0);
        c = mix(c, haze, (1.0 - smoothstep(-0.02, 0.16, h)) * (0.75 + 0.25 * sd));
        if (h < 0.0) c = mix(haze, haze * 0.85, smoothstep(0.0, -0.3, h));
        // stars high up
        if (h > 0.35) {
          vec2 sp = d.xz / (d.y + 1.0) * 220.0;
          float st = step(0.996, h21(floor(sp))) * smoothstep(0.35, 0.8, h) * (0.6 + 0.4 * sin(uTime * 2.0 + h21(floor(sp)) * 40.0));
          c += vec3(st) * 0.9 * uStars;
        }
        // cloud bands: three slow layers of stretched noise
        vec2 q = d.xz / max(d.y + 0.12, 0.05);
        float cl = 0.0;
        if (h > 0.02 && h < 0.75) {
          // soft round puffs (cartoon cumulus) instead of long streaks
          cl += smoothstep(0.52, 0.66, fbm(q * vec2(0.7, 1.3) + vec2(uTime * 0.004, 0.0))) * 0.85;
          cl += smoothstep(0.56, 0.7, fbm(q * vec2(1.2, 2.2) + vec2(-uTime * 0.007, 3.1))) * 0.5;
          cl += smoothstep(0.6, 0.8, fbm(q * vec2(2.0, 3.6) + vec2(uTime * 0.011, 7.7))) * 0.25;
          cl *= smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.45, 0.75, h));
          cl = clamp(cl * uCloud + (uCloud - 1.0) * 0.35 * smoothstep(0.02, 0.2, h), 0.0, 1.0);
        }
        vec3 cloudCol = mix(cloudA, cloudB, pow(sd, 3.0) * 0.8 + 0.2) + vec3(0.9, 0.95, 1.1) * uFlash;
        cloudCol = mix(cloudCol, cloudB * 1.15 + vec3(0.08), smoothstep(0.55, 1.0, cl) * 0.45); // lit puffy tops
        c = mix(c, cloudCol, clamp(cl, 0.0, 0.92)) + vec3(0.25, 0.28, 0.35) * uFlash;
        // sun disc + glow (HDR so it blooms)
        c += (sunCol * pow(sd, 6.0) * 0.55 + vec3(1.0, 0.75, 0.45) * pow(sd, 60.0) * 0.8) * uSunDisc;
        c += vec3(4.0, 3.0, 1.9) * smoothstep(0.9993, 0.9997, sd) * uSunDisc;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
  sky.renderOrder = -1; sky.frustumCulled = false;
  return sky;
}

export function buildLights(scene: THREE.Scene, q: Quality) {
  const hemi = new THREE.HemisphereLight('#8fa8dc', '#6a5a4a', 0.9);
  scene.add(hemi);
  // cool fill from the side opposite the sun so backlit robots keep their team colours
  const fill = new THREE.DirectionalLight('#8fb0ff', 0.75);
  fill.position.set(-SUN_LIGHT_DIR.x, 0.5, -SUN_LIGHT_DIR.z).multiplyScalar(100);
  scene.add(fill);
  const sun = new THREE.DirectionalLight('#ffc27a', 3.2);
  sun.castShadow = true;
  scene.add(sun); scene.add(sun.target);
  setShadowQuality(sun, q);
  return { hemi, sun, fill };
}

export function setShadowQuality(sun: THREE.DirectionalLight, q: Quality) {
  const size = q === 2 ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); (sun.shadow as any).map = null; }
  const sc = sun.shadow.camera; const r = 40;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 260; sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045; sun.shadow.radius = 3;
}

const tmp = new THREE.Vector3();
/** Keep the tight shadow box centred on the player and snapped to shadow texels (no shimmering). */
export function followSun(sun: THREE.DirectionalLight, center: THREE.Vector3) {
  const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  // snap in light space: project centre onto the light's right/up axes
  const fwd = tmp.copy(SUN_LIGHT_DIR).negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const rx = Math.round(center.dot(right) / texel) * texel, uy = Math.round(center.dot(up) / texel) * texel, fz = center.dot(fwd);
  const c = right.multiplyScalar(rx).add(up.multiplyScalar(uy)).add(fwd.clone().multiplyScalar(fz));
  sun.target.position.copy(c);
  sun.position.copy(c).addScaledVector(SUN_LIGHT_DIR, 120);
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.3 }, uTime: shared.uTime, uCA: { value: 1 }, uGrain: { value: 1 }, uExposure: { value: 0.95 }, uWarm: { value: 1 }, uTherm: thermalU, uNV: nightVisionU, uPx: { value: new THREE.Vector2(1 / 1280, 1 / 720) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  // Tone mapping + sRGB output + grade + edge chromatic aberration + film grain in ONE pass (replaces OutputPass).
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uTime, uCA, uGrain, uExposure, uWarm, uTherm, uNV; uniform vec2 uPx; varying vec2 vUv;
  float hotAt(vec2 uv) { vec3 q = texture2D(tDiffuse, uv).rgb; return step(1.5, min(q.r, q.b) - q.g); }
    vec3 aces(vec3 x){ x *= uExposure; const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14; return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0); }
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec2 off = d * r2 * 0.012 * uCA;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      vec3 raw = c;
      c = aces(c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      if (uTherm > 0.5) {
        // FPV thermal camera: the world as dim grey, enemy robots (drawn in HDR magenta by robot.ts) white hot with a glow halo.
        // Independent of weather and time of day, so storm nights and mist still show targets far away.
        // soldier.ts writes heat as magenta 2.0..4.5 (below the bloom threshold, so far soldiers stay sharp shapes, not glow blobs)
        float m = min(raw.r, raw.b) - raw.g, isHot = step(1.5, m);
        float heat = isHot * mix(0.62, 1.0, clamp((m - 2.0) / 2.5, 0.0, 1.0));
        float w = 0.05 + pow(l, 0.9) * 0.3;
        c = vec3(mix(w, 1.0, isHot) * mix(1.0, heat, isHot));
        // dark ring just outside every hot shape: the soldier's silhouette reads at any distance
        if (isHot < 0.5) {
          vec2 o = uPx * 1.5;
          float n = max(max(hotAt(vUv + vec2(o.x, 0.0)), hotAt(vUv - vec2(o.x, 0.0))), max(hotAt(vUv + vec2(0.0, o.y)), hotAt(vUv - vec2(0.0, o.y))));
          n = max(n, 0.7 * max(max(hotAt(vUv + o * 1.6), hotAt(vUv - o * 1.6)), max(hotAt(vUv + vec2(o.x, -o.y) * 1.6), hotAt(vUv + vec2(-o.x, o.y) * 1.6))));
          c *= 1.0 - 0.85 * n;
        }
        c *= 1.0 - 0.55 * smoothstep(0.2, 0.9, r2 * 2.2);
        c = pow(c, vec3(1.0 / 2.2)) + (hash(vUv * 1024.0 + fract(uTime * 7.3) * 91.0) - 0.5) * 0.06;
        gl_FragColor = vec4(c, 1.0); return;
      }
      if (uNV > 0.5) {
        // night-vision goggles: amplified light as green phosphor, bright sources bloom out, two-tube mask, scan noise
        float a = dot(aces(raw * 3.2), vec3(0.2126, 0.7152, 0.0722));
        a = pow(a, 1.05) * 1.1 + 0.02;
        // enemy soldiers (same magenta marker as the thermal camera): a brighter green shape with a soft dark edge, subtler than thermal
        float nm = min(raw.r, raw.b) - raw.g, nHot = step(1.5, nm);
        a = mix(a, max(a, 0.62 + 0.25 * clamp((nm - 2.0) / 2.5, 0.0, 1.0)), nHot);
        if (nHot < 0.5) {
          vec2 o = uPx * 1.5;
          float n = max(max(hotAt(vUv + vec2(o.x, 0.0)), hotAt(vUv - vec2(o.x, 0.0))), max(hotAt(vUv + vec2(0.0, o.y)), hotAt(vUv - vec2(0.0, o.y))));
          a *= 1.0 - 0.5 * n;
        }
        vec3 g = vec3(0.32, 1.0, 0.42) * a + vec3(0.6, 1.0, 0.7) * smoothstep(0.85, 1.0, a) * 0.5;
        vec2 q = (vUv - 0.5) * vec2(1.6, 1.0);
        float tube = min(length(q - vec2(-0.2, 0.0)), length(q + vec2(-0.2, 0.0)));
        g *= 1.0 - smoothstep(0.42, 0.52, tube);
        g += (hash(vUv * 900.0 + fract(uTime * 11.7) * 77.0) - 0.5) * 0.09;
        g *= 0.96 + 0.04 * sin(vUv.y * 900.0 + uTime * 40.0);
        gl_FragColor = vec4(pow(max(g, 0.0), vec3(1.0 / 2.2)), 1.0); return;
      }
      // pull pink/magenta out of the mid tones (sunset stays warm gold instead of candy pink)
      float mag = clamp((c.r + c.b) * 0.5 - c.g, 0.0, 1.0);
      c = mix(c, vec3(l) * vec3(1.06, 1.0, 0.92), mag * 0.45);
      c = mix(vec3(l), c, 1.16); // saturated like Avalanche, but not neon
      c = c / (1.0 + max(c - 0.86, 0.0) * 1.4); // soft shoulder: no blown-out surfaces
      // split tone: gold highlights, cool blue shadows
      c += vec3(0.05, 0.025, -0.03) * uWarm * smoothstep(0.45, 0.95, l) + vec3(-0.025, 0.0, 0.035) * (1.0 - smoothstep(0.03, 0.35, l));
      c *= 1.0 - uVig * smoothstep(0.25, 0.85, r2 * 2.2);
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      c += (hash(vUv * 1024.0 + fract(uTime * 7.3) * 91.0) - 0.5) * 0.035 * uGrain;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export interface Post { composer: EffectComposer; bloom: UnrealBloomPass; grade: ShaderPass; setSize(w: number, h: number): void }
export function buildPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number): Post {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.35, 1.6);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader); grade.uniforms.uTherm = thermalU; grade.uniforms.uNV = nightVisionU; composer.addPass(grade); // ShaderPass clones uniforms: re-share the thermal switch
  const fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa); // MSAA is off with the composer: FXAA on the final image
  return { composer, bloom, grade, setSize(w2, h2) { composer.setSize(w2, h2); bloom.resolution.set(w2, h2); const pr = renderer.getPixelRatio(); fxaa.uniforms.resolution.value.set(1 / (w2 * pr), 1 / (h2 * pr)); grade.uniforms.uPx.value.set(1 / (w2 * pr), 1 / (h2 * pr)); } };
}

/** Make an unlit material glow: HDR colour (above the bloom threshold). */
export function glowMat(color: THREE.ColorRepresentation, k = 3) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: true });
}

/** Image-based light for PBR parts (guns, later robots): a tiny sunset sky + warm ground baked into a PMREM. */
export function buildEnv(renderer: THREE.WebGLRenderer, top = '#4a5a8a', horizon = '#f0b07a', ground = '#5a4a3c') {
  const sc = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 24, 12); const col: number[] = []; const p = geo.attributes.position; const c = new THREE.Color();
  const t = new THREE.Color(top), h = new THREE.Color(horizon), gr = new THREE.Color(ground);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; if (y > 0) c.copy(h).lerp(t, Math.pow(y, 0.6)); else c.copy(h).lerp(gr, Math.min(1, -y * 4)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunD = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd7a0').multiplyScalar(12) }));
  sunD.position.copy(SUN_SKY_DIR).multiplyScalar(9); sc.add(sunD);
  const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(sc, 0.02); pm.dispose();
  return rt.texture;
}
