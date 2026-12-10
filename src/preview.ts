import * as THREE from 'three';
import { buildGun } from './guns';
import { buildEnv } from './gfx';
import { TEAM_COLORS } from './robot';

/**
 * Live 3D weapon previews for the loadout cards: one small offscreen WebGL renderer draws every visible
 * card's gun (slowly rotating) and copies it into that card's 2D canvas. Runs only while cards are on screen.
 */
export class GunPreview {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 2, 0.1, 20);
  guns = new Map<string, THREE.Group>(); W = 220; H = 110; t = 0; running = false;
  constructor() {
    const cv = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(this.W, this.H, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.environment = buildEnv(this.renderer, '#5f6f9a', '#e8b98a', '#4a4038');
    const key = new THREE.DirectionalLight('#ffd9b0', 2.4); key.position.set(2, 3, 2); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fd8ff', 1.6); rim.position.set(-3, 1, -2); this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight('#9ab0d8', '#3a3430', 0.6));
    this.cam.position.set(0, 0.25, 2.3); this.cam.lookAt(0, 0, 0);
  }
  private gun(id: string) {
    let g = this.guns.get(id);
    if (!g) {
      const inner = buildGun(id, '#8ff8ff', false, TEAM_COLORS[0]);
      const box = new THREE.Box3().setFromObject(inner); const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
      inner.position.sub(c); g = new THREE.Group(); g.add(inner); g.scale.setScalar(Math.min(6, 1.7 / Math.max(s.x, s.y, s.z)));
      this.guns.set(id, g);
    }
    return g;
  }
  /** draw every <canvas data-gun> inside root */
  frame(root: HTMLElement, dt: number) {
    this.t += dt;
    const cvs = root.querySelectorAll<HTMLCanvasElement>('canvas[data-gun]');
    cvs.forEach((cv, i) => {
      const id = cv.dataset.gun!; const g = this.gun(id);
      this.scene.add(g); g.rotation.set(0.12, -Math.PI / 2 + Math.sin(this.t * 0.6 + i) * 0.55 + this.t * 0.0, 0);
      if (cv.closest('.sel')) g.rotation.y = -Math.PI / 2 + this.t * 0.9;
      this.renderer.render(this.scene, this.cam); this.scene.remove(g);
      if (cv.width !== this.W * 2) { cv.width = this.W * 2; cv.height = this.H * 2; }
      const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(this.renderer.domElement, 0, 0, cv.width, cv.height);
    });
  }
}
