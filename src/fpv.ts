// FPV attack drones (Drone Pilot class, ability X).
//  - Player: flies the drone from its own camera (mouse steers, W faster, S slower), 60-round gun (click), thermal view
//    (world grey, enemy robots glowing white), explodes when it hits anything (or F). The robot stays where it was.
//  - Bot pilots: send a kamikaze drone that homes in on their target; it can be shot down.
import * as THREE from 'three';
import { rimMaterial } from './style3d';
import type { Game, Gadget, Unit } from './game';
import { height, WATER, MAP, rayHitWorld, world } from './terrain';
import { thermalU } from './robot';
import { input } from './input';
import { CUR } from './maps';
import { hideLetters } from './points3d';
import { Tablet } from './tablet';
import { sfx, droneBuzz, panDist, type Buzz } from './audio';

export const FPV_BOOM: Gadget = { id: 'fpv', name: 'FPV DRONE', desc: '', count: 0, speed: 0, grav: 0, radius: 7, dmg: 240, vMul: 2.2 };
const BOT_BOOM: Gadget = { id: 'fpv', name: 'FPV DRONE', desc: '', count: 0, speed: 0, grav: 0, radius: 4.5, dmg: 110, vMul: 1.5 };
export const DRONE_TIME = 40, DRONE_AMMO = 60;
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), td = new THREE.Vector3();
interface Kami { g: THREE.Group; owner: Unit; target: Unit; t: number; hp: number; alive: boolean; pos: THREE.Vector3 }

let kept: Tablet | null = null; // one tablet for all battles: its shaders are compiled behind the loading screen

export class Fpv {
  g: Game;
  drone = { on: false, pos: new THREE.Vector3(), speed: 22, ammo: DRONE_AMMO, t: 0, fireT: 0, mesh: null as THREE.Group | null, hits: 0, yaw0: 0, pitch0: 0 };
  kamis: Kami[] = [];
  tablet: Tablet; private mini = new THREE.PerspectiveCamera(84, 16 / 9, 0.1, 900);
  constructor(g: Game) { this.g = g; this.tablet = kept ??= new Tablet(g.camera); this.tablet.hide(); }
  dispose() { this.tablet.hide(); hideLetters.on = false; this.endDrone(false); this.buzz?.stop(); this.kBuzz?.stop(); this.buzz = this.kBuzz = null; for (const k of this.kamis) this.g.scene.remove(k.g); }

  /** key X: the tablet comes up first; launch() follows when its picture fills the view */
  takeUp(u: Unit) {
    if (this.drone.on || this.after > 0 || this.tablet.up >= 0 || !u.alive || u.vehicle) return false;
    this.tablet.raise(u.model.skin); sfx.tablet(); return true;
  }
  /** small live picture for the tablet, drawn by main.ts before the frame itself */
  drawFeed(r: THREE.WebGLRenderer) {
    if (!this.tablet.live) return; const g = this.g, u = g.player, c = this.mini, vis = u.model.root.visible, V = g.viewGun.visible, k = (this.tablet.up - 0.4) * 1.2, yaw = g.camYaw, cp = Math.max(0.05, g.camPitch);
    c.position.set(u.pos.x + Math.sin(yaw) * 0.8, u.pos.y + 1.4 + Math.min(1.2, k * 2), u.pos.z + Math.cos(yaw) * 0.8); c.lookAt(c.position.x + Math.sin(yaw) * 10, c.position.y + Math.sin(cp) * 10, c.position.z + Math.cos(yaw) * 10); c.updateMatrixWorld();
    this.tablet.root.visible = false; u.model.root.visible = false; g.viewGun.visible = false; const sh = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.tablet.feed); r.clear(); r.render(g.scene, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = sh;
    this.tablet.root.visible = true; u.model.root.visible = vis; g.viewGun.visible = V;
  }
  /** player pilot: take off from just above the robot's head, facing where it looks */
  launch(u: Unit) {
    const g = this.g, d = this.drone;
    if (d.on || !u.alive || u.vehicle) return false;
    d.on = true; d.ammo = DRONE_AMMO; d.t = DRONE_TIME; d.speed = CUR.indoor ? 8 : 16; d.fireT = 0; d.hits = 0; d.yaw0 = g.camYaw; d.pitch0 = g.camPitch;
    d.pos.set(u.pos.x + Math.sin(g.camYaw) * 0.8, u.pos.y + (CUR.indoor ? 1.9 : 2.6), u.pos.z + Math.cos(g.camYaw) * 0.8);
    g.camPitch = CUR.indoor ? 0 : Math.max(0.05, g.camPitch);
    // the camera sits inside the drone: its own body would cover the view, so it is not drawn while you fly it
    document.body.classList.add('thermal'); this.thermal(true);
    g.events.push({ type: 'order', data: 'FPV DRONE ONLINE' }); sfx.dash();
    return true;
  }
  endDrone(boom: boolean) {
    const g = this.g, d = this.drone; if (!d.on) return;
    d.on = false;
    document.body.classList.remove('thermal'); this.thermal(false);
    if (boom) {
      g.explode(tv.copy(d.pos), g.player, FPV_BOOM);
      // stay a moment and watch the blast from a few metres back before returning to your robot
      const cp = Math.cos(g.camPitch);
      this.after = 1.3; this.afterLook.copy(d.pos);
      this.afterPos.set(d.pos.x - Math.sin(g.camYaw) * cp * 7, d.pos.y + 2.5, d.pos.z - Math.cos(g.camYaw) * cp * 7);
      this.afterPos.y = Math.max(this.afterPos.y, height(this.afterPos.x, this.afterPos.z) + 1.6);
    } else this.back();
  }
  /** thermal camera: sees through fog, rain and night (weather-independent), enemies hot white at any range */
  private saved: { near: number; far: number; rain: boolean } | null = null;
  thermal(on: boolean) {
    const fog = this.g.scene.fog as THREE.Fog | null;
    if (on && !this.saved) {
      this.saved = { near: fog?.near ?? 0, far: fog?.far ?? 0, rain: world.rainOn };
      if (fog) { fog.near = 260; fog.far = 1600; } world.rainOn = false; thermalU.value = 1;
    } else if (!on && this.saved) {
      if (fog) { fog.near = this.saved.near; fog.far = this.saved.far; } world.rainOn = this.saved.rain; thermalU.value = 0; this.saved = null;
    }
  }
  /** looping rotor buzz: your own drone loud and centred, the nearest kamikaze drone panned and fading with distance */
  buzz: Buzz | null = null; kBuzz: Buzz | null = null;
  sound() {
    const d = this.drone;
    if (d.on) { this.buzz ??= droneBuzz(); this.buzz?.set(d.speed, 0.42); } else if (this.buzz) { this.buzz.stop(); this.buzz = null; }
    let best: { pan: number; dist: number } | null = null;
    for (const k of this.kamis) if (k.alive) { const pd = panDist(k.pos); if (pd.dist < 70 && (!best || pd.dist < best.dist)) best = pd; }
    if (best) { this.kBuzz ??= droneBuzz(); this.kBuzz?.set(30, 0.3 * (1 - best.dist / 70) ** 1.6, best.pan); } else if (this.kBuzz) { this.kBuzz.stop(); this.kBuzz = null; }
  }
  /** after-blast view running: counts down, then puts the camera back behind your own eyes */
  after = 0; afterPos = new THREE.Vector3(); afterLook = new THREE.Vector3();
  tickAfter(dt: number) { if (this.after <= 0) return false; this.after -= dt; if (this.after <= 0 || !this.g.player.alive) { this.after = 0; this.back(); return false; } return true; }
  back() { const g = this.g, d = this.drone; if (g.player.alive && !g.over) this.tablet.stow(g.player.model.skin); g.camYaw = d.yaw0; g.camPitch = d.pitch0; }

  /** player flying the drone: called instead of on-foot control */
  pilot(dt: number) {
    const g = this.g, d = this.drone, k = input.keys;
    const sens = 0.0022 * g.sensitivity;
    g.camYaw -= input.lookX * sens; g.camPitch -= input.lookY * sens; input.lookX = 0; input.lookY = 0;
    g.camPitch = Math.max(-1.35, Math.min(1.1, g.camPitch));
    // S creeps: slow enough for corridors, doorways and stairs. Indoors everything goes at half speed
    const slow = k.has('KeyS') || k.has('ArrowDown') || input.moveY < -0.3, in2 = CUR.indoor ? 0.5 : 1; let want = 22 * in2; if (k.has('KeyW') || k.has('ArrowUp') || input.moveY > 0.3) want = 34 * in2; if (slow) want = 3;
    d.speed += (want - d.speed) * Math.min(1, dt * (slow ? 5 : 2));
    const cp = Math.cos(g.camPitch); td.set(Math.sin(g.camYaw) * cp, Math.sin(g.camPitch), Math.cos(g.camYaw) * cp);
    // move with collision: anything solid in the way = impact
    const step = d.speed * dt;
    const hitW = rayHitWorld(d.pos, td, step + 0.6);
    const lim = MAP * 0.98;
    d.pos.addScaledVector(td, Math.min(step, Math.max(0, hitW - 0.3)));
    const touch = slow && d.speed < 6 && hitW < step + 0.6; // creeping into a wall only stops it: turn and fly on
    let boom = (hitW < step + 0.6 && !touch) || d.pos.y < Math.max(height(d.pos.x, d.pos.z), WATER) + 0.4 || Math.abs(d.pos.x) > lim || Math.abs(d.pos.z) > lim;
    if (!boom) for (const u of g.units) if (u.alive && !u.isPlayer && !u.vehicle && u.team !== 0 && Math.abs(u.pos.x - d.pos.x) < 1.3 && Math.abs(u.pos.z - d.pos.z) < 1.3 && d.pos.y > u.pos.y - 0.2 && d.pos.y < u.pos.y + 2.4) { boom = true; break; }
    if (!boom) for (const v of g.vehicles) if (v.alive && v.team !== 0 && Math.hypot(v.pos.x - d.pos.x, v.pos.z - d.pos.z) < v.spec.half[2] + 0.6 && d.pos.y < v.pos.y + v.spec.half[1] * 2 + 1) { boom = true; break; }
    if (boom || (input.usePressed && (input.usePressed = false, true))) { this.endDrone(true); return; }
    d.t -= dt; if (d.t <= 0) { this.endDrone(true); return; }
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
    input.jumpPressed = false; input.reloadPressed = false; input.switchPressed = false; input.streakPressed = false; input.slotReq = -1; input.wheel = 0;
  }

  /** bot pilot: kamikaze drone that homes in on the target */
  launchBot(u: Unit, target: Unit) {
    let k = this.kamis.find((q) => !q.alive);
    if (!k) { k = { g: buildFpv(), owner: u, target, t: 0, hp: 0, alive: false, pos: new THREE.Vector3() }; this.kamis.push(k); }
    k.owner = u; k.target = target; k.t = 9; k.hp = 30; k.alive = true; k.pos.set(u.pos.x, u.pos.y + 2.4, u.pos.z);
    k.g.position.copy(k.pos); k.g.scale.setScalar(1.6); this.g.scene.add(k.g);
    if (u.pos.distanceToSquared(this.g.camera.position) < 60 * 60) sfx.dash();
  }
  /** bullets vs kamikaze drones (sphere 0.9 m) */
  rayKami(o: THREE.Vector3, dir: THREE.Vector3, max: number, ignoreTeam: number): { k: Kami | null; t: number } {
    let best: Kami | null = null, bt = max;
    for (const k of this.kamis) {
      if (!k.alive || k.owner.team === ignoreTeam) continue;
      const cx = k.pos.x - o.x, cy = k.pos.y - o.y, cz = k.pos.z - o.z, tc = cx * dir.x + cy * dir.y + cz * dir.z; if (tc < 0 || tc > bt) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tc * tc; if (d2 > 0.81) continue;
      bt = tc - Math.sqrt(0.81 - d2); best = k;
    }
    return { k: best, t: bt };
  }
  hitKami(k: Kami, dmg: number) { k.hp -= dmg; if (k.hp <= 0) this.boomKami(k, false); }
  boomKami(k: Kami, full: boolean) {
    k.alive = false; this.g.scene.remove(k.g);
    if (full) this.g.explode(tv.copy(k.pos), k.owner, BOT_BOOM);
    else { this.g.fx.spark(tv.copy(k.pos), 14, new THREE.Color('#ffb060'), 6); this.g.fx.smoke(tv, 0.8); }
  }

  update(dt: number) {
    const g = this.g;
    if (this.drone.on && (!g.player.alive || g.over)) this.endDrone(false);
    hideLetters.on = this.tablet.busy;
    if (this.tablet.busy) { if (!g.player.alive || g.over || g.player.vehicle) this.tablet.hide(); else if (this.tablet.update(dt, g.time)) this.launch(g.player); }
    this.sound();
    // thermal view: enemy robots glow white
    if (this.drone.on) for (const u of g.units) if (u.alive && u.team !== 0) u.model.uni.uFlash.value = 1;
    for (const k of this.kamis) {
      if (!k.alive) continue;
      k.t -= dt; const T = k.target;
      if (k.t <= 0 || !k.owner.alive && k.t < 7) { this.boomKami(k, true); continue; }
      if (T.alive) tv.set(T.pos.x, T.pos.y + (T.vehicle ? 1.6 : 1.1), T.pos.z).sub(k.pos); else tv.set(0, -1, 0);
      const dist = tv.length(); if (dist < 1.6) { this.boomKami(k, true); continue; }
      tv.multiplyScalar(1 / dist);
      if (dist > 12 && k.pos.y < height(k.pos.x, k.pos.z) + 6) tv.y += 0.5; // climb over the terrain on the way
      tv.normalize();
      const step = 19 * dt, w = rayHitWorld(k.pos, tv, step + 0.4);
      if (w < step + 0.4 || k.pos.y < Math.max(height(k.pos.x, k.pos.z), WATER) + 0.3) {
        if (k.t > 8.2) { k.pos.y += step; k.g.position.copy(k.pos); continue; } // just launched under a tree / roof: climb out first
        this.boomKami(k, true); continue;
      }
      k.pos.addScaledVector(tv, step); k.g.position.copy(k.pos); k.g.rotation.y = Math.atan2(tv.x, tv.z);
      for (const r of k.g.userData.rot) r.rotation.y += dt * 60;
    }
  }
}

function buildFpv() {
  const g = new THREE.Group(); const m = rimMaterial(0.4, { vertexColors: false, color: '#33373a', key: 'fpvd' }); const r: THREE.Object3D[] = [];
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.5), m));
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a3a').multiplyScalar(2) })); lamp.position.set(0, 0, 0.26); g.add(lamp);
  for (const [x, z] of [[0.32, 0.32], [-0.32, 0.32], [0.32, -0.32], [-0.32, -0.32]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.45), m); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.01, 10), new THREE.MeshBasicMaterial({ color: '#aab', transparent: true, opacity: 0.4 })); p.position.set(x, 0.06, z); g.add(p); r.push(p);
  }
  g.userData.rot = r; return g;
}
