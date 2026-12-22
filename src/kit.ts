// The map kit in the game: loads the Blender modules (public/models/kit.glb) and the surface textures, and draws every
// placed building, wall and prop with one BatchedMesh (one draw call, culled and LOD-switched per piece). A second batch of
// the simplified models is only used for shadows.
import * as THREE from 'three';
import { fetchBytes, loadGlb } from './packed';
import { breathe } from './breathe';
import kitData from './kit.json';
import type { SolidDef } from './solids';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const KIT = kitData as unknown as Record<string, SolidDef[]>;
export const LAYERS = ['plaster', 'stone', 'concrete', 'rooftile', 'planks', 'corrugated', 'metal', 'paving', 'grass', 'dirt', 'sand', 'rock', 'snow', 'ash', 'canvas', 'louver'];
export const layerOf = (n: string) => Math.max(0, LAYERS.indexOf(n));

const WOOD = layerOf('planks');

/** all surface textures as one array texture (shared by buildings, ground, soldiers and vehicles) */
export const surfaces: { value: THREE.DataArrayTexture | null } = { value: null };
async function loadSurfaces(url: string) {
  const blob = new Blob([await fetchBytes(url, true)]);
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  const S = bmp.width, n = LAYERS.length, data = new Uint8Array(S * S * 4 * n);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < n; i++) { c.drawImage(bmp, 0, -i * S); data.set(c.getImageData(0, 0, S, S).data, i * S * S * 4); }
  bmp.close();
  const t = new THREE.DataArrayTexture(data, S, S, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** merge a glTF node (one primitive per texture layer) into one compact geometry: aTex = uv (tiles) + layer */
export function compact(root: THREE.Object3D, paint?: Record<string, [string, THREE.Color]>, tiles = false): THREE.BufferGeometry {
  const parts: { g: THREE.BufferGeometry; layer: number; m: THREE.Matrix4; c?: THREE.Color }[] = []; root.updateMatrixWorld(true);
  root.traverse((o) => { const q = o as THREE.Mesh; if (!q.isMesh) return; const n = (q.material as THREE.Material).name.split('.')[0], w = paint?.[n]; parts.push({ g: q.geometry, layer: layerOf(w ? w[0] : n), m: q.matrixWorld.clone(), c: w?.[1] }); });
  let nv = 0, ni = 0; for (const p of parts) { nv += p.g.attributes.position.count; ni += p.g.index!.count; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), tex = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(); let a = 0, b = 0;
  for (const p of parts) {
    const P = p.g.attributes.position, N = p.g.attributes.normal, U = p.g.attributes.uv, C = p.g.attributes.color, I = p.g.index!; nm.getNormalMatrix(p.m);
    for (let i = 0; i < I.count; i++) idx[b + i] = I.getX(i) + a; b += I.count;
    for (let i = 0; i < P.count; i++, a++) {
      v.fromBufferAttribute(P, i).applyMatrix4(p.m); pos[a * 3] = v.x; pos[a * 3 + 1] = v.y; pos[a * 3 + 2] = v.z;
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[a * 4] = v.x * 127; nor[a * 4 + 1] = v.y * 127; nor[a * 4 + 2] = v.z * 127;
      tex[a * 3] = U ? (tiles ? (U.getX(i) - 0.5) * 64 : U.getX(i)) : 0; tex[a * 3 + 1] = U ? (tiles ? (U.getY(i) - 0.5) * 64 : U.getY(i)) : 0; tex[a * 3 + 2] = p.layer;
      if (C) { let r = C.getX(i), gr = C.getY(i), bl = C.getZ(i); if (p.c) { r *= p.c.r; gr *= p.c.g; bl *= p.c.b; } if (p.layer === WOOD) { const m = (r + gr + bl) / 3; r = (r + (m - r) * 0.42) * 1.35; gr = (gr + (m - gr) * 0.42) * 1.35; bl = (bl + (m - bl) * 0.42) * 1.35; } // sun-bleached planks
        col[a * 4] = Math.min(255, r * 255); col[a * 4 + 1] = Math.min(255, gr * 255); col[a * 4 + 2] = Math.min(255, bl * 255); } else col[a * 4] = col[a * 4 + 1] = col[a * 4 + 2] = 255;
      col[a * 4 + 3] = 255;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aTex', new THREE.BufferAttribute(tex, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}

export interface Module { hi: THREE.BufferGeometry; lo: THREE.BufferGeometry; r: number }
export const modules: Record<string, Module> = {};
const packs: Record<string, Promise<void>> = {};
/** the pieces of one map: what most maps use, plus its own buildings (tools/split.mjs). Each file is fetched once. */
export const loadKit = (map: string, track = false) => Promise.all([packs.tex ??= loadSurfaces('./textures/surfaces.webp').then((t) => { surfaces.value = t; }), packs.base ??= loadPack('kit_base', track), packs[map] ??= loadPack('kit_' + map, track)]);
async function loadPack(file: string, track: boolean) {
  const gl = await loadGlb(`./models/${file}.glb`, track);
  const byName: Record<string, THREE.Object3D> = {}; for (const o of gl.scene.children) byName[o.name] = o;
  for (const id of Object.keys(KIT)) {
    if (!byName[id]) continue; await breathe(); let hi = compact(byName[id], undefined, true), l = byName[id + '_lo']; let lo = hi; if (l) { const q = compact(l, undefined, true); if (q.index!.count > 30) lo = q; }
    if (id === 'sandring') { const more = mergeGeometries([hi, hi.clone().rotateY(0.24)])!; more.computeBoundingSphere(); if (lo === hi) lo = more; hi = more; } // the model's bags stand a hand apart: a second, turned set closes the gaps
    modules[id] = { hi, lo, r: hi.boundingSphere!.radius };
  }
}

/** Lambert surface that takes its colour from the texture array: layer and tile uv per vertex, tint and baked shade in the vertex colour */
export function surfaceMaterial(opts: THREE.MeshLambertMaterialParameters = {}, extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = '') {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSurf = surfaces;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTex; varying vec2 vTuv; flat varying float vLay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv = aTex.xy; vLay = aTex.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uSurf; varying vec2 vTuv; flat varying float vLay;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture(uSurf, vec3(vTuv, vLay)).rgb;');
    extra?.(s);
  };
  m.customProgramCacheKey = () => 'surf' + key; return m;
}

export interface Placed { id: string; m: THREE.Matrix4; tint?: string }
const tmpV = new THREE.Vector3(), tmpC = new THREE.Color();
/** true while the shadow map is drawn: lets the shadow-only batch skip the colour pass */
export const shadowPass = { on: false };
/** tells the shadow-only meshes when a scene's shadow map is being drawn (every scene with soldiers needs this once) */
export function hookShadowPass(scene: THREE.Scene, light: THREE.DirectionalLight) {
  scene.onBeforeRender = () => { shadowPass.on = false; };
  const up = light.shadow.updateMatrices.bind(light.shadow); light.shadow.updateMatrices = (l) => { shadowPass.on = true; up(l); };
}
const shadowOnly = { mask: 1, test: () => shadowPass.on } as unknown as THREE.Layers;

/** many different pieces in one draw call, each with its own LOD */
export class Batch {
  mesh: THREE.BatchedMesh; shadow: THREE.BatchedMesh | null = null;
  private items: { p: THREE.Vector3; hi: number; lo: number; near: number; far: number; cur: number }[] = [];
  constructor(list: Placed[], mods: Record<string, Module>, mat: THREE.Material, opts: { shadow?: boolean; lod?: number; shadowMat?: THREE.Material; hide?: number } = {}) {
    const used = [...new Set(list.map((p) => p.id))]; let v = 0, i = 0, sv = 0, si = 0;
    for (const id of used) { const q = mods[id]; v += q.hi.attributes.position.count; i += q.hi.index!.count; if (q.lo !== q.hi) { v += q.lo.attributes.position.count; i += q.lo.index!.count; } sv += q.lo.attributes.position.count; si += q.lo.index!.count; }
    const B = this.mesh = new THREE.BatchedMesh(list.length, v, i, mat); B.sortObjects = false; B.receiveShadow = true; B.frustumCulled = false; B.matrixAutoUpdate = false;
    const S = opts.shadow === false ? null : this.shadow = new THREE.BatchedMesh(list.length, sv, si, opts.shadowMat ?? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); 
    if (S) { S.sortObjects = false; S.castShadow = true; S.frustumCulled = false; S.layers = shadowOnly; S.matrixAutoUpdate = false; }
    const ids: Record<string, [number, number, number]> = {};
    for (const id of used) { const q = mods[id], h = B.addGeometry(q.hi), l = q.lo === q.hi ? h : B.addGeometry(q.lo); ids[id] = [h, l, S ? S.addGeometry(q.lo) : -1]; }
    for (const p of list) {
      const [h, l, s] = ids[p.id], n = B.addInstance(l); B.setMatrixAt(n, p.m); B.setColorAt(n, tmpC.set(p.tint ?? '#ffffff')); if (S) S.setMatrixAt(S.addInstance(s), p.m);
      const c = new THREE.Vector3().copy(mods[p.id].hi.boundingSphere!.center).applyMatrix4(p.m), sc = p.m.getMaxScaleOnAxis(), r = mods[p.id].r * sc;
      this.items.push({ p: c, hi: h, lo: l, near: r + Math.max(16, r * 4) * (opts.lod ?? 1), far: opts.hide ? r * opts.hide : 1e9, cur: l });
    }
  }
  /** pick the detail of every piece for this camera (cheap: only pieces that change are touched) */
  update(cam: THREE.Vector3, k = 1) {
    const it = this.items; for (let i = 0; i < it.length; i++) {
      const q = it[i], d = tmpV.subVectors(q.p, cam).length() * k; if (q.far < 1e9) this.mesh.setVisibleAt(i, d < q.far);
      const w = d < (q.cur === q.hi ? q.near * 1.08 : q.near) ? q.hi : q.lo; if (w !== q.cur) { q.cur = w; this.mesh.setGeometryIdAt(i, w); }
    }
  }
  addTo(o: THREE.Object3D) { o.add(this.mesh); if (this.shadow) o.add(this.shadow); }
  dispose() { this.mesh.dispose(); this.shadow?.dispose(); }
}
