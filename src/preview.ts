import * as THREE from 'three';
import { buildGun, gunReady, loadGun } from './guns';
import { buildEnv } from './gfx';
import { hookShadowPass } from './kit';
import { TEAM_COLORS, buildRobot, animateRobot, setGun, setKitLook, attachSoldiers, RobotModel } from './robot';

/**
 * Live 3D weapon previews for the loadout cards: one small offscreen WebGL renderer draws every visible
 * card's gun (slowly rotating) and copies it into that card's 2D canvas. Runs only while cards are on screen.
 */
export class GunPreview {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 2, 0.1, 20);
  guns = new Map<string, THREE.Group>(); W = 300; H = 150; t = 0; running = false; private asked = new Set<string>(); private failed = new Set<string>();
  constructor() {
    const cv = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(this.W, this.H, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.environment = buildEnv(this.renderer, '#5f6f9a', '#e8b98a', '#4a4038');
    const key = new THREE.DirectionalLight('#ffe6c8', 4.2); key.position.set(2, 3, 2); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fd8ff', 1.6); rim.position.set(-3, 1, -2); this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight('#c8d4e8', '#5a5044', 1.6));
    this.cam.position.set(0, 0.22, 2.02); this.cam.lookAt(0, 0, 0);
  }
  private gun(id: string) {
    let g = this.guns.get(id);
    if (!g) {
      const inner = buildGun(id, '#8ff8ff', false, TEAM_COLORS[0]);
      const box = new THREE.Box3().setFromObject(inner); const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
      inner.position.sub(c); g = new THREE.Group(); g.add(inner); g.scale.setScalar(Math.min(6, 1.7 / Math.max(s.x, s.z), 0.8 / s.y));
      this.guns.set(id, g);
    }
    return g;
  }
  /** draw every <canvas data-gun> inside root (cards inside a .sel element, and data-spin="1" canvases, turn slowly) */
  frame(root: HTMLElement, dt: number) {
    this.t += dt;
    const cvs = root.querySelectorAll<HTMLCanvasElement>('canvas[data-gun]');
    // only the selected card turns; the rest are drawn once (a few new ones per frame so opening the menu never stalls)
    let fresh = 0;
    cvs.forEach((cv, i) => {
      const id = cv.dataset.gun!, sel = cv.dataset.spin === '1' || !!cv.closest('.sel');
      if (!sel && cv.dataset.drawn === id) return;
      const base = id.split('|')[0]; if (!gunReady(base) && !this.failed.has(base)) { if (!this.asked.has(base)) { this.asked.add(base); void loadGun(base).then(() => { if (!gunReady(base)) this.failed.add(base); }); } return; } // drawn when its model has arrived
      if (!sel && ++fresh > 3) return;
      const g = this.gun(id);
      this.scene.add(g); g.rotation.set(0.12, -Math.PI / 2 + 0.22, 0);
      if (cv.dataset.spin === '1') g.rotation.y = -Math.PI / 2 + this.t * 0.9; else if (sel) g.rotation.y = -Math.PI / 2 + Math.sin(this.t * 1.1) * 0.5;
      cv.dataset.drawn = sel ? '' : id;
      this.renderer.render(this.scene, this.cam); this.scene.remove(g);
      if (cv.width !== this.W * 2) { cv.width = this.W * 2; cv.height = this.H * 2; }
      const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(this.renderer.domElement, 0, 0, cv.width, cv.height);
    });
  }
}

/**
 * Garage / MVP close-up: one small renderer draws a slowly turning soldier into any
 * <canvas data-robot> (data-team, data-gun, data-player, data-close="1" for a head-and-shoulders shot;
 * player soldiers also take data-skin and data-kit for the class gear).
 */
export class RobotPreview {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 0.8, 0.1, 40);
  bots = new Map<string, RobotModel>(); W = 420; H = 480; t = 0;
  constructor() {
    const cv = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.renderer.setSize(this.W, this.H, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.environment = buildEnv(this.renderer, '#5f6f9a', '#e8b98a', '#4a4038');
    const key = new THREE.DirectionalLight('#ffdcb4', 3.4); key.position.set(1.1, 4.6, 2.6); key.castShadow = true; key.shadow.mapSize.set(512, 512);
    const sc = key.shadow.camera as THREE.OrthographicCamera; sc.left = -2; sc.right = 2; sc.top = 3; sc.bottom = -1; sc.updateProjectionMatrix(); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fd8ff', 2.2); rim.position.set(-3, 2.5, -2.5); this.scene.add(rim);
    const fill = new THREE.DirectionalLight('#ffe6cc', 2.3); fill.position.set(-1.8, 1.3, 4); this.scene.add(fill);
    this.scene.add(new THREE.HemisphereLight('#b4c6e6', '#6a5c4c', 1.5));
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.ShadowMaterial({ opacity: 0.5 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor); // only the shadow
    hookShadowPass(this.scene, key); attachSoldiers(this.scene, 4, true);
  }
  /** drop cached player robots that follow the current skin (after a skin change) */
  clear() { for (const k of [...this.bots.keys()]) { const [, pl, sk] = k.split(':'); if (pl === 'true' && !sk) this.bots.delete(k); } }
  /** one cached model per team / skin / class look, so two previews side by side never rebuild each other's body */
  private bot(team: number, isPlayer: boolean, gun: string, skin?: string, kit?: string) {
    const k = `${team}:${isPlayer}:${isPlayer ? skin ?? '' : ''}:${kit ?? ''}`; let m = this.bots.get(k);
    if (!m) {
      m = buildRobot(team, isPlayer, isPlayer ? skin : undefined); if (kit) setKitLook(m, kit, true);
      this.bots.set(k, m);
    }
    setGun(m, gun); return m;
  }
  frame(root: HTMLElement, dt: number, playerGun: string) {
    this.t += dt;
    root.querySelectorAll<HTMLCanvasElement>('canvas[data-robot]').forEach((cv) => {
      const team = +(cv.dataset.team ?? 0), isPlayer = cv.dataset.player !== '0', close = cv.dataset.close === '1';
      const m = this.bot(team, isPlayer, cv.dataset.gun ?? (cv.dataset.robot === 'player' ? playerGun : 'm4'), cv.dataset.skin, cv.dataset.kit);
      this.scene.add(m.root); m.root.position.set(0, 0, 0); m.root.rotation.y = close ? 0.5 + Math.sin(this.t * 0.5) * 0.35 : -0.55 + Math.sin(this.t * 0.4) * 0.45;
      m.kick = 0; m.stagger = 0; m.reload = -1; m.sprint = 0; m.footL = m.footR = 0; m.uni.uFlash.value = 0;
      animateRobot(m, 0, 0, close ? 0.05 : 0, this.t);
      if (close) { this.cam.fov = 30; this.cam.position.set(0.2, 1.5, 3.1); this.cam.lookAt(0, 1.35, 0); }
      else { this.cam.fov = 30; this.cam.position.set(0, 1.25, 4.6); this.cam.lookAt(0, 0.93, 0); }
      this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix();
      this.renderer.render(this.scene, this.cam); this.scene.remove(m.root);
      if (cv.width !== this.W * 2) { cv.width = this.W * 2; cv.height = this.H * 2; }
      const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(this.renderer.domElement, 0, 0, cv.width, cv.height);
    });
  }
}
