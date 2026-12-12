// Background chaos (visual + sound only, no gameplay effect): jets streaking over the island, artillery flashes on the far
// beaches with the boom arriving later (speed of sound), and extra smoke columns on the horizon.
import * as THREE from 'three';
import type { FX } from './fx';
import { buildJet } from './streaks';
import { sfx } from './audio';

const FAR = [[-330, -250], [300, 280], [-380, 120], [360, -140], [40, -390], [-60, 400]];
const tv = new THREE.Vector3();
interface Jet { g: THREE.Group; on: boolean; p: THREE.Vector3; v: THREE.Vector3; sound: boolean }
interface Flash { m: THREE.Mesh; t: number; on: boolean }
interface Boom { t: number; p: THREE.Vector3 }

export class Chaos {
  root = new THREE.Group(); jets: Jet[] = []; flashes: Flash[] = []; booms: Boom[] = [];
  jetT = 12; artT = 3; smokeT = 0; reduceMotion = false;
  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    for (let i = 0; i < 2; i++) { const g = buildJet(); g.scale.setScalar(1.3); g.visible = false; this.root.add(g); this.jets.push({ g, on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), sound: false }); }
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc070').multiplyScalar(3), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    const fg = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(fg, fm.clone()); m.visible = false; this.root.add(m); this.flashes.push({ m, t: 0, on: false }); }
    for (let i = 0; i < 8; i++) this.booms.push({ t: -1, p: new THREE.Vector3() });
  }
  dispose() { this.root.parent?.remove(this.root); }

  update(dt: number, fx: FX, cam: THREE.Vector3) {
    // jets: a pair crosses the sky every 25-45 s
    this.jetT -= dt;
    if (this.jetT <= 0) {
      this.jetT = 25 + Math.random() * 20;
      const a = Math.random() * Math.PI * 2, dir = tv.set(Math.cos(a), 0, Math.sin(a));
      this.jets.forEach((j, k) => {
        j.on = true; j.sound = false; j.g.visible = true;
        j.p.set(-dir.x * 520 + dir.z * k * 18, 95 + k * 6, -dir.z * 520 - dir.x * k * 18).addScaledVector(dir, -k * 25);
        j.v.copy(dir).multiplyScalar(120);
        j.g.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
      });
    }
    for (const j of this.jets) {
      if (!j.on) continue;
      j.p.addScaledVector(j.v, dt); j.g.position.copy(j.p);
      const d = j.p.distanceTo(cam);
      if (!j.sound && d < 260) { j.sound = true; sfx.jet(Math.max(0, d - 60), j.p); }
      if (Math.abs(j.p.x) > 560 || Math.abs(j.p.z) > 560) { j.on = false; j.g.visible = false; }
    }
    // artillery on the far beaches: flash now, boom later
    this.artT -= dt;
    if (this.artT <= 0) {
      this.artT = 1.5 + Math.random() * 4;
      const s = FAR[Math.floor(Math.random() * FAR.length)];
      const f = this.flashes.find((q) => !q.on);
      if (f) {
        f.on = true; f.t = 0; f.m.visible = true; f.m.position.set(s[0] + (Math.random() - 0.5) * 40, 2, s[1] + (Math.random() - 0.5) * 40);
        fx.distantSmoke(tv.copy(f.m.position).setY(3));
        const b = this.booms.find((q) => q.t < 0); if (b) { b.p.copy(f.m.position); b.t = f.m.position.distanceTo(cam) / 340; }
      }
    }
    for (const f of this.flashes) {
      if (!f.on) continue;
      f.t += dt; const k = f.t / 0.35;
      if (k >= 1) { f.on = false; f.m.visible = false; continue; }
      f.m.scale.setScalar(4 + k * 10); (f.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (this.reduceMotion ? 0.4 : 0.9);
    }
    for (const b of this.booms) if (b.t >= 0) { b.t -= dt; if (b.t < 0) sfx.thunder(0.12); }
    // extra smoke columns over the far beaches
    this.smokeT -= dt;
    if (this.smokeT <= 0) { this.smokeT = 0.9; for (const s of [FAR[0], FAR[3]]) fx.distantSmoke(tv.set(s[0] + (Math.random() - 0.5) * 6, 4, s[1] + (Math.random() - 0.5) * 6)); }
  }
}
