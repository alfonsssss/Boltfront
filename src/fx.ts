import * as THREE from 'three';
import { height } from './terrain';

// Pooled visual effects: tracers, muzzle flashes, sparks, debris, explosions.
export class FX {
  scene: THREE.Scene;
  tracers: { line: THREE.Mesh; from: THREE.Vector3; dir: THREE.Vector3; len: number; d: number; seg: number }[] = [];
  flashes: { m: THREE.Mesh; t: number }[] = [];
  sparks: THREE.Points; sparkPos: Float32Array; sparkVel: Float32Array; sparkLife: Float32Array; sparkCol: Float32Array; sparkIdx = 0;
  debris: { m: THREE.Mesh; v: THREE.Vector3; av: THREE.Vector3; t: number }[] = [];
  booms: { m: THREE.Mesh; t: number; r: number }[] = [];
  smokes: { m: THREE.Mesh; v: THREE.Vector3; t: number; life: number }[] = [];
  tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
  tracerMat = [new THREE.MeshBasicMaterial({ color: new THREE.Color('#b5fbff').multiplyScalar(4) }), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd27a').multiplyScalar(4) })];
  flashGeo = new THREE.OctahedronGeometry(0.22, 0);
  flashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3c4').multiplyScalar(6) });
  boomGeo = new THREE.IcosahedronGeometry(1, 1);
  smokeGeo = new THREE.DodecahedronGeometry(1, 0);
  smokeMat = new THREE.MeshLambertMaterial({ color: '#9a8478', transparent: true, opacity: 0.5, flatShading: true });

  light = new THREE.PointLight('#ffa64d', 0, 26, 1.6); lightT = 0;
  constructor(scene: THREE.Scene) {
    this.scene = scene;
    scene.add(this.light);
    const N = 600;
    this.sparkPos = new Float32Array(N * 3); this.sparkVel = new Float32Array(N * 3); this.sparkLife = new Float32Array(N); this.sparkCol = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, sizeAttenuation: true, color: new THREE.Color(2.5, 2.5, 2.5) }));
    this.sparks.frustumCulled = false;
    for (let i = 0; i < N; i++) this.sparkPos[i * 3 + 1] = -999;
    scene.add(this.sparks);
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, team: number) {
    const len = from.distanceTo(to); if (len < 0.5) return;
    const m = new THREE.Mesh(this.tracerGeo, this.tracerMat[team]);
    const dir = to.clone().sub(from).normalize();
    const seg = Math.min(len, 4.5);
    m.scale.set(1, 1, seg); m.position.copy(from).addScaledVector(dir, seg / 2); m.lookAt(to);
    this.scene.add(m); this.tracers.push({ line: m, from: from.clone(), dir, len, d: 0, seg });
  }
  flash(p: THREE.Vector3) {
    const m = new THREE.Mesh(this.flashGeo, this.flashMat); m.position.copy(p); m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.scale.setScalar(0.8 + Math.random() * 0.6); this.scene.add(m); this.flashes.push({ m, t: 0.05 });
  }
  spark(p: THREE.Vector3, n: number, color: THREE.Color, speed = 6) {
    for (let k = 0; k < n; k++) {
      const i = this.sparkIdx = (this.sparkIdx + 1) % this.sparkLife.length;
      this.sparkPos[i * 3] = p.x; this.sparkPos[i * 3 + 1] = p.y; this.sparkPos[i * 3 + 2] = p.z;
      this.sparkVel[i * 3] = (Math.random() - 0.5) * speed; this.sparkVel[i * 3 + 1] = Math.random() * speed * 0.8; this.sparkVel[i * 3 + 2] = (Math.random() - 0.5) * speed;
      this.sparkLife[i] = 0.3 + Math.random() * 0.4;
      this.sparkCol[i * 3] = color.r; this.sparkCol[i * 3 + 1] = color.g; this.sparkCol[i * 3 + 2] = color.b;
    }
  }
  breakApart(parts: THREE.Mesh[], vel: THREE.Vector3, push: THREE.Vector3) {
    for (const p of parts) {
      p.updateWorldMatrix(true, false);
      const m = new THREE.Mesh(p.geometry, p.material as THREE.Material);
      p.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = true; this.scene.add(m);
      const v = vel.clone().add(push).add(new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 5, (Math.random() - 0.5) * 5));
      this.debris.push({ m, v, av: new THREE.Vector3(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5), t: 6 + Math.random() * 2 });
    }
    if (this.debris.length > 500) for (const d of this.debris.splice(0, this.debris.length - 500)) this.scene.remove(d.m);
  }
  explosion(p: THREE.Vector3, r: number) {
    const m = new THREE.Mesh(this.boomGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a3c').multiplyScalar(2.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(p); this.scene.add(m); this.booms.push({ m, t: 0, r });
    this.light.position.copy(p).y += 1.5; this.light.intensity = 60 * r; this.lightT = 0.35;
    this.spark(p, 40, new THREE.Color('#ffcf6a'), 16);
    for (let i = 0; i < 6; i++) this.smoke(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * r, Math.random() * r * 0.5, (Math.random() - 0.5) * r)), 0.8 + Math.random() * 0.6);
  }
  smoke(p: THREE.Vector3, s: number) {
    const m = new THREE.Mesh(this.smokeGeo, this.smokeMat.clone()); m.position.copy(p); m.scale.setScalar(s);
    this.scene.add(m); this.smokes.push({ m, v: new THREE.Vector3((Math.random() - 0.5), 1.5 + Math.random(), (Math.random() - 0.5)), t: 0, life: 1.6 + Math.random() });
  }

  update(dt: number) {
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity *= Math.max(0, 1 - dt * 9); if (this.lightT <= 0) this.light.intensity = 0; }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]; t.d += dt * 320;
      if (t.d >= t.len) { this.scene.remove(t.line); this.tracers.splice(i, 1); continue; }
      const head = Math.min(t.len, t.d + t.seg), tail = t.d;
      t.line.scale.z = head - tail; t.line.position.copy(t.from).addScaledVector(t.dir, (head + tail) / 2);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.t -= dt; if (f.t <= 0) { this.scene.remove(f.m); this.flashes.splice(i, 1); } }
    const L = this.sparkLife;
    for (let i = 0; i < L.length; i++) {
      if (L[i] <= 0) continue;
      L[i] -= dt;
      if (L[i] <= 0) { this.sparkPos[i * 3 + 1] = -999; continue; }
      this.sparkVel[i * 3 + 1] -= 18 * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt; this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt; this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
    }
    (this.sparks.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparks.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.t -= dt;
      if (d.t <= 0) { this.scene.remove(d.m); this.debris.splice(i, 1); continue; }
      const g = height(d.m.position.x, d.m.position.z) + 0.1;
      if (d.m.position.y > g || d.v.y > 0) {
        d.v.y -= 20 * dt; d.m.position.addScaledVector(d.v, dt);
        d.m.rotation.x += d.av.x * dt; d.m.rotation.y += d.av.y * dt; d.m.rotation.z += d.av.z * dt;
        if (d.m.position.y < g) { d.m.position.y = g; d.v.y = Math.abs(d.v.y) * 0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.av.multiplyScalar(0.5); if (d.v.y < 1) d.v.y = 0; }
      }
      if (d.t < 1) d.m.position.y -= dt * 0.4; // sink away
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i]; b.t += dt;
      const k = b.t / 0.5; b.m.scale.setScalar(b.r * (0.25 + Math.sqrt(k) * 0.65));
      (b.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - k) * (1 - k));
      if (k >= 1) { this.scene.remove(b.m); (b.m.material as THREE.Material).dispose(); this.booms.splice(i, 1); }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i]; s.t += dt;
      s.m.position.addScaledVector(s.v, dt); s.m.scale.multiplyScalar(1 + dt * 0.6);
      (s.m.material as THREE.MeshLambertMaterial).opacity = 0.6 * (1 - s.t / s.life);
      if (s.t >= s.life) { this.scene.remove(s.m); (s.m.material as THREE.Material).dispose(); this.smokes.splice(i, 1); }
    }
  }
}
