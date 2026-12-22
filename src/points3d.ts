import * as THREE from 'three';
import { rimMaterial, addOutline } from './style3d';
import { floorAt, pointY, POINTS } from './terrain';
import { shared } from './gfx';
import { TEAM_COLORS } from './robot';
/** the letters show through everything; not while the drone tablet is up */
export const hideLetters = { on: false };

// Capture point visuals: glowing ground circle that fills clockwise, waving cloth flag with team emblem,
// mast beacon visible from far away, and a floating holographic letter.
const NEUTRAL = new THREE.Color('#f2ece0');
const TC = TEAM_COLORS.map((c) => new THREE.Color(c));

export interface PointVis {
  root: THREE.Group;
  ring: THREE.Mesh; ringU: { uOwn: { value: THREE.Color }; uCap: { value: THREE.Color }; uFill: { value: number }; uContest: { value: number } };
  flag: THREE.Mesh; flagU: { uEmb: { value: number }; uCol: { value: THREE.Color } };
  beacon: THREE.Sprite; holo: THREE.Sprite; pos: THREE.Vector3;
}

let softTex: THREE.Texture | null = null;
function soft() {
  if (softTex) return softTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); softTex = new THREE.CanvasTexture(c); return softTex;
}
function letterTex(ch: string) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.translate(64, 64);
  g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; g.lineTo(Math.cos(a) * 54, Math.sin(a) * 54); } g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill(); g.lineWidth = 7; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.stroke();
  g.fillStyle = '#fff'; g.font = '900 64px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 0, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function ringMaterial() {
  const u = { uOwn: { value: NEUTRAL.clone() }, uCap: { value: NEUTRAL.clone() }, uFill: { value: 0 }, uContest: { value: 0 }, uTime: shared.uTime };
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    polygonOffset: true, polygonOffsetFactor: -4,
    vertexShader: `attribute float aR; attribute float aA; varying float vR; varying float vA; void main(){ vR = aR; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uOwn, uCap; uniform float uFill, uContest, uTime; varying float vR; varying float vA;
      void main(){
        // vR: 0 inner edge .. 1 outer edge, vA: 0..1 clockwise from north
        float band = smoothstep(0.0, 0.35, vR) * smoothstep(1.0, 0.7, vR);
        float edge = smoothstep(0.75, 0.9, vR) * smoothstep(1.0, 0.92, vR);
        bool filled = vA < uFill;
        vec3 col = filled ? uCap : uOwn * 0.35;
        float tick = step(0.82, fract(vA * 48.0));
        float pulse = 0.75 + 0.25 * sin(uTime * 3.0 - vA * 12.0);
        float a = band * (filled ? 0.75 : 0.28) * pulse + edge * 0.6 + tick * band * 0.15;
        col = mix(col, vec3(1.0, 0.3, 0.2), uContest * (0.5 + 0.5 * sin(uTime * 10.0)) * 0.6);
        gl_FragColor = vec4(col * 1.6, a);
      }`,
  });
  return { m, u };
}

function flagMaterial() {
  const u = { uEmb: { value: 0 }, uCol: { value: NEUTRAL.clone() }, uTime: shared.uTime };
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vFU;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFU = uv; float k = uv.x;
        transformed.z += sin(uTime * 4.0 - uv.x * 5.0) * 0.22 * k + sin(uTime * 7.3 - uv.x * 9.0 + uv.y * 2.0) * 0.06 * k;
        transformed.y -= k * k * 0.12;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uEmb; uniform vec3 uCol; varying vec2 vFU;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 base = uCol; vec2 p = (vFU - vec2(0.5, 0.5)) * vec2(2.2, 1.3);
        float r = length(p);
        float emb = 0.0;
        if (uEmb > 0.5 && uEmb < 1.5) { // Tide Corps: ring with a wave
          emb = smoothstep(0.43, 0.4, r) * smoothstep(0.3, 0.33, r);
          emb = max(emb, smoothstep(0.06, 0.0, abs(p.y - sin(p.x * 9.0) * 0.08)) * step(r, 0.3));
        } else if (uEmb > 1.5) { // Ember Legion: flame chevron
          float tri = max(abs(p.x) * 1.4 + p.y * 0.9, -p.y - 0.28);
          emb = smoothstep(0.36, 0.33, tri) * (1.0 - smoothstep(0.17, 0.14, max(abs(p.x) * 1.4 + (p.y + 0.1) * 0.9, -p.y - 0.18)));
        }
        float hem = step(0.93, vFU.y) + step(vFU.y, 0.07);
        base = mix(base, vec3(0.97, 0.95, 0.9), clamp(emb + hem * 0.35, 0.0, 1.0));
        vec4 diffuseColor = vec4(base, opacity);`);
  };
  return { m, u };
}

export function buildPointVisuals(parent: THREE.Object3D): PointVis[] {
  const out: PointVis[] = [];
  const mastMat = rimMaterial(0.35, { vertexColors: false, color: '#8f8b80', key: 'mast' });
  const baseMat = rimMaterial(0.35, { vertexColors: false, color: '#7d776c', key: 'pbase' });
  POINTS.forEach((p, pi) => {
    const root = new THREE.Group(); parent.add(root);
    const h = pointY(pi);
    const pos = new THREE.Vector3(p.x, h, p.z);
    // ground ring that follows the terrain
    const SEG = 96, rin = p.r - 0.9, rout = p.r + 0.2;
    const posA: number[] = [], rA: number[] = [], aA: number[] = [], idx: number[] = [], gap = new Set<number>();
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a); // clockwise from north (+z) seen from above
      for (const [rr, rv] of [[rin, 0], [rout, 1]] as const) {
        const x = p.x + sx * rr, z = p.z + cz * rr;
        const f = floorAt(x, z, h + 0.6); posA.push(x, f + 0.12, z); if (Math.abs(f - h) > 2.5) gap.add(i); rA.push(rv); aA.push(i / SEG);
      }
      if (i > 0 && !gap.has(i) && !gap.has(i - 1)) { const b = i * 2 - 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    g.setAttribute('aR', new THREE.Float32BufferAttribute(rA, 1)); g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 1)); g.setIndex(idx);
    const rm = ringMaterial(); const ring = new THREE.Mesh(g, rm.m); ring.renderOrder = 1; root.add(ring);
    // mast + base
    const pole = new THREE.Group(); pole.position.copy(pos); root.add(pole);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 7.4, 12), mastMat); addOutline(mast, 0.025); mast.position.y = 3.7; mast.castShadow = true; pole.add(mast);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 0.5, 20), baseMat); addOutline(base, 0.025); base.position.y = 0.25; base.receiveShadow = true; pole.add(base);
    const fm = flagMaterial();
    const fg = new THREE.PlaneGeometry(2.4, 1.4, 16, 6); fg.translate(1.2, 0, 0);
    const flag = new THREE.Mesh(fg, fm.m); flag.position.set(0.08, 6.2, 0); pole.add(flag);
    // beacon on top
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: NEUTRAL.clone().multiplyScalar(1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    beacon.position.set(p.x, h + 7.6, p.z); beacon.scale.setScalar(0.5); root.add(beacon);
    // holographic letter
    const holo = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTex(p.name), depthTest: false, depthWrite: false, transparent: true, color: NEUTRAL.clone() }));
    holo.position.set(p.x, h + 10.5, p.z); holo.scale.setScalar(2.4); holo.renderOrder = 10; root.add(holo);
    out.push({ root, ring, ringU: rm.u as any, flag, flagU: fm.u as any, beacon, holo, pos });
  });
  return out;
}

/** owner -1/0/1, ctl -1..1 (positive = Tide progress) */
export function updatePointVis(v: PointVis, owner: number, ctl: number, contested: boolean, cam: THREE.Vector3, time: number, aim = 0) {
  const own = owner >= 0 ? TC[owner] : NEUTRAL;
  v.ringU.uOwn.value.copy(own);
  v.ringU.uCap.value.copy(ctl >= 0 ? TC[0] : TC[1]);
  v.ringU.uFill.value = Math.abs(ctl);
  v.ringU.uContest.value = contested ? 1 : 0;
  v.flagU.uCol.value.copy(own);
  v.flagU.uEmb.value = owner + 1;
  v.flag.position.y = 1.3 + Math.abs(ctl) * 4.9;
  const d = cam.distanceTo(v.pos);
  (v.beacon.material as THREE.SpriteMaterial).color.copy(own).multiplyScalar(1.6 + Math.sin(time * 3) * 0.3);
  v.beacon.scale.setScalar(0.35 + d * 0.01);
  const hm = v.holo.material as THREE.SpriteMaterial;
  hm.color.copy(own);
  hm.opacity = Math.min(1, Math.max(0, (d - 10) / 10)) * Math.min(1, Math.max(0.35, (260 - d) / 120)) * (1 - 0.8 * aim); // out of the way while aiming down sights
  v.holo.visible = !hideLetters.on; v.holo.scale.setScalar(2.2 + d * 0.018);
  v.holo.position.y = v.pos.y + 10.5 + Math.sin(time * 1.5 + v.pos.x) * 0.25;
}
