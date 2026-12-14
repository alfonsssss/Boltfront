// Shared look for every figure, weapon, vehicle and building: the same toolkit as the sister game Avalanche Launch.
//  - rimMaterial: Lambert with a soft cartoon light ramp (wrap lighting, 3 gentle steps) + bright fresnel rim light
//  - addOutline: black inverted-hull outline, thickness grows with distance so it reads the same on screen,
//    and it collapses beyond OUTLINE_FAR metres (far objects only keep the rim light)
//  - mergeSmooth / painted / mat / rbox: build one smooth-shaded, vertex-coloured mesh out of many soft primitives
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const OUTLINE_FAR = 45;

/** Shared uniforms: sun colour for the rim light (set per weather in variants.ts). */
export const STYLE = { uSun: { value: new THREE.Color('#ffd7a8') }, uRimK: { value: 1 } };

/** The cartoon light ramp: replaces Lambert's N.L with a wrapped, softly stepped term (light / mid / shade). */
export const TOON_RAMP = /* glsl */`
  float wr = dot( geometryNormal, directLight.direction ) * 0.5 + 0.5;
  float dotNL = 0.16 + 0.5 * smoothstep( 0.40, 0.56, wr ) + 0.34 * smoothstep( 0.66, 0.86, wr );`;

/** Patch a Lambert shader with the toon ramp, rim light and the slight lift Avalanche uses on figures. */
export function stylePatch(s: THREE.WebGLProgramParametersWithUniforms, strength: number) {
  s.uniforms.uSunRim = STYLE.uSun; s.uniforms.uRimK = STYLE.uRimK;
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSunRim; uniform float uRimK;')
    .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', TOON_RAMP))
    .replace('#include <opaque_fragment>', `float rimF = pow(clamp(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
      outgoingLight = outgoingLight * 1.12 + (uSunRim * 0.7 + 0.3) * rimF * ${strength.toFixed(2)} * uRimK;
      #include <opaque_fragment>`);
}

/** Give an existing Lambert material (with its own onBeforeCompile patches) the toon ramp + rim light. */
export function styleLambert<M extends THREE.MeshLambertMaterial>(m: M, strength = 0.3, key = ''): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { stylePatch(s, strength); prev.call(m, s, r); };
  const pk = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => pk() + 'sty' + strength + key;
  return m;
}

/** Lambert material with the toon ramp and a bright fresnel edge, so a figure always reads against the ground. */
export function rimMaterial(strength = 0.42, opts: { vertexColors?: boolean; color?: THREE.ColorRepresentation; extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void; key?: string } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: opts.vertexColors ?? true, color: opts.color ?? 0xffffff });
  m.onBeforeCompile = (s) => { stylePatch(s, strength); opts.extra?.(s); };
  m.customProgramCacheKey = () => 'rim' + strength + (opts.key ?? '');
  return m;
}

// ---------- outline (inverted hull) ----------
const OUTLINE_VS = /* glsl */`
  #include <common>
  #include <skinning_pars_vertex>
  uniform float uW, uFar, uTime, uSway;
  void main(){
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #ifdef USE_INSTANCING
      vec2 ip = instanceMatrix[3].xz;
      float sw = (sin(uTime * 1.7 + ip.x * 0.31 + ip.y * 0.23) + 0.5 * sin(uTime * 2.9 + ip.x * 0.7)) * uSway * max(position.y, 0.0);
      transformed.x += sw; transformed.z += sw * 0.6; // same wind sway as the foliage it outlines
      transformed = (instanceMatrix * vec4(transformed, 1.0)).xyz; objectNormal = mat3(instanceMatrix) * objectNormal;
    #endif
    vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
    vec3 n = normalize(normalMatrix * objectNormal);
    mv.xyz += n * uW * clamp(-mv.z * 0.1, 0.7, 2.2);
    gl_Position = projectionMatrix * mv;
    if (-mv.z > uFar) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // beyond the outline range: clipped away
  }`;
const outlineMats = new Map<string, THREE.ShaderMaterial>();
/** Shared clock for outline sway (set by the game each frame: STYLE_TIME.value = shared time). */
export const STYLE_TIME = { value: 0 };
export function outlineMat(w = 0.028, sway = 0, far = OUTLINE_FAR) {
  const key = w + ':' + sway + ':' + far; let m = outlineMats.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { uW: { value: w }, uFar: { value: far }, uTime: STYLE_TIME, uSway: { value: sway } },
      vertexShader: OUTLINE_VS,
      fragmentShader: 'void main(){ gl_FragColor = vec4(0.012, 0.018, 0.05, 1.0);\n#include <colorspace_fragment>\n}',
    });
    outlineMats.set(key, m);
  }
  return m;
}
/** Inverted-hull outline sharing the mesh's geometry (and skeleton for skinned meshes). */
export function addOutline(mesh: THREE.Mesh, w = 0.028, sway = 0, far = OUTLINE_FAR) {
  let o: THREE.Mesh;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) { const s = new THREE.SkinnedMesh(mesh.geometry, outlineMat(w)); s.bind((mesh as THREE.SkinnedMesh).skeleton, (mesh as THREE.SkinnedMesh).bindMatrix); o = s; }
  else if ((mesh as THREE.InstancedMesh).isInstancedMesh) { const im = mesh as THREE.InstancedMesh, s = new THREE.InstancedMesh(mesh.geometry, outlineMat(w, sway, far), im.count); s.instanceMatrix = im.instanceMatrix; Object.defineProperty(s, 'count', { get: () => im.count, set: () => {} }); s.boundingSphere = im.boundingSphere; s.position.set(0, 0, 0); o = s; }
  else o = new THREE.Mesh(mesh.geometry, outlineMat(w, 0, far));
  o.name = 'outline'; o.frustumCulled = mesh.frustumCulled; mesh.add(o); return o;
}

// ---------- geometry helpers ----------
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), tmpC = new THREE.Color();
export function mat(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  e.set(rx, ry, rz); q.setFromEuler(e);
  return m4.clone().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}
export const rbox = (x: number, y: number, z: number, r: number, seg = 2) => new RoundedBoxGeometry(x, y, z, seg, Math.min(r, x / 2.01, y / 2.01, z / 2.01));
export const sph = (r: number, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
export const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10);
export const cyl = (r0: number, r1: number, h: number, seg = 12) => new THREE.CylinderGeometry(r0, r1, h, seg);
export const tor = (r: number, t: number, rs = 7, ts = 18, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc);
export const tube = (pts: number[][], r: number, seg = 18) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), seg, r, 7);

export type Part = [geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4, extra?: Record<string, number>];
/**
 * Merge coloured geometries into one, keeping their smooth normals. `extra` per part fills custom float attributes
 * (e.g. { mk: 2 } for a material kind, { bone: 3 } for skinning) — every attribute named in any part exists on all vertices.
 */
export function mergeSmooth(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const names = new Set<string>(); for (const p of parts) if (p[3]) for (const k of Object.keys(p[3])) names.add(k);
  const ex: Record<string, number[]> = {}; for (const k of names) ex[k] = [];
  for (const [src, color, m, extra] of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (m) g.applyMatrix4(m);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
    tmpC.set(color);
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    const vc = p.length / 3;
    for (let i = 0; i < vc; i++) { col.push(tmpC.r, tmpC.g, tmpC.b); for (const k of names) ex[k].push(extra?.[k] ?? 0); }
    g.dispose(); if (g !== src) src.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  for (const k of names) out.setAttribute(k, new THREE.Float32BufferAttribute(ex[k], 1));
  out.computeBoundingSphere();
  return out;
}

/** A soft, outlined, rim-lit mesh out of parts (the common case for props, guns and vehicles). */
const propMat = rimMaterial(0.42);
export function solid(parts: Part[] | THREE.BufferGeometry, outline = true, material: THREE.Material = propMat, w = 0.028) {
  const m = new THREE.Mesh(Array.isArray(parts) ? mergeSmooth(parts) : parts, material); m.castShadow = true;
  if (outline) addOutline(m, w);
  return m;
}
export { propMat };
/** FPV thermal camera switch, shared by the soldier shader and the grade pass (lives here to avoid an import cycle) */
export const thermalU = { value: 0 };
/** player's night-vision goggles (N): green phosphor image in the grade pass */
export const nightVisionU = { value: 0 };
