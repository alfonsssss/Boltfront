import * as THREE from 'three';
import { buildGun } from './guns';
import { buildEnv } from './gfx';
import { TEAM_COLORS, buildRobot, animateRobot, setGun, setKitLook, attachSoldiers, RobotModel } from './robot';

/**
 * Live 3D weapon previews for the loadout cards: one small offscreen WebGL renderer draws every visible
 * card's gun (slowly rotating) and copies it into that card's 2D canvas. Runs only while cards are on screen.
 */
export class GunPreview {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 2, 0.1, 20);
  guns = new Map<string, THREE.Group>(); W = 300; H = 150; t = 0; running = false;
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
  /** draw every <canvas data-gun> inside root (cards inside a .sel element, and data-spin="1" canvases, turn slowly) */
  frame(root: HTMLElement, dt: number) {
    this.t += dt;
    const cvs = root.querySelectorAll<HTMLCanvasElement>('canvas[data-gun]');
    // only the selected card turns; the rest are drawn once (a few new ones per frame so opening the menu never stalls)
    let fresh = 0;
    cvs.forEach((cv, i) => {
      const id = cv.dataset.gun!, sel = cv.dataset.spin === '1' || !!cv.closest('.sel');
      if (!sel && cv.dataset.drawn === id) return;
      if (!sel && ++fresh > 3) return;
      const g = this.gun(id);
      this.scene.add(g); g.rotation.set(0.12, -Math.PI / 2 + Math.sin(i * 1.7) * 0.4, 0);
      if (sel) g.rotation.y = -Math.PI / 2 + this.t * 0.9;
      cv.dataset.drawn = sel ? '' : id;
      this.renderer.render(this.scene, this.cam); this.scene.remove(g);
      if (cv.width !== this.W * 2) { cv.width = this.W * 2; cv.height = this.H * 2; }
      const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(this.renderer.domElement, 0, 0, cv.width, cv.height);
    });
  }
}

/**
 * Garage / MVP close-up: one small renderer draws a slowly turning robot on a lit platform into any
 * <canvas data-robot> (data-team, data-gun, data-player, data-close="1" for a head-and-shoulders shot;
 * player soldiers also take data-skin and data-kit for the class gear).
 */
export class RobotPreview {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 0.8, 0.1, 40);
  bots = new Map<string, RobotModel>(); W = 320; H = 400; t = 0; disc: THREE.Mesh; ring: THREE.Mesh;
  constructor() {
    const cv = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.renderer.setSize(this.W, this.H, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.environment = buildEnv(this.renderer, '#5f6f9a', '#e8b98a', '#4a4038');
    const key = new THREE.DirectionalLight('#ffd9b0', 2.8); key.position.set(2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(512, 512);
    const sc = key.shadow.camera as THREE.OrthographicCamera; sc.left = -2; sc.right = 2; sc.top = 3; sc.bottom = -1; sc.updateProjectionMatrix(); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fd8ff', 2.2); rim.position.set(-3, 2.5, -2.5); this.scene.add(rim);
    const fill = new THREE.DirectionalLight('#ffb070', 0.7); fill.position.set(-2, 1, 3); this.scene.add(fill);
    this.scene.add(new THREE.HemisphereLight('#9ab0d8', '#3a3430', 0.55));
    this.disc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.16, 48), new THREE.MeshStandardMaterial({ color: '#2b3036', metalness: 0.7, roughness: 0.35 }));
    this.disc.position.y = -0.08; this.disc.receiveShadow = true; this.scene.add(this.disc);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.025, 6, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAM_COLORS[0]).multiplyScalar(2) }));
    this.ring.rotation.x = Math.PI / 2; this.ring.position.y = 0.01; this.scene.add(this.ring); attachSoldiers(this.scene, 4, true);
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
      const m = this.bot(team, isPlayer, cv.dataset.gun ?? (cv.dataset.robot === 'player' ? playerGun : 'rifle'), cv.dataset.skin, cv.dataset.kit);
      this.scene.add(m.root); m.root.position.set(0, 0, 0); m.root.rotation.y = close ? 0.5 + Math.sin(this.t * 0.5) * 0.35 : this.t * 0.45 + 0.6;
      m.kick = 0; m.stagger = 0; m.reload = -1; m.sprint = 0; m.footL = m.footR = 0; m.uni.uFlash.value = 0;
      animateRobot(m, 0, 0, close ? 0.05 : 0, this.t);
      (this.ring.material as THREE.MeshBasicMaterial).color.set(TEAM_COLORS[team]).multiplyScalar(2);
      if (close) { this.cam.fov = 30; this.cam.position.set(0.2, 1.5, 3.1); this.cam.lookAt(0, 1.35, 0); }
      else { this.cam.fov = 30; this.cam.position.set(0, 1.25, 4.6); this.cam.lookAt(0, 0.93, 0); }
      this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix();
      this.renderer.render(this.scene, this.cam); this.scene.remove(m.root);
      if (cv.width !== this.W * 2) { cv.width = this.W * 2; cv.height = this.H * 2; }
      const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(this.renderer.domElement, 0, 0, cv.width, cv.height);
    });
  }
}
