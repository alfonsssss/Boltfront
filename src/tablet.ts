// The drone pilot's tablet: comes up in both hands, boots, shows the live picture from the drone and fills the view as you take over;
// afterwards it goes back in the vest.
import * as THREE from 'three';
import { surfaceMaterial, layerOf } from './kit';
import { buildViewArms } from './soldier';

export const RAISE = 1.15, STOW = 0.45;
const W = 0.288, H = 0.162, ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/** the few boxes of the case, in the look of the guns: surface layer and tint per vertex */
function caseGeo() {
  const pos: number[] = [], nor: number[] = [], tex: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  const add = (g: THREE.BufferGeometry, tint: string, layer: string, x: number, y: number, z: number, rx = 0) => {
    g.rotateX(rx).translate(x, y, z); const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, o = pos.length / 3; c.set(tint);
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); tex.push(U.getX(i) * 0.15, U.getY(i) * 0.1, layerOf(layer)); const s = 1.25 + 0.5 * Math.max(0, N.getY(i)); col.push(c.r * s, c.g * s, c.b * s, 1); }
    const I = g.index!; for (let i = 0; i < I.count; i++) idx.push(I.getX(i) + o);
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), OLIVE = '#a9ae78', DARK = '#6c6f6b', GREY = '#c9cdca';
  add(box(W + 0.05, H + 0.045, 0.016), OLIVE, 'metal', 0, 0, -0.012);
  for (const s of [-1, 1]) { add(box(W + 0.05, 0.02, 0.026), DARK, 'concrete', 0, s * (H / 2 + 0.014), -0.006); add(box(0.022, H + 0.05, 0.026), DARK, 'concrete', s * (W / 2 + 0.014), 0, -0.006); for (const t of [-1, 1]) add(box(0.036, 0.036, 0.034), OLIVE, 'canvas', s * (W / 2 + 0.016), t * (H / 2 + 0.016), -0.007); }
  for (const s of [-1, 1]) { // grips with a stick each: this is what flies the drone
    add(box(0.05, 0.13, 0.036), DARK, 'concrete', s * (W / 2 + 0.05), -0.02, -0.008); add(new THREE.CylinderGeometry(0.015, 0.017, 0.012, 12), GREY, 'concrete', s * (W / 2 + 0.05), 0.022, 0.014, Math.PI / 2); add(new THREE.CylinderGeometry(0.004, 0.005, 0.02, 6), DARK, 'metal', s * (W / 2 + 0.05), 0.022, 0.026, Math.PI / 2); add(new THREE.CylinderGeometry(0.011, 0.009, 0.007, 12), DARK, 'concrete', s * (W / 2 + 0.05), 0.022, 0.038, Math.PI / 2);
    for (const k of [0, 1]) add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 8), k ? '#ff8a4a' : GREY, 'concrete', s * (W / 2 + 0.05), -0.02 - k * 0.018, 0.012, Math.PI / 2);
  }
  add(new THREE.CylinderGeometry(0.004, 0.006, 0.11, 6), DARK, 'concrete', W / 2 - 0.01, H / 2 + 0.075, -0.012); add(new THREE.CylinderGeometry(0.008, 0.008, 0.018, 8), DARK, 'metal', W / 2 - 0.01, H / 2 + 0.03, -0.012);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTex', new THREE.Float32BufferAttribute(tex, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); return g;
}
/** the words on the screen, drawn once */
function words() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const x = c.getContext('2d')!, t = (s: string, px: number, py: number, size: number, a: CanvasTextAlign = 'left') => { x.font = `700 ${size}px "Barlow Condensed", sans-serif`; x.textAlign = a; x.fillText(s, px, py); };
  x.fillStyle = '#fff'; t('ATTACK DRONE', 24, 40, 26); t('THERMAL', 488, 40, 22, 'right'); t('BATTERY 100%', 24, 268, 20); t('60 ROUNDS', 488, 268, 20, 'right');
  x.strokeStyle = '#fff'; x.lineWidth = 2; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { x.beginPath(); x.moveTo(256 + a * 46, 144 + b * 16); x.lineTo(256 + a * 46, 144 + b * 34); x.lineTo(256 + a * 26, 144 + b * 34); x.stroke(); }
  const q = new THREE.CanvasTexture(c); q.anisotropy = 4; return q;
}

export class Tablet {
  root = new THREE.Group(); private arms: THREE.Object3D[] = []; private mat: THREE.ShaderMaterial; feed = new THREE.WebGLRenderTarget(384, 216, { type: THREE.HalfFloatType });
  /** seconds into bringing it up (-1 = not), and left of putting it away */
  up = -1; down = 0; private skin = '';
  constructor(private camera: THREE.PerspectiveCamera) {
    const body = new THREE.Mesh(caseGeo(), surfaceMaterial({}, undefined, 'tablet')); body.frustumCulled = false; body.renderOrder = 5;
    this.mat = new THREE.ShaderMaterial({ uniforms: { uFeed: { value: this.feed.texture }, uText: { value: words() }, uK: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 v; uniform sampler2D uFeed, uText; uniform float uK, uT;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
        void main(){
          float live = smoothstep(0.42, 0.5, uK), n = h(floor(v * vec2(192.0, 108.0)) + floor(uT * 30.0)), tear = step(0.93, h(vec2(floor(v.y * 18.0), floor(uT * 20.0)))) * (1.0 - smoothstep(0.5, 0.8, uK));
          vec3 f = texture2D(uFeed, v + vec2(tear * 0.06, 0.0)).rgb; float hot = clamp((f.r - f.g) * 1.5 - 1.2, 0.0, 1.0), l = dot(f, vec3(0.3, 0.6, 0.1)); l = l / (l + 0.55);
          vec3 pic = vec3(0.5, 0.56, 0.55) * l + hot * vec3(1.0); pic = mix(pic, vec3(n * 0.5), 0.12 + 0.75 * (1.0 - smoothstep(0.48, 0.72, uK)));
          // starting up: a bar that fills under a small mark
          float bar = step(abs(v.x - 0.5), 0.16) * step(abs(v.y - 0.4), 0.012), full = step(v.x, 0.34 + 0.32 * smoothstep(0.14, 0.42, uK)); vec2 q = (v - vec2(0.5, 0.56)) * vec2(1.78, 1.0); float ring = smoothstep(0.012, 0.004, abs(length(q) - 0.06)) + smoothstep(0.008, 0.002, min(abs(q.x), abs(q.y))) * step(length(q), 0.045);
          vec3 boot = vec3(0.015, 0.03, 0.032) + vec3(0.35, 0.85, 0.82) * (bar * mix(0.18, 0.9, full) + ring * 0.8);
          vec3 c = mix(boot, pic, live) + texture2D(uText, v).a * live * vec3(0.75, 0.82, 0.8);
          c *= 0.9 + 0.1 * sin(v.y * 216.0 * 3.14159); c *= smoothstep(0.1, 0.16, uK); gl_FragColor = vec4(c, 1.0);
        }` });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(W, H), this.mat); scr.position.z = -0.0025; scr.frustumCulled = false; scr.renderOrder = 6; this.root.add(body, scr); this.root.visible = false; camera.add(this.root);
  }
  private hands(skin: string) {
    if (this.arms.length && this.skin === skin) return; this.skin = skin; for (const a of this.arms) this.root.remove(a); const { right, left } = buildViewArms(0, skin);
    right.scale.setScalar(0.5); right.position.set(W / 2 + 0.062, -0.022, 0.006); right.rotation.set(-0.62, Math.PI + 0.3, 0, 'YXZ');
    left.scale.setScalar(0.5); left.position.set(-W / 2 - 0.062, -0.022, 0.006); left.rotation.set(-0.62, Math.PI - 0.3, 0, 'YXZ'); this.arms = [right, left]; this.root.add(right, left);
  }
  raise(skin: string) { this.hands(skin); this.up = 0; this.down = 0; }
  stow(skin: string) { this.hands(skin); this.up = -1; this.down = STOW; }
  hide() { this.up = -1; this.down = 0; this.root.visible = false; }
  get busy() { return this.up >= 0 || this.down > 0; }
  /** the drone picture is only worth drawing while somebody can see it */
  get live() { return this.up > RAISE * 0.38; }
  /** returns true in the moment the picture fills the view */
  update(dt: number, time: number): boolean {
    this.mat.uniforms.uT.value = time;
    if (this.up >= 0) {
      this.up += dt; const k = this.up / RAISE, a = ease(k / 0.34), z = ease((k - 0.72) / 0.28); this.mat.uniforms.uK.value = k; this.root.visible = true;
      const fill = Math.max(H / 2 / Math.tan(this.camera.fov * Math.PI / 360), W / 2 / Math.tan(this.camera.fov * Math.PI / 360) / this.camera.aspect) * 0.96; // here the screen covers the view exactly
      this.root.position.set(0.05 * (1 - a), (-0.34 * (1 - a) - 0.035) * (1 - z), -0.36 + (0.36 - fill) * z); this.root.rotation.set((-0.95 * (1 - a) - 0.16) * (1 - z), 0.25 * (1 - a), -0.18 * (1 - a) + Math.sin(k * 9) * 0.012 * (1 - z));
      if (k >= 1) { this.hide(); return true; } return false;
    }
    if (this.down > 0) { this.down -= dt; const a = ease(this.down / STOW); this.mat.uniforms.uK.value = 0.12 + 0.3 * a; this.root.visible = true; this.root.position.set(0.05 * (1 - a), -0.34 * (1 - a) - 0.035, -0.36); this.root.rotation.set(-0.95 * (1 - a) - 0.16, 0.25 * (1 - a), -0.18 * (1 - a)); if (this.down <= 0) this.hide(); }
    return false;
  }
  dispose() { this.camera.remove(this.root); this.feed.dispose(); this.mat.dispose(); }
}
