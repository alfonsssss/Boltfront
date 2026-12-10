import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { height, normalAt, POINTS, BASES, MAP } from './terrain';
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
  const parts = [paint(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 5).translate(0, 0.6, 0), '#5a3a2a')];
  const tiers = [[1.5, 2.0, 1.6], [1.15, 1.7, 2.6], [0.75, 1.4, 3.5]];
  for (const [r, h, y] of tiers) parts.push(paint(new THREE.ConeGeometry(r, h, 6).translate(0, y, 0), '#3f5a32', '#6f8a44'));
  return mergeGeometries(parts)!;
}
function bushGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, y, z, r] of [[0, 0.45, 0, 0.6], [0.45, 0.35, 0.15, 0.45], [-0.35, 0.32, -0.2, 0.42], [0.05, 0.75, -0.1, 0.38]])
    parts.push(paint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), '#5d6e33', '#94a052'));
  return mergeGeometries(parts)!;
}
function palmGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) parts.push(paint(new THREE.CylinderGeometry(0.14 - i * 0.015, 0.17 - i * 0.015, 0.9, 5).translate(i * 0.07, 0.45 + i * 0.88, 0), '#7a5a3c', '#9a7650'));
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.BoxGeometry(0.28, 0.05, 1.9).translate(0, 0, 0.95);
    leaf.rotateX(0.45 + (i % 2) * 0.25); leaf.rotateY((i / 7) * Math.PI * 2);
    leaf.translate(0.35, 4.45, 0);
    parts.push(paint(leaf, '#6f8a36', '#a8b252'));
  }
  return mergeGeometries(parts)!;
}
function grassGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry();
    const w = 0.05, h = 0.32 + i * 0.08;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-w, 0, 0, w, 0, 0, 0.04, h, 0]), 3));
    g.rotateY((i / 3) * Math.PI); g.translate((i - 1) * 0.1, 0, (i % 2) * 0.08);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    parts.push(paint(g, '#6f7a34', '#d8c878'));
  }
  return mergeGeometries(parts)!;
}

function scatter(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; z: number; s: number; ry: number; tilt?: number }[], opts: { shadow?: boolean; detail?: string; color?: (i: number) => THREE.Color }) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach((p, i) => {
    e.set(p.tilt ?? 0, p.ry, (p.tilt ?? 0) * 0.6); q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, height(p.x, p.z) - 0.05, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
    im.setMatrixAt(i, m);
    if (opts.color) im.setColorAt(i, opts.color(i));
  });
  im.count = list.length;
  im.castShadow = !!opts.shadow; im.receiveShadow = true;
  if (opts.detail) im.userData.detail = opts.detail;
  scene.add(im);
  return im;
}

export function buildDecor(scene: THREE.Scene, bushSpots: { x: number; z: number; s: number; ry: number }[]) {
  const r = rng(4242);
  const nearPoint = (x: number, z: number, d: number) => POINTS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + d);
  const nearBase = (x: number, z: number, d: number) => BASES.some((b) => Math.hypot(b.x - x, b.z - z) < 18 + d);
  const treeMat = swayMat(0.012), bushMat = swayMat(0.03), grassMat = swayMat(0.12);
  grassMat.side = THREE.DoubleSide; grassMat.flatShading = false;
  { const base = grassMat.onBeforeCompile;
    grassMat.onBeforeCompile = (sh, r) => { base.call(grassMat, sh, r);
      // grass is lit like the ground under it: up-facing normal on both sides (no dark spikes)
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    }; }

  // bushes reuse the old shrub spots (the low cover look players already know)
  scatter(scene, bushGeo(), bushMat, bushSpots.map((b) => ({ x: b.x, z: b.z, s: b.s * 0.95, ry: b.ry })), { shadow: true, detail: 'tree' });

  const pines: any[] = [], palms: any[] = [];
  for (let i = 0; i < 2600 && (pines.length < 150 || palms.length < 80); i++) {
    const x = (r() * 2 - 1) * MAP * 0.95, z = (r() * 2 - 1) * MAP * 0.95;
    const h = height(x, z), ny = normalAt(x, z).y;
    if (ny < 0.86 || nearPoint(x, z, 12) || nearBase(x, z, 6)) continue;
    if (h > 2.4 && h < 5.5 && palms.length < 80) palms.push({ x, z, s: 0.55 + r() * 0.3, ry: r() * 6.28, tilt: (r() - 0.5) * 0.25 });
    else if (h > 6 && h < 17 && pines.length < 150 && r() < 0.5) pines.push({ x, z, s: 0.8 + r() * 0.7, ry: r() * 6.28 });
  }
  scatter(scene, pineGeo(), treeMat, pines, { shadow: true, detail: 'tree' });
  scatter(scene, palmGeo(), treeMat, palms, { shadow: true, detail: 'tree' });

  // grass tufts around capture points and in scattered meadows
  const grass: any[] = [];
  for (const p of POINTS) for (let i = 0; i < 700; i++) {
    const a = r() * 6.28, d = p.r + 1 + Math.pow(r(), 0.7) * 16;
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (height(x, z) < 2.6 || normalAt(x, z).y < 0.8) continue;
    grass.push({ x, z, s: 0.7 + r() * 0.8, ry: r() * 6.28 });
  }
  for (let k = 0; k < 40; k++) {
    const cx = (r() * 2 - 1) * MAP * 0.85, cz = (r() * 2 - 1) * MAP * 0.85;
    if (height(cx, cz) < 3 || height(cx, cz) > 12) continue;
    for (let i = 0; i < 90; i++) {
      const x = cx + (r() - 0.5) * 14, z = cz + (r() - 0.5) * 14;
      if (normalAt(x, z).y < 0.82) continue;
      grass.push({ x, z, s: 0.6 + r() * 0.7, ry: r() * 6.28 });
    }
  }
  scatter(scene, grassGeo(), grassMat, grass, { detail: 'grass' });

  // pebbles
  const pebMat = new THREE.MeshLambertMaterial({ color: '#a8603f', flatShading: true });
  const peb: any[] = [];
  for (let i = 0; i < 900; i++) {
    const x = (r() * 2 - 1) * MAP * 0.92, z = (r() * 2 - 1) * MAP * 0.92;
    if (height(x, z) < 1.5) continue;
    peb.push({ x, z, s: 0.12 + r() * 0.3, ry: r() * 6.28, tilt: r() * 3 });
  }
  scatter(scene, new THREE.DodecahedronGeometry(1, 0), pebMat, peb, { detail: 'small', color: () => new THREE.Color().setHSL(0.05, 0.4, 0.35 + r() * 0.25) });

  // scattered robot scrap from earlier battles
  const scrapMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const scrap: any[] = [];
  const pal = ['#5d6b78', '#d7e0e4', '#19c9d6', '#2e2a2c', '#4a4446', '#ff7a1f', '#3d4650'];
  for (let i = 0; i < 260; i++) {
    const p = POINTS[i % POINTS.length]; const a = r() * 6.28, d = p.r * 0.4 + r() * 30;
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (height(x, z) < 2) continue;
    scrap.push({ x, z, s: 0.18 + r() * 0.3, ry: r() * 6.28, tilt: r() * 1.2 });
  }
  scatter(scene, new THREE.BoxGeometry(1.2, 0.5, 0.8).translate(0, 0.2, 0), scrapMat, scrap, { shadow: false, detail: 'small', color: (i) => new THREE.Color(pal[i % pal.length]) });

  // tyre tracks from each base toward its nearest flags
  const segs: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  for (const b of BASES) {
    const targets = [...POINTS].sort((p1, p2) => Math.hypot(p1.x - b.x, p1.z - b.z) - Math.hypot(p2.x - b.x, p2.z - b.z)).slice(0, 3);
    for (const t of targets) for (const side of [-0.9, 0.9]) {
      const len = Math.hypot(t.x - b.x, t.z - b.z); const dx = (t.x - b.x) / len, dz = (t.z - b.z) / len;
      let wob = 0;
      for (let s = 12; s < len - 6; s += 1.6) {
        wob += (r() - 0.5) * 0.35; wob *= 0.96;
        const x = b.x + dx * s + (-dz) * (side + wob * 2), z = b.z + dz * s + dx * (side + wob * 2);
        if (height(x, z) < 1.5) continue;
        const n = normalAt(x, z);
        q.setFromUnitVectors(up, n); q2.setFromAxisAngle(up, Math.atan2(dx, dz));
        segs.push(new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) + 0.04, z), q.multiply(q2), new THREE.Vector3(1, 1, 1)));
      }
    }
  }
  const trackGeo = new THREE.PlaneGeometry(0.42, 1.75).rotateX(-Math.PI / 2);
  const trackMat = new THREE.MeshLambertMaterial({ color: '#5a3a2a', transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const tracks = new THREE.InstancedMesh(trackGeo, trackMat, segs.length);
  segs.forEach((m, i) => tracks.setMatrixAt(i, m));
  tracks.receiveShadow = true; tracks.userData.detail = 'small';
  scene.add(tracks);
}
