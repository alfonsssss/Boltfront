import * as THREE from 'three';
import { height, normalAt, lineOfSight, rayHitWorld, obstacles, POINTS, BASES, MAP, WATER } from './terrain';
import { buildRobot, animateRobot, setGun, RobotModel, TEAM_COLORS } from './robot';
import { FX } from './fx';
import { sfx } from './audio';
import { input } from './input';
import { flowDir, routeCost } from './nav';

export const TEAM_SIZE = 14;
export const START_TICKETS = 220;
const GRAV = 22;
const EYE = 1.75;

export interface Weapon {
  id: string; name: string; desc: string; mag: number; rate: number; dmg: number; pellets: number; reload: number; spread: number;
  range: number; falloff: number; zoomFov: number; recoil: number; head: number;
  botRate: number; botDmg: number; botRange: number; gunLen: number; gunW: number;
}
export const PRIMARIES: Weapon[] = [
  { id: 'rifle', name: 'PULSE RIFLE', desc: 'All-round automatic', mag: 32, rate: 9.5, dmg: 21, pellets: 1, reload: 1.6, spread: 0.012, range: 260, falloff: 90, zoomFov: 48, recoil: 0.35, head: 2, botRate: 7.5, botDmg: 16, botRange: 95, gunLen: 1, gunW: 1 },
  { id: 'smg', name: 'STORM SMG', desc: 'Very fast, short range', mag: 45, rate: 15, dmg: 13, pellets: 1, reload: 1.4, spread: 0.022, range: 200, falloff: 45, zoomFov: 52, recoil: 0.22, head: 1.6, botRate: 12, botDmg: 10, botRange: 60, gunLen: 0.7, gunW: 1.1 },
  { id: 'scatter', name: 'SCATTER CANNON', desc: 'Huge damage up close', mag: 6, rate: 1.4, dmg: 13, pellets: 9, reload: 2.2, spread: 0.065, range: 70, falloff: 18, zoomFov: 56, recoil: 1.2, head: 1.3, botRate: 1.4, botDmg: 55, botRange: 28, gunLen: 0.9, gunW: 1.8 },
  { id: 'rail', name: 'RAIL LANCE', desc: 'Sniper: one hit to the head', mag: 5, rate: 1.1, dmg: 80, pellets: 1, reload: 2.4, spread: 0.002, range: 400, falloff: 999, zoomFov: 20, recoil: 1.5, head: 1.8, botRate: 0.8, botDmg: 45, botRange: 130, gunLen: 1.6, gunW: 0.9 },
];
export interface Gadget { id: string; name: string; desc: string; count: number; speed: number; grav: number; radius: number; dmg: number }
export const GADGETS: Gadget[] = [
  { id: 'rocket', name: 'ROCKET LAUNCHER', desc: '3 straight-flying rockets', count: 3, speed: 70, grav: 2, radius: 6.5, dmg: 130 },
  { id: 'grenade', name: 'ARC GRENADES', desc: '5 thrown grenades', count: 5, speed: 26, grav: 22, radius: 5.5, dmg: 110 },
];
export const RIFLE = PRIMARIES[0];
export const ROCKETS_MAX = 3;

export interface Unit {
  id: number; name: string; team: number; isPlayer: boolean;
  model: RobotModel;
  pos: THREE.Vector3; vy: number; onGround: boolean; vel: THREE.Vector3;
  yaw: number; pitch: number;
  hp: number; alive: boolean; respawnT: number; protectT: number; lastHurt: number;
  weapon: 0 | 1; mag: number; reloadT: number; rockets: number; fireT: number; prim: Weapon; gad: Gadget;
  walk: number; moveAmt: number;
  // ai
  target: Unit | null; thinkT: number; goal: THREE.Vector3; goalPoint: number;
  burst: number; burstPause: number; aimErr: number; strafe: number; strafeT: number; stuckT: number; lastX: number; lastZ: number; detour: number;
  kills: number; deaths: number; caps: number;
}

export interface PointState { owner: number; ctl: number; contested: boolean; present: [number, number] }
export interface Rocket { m: THREE.Mesh; v: THREE.Vector3; team: number; owner: Unit; t: number; gad: Gadget }
export interface FeedItem { killer: string; kTeam: number; victim: string; vTeam: number; rocket: boolean; t: number }

const BOT_NAMES = ['Rivet', 'Sprocket', 'Volt', 'Gasket', 'Torque', 'Piston', 'Ratchet', 'Cog', 'Servo', 'Flux', 'Diode', 'Ferro', 'Static', 'Axle', 'Bolt', 'Coil', 'Dynamo', 'Gauge', 'Hex', 'Joule', 'Kilo', 'Lathe', 'Magneto', 'Nitro', 'Ohm', 'Quark', 'Rotor', 'Shunt', 'Tesla', 'Vector', 'Watt', 'Zinc'];

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpN = new THREE.Vector3();

export class Game {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: FX;
  units: Unit[] = [];
  player!: Unit;
  points: PointState[] = POINTS.map(() => ({ owner: -1, ctl: 0, contested: false, present: [0, 0] }));
  tickets = [START_TICKETS, START_TICKETS];
  rockets: Rocket[] = [];
  feed: FeedItem[] = [];
  bleedT = 0;
  over = false; winner = -1; time = 0;
  killer: Unit | null = null;
  playerSpawnPoint = -1; // -1 = base
  camYaw = 0; camPitch = 0; aimZoom = 0;
  recoil = 0; hitMarker = 0; hurtFlash = 0; hurtDir = 0;
  sensitivity = 1;
  playerPrim: Weapon = RIFLE; playerGad: Gadget = GADGETS[0];
  autopilot = false; // test aid: player robot is driven by the AI
  events: { type: string; data?: any }[] = [];
  rocketGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.6, 6);
  rocketMat = new THREE.MeshBasicMaterial({ color: '#fff0c0' });
  flagMeshes: { flag: THREE.Mesh; ring: THREE.Mesh; pole: THREE.Group }[] = [];
  stats = { kills: 0, deaths: 0, caps: 0, shots: 0, hits: 0 };

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene; this.camera = camera;
    this.fx = new FX(scene);
    this.buildPoints();
    let id = 0, nameI = 0;
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < TEAM_SIZE; i++) {
        const isPlayer = team === 0 && i === 0;
        const u = this.makeUnit(id++, team, isPlayer, isPlayer ? 'YOU' : BOT_NAMES[nameI++ % BOT_NAMES.length]);
        this.units.push(u);
        if (isPlayer) this.player = u;
      }
    }
    // stagger initial spawns so the first wave arrives over a few seconds
    for (const u of this.units) { this.spawn(u, true); if (!u.isPlayer) u.thinkT = Math.random() * 0.5; }
    this.camYaw = this.player.yaw;
  }

  makeUnit(id: number, team: number, isPlayer: boolean, name: string): Unit {
    const model = buildRobot(team);
    this.scene.add(model.root);
    return {
      id, name, team, isPlayer, model,
      pos: new THREE.Vector3(), vy: 0, onGround: true, vel: new THREE.Vector3(),
      yaw: 0, pitch: 0, hp: 100, alive: false, respawnT: 0, protectT: 0, lastHurt: -99,
      weapon: 0, mag: RIFLE.mag, reloadT: 0, rockets: ROCKETS_MAX, prim: RIFLE, gad: GADGETS[0], fireT: 0, walk: 0, moveAmt: 0,
      target: null, thinkT: 0, goal: new THREE.Vector3(), goalPoint: -1,
      burst: 0, burstPause: 0, aimErr: 1, strafe: 1, strafeT: 0, stuckT: 0, lastX: 0, lastZ: 0, detour: 0,
      kills: 0, deaths: 0, caps: 0,
    };
  }

  buildPoints() {
    for (const p of POINTS) {
      const h = height(p.x, p.z);
      const pole = new THREE.Group(); pole.position.set(p.x, h, p.z);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 6), new THREE.MeshLambertMaterial({ color: '#d8d2c4' }));
      mast.position.y = 3.5; mast.castShadow = true; pole.add(mast);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.5, 8), new THREE.MeshLambertMaterial({ color: '#4a4f5a', flatShading: true }));
      base.position.y = 0.25; pole.add(base);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 0.06), new THREE.MeshLambertMaterial({ color: '#e8e2d4' }));
      flag.position.set(1.15, 6.2, 0); pole.add(flag);
      const ring = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.35, p.r, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, h + 0.08, p.z);
      this.scene.add(pole); this.scene.add(ring);
      this.flagMeshes.push({ flag, ring, pole });
    }
  }

  spawnSpots(team: number) {
    const spots: { x: number; z: number; pi: number }[] = [{ ...BASES[team], pi: -1 }];
    this.points.forEach((s, i) => { if (s.owner === team && !s.contested) spots.push({ x: POINTS[i].x, z: POINTS[i].z, pi: i }); });
    return spots;
  }

  spawn(u: Unit, initial = false) {
    let spot: { x: number; z: number; pi: number };
    const spots = this.spawnSpots(u.team);
    if (u.isPlayer) spot = spots.find((s) => s.pi === this.playerSpawnPoint) ?? spots[0];
    else spot = initial || Math.random() < 0.35 ? spots[0] : spots[Math.floor(Math.random() * spots.length)];
    const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 6;
    let x = spot.x + Math.cos(a) * d, z = spot.z + Math.sin(a) * d;
    if (initial) { x = BASES[u.team].x + (Math.random() - 0.5) * 22; z = BASES[u.team].z + (Math.random() - 0.5) * 10; }
    u.pos.set(x, height(x, z), z);
    u.vy = 0; u.vel.set(0, 0, 0);
    u.yaw = Math.atan2(-x, -z); // face map centre
    u.pitch = 0;
    if (u.isPlayer) { u.prim = this.playerPrim; u.gad = this.playerGad; }
    else { const r = Math.random(); u.prim = PRIMARIES[r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.88 ? 2 : 3]; u.gad = GADGETS[0]; }
    u.hp = 100; u.alive = true; u.protectT = 2; u.mag = u.prim.mag; u.reloadT = 0; u.rockets = u.gad.count; u.weapon = 0;
    u.target = null; u.goalPoint = -1; u.aimErr = 1; u.burst = 0;
    if (!u.model.root.parent) { u.model = buildRobot(u.team); this.scene.add(u.model.root); }
    setGun(u.model, u.prim.gunLen, u.prim.gunW);
    u.model.root.visible = !u.isPlayer || true;
    if (u.isPlayer) { this.camYaw = u.yaw; this.camPitch = -0.05; this.killer = null; }
  }

  equipPlayer() {
    const u = this.player; u.prim = this.playerPrim; u.gad = this.playerGad;
    u.mag = u.prim.mag; u.rockets = u.gad.count; u.weapon = 0; u.reloadT = 0;
    setGun(u.model, u.prim.gunLen, u.prim.gunW);
  }

  // ---------- damage ----------
  damage(victim: Unit, dmg: number, attacker: Unit, rocket = false, push?: THREE.Vector3) {
    if (!victim.alive || victim.protectT > 0 || victim.team === attacker.team) return;
    victim.hp -= dmg; victim.lastHurt = this.time;
    if (victim.isPlayer) {
      this.hurtFlash = 1; sfx.hurt();
      const dx = attacker.pos.x - victim.pos.x, dz = attacker.pos.z - victim.pos.z;
      this.hurtDir = Math.atan2(dx, dz) - this.camYaw;
    }
    if (!victim.isPlayer && !victim.target) victim.target = attacker; // react to being shot
    if (victim.hp <= 0) this.kill(victim, attacker, rocket, push);
  }

  kill(victim: Unit, attacker: Unit, rocket: boolean, push?: THREE.Vector3) {
    victim.alive = false; victim.hp = 0; victim.deaths++;
    victim.respawnT = victim.isPlayer ? 4 : 5 + Math.random() * 3;
    attacker.kills++;
    this.tickets[victim.team] = Math.max(0, this.tickets[victim.team] - 1);
    const pv = push ?? tmpV.set(victim.pos.x - attacker.pos.x, 0, victim.pos.z - attacker.pos.z).normalize().multiplyScalar(4);
    this.fx.breakApart(victim.model.parts, victim.vel, pv);
    this.fx.spark(tmpV2.copy(victim.pos).setY(victim.pos.y + 1.2), 25, new THREE.Color(TEAM_COLORS[victim.team]), 9);
    sfx.clang(this.player.pos.distanceTo(victim.pos));
    this.scene.remove(victim.model.root);
    this.feed.unshift({ killer: attacker.name, kTeam: attacker.team, victim: victim.name, vTeam: victim.team, rocket, t: 6 });
    if (this.feed.length > 5) this.feed.pop();
    if (attacker.isPlayer) { this.stats.kills++; sfx.kill(); this.events.push({ type: 'kill', data: victim.name }); }
    if (victim.isPlayer) { this.stats.deaths++; this.killer = attacker; this.events.push({ type: 'died', data: attacker.name }); }
  }

  // ---------- shooting ----------
  /** Ray against units: returns closest unit hit and distance, and whether head. */
  rayUnits(o: THREE.Vector3, d: THREE.Vector3, max: number, ignoreTeam: number) {
    let best: Unit | null = null, bestT = max, head = false;
    for (const u of this.units) {
      if (!u.alive || u.team === ignoreTeam) continue;
      for (const [cy, r, isHead] of [[1.95, 0.32, true], [1.3, 0.5, false], [0.6, 0.38, false]] as const) {
        const cx = u.pos.x - o.x, cyy = u.pos.y + cy - o.y, cz = u.pos.z - o.z;
        const tc = cx * d.x + cyy * d.y + cz * d.z; if (tc < 0) continue;
        const d2 = cx * cx + cyy * cyy + cz * cz - tc * tc; if (d2 > r * r) continue;
        const t = tc - Math.sqrt(r * r - d2);
        if (t < bestT) { bestT = t; best = u; head = isHead; }
      }
    }
    return { unit: best, t: bestT, head };
  }

  muzzlePos(u: Unit, out: THREE.Vector3) {
    u.model.muzzle.getWorldPosition(out);
    return out;
  }

  playerFire() {
    const u = this.player;
    const camDir = tmpN; this.camera.getWorldDirection(camDir);
    if (u.weapon === 1) {
      if (u.rockets <= 0) { u.weapon = 0; return; }
      u.rockets--; u.fireT = u.gad.id === 'grenade' ? 0.7 : 0.9;
      // aim point
      const o = this.camera.position;
      const dist = Math.min(rayHitWorld(o, camDir, 300), this.rayUnits(o, camDir, 300, 0).t);
      const target = tmpV2.copy(o).addScaledVector(camDir, dist);
      const from = this.muzzlePos(u, new THREE.Vector3());
      const dir = target.sub(from).normalize();
      if (u.gad.id === 'grenade') { dir.copy(camDir); dir.y += 0.22; dir.normalize(); }
      this.launchRocket(u, from, dir);
      this.recoil = 1; if (u.gad.id === 'grenade') sfx.click(); else sfx.rocket();
      if (u.rockets <= 0) setTimeout(() => { if (this.player.weapon === 1) this.player.weapon = 0; }, 600);
      return;
    }
    if (u.mag <= 0) { this.startReload(u); return; }
    const w = u.prim;
    u.mag--; u.fireT = 1 / w.rate; this.stats.shots++;
    const moving = u.moveAmt > 0.2 ? 1 : 0;
    const aimK = this.aimZoom > 0.5 ? (w.id === 'rail' ? 0 : w.id === 'scatter' ? 0.75 : 0.35) : (w.id === 'rail' ? 6 : 1);
    const spread = w.spread * aimK * (1 + moving * 1.2 + (u.onGround ? 0 : 2)) + this.recoil * 0.01 * (w.id === 'scatter' ? 0 : 1);
    const o = this.camera.position.clone();
    const from = this.muzzlePos(u, new THREE.Vector3());
    let anyHit = false, head = false;
    const dmgTo = new Map<Unit, number>();
    for (let k = 0; k < w.pellets; k++) {
      const d = camDir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread)).normalize();
      const wt = rayHitWorld(o, d, w.range);
      const hit = this.rayUnits(o, d, w.range, 0);
      let end: THREE.Vector3;
      if (hit.unit && hit.t < wt) {
        end = o.clone().addScaledVector(d, hit.t);
        const fall = hit.t > w.falloff ? Math.max(0.3, 1 - (hit.t - w.falloff) / (w.falloff * 1.5)) : 1;
        dmgTo.set(hit.unit, (dmgTo.get(hit.unit) || 0) + w.dmg * (hit.head ? w.head : 1) * fall);
        this.fx.spark(end, 6, new THREE.Color('#fff2a8'), 5);
        anyHit = true; head = head || hit.head;
      } else {
        end = o.clone().addScaledVector(d, Math.min(wt, w.range));
        if (wt < w.range) this.fx.spark(end, 3, new THREE.Color('#e0b080'), 3);
      }
      if (k < 4 || w.pellets === 1) this.fx.tracer(from, end, 0);
    }
    for (const [unit, dmg] of dmgTo) this.damage(unit, dmg, u, false, camDir.clone().multiplyScalar(w.pellets > 1 ? 9 : 5));
    if (anyHit) { this.hitMarker = head ? 2 : 1; this.stats.hits++; sfx.hit(); }
    this.fx.flash(from);
    this.recoil = Math.min(1.6, this.recoil + w.recoil);
    this.camPitch += 0.004 * (w.recoil / 0.35); this.camYaw += (Math.random() - 0.5) * 0.003;
    sfx.shoot(0);
    if (u.mag <= 0) this.startReload(u);
  }

  startReload(u: Unit) { if (u.reloadT > 0 || u.mag === u.prim.mag) return; u.reloadT = u.prim.reload; if (u.isPlayer) sfx.reload(); }

  launchRocket(u: Unit, from: THREE.Vector3, dir: THREE.Vector3) {
    const m = new THREE.Mesh(this.rocketGeo, this.rocketMat);
    m.position.copy(from); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    this.scene.add(m);
    this.rockets.push({ m, v: dir.clone().multiplyScalar(u.gad.speed), team: u.team, owner: u, t: 4, gad: u.gad });
  }

  explode(p: THREE.Vector3, owner: Unit, gad: Gadget = GADGETS[0]) {
    const R = gad.radius;
    this.fx.explosion(p, 4);
    sfx.boom(this.player.pos.distanceTo(p));
    for (const u of this.units) {
      if (!u.alive) continue;
      const d = tmpV.copy(u.pos).setY(u.pos.y + 1).distanceTo(p);
      if (d < R) {
        const push = tmpV2.copy(u.pos).sub(p).setY(0).normalize().multiplyScalar(10).setY(6);
        if (u.team !== owner.team) this.damage(u, gad.dmg * (1 - d / R) + 25, owner, true, push.clone());
        if (u.alive) { u.vy = Math.max(u.vy, 5 * (1 - d / R)); u.onGround = false; }
      }
    }
  }

  botFire(u: Unit, t: Unit) {
    const w = u.prim;
    u.fireT = 1 / w.botRate;
    const from = this.muzzlePos(u, new THREE.Vector3());
    const tp = tmpV.copy(t.pos).setY(t.pos.y + 1.25);
    const dist = from.distanceTo(tp);
    // hit chance from distance, aim settle, target motion
    const tMove = t.vel.length() > 2 ? 1 : 0;
    let chance = (0.85 - dist / (w.botRange * 1.8)) * (1 - u.aimErr * 0.6) * (tMove ? 0.8 : 1);
    if (dist > w.botRange * 1.4) chance *= 0.3;
    if (t.isPlayer && !this.autopilot) chance *= 0.7; // the player is the hero: bots are a bit worse at hitting them
    chance = Math.max(0.04, chance);
    const hit = Math.random() < chance;
    let end: THREE.Vector3;
    if (hit) end = tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.5));
    else {
      const miss = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.3) * 0.6, (Math.random() - 0.5)).normalize().multiplyScalar(0.8 + Math.random() * 2.5);
      end = tp.clone().add(miss);
      // extend past the target
      end.sub(from).multiplyScalar(1.4).add(from);
      const dir = end.clone().sub(from); const len = dir.length(); dir.normalize();
      const wt = rayHitWorld(from, dir, len);
      end = from.clone().addScaledVector(dir, wt);
      if (wt < len) this.fx.spark(end, 3, new THREE.Color('#e0b080'), 3);
    }
    this.fx.tracer(from, end, u.team);
    this.fx.flash(from);
    const pd = this.player.alive ? this.player.pos.distanceTo(u.pos) : 60;
    if (pd < 90 && Math.random() < 0.6) sfx.shoot(pd);
    if (hit) { this.damage(t, w.botDmg * (t.isPlayer && !this.autopilot ? 0.62 : 1), u); if (t.alive) this.fx.spark(end, 4, new THREE.Color('#fff2a8'), 4); }
    u.mag--; if (u.mag <= 0) { u.reloadT = w.reload + 0.4; }
  }

  // ---------- movement ----------
  moveUnit(u: Unit, wishX: number, wishZ: number, speed: number, dt: number, jump: boolean) {
    const n = normalAt(u.pos.x, u.pos.z, tmpN);
    // uphill on steep ground is slow, cliffs block
    let sx = wishX * speed, sz = wishZ * speed;
    const up = -(n.x * wishX + n.z * wishZ); // >0 means going uphill
    if (up > 0) { const k = Math.max(0, 1 - Math.max(0, up - 0.25) * 2.2); sx *= k; sz *= k; }
    const acc = u.onGround ? 14 : 3;
    u.vel.x += (sx - u.vel.x) * Math.min(1, acc * dt);
    u.vel.z += (sz - u.vel.z) * Math.min(1, acc * dt);
    if (jump && u.onGround) { u.vy = 7.5; u.onGround = false; }
    let nx = u.pos.x + u.vel.x * dt, nz = u.pos.z + u.vel.z * dt;
    // obstacles (push out of cylinders when below their top)
    for (const o of obstacles) {
      const dx = nx - o.x, dz = nz - o.z; const rr = o.r + 0.45;
      if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && u.pos.y < o.top - 0.3) { const d = Math.sqrt(d2) || 0.01; nx = o.x + dx / d * rr; nz = o.z + dz / d * rr; }
    }
    // world bounds and water
    const lim = MAP * 0.95;
    nx = Math.max(-lim, Math.min(lim, nx)); nz = Math.max(-lim, Math.min(lim, nz));
    if (height(nx, nz) < WATER + 0.6) { nx = u.pos.x; nz = u.pos.z; u.vel.x *= -0.2; u.vel.z *= -0.2; }
    u.pos.x = nx; u.pos.z = nz;
    const g = height(nx, nz);
    u.vy -= GRAV * dt; u.pos.y += u.vy * dt;
    if (u.pos.y <= g) { u.pos.y = g; u.vy = 0; u.onGround = true; }
    else if (u.onGround && u.pos.y - g < 0.6 && u.vy <= 0) { u.pos.y = g; u.vy = 0; } // stick to slopes going down
    else u.onGround = false;
  }

  // ---------- AI ----------
  pickGoal(u: Unit) {
    const own = u.team;
    let best = -1, bestScore = -1e9;
    POINTS.forEach((p, i) => {
      const s = this.points[i];
      const d = routeCost(i, u.pos.x, u.pos.z);
      let score = -d * 0.02 + Math.random() * 1.6;
      if (s.owner !== own) score += 2.2;
      if (s.contested) score += 1.0;
      if (s.owner === own && !s.contested) score -= 1.2;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    u.goalPoint = best;
    const p = POINTS[best];
    const a = Math.random() * Math.PI * 2, r = Math.random() * p.r * 0.7;
    u.goal.set(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
  }

  findTarget(u: Unit) {
    let best: Unit | null = null, bd = 95;
    const ex = u.pos.x, ey = u.pos.y + EYE, ez = u.pos.z;
    // facing check: bots see mostly forward, but hear close enemies
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    for (const e of this.units) {
      if (!e.alive || e.team === u.team) continue;
      const dx = e.pos.x - ex, dz = e.pos.z - ez; const d = Math.hypot(dx, dz);
      if (d > bd) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot < -0.1 && d > 18) continue;
      if (!lineOfSight(ex, ey, ez, e.pos.x, e.pos.y + 1.4, e.pos.z)) continue;
      best = e; bd = d;
    }
    return best;
  }

  updateBot(u: Unit, dt: number) {
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.3 + Math.random() * 0.2;
      if (u.target && (!u.target.alive || u.target.pos.distanceTo(u.pos) > 90 || !lineOfSight(u.pos.x, u.pos.y + EYE, u.pos.z, u.target.pos.x, u.target.pos.y + 1.4, u.target.pos.z))) u.target = null;
      const nt = this.findTarget(u);
      if (nt && nt !== u.target) { u.target = nt; u.aimErr = 1; }
      if (u.goalPoint < 0 || this.points[u.goalPoint].owner === u.team && !this.points[u.goalPoint].contested && Math.random() < 0.25) this.pickGoal(u);
      // stuck detection
      const moved = Math.hypot(u.pos.x - u.lastX, u.pos.z - u.lastZ);
      if (moved < 0.3 && !u.target) { u.stuckT += 0.4; if (u.stuckT > 1.2) { u.detour = (Math.random() < 0.5 ? -1 : 1) * 1.3; u.stuckT = 0; if (u.onGround) u.vy = 7; } }
      else u.stuckT = 0;
      u.lastX = u.pos.x; u.lastZ = u.pos.z;
    }
    if (u.goalPoint < 0) this.pickGoal(u);
    let wishX = 0, wishZ = 0, speed = 6.4;
    const dxg = u.goal.x - u.pos.x, dzg = u.goal.z - u.pos.z; const dg = Math.hypot(dxg, dzg);
    if (u.target) {
      const t = u.target;
      const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      u.yaw = turn(u.yaw, want, dt * 7);
      u.pitch = Math.atan2(t.pos.y - u.pos.y, d);
      u.aimErr = Math.max(0, u.aimErr - dt * 1.2);
      // strafe sideways while fighting, sometimes push forward
      u.strafeT -= dt; if (u.strafeT <= 0) { u.strafeT = 0.6 + Math.random() * 1.2; u.strafe = Math.random() < 0.5 ? -1 : 1; if (Math.random() < 0.25) u.strafe = 0; }
      const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
      wishX = fz * u.strafe; wishZ = -fx * u.strafe;
      if (d > Math.min(35, u.prim.botRange * 0.6)) { wishX += fx * 0.8; wishZ += fz * 0.8; }
      speed = 4.2;
      // shooting
      u.fireT -= dt;
      if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; }
      else if (Math.abs(angDiff(u.yaw, want)) < 0.25) {
        if (u.burstPause > 0) u.burstPause -= dt;
        else if (u.fireT <= 0) {
          this.botFire(u, t);
          if (++u.burst >= 3 + Math.floor(Math.random() * 4)) { u.burst = 0; u.burstPause = 0.35 + Math.random() * 0.7; }
        }
      }
    } else {
      if (dg > 1.5) {
        let dirX = dxg / dg, dirZ = dzg / dg;
        const pt = POINTS[u.goalPoint];
        if (Math.hypot(pt.x - u.pos.x, pt.z - u.pos.z) > pt.r + 2) {
          const f = flowDir(u.goalPoint, u.pos.x, u.pos.z);
          if (f) { dirX = f[0]; dirZ = f[1]; }
        }
        // avoid obstacles ahead
        for (const o of obstacles) {
          const ox = o.x - u.pos.x, oz = o.z - u.pos.z; const od = Math.hypot(ox, oz);
          if (od > o.r + 3) continue;
          const ahead = ox * dirX + oz * dirZ; if (ahead < 0) continue;
          const side = ox * dirZ - oz * dirX; // >0 obstacle on the left
          const k = (o.r + 2.5 - od) / 2.5;
          if (k > 0) { dirX += dirZ * Math.sign(side || 1) * k * 1.5; dirZ -= dirX * Math.sign(side || 1) * k * 1.5; }
        }
        if (u.detour) { const ddx = dirX, ddz = dirZ; dirX = ddx + ddz * u.detour; dirZ = ddz - ddx * u.detour; u.detour *= Math.pow(0.4, dt); if (Math.abs(u.detour) < 0.05) u.detour = 0; }
        const l = Math.hypot(dirX, dirZ) || 1; wishX = dirX / l; wishZ = dirZ / l;
        u.yaw = turn(u.yaw, Math.atan2(wishX, wishZ), dt * 5);
        u.pitch *= 0.9;
        speed = dg > 30 ? 7.6 : 6.2; // sprint when far
      } else if (Math.random() < dt * 0.5) {
        const p = POINTS[u.goalPoint]; const a = Math.random() * Math.PI * 2, r = Math.random() * p.r * 0.8;
        u.goal.set(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
      }
      if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; } else if (u.mag < u.prim.mag * 0.5) u.reloadT = u.prim.reload;
    }
    this.moveUnit(u, wishX, wishZ, speed, dt, false);
  }

  updatePlayer(u: Unit, dt: number) {
    const sens = 0.0022 * this.sensitivity * (this.aimZoom > 0.5 ? (u.prim.id === 'rail' ? 0.3 : 0.6) : 1);
    this.camYaw -= input.lookX * sens; this.camPitch -= input.lookY * sens;
    input.lookX = 0; input.lookY = 0;
    this.camPitch = Math.max(-1.2, Math.min(1.0, this.camPitch));
    u.yaw = this.camYaw; u.pitch = this.camPitch;
    let mx = input.moveX, my = input.moveY;
    const k = input.keys;
    if (k.has('KeyW') || k.has('KeyZ') || k.has('ArrowUp')) my += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    const wishX = fx * my - fz * mx, wishZ = fz * my + fx * mx;
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight') || input.sprintTouch) && my > 0.3 && !input.fire;
    const speed = (sprint ? 10.5 : 7) * (this.aimZoom > 0.5 ? 0.6 : 1);
    this.moveUnit(u, wishX, wishZ, speed, dt, input.jumpPressed);
    input.jumpPressed = false;
    u.moveAmt = Math.min(1, Math.hypot(u.vel.x, u.vel.z) / 7);
    // weapons
    if (input.switchPressed) { input.switchPressed = false; if (u.weapon === 0 && u.rockets > 0) u.weapon = 1; else u.weapon = 0; sfx.click(); }
    if (input.wheel) { if (u.rockets > 0) u.weapon = u.weapon === 0 ? 1 : 0; input.wheel = 0; }
    if (input.reloadPressed) { input.reloadPressed = false; if (u.weapon === 0) this.startReload(u); }
    u.fireT -= dt;
    if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; }
    else if (input.fire && u.fireT <= 0 && !sprint) this.playerFire();
    this.aimZoom += ((input.aim || input.qAim ? 1 : 0) - this.aimZoom) * Math.min(1, dt * 12);
    // regen after 5 s without damage
    if (this.time - u.lastHurt > 5 && u.hp < 100) u.hp = Math.min(100, u.hp + 18 * dt);
  }

  // ---------- capture points ----------
  updatePoints(dt: number) {
    for (let i = 0; i < POINTS.length; i++) {
      const p = POINTS[i], s = this.points[i];
      const n: [number, number] = [0, 0];
      for (const u of this.units) if (u.alive && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < p.r) n[u.team]++;
      s.present = n;
      s.contested = n[0] > 0 && n[1] > 0;
      const prevOwner = s.owner;
      if (!s.contested && (n[0] || n[1])) {
        const team = n[0] ? 0 : 1, sign = team === 0 ? 1 : -1;
        const rate = 0.16 * Math.min(3, 1 + (n[team] - 1) * 0.5);
        s.ctl = Math.max(-1, Math.min(1, s.ctl + sign * rate * dt));
        if (s.owner !== -1 && s.owner !== team && (team === 0 ? s.ctl >= 0 : s.ctl <= 0)) s.owner = -1;
        if (s.ctl >= 1) s.owner = 0; if (s.ctl <= -1) s.owner = 1;
      }
      if (s.owner !== prevOwner) {
        if (s.owner >= 0) {
          for (const u of this.units) if (u.alive && u.team === s.owner && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < p.r) { u.caps++; if (u.isPlayer) this.stats.caps++; }
          this.events.push({ type: 'captured', data: { point: p.name, team: s.owner } });
          sfx.capture(s.owner === 0);
        } else this.events.push({ type: 'neutral', data: { point: p.name, team: prevOwner } });
      }
      // visuals
      const fm = this.flagMeshes[i];
      const col = new THREE.Color(s.owner === 0 ? TEAM_COLORS[0] : s.owner === 1 ? TEAM_COLORS[1] : '#e8e2d4');
      (fm.flag.material as THREE.MeshLambertMaterial).color.copy(col);
      fm.flag.position.y = 1.4 + Math.abs(s.ctl) * 4.8;
      fm.flag.rotation.y = Math.sin(this.time * 2 + i) * 0.15;
      (fm.ring.material as THREE.MeshBasicMaterial).color.copy(col);
    }
    // ticket bleed: holding more points drains the other team
    this.bleedT += dt;
    if (this.bleedT >= 5) {
      this.bleedT = 0;
      const own = [0, 0]; this.points.forEach((s) => { if (s.owner >= 0) own[s.owner]++; });
      if (own[0] > own[1]) this.tickets[1] = Math.max(0, this.tickets[1] - (own[0] - own[1]));
      if (own[1] > own[0]) this.tickets[0] = Math.max(0, this.tickets[0] - (own[1] - own[0]));
    }
  }

  update(dt: number) {
    if (this.over) { this.fx.update(dt); return; }
    this.time += dt;
    for (const u of this.units) {
      if (!u.alive) {
        if (!u.isPlayer || this.autopilot) { u.respawnT -= dt; if (u.respawnT <= 0) this.spawn(u); }
        else u.respawnT -= dt;
        continue;
      }
      u.protectT -= dt;
      const px = u.pos.x, pz = u.pos.z;
      if (u.isPlayer && !this.autopilot) this.updatePlayer(u, dt); else this.updateBot(u, dt);
      if (!u.isPlayer) u.moveAmt = Math.min(1, Math.hypot(u.pos.x - px, u.pos.z - pz) / dt / 7);
      u.walk += Math.hypot(u.pos.x - px, u.pos.z - pz) * 1.5;
      const m = u.model;
      m.root.position.copy(u.pos);
      m.root.rotation.y = u.yaw;
      animateRobot(m, u.walk, u.onGround ? u.moveAmt : 0.2, u.pitch);
    }
    // rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t -= dt;
      r.v.y -= r.gad.grav * dt;
      const step = r.v.length() * dt; const dir = tmpV.copy(r.v).normalize();
      const wt = rayHitWorld(r.m.position, dir, step);
      const hu = this.rayUnits(r.m.position, dir, step, r.team);
      if (wt < step || hu.unit || r.t <= 0) {
        const t = hu.unit ? Math.min(hu.t, wt) : wt;
        const p = r.m.position.clone().addScaledVector(dir, Math.min(t, step));
        this.explode(p, r.owner, r.gad);
        this.scene.remove(r.m); this.rockets.splice(i, 1); continue;
      }
      r.m.position.addScaledVector(dir, step);
      r.m.quaternion.setFromUnitVectors(tmpV2.set(0, 1, 0), dir);
      if (Math.random() < 0.6) this.fx.smoke(r.m.position.clone(), 0.25);
    }
    this.updatePoints(dt);
    for (const f of this.feed) f.t -= dt;
    this.feed = this.feed.filter((f) => f.t > 0);
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 5);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2);
    this.fx.update(dt);
    if (this.tickets[0] <= 0 || this.tickets[1] <= 0) {
      this.over = true; this.winner = this.tickets[0] > 0 ? 0 : 1;
      this.events.push({ type: 'over', data: this.winner });
    }
  }

  updateCamera(dt: number) {
    const u = this.player;
    let target: THREE.Vector3;
    if (u.alive) target = tmpV.copy(u.pos).setY(u.pos.y + 1.85);
    else if (this.killer && this.killer.alive) {
      // look at whoever got you
      target = tmpV.copy(u.pos).setY(u.pos.y + 1.5);
      const k = this.killer.pos; const want = Math.atan2(k.x - u.pos.x, k.z - u.pos.z);
      this.camYaw = turn(this.camYaw, want, dt * 3); this.camPitch += (-0.15 - this.camPitch) * dt * 3;
    } else target = tmpV.copy(u.pos).setY(u.pos.y + 1.5);
    const z = this.aimZoom;
    const back = u.alive ? 4.6 - z * 2.3 : 7, side = 1.35 - z * 0.4, up = 0.45 - z * 0.15;
    const cy = Math.cos(this.camPitch), sy = Math.sin(this.camPitch);
    const fx = Math.sin(this.camYaw) * cy, fz = Math.cos(this.camYaw) * cy;
    const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw);
    const cam = this.camera.position;
    cam.set(target.x - fx * back + rx * side, target.y + up - sy * back, target.z - fz * back + rz * side);
    const g = height(cam.x, cam.z) + 0.4;
    if (cam.y < g) cam.y = g;
    this.camera.lookAt(cam.x + fx * 10, cam.y + sy * 10, cam.z + fz * 10);
    const fov = 70 - z * (70 - (u.weapon === 0 ? u.prim.zoomFov : 50));
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // hide own robot when the camera is inside it
    u.model.root.visible = u.alive;
  }
}

export function angDiff(a: number, b: number) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function turn(a: number, b: number, max: number) { const d = angDiff(a, b); return a + Math.max(-max, Math.min(max, d)); }
