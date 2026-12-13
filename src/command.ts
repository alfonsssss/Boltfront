// Command center at the player's HQ: walk up and press F to open the command map. From there the player can
//  - give the whole team an order: ATTACK a point or HOLD (defend) a point, or hand control back to the AI (AUTO);
//  - launch an FPV attack drone: flown from the drone's own camera (mouse steers, W faster, S slower), 60-round
//    gun (click), thermal view (world grey, enemy robots glowing white), explodes when it hits anything (or F).
import * as THREE from 'three';
import type { Game, Gadget, Unit } from './game';
import { BASES, POINTS, height, WATER, MAP, obstacles, rayHitWorld, type Obstacle } from './terrain';
import { input } from './input';
import { sfx } from './audio';

export const FPV_BOOM: Gadget = { id: 'fpv', name: 'FPV DRONE', desc: '', count: 0, speed: 0, grav: 0, radius: 7, dmg: 240, vMul: 2.2 };
export const DRONE_CD = 45, DRONE_TIME = 40, DRONE_AMMO = 60;
export type TeamOrder = { pt: number; kind: 'attack' | 'hold' } | null;
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), td = new THREE.Vector3();

export class Command {
  g: Game; root = new THREE.Group(); pos = new THREE.Vector3(); obs: Obstacle;
  order: TeamOrder = null; orderT = 0;
  droneCd = 0; screen: THREE.MeshBasicMaterial;
  drone = { on: false, pos: new THREE.Vector3(), speed: 22, ammo: DRONE_AMMO, t: 0, fireT: 0, mesh: null as THREE.Group | null, hits: 0 };
  constructor(g: Game) {
    this.g = g;
    const x = BASES[0].x - 14, z = BASES[0].z - 5, y = height(x, z);
    this.pos.set(x, y, z); this.root.position.copy(this.pos); this.root.rotation.y = Math.PI / 2;
    const dark = new THREE.MeshStandardMaterial({ color: '#2b333d', roughness: 0.8, metalness: 0.3 });
    const body = new THREE.MeshStandardMaterial({ color: '#56707a', roughness: 0.7, metalness: 0.2 });
    const teal = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3fe0d0').multiplyScalar(1.6) });
    this.screen = new THREE.MeshBasicMaterial({ color: new THREE.Color('#58c8ff').multiplyScalar(1.4) });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; this.root.add(m); return m; };
    add(new THREE.BoxGeometry(6, 2.6, 4), body, 0, 1.3, 0);            // bunker
    add(new THREE.BoxGeometry(6.4, 0.3, 4.4), dark, 0, 2.75, 0);       // roof slab
    add(new THREE.BoxGeometry(2.2, 1.2, 0.2), this.screen, 0, 1.6, 2.05); // big map screen on the front
    add(new THREE.BoxGeometry(0.15, 0.15, 3.6), teal, 3.05, 2.2, 0);   // light strip
    add(new THREE.CylinderGeometry(0.06, 0.09, 4.5, 6), dark, -2.2, 5.1, -1.2); // antenna mast
    add(new THREE.SphereGeometry(0.18, 8, 6), teal, -2.2, 7.4, -1.2);
    const dish = add(new THREE.CylinderGeometry(0.9, 0.2, 0.3, 12, 1, true), dark, 1.6, 3.4, -0.8); dish.rotation.x = -0.7;
    add(new THREE.CylinderGeometry(0.7, 0.8, 0.9, 10), dark, 0, 0.45, 3.2); // holo table in front
    const holo = add(new THREE.CylinderGeometry(0.65, 0.65, 0.05, 16), teal, 0, 0.93, 3.2); holo.castShadow = false;
    g.scene.add(this.root);
    this.obs = { x, z, r: 3.2, top: y + 2.9 }; obstacles.push(this.obs);
  }
  dispose() { this.g.scene.remove(this.root); const k = obstacles.indexOf(this.obs); if (k >= 0) obstacles.splice(k, 1); this.endDrone(false); }

  /** the player stands at the holo table */
  near(u: Unit) { return u.alive && !u.vehicle && Math.hypot(u.pos.x - (this.pos.x + 3.2), u.pos.z - this.pos.z) < 3.4; }

  setOrder(o: TeamOrder) {
    const g = this.g; this.order = o; this.orderT = 0;
    g.tactics.t[0] = 0; // replan now
    if (o) g.radio(0, o.kind === 'attack' ? `Command: all units attack ${POINTS[o.pt].name}!` : `Command: hold ${POINTS[o.pt].name}, dig in!`);
    else g.radio(0, 'Command: squads, use your own judgement.');
    sfx.ready();
  }

  launch() {
    const g = this.g, d = this.drone;
    if (d.on || this.droneCd > 0 || !g.player.alive || g.player.vehicle) return false;
    d.on = true; d.ammo = DRONE_AMMO; d.t = DRONE_TIME; d.speed = 20; d.fireT = 0; d.hits = 0;
    d.pos.set(this.pos.x, this.pos.y + 4.5, this.pos.z);
    g.camYaw = Math.atan2(-this.pos.x, -this.pos.z); g.camPitch = 0.08; // nose toward the island centre
    if (!d.mesh) d.mesh = buildFpv();
    g.scene.add(d.mesh); d.mesh.position.copy(d.pos);
    g.player.protectT = Math.max(g.player.protectT, 0.5);
    document.body.classList.add('thermal');
    g.events.push({ type: 'order', data: 'FPV DRONE ONLINE' }); sfx.dash();
    return true;
  }
  endDrone(boom: boolean) {
    const g = this.g, d = this.drone; if (!d.on) return;
    d.on = false; this.droneCd = DRONE_CD;
    if (d.mesh) g.scene.remove(d.mesh);
    document.body.classList.remove('thermal');
    if (boom) g.explode(tv.copy(d.pos), g.player, FPV_BOOM);
    // back behind your own eyes at the command center
    g.camYaw = Math.atan2(-this.pos.x, -this.pos.z); g.camPitch = 0;
  }

  /** player flying the drone: called instead of on-foot control */
  pilot(dt: number) {
    const g = this.g, d = this.drone, k = input.keys;
    const sens = 0.0022 * g.sensitivity;
    g.camYaw -= input.lookX * sens; g.camPitch -= input.lookY * sens; input.lookX = 0; input.lookY = 0;
    g.camPitch = Math.max(-1.35, Math.min(1.1, g.camPitch));
    let want = 22; if (k.has('KeyW') || k.has('ArrowUp') || input.moveY > 0.3) want = 34; if (k.has('KeyS') || k.has('ArrowDown') || input.moveY < -0.3) want = 9;
    d.speed += (want - d.speed) * Math.min(1, dt * 2);
    const cp = Math.cos(g.camPitch); td.set(Math.sin(g.camYaw) * cp, Math.sin(g.camPitch), Math.cos(g.camYaw) * cp);
    // move with collision: anything solid in the way = impact
    const step = d.speed * dt;
    const hitW = rayHitWorld(d.pos, td, step + 0.6);
    const lim = MAP * 0.98;
    d.pos.addScaledVector(td, Math.min(step, Math.max(0, hitW - 0.3)));
    let boom = hitW < step + 0.6 || d.pos.y < Math.max(height(d.pos.x, d.pos.z), WATER) + 0.4 || Math.abs(d.pos.x) > lim || Math.abs(d.pos.z) > lim;
    if (!boom) for (const u of g.units) if (u.alive && !u.isPlayer && !u.vehicle && u.team !== 0 && Math.abs(u.pos.x - d.pos.x) < 1.3 && Math.abs(u.pos.z - d.pos.z) < 1.3 && d.pos.y > u.pos.y - 0.2 && d.pos.y < u.pos.y + 2.4) { boom = true; break; }
    if (!boom) for (const v of g.vehicles) if (v.alive && v.team !== 0 && Math.hypot(v.pos.x - d.pos.x, v.pos.z - d.pos.z) < v.spec.half[2] + 0.6 && d.pos.y < v.pos.y + v.spec.half[1] * 2 + 1) { boom = true; break; }
    if (boom || (input.usePressed && (input.usePressed = false, true))) { this.endDrone(true); return; }
    d.t -= dt; if (d.t <= 0) { this.endDrone(true); return; }
    if (d.mesh) { d.mesh.position.copy(d.pos); d.mesh.rotation.set(0, g.camYaw, 0); for (const r of d.mesh.userData.rot) r.rotation.y += dt * 60; }
    // 60-round gun under the nose
    d.fireT -= dt;
    if (input.fire && d.fireT <= 0) {
      if (d.ammo <= 0) { if (d.fireT < -0.4) { sfx.dry(); d.fireT = 0.4; } }
      else {
        d.ammo--; d.fireT = 0.09;
        const from = tv.copy(d.pos).addScaledVector(td, 0.6); from.y -= 0.25;
        const dir = tv2.copy(td); dir.x += (Math.random() - 0.5) * 0.02; dir.y += (Math.random() - 0.5) * 0.02; dir.z += (Math.random() - 0.5) * 0.02; dir.normalize();
        const wt = rayHitWorld(from, dir, 160), hit = g.rayTargets(from, dir, Math.min(160, wt), 0);
        const t = Math.min(wt, hit.t), end = from.clone().addScaledVector(dir, t);
        g.fx.tracer(from, end, 0, 'smg'); g.fx.flash(from, 'smg', dir, true);
        if (hit.unit && hit.t < wt) { g.damage(hit.unit, hit.head ? 36 : 22, g.player); g.hitMarker = 1; d.hits++; }
        else if (hit.veh && hit.t < wt) { g.damageVehicle(hit.veh, 22, g.player, false); }
        else if (t < 160) g.fx.impact(end, 'ground');
        sfx.shoot(0, 'smg', from);
      }
    }
    if (input.abilPressed) input.abilPressed = false;
    input.jumpPressed = false; input.reloadPressed = false; input.switchPressed = false; input.streakPressed = false;
  }

  update(dt: number) {
    this.droneCd = Math.max(0, this.droneCd - dt);
    if (this.order) { this.orderT += dt; const s = this.g.points[this.order.pt]; if (this.order.kind === 'attack' && s.owner === 0 && !s.contested && this.orderT > 10) this.setOrder({ pt: this.order.pt, kind: 'hold' }); }
    this.screen.color.setHSL(0.55, 1, 0.55 + Math.sin(this.g.time * 3) * 0.08).multiplyScalar(1.4);
    if (this.drone.on && (!this.g.player.alive || this.g.over)) this.endDrone(false);
    // thermal view: enemy robots glow white
    if (this.drone.on) for (const u of this.g.units) if (u.alive && u.team !== 0) u.model.uni.uFlash.value = 1;
  }
}

function buildFpv() {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: '#30383f', roughness: 0.6 }); const r: THREE.Object3D[] = [];
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.5), m));
  for (const [x, z] of [[0.32, 0.32], [-0.32, 0.32], [0.32, -0.32], [-0.32, -0.32]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.45), m); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.01, 10), new THREE.MeshBasicMaterial({ color: '#aab', transparent: true, opacity: 0.4 })); p.position.set(x, 0.06, z); g.add(p); r.push(p);
  }
  g.userData.rot = r; return g;
}
