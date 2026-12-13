import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { height, normalAt, POINTS, BASES, MAP, addFoliage } from './terrain';
import { shared } from './gfx';

// Pure decoration: none of this blocks movement, shots or line of sight.

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function paint(g: THREE.BufferGeometry, c: string, tipC?: string) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  const a = new THREE.Color(c), b = new THREE.Color(tipC ?? c);
  g.computeBoundingBox(); const y0 = g.boundingBox!.min.y, y1 = g.boundingBox!.max.y;
  for (let i = 0; i < n; i++) {
    const t = (g.attributes.position.getY(i) - y0) / Math.max(1e-4, y1 - y0);
    const k = a.clone().lerp(b, t);
    col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Lambert with vertex colours and wind sway that grows with height above the instance origin. */
function swayMat(strength: number) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = instanceMatrix[3].xz;
        #else
          vec2 ip = vec2(0.0);
        #endif
        float sw = (sin(uTime * 1.7 + ip.x * 0.31 + ip.y * 0.23) + 0.5 * sin(uTime * 2.9 + ip.x * 0.7)) * ${strength.toFixed(3)} * max(position.y, 0.0);
        transformed.x += sw; transformed.z += sw * 0.6;`);
  };
  return m;
}

function pineGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.12, 0.2, 1.4, 6).translate(0, 0.7, 0), '#4e3a2c')];
  const tiers = [[1.6, 1.9, 1.7], [1.25, 1.7, 2.6], [0.9, 1.5, 3.4], [0.5, 1.2, 4.2]];
  for (const [r, h, y] of tiers) parts.push(paint(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), '#33482b', '#5f7a3c'));
  return mergeGeometries(parts)!;
}
function broadGeo() { // broadleaf acacia-like tree with a flat crown
  const parts = [paint(new THREE.CylinderGeometry(0.14, 0.24, 2.4, 6).translate(0, 1.2, 0), '#5a4330', '#6a5038')];
  parts.push(paint(new THREE.CylinderGeometry(0.07, 0.11, 1.3, 5).rotateZ(0.7).translate(0.45, 2.6, 0), '#5a4330'), paint(new THREE.CylinderGeometry(0.07, 0.11, 1.2, 5).rotateZ(-0.8).translate(-0.4, 2.5, 0.1), '#5a4330'));
  for (const [x, y, z, r] of [[0, 3.2, 0, 1.5], [1.0, 3.05, 0.2, 1.1], [-0.95, 3.0, -0.1, 1.05], [0.2, 3.3, 0.9, 0.9], [-0.2, 3.25, -0.9, 0.95]])
    parts.push(paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.5, 1).translate(x, y, z), '#56692f', '#8a9a48'));
  return mergeGeometries(parts)!;
}
function deadGeo() { // dry dead tree
  const parts = [paint(new THREE.CylinderGeometry(0.1, 0.2, 2.6, 5).translate(0, 1.3, 0), '#6b5a48', '#8a7a66')];
  for (const [rz, ry, y, l] of [[0.9, 0, 1.8, 1.2], [-0.8, 1.5, 2.1, 1.0], [0.6, 3.0, 2.4, 0.9], [-0.5, 4.2, 1.4, 0.8]]) {
    const b = new THREE.CylinderGeometry(0.03, 0.07, l, 4).translate(0, l / 2, 0); b.rotateZ(rz); b.rotateY(ry); b.translate(0, y, 0); parts.push(paint(b, '#6b5a48', '#9a8a74'));
  }
  return mergeGeometries(parts)!;
}
function cypressGeo() { // tall narrow tree
  return mergeGeometries([paint(new THREE.CylinderGeometry(0.1, 0.14, 0.8, 5).translate(0, 0.4, 0), '#4e3a2c'), paint(new THREE.IcosahedronGeometry(1, 1).scale(0.75, 2.6, 0.75).translate(0, 2.9, 0), '#2f4428', '#5a703a')])!;
}
function bushGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, y, z, r] of [[0, 0.45, 0, 0.6], [0.45, 0.35, 0.15, 0.45], [-0.35, 0.32, -0.2, 0.42], [0.05, 0.75, -0.1, 0.38]])
    parts.push(paint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), '#4f6230', '#8a9a4c'));
  return mergeGeometries(parts)!;
}
function dryBushGeo() { // spiky dry shrub (twig fan)
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) { const b = new THREE.ConeGeometry(0.06, 1.0 + (i % 3) * 0.2, 3).translate(0, 0.5, 0); b.rotateZ(0.5 + (i % 4) * 0.12); b.rotateY((i / 11) * Math.PI * 2); parts.push(paint(b, '#6d5a3c', '#b39a68')); }
  return mergeGeometries(parts)!;
}
function flowerBushGeo() { // low round bush with pale yellow flowers
  const parts: THREE.BufferGeometry[] = [paint(new THREE.IcosahedronGeometry(0.55, 1).scale(1.3, 0.6, 1.1).translate(0, 0.3, 0), '#55682f', '#7f9140')];
  for (let i = 0; i < 9; i++) { const a = i * 2.4; parts.push(paint(new THREE.OctahedronGeometry(0.07, 0).translate(Math.cos(a) * 0.45, 0.5 + (i % 3) * 0.05, Math.sin(a) * 0.4), '#e8d27a')); }
  return mergeGeometries(parts)!;
}
function palmGeo() { // dry beach palm: bent trunk, brown-tipped fronds
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) parts.push(paint(new THREE.CylinderGeometry(0.13 - i * 0.012, 0.17 - i * 0.012, 0.85, 6).translate(i * i * 0.025, 0.42 + i * 0.83, 0), '#7a5f44', '#9b8060'));
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.BoxGeometry(0.3, 0.04, 2.0, 1, 1, 3).translate(0, 0, 1.0);
    const p = leaf.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) - Math.pow(p.getZ(k) / 2, 2) * 0.9);
    leaf.rotateX(0.25 + (i % 3) * 0.15); leaf.rotateY((i / 9) * Math.PI * 2);
    leaf.translate(0.95, 5.0, 0);
    parts.push(paint(leaf, '#6f7f38', i % 3 === 0 ? '#a08a52' : '#9aa456'));
  }
  return mergeGeometries(parts)!;
}
function grassGeo() { // a clump of 7 curved blades
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BufferGeometry();
    const w = 0.045, h = 0.38 + (i % 3) * 0.12, bend = 0.08 + (i % 2) * 0.06;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-w, 0, 0, w, 0, 0, -w * 0.6, h * 0.55, bend * 0.4, w * 0.6, h * 0.55, bend * 0.4, 0, h, bend]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    g.rotateY((i / 7) * Math.PI * 2 + i); g.translate(Math.cos(i * 2.1) * 0.12, 0, Math.sin(i * 2.1) * 0.12);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(15).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    parts.push(paint(g, '#5e6a2c', i % 3 === 0 ? '#e0cf86' : '#b7b45e'));
  }
  return mergeGeometries(parts)!;
}
function stoneGeo() { const g = new THREE.DodecahedronGeometry(1, 0); g.scale(1, 0.55, 0.8); return paint(g, '#77736c', '#9a958c'); }

function scatter(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; z: number; s: number; ry: number; tilt?: number }[], opts: { shadow?: boolean; detail?: string; color?: (i: number) => THREE.Color }) {
  // split into ~85 m tiles so the camera and the shadow camera can frustum-cull whole tiles
  const CELL = 85; const cells = new Map<string, number[]>();
  list.forEach((p, i) => { const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(i); });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let first: THREE.InstancedMesh | null = null;
  for (const idx of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, idx.length);
    idx.forEach((li, i) => {
      const p = list[li];
      e.set(p.tilt ?? 0, p.ry, (p.tilt ?? 0) * 0.6); q.setFromEuler(e);
      m.compose(new THREE.Vector3(p.x, height(p.x, p.z) - 0.05, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
      im.setMatrixAt(i, m);
      if (opts.color) im.setColorAt(i, opts.color(li));
    });
    im.count = idx.length; im.computeBoundingSphere();
    im.castShadow = !!opts.shadow; im.receiveShadow = true;
    if (opts.detail) im.userData.detail = opts.detail;
    scene.add(im); first ??= im;
  }
  return first;
}

export function buildDecor(scene: THREE.Scene, bushSpots: { x: number; z: number; s: number; ry: number }[]) {
  const r = rng(4242);
  const nearPoint = (x: number, z: number, d: number) => POINTS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + d);
  const nearBase = (x: number, z: number, d: number) => BASES.some((b) => Math.hypot(b.x - x, b.z - z) < 18 + d);
  const treeMat = swayMat(0.012), bushMat = swayMat(0.03), grassMat = swayMat(0.16);
  treeMat.flatShading = false; bushMat.flatShading = false;
  grassMat.side = THREE.DoubleSide; grassMat.flatShading = false;
  { const base = grassMat.onBeforeCompile;
    grassMat.onBeforeCompile = (sh, r) => { base.call(grassMat, sh, r);
      // grass is lit like the ground under it: up-facing normal on both sides (no dark spikes)
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'transformed *= 1.0 - smoothstep(55.0, 72.0, distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, cameraPosition.xz));\n#include <project_vertex>');
    }; }

  // three bush variants on the old shrub spots (the low cover look players already know)
  const bv: any[][] = [[], [], []];
  bushSpots.forEach((b, i) => bv[i % 3].push({ x: b.x, z: b.z, s: b.s * (i % 3 === 1 ? 0.8 : 0.95), ry: b.ry }));
  scatter(scene, bushGeo(), bushMat, bv[0], { shadow: true });
  scatter(scene, dryBushGeo(), bushMat, bv[1], { shadow: true });
  scatter(scene, flowerBushGeo(), bushMat, bv[2], { shadow: true });

  // four tree variants inland + dry palms along the beach
  const tv: any[][] = [[], [], [], []], palms: any[] = [];
  for (let i = 0; i < 5000 && (tv.flat().length < 260 || palms.length < 110); i++) {
    const x = (r() * 2 - 1) * MAP * 0.95, z = (r() * 2 - 1) * MAP * 0.95;
    const h = height(x, z), ny = normalAt(x, z).y;
    if (ny < 0.86 || nearPoint(x, z, 12) || nearBase(x, z, 6)) continue;
    if (h > 1.8 && h < 4.5) { if (palms.length < 110) palms.push({ x, z, s: 0.6 + r() * 0.35, ry: r() * 6.28, tilt: (r() - 0.5) * 0.3 }); }
    else if (h > 5 && h < 18 && tv.flat().length < 260 && r() < 0.6) {
      const k = h > 13 ? (r() < 0.6 ? 0 : 3) : h < 8 ? (r() < 0.6 ? 1 : 2) : Math.floor(r() * 4);
      tv[k].push({ x, z, s: 0.8 + r() * 0.6, ry: r() * 6.28 });
    }
  }
  [pineGeo(), broadGeo(), deadGeo(), cypressGeo()].forEach((g, k) => scatter(scene, g, treeMat, tv[k], { shadow: true }));
  // trees stop bullets and block sight the same way they look: trunk + crown volume (local sizes x scale)
  const VOL: [number, number, number, number, number, number][] = [ // trunk r, trunk top, crown r, crown bottom, crown top (0 = no crown)
    [0.25, 1.4, 1.25, 0.8, 4.6, 0], [0.28, 2.5, 1.9, 2.55, 3.8, 0], [0.24, 2.6, 0, 0, 0, 0], [0.2, 0.8, 0.68, 0.5, 5.3, 0]];
  tv.forEach((list, k) => { const [tr, tt, cr, cb, ct] = VOL[k]; for (const p of list) { const h = height(p.x, p.z) - 0.05;
    addFoliage({ x: p.x, z: p.z, r: tr * p.s, bot: -1e9, top: h + tt * p.s });
    if (cr) addFoliage({ x: p.x, z: p.z, r: cr * p.s, bot: h + cb * p.s, top: h + ct * p.s }); } });
  for (const p of palms) addFoliage({ x: p.x, z: p.z, r: 0.2 * p.s, bot: -1e9, top: height(p.x, p.z) + 5 * p.s });
  scatter(scene, palmGeo(), treeMat, palms, { shadow: true });

  // dense grass clumps: rings around the capture points, meadows and a general sprinkle on gentle grassland
  const grass: any[] = [];
  const addG = (x: number, z: number, s: number) => { const h = height(x, z); if (h < 2.6 || h > 16 || normalAt(x, z).y < 0.82) return; grass.push({ x, z, s, ry: r() * 6.28 }); };
  for (const p of POINTS) for (let i = 0; i < 900; i++) { const a = r() * 6.28, d = p.r * 0.5 + Math.pow(r(), 0.7) * 26; addG(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.7 + r() * 0.8); }
  for (let k = 0; k < 70; k++) {
    const cx = (r() * 2 - 1) * MAP * 0.85, cz = (r() * 2 - 1) * MAP * 0.85;
    if (height(cx, cz) < 3 || height(cx, cz) > 13) continue;
    for (let i = 0; i < 120; i++) addG(cx + (r() - 0.5) * 20, cz + (r() - 0.5) * 20, 0.6 + r() * 0.8);
  }
  for (let i = 0; i < 6000; i++) addG((r() * 2 - 1) * MAP * 0.9, (r() * 2 - 1) * MAP * 0.9, 0.6 + r() * 0.6);
  scatter(scene, grassGeo(), grassMat, grass, {});

  // a few grey stones in small groups (replaces the coloured scrap dots)
  const stones: any[] = [];
  for (let k = 0; k < 90; k++) {
    const cx = (r() * 2 - 1) * MAP * 0.9, cz = (r() * 2 - 1) * MAP * 0.9; if (height(cx, cz) < 2 || nearPoint(cx, cz, 2)) continue;
    for (let i = 0; i < 4; i++) stones.push({ x: cx + (r() - 0.5) * 3, z: cz + (r() - 0.5) * 3, s: 0.15 + r() * 0.35, ry: r() * 6.28, tilt: r() * 0.5 });
  }
  scatter(scene, stoneGeo(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), stones, { shadow: true });
}
