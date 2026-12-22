import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { height, normalAt, lineOfSight, rayHitWorld, obstacles, POINTS, BASES, MAP, WATER, world, floorAt, pointY, lavaTide, lavaLevel, setLava, onIce, goThrough } from './terrain';
import { CUR, waveFlag } from './maps';
import { floorMat } from './surface';
import { BODY_H, ceilingAt, fits, near, pushOut, STEP_UP } from './solids';
import { animateGun, gunReady, loadGun } from './guns';
import { rimMaterial } from './style3d';
import { buildRobot, animateRobot, setGun, setRobotFade, setRobotDamaged, strideOf, setXray, RobotModel, TEAM_COLORS, setHitFrom, startDeath, resetSoldier, updateDying, buildViewArms } from './robot';
import { buildGun } from './guns';
import { buildPointVisuals, updatePointVis, PointVis } from './points3d';
import { FX, FlashKind } from './fx';
import { sfx } from './audio';
import { input } from './input';
import { flowDir, routeCost, findPath, clearWalk, standNear } from './nav';
import { Kits, KitId, KITS, attachKit, maxHp } from './kits';
import { Streaks, StreakId, STREAKS } from './streaks';
import { Waves } from './waves';
import { Moments } from './moments';
import { ArmsRace, RACE_SIZE } from './race';
import { Mission } from './mission';
import { Chaos } from './chaos';
import { Tactics } from './tactics';
import { Fpv } from './fpv';
import { Helis } from './heli';
import { Jets } from './jets';
import { Boats, driveBoat, seaSpotNear } from './boats';
/** FRONTLINE: points are fought over one at a time in this order (team 0's side first) */
export const FL_CHAIN = [1, 0, 2, 4, 3];
import { Vehicle, VSPECS, VKind, buildVehicle, driveVehicle, aimTurret, rayVehicle , isAir } from './vehicles';

import { PRIMARIES, SECONDARIES, GADGETS, NADE, RIFLE, kindOf, gk, spare, fxKind, aimSpread, hipSpread, botGun, primById, SHELL, type Weapon, type Gadget } from './arms';
import { Gear } from './gear';
export * from './arms';

export type GameMode = 'conquest' | 'frontline' | 'waves' | 'arms' | 'mission';
export interface BattleOpts { teamSize: number; tickets: number; difficulty: 0 | 1 | 2; vehicles: boolean; long: boolean; mode?: GameMode }
export const DEFAULT_OPTS: BattleOpts = { teamSize: 16, tickets: 230, difficulty: 1, vehicles: true, long: false };
/** match timing (seconds): FINAL BATTLE starts at `final`, the battle ends at `cap` (most tickets wins) */
/** tickets per second lost when 1 point behind / per point when 2+ behind */
export const BLEED = [0.06, 0.08];
/** FRONTLINE time cap (s): more tickets wins */
export const FL_CAP = 420;
export const MATCH = { short: { final: 240, cap: 360 }, long: { final: 540, cap: 720 } };
export interface SpawnOpt { key: number; x: number; z: number; yaw: number; label: string; ok: boolean; why: string; squad: boolean; veh?: Vehicle }
/** what the player can start in, in the order of the buttons */
const RIDES: [VKind, string][] = [['jet', 'Jet'], ['heli', 'Gunship'], ['tank', 'Tank'], ['buggy', 'Buggy'], ['boat', 'Boat']];
// how much easier enemies go on the player: chance to hit, damage per hit, blast damage (and the most one blast can take)
// (team: how well enemies hit the rest of the player's team; this is what decides who wins, the others decide how often the player falls)
const DIFF = [{ chance: 0.42, dmg: 0.3, blast: 0.35, cap: 45, team: 0.8 }, { chance: 0.55, dmg: 0.4, blast: 0.5, cap: 60, team: 1 }, { chance: 0.85, dmg: 0.7, blast: 0.85, cap: 999, team: 1.1 }];
export type SquadOrder = 'follow' | 'attack' | 'hold';
/** metres of route left to the first flag when a battle starts */
const START_RUN = 62;
/** seconds the camera shows who got you */
const KILLCAM = 2.4;
const GRAV = 22;
const EYE = 1.75;

export const MULTI = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'WIPEOUT'];
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], cap1 = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
const classHeavy = (u: Unit) => { const k = kindOf(u.prim); return k === 'lmg' || k === 'scatter' ? 1.4 : k === 'smg' || k === 'rail' ? 0.7 : 1; };
export const ROCKETS_MAX = 3;

export interface Unit {
  id: number; name: string; team: number; isPlayer: boolean;
  model: RobotModel;
  pos: THREE.Vector3; vy: number; onGround: boolean; vel: THREE.Vector3;
  yaw: number; pitch: number;
  hp: number; alive: boolean; respawnT: number; protectT: number; lastHurt: number;
  weapon: 0 | 1; mag: number; reloadT: number; rockets: number; fireT: number; prim: Weapon; gad: Gadget;
  walk: number; moveAmt: number;
  crouch: number; lane: number; path: [number, number][] | null; navT: number; navX: number; navZ: number; noPath?: boolean;
  // ai
  target: Unit | null; thinkT: number; goal: THREE.Vector3; goalPoint: number;
  burst: number; burstPause: number; aimErr: number; strafe: number; strafeT: number; stuckT: number; lastX: number; lastZ: number; detour: number;
  kills: number; deaths: number; caps: number;
  vehicle: Vehicle | null; claim: Vehicle | null; claimT?: number; revT: number; vStuck: number; squad: boolean;
  // cover / flank / grenade AI, assist tracking
  cover: { x: number; z: number; px: number; pz: number; low: boolean } | null; coverT: number; coverCheck: number; peek: boolean; peekT: number; peeks: number; peekMax: number; coverAt: number; blind: boolean;
  flank: number; nades: number; nadeCd: number; tool?: string; toolN?: number; toolT?: number; playerHitT: number; supplyT: number;
  // fronts: 0 = primary front, 1 = secondary, 2 = defend; bots move in groups behind a leader
  role: number; grp: number; lead: Unit | null; ordV: number; wpOn: boolean;
  // class + ability state
  task?: THREE.Vector3 | null; kit: KitId; abilCd: number; jetT: number; jetLand: boolean; fuel: number; jetOn: boolean; jetHold: number; jetRest: number; shieldT: number; shieldHp: number; markT: number; repairing: number; ks: number; empT: number;
  wave?: boolean; etype?: 'n' | 'scrap' | 'shield'; spd?: number; hpMax?: number; bonusHp?: number; cdMul?: number; dmgMul?: number;
}

export interface PointState { owner: number; ctl: number; contested: boolean; present: [number, number] }
export interface Rocket { lock?: Vehicle | null; m: THREE.Mesh; v: THREE.Vector3; team: number; owner: Unit; t: number; gad: Gadget }
export interface FeedItem { killer: string; kTeam: number; victim: string; vTeam: number; rocket: boolean; t: number; w: string; me: boolean }

const BOT_NAMES = ['Viking', 'Hawk', 'Ghost', 'Raven', 'Maverick', 'Atlas', 'Falcon', 'Nomad', 'Striker', 'Ranger', 'Wolf', 'Cobra', 'Saber', 'Titan', 'Bishop', 'Drake', 'Hunter', 'Reaper', 'Badger', 'Condor', 'Forge', 'Gunner', 'Havoc', 'Jaguar', 'Kodiak', 'Lancer', 'Onyx', 'Phantom', 'Quarry', 'Rook', 'Sentry', 'Vandal'];

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpN = new THREE.Vector3();

/** Bullets through walls: `keep` is what is left of the damage behind a wall when the muzzle is right at it, `deep` how thick a wall (m) the gun gets through,
 *  `reach` the distance to the wall (m) at which half the power is gone. A pistol has to be close to the wall, a sniper rifle goes through from across the map. */
const PIERCE: Record<string, { keep: number; deep: number; reach: number }> = {
  rail: { keep: 1, deep: 0.95, reach: 260 }, dmr: { keep: 0.95, deep: 0.75, reach: 120 }, lmg: { keep: 0.9, deep: 0.65, reach: 60 }, rifle: { keep: 0.88, deep: 0.6, reach: 50 }, carbine: { keep: 0.85, deep: 0.6, reach: 60 },
  smg: { keep: 0.75, deep: 0.45, reach: 18 }, pistol: { keep: 0.72, deep: 0.42, reach: 13 }, scatter: { keep: 0.6, deep: 0.35, reach: 8 },
};
/** power left at a wall this far from the muzzle: 1 at the barrel, 1/2 at `reach`, then falling fast */
const wallPower = (reach: number, dist: number) => 1 / (1 + (dist / reach) ** 1.6);
export class Game {
  static PRIMS = PRIMARIES; static GADS = GADGETS;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: FX;
  units: Unit[] = [];
  player!: Unit;
  points: PointState[] = POINTS.map(() => ({ owner: -1, ctl: 0, contested: false, present: [0, 0] }));
  tickets = [220, 220];
  opts: BattleOpts;
  squad: Unit[] = []; squadOrder: SquadOrder = 'follow'; squadPoint = -1; squadHold = new THREE.Vector3();
  rockets: Rocket[] = [];
  feed: FeedItem[] = [];
  bleedT = 0; bleedAcc = [0, 0];
  over = false; winner = -1; time = 0;
  killer: Unit | null = null;
  playerSpawnPoint = -1; // -1 = base
  camYaw = 0; camPitch = 0; aimZoom = 0;
  kickP = 0; kickY = 0; bloomV = 0; crouchOn = false; braced = false; gunLow = 0; burstLeft = 0; trigHeld = false; viewKick = 0; kickSide = 0; viewGunId = '';
  heat = 0; shotN = 0; swayX = 0; swayY = 0; sprinting = false; sprintA = 0; viewGunGrp: THREE.Group | null = null; dmgNumbers = true;
  multi = 0; private multiT = -9; recoil = 0; hitMarker = 0; hurtFlash = 0; hurtDir = 0; killMark = 0;
  sensitivity = 1;
  playerPrim: Weapon = RIFLE; playerSec: Weapon = SECONDARIES[0]; slot = 0; slotMag = [0, 0]; slotRes = [0, 0]; playerGad: Gadget = GADGETS[0]; playerKit: KitId = 'assault'; kits!: Kits; streaks!: Streaks; gear!: Gear; mode: GameMode = 'conquest'; waves: Waves | null = null; helis!: Helis; chaos!: Chaos; tactics!: Tactics; fpv!: Fpv; jets!: Jets; boats!: Boats; flK = 2; playerPrimBase: Weapon | null = null; useHold = -1; repairV: any = null;
  autopilot = false; // test aid: player robot is driven by the AI
  novice = false; // test aid (with autopilot): the AI plays like a beginner and enemies treat it like the real player
  /** enemies go easier on a real person (see DIFF) */
  get hero() { return !this.autopilot || this.novice; }
  private deadLook = new THREE.Vector3();
  overT = 0; // seconds since the battle was decided (it runs on in slow motion for a moment)
  events: { type: string; data?: any }[] = [];
  rocketGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.6, 6);
  rocketMat = new THREE.MeshBasicMaterial({ color: '#fff0c0' });
  pointVis: PointVis[] = []; worldRoot = new THREE.Group(); rocketPool: THREE.Mesh[] = [];
  rocketFlameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb84a').multiplyScalar(4) }); rocketFlameGeo = new THREE.ConeGeometry(0.1, 0.5, 6).rotateX(Math.PI).translate(0, -0.5, 0);
  wreckMat = rimMaterial(0.2, { vertexColors: false, color: '#2b2826', key: 'wreck' });
  shakeOff = new THREE.Vector3(); teamCol = TEAM_COLORS.map((c) => new THREE.Color(c));
  stats = { kills: 0, deaths: 0, caps: 0, shots: 0, hits: 0, xp: 0, heads: 0, assists: 0, best: 0, multi: 0, vkills: 0, streaks: 0, abil: 0, killsBy: {} as Record<string, number> };
  // movement extras (player): slide, mantle, thruster dash
  slideT = 0; slideDir = new THREE.Vector3(); dashCd = 0; dashT = 0; dashDir = new THREE.Vector3();
  mantleT = -1; mantleA = new THREE.Vector3(); mantleB = new THREE.Vector3(); mantleTop = 0; eyeDrop = 0; camRoll = 0;
  reserve = 0; // player's spare rounds (bots have unlimited)
  combat = 0; // 0..1 how hot the fight around the player is (drives the music)
  fronts: number[][] = [[2], [2]]; defendPt = [-1, -1]; frontT = 0; groups: Unit[][][] = [[], []];
  final = false; finalPoint = 2; /** player spawn choice: -1 base, 0-4 flag, 100+id squad mate */
  streak = 0; lastStand = [false, false]; supplyCd = 0; killcamT = 0; crates: { g: THREE.Group; lamp: THREE.MeshBasicMaterial; pi: number; p: THREE.Vector3 }[] = [];
  /** award XP to the player (shown as a popup, summed for the battle) */
  xp(n: number, label: string) { this.stats.xp += n; this.events.push({ type: 'xp', data: { n, label } }); }
  race: ArmsRace | null = null; mission: Mission | null = null; moments: Moments | null = null;
  /** the player's own sights and fittings on a gun that is handed out in the middle of a battle (set by main.ts) */
  tune: (w: Weapon) => Weapon = (w) => w;
  /** can a hurt b? Teams, except in Arms Race where everybody is alone */
  foe(a: Unit, b: Unit) { return a !== b && (!!this.race || a.team !== b.team); }
  /** what a shot by u passes through: its own team, or in Arms Race only u itself (coded as -1 - id) */
  side(u: Unit) { return this.race ? -1 - u.id : u.team; }
  radio(team: number, text: string, from?: Unit) {
    if (team !== 0) return;
    const pool = this.units.filter((u) => u.team === 0 && !u.isPlayer && u.alive);
    const who = from ?? pool[Math.floor(Math.random() * pool.length)]; if (!who) return;
    this.events.push({ type: 'radio', data: { name: who.name, text } });
  }
  /** what soldiers near the player shout: never two at once, and the same kind of call only now and then */
  private sayT = 0; private saidAt: Record<string, number> = {};
  say(u: Unit, kind: string, lines: string[], gap = 16) {
    if (u.team !== 0 || u.isPlayer || this.race || this.autopilot || !this.player.alive || this.time - this.sayT < 4.5 || this.time - (this.saidAt[kind] ?? -99) < gap) return;
    if (!u.squad && u.pos.distanceToSquared(this.player.pos) > 30 * 30) return;
    this.sayT = this.saidAt[kind] = this.time; this.radio(0, lines[Math.floor(Math.random() * lines.length)], u);
  }
  vehicles: Vehicle[] = [];
  nearVehicle: Vehicle | null = null;
  /** point under the crosshair while driving (test aid) */
  vAim = new THREE.Vector3();
  firstPerson = true; // always first person on foot (vehicles use a chase camera)
  sightType = 'iron'; sightY = 0.15; sightZ = 0.1; viewPistol = false;
  viewGun: THREE.Group; private viewReady = false;
  deathFx = { dust: (p: THREE.Vector3) => this.fx.dust(p, 0, 0.6, 0, 0.7) };

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, opts: BattleOpts = DEFAULT_OPTS) {
    this.scene = scene; this.camera = camera; this.mode = opts.mode ?? 'conquest';
    if (this.mode === 'waves') opts = { ...opts, teamSize: 8, vehicles: false };
    const arms = this.mode === 'arms'; if (arms) opts = { ...opts, teamSize: RACE_SIZE, vehicles: false };
    const solo = this.mode === 'mission'; if (solo) opts = { ...opts, teamSize: 1 };
    if (CUR.indoor) opts = { ...opts, teamSize: Math.min(opts.teamSize, CUR.indoor), vehicles: false };
    this.opts = opts;
    this.tickets = [opts.tickets, opts.tickets];
    this.fx = new FX(scene); this.kits = new Kits(this); this.gear = new Gear(this); this.streaks = new Streaks(this); this.helis = new Helis(this); this.jets = new Jets(this); this.boats = new Boats(this); this.chaos = new Chaos(scene); this.tactics = new Tactics(this); this.fpv = new Fpv(this);
    scene.add(this.worldRoot);
    this.buildPoints();
    this.viewGun = new THREE.Group(); this.viewGun.visible = false;
    this.setViewGun(RIFLE.id);
    camera.add(this.viewGun); if (!camera.parent) scene.add(camera);
    let id = 0, nameI = 0;
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < (arms ? (team ? RACE_SIZE - 1 : 1) : (this.mode === 'waves' || solo) && team === 1 ? 0 : opts.teamSize); i++) {
        const isPlayer = team === 0 && i === 0;
        const n = nameI++;
        const u = this.makeUnit(id++, team, isPlayer, isPlayer ? 'You' : BOT_NAMES[n % BOT_NAMES.length] + (n >= BOT_NAMES.length ? '-' + (1 + Math.floor(n / BOT_NAMES.length)) : ''));
        if (team === 0 && i >= 1 && i <= 3) { u.squad = true; this.squad.push(u); }
        this.units.push(u);
        if (isPlayer) this.player = u;
      }
    }
    const layout: [VKind, number, number][] = [['tank', -11, 8.3], ['buggy', 10, 8.3], ['buggy', 15.6, 8.3], ['heli', -3, -9]];
    let vid = 0;
    if (opts.vehicles) for (let team = 0; team < 2; team++) for (const [kind, dx, dz] of layout) {
      const s = team === 0 ? 1 : -1;
      const x = BASES[team].x + dx * s, z = BASES[team].z + dz * s;
      this.vehicles.push(this.makeVehicle(vid++, kind, team, x, z, team === 0 ? 0 : Math.PI));
    }
    // a fighter jet parked at each HQ facing the island, and a patrol boat moored off its beach
    if (opts.vehicles) for (let team = 0; team < 2; team++) {
      const s = team === 0 ? 1 : -1;
      this.vehicles.push(this.makeVehicle(vid++, 'jet', team, BASES[team].x + 21 * s, BASES[team].z - 4 * s, team === 0 ? 0 : Math.PI));
      const sp = seaSpotNear(BASES[team].x + 34 * s, BASES[team].z - 10 * s, 3);
      this.vehicles.push(this.makeVehicle(vid++, 'boat', team, sp.x, sp.z, sp.yaw + Math.PI / 2));
    }
    // roles: ~65 % primary front, ~25 % secondary, ~10 % defend; groups of 4 consecutive bots share a role and move together
    for (let team = 0; team < 2; team++) {
      const bots = this.units.filter((u) => u.team === team && !u.isPlayer && !u.squad);
      const G: Unit[][] = [];
      bots.forEach((u, i) => { const f = (i + 0.5) / bots.length; u.role = f < 0.65 ? 0 : f < 0.9 ? 1 : 2; });
      // group consecutive bots with the same role (3-6 per group)
      let cur: Unit[] = [];
      for (const u of bots) { if (cur.length && (cur[0].role !== u.role || cur.length >= 4)) { G.push(cur); cur = []; } cur.push(u); }
      if (cur.length) { if (cur.length < 3 && G.length && G[G.length - 1][0].role === cur[0].role) G[G.length - 1].push(...cur); else G.push(cur); }
      G.forEach((g, k) => g.forEach((u) => (u.grp = k)));
      this.groups[team] = G;
    }
    if (this.mode === 'frontline') { // team 0 holds its side of the chain, team 1 the other, the middle is open
      FL_CHAIN.forEach((pi, k) => { const s = this.points[pi]; if (k < 2) { s.owner = 0; s.ctl = 1; } else if (k > 2) { s.owner = 1; s.ctl = -1; } });
      this.flK = 2;
    }
    if (this.mode === 'waves') { const s = this.points[waveFlag()]; s.owner = 0; s.ctl = 1; this.waves = new Waves(this); }
    if (this.mode === 'conquest') this.moments = new Moments(this);
    if (arms) { this.race = new ArmsRace(this); for (const v of this.pointVis) { v.root.visible = false; v.flag.visible = v.beacon.visible = v.holo.visible = false; } for (const c of this.crates) c.g.visible = false; }
    if (solo) { for (const v of this.pointVis) { v.root.visible = false; v.flag.visible = v.beacon.visible = v.holo.visible = false; } this.mission = new Mission(this); }
    this.computeFronts(0); this.computeFronts(1);
    // stagger initial spawns so the first wave arrives over a few seconds
    for (const u of this.units) { this.spawn(u, true); if (!u.isPlayer) u.thinkT = Math.random() * 0.5; }
    this.camYaw = this.player.yaw;
  }

  makeVehicle(id: number, kind: VKind, team: number, x: number, z: number, yaw: number): Vehicle {
    const b = buildVehicle(kind, team);
    const v: Vehicle = {
      id, spec: VSPECS[kind], team, home: { x, z, yaw }, ...b,
      pos: new THREE.Vector3(x, kind === 'boat' ? WATER : height(x, z), z), yaw, speed: 0, vy: 0, tYaw: yaw, tPitch: 0,
      hp: VSPECS[kind].hp, alive: true, respawnT: 0, driver: null, claimedBy: null,
      fireT: 0, mag: VSPECS[kind].mag, reloadT: 0, smokeT: 0, quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), idleT: 0,
    } as Vehicle;
    v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
    this.scene.add(v.root);
    return v;
  }

  resetVehicle(v: Vehicle) {
    this.scene.remove(v.root);
    const b = buildVehicle(v.spec.kind, v.team);
    Object.assign(v, b);
    v.pos.set(v.home.x, v.spec.kind === 'boat' ? WATER : height(v.home.x, v.home.z), v.home.z); v.yaw = v.home.yaw; v.air = false; v.jp = 0; v.roll = 0; (v as any).jst = undefined; v.tYaw = v.yaw; v.tPitch = 0; v.speed = 0; v.vy = 0;
    v.hp = v.spec.hp; v.alive = true; v.driver = null; v.claimedBy = null; v.mag = v.spec.mag; v.reloadT = 0; v.fireT = 0; v.idleT = 0; v.crash = undefined; v.hvy = 0; v.hstr = 0;
    v.quat.setFromEuler(new THREE.Euler(0, v.yaw, 0));
    v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
    this.scene.add(v.root);
  }

  enterVehicle(u: Unit, v: Vehicle) {
    if (!v.alive || v.driver) return;
    v.driver = u; v.claimedBy = null; u.vehicle = v; u.claim = null; v.idleT = 0; v.driverFig.visible = true;
    u.model.root.visible = false; u.vel.set(0, 0, 0); u.vStuck = 0; u.revT = 0;
    if (u.isPlayer) { sfx.click(); this.events.push({ type: 'enter', data: v.spec.name }); }
  }

  exitVehicle(u: Unit) {
    const v = u.vehicle; if (!v) return;
    v.driver = null; u.vehicle = null; v.driverFig.visible = false;
    const sx = -Math.cos(v.yaw), sz = Math.sin(v.yaw), off = v.spec.half[0] + 1.2;
    let x = v.pos.x + sx * off, z = v.pos.z + sz * off;
    if (height(x, z) < WATER + 0.8) { x = v.pos.x - sx * off; z = v.pos.z - sz * off; }
    if (height(x, z) < WATER + 0.8) { // boat at sea / jet over water: nearest dry land
      let best: [number, number] | null = null;
      for (let r = 4; r <= 90 && !best; r += 3) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, px = v.pos.x + Math.sin(a) * r, pz = v.pos.z + Math.cos(a) * r; if (height(px, pz) > WATER + 0.9) { best = [px, pz]; break; } }
      if (best) { x = best[0]; z = best[1]; }
    }
    { const [sx, sy, sz] = standNear(x, z, v.pos.y); u.pos.set(sx, sy, sz); } u.vy = 0;
    u.model.root.visible = true; u.model.root.position.copy(u.pos);
    if (u.isPlayer) sfx.click();
  }

  damageVehicle(v: Vehicle, dmg: number, attacker: Unit, explosive: boolean, pierce = 0) {
    if (!v.alive || v.team === attacker.team) return; if (v === this.moments?.truck) this.moments.onTruckHit(attacker);
    const mul = explosive ? 1 : pierce ? pierce * (v.spec.kind === 'tank' ? 0.35 : 0.6) : v.spec.kind === 'tank' ? 0.05 : v.spec.kind === 'mech' ? 0.12 : v.spec.kind === 'heli' ? 0.18 : v.spec.kind === 'jet' ? 0.2 : v.spec.kind === 'boat' ? 0.3 : 0.35;
    v.hp -= dmg * mul;
    const d = v.driver as Unit | null;
    if (d) {
      if (d.isPlayer) { this.hurtFlash = Math.min(1, this.hurtFlash + (explosive ? 1 : 0.25)); const dx = attacker.pos.x - v.pos.x, dz = attacker.pos.z - v.pos.z; this.hurtDir = Math.atan2(dx, dz) - this.camYaw; }
      else if (!d.target) d.target = attacker;
    }
    if (attacker.isPlayer) { this.hitMarker = 1; }
    if (v.hp <= 0) this.destroyVehicle(v, attacker);
  }

  destroyVehicle(v: Vehicle, attacker: Unit) {
    if (isAir(v) && v.crash === undefined && v.pos.y - Math.max(height(v.pos.x, v.pos.z), WATER) > 2) {
      // shot down in the air: spin down, explode on impact (Helis.crash -> finishHeli)
      v.alive = false; v.hp = 0; v.respawnT = v.spec.respawn + 8; v.crash = 0; (v as any).crashBy = attacker; v.hvy = Math.min(0, v.hvy ?? 0);
      const d = v.driver as Unit | null; if (d) { this.exitVehicle(d); this.kill(d, attacker, true, undefined, true); }
      if (v.claimedBy) { (v.claimedBy as Unit).claim = null; v.claimedBy = null; }
      if (attacker.isPlayer && attacker.team !== v.team) { this.events.push({ type: 'vkill', data: v.spec.name }); this.stats.vkills++; }
      this.fx.explosion(tmpV.copy(v.pos).setY(v.pos.y + 1.5), 3, 'rocket'); sfx.boom(this.player.pos.distanceTo(v.pos), v.pos);
      return;
    }
    v.alive = false; v.hp = 0; v.respawnT = v.spec.respawn;
    const c = v.pos.clone(); c.y += 1;
    this.fx.explosion(c, v.spec.kind === 'mech' ? 9 : v.spec.kind === 'tank' ? 7 : 5, 'vehicle');
    sfx.boom(this.player.pos.distanceTo(c), c); this.combat = Math.min(1, this.combat + 0.3);
    v.root.updateMatrixWorld(true);
    // turret parts fly off; the hull stays as a charred, smoking wreck until the vehicle respawns
    const tParts: THREE.Mesh[] = []; v.turret.traverse((o) => { if ((o as THREE.Mesh).isMesh) tParts.push(o as THREE.Mesh); });
    this.fx.breakApart(tParts, tmpV.set(Math.sin(v.yaw) * v.speed, 0, Math.cos(v.yaw) * v.speed), tmpV2.set(0, 8, 0));
    v.turret.visible = false; v.driverFig.visible = false; v.burnT = 9;
    v.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name !== 'outline') m.material = this.wreckMat; });
    const d = v.driver as Unit | null;
    if (d) { this.exitVehicle(d); this.kill(d, attacker, true, undefined, true); }
    if (v.claimedBy) { (v.claimedBy as Unit).claim = null; v.claimedBy = null; }
    if (attacker.isPlayer && attacker.team !== v.team) { this.events.push({ type: 'vkill', data: v.spec.name }); this.stats.vkills++; if (v.spec.kind === 'mech') this.xp(500, 'MECH DESTROYED'); }
  }

  /** heli hit the ground after being shot down: the wreck burns like any other */
  finishHeli(v: Vehicle) {
    const c = v.pos.clone(); c.y += 1; this.fx.explosion(c, 7, 'vehicle'); sfx.boom(this.player.pos.distanceTo(c), c);
    v.root.updateMatrixWorld(true);
    const tParts: THREE.Mesh[] = []; for (const r of v.rotors ?? []) r.traverse((o) => { if ((o as THREE.Mesh).isMesh) tParts.push(o as THREE.Mesh); });
    this.fx.breakApart(tParts, tmpV.set(0, 0, 0), tmpV2.set(0, 9, 0)); for (const r of v.rotors ?? []) r.visible = false;
    v.turret.visible = false; v.driverFig.visible = false; v.burnT = 9;
    v.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name !== 'outline') m.material = this.wreckMat; });
  }
  /** Closest hit among units (not inside vehicles) and vehicles. */
  rayTargets(o: THREE.Vector3, d: THREE.Vector3, max: number, ignoreTeam: number) {
    const r = this.rayUnits(o, d, max, ignoreTeam) as { unit: Unit | null; t: number; head: boolean; veh?: Vehicle | null; drone?: any; kami?: any };
    r.veh = null;
    for (const v of this.vehicles) {
      if (!v.alive || (v.driver && (v.driver as Unit).team === ignoreTeam) || (!v.driver && v.team === ignoreTeam)) continue;
      if (Math.abs(v.pos.x - o.x) > max + 4 || Math.abs(v.pos.z - o.z) > max + 4) continue;
      const t = rayVehicle(v, o, d, r.t);
      if (t < r.t) { r.t = t; r.veh = v; r.unit = null; r.head = false; }
    }
    const dh = this.streaks.rayDrone(o, d, r.t, ignoreTeam); r.drone = dh.d;
    if (dh.d) { r.t = dh.t; r.veh = null; r.unit = null; r.head = false; }
    const kh = this.fpv.rayKami(o, d, r.t, ignoreTeam); r.kami = kh.k;
    if (kh.k) { r.t = kh.t; r.veh = null; r.unit = null; r.head = false; r.drone = null; }
    return r;
  }

  makeUnit(id: number, team: number, isPlayer: boolean, name: string): Unit {
    const model = buildRobot(team, isPlayer);
    this.scene.add(model.root);
    return {
      id, name, team, isPlayer, model,
      pos: new THREE.Vector3(), vy: 0, onGround: true, vel: new THREE.Vector3(),
      yaw: 0, pitch: 0, hp: 100, alive: false, respawnT: 0, protectT: 0, lastHurt: -99,
      weapon: 0, mag: RIFLE.mag, reloadT: 0, rockets: ROCKETS_MAX, prim: RIFLE, gad: GADGETS[0], fireT: 0, walk: 0, moveAmt: 0, crouch: 0, lane: id % 3, path: null, navT: 0, navX: 0, navZ: 0,
      target: null, thinkT: 0, goal: new THREE.Vector3(), goalPoint: -1,
      burst: 0, burstPause: 0, aimErr: 1, strafe: 1, strafeT: 0, stuckT: 0, lastX: 0, lastZ: 0, detour: 0,
      kills: 0, deaths: 0, caps: 0, vehicle: null, claim: null, revT: 0, vStuck: 0, squad: false,
      cover: null, coverT: 0, coverCheck: 0, peek: false, peekT: 0, peeks: 0, peekMax: 3, coverAt: 0, blind: false, flank: 0, nades: 1, nadeCd: 6, playerHitT: -99, supplyT: 0,
      role: 0, grp: 0, lead: null, ordV: -1, wpOn: false,
      kit: 'assault', abilCd: 0, jetT: 0, jetLand: false, fuel: 1, jetOn: false, jetHold: 0, jetRest: 0, shieldT: 0, shieldHp: 0, markT: -99, repairing: 0, ks: 0, empT: -99,
    };
  }

  buildPoints() {
    this.pointVis = buildPointVisuals(this.worldRoot);
    // supply crate at every point: refills gadgets, tops up armor and the magazine for the team that owns it
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), tint = (q: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
    const crateGeo = mergeGeometries([tint(box(1.3, 0.62, 0.8, 0, 0.31, 0), '#5d6648'), ...[0.08, 0.56].map((y) => tint(box(1.34, 0.08, 0.84, 0, y, 0), '#3d4433')), tint(box(1.2, 0.1, 0.7, 0, 0.67, 0), '#6b7454'), ...[-0.45, 0.45].map((x) => tint(box(0.08, 0.66, 0.86, x, 0.35, 0), '#3d4433'))])!;
    const lampGeo = mergeGeometries([box(0.7, 0.05, 0.02, 0, 0.42, 0.41), box(0.7, 0.05, 0.02, 0, 0.42, -0.41), box(0.34, 0.03, 0.1, 0, 0.73, 0), box(0.34, 0.03, 0.1, 0, 0.73, 0, Math.PI / 2)])!, crateMat = rimMaterial(0.35, { key: 'crate' });
    POINTS.forEach((pt, i) => {
      const L = Math.hypot(pt.x, pt.z); const ox = L > 1 ? pt.z / L : 1, oz = L > 1 ? -pt.x / L : 0;
      const sp = this.spotAt(i, pt.x + ox * pt.r * 0.55, pt.z + oz * pt.r * 0.55, new THREE.Vector3()), x = sp.x, z = sp.z;
      const g = new THREE.Group(); g.position.set(x, sp.y, z); g.rotation.y = Math.atan2(ox, oz);
      const body = new THREE.Mesh(crateGeo, crateMat); body.castShadow = true; const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color('#aaaaaa') }); g.add(body, new THREE.Mesh(lampGeo, lamp));
      this.worldRoot.add(g); this.crates.push({ g, lamp, pi: i, p: new THREE.Vector3(x, 0, z) });
    });
  }
  /** more ammunition for the player: 2 = everything, 1 = one magazine for each gun; false = nothing was missing */
  topUp(k: 1 | 2) {
    const u = this.player, guns = [this.playerPrim, this.playerSec]; this.slotMag[this.slot] = u.mag; this.slotRes[this.slot] = this.reserve; let any = false;
    guns.forEach((w, i) => { const full = spare(w); if (this.slotRes[i] < full) { this.slotRes[i] = k === 2 ? full : Math.min(full, this.slotRes[i] + w.mag); any = true; } if (k === 2 && this.slotMag[i] < w.mag) { this.slotMag[i] = w.mag; any = true; if (i === this.slot) u.reloadT = 0; } });
    if (k === 2 && u.gad.id !== 'ammobox' && u.rockets < u.gad.count) { u.rockets = u.gad.count; any = true; }
    u.mag = this.slotMag[this.slot]; this.reserve = this.slotRes[this.slot]; return any;
  }
  /** supply crates: walk up to one at a point your team owns */
  updateSupplies(dt: number) {
    this.supplyCd -= dt;
    for (const c of this.crates) {
      const owner = this.points[c.pi].owner; if (owner < 0) continue;
      for (const u of this.units) {
        if (!u.alive || u.vehicle || u.team !== owner) continue;
        if (Math.abs(u.pos.x - c.p.x) > 2.3 || Math.abs(u.pos.z - c.p.z) > 2.3) continue;
        if (u.isPlayer && !this.autopilot) {
          if (this.supplyCd > 0) continue; const hurt = u.hp < 100; if (hurt) u.hp = Math.min(100, u.hp + 50); if (!this.topUp(2) && !hurt) continue; this.supplyCd = 12;
          this.events.push({ type: 'supply' }); sfx.reload();
        } else if (u.supplyT < this.time && (u.rockets < u.gad.count || u.nades < 1)) { u.rockets = u.gad.count; u.nades = 1; u.supplyT = this.time + 20; }
      }
    }
  }

  dispose() {
    this.gear.dispose();
    for (const u of this.units) this.scene.remove(u.model.root);
    for (const v of this.vehicles) this.scene.remove(v.root);
    this.camera.remove(this.viewGun);
    for (const r of this.rockets) this.scene.remove(r.m);
    this.scene.remove(this.worldRoot); this.fx.dispose(); this.kits.dispose(); this.streaks.dispose(); this.waves?.dispose(); this.mission?.dispose(); this.moments?.dispose(); this.chaos.dispose(); this.fpv.dispose();
  }

  spawnSpots(team: number) {
    const spots: { x: number; z: number; pi: number }[] = [{ ...BASES[team], pi: -1 }];
    this.points.forEach((s, i) => { if (s.owner === team && !s.contested) spots.push({ x: POINTS[i].x, z: POINTS[i].z, pi: i }); });
    return spots;
  }

  /** the team's own uncontested flag closest (by route) to its primary front, or -1 */
  frontFlag(team: number) {
    const f = this.fronts[team][0]; let best = -1, bc = 1e9;
    this.points.forEach((s, i) => { if (s.owner !== team || s.contested) return; const c = i === f ? 0 : routeCost(f, POINTS[i].x, POINTS[i].z); if (c < bc) { bc = c; best = i; } });
    return best;
  }
  /** a squad mate is a safe spawn if not hurt in the last 4 s, on foot, and no enemy within 15 m */
  safeMate(m: Unit) {
    if (!m.alive) return 'DESTROYED'; if (m.vehicle) return 'IN VEHICLE';
    if (this.time - m.lastHurt < 4) return 'IN COMBAT';
    for (const e of this.units) if (e.alive && e.team !== m.team && Math.abs(e.pos.x - m.pos.x) < 15 && Math.abs(e.pos.z - m.pos.z) < 15 && Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) < 15) return 'IN COMBAT';
    return '';
  }
  /** spawn choices for the player's spawn screen: base, own uncontested flags, squad mates */
  spawnOptions(): SpawnOpt[] {
    if (this.race) return []; if (this.mission) return this.mission.spawnOptions();
    if (this.mode === 'waves') {
      const o: SpawnOpt[] = [{ key: waveFlag(), x: POINTS[waveFlag()].x, z: POINTS[waveFlag()].z, yaw: 0, label: 'CORE', ok: true, why: '', squad: false }];
      for (const m of this.squad) { if (!m.alive) continue; const why = this.safeMate(m); o.push({ key: 100 + m.id, x: m.pos.x, z: m.pos.z, yaw: m.yaw, label: m.name, ok: !why, why, squad: true }); }
      return o;
    }
    const o: SpawnOpt[] = [{ key: -1, x: BASES[0].x, z: BASES[0].z, yaw: 0, label: 'HQ', ok: true, why: '', squad: false }];
    if (this.mode === 'frontline') { const f = this.frontFlag(0); if (f >= 0) o.push({ key: f, x: POINTS[f].x, z: POINTS[f].z, yaw: 0, label: POINTS[f].name, ok: true, why: '', squad: false }); return o; }
    this.points.forEach((s, i) => { if (s.owner === 0) o.push({ key: i, x: POINTS[i].x, z: POINTS[i].z, yaw: 0, label: POINTS[i].name, ok: !s.contested, why: s.contested ? 'CONTESTED' : '', squad: false }); });
    for (const m of this.squad) { if (!m.alive) continue; const why = this.safeMate(m); o.push({ key: 100 + m.id, x: m.pos.x, z: m.pos.z, yaw: m.yaw, label: m.name, ok: !why, why, squad: true }); }
    return o;
  }
  /** own vehicles the player can start in, one per kind (key 200 + its place in RIDES). A parked one first, else one a bot drives: the bot hands it over. */
  vehicleSpawns(): SpawnOpt[] {
    if (this.race || this.mission) return [];
    const out: SpawnOpt[] = [];
    RIDES.forEach(([kind, label], i) => {
      const all = this.vehicles.filter((v) => v.team === 0 && v.spec.kind === kind && v.respawnT < 1e6); if (!all.length) return;
      const rank = (v: Vehicle) => !v.alive ? 1000 + v.respawnT : ((v.driver as Unit | null)?.isPlayer ? 900 : v.driver ? 10 : 0) + (1 - v.hp / v.spec.hp);
      const v = all.reduce((a, b) => rank(b) < rank(a) ? b : a), ok = v.alive && !(v.driver as Unit | null)?.isPlayer;
      out.push({ key: 200 + i, veh: v, x: v.pos.x, z: v.pos.z, yaw: v.yaw, label, ok, why: ok ? '' : `${Math.max(1, Math.ceil(v.respawnT))} s`, squad: false });
    });
    return out;
  }
  /** put the player in the driver's seat of an own vehicle; a jet always starts fresh in the air over the HQ, nose towards the island.
   *  One taken over in the middle of a fight (or badly damaged) is brought in fresh at the HQ instead, so the player never starts in a wreck. False when it can't be used right now. */
  startInVehicle(v: Vehicle | undefined) {
    const u = this.player; if (!v || !v.alive || v.team !== u.team || u.vehicle || !u.alive) return false;
    const bot = v.driver as Unit | null; if (bot?.isPlayer) return false;
    if (bot) { this.exitVehicle(bot); this.spawn(bot); }
    const hot = v.spec.kind === 'jet' || v.hp < v.spec.hp * 0.6 || this.units.some((e) => e.alive && e.team !== u.team && e.pos.distanceToSquared(v.pos) < 60 * 60);
    if (hot) this.resetVehicle(v);
    if (v.claimedBy) { (v.claimedBy as Unit).claim = null; v.claimedBy = null; }
    if (v.spec.kind === 'jet') {
      v.yaw = Math.atan2(-v.pos.x, -v.pos.z); let top = WATER;
      for (let d = 0; d <= 160; d += 8) top = Math.max(top, height(v.pos.x + Math.sin(v.yaw) * d, v.pos.z + Math.cos(v.yaw) * d));
      v.pos.y = top + 32; v.air = true; v.speed = 46;
      v.jp = 0; v.roll = 0; v.quat.setFromEuler(new THREE.Euler(0, v.yaw, 0)); v.root.position.copy(v.pos); v.root.quaternion.copy(v.quat);
    }
    else if ((v.spec.kind === 'tank' || v.spec.kind === 'buggy') && Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) < 3) { // out of the shed, so the camera has a clear view
      v.pos.x += Math.sin(v.yaw) * 11; v.pos.z += Math.cos(v.yaw) * 11; v.pos.y = height(v.pos.x, v.pos.z); v.root.position.copy(v.pos);
    }
    this.enterVehicle(u, v); u.pos.copy(v.pos); u.yaw = this.camYaw = v.yaw; this.camPitch = v.spec.kind === 'jet' ? 0 : -0.05; this.nearVehicle = null;
    return true;
  }
  /** the usable spawn option closest to the current front */
  defaultSpawn() {
    const f = POINTS[this.fronts[0][0]]; let best = -1, bd = 1e9;
    for (const o of this.spawnOptions()) { if (!o.ok) continue; const d = Math.hypot(o.x - f.x, o.z - f.z) + (o.squad ? -12 : 0); if (d < bd) { bd = d; best = o.key; } }
    return best;
  }

  private fwdCache = new Map<number, number[]>();
  /** where a team starts a battle: on the way from its base to the first flag, about 10 s of running from it: [x, z, dirX, dirZ] */
  forwardStart(team: number, lane: number) {
    const k = team * 8 + lane, c = this.fwdCache.get(k); if (c) return c;
    const f = this.fronts[team][0] ?? 2; let [x, , z] = standNear(BASES[team].x, BASES[team].z), dir: [number, number] = [0, -Math.sign(z)];
    for (let i = 0; i < 400 && routeCost(f, x, z) > START_RUN; i++) { const q = flowDir(f, x, z, false, undefined, lane); if (!q) break; dir = q; x += q[0]; z += q[1]; }
    const o = [x, z, dir[0], dir[1]]; this.fwdCache.set(k, o); return o;
  }

  spawn(u: Unit, initial = false) {
    let spot: { x: number; z: number; pi: number } = { ...BASES[u.team], pi: -1 };
    let mate: Unit | null = null; const race = this.race?.spawnSpot(u) ?? (u.isPlayer ? this.mission?.spawnSpot() : undefined);
    const ride = u.isPlayer && !this.autopilot && this.playerSpawnPoint >= 200 ? this.vehicleSpawns().find((o) => o.ok && o.key === this.playerSpawnPoint)?.veh : undefined;
    if (u.isPlayer && this.playerSpawnPoint >= 200) this.playerSpawnPoint = -1;
    if (race) { /* everyone for themselves: the place is already chosen */ }
    else if (u.isPlayer && !this.autopilot && this.mode === 'waves') {
      const k = this.playerSpawnPoint; if (k >= 100) { const m = this.squad.find((q) => q.id === k - 100); if (m && !this.safeMate(m)) mate = m; }
      if (!mate) spot = { ...POINTS[waveFlag()], pi: waveFlag() };
    } else if (u.isPlayer && !this.autopilot) {
      const k = this.playerSpawnPoint;
      if (k >= 100) { const m = this.squad.find((q) => q.id === k - 100); if (m && !this.safeMate(m)) mate = m; else this.playerSpawnPoint = this.defaultSpawn(); }
      if (!mate && this.playerSpawnPoint >= 0 && this.playerSpawnPoint < 100) { const s = this.points[this.playerSpawnPoint]; if (s.owner === 0 && !s.contested) spot = { ...POINTS[this.playerSpawnPoint], pi: this.playerSpawnPoint }; }
      if (!mate && this.playerSpawnPoint >= 100) { const d = this.defaultSpawn(); if (d >= 0 && d < 100) spot = { ...POINTS[d], pi: d }; else if (d >= 100) mate = this.squad.find((q) => q.id === d - 100) ?? null; }
    } else if (this.mode === 'waves') {
      spot = { ...POINTS[waveFlag()], pi: waveFlag() };
    } else if (!initial && this.mode === 'frontline') {
      const f = this.frontFlag(u.team); if (f >= 0 && Math.random() < 0.8) spot = { ...POINTS[f], pi: f };
    } else if (!initial) {
      if (u.squad && this.player.alive && !this.player.vehicle && !this.safeMate(this.player)) mate = this.player;
      else {
        // regroup with the group leader when it is safe and already at a front (like a squad spawn), else the flag nearest the front (70 %)
        // any group mate at a front that hasn't been hit for 2 s with no enemy within 12 m
        // (any team mate at a front when the group has nobody there) that hasn't been hit for 1.5 s with no enemy within 10 m
        const ok = (m: Unit) => m !== u && m.alive && !m.vehicle && !m.isPlayer && this.time - m.lastHurt > 1.5 && this.fronts[u.team].some((pi) => Math.hypot(POINTS[pi].x - m.pos.x, POINTS[pi].z - m.pos.z) < 45)
          && !this.units.some((e) => e.alive && e.team !== m.team && Math.abs(e.pos.x - m.pos.x) < 10 && Math.abs(e.pos.z - m.pos.z) < 10);
        const gm = (this.groups[u.team][u.grp] ?? []).find(ok) ?? (Math.random() < 0.8 ? this.units.find((m) => m.team === u.team && ok(m)) : undefined);
        if (gm) mate = gm;
        else if (Math.random() < 0.7) { const f = this.frontFlag(u.team); if (f >= 0) spot = { ...POINTS[f], pi: f }; }
      }
    }
    const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 6;
    let x = spot.x + Math.cos(a) * d, z = spot.z + Math.sin(a) * d;
    // a battle opens with both teams already on their way: two thirds start one short run from the first flag, the rest at base with the vehicles
    const fwd = initial && !race && this.mode !== 'waves' && (u.isPlayer || u.squad || u.id % this.opts.teamSize < 4 || (u.id % this.opts.teamSize) % 3 !== 2) ? this.forwardStart(u.team, u.isPlayer || u.squad ? 0 : u.lane) : null;
    if (fwd) { x = fwd[0] + (u.isPlayer ? 0 : Math.cos(a) * d); z = fwd[1] + (u.isPlayer ? 0 : Math.sin(a) * d); }
    else if (initial && !race && this.mode !== 'waves') { x = BASES[u.team].x + (Math.random() - 0.5) * 22; z = BASES[u.team].z + (Math.random() - 0.5) * 10; }
    let yaw = Math.atan2(-x, -z); // face map centre
    if (fwd) yaw = Math.atan2(fwd[2], fwd[3]);
    if (mate) { // 2-3 m behind the squad mate, facing the same way
      const back = 2 + Math.random(), side = (Math.random() - 0.5) * 1.5;
      x = mate.pos.x - Math.sin(mate.yaw) * back + Math.cos(mate.yaw) * side; z = mate.pos.z - Math.cos(mate.yaw) * back - Math.sin(mate.yaw) * side;
      yaw = mate.yaw;
    }
    if (race) { x = race[0]; z = race[2]; yaw = this.mission ? 0 : Math.atan2(-x, -z); u.pos.set(x, race[1], z); u.crouch = 0; u.path = null; u.navT = 0; }
    else { const [sx, sy, sz] = standNear(x, z, mate ? mate.pos.y : spot.pi >= 0 ? pointY(spot.pi) : undefined); x = sx; z = sz; u.pos.set(sx, sy, sz); u.crouch = 0; u.path = null; u.navT = 0; }
    u.vy = 0; u.vel.set(0, 0, 0);
    u.yaw = yaw;
    u.pitch = 0;
    u.kit = this.race ? 'assault' : u.isPlayer && !this.autopilot ? this.playerKit : KITS[u.id % KITS.length].id; attachKit(u); u.shieldT = 0; u.jetT = 0; u.jetLand = false; u.fuel = 1; u.jetOn = false; u.jetHold = 0; u.jetRest = 0; u.abilCd = u.isPlayer ? 0 : Math.random() * 4;
    if (u.isPlayer) { u.prim = this.playerPrim; u.gad = this.playerGad; }
    else { u.prim = botGun(gunReady); u.gad = GADGETS[0]; this.gear.issue(u); }
    u.hp = maxHp(u); u.alive = true; u.protectT = 2; u.mag = u.prim.mag; u.reloadT = 0; u.rockets = u.gad.count; u.weapon = 0;
    u.target = null; u.goalPoint = -1; u.aimErr = 1; u.burst = 0; u.vehicle = null; u.claim = null; u.cover = null; u.nades = 1; u.nadeCd = 6 + Math.random() * 6; u.flank = 0;
    if (!u.squad && !u.isPlayer && spot.pi < 0 && !initial || !u.isPlayer && initial && Math.random() < 0.5) {
      const free = this.vehicles.filter((v) => v.alive && v.team === u.team && !v.driver && !v.claimedBy && Math.hypot(v.pos.x - x, v.pos.z - z) < 40);
      if (free.length && this.time >= 5 && Math.random() < 0.7) { const v = free[Math.floor(Math.random() * free.length)]; v.claimedBy = u; u.claim = v; u.claimT = 0; }
    }
    if (!u.model.root.parent) this.scene.add(u.model.root); // same model is reused (debris are pooled copies)
    resetSoldier(u.model); if (!u.model.root.parent) this.scene.add(u.model.root);
    u.model.uni.uFlash.value = 0; u.model.kick = 0; u.model.stagger = 0; setRobotDamaged(u.model, false);
    setGun(u.model, gk(u.prim));
    u.model.root.visible = !u.isPlayer || true;
    this.race?.arm(u);
    if (u.isPlayer) { if (!this.race) this.initSlots(); this.camYaw = u.yaw; this.camPitch = -0.05; this.killer = null; this.slideT = 0; this.dashT = 0; this.mantleT = -1; this.killcamT = 0; this.startInVehicle(ride); }
  }

  /** fresh = a new battle: the player starts with full health for the (possibly new) class */
  equipPlayer(fresh = false) {
    const u = this.player; if (this.race) { this.race.arm(u); return; } u.prim = this.playerPrim; u.gad = this.playerGad;
    if (!this.autopilot && u.kit !== this.playerKit) { u.kit = this.playerKit; attachKit(u); u.hp = Math.min(u.hp, maxHp(u)); u.abilCd = 0; }
    if (fresh) u.hp = maxHp(u);
    u.rockets = u.gad.count; u.weapon = 0; u.reloadT = 0; this.initSlots();
    setGun(u.model, gk(u.prim)); this.setViewGun(gk(u.prim));
  }
  /** player: primary (slot 0) and pistol (slot 1) keep their own magazine and reserve */
  initSlots() {
    const u = this.player; this.slot = 0; this.slotMag = [this.playerPrim.mag, this.playerSec.mag]; this.slotRes = [spare(this.playerPrim), spare(this.playerSec)]; this.crouchOn = false;
    u.prim = this.playerPrim; u.mag = this.slotMag[0]; this.reserve = this.slotRes[0];
  }
  setSlot(s: number) {
    const u = this.player; if (this.race || s === this.slot && u.weapon === 0) return;
    this.slotMag[this.slot] = u.mag; this.slotRes[this.slot] = this.reserve;
    this.slot = s; u.prim = s ? this.playerSec : this.playerPrim; u.mag = this.slotMag[s]; this.reserve = this.slotRes[s];
    u.weapon = 0; u.reloadT = 0; this.burstLeft = 0; u.fireT = Math.max(u.fireT, 0.22); sfx.click();
  }

  // ---------- damage ----------
  damage(victim: Unit, dmg: number, attacker: Unit, rocket = false, push?: THREE.Vector3, cause?: string) {
    if (!victim.alive || victim.protectT > 0 || (victim !== attacker && !this.foe(attacker, victim))) return;
    if (victim.vehicle) { this.damageVehicle(victim.vehicle, dmg, attacker, rocket); return; }
    if (victim.isPlayer && this.hero && attacker !== victim) {
      const D = DIFF[this.opts.difficulty];
      if (rocket) dmg = Math.min(D.cap, dmg * D.blast); else if (attacker.vehicle) dmg *= D.blast;
    }
    if (this.mission && attacker.isPlayer) dmg *= this.mission.ambush(victim);
    dmg = this.kits.absorb(victim, dmg, attacker, rocket); if (dmg <= 0) { victim.lastHurt = this.time; return; }
    victim.hp -= dmg; victim.lastHurt = this.time;
    victim.model.uni.uFlash.value = 1; victim.model.stagger = Math.min(1, victim.model.stagger + 0.25 + dmg / 60);
    setHitFrom(victim.model, victim.pos.x - attacker.pos.x, victim.pos.z - attacker.pos.z, victim.yaw);
    if (victim.hp < 50 && victim.hp > 0) setRobotDamaged(victim.model, true); // soot + limp, nothing comes off
    if (victim.isPlayer) {
      this.hurtFlash = 1; sfx.hurt(); this.combat = Math.min(1, this.combat + 0.12);
      const dx = attacker.pos.x - victim.pos.x, dz = attacker.pos.z - victim.pos.z;
      this.hurtDir = Math.atan2(dx, dz) - this.camYaw;
    }
    if (attacker.isPlayer) victim.playerHitT = this.time;
    // react to being shot: turn toward whoever is shooting (unless the current target is much closer); a silent gun rarely gives itself away
    if (!(attacker.prim.silent && !cause && Math.random() < 0.75) && !victim.isPlayer && attacker.alive && victim !== attacker && victim.target !== attacker) {
      const cur = victim.target;
      if (!cur || !cur.alive || cur.pos.distanceToSquared(victim.pos) > attacker.pos.distanceToSquared(victim.pos) * 1.4 || Math.random() < 0.35) { victim.target = attacker; victim.aimErr = Math.max(victim.aimErr, 0.7); victim.cover = null; }
    }
    if (victim.hp <= 0) this.kill(victim, attacker, rocket, push, false, cause);
  }

  /** Change loadout mid-battle: the player leaves the field and redeploys. Counts as a death (ticket, stats, respawn timer) but nobody gets a kill. */
  redeploy() {
    const u = this.player; if (!u.alive || this.over) return false;
    if (this.fpv.drone.on) this.fpv.endDrone(false);
    if (u.vehicle) this.exitVehicle(u);
    if (u.claim) { u.claim.claimedBy = null; u.claim = null; }
    u.alive = false; u.hp = 0; u.deaths++; u.ks = 0;
    u.respawnT = 3 * (this.final ? 0.5 : 1);
    if (this.mission) this.mission.lose(); else if (this.mode !== 'waves' && !this.race) this.tickets[u.team] = Math.max(0, this.tickets[u.team] - 1);
    this.fx.spark(tmpV2.copy(u.pos).setY(u.pos.y + 1.2), 18, this.teamCol[u.team], 6);
    this.scene.remove(u.model.root);
    this.stats.deaths++; this.killer = null; this.streak = 0; this.killcamT = 9;
    this.events.push({ type: 'died', data: '' });
    return true;
  }

  kill(victim: Unit, attacker: Unit, rocket: boolean, push?: THREE.Vector3, inVehicle = false, cause?: string) {
    if (victim.vehicle) this.exitVehicle(victim);
    if (victim.claim) { victim.claim.claimedBy = null; victim.claim = null; }
    victim.alive = false; victim.hp = 0; victim.deaths++; victim.task = null; victim.model.uni.uFlash.value = 0;
    // the side that is behind gets its soldiers back sooner (up to 35 %), so battles stay close to the end
    const behind = Math.max(0, this.tickets[1 - victim.team] - this.tickets[victim.team]) / this.opts.tickets;
    victim.respawnT = (victim.isPlayer ? 3 : (3 + Math.random() * 2) * (1 - Math.min(0.35, behind * 2.2))) * (this.final ? 0.5 : 1);
    if (attacker !== victim) attacker.kills++; victim.ks = 0; if (attacker !== victim && attacker.squad) this.say(attacker, 'down', ['Got one.', 'Enemy down.', 'One less.'], 22);
    if (!this.race && !this.mission && attacker.team !== victim.team) this.streaks.onKill(attacker);
    if (this.race) this.race.onKill(victim, attacker, cause);
    else if (this.mission) { if (victim.isPlayer) this.mission.lose(); else this.mission.onKill(victim); }
    else if (this.mode !== 'waves') this.tickets[victim.team] = Math.max(0, this.tickets[victim.team] - 1);
    else this.waves!.onKill(victim, attacker);
    const pv = push ?? tmpV.set(victim.pos.x - attacker.pos.x, 0, victim.pos.z - attacker.pos.z).normalize().multiplyScalar(4);
    // PEGI 12: the soldier falls (ragdoll), rests a few seconds and fades; no blood
    if (!inVehicle && victim.model.root.parent) { victim.model.root.position.copy(victim.pos); victim.model.root.rotation.y = victim.yaw; startDeath(victim.model, pv, this.scene); }
    else this.scene.remove(victim.model.root);
    this.fx.impact(tmpV2.copy(victim.pos).setY(victim.pos.y + 1.2), 'robot', this.teamCol[victim.team]);
    sfx.fall(this.player.pos.distanceTo(victim.pos), victim.pos);
    const id = cause ?? (attacker.vehicle ? attacker.vehicle.spec.kind : rocket ? attacker.gad.id : attacker.prim.id), w = !cause && !attacker.vehicle && !rocket ? kindOf(attacker.prim) : id;
    this.feed.unshift({ killer: attacker.name, kTeam: attacker.team, victim: victim.name, vTeam: victim.team, rocket, t: 6, w, me: attacker.isPlayer || victim.isPlayer });
    if (this.feed.length > 5) this.feed.pop();
    if (attacker.isPlayer && attacker !== victim) {
      this.stats.kills++; this.stats.killsBy[id] = (this.stats.killsBy[id] ?? 0) + 1; this.multi = this.time - this.multiT < 4.5 ? this.multi + 1 : 1; this.multiT = this.time; if (rocket || attacker.vehicle || (cause && cause !== 'spade')) sfx.hit(); /* a bullet has its own hit sound; there is no separate kill sound (Alfons, 2026-12-22) */ this.killMark = 1;
      this.events.push({ type: 'kill', data: victim.name }); this.xp(100, 'KILL');
      if (this.multi > 1) { this.events.push({ type: 'multi', data: this.multi }); this.xp(25 * Math.min(6, this.multi), MULTI[Math.min(5, this.multi)]); this.stats.multi = Math.max(this.stats.multi, this.multi); }
      this.streak++; this.stats.best = Math.max(this.stats.best, this.streak);
      if ([3, 5, 8, 12, 16, 20].includes(this.streak)) this.events.push({ type: 'streak', data: this.streak });
    } else if (victim.team !== 0 && this.time - victim.playerHitT < 6 && this.player.alive) { this.stats.assists++; this.xp(50, 'ASSIST'); }
    if (victim.isPlayer) { this.stats.deaths++; this.killer = attacker; this.streak = 0; this.killcamT = 0; this.camYaw = Math.atan2(attacker.pos.x - victim.pos.x, attacker.pos.z - victim.pos.z); this.events.push({ type: 'died', data: attacker === victim ? 'the lava' : attacker.name }); }
  }

  // ---------- shooting ----------
  /** Ray against units: returns closest unit hit and distance, and whether head. */
  rayUnits(o: THREE.Vector3, d: THREE.Vector3, max: number, ignoreTeam: number) {
    let best: Unit | null = null, bestT = max, head = false;
    for (const u of this.units) {
      if (!u.alive || (ignoreTeam < 0 ? u.id === -1 - ignoreTeam : u.team === ignoreTeam) || u.vehicle) continue;
      const ck = 1 - 0.3 * u.crouch;
      for (const [cy, r, isHead] of [[1.74, 0.23, true], [1.24, 0.42, false], [0.55, 0.34, false]] as const) {
        const cx = u.pos.x - o.x, cyy = u.pos.y + cy * ck - o.y, cz = u.pos.z - o.z;
        const tc = cx * d.x + cyy * d.y + cz * d.z; if (tc < 0) continue;
        const d2 = cx * cx + cyy * cyy + cz * cz - tc * tc; if (d2 > r * r) continue;
        const t = tc - Math.sqrt(r * r - d2);
        if (t < bestT) { bestT = t; best = u; head = isHead; }
      }
    }
    return { unit: best, t: bestT, head };
  }

  /** a bullet stops in the world: mark, chips, and the sound that surface makes (near the player only) */
  private strikeT = 0;
  strike(p: THREE.Vector3, metal = false) {
    const m = this.fx.impact(p, metal ? 'metal' : 'ground'); if (!m) return;
    const d = this.camera.position.distanceTo(p); if (d > 42 || this.time - this.strikeT < 0.035) return; this.strikeT = this.time; sfx.impact(m, d, p);
  }
  private viewLeft: { o: THREE.Object3D; p: THREE.Vector3; r: THREE.Euler; m: THREE.Vector3 } | null = null;
  setViewGun(id: string) {
    const have = gunReady(id.split('|')[0]); if (!have) void loadGun(id.split('|')[0]); /* the gun in your hands is fetched before the rest */ if (this.viewGunId === id && this.viewReady === have) return; this.viewReady = have;
    this.viewGun.clear();
    const sc = this.viewPistol = SECONDARIES.some((w) => w.id === id.split('|')[0]), S = sc ? 0.8 : 0.54;
    const g = buildGun(id, '#8ff8ff', false, '#3f7f9c'); g.rotation.y = Math.PI; g.scale.setScalar(S); // camera looks down -Z
    g.traverse((o) => { (o as THREE.Mesh).renderOrder = 5; });
    this.viewGun.add(g); this.viewGunId = id; this.viewGunGrp = g;
    const ej = new THREE.Object3D(); ej.position.copy(g.userData.eject).multiplyScalar(S).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); ej.name = 'eject'; this.viewGun.add(ej);
    const sg = g.userData.sight; this.sightType = sg.type; this.sightY = sg.y * S; this.sightZ = sg.z * S;
    const m = new THREE.Object3D(); m.position.copy(g.userData.muzzle).multiplyScalar(S).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); m.name = 'muzzle'; this.viewGun.add(m);    // first-person mittens + sleeves in the team colour (right hand on the grip, left on the handguard)
    const arms = buildViewArms(0, this.player?.model.skin), k = 1 / S;
    arms.right.scale.setScalar(k * 0.5); arms.right.position.set(0.005, -0.035, -0.01); arms.right.rotation.set(-0.75, 0.55, 0);
    const mt = g.userData.mount as { under: [number, number] } | null, mz = g.userData.muzzle.z;
    if (sc) { arms.left.scale.setScalar(k * 0.5); arms.left.position.set(0.012, -0.115, 0.0); arms.left.rotation.set(-0.5, -0.75, 0.15); }
    else { arms.left.scale.setScalar(k * 0.5); arms.left.position.set(0.03, (mt ? mt.under[0] : -0.03) - 0.045, (mt ? mt.under[1] : mz * 0.5) - 0.02); arms.left.rotation.set(-1.0, -0.55, 0.4); }
    g.add(arms.right, arms.left);
    // where the left hand goes in a reload: the magazine (or the loading port under the receiver)
    const mag = g.userData.parts?.mag as THREE.Object3D | undefined, mg = (mag?.children[0] as THREE.Mesh | undefined)?.geometry; if (mg && !mg.boundingBox) mg.computeBoundingBox();
    this.viewLeft = { o: arms.left, p: arms.left.position.clone(), r: arms.left.rotation.clone(), m: mg ? new THREE.Vector3(0.01, mg.boundingBox!.min.y + 0.02, (mg.boundingBox!.min.z + mg.boundingBox!.max.z) / 2) : new THREE.Vector3(0.02, -0.08, 0.14) };
  }

  /** where a bot's shot starts for the rules: from its shoulder, whatever the model on screen is doing (far soldiers are not posed) */
  gunPos(u: Unit, out: THREE.Vector3) { return out.set(u.pos.x + Math.sin(u.yaw) * 0.35, u.pos.y + EYE - 0.12 - 0.45 * u.crouch, u.pos.z + Math.cos(u.yaw) * 0.35); }
  muzzlePos(u: Unit, out: THREE.Vector3) {
    if (u.isPlayer && this.firstPerson && this.viewGun.visible) { this.viewGun.getObjectByName('muzzle')!.getWorldPosition(out); return out; }
    // pose the robot for this exact frame first, so the flash sits on the barrel even while moving/turning
    const m = u.model;
    if (!u.vehicle) { m.root.position.copy(u.pos); m.root.rotation.y = u.yaw; m.aim = 1; animateRobot(m, u.walk, u.onGround ? u.moveAmt : 0.2, u.pitch, this.time); }
    m.muzzle.getWorldPosition(out);
    return out;
  }

  reduceShake() { return this.fx.reduceMotion; }

  /** Current cone half-width of the next shot (same formula playerFire uses), for the crosshair. */
  spreadNow() {
    const u = this.player, w = u.prim; if (u.weapon === 1) return 0.01;
    const aim = this.aimZoom > 0.5, moving = u.moveAmt > 0.2 ? 1.4 * (w.steady ?? 1) : 0;
    const rest = w.brace ? (this.braced ? 0.45 : 2.2) : 1 - 0.25 * u.crouch;
    return w.spread * (aim ? aimSpread(w) : hipSpread(w)) * (1 + moving + (u.onGround ? 0 : 2)) * rest + this.bloomV * (aim ? 0.6 : 1) * (w.brace && this.braced ? 0.4 : 1);
  }

  playerFire() {
    const u = this.player;
    if (u.empT > this.time) { u.fireT = 0.4; sfx.dry(); return; } // hit by an enemy EMP
    const camDir = tmpN; this.camera.getWorldDirection(camDir);
    if (u.weapon === 1) {
      if (this.gear.playerUse(u)) return;
      if (u.rockets <= 0) { u.weapon = 0; return; }
      u.rockets--; u.fireT = u.gad.thrown ? 0.7 : 0.9;
      // aim point
      const o = this.camera.position;
      const dist = Math.min(rayHitWorld(o, camDir, 300), this.rayTargets(o, camDir, 300, 0).t);
      const target = tmpV2.copy(o).addScaledVector(camDir, dist);
      const from = this.muzzlePos(u, new THREE.Vector3());
      const dir = target.sub(from).normalize();
      if (u.gad.thrown) { dir.copy(camDir); dir.y += 0.22; dir.normalize(); }
      this.launchRocket(u, from, dir).lock = u.gad.id === 'stinger' ? this.gear.locked : null;
      this.recoil = 1; if (u.gad.thrown) sfx.throw(); else sfx.rocket();
      if (u.rockets <= 0) setTimeout(() => { if (this.player.weapon === 1 && !this.gear.hold()) this.player.weapon = 0; }, 700);
      return;
    }
    if (u.mag <= 0) { this.startReload(u); u.fireT = 0.25; return; }
    const w = u.prim;
    u.mag--; u.fireT = 1 / w.rate + (u.fireT <= 0 && u.fireT > -0.04 ? u.fireT : 0); this.stats.shots++; // what the last frame ran over is taken off, so a gun fires as fast at 60 Hz as at 144
    const spread = this.spreadNow(); // the first shot is accurate; holding the trigger opens it
    this.bloomV = Math.min(0.035, this.bloomV + w.bloom);
    const o = this.camera.position.clone();
    const from = this.muzzlePos(u, new THREE.Vector3());
    if (w.shot) { // a grenade or a bolt that flies: aimed where the crosshair points
      const dist = Math.min(rayHitWorld(o, camDir, 200), this.rayTargets(o, camDir, 200, 0).t), d = o.clone().addScaledVector(camDir, Math.max(4, dist)).sub(from).normalize();
      this.launchRocket(u, from, d, w.shot); this.afterShot(u, w, from, camDir); return;
    }
    let anyHit = false, head = false;
    const dmgTo = new Map<Unit, number>();
    for (let k = 0; k < w.pellets; k++) {
      const d = camDir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread)).normalize();
      const w0 = rayHitWorld(o, d, w.range);
      const hit = this.rayTargets(o, d, w.range, 0);
      const prop = world ? world.rayHit(o, d, Math.min(w0, w.range)) : null;
      const { wt, keep } = prop?.item && prop.t < hit.t ? { wt: w0, keep: 1 } : this.pierce(o, d, w0, w.range, hit.unit || hit.veh || hit.kami || hit.drone ? hit.t : Infinity, w);
      let end: THREE.Vector3;
      if (prop && prop.item && prop.t < hit.t) { // breakable crate / barrel / fence / glass in the way
        end = o.clone().addScaledVector(d, prop.t);
        const b = world.breakItem(prop.item, this.fx); if (b) this.queueBoom(b, u);
        if (prop.item.type === 'barrel') this.strike(end, true);
      } else if (hit.kami && hit.t < wt) {
        end = o.clone().addScaledVector(d, hit.t); this.fpv.hitKami(hit.kami, w.dmg * keep); this.fx.impact(end, 'metal'); anyHit = true;
      } else if (hit.drone && hit.t < wt) {
        end = o.clone().addScaledVector(d, hit.t);
        this.streaks.hitDrone(hit.drone, w.dmg * keep, u); this.fx.impact(end, 'metal');
      } else if (hit.veh && hit.t < wt) {
        end = o.clone().addScaledVector(d, hit.t);
        this.damageVehicle(hit.veh, w.dmg * keep, u, false, w.veh);
        this.fx.impact(end, 'metal'); sfx.clang(0);
      } else if (hit.unit && hit.t < wt) {
        end = o.clone().addScaledVector(d, hit.t);
        const fall = hit.t > w.falloff ? Math.max(0.3, 1 - (hit.t - w.falloff) / (w.falloff * 1.5)) : 1;
        dmgTo.set(hit.unit, (dmgTo.get(hit.unit) || 0) + w.dmg * (hit.head ? w.head : 1) * fall * keep);
        this.fx.impact(end, 'robot', this.teamCol[hit.unit.team]);
        anyHit = true; head = head || hit.head;
      } else {
        end = o.clone().addScaledVector(d, Math.min(wt, w.range));
        if (wt < w.range) this.strike(end);
      }
      if (k < 4 || w.pellets === 1) this.fx.tracer(from, end, 0, fxKind(w));
    }
    for (const [unit, dmg] of dmgTo) {
      if (this.dmgNumbers) this.events.push({ type: 'dmg', data: { p: unit.pos.clone().setY(unit.pos.y + 2.1), n: Math.round(dmg), head } });
      const was = unit.alive;
      this.damage(unit, dmg, u, false, camDir.clone().multiplyScalar(w.pellets > 1 ? 9 : 5));
      if (was && !unit.alive && head) { this.stats.heads++; this.xp(50, 'HEADSHOT'); }
    }
    if (anyHit) { this.hitMarker = head ? 2 : 1; this.stats.hits++; if (head) sfx.headshot(); else sfx.hit(); }
    this.afterShot(u, w, from, camDir);
  }
  /** Follows a bullet that met something at wt through up to two thin walls, until it reaches `until`. keep = the part of the damage that is left. */
  private pierce(o: THREE.Vector3, d: THREE.Vector3, wt: number, max: number, until: number, w: Weapon) {
    let keep = 1; const P = PIERCE[w.kind] ?? PIERCE.pistol;
    for (let n = 0; n < 2 && wt < Math.min(until, max); n++) {
      const f = wallPower(P.reach, wt), g = goThrough(o, d, wt, P.deep * (0.4 + 0.6 * f)); if (!g || g.t >= max || keep * g.keep * P.keep * f < 0.1) break; keep *= g.keep * P.keep * f;
      this.strike(o.clone().addScaledVector(d, wt)); this.strike(o.clone().addScaledVector(d, g.t - 0.01)); // dust on both sides
      const from = o.clone().addScaledVector(d, g.t); wt = g.t + rayHitWorld(from, d, max - g.t); if (until > max) break;
    }
    return { wt, keep };
  }
  /** flash, kick, casing and sound of the player's own shot */
  private afterShot(u: Unit, w: Weapon, from: THREE.Vector3, camDir: THREE.Vector3) {
    this.fx.flash(from, fxKind(w), camDir, true, (this.firstPerson ? 0.16 : 0.8) * (w.kind === 'bow' ? 0.01 : w.sup ? 0.35 : 1)); u.model.kick = 1;
    this.recoil = Math.min(1.6, this.recoil + w.recoil);
    // camera kick that recovers (crosshair climbs a little while firing, then settles)
    const kk = w.kick * (this.aimZoom > 0.5 ? 0.7 : 1) * (w.brace ? (this.braced ? 0.4 : 1.7) : 1 - 0.2 * u.crouch);
    // recoil pattern: steady vertical climb + a lateral drift that sways left/right over the spray, plus a little noise
    this.shotN++; this.kickSide = Math.random() < 0.6 ? 0.5 + Math.random() * 0.5 : -Math.random() * 0.7;
    this.kickP += kk; this.kickY += (Math.sin(this.shotN * 0.55) * 0.45 + (Math.random() - 0.5) * 0.6) * kk; this.viewKick = 1;
    this.heat = Math.min(1, this.heat + 0.09 + w.recoil * 0.1);
    this.ejectShell(u);
    if (!this.reduceShake()) this.fx.shake = Math.min(0.5, this.fx.shake + kk * 4);
    this.mission?.noise(u.pos, !!(w.sup || w.silent));
    sfx.shoot(0, w.sup ? 'sup' : w.id); this.combat = Math.min(1, this.combat + 0.03);
    if (u.mag <= 0) this.startReload(u);
  }

  startReload(u: Unit) { if (u.reloadT > 0 || u.mag === u.prim.mag) return; if (u.isPlayer && !this.autopilot && this.reserve <= 0) { sfx.dry(); return; } u.reloadT = u.prim.reload; if (u.isPlayer) sfx.reload(); }

  launchRocket(u: Unit, from: THREE.Vector3, dir: THREE.Vector3, gad: Gadget = u.gad): Rocket {
    if (gad.thrown) u.model.throwT = 0.5; // throw motion
    let m: THREE.Mesh | undefined;
    if (gad.thrown || gad.bolt) m = this.gear.mesh(gad, u.team);
    else {
      m = this.rocketPool.pop();
      if (!m) { m = new THREE.Mesh(this.rocketGeo, this.rocketMat); m.add(new THREE.Mesh(this.rocketFlameGeo, this.rocketFlameMat)); }
      m.scale.set(1, 1, 1); m.children[0].visible = gad.id !== 'm79'; if (gad.id === 'm79') m.scale.set(0.5, 0.3, 0.5);
      if (gad.id === 'shell') m.scale.set(1.6, 0.8, 1.6);
    }
    m.position.copy(from); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    this.scene.add(m); const r: Rocket = { m, v: dir.clone().multiplyScalar(gad.speed), team: this.side(u), owner: u, t: gad.thrown || gad.bolt ? 8 : 4, gad };
    this.rockets.push(r); return r;
  }
  private endRocket(i: number, keep = false) { const r = this.rockets[i]; this.rockets.splice(i, 1); if (keep) return; if (r.gad.thrown || r.gad.bolt) this.gear.free(r.m); else { this.scene.remove(r.m); this.rocketPool.push(r.m); } }

  /** oil barrels go off a moment after they are broken (chains through other barrels) */
  booms: { p: THREE.Vector3; owner: Unit; t: number; gad: Gadget }[] = [];
  queueBoom(p: THREE.Vector3, owner: Unit, t = 0.18 + Math.random() * 0.12, gad: Gadget = GADGETS[0]) { this.booms.push({ p, owner, t, gad }); }
  explode(p: THREE.Vector3, owner: Unit, gad: Gadget = GADGETS[0]) {
    const R = gad.radius; if (owner.isPlayer) this.mission?.noise(p, false);
    if (world) for (const it of world.inRadius(p, R * 0.8)) { const b = world.breakItem(it, this.fx); if (b) this.queueBoom(b, owner); }
    this.fx.explosion(p, gad.id === 'airbomb' ? 7 : gad.id === 'shell' ? 5 : 4, gad.id === 'grenade' || gad.id === 'm79' ? 'grenade' : gad.id === 'shell' || gad.id === 'airbomb' || gad.id === 'charge' ? 'shell' : 'rocket');
    { const bd = this.camera.position.distanceTo(p); sfx.boom(bd, p); if (bd < 40) this.combat = Math.min(1, this.combat + 0.25); }
    for (const u of this.units) {
      if (!u.alive) continue;
      const d = tmpV.copy(u.pos).setY(u.pos.y + 1).distanceTo(p);
      if (d < R) {
        const push = tmpV2.copy(u.pos).sub(p).setY(0).normalize().multiplyScalar(10).setY(6);
        const wall = u.isPlayer && !lineOfSight(p.x, p.y + 0.4, p.z, u.pos.x, u.pos.y + 1.2, u.pos.z) ? 0.3 : 1; // cover helps the player against blasts
        if (this.foe(owner, u)) this.damage(u, (gad.dmg * (1 - d / R) + 25) * wall, owner, true, push.clone(), gad.id === 'shell' || gad.id === 'airbomb' ? undefined : gad.id);
        if (u.alive && !u.vehicle) { u.vy = Math.max(u.vy, 5 * (1 - d / R)); u.onGround = false; }
      }
    }
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      const vr = R + v.spec.half[2] * 0.6;
      const d = tmpV.copy(v.pos).setY(v.pos.y + v.spec.half[1]).distanceTo(p);
      if (d < vr) this.damageVehicle(v, (gad.dmg * (1 - d / vr) + 40) * gad.vMul, owner, true);
    }
  }

  /** a soldier throws a hand grenade at a place */
  toss(u: Unit, x: number, z: number) {
    const from = this.gunPos(u, new THREE.Vector3()), dx = x - u.pos.x, dz = z - u.pos.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
    const ang = 0.5 * Math.asin(Math.min(1, (NADE.grav * d) / (NADE.speed * NADE.speed))) + (Math.random() - 0.5) * 0.08;
    this.launchRocket(u, from, new THREE.Vector3(Math.sin(a) * Math.cos(ang), Math.sin(ang), Math.cos(a) * Math.cos(ang)), NADE);
  }
  /** a guard of the mission: one of those who are down for good is used again, else a new one */
  newGuard() {
    let u = this.units.find((q) => q.wave && !q.alive && !q.model.root.parent);
    if (!u) { const n = this.units.length; u = this.makeUnit(n, 1, false, BOT_NAMES[n % BOT_NAMES.length]); u.wave = true; this.units.push(u); }
    u.hpMax = undefined; return u;
  }

  botFire(u: Unit, t: Unit) {
    if (u.empT > this.time) { u.fireT = 0.4; return; } // EMP: weapons offline
    const w = u.prim;
    u.fireT = 1 / w.botRate;
    const from = this.gunPos(u, new THREE.Vector3());
    const tp = tmpV.copy(t.pos).setY(t.pos.y + 1.25);
    const dist = from.distanceTo(tp);
    // hit chance from distance, aim settle, target motion
    const tMove = t.vel.length() > 2 ? 1 : 0;
    let chance = (0.85 - dist / (w.botRange * 1.8)) * (1 - u.aimErr * 0.6) * (tMove ? 0.8 : 1);
    if (dist > w.botRange * 1.4) chance *= 0.3;
    if (u.isPlayer && this.novice) chance *= 0.45;
    if (t.isPlayer && this.hero) chance *= DIFF[this.opts.difficulty].chance; // the player is the hero: bots are a bit worse at hitting them
    else if (u.team === 1 && this.hero && !this.race) chance *= DIFF[this.opts.difficulty].team * (CUR.foe ?? 1);
    chance = Math.max(0.04, chance);
    let hit = Math.random() < chance, keep = 1;
    if (hit) { // the bullet still has to get there: rocks, walls, trees and terrain in between stop it
      const dir = tmpV2.copy(tp).sub(from); const len = dir.length(); dir.normalize();
      const wt = rayHitWorld(from, dir, len); if (wt < len - 0.6) { const q = this.pierce(from.clone(), dir.clone(), wt, len, len - 0.6, w); keep = q.keep; hit = q.wt >= len - 0.6; } // a thin wall takes part of the damage
    }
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
      if (wt < len) this.strike(end);
      // near miss on the player: bullet whizz past the head
      if (t.isPlayer && !this.autopilot) {
        const hx = t.pos.x - from.x, hy = t.pos.y + 1.7 - from.y, hz = t.pos.z - from.z; const along = hx * dir.x + hy * dir.y + hz * dir.z;
        if (along > 0 && along < wt) { const cx = from.x + dir.x * along - t.pos.x, cz = from.z + dir.z * along - t.pos.z, cyy = from.y + dir.y * along - t.pos.y - 1.7; const md = Math.hypot(cx, cyy, cz);
          if (md < 2.5 && md > 0.2 && Math.random() < 0.7) { const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw); sfx.whizz(Math.max(-1, Math.min(1, (cx * rx + cz * rz) / md))); } }
      }
    }
    const pdx = from.distanceToSquared(this.camera.position); if (pdx < 3600) this.muzzlePos(u, from); // what you see starts at the barrel
    this.fx.tracer(from, end, u.team, fxKind(w));
    this.fx.flash(from, fxKind(w), tmpV2.copy(end).sub(from).normalize(), pdx < 900); u.model.kick = 1; if (pdx < 900) this.ejectShell(u);
    const pd = this.player.alive ? this.player.pos.distanceTo(u.pos) : 60;
    if (pd < 150 && Math.random() < 0.6) sfx.shoot(pd, w.id, from);
    if (pd < 40) this.combat = Math.min(1, this.combat + 0.04);
    if (hit) { this.damage(t, w.botDmg * keep * (u.dmgMul ?? 1) * (t.isPlayer && this.hero ? DIFF[this.opts.difficulty].dmg : 1), u); if (t.alive) this.fx.impact(end, 'robot', this.teamCol[t.team]); }
    u.mag--; if (u.mag <= 0) { u.reloadT = w.reload + 0.4; }
  }

  // ---------- movement ----------
  moveUnit(u: Unit, wishX: number, wishZ: number, speed: number, dt: number, jump: boolean, accOverride = 0) {
    // uphill on steep ground is slow, cliffs block. Only the ground itself counts: on a bridge the slope far below must not hold anyone back
    const h0 = height(u.pos.x, u.pos.z), under = u.pos.y - h0 > 0.35 ? floorAt(u.pos.x, u.pos.z, u.pos.y) : h0;
    const n = under - h0 < 0.35 ? normalAt(u.pos.x, u.pos.z, tmpN) : tmpN.set(0, 1, 0);
    if (u.kit === 'heavy') speed *= 0.9; if (u.spd) speed *= u.spd;
    let sx = wishX * speed, sz = wishZ * speed;
    let up = -(n.x * wishX + n.z * wishZ); // >0 means going uphill
    if (up > 0.25) { const r = height(u.pos.x + wishX * 1.2, u.pos.z + wishZ * 1.2) - under; up = Math.min(up, r / Math.hypot(r, 1.2)); } // a low lip (the end of a bridge) is a step, not a cliff
    if (up > 0) { const k = Math.max(0, 1 - Math.max(0, up - 0.25) * 2.2); sx *= k; sz *= k; }
    const acc = accOverride || (u.onGround ? (onIce(u.pos.x, u.pos.z, u.pos.y) ? (u.isPlayer ? 2.6 : 6) : 14) : u.jetLand ? 0.6 : 3); // jetpack keeps its forward momentum
    u.vel.x += (sx - u.vel.x) * Math.min(1, acc * dt);
    u.vel.z += (sz - u.vel.z) * Math.min(1, acc * dt);
    if (jump && u.onGround) { u.vy = 7.5; u.onGround = false; }
    const oy = u.pos.y, H = BODY_H - 0.5 * u.crouch;
    let nx = u.pos.x + u.vel.x * dt, nz = u.pos.z + u.vel.z * dt;
    // walls, crates, houses, trees
    const q = pushOut(nx, nz, oy, undefined, H, u.onGround ? STEP_UP : 0.3);
    if (q.hit) { const ex = q.x - nx, ez = q.z - nz, l = Math.hypot(ex, ez); if (l > 1e-5) { const v = (u.vel.x * ex + u.vel.z * ez) / l; if (v < 0) { u.vel.x -= (ex / l) * v; u.vel.z -= (ez / l) * v; } } nx = q.x; nz = q.z; }
    for (const o of obstacles) { // round obstacles (the fort in WAVES)
      const dx = nx - o.x, dz = nz - o.z; const rr = o.r + 0.45;
      if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && oy < o.top - 0.3) { const d = Math.sqrt(d2) || 0.01; nx = o.x + dx / d * rr; nz = o.z + dz / d * rr; }
    }
    // world bounds and water
    const lim = MAP * 0.95;
    nx = Math.max(-lim, Math.min(lim, nx)); nz = Math.max(-lim, Math.min(lim, nz));
    if (height(nx, nz) < WATER + 0.6 && floorAt(nx, nz, oy) < WATER + 0.6) { nx = u.pos.x; nz = u.pos.z; u.vel.x *= -0.2; u.vel.z *= -0.2; }
    u.pos.x = nx; u.pos.z = nz;
    u.vy -= GRAV * dt; let ny = oy + u.vy * dt;
    if (u.vy > 0) { const c = ceilingAt(nx, nz, oy) - H - 0.05; if (ny > c) { ny = Math.max(oy, c); u.vy = 0; } }
    const g = floorAt(nx, nz, u.onGround ? oy : Math.max(oy, ny) - STEP_UP + 0.12);
    if (ny <= g) { u.pos.y = g; u.vy = 0; u.onGround = true; }
    else if (u.onGround && ny - g < 0.6 && u.vy <= 0) { u.pos.y = g; u.vy = 0; } // stick to slopes and stairs going down
    else { u.pos.y = ny; u.onGround = false; }
  }

  /** An enemy and the player do not walk into each other: the eye would end up inside his head and he would not be seen. Each gives way by half; who has a wall behind him leaves it to the other. */
  keepApart() {
    const u = this.player, R = 0.95; if (!u.alive || u.vehicle) return;
    for (const o of this.units) {
      if (o === u || !o.alive || o.vehicle || !this.foe(o, u) || Math.abs(o.pos.y - u.pos.y) > 1.5) continue;
      let dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z, d = Math.hypot(dx, dz); if (d >= R) continue;
      if (d < 0.05) { dx = Math.sin(this.camYaw); dz = Math.cos(this.camYaw); d = 0; } else { dx /= d; dz /= d; }
      const room = (w: Unit, s: number, k: number) => { const x = w.pos.x + dx * s * k, z = w.pos.z + dz * s * k; if (!fits(x, z, w.pos.y) || Math.abs(floorAt(x, z, w.pos.y) - w.pos.y) > STEP_UP) return false; w.pos.x = x; w.pos.z = z; return true; };
      const gap = R - d, him = room(o, 1, gap / 2), me = room(u, -1, him ? gap / 2 : gap); if (him && !me) room(o, 1, gap / 2);
      const v = u.vel.x * dx + u.vel.z * dz; if (v > 0) { u.vel.x -= dx * v; u.vel.z -= dz * v; }
    }
  }

  /** walking direction toward a spot nearby: straight when nothing is in the way, else along a short path around it */
  steerTo(u: Unit, tx: number, tz: number, ty?: number): [number, number] {
    const dx = tx - u.pos.x, dz = tz - u.pos.z, d = Math.hypot(dx, dz) || 1;
    if (d < 0.9) return [dx / d, dz / d];
    if (u.navT <= this.time || Math.abs(u.navX - tx) > 1.5 || Math.abs(u.navZ - tz) > 1.5) {
      u.navX = tx; u.navZ = tz; u.navT = this.time + 0.7 + Math.random() * 0.5;
      u.path = clearWalk(u.pos.x, u.pos.z, u.pos.y, tx, tz) ? null : findPath(u.pos.x, u.pos.z, u.pos.y, tx, tz, ty, this.race || this.mission || u.task ? 7000 : undefined); u.noPath = !u.path && !clearWalk(u.pos.x, u.pos.z, u.pos.y, tx, tz);
    }
    const p = u.path; if (!p || !p.length) return [dx / d, dz / d];
    while (p.length > 1 && Math.hypot(p[0][0] - u.pos.x, p[0][1] - u.pos.z) < 0.75) p.shift();
    const ex = p[0][0] - u.pos.x, ez = p[0][1] - u.pos.z, l = Math.hypot(ex, ez) || 1; return [ex / l, ez / l];
  }
  /** a random standing spot on the flag's own floor, at most r from the pole */
  spotAt(pi: number, x: number, z: number, out: THREE.Vector3) {
    const p = POINTS[pi], y = pointY(pi);
    for (let k = 1; k > 0; k -= 0.2) { const sx = p.x + (x - p.x) * k, sz = p.z + (z - p.z) * k, f = floorAt(sx, sz, y + 0.2); if (Math.abs(f - y) < 2 && fits(sx, sz, f)) return out.set(sx, f, sz); }
    return out.set(p.x + 1, y, p.z + 1);
  }

  // ---------- AI ----------
  /** Pick 1-2 front points: contested points first, then the points on the line between the two territories
   *  (about as far by route from Tide's flags as from Ember's). Both teams get the same fronts so the fights meet. */
  /** point can't be captured right now (FRONTLINE: all but the active one; WAVES: all) */
  locked(i: number) { return this.mode === 'waves' || !!this.mission || (this.mode === 'frontline' && FL_CHAIN[this.flK] !== i); }
  primById(id: string) { return primById(id); }
  endGame(winner: number) { if (this.over) return; this.over = true; this.winner = winner; this.events.push({ type: 'over', data: winner }); }
  /** FRONTLINE: the active point was captured; the line moves toward the losing team and the next point opens (neutral) */
  flCaptured(team: number) {
    const k = this.flK + (team === 0 ? 1 : -1);
    if (k < 0 || k >= FL_CHAIN.length) { this.endGame(team); return; }
    this.flK = k; const s = this.points[FL_CHAIN[k]]; s.owner = -1; s.ctl = 0; this.frontHeld[FL_CHAIN[k]] = 0;
    for (const c of this.crates) if (c.pi === FL_CHAIN[k]) c.lamp.color.set('#aaaaaa');
    this.computeFronts(0); this.computeFronts(1);
    for (const u of this.units) if (!u.isPlayer && !u.squad) { u.goalPoint = -1; u.thinkT = Math.random() * 0.5; }
    this.events.push({ type: 'flmove', data: { point: POINTS[FL_CHAIN[k]].name, team } });
    this.radio(0, team === 0 ? `Push on to ${POINTS[FL_CHAIN[k]].name}!` : `Fall back and hold ${POINTS[FL_CHAIN[k]].name}!`);
  }
  computeFronts(team: number) {
    if (this.mode !== 'conquest') { const f = this.mode === 'waves' ? waveFlag() : FL_CHAIN[this.flK]; this.fronts[team] = [f, f]; this.defendPt[team] = -1; return; }
    if (this.final) { this.fronts[team] = [this.finalPoint]; this.defendPt[team] = -1; return; }
    if (team === 0 || !this.frontScore.length) {
      const terr = (tm: number, i: number) => { if (this.points[i].owner === tm) return 0; let m = routeCost(i, BASES[tm].x, BASES[tm].z); this.points.forEach((s, j) => { if (s.owner === tm) m = Math.min(m, routeCost(i, POINTS[j].x, POINTS[j].z)); }); return m; };
      const cur = [this.fronts[0][0]]; // the shared primary front
      // a front stays a front until one team has held it uncontested for ~45 s (time for a counter-attack)
      this.points.forEach((s, i) => { this.frontHeld[i] = s.owner >= 0 && !s.contested ? this.frontHeld[i] + 2 : 0; });
      const near = (i: number) => Math.min(...cur.map((j) => (i === j ? 0 : routeCost(j, POINTS[i].x, POINTS[i].z))));
      this.frontScore = this.points.map((s, i) => (s.contested ? -1000 : Math.abs(terr(0, i) - terr(1, i)) + (terr(0, i) + terr(1, i)) * 0.15 + near(i) * 0.3)
        - (cur.includes(i) && this.frontHeld[i] < 45 ? 3000 : 0));
    }
    const order = POINTS.map((_, i) => i).sort((a, b) => this.frontScore[a] - this.frontScore[b]);
    // primary front is shared by both teams; the secondary is this team's own best attack target (closest flag it doesn't hold)
    const f = [order[0]];
    const prevSec = this.fronts[team][1];
    let sec = -1, sc = 1e9;
    this.points.forEach((s, i) => {
      if (i === f[0] || (s.owner === team && !s.contested)) return;
      let m = routeCost(i, BASES[team].x, BASES[team].z) + 60; this.points.forEach((q, j) => { if (q.owner === team) m = Math.min(m, routeCost(i, POINTS[j].x, POINTS[j].z)); });
      if (s.contested) m -= 300; if (i === prevSec) m -= 25;
      if (m < sc) { sc = m; sec = i; }
    });
    f.push(sec >= 0 ? sec : order[1]);
    this.fronts[team] = f;
    // defend: an own point that is contested or has enemies on it, not already a front
    let dp = -1; this.points.forEach((s, i) => { if (s.owner === team && (s.contested || s.present[1 - team] > 0) && !f.includes(i)) dp = i; });
    this.defendPt[team] = dp;
  }
  frontScore: number[] = []; frontHeld = [0, 0, 0, 0, 0];
  /** the point this bot should be heading for, from its role and the team's fronts */
  wantPoint(u: Unit) {
    if (this.race || this.mission) return 2;
    const o = this.tactics.orderOf(u); if (o) return o.pt;
    const f = this.fronts[u.team];
    if (u.role === 1 && f.length > 1) return f[1];
    if (u.role === 2 && this.defendPt[u.team] >= 0) return this.defendPt[u.team];
    return f[0];
  }

  pickGoal(u: Unit) {
    { const own = this.race ?? this.mission; if (own) { own.goal(u); return; } }
    if (u.task) { u.goal.copy(u.task); u.goalPoint = this.wantPoint(u); u.ordV = this.tactics.orderOf(u)?.v ?? u.ordV; return; }
    const o = this.tactics.orderOf(u);
    if (o) { u.goalPoint = o.pt; { this.tactics.goalFor(u, o, u.goal); if (o.tactic !== 'overwatch') this.spotAt(o.pt, u.goal.x, u.goal.z, u.goal); } u.ordV = o.v; u.wpOn = o.wp; u.flank = 0; return; }
    u.wpOn = false;
    const best = this.wantPoint(u);
    u.goalPoint = best;
    const p = POINTS[best];
    const a = Math.random() * Math.PI * 2, r = Math.random() * p.r * 0.7;
    this.spotAt(best, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, u.goal);
    // some of a group heading to the same point take a flanking route (groups of 3+)
    const same = this.units.filter((o) => o.alive && o.team === u.team && o.goalPoint === u.goalPoint && !o.isPlayer).length;
    u.flank = same >= 3 && Math.random() < 0.45 ? (Math.random() < 0.5 ? -1 : 1) : 0;
  }

  findTarget(u: Unit, range = 95) {
    let best: Unit | null = null, bd = range;
    const ex = u.pos.x, ey = u.pos.y + (u.vehicle ? 2.5 : EYE), ez = u.pos.z;
    // facing check: bots see mostly forward, but hear close enemies
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    for (const e of this.units) {
      if (!e.alive || !this.foe(u, e)) continue;
      const dx = e.pos.x - ex, dz = e.pos.z - ez; const d0 = Math.hypot(dx, dz);
      const d = e.vehicle && e.vehicle.spec.kind === 'mech' ? d0 * 0.4 : d0; // everyone goes for the mech
      if (d > bd) continue;
      const dot = (dx * fx + dz * fz) / (d0 || 1);
      if (dot < -0.1 && d0 > 18 && e.markT < this.time && this.streaks.spyT[u.team] < this.time) continue;
      if (!lineOfSight(ex, ey, ez, e.pos.x, e.pos.y + 1.4, e.pos.z)) continue;
      best = e; bd = d;
    }
    return best;
  }

  /** Fire the vehicle's weapon along dir (world). */
  vehicleFire(v: Vehicle, u: Unit, dir: THREE.Vector3, aimOrigin?: THREE.Vector3) {
    const s = v.spec;
    if (v.reloadT > 0 || v.fireT > 0) return;
    const from = new THREE.Vector3(); v.muzzle.getWorldPosition(from);
    v.fireT = 1 / s.rate;
    if (s.shell) {
      this.launchRocket(u, from, dir, SHELL);
      this.fx.flash(from, 'cannon', dir); this.fx.smoke(from, 1.2); v.recoil = 1; v.bsmoke = 2.5;
      sfx.boom(this.player.pos.distanceTo(from) + 25, from);
      if (u.isPlayer) this.recoil = 1.5;
      return;
    }
    v.mag--; if (v.mag <= 0) { v.reloadT = s.reload; v.mag = s.mag; }
    const sp = s.spread * (u.isPlayer ? 0.4 : 1); // player aims through the crosshair: tight cone
    const d = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * sp, (Math.random() - 0.5) * 2 * sp, (Math.random() - 0.5) * 2 * sp)).normalize();
    const o = aimOrigin ?? from;
    const wt = rayHitWorld(o, d, 220);
    const hit = this.rayTargets(o, d, 220, this.side(u));
    let end: THREE.Vector3;
    if (hit.drone && hit.t < wt) { end = o.clone().addScaledVector(d, hit.t); this.streaks.hitDrone(hit.drone, s.dmg, u); this.fx.impact(end, 'metal'); }
    else if (hit.veh && hit.t < wt) { end = o.clone().addScaledVector(d, hit.t); this.damageVehicle(hit.veh, s.dmg, u, false); this.fx.impact(end, 'metal'); }
    else if (hit.unit && hit.t < wt) {
      end = o.clone().addScaledVector(d, hit.t);
      this.damage(hit.unit, s.dmg * (hit.unit.isPlayer && this.hero ? 0.6 : 1), u);
      if (u.isPlayer) { this.hitMarker = 1; sfx.hit(); }
      this.fx.impact(end, 'robot', this.teamCol[hit.unit.team]);
    } else { end = o.clone().addScaledVector(d, Math.min(wt, 220)); if (wt < 220) this.fx.impact(end, 'ground'); }
    this.fx.tracer(from, end, u.team, 'rifle'); this.fx.flash(from, 'mg', d, u.isPlayer);
    const pd = this.player.pos.distanceTo(from); if (u.isPlayer || Math.random() < 0.5) sfx.shoot(pd, 'mg', from);
  }

  updateBotVehicle(u: Unit, dt: number) {
    const v = u.vehicle!; if (v.spec.kind === 'truck') return; // driven by moments.ts
    if ((v.empT ?? 0) > this.time && !isAir(v)) { v.speed *= Math.max(0, 1 - dt * 2); if (v.spec.kind === 'boat') driveBoat(v, 0, 0, dt); else driveVehicle(v, 0, 0, dt); return; } // EMP: dead engine
    if (v.spec.kind === 'heli') { this.helis.bot(u, v, dt); return; }
    if (v.spec.kind === 'jet') { this.jets.bot(u, v, dt); return; }
    if (v.spec.kind === 'boat') { this.boats.bot(u, v, dt); return; }
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.35 + Math.random() * 0.2;
      if (u.target && (!u.target.alive || u.target.pos.distanceTo(u.pos) > 110 || !lineOfSight(v.pos.x, v.pos.y + 2.5, v.pos.z, u.target.pos.x, u.target.pos.y + 1.4, u.target.pos.z))) u.target = null;
      const nt = this.findTarget(u, 110);
      if (nt && nt !== u.target) {
        if (!u.target && !nt.isPlayer) { const dir = WINDS[Math.round(((Math.atan2(nt.pos.x - u.pos.x, -(nt.pos.z - u.pos.z)) / Math.PI) * 4 + 8) % 8) % 8], up = nt.pos.y - u.pos.y > 3; this.say(u, 'contact', nt.vehicle ? [`${cap1(nt.vehicle.spec.name)}, ${dir}!`] : up ? [`Contact ${dir}, up high!`, `Shooter above us, ${dir}!`] : [`Contact, ${dir}!`, `Enemy to the ${dir}!`, `I see them, ${dir}.`], 14); }
        u.target = nt; u.aimErr = 1;
      }
      if (u.cover && u.target) u.blind = !lineOfSight(u.pos.x, u.pos.y + EYE, u.pos.z, u.target.pos.x, u.target.pos.y + 1.4, u.target.pos.z); else u.blind = false;
      if (u.goalPoint !== this.wantPoint(u)) this.pickGoal(u);
    }
    if (u.goalPoint < 0) this.pickGoal(u);
    // driving
    const pt = POINTS[u.goalPoint];
    const dg = Math.hypot(pt.x - v.pos.x, pt.z - v.pos.z);
    let throttle = 0, steer = 0;
    if (u.revT > 0) { u.revT -= dt; throttle = -1; steer = u.strafe; }
    else if (dg > pt.r * 0.6) {
      const f = flowDir(u.goalPoint, v.pos.x, v.pos.z, true, v.pos.y);
      let dx0 = f ? f[0] : pt.x - v.pos.x, dz0 = f ? f[1] : pt.z - v.pos.z; const l0 = Math.hypot(dx0, dz0) || 1; dx0 /= l0; dz0 /= l0;
      // steer around rocks and walls ahead
      const clear = v.spec.half[0] + 1.6;
      for (const o of obstacles) {
        const ox = o.x - v.pos.x, oz = o.z - v.pos.z; const od = Math.hypot(ox, oz);
        if (od > o.r + clear + 5 || v.pos.y > o.top) continue;
        const ahead = ox * dx0 + oz * dz0; if (ahead < -1) continue;
        const side = ox * dz0 - oz * dx0;
        const k = Math.max(0, (o.r + clear + 5 - od) / 5) * 1.8;
        const sg = Math.sign(side || 1);
        dx0 += dz0 * sg * k; dz0 -= dx0 * sg * k;
        const l = Math.hypot(dx0, dz0) || 1; dx0 /= l; dz0 /= l;
      }
      const want = Math.atan2(dx0, dz0);
      const d = angDiff(v.yaw, want);
      steer = Math.max(-1, Math.min(1, -d * 2.2));
      throttle = Math.abs(d) < 1.0 ? 1 : 0.35;
      if (u.target && v.spec.kind === 'tank' && u.target.pos.distanceTo(v.pos) < 70) throttle *= 0.25;
      if (dg < 30) throttle *= 0.6;
      if (Math.abs(v.speed) < 1 && throttle > 0.3) { u.vStuck += dt; if (u.vStuck > 1.2) { u.vStuck = 0; u.revT = 1.8 + Math.random(); u.strafe = d > 0 ? 1 : -1; } } else u.vStuck = 0;
    }
    driveVehicle(v, throttle, steer, dt);
    u.pos.copy(v.pos); u.yaw = v.yaw;
    // turret
    if (v.reloadT > 0) v.reloadT -= dt;
    v.fireT -= dt;
    if (u.target) {
      const t = u.target;
      const from = new THREE.Vector3(); v.muzzle.getWorldPosition(from);
      const tp = t.pos.clone(); tp.y += t.vehicle ? 1 : 1.2;
      const dx = tp.x - from.x, dz = tp.z - from.z, dist = Math.hypot(dx, dz);
      let pitch = Math.atan2(tp.y - from.y, dist);
      if (v.spec.shell) pitch += Math.atan(5 * dist / (2 * 120 * 120)); // gravity drop
      const want = Math.atan2(dx, dz);
      aimTurret(v, want, pitch, dt);
      u.aimErr = Math.max(0, u.aimErr - dt * 0.8);
      const aligned = Math.abs(angDiff(v.tYaw, want)) < (v.spec.shell ? 0.05 : 0.15);
      if (aligned && v.fireT <= 0 && v.reloadT <= 0) {
        const err = (v.spec.shell ? 0.012 : 0.03) * (0.4 + u.aimErr + dist / 120) * (t.isPlayer && this.hero ? 1.5 : 1);
        const dir = new THREE.Vector3(Math.sin(v.tYaw) * Math.cos(v.tPitch), Math.sin(v.tPitch), Math.cos(v.tYaw) * Math.cos(v.tPitch));
        dir.x += (Math.random() - 0.5) * 2 * err; dir.y += (Math.random() - 0.5) * err; dir.z += (Math.random() - 0.5) * 2 * err;
        this.vehicleFire(v, u, dir.normalize());
        if (v.spec.shell) v.fireT = v.spec.reload + Math.random();
      }
    } else aimTurret(v, v.yaw, 0, dt);
  }

  updateBot(u: Unit, dt: number) {
    if (this.mission && u.team === 1) { this.mission.guard(u, dt); return; }
    if (u.vehicle) { this.updateBotVehicle(u, dt); return; }
    if (u.claim) {
      const v = u.claim;
      u.claimT = (u.claimT ?? 0) + dt;
      if (!v.alive || v.driver || v.claimedBy !== u) u.claim = null;
      else if (u.claimT > 12) { v.claimedBy = null; u.claim = null; } // never reached it (fighting / blocked): let someone else take it
      else {
        const dx = v.pos.x - u.pos.x, dz = v.pos.z - u.pos.z, d = Math.hypot(dx, dz);
        if (d < 3.5 + v.spec.half[2]) { this.enterVehicle(u, v); return; }
        if (!u.target) {
          const [wx, wz] = this.steerTo(u, v.pos.x, v.pos.z, v.pos.y); u.yaw = turn(u.yaw, Math.atan2(wx, wz), dt * 6);
          this.moveUnit(u, wx, wz, 7.6, dt, false);
          return;
        }
      }
    }
    if (this.kits.botRepair(u, dt)) { u.thinkT -= dt; if (u.thinkT <= 0) { u.thinkT = 0.4; const nt = this.findTarget(u); if (nt) u.target = nt; } return; }
    u.thinkT -= dt;
    if (u.thinkT <= 0) {
      u.thinkT = 0.3 + Math.random() * 0.2;
      if (u.target && (!u.target.alive || u.target.pos.distanceTo(u.pos) > 90 || (!u.cover && !lineOfSight(u.pos.x, u.pos.y + EYE, u.pos.z, u.target.pos.x, u.target.pos.y + 1.4, u.target.pos.z)))) { u.target = null; u.cover = null; }
      const nt = this.findTarget(u);
      if (nt && nt !== u.target) { u.target = nt; u.aimErr = 1; }
      if (u.squad && this.player.alive && !this.autopilot) this.squadGoal(u);
      else if (u.goalPoint !== this.wantPoint(u) || (this.tactics.orderOf(u)?.v ?? u.ordV) !== u.ordV) this.pickGoal(u);
      // stuck detection
      const moved = Math.hypot(u.pos.x - u.lastX, u.pos.z - u.lastZ);
      if (moved < 0.3 && !u.target && Math.hypot(u.goal.x - u.pos.x, u.goal.z - u.pos.z) > 1.5) { u.stuckT += 0.4; if (u.stuckT > 1.2) { u.detour = (Math.random() < 0.5 ? -1 : 1) * 1.3; u.stuckT = 0; if (u.onGround) u.vy = 7; (this.race ?? this.mission)?.goal(u); } }
      else u.stuckT = 0;
      u.lastX = u.pos.x; u.lastZ = u.pos.z;
    }
    if (u.goalPoint < 0) this.pickGoal(u);
    let wishX = 0, wishZ = 0, speed = 6.4, crouch = false;
    const dxg = u.goal.x - u.pos.x, dzg = u.goal.z - u.pos.z; const dg = Math.hypot(dxg, dzg);
    if (u.target) {
      const t = u.target;
      const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      u.yaw = turn(u.yaw, want, dt * 7);
      u.pitch = Math.atan2(t.pos.y - u.pos.y, d);
      u.aimErr = Math.max(0, u.aimErr - dt * 1.2);
      // anti-vehicle: fire rockets at enemy vehicles
      this.gear.bot(u, t, d, want, dt);
      if (t.vehicle && u.rockets > 0 && u.gad.id === 'rocket' && d < 75 && u.fireT <= -0.5 && Math.abs(angDiff(u.yaw, want)) < 0.2 && u.aimErr < 0.4) {
        const from = this.gunPos(u, new THREE.Vector3());
        const tp = t.pos.clone(); tp.y += 1;
        tp.x += (Math.random() - 0.5) * d * 0.05; tp.z += (Math.random() - 0.5) * d * 0.05;
        this.launchRocket(u, from, tp.sub(from).normalize());
        u.rockets--; u.fireT = 1.4;
        if (this.player.pos.distanceTo(u.pos) < 80) sfx.rocket(u.pos, this.player.pos.distanceTo(u.pos));
      }
      // grenade into a cluster of enemies
      u.nadeCd -= dt;
      if (u.nades > 0 && u.nadeCd <= 0 && !t.vehicle && d > 9 && d < 30 && Math.abs(angDiff(u.yaw, want)) < 0.3) {
        let n = 0; for (const e of this.units) if (e.alive && e.team === t.team && !e.vehicle && Math.abs(e.pos.x - t.pos.x) < 5 && Math.abs(e.pos.z - t.pos.z) < 5) n++;
        if (n >= 2) {
          this.toss(u, t.pos.x, t.pos.z); u.nades--; u.nadeCd = 10; this.say(u, 'nade', ['Grenade out!', 'Throwing a grenade!'], 20);
          if (u.team === 1 && this.player.alive && Math.hypot(t.pos.x - this.player.pos.x, t.pos.z - this.player.pos.z) < 9) { const m = this.units.find((q) => q.alive && q.team === 0 && !q.isPlayer && q.pos.distanceToSquared(this.player.pos) < 400); if (m) this.say(m, 'getback', ['Grenade! Get back!', 'Grenade, move!'], 12); }
          sfx.deploy(this.player.pos.distanceTo(u.pos), u.pos);
        } else u.nadeCd = 1.5;
      }
      // cover: find a wall/rock between us and the target, hide behind it and lean out to shoot
      u.coverCheck -= dt; u.coverT -= dt;
      if (u.cover && (u.coverT <= 0 || d < 8)) u.cover = null;
      if (u.cover && !u.peek && (u.peeks >= u.peekMax || (u.lastHurt > u.coverAt && this.time - u.lastHurt < 0.6))) { // found out: do not lean out of the same corner again, move
        const old = u.cover; u.cover = null; const nc = this.findCover(u, t, old); if (nc) { u.cover = nc; u.coverT = 6 + Math.random() * 6; this.say(u, 'move', ['Moving, cover me!', 'Changing position!'], 26); } else u.coverCheck = 1; u.coverAt = this.time; u.peeks = 0; u.peek = false; u.peekT = 0.5; }
      if (!u.cover && u.coverCheck <= 0 && !u.squad) { u.coverCheck = 1.5 + Math.random(); if (d > 14 && Math.random() < 0.6) { u.cover = this.findCover(u, t); if (u.cover) { u.coverT = 8 + Math.random() * 8; u.peek = false; u.peekT = 0.6; u.peeks = 0; u.peekMax = 2 + Math.floor(Math.random() * 3); u.coverAt = this.time; } } }
      let canShoot = true;
      if (u.cover) {
        const c = u.cover; u.peekT -= dt;
        if (u.peekT <= 0) { u.peek = !u.peek; if (u.peek) u.peeks++; u.peekT = u.peek ? 1.4 + Math.random() * 1.3 : 0.7 + Math.random() * 0.8; }
        const tx = u.peek ? c.px : c.x, tz = u.peek ? c.pz : c.z, ddx = tx - u.pos.x, ddz = tz - u.pos.z, dd = Math.hypot(ddx, ddz);
        if (dd > 0.2) [wishX, wishZ] = dd > 2 ? this.steerTo(u, tx, tz) : [ddx / dd, ddz / dd];
        crouch = c.low && !u.peek && dd < 1.5;
        speed = dd > 2 ? 6.4 : 3.2;
        if (!u.peek && Math.hypot(c.x - u.pos.x, c.z - u.pos.z) < 1.2) { canShoot = false; if (u.mag < u.prim.mag * 0.6 && u.reloadT <= 0) { u.reloadT = u.prim.reload; this.say(u, 'reload', ['Reloading!', 'Changing mags!'], 30); } }
        if (u.blind) canShoot = false; // smoke or leaves in between: hold fire like a person would
      } else {
        // strafe sideways while fighting, sometimes push forward
        u.strafeT -= dt; if (u.strafeT <= 0) { u.strafeT = 0.6 + Math.random() * 1.2; u.strafe = Math.random() < 0.5 ? -1 : 1; if (Math.random() < 0.25) u.strafe = 0; }
        const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
        wishX = fz * u.strafe; wishZ = -fx * u.strafe;
        if (d > Math.min(35, u.prim.botRange * 0.6)) { wishX += fx * 0.8; wishZ += fz * 0.8; }
        // keep pushing toward the front while trading shots far from it (fights happen at the fronts, not in the fields)
        const ord = this.tactics.orderOf(u);
        if (ord && ord.tactic === 'overwatch' && !u.wpOn) { /* overwatch holds its spot and covers the attack */ }
        else if (ord && u.wpOn && !u.cover) { const wx = ord.wx - u.pos.x, wz = ord.wz - u.pos.z, wd = Math.hypot(wx, wz); if (wd < 7) u.wpOn = false; else { wishX += (wx / wd) * 0.8; wishZ += (wz / wd) * 0.8; } }
        else if (u.task) { const f = this.steerTo(u, u.task.x, u.task.z, u.task.y); wishX += f[0] * 0.9; wishZ += f[1] * 0.9; }
        else if (!this.race && !this.mission && !u.squad && !u.cover) { const pt = POINTS[u.goalPoint], pd = Math.hypot(pt.x - u.pos.x, pt.z - u.pos.z); if (pd > pt.r + 6) { const f = flowDir(u.goalPoint, u.pos.x, u.pos.z, false, u.pos.y, u.lane); if (f) { const k = pd > 40 ? 0.9 : 0.6; wishX += f[0] * k; wishZ += f[1] * k; } } }
        speed = 4.2;
      }
      // shooting
      u.fireT -= dt;
      if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; }
      else if (canShoot && Math.abs(angDiff(u.yaw, want)) < 0.25) {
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
        const ord = this.tactics.orderOf(u);
        if (this.race || this.mission) { [dirX, dirZ] = this.steerTo(u, u.goal.x, u.goal.z, u.goal.y); if (u.noPath) (this.race ?? this.mission)!.goal(u); }
        else if (u.task) { [dirX, dirZ] = this.steerTo(u, u.task.x, u.task.z, u.task.y); if (u.noPath) u.task = null; }
        else if (u.wpOn && ord) {
          // tactic waypoint first (flank route / overwatch spot), straight there; then on to the point
          const wx = ord.wx - u.pos.x, wz = ord.wz - u.pos.z, wd = Math.hypot(wx, wz);
          if (wd < 7) u.wpOn = false; else { const d = this.steerTo(u, ord.wx, ord.wz); if (u.noPath) u.wpOn = false; else [dirX, dirZ] = d; }
        } else if (ord && ord.tactic === 'overwatch') [dirX, dirZ] = this.steerTo(u, u.goal.x, u.goal.z);
        else if (!(u.squad && this.squadOrder !== 'attack' && this.player.alive) && (Math.hypot(pt.x - u.pos.x, pt.z - u.pos.z) > pt.r + 2 || Math.abs(pointY(u.goalPoint) - u.pos.y) > 2.5)) {
          const f = flowDir(u.goalPoint, u.pos.x, u.pos.z, false, u.pos.y, u.lane);
          if (f) { dirX = f[0]; dirZ = f[1]; }
          // flankers swing wide on the approach instead of walking straight in
          const pd = Math.hypot(pt.x - u.pos.x, pt.z - u.pos.z);
          if (u.flank && pd > pt.r + 8 && pd < 60) { const k = 0.6 * Math.min(1, (pd - pt.r - 8) / 12); const ox = dirX, oz = dirZ; if (clearWalk(u.pos.x, u.pos.z, u.pos.y, u.pos.x + (ox + oz * u.flank * k) * 4, u.pos.z + (oz - ox * u.flank * k) * 4)) { dirX += oz * u.flank * k; dirZ -= ox * u.flank * k; } }
        } else [dirX, dirZ] = this.steerTo(u, u.goal.x, u.goal.z, u.goal.y);
        // avoid obstacles ahead
        for (const o of obstacles) {
          const ox = o.x - u.pos.x, oz = o.z - u.pos.z; const od = Math.hypot(ox, oz);
          if (od > o.r + 3) continue;
          const ahead = ox * dirX + oz * dirZ; if (ahead < 0) continue;
          const side = ox * dirZ - oz * dirX; // >0 obstacle on the left
          const k = (o.r + 2.5 - od) / 2.5;
          if (k > 0) { dirX += dirZ * Math.sign(side || 1) * k * 1.5; dirZ -= dirX * Math.sign(side || 1) * k * 1.5; }
        }
        // groups: followers close up on their leader while travelling, the leader eases off for stragglers
        const ld = u.lead;
        if (ld && ld.alive && !ld.vehicle && ld.goalPoint === u.goalPoint && Math.hypot(pt.x - ld.pos.x, pt.z - ld.pos.z) > pt.r + 6) {
          const lx = ld.pos.x - u.pos.x, lz = ld.pos.z - u.pos.z, l2 = Math.hypot(lx, lz);
          if (l2 > 6 && l2 < 40 && Math.abs(ld.pos.y - u.pos.y) < 2 && clearWalk(u.pos.x, u.pos.z, u.pos.y, u.pos.x + (lx / l2) * 5, u.pos.z + (lz / l2) * 5)) { const k = Math.min(1, (l2 - 6) / 10); dirX = dirX * (1 - k) + (lx / l2) * k; dirZ = dirZ * (1 - k) + (lz / l2) * k; }
        }
        if (u.detour) { const ddx = dirX, ddz = dirZ; dirX = ddx + ddz * u.detour; dirZ = ddz - ddx * u.detour; u.detour *= Math.pow(0.4, dt); if (Math.abs(u.detour) < 0.05) u.detour = 0; }
        const l = Math.hypot(dirX, dirZ) || 1; wishX = dirX / l; wishZ = dirZ / l;
        u.yaw = turn(u.yaw, Math.atan2(wishX, wishZ), dt * 5);
        u.pitch *= 0.9;
        speed = dg > 30 ? 7.6 : 6.2; // sprint when far
        if (!u.lead && u.grp >= 0 && dg > 30) { const g = this.groups[u.team][u.grp]; if (g && g.some((m) => m !== u && m.alive && !m.vehicle && m.lead === u && m.pos.distanceToSquared(u.pos) > 14 * 14)) speed = 5.4; }
      } else if (this.race || this.mission) (this.race ?? this.mission)!.goal(u);
      else if (u.task) { /* stands by the crate or the gun */ }
      else if (!(u.squad && this.squadOrder !== 'attack') && Math.random() < dt * 0.5) {
        const o = this.tactics.orderOf(u);
        if (o) { this.tactics.goalFor(u, o, u.goal); if (o.tactic !== 'overwatch') this.spotAt(o.pt, u.goal.x, u.goal.z, u.goal); }
        else { const p = POINTS[u.goalPoint]; const a = Math.random() * Math.PI * 2, r = Math.random() * p.r * 0.8; this.spotAt(u.goalPoint, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, u.goal); }
      }
      this.gear.botIdle(u, dt);
      if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) u.mag = u.prim.mag; } else if (u.mag < u.prim.mag * 0.5) u.reloadT = u.prim.reload;
    }
    // nobody strafes off a roof or a bridge
    if (u.target && u.onGround && (wishX || wishZ)) { const l = Math.hypot(wishX, wishZ), f = floorAt(u.pos.x + (wishX / l) * 1.1, u.pos.z + (wishZ / l) * 1.1, u.pos.y); if (f < u.pos.y - 1.3) { u.strafe = -u.strafe; wishX = wishZ = 0; } }
    u.crouch += ((crouch ? 1 : 0) - u.crouch) * Math.min(1, dt * 8);
    this.moveUnit(u, wishX, wishZ, speed, dt, false);
  }

  /** A spot behind cover (relative to the target) within 10 m, plus a lean-out spot beside it with line of sight. */
  findCover(u: Unit, t: Unit, not: Unit['cover'] = null) {
    let best: Unit['cover'] = null, bd = 10; const y0 = u.pos.y, tried = new Set<number>();
    for (let gx = -8; gx <= 8; gx += 4) for (let gz = -8; gz <= 8; gz += 4) for (const o of near(u.pos.x + gx, u.pos.z + gz)) {
      if (tried.has(o.id)) continue; tried.add(o.id);
      const top = o.y + o.hy - y0; if (o.ramp || top < 0.9 || o.y - o.hy > y0 + 0.4 || Math.max(o.hx, o.hz) > 3.4 || Math.max(o.hx, o.hz) < 0.4) continue;
      let ax = o.x - t.pos.x, az = o.z - t.pos.z; const al = Math.hypot(ax, az); if (al < 10) continue; ax /= al; az /= al;
      const ext = (x: number, z: number) => Math.min(o.hx / Math.max(1e-3, Math.abs(x * o.c - z * o.s)), o.hz / Math.max(1e-3, Math.abs(x * o.s + z * o.c)));
      const e = ext(ax, az) + 0.6, x = o.x + ax * e, z = o.z + az * e, du = Math.hypot(x - u.pos.x, z - u.pos.z); if (du > bd) continue;
      const f = floorAt(x, z, y0 + 0.5); if (Math.abs(f - y0) > 1.6 || height(x, z) < WATER + 0.6 || !fits(x, z, f)) continue;
      const low = top < 1.55, ty = t.pos.y + 1.4;
      if (low) { if (lineOfSight(x, f + EYE, z, t.pos.x, ty, t.pos.z) && !lineOfSight(x, f + 0.8, z, t.pos.x, ty, t.pos.z)) { if (!not || Math.hypot(x - not.x, z - not.z) > 2.5) { best = { x, z, px: x, pz: z, low }; bd = du; } } continue; }
      if ((not && Math.hypot(x - not.x, z - not.z) < 2.5) || lineOfSight(x, f + 1.2, z, t.pos.x, ty, t.pos.z)) continue;
      for (const sd of [1, -1]) { const w = ext(az * sd, -ax * sd) + 0.7, px = x + az * sd * w, pz = z - ax * sd * w; if (fits(px, pz, f) && lineOfSight(px, f + EYE, pz, t.pos.x, ty, t.pos.z)) { best = { x, z, px, pz, low }; bd = du; break; } }
    }
    return best;
  }

  squadGoal(u: Unit) {
    const i = this.squad.indexOf(u);
    if (this.squadOrder === 'attack' && this.squadPoint >= 0) {
      if (u.goalPoint !== this.squadPoint) { u.goalPoint = this.squadPoint; const p = POINTS[this.squadPoint]; const a = Math.random() * 6.28; this.spotAt(this.squadPoint, p.x + Math.cos(a) * p.r * 0.5, p.z + Math.sin(a) * p.r * 0.5, u.goal); }
      return;
    }
    const base = this.squadOrder === 'hold' ? this.squadHold : this.player.pos;
    const ang = (this.squadOrder === 'hold' ? 0 : this.player.yaw) + Math.PI + (i - 1) * 0.7;
    const r = this.squadOrder === 'hold' ? 3 : 4.5;
    u.goal.set(base.x + Math.sin(ang) * r, base.y, base.z + Math.cos(ang) * r);
    // keep a valid nearest point for the code paths that need one
    let best = 0, bd = 1e9; POINTS.forEach((p, k) => { const d = Math.hypot(p.x - u.pos.x, p.z - u.pos.z); if (d < bd) { bd = d; best = k; } });
    u.goalPoint = best;
  }

  /** Squad order from the player: attack the flag closest to the crosshair, follow, or hold here. */
  orderSquad(order: SquadOrder) {
    this.squadOrder = order;
    if (order === 'attack') {
      const cd = new THREE.Vector3(); this.camera.getWorldDirection(cd);
      let best = -1, bs = -2;
      POINTS.forEach((p, k) => { const dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z, l = Math.hypot(dx, dz) || 1; const s = (dx * cd.x + dz * cd.z) / l / Math.hypot(cd.x, cd.z); if (s > bs) { bs = s; best = k; } });
      this.squadPoint = best;
      this.events.push({ type: 'order', data: `SQUAD: ATTACK POINT ${POINTS[best].name}` });
    } else if (order === 'hold') { this.squadHold.copy(this.player.pos); this.events.push({ type: 'order', data: 'SQUAD: HOLD THIS POSITION' }); }
    else this.events.push({ type: 'order', data: 'SQUAD: FOLLOW ME' });
    for (const u of this.squad) { u.thinkT = 0; u.goalPoint = -1; if (order !== 'attack') this.squadGoal(u); else if (u.alive) this.squadGoal(u); }
    sfx.click();
  }

  updatePlayerVehicle(u: Unit, dt: number) {
    const v = u.vehicle!;
    const sens = 0.0022 * this.sensitivity * (this.aimZoom > 0.5 ? 0.5 : 1);
    this.camYaw -= input.lookX * sens; this.camPitch -= input.lookY * sens;
    this.swayX += input.lookX * sens * 0.6; this.swayY += input.lookY * sens * 0.6;
    input.lookX = 0; input.lookY = 0;
    const lim = v.spec.kind === 'jet' ? 1.1 : 0.6; this.camPitch = Math.max(-lim, Math.min(lim, this.camPitch));
    const k = input.keys;
    let th = input.moveY, st = input.moveX;
    if (k.has('KeyW') || k.has('ArrowUp')) th += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) th -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) st -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) st += 1;
    th = Math.max(-1, Math.min(1, th)); st = Math.max(-1, Math.min(1, st));
    const empd = (v.empT ?? 0) > this.time; if (empd) { th = 0; st = 0; }
    if (v.spec.kind === 'boat') driveBoat(v, th, st, dt);
    else if (!isAir(v)) driveVehicle(v, th, st, dt);
    u.pos.copy(v.pos); u.yaw = this.camYaw;
    // turret follows where the camera looks: aim at the point under the crosshair
    const o = this.camera.position, cd = new THREE.Vector3(); this.camera.getWorldDirection(cd);
    const dist = Math.min(rayHitWorld(o, cd, 300), this.rayTargets(o, cd, 300, u.team).t);
    const aimP = o.clone().addScaledVector(cd, Math.max(8, dist)); this.vAim = aimP;
    const from = new THREE.Vector3(); v.turret.getWorldPosition(from); from.y += 0.4;
    const dx = aimP.x - from.x, dz = aimP.z - from.z, hd = Math.hypot(dx, dz);
    let pitch = Math.atan2(aimP.y - from.y, hd);
    if (v.spec.shell) pitch += Math.atan(5 * hd / (2 * 120 * 120));
    aimTurret(v, Math.atan2(dx, dz), pitch, dt);
    if (v.reloadT > 0) v.reloadT -= dt;
    v.fireT -= dt;
    if (input.fire && v.fireT <= 0 && v.reloadT <= 0 && !empd) {
      let dir = new THREE.Vector3(Math.sin(v.tYaw) * Math.cos(v.tPitch), Math.sin(v.tPitch), Math.cos(v.tYaw) * Math.cos(v.tPitch));
      // machine guns (buggy, Titan Mech): bullets go from the muzzle straight to the point under the crosshair, like hand guns
      if (!v.spec.shell && v.spec.kind !== 'heli') { const m = new THREE.Vector3(); v.muzzle.getWorldPosition(m); const to = aimP.clone().sub(m); if (to.lengthSq() > 4) dir = to.normalize(); }
      this.vehicleFire(v, u, dir);
      if (v.spec.shell) v.fireT = v.spec.reload;
    }
    if (v.spec.kind === 'heli') { v.hrocketT = Math.max(0, (v.hrocketT ?? 0) - dt); this.helis.player(u, v, dt, aimP); u.pos.copy(v.pos); }
    if (v.spec.kind === 'jet') { this.jets.player(u, v, dt, aimP); if (u.vehicle) u.pos.copy(v.pos); }
    const mech = this.streaks.mechOf(v);
    if (mech) {
      if (input.abilPressed) { input.abilPressed = false; if (!this.streaks.salvo(mech, aimP)) sfx.dry(); }
      if (input.jumpPressed) { input.jumpPressed = false; if (!this.streaks.stomp(mech)) sfx.dry(); }
    }
    input.abilPressed = false; input.streakPressed = false;
    this.aimZoom += ((input.aim || input.qAim ? 1 : 0) - this.aimZoom) * Math.min(1, dt * 12 * (this.player.prim.adsMul ?? 1));
    input.jumpPressed = false; input.switchPressed = false; input.reloadPressed = false; input.wheel = 0;
    if (input.usePressed) { input.usePressed = false; this.exitVehicle(u); }
  }

  updatePlayer(u: Unit, dt: number) {
    if (input.orderPressed) { input.orderPressed = false; if (!this.mission) this.orderSquad(this.squadOrder === 'follow' ? 'attack' : this.squadOrder === 'attack' ? 'hold' : 'follow'); }
    input.viewPressed = false;
    if (u.vehicle) { this.updatePlayerVehicle(u, dt); return; }
    if (this.fpv.drone.on) { this.fpv.pilot(dt); return; }
    if (this.fpv.after > 0) { input.lookX = input.lookY = 0; return; } // watching the drone blast
    if (this.fpv.tablet.busy) { u.fireT = Math.max(u.fireT, 0.12); this.aimZoom *= Math.max(0, 1 - dt * 14); input.abilPressed = input.usePressed = input.switchPressed = input.reloadPressed = input.streakPressed = false; } // both hands on the tablet
    // nearest enterable vehicle
    this.nearVehicle = null;
    let nd = 1e9;
    for (const v of this.vehicles) {
      if (!v.alive || v.team !== u.team || (v.driver && (v.driver as Unit).isPlayer)) continue;
      const d = Math.hypot(v.pos.x - u.pos.x, v.pos.z - u.pos.z) - v.spec.half[2];
      if (d < (v.spec.kind === 'boat' ? 8 : 2.5) && d < nd) { nd = d; this.nearVehicle = v; } // boats sit in the water: board from the beach
    }
    // engineers: hold F next to a damaged own vehicle to weld it, tap F to get in
    this.repairV = this.kits.repairTarget(u);
    const useDown = input.keys.has('KeyF') || input.useHeld;
    if (input.usePressed) { input.usePressed = false; if (this.repairV) this.useHold = 0; else if (this.nearVehicle) { this.enterNear(u); return; } }
    if (this.useHold >= 0) {
      if (useDown) { this.useHold += dt; if (this.useHold > 0.25 && this.repairV) this.kits.repair(u, this.repairV, dt); }
      else { const tap = this.useHold < 0.25; this.useHold = -1; if (tap && this.nearVehicle) { this.enterNear(u); return; } }
    }
    if (input.streakPressed) { input.streakPressed = false; this.streaks.usePlayer(); }
    if (this.race) input.abilPressed = false; // no special equipment in Arms Race
    if (input.abilPressed) {
      input.abilPressed = false;
      let aim: THREE.Vector3 | undefined;
      if (u.kit === 'recon') { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); const t = rayHitWorld(this.camera.position, d, 160); aim = this.camera.position.clone().addScaledVector(d, Math.min(t, 160)); }
      if (!this.kits.use(u, aim) && u.abilCd > 0) sfx.dry();
    }
    const sens = 0.0022 * this.sensitivity * (this.aimZoom > 0.5 ? (kindOf(u.prim) === 'rail' || u.prim.zoomFov < 25 ? 0.3 : u.prim.zoomFov < 35 ? 0.45 : 0.6) : 1);
    this.camYaw -= input.lookX * sens; this.camPitch -= input.lookY * sens;
    this.swayX += input.lookX * sens * 0.6; this.swayY += input.lookY * sens * 0.6;
    input.lookX = 0; input.lookY = 0;
    this.camPitch = Math.max(-1.2, Math.min(1.0, this.camPitch));
    u.yaw = this.camYaw; u.pitch = this.camPitch;
    let mx = input.moveX, my = input.moveY;
    const k = input.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) my += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    const wishX = fx * my - fz * mx, wishZ = fz * my + fx * mx;
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight') || input.sprintTouch) && my > 0.3 && !input.fire && this.gear.meleeT <= 0;
    // C: crouch (while running it is a slide); standing up needs room above
    if (input.slidePressed && !sprint && u.onGround) { this.crouchOn = !this.crouchOn; input.slidePressed = false; }
    if (sprint || input.jumpPressed || this.slideT > 0) { if (this.crouchOn) input.jumpPressed = false; this.crouchOn = false; }
    const low = u.crouch > 0.4 && ceilingAt(u.pos.x, u.pos.z, u.pos.y) < u.pos.y + BODY_H;
    u.crouch += ((this.crouchOn || low ? 1 : 0) - u.crouch) * Math.min(1, dt * 11); if (u.crouch < 0.002) u.crouch = 0;
    const speed = (sprint ? 10.5 : 7) * (this.aimZoom > 0.5 ? 0.6 : 1) * (1 - 0.45 * u.crouch) * (u.weapon ? 1 : u.prim.move ?? 1);
    this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.mantleT >= 0) this.updateMantle(u, dt);
    else {
      if (input.jumpPressed && u.onGround && this.tryMantle(u, ml > 0.1 ? wishX : fx, ml > 0.1 ? wishZ : fz)) input.jumpPressed = false;
      // slide: sprint + C (or Ctrl) -> low fast slide that bleeds off speed
      if (input.slidePressed && sprint && u.onGround && this.slideT <= 0 && this.mantleT < 0) { this.slideT = 0.85; this.slideDir.set(fx, 0, fz); sfx.slide(); }
      // thruster dash: double-tap Shift, one charge, 4 s cooldown
      if (input.dashPressed && this.dashCd <= 0 && this.mantleT < 0) {
        if (ml > 0.1) this.dashDir.set(wishX, 0, wishZ).normalize(); else this.dashDir.set(fx, 0, fz);
        this.dashT = 0.2; this.dashCd = 4; this.slideT = 0; sfx.dash();
        for (let i = 0; i < 6; i++) this.fx.dust(tmpV.set(u.pos.x, u.pos.y + 0.3, u.pos.z), -this.dashDir.x * 4 + (Math.random() - 0.5) * 2, 0.6, -this.dashDir.z * 4 + (Math.random() - 0.5) * 2, 0.8);
      }
      if (this.dashT > 0) { this.dashT -= dt; this.moveUnit(u, this.dashDir.x, this.dashDir.z, 24, dt, false, 60); if (u.vy < 0) u.vy *= 0.5; }
      else if (this.slideT > 0) {
        this.slideT -= dt; const k = Math.max(0, this.slideT / 0.85);
        this.moveUnit(u, this.slideDir.x, this.slideDir.z, 3 + 11 * k, dt, input.jumpPressed, 25);
        if (input.jumpPressed || !(k > 0)) this.slideT = 0;
        if (Math.random() < dt * 25) this.fx.dust(tmpV.set(u.pos.x + this.slideDir.x * 0.6, u.pos.y + 0.1, u.pos.z + this.slideDir.z * 0.6), this.slideDir.x * 2, 0.5, this.slideDir.z * 2, 0.6);
      } else this.moveUnit(u, wishX, wishZ, speed, dt, input.jumpPressed);
      if (u.kit === 'assault') this.kits.holdJet(u, dt, input.keys.has('Space') || input.jumpHeld, wishX, wishZ);
    }
    input.jumpPressed = false; input.slidePressed = false; input.dashPressed = false;
    u.moveAmt = Math.min(1, Math.hypot(u.vel.x, u.vel.z) / 7);
    // weapons
    if (input.slotReq >= 0) { this.setSlot(input.slotReq); input.slotReq = -1; }
    if (input.switchPressed) { input.switchPressed = false; if (this.race) u.weapon = 0; else if (u.weapon === 0 && (u.rockets > 0 || this.gear.hold())) u.weapon = 1; else u.weapon = 0; sfx.click(); }
    if (this.race) input.wheel = 0;
    if (input.wheel) { // primary -> pistol -> gadget -> primary
      const order = u.rockets > 0 || this.gear.hold() ? 3 : 2, cur = u.weapon === 1 ? 2 : this.slot, nx = (cur + (input.wheel > 0 ? 1 : order - 1)) % order;
      if (nx === 2) { u.weapon = 1; sfx.click(); } else this.setSlot(nx); input.wheel = 0;
    }
    if (input.reloadPressed) { input.reloadPressed = false; if (u.weapon === 0) this.startReload(u); }
    u.fireT -= dt;
    const w = u.prim, pressed = input.fire && !this.trigHeld;
    if (input.meleePressed) { input.meleePressed = false; this.gear.swing(); }
    if (w.brace) { const ax = u.pos.x + fx * 0.85, az = u.pos.z + fz * 0.85, top = floorAt(ax, az, u.pos.y + 1.6 - STEP_UP) - u.pos.y; this.braced = u.onGround && u.moveAmt < 0.3 && (u.crouch > 0.6 || (top > 0.7 && top < 1.6)); } else this.braced = false;
    if (this.gear.meleeT > 0) this.burstLeft = 0;
    else if (u.reloadT > 0) { u.reloadT -= dt; this.burstLeft = 0; if (u.reloadT <= 0) { const need = u.prim.mag - u.mag, take = Math.min(need, this.reserve); u.mag += take; this.reserve -= take; } }
    else if (sprint && this.slideT <= 0) this.burstLeft = 0;
    else if (u.weapon === 1) { if (input.fire && u.fireT <= 0) this.playerFire(); }
    else if (w.mode === 'auto') { if (input.fire && u.fireT <= 0) this.playerFire(); }
    else if (w.mode === 'semi') { if (u.fireT <= 0 && (pressed || (input.fire && u.fireT <= -0.6 / w.rate))) this.playerFire(); }
    else { // burst
      if (this.burstLeft > 0 && u.fireT <= 0) { this.playerFire(); if (--this.burstLeft <= 0 || u.mag <= 0) { this.burstLeft = 0; u.fireT = w.burstCd ?? 0.3; } }
      else if (input.fire && u.fireT <= 0 && this.burstLeft === 0) { this.burstLeft = w.burst ?? 3; this.playerFire(); if (--this.burstLeft <= 0) u.fireT = w.burstCd ?? 0.3; }
    }
    if (pressed && u.weapon === 0 && u.mag <= 0 && u.reloadT <= 0) sfx.dry();
    this.trigHeld = input.fire;
    // recoil recovery
    const rec = Math.min(1, dt * (input.fire && u.weapon === 0 ? 1.6 : 8));
    this.kickP -= this.kickP * rec; this.kickY -= this.kickY * rec;
    if (!input.fire) this.shotN = 0;
    this.heat = Math.max(0, this.heat - dt * 0.9);
    this.sprinting = sprint && u.moveAmt > 0.5;
    if (!input.fire) this.bloomV = Math.max(0, this.bloomV - dt * 0.08); else this.bloomV = Math.max(0, this.bloomV - dt * 0.015);
    this.viewKick = Math.max(0, this.viewKick - dt * 9);
    this.aimZoom += ((input.aim || input.qAim ? 1 : 0) - this.aimZoom) * Math.min(1, dt * 12 * (this.player.prim.adsMul ?? 1));
    // regen after 5 s without damage
    if (this.time - u.lastHurt > 5 && u.hp < maxHp(u)) u.hp = Math.min(maxHp(u), u.hp + 18 * dt);
  }

  enterNear(u: Unit) { const v = this.nearVehicle!; if (v.driver) this.exitVehicle(v.driver as Unit); if (v.claimedBy) { (v.claimedBy as Unit).claim = null; v.claimedBy = null; } this.enterVehicle(u, v); this.nearVehicle = null; }

  /** Jump in front of a low wall/rock: vault over it instead of bumping into it. */
  tryMantle(u: Unit, dx: number, dz: number) {
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const y = u.pos.y;
    for (let d = 0.5; d < 1.5; d += 0.2) {
      const x = u.pos.x + dx * d, z = u.pos.z + dz * d, top = floorAt(x, z, y + 2.1 - STEP_UP);
      if (top < y + 0.6) continue; if (ceilingAt(x, z, top - 0.5) < top + 1.1) continue; // no room above it
      // climb onto it when it is deep enough to stand on, else over it
      const x1 = x + dx * 0.45, z1 = z + dz * 0.45, on = Math.abs(floorAt(x1, z1, top + 0.1) - top) < 0.3 && fits(x1, z1, top);
      if (on) this.mantleB.set(x1, top, z1);
      else { let ok = false; for (let e = 0.7; e < 2.6; e += 0.3) { const px = x + dx * e, pz = z + dz * e, f = floorAt(px, pz, top); if (f > top - 0.2 && !fits(px, pz, f)) continue; if (f < WATER + 0.6 || !fits(px, pz, f)) continue; this.mantleB.set(px, f, pz); ok = true; break; } if (!ok) return false; }
      this.mantleA.copy(u.pos); this.mantleTop = top + 0.3; this.mantleT = 0; this.slideT = 0; sfx.mantle(); return true;
    }
    return false;
  }
  updateMantle(u: Unit, dt: number) {
    this.mantleT += dt / 0.5; const k = Math.min(1, this.mantleT), e = k * k * (3 - 2 * k);
    const base = this.mantleA.y + (this.mantleB.y - this.mantleA.y) * e;
    u.pos.set(this.mantleA.x + (this.mantleB.x - this.mantleA.x) * e, base + Math.max(0, this.mantleTop - base) * Math.sin(Math.PI * Math.min(1, k * 1.1)), this.mantleA.z + (this.mantleB.z - this.mantleA.z) * e);
    u.vy = 0; u.vel.set(0, 0, 0); u.onGround = false;
    if (k >= 1) { this.mantleT = -1; u.pos.y = this.mantleB.y; u.onGround = true; u.vel.set(this.mantleB.x - this.mantleA.x, 0, this.mantleB.z - this.mantleA.z).setLength(4); }
  }

  // ---------- capture points ----------
  startFinal() {
    this.final = true; this.lastStand = [true, true];
    // C, or the contested point nearest the middle
    let fp = 2, bd = 1e9; this.points.forEach((s, i) => { if (s.contested) { const d = Math.hypot(POINTS[i].x, POINTS[i].z); if (d < bd) { bd = d; fp = i; } } });
    this.finalPoint = fp; this.computeFronts(0); this.computeFronts(1);
    for (const u of this.units) if (!u.isPlayer && !u.squad) { u.goalPoint = -1; u.thinkT = 0; u.cover = null; }
    for (const u of this.units) if (!u.alive) u.respawnT *= 0.5;
    this.events.push({ type: 'final', data: POINTS[fp].name });
    this.radio(0, `All units, converge on ${POINTS[fp].name}! This is it!`);
  }

  updatePoints(dt: number) {
    for (let i = 0; i < POINTS.length; i++) {
      const p = POINTS[i], s = this.points[i];
      const n: [number, number] = [0, 0];
      for (const u of this.units) if (u.alive && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < p.r && Math.abs(u.pos.y - pointY(i)) < 6 && !(u.vehicle && (isAir(u.vehicle) || u.vehicle.spec.kind === 'boat'))) n[u.team]++; // gunships can't capture or contest
      s.present = n;
      s.contested = n[0] > 0 && n[1] > 0;
      const prevOwner = s.owner;
      if (!s.contested && (n[0] || n[1]) && !this.locked(i)) {
        const team = n[0] ? 0 : 1, sign = team === 0 ? 1 : -1;
        const rate = 0.16 * Math.min(3, 1 + (n[team] - 1) * 0.5);
        s.ctl = Math.max(-1, Math.min(1, s.ctl + sign * rate * dt));
        if (s.owner !== -1 && s.owner !== team && (team === 0 ? s.ctl >= 0 : s.ctl <= 0)) s.owner = -1;
        if (s.ctl >= 1) s.owner = 0; if (s.ctl <= -1) s.owner = 1;
      }
      if (s.owner !== prevOwner) {
        if (s.owner >= 0) {
          let capper: Unit | undefined;
          for (const u of this.units) if (u.alive && u.team === s.owner && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < p.r) { u.caps++; if (u.isPlayer) { this.stats.caps++; this.xp(150, 'CAPTURE'); } else capper ??= u; }
          this.events.push({ type: 'captured', data: { point: p.name, team: s.owner } });
          if (s.owner === 0) this.radio(0, ['Point ' + p.name + ' is ours!', 'We hold ' + p.name + '.', p.name + ' secured, moving on.'][Math.floor(Math.random() * 3)], capper);
          else this.radio(0, ['We lost ' + p.name + '!', p.name + ' has fallen, regroup!', 'Ember took ' + p.name + '.'][Math.floor(Math.random() * 3)]);
          for (const c of this.crates) if (c.pi === i) c.lamp.color.copy(this.teamCol[s.owner]).multiplyScalar(2.5);
          sfx.capture(s.owner === 0);
          if (this.mode === 'frontline' && FL_CHAIN[this.flK] === i) this.flCaptured(s.owner);
        } else { this.events.push({ type: 'neutral', data: { point: p.name, team: prevOwner } }); if (prevOwner === 0) this.radio(0, `They're taking ${p.name}! Need backup!`); for (const c of this.crates) if (c.pi === i) c.lamp.color.set('#aaaaaa'); }
      }
      // visuals
      updatePointVis(this.pointVis[i], s.owner, s.ctl, s.contested, this.camera.position, this.time, this.player.alive && !this.player.vehicle ? this.aimZoom : 0);
    }
    // ticket bleed: holding more points drains the other team. 1 point behind = slow, 2+ behind = fast; doubled in the final battle
    if (this.mode === 'waves') return;
    const own = [0, 0]; this.points.forEach((s) => { if (s.owner >= 0) own[s.owner]++; });
    for (let tm = 0; tm < 2; tm++) {
      const d = own[1 - tm] - own[tm];
      const rate = (d <= 0 ? 0 : d === 1 ? BLEED[0] : BLEED[1] * d) * (this.final ? 2 : 1) * (this.mode === 'frontline' ? 1.4 : 1);
      this.bleedAcc[tm] += rate * dt;
      if (this.bleedAcc[tm] >= 1) { const n = Math.floor(this.bleedAcc[tm]); this.bleedAcc[tm] -= n; this.tickets[tm] = Math.max(0, this.tickets[tm] - n); }
    }
  }

  private flip = false; private frameN = 0; private lavaT = 0; private lavaUp = false;
  viewFrustum = new THREE.Frustum(); private projM = new THREE.Matrix4();
  update(dt: number) {
    this.projM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse); this.viewFrustum.setFromProjectionMatrix(this.projM);
    if (this.over) { this.overT += dt; this.player.protectT = 1; if (this.overT > 0.9) { this.fx.eye.copy(this.camera.position); this.fx.update(dt); updateDying(dt, floorAt, this.deathFx); return; } }
    this.time += dt; this.combat = Math.max(0, this.combat - dt * 0.06);
    if (CUR.lava) { // Volcano Isle: the lava rises and falls, and burns whoever is in it
      const y = lavaTide(this.time), up = y > lavaLevel.value + 1e-4; setLava(y); this.lavaT -= dt;
      if (up && !this.lavaUp) this.radio(0, 'The lava is rising! Stay on the walkways.'); this.lavaUp = up;
      if (this.lavaT <= 0) { this.lavaT = 0.25; for (const u of this.units) if (u.alive && !u.vehicle && u.pos.y < y - 0.1 && Math.hypot(u.pos.x, u.pos.z) < CUR.lava + 5) { u.protectT = 0; this.damage(u, 14, u, true); if (u.alive) { u.vy = Math.max(u.vy, 4); u.onGround = false; } } }
    }
    for (let i = this.booms.length - 1; i >= 0; i--) { const b = this.booms[i]; if ((b.t -= dt) <= 0) { this.booms.splice(i, 1); this.explode(b.p, b.owner, b.gad); } }
    // whoever is handled last in a frame acts on fresher information, so the order turns around every frame (this was why Ember kept winning)
    this.keepApart();
    this.flip = !this.flip; this.frameN++; const nU = this.units.length;
    for (let k = 0; k < nU; k++) {
      const u = this.units[this.flip ? nU - 1 - k : k]; if (!u) continue;
      if (!u.alive) {
        if (u.wave) continue;
        if (!u.isPlayer || this.autopilot) { u.respawnT -= dt; if (u.respawnT <= 0) this.spawn(u); }
        else u.respawnT -= dt;
        continue;
      }
      u.protectT -= dt;
      const px = u.pos.x, pz = u.pos.z, wasAir = !u.onGround, vy0 = u.vy;
      if (u.isPlayer && !this.autopilot) this.updatePlayer(u, dt); else this.updateBot(u, dt);
      if (!u.isPlayer) u.moveAmt = Math.min(1, Math.hypot(u.pos.x - px, u.pos.z - pz) / dt / 7);
      if (u.vehicle) continue;
      const step0 = Math.floor(u.walk / Math.PI);
      { const mvx = u.pos.x - px, mvz = u.pos.z - pz, l = Math.hypot(mvx, mvz), cy = Math.cos(u.yaw), sy = Math.sin(u.yaw), k = Math.min(1, dt * 10);
        u.walk += (l / strideOf(u.onGround ? u.moveAmt : 0.2)) * Math.PI * 2; if (l > 1e-4) { u.model.mx += ((mvx * cy - mvz * sy) / l - u.model.mx) * k; u.model.mz += ((mvx * sy + mvz * cy) / l - u.model.mz) * k; } }
      // footsteps (metal clank) and dust near the camera
      if (u.onGround && Math.floor(u.walk / Math.PI) !== step0 && u.moveAmt > 0.5) {
        const dc = u.pos.distanceToSquared(this.camera.position);
        if (dc < 30 * 30) {
          sfx.step(u.isPlayer ? 0 : Math.sqrt(dc), u.pos, classHeavy(u) * (u.isPlayer ? 0.6 : 1), floorMat(u.pos.x, u.pos.y, u.pos.z));
          if (u.pos.y > WATER + 1 && (!u.isPlayer || !this.firstPerson || this.sprinting)) this.fx.dust(tmpV.set(u.pos.x, u.pos.y + 0.1, u.pos.z), (Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6, 0.5);
        }
      }
      if (u.isPlayer && u.onGround && wasAir && vy0 < -6) sfx.land();
      if (u.onGround && wasAir && vy0 < -7 && u.pos.y > WATER + 1) for (let k = 0; k < 8; k++) { const a = k * 0.785; this.fx.dust(tmpV.set(u.pos.x + Math.cos(a) * 0.3, u.pos.y + 0.15, u.pos.z + Math.sin(a) * 0.3), Math.cos(a) * 2.5, 0.3, Math.sin(a) * 2.5, 0.8); }
      const m = u.model;
      m.root.position.copy(u.pos);
      m.root.rotation.y = u.yaw;
      m.kick = Math.max(0, m.kick - dt * 9); m.uni.uFlash.value = Math.max(0, m.uni.uFlash.value - dt * 7);
      // skip pose updates for robots outside the view (muzzlePos poses them itself when needed)
      robotSphere.center.set(u.pos.x, u.pos.y + 1, u.pos.z);
      const d2 = robotSphere.center.distanceToSquared(this.camera.position);
      setXray(m, u.team !== 0 && u.markT > this.time);
      m.stagger = Math.max(0, m.stagger - dt * 4);
      if ((d2 < 60 * 60 || (this.frameN + u.id) % 3 === 0) && this.viewFrustum.intersectsSphere(robotSphere)) {
        // feet follow the ground: height of the terrain under each foot relative to the body
        const cy = Math.cos(u.yaw), sy = Math.sin(u.yaw);
        m.footL = u.onGround ? Math.max(-0.25, Math.min(0.25, floorAt(u.pos.x - cy * 0.16, u.pos.z + sy * 0.16, u.pos.y) - u.pos.y)) : 0;
        m.footR = u.onGround ? Math.max(-0.25, Math.min(0.25, floorAt(u.pos.x + cy * 0.16, u.pos.z - sy * 0.16, u.pos.y) - u.pos.y)) : 0;
        m.reload = u.reloadT > 0 ? 1 - u.reloadT / u.prim.reload : -1;
        m.sprint += ((u.isPlayer ? (this.sprinting ? 1 : 0) : u.moveAmt > 0.95 && !u.target ? 1 : 0) - m.sprint) * Math.min(1, dt * 6);
        m.air += ((u.onGround ? 0 : 1) - m.air) * Math.min(1, dt * 8); m.jet = u.jetOn || u.jetT > 0; m.throwT = Math.max(0, m.throwT - dt);
        { const k = Math.min(1, dt * 7), hot = u.isPlayer || !!u.target || u.fireT > 0 || this.time - u.lastHurt < 2; m.aim += ((hot ? 1 : 0) - m.aim) * k; m.crouch += (u.crouch - m.crouch) * k; }
        m.slide = u.isPlayer ? Math.min(1, Math.max(0, this.slideT) * 3) : 0;
        animateRobot(m, u.walk, u.onGround ? u.moveAmt : 0.2, u.pitch, this.time);
      }
    }
    // vehicles
    for (const v of this.vehicles) {
      if (!v.alive) {
        if (isAir(v) && this.helis.crash(v, dt)) continue;
        v.respawnT -= dt; v.smokeT -= dt;
        if (v.smokeT <= 0) { v.smokeT = 0.14; this.fx.wreckSmoke(tmpV.copy(v.pos).setY(v.pos.y + v.spec.half[1] * 1.6)); }
        // burning wreck: flames for the first seconds, then only smoke
        if (v.burnT > 0) { v.burnT -= dt; if (Math.random() < dt * 26) this.fx.fire(tmpV.set(v.pos.x + (Math.random() - 0.5) * v.spec.half[0], v.pos.y + v.spec.half[1] * 1.4, v.pos.z + (Math.random() - 0.5) * v.spec.half[2]), v.spec.kind === 'tank' ? 1.6 : 1.1); }
        if (v.respawnT <= 0) this.resetVehicle(v);
        continue;
      }
      // drop stale claims (claimant died, respawned with another plan or took another vehicle)
      if (v.claimedBy) { const c = v.claimedBy as Unit; if (!c.alive || c.claim !== v || c.vehicle) v.claimedBy = null; }
      if (!v.driver && !v.claimedBy && v.spec.kind !== 'truck' && this.time >= 5 && Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) < 25) { // first 5 s: vehicles stay free so the player can grab one
        // a fresh vehicle at base: get a bot into it within a few seconds (nearest free bot, else a waiting one respawns next to it)
        v.waitT = (v.waitT ?? 0) + dt;
        if (v.waitT > 1.2) {
          let best: Unit | null = null, bd = 70 * 70;
          if (v.spec.kind !== 'boat') for (const u of this.units) if (u.alive && u.team === v.team && !u.isPlayer && !u.squad && !u.vehicle && !u.claim && !u.target) { const d = u.pos.distanceToSquared(v.pos); if (d < bd) { bd = d; best = u; } }
          if (!best && v.waitT > 3) { best = this.units.find((u) => !u.alive && u.team === v.team && !u.isPlayer && !u.squad) ?? null; if (best) { this.spawn(best); { const [sx, sy, sz] = standNear(v.pos.x + 4, v.pos.z); best.pos.set(sx, sy, sz); } if (isAir(v) || v.spec.kind === 'boat') { this.enterVehicle(best, v); best = null; v.waitT = 0; } } }
          if (best) { v.claimedBy = best; best.claim = v; best.claimT = 0; v.waitT = 0; }
        }
      } else v.waitT = 0;
      if (!v.driver && v.spec.kind === 'boat') { this.boats.idle(v, dt); if (Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 20 && !v.claimedBy) { v.idleT += dt; if (v.idleT > 30) { this.scene.remove(v.root); this.resetVehicle(v); } } }
      else if (!v.driver && v.spec.kind === 'jet') { this.jets.idle(v, dt); if (!v.alive) continue; if (Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 20 && !v.claimedBy && !v.air) { v.idleT += dt; if (v.idleT > 20) { this.scene.remove(v.root); this.resetVehicle(v); } } }
      else if (!v.driver && v.spec.kind === 'heli') {
        this.helis.idle(v, dt);
        // an abandoned gunship away from the pad is flown back (reset) after 15 s so it never sits unused
        if (Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 20 && !v.claimedBy) { v.idleT += dt; if (v.idleT > 15) { this.scene.remove(v.root); this.resetVehicle(v); } }
      } else if (!v.driver) {
        v.speed *= Math.pow(0.2, dt); if (Math.abs(v.speed) > 0.1) driveVehicle(v, 0, 0, dt);
        if (Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 20 && !v.claimedBy) { v.idleT += dt; if (v.idleT > 75) { this.scene.remove(v.root); this.resetVehicle(v); } }
      }
      // damage state: fire licks out of the engine deck below 25 %
      if (v.hp < v.spec.hp * 0.25 && Math.random() < dt * 14) { v.exhaust.getWorldPosition(tmpV); this.fx.fire(tmpV, v.spec.kind === 'tank' ? 1.2 : 0.8); }
      // cannon recoil + smoking barrel after a shot
      if (v.recoil > 0) { v.recoil = Math.max(0, v.recoil - dt * 2.2); v.barrel.position.z = v.barrelZ - 0.55 * Math.sin(Math.min(1, v.recoil) * Math.PI * 0.5) ** 2; }
      if (v.bsmoke > 0) { v.bsmoke -= dt; if (Math.random() < dt * 10) { v.muzzle.getWorldPosition(tmpV); this.fx.smoke(tmpV, 0.35); } }
      // dust kicked up behind moving vehicles (only near the camera)
      v.dustT -= dt;
      if (v.spec.kind === 'boat') this.boats.wake(v);
      if (!isAir(v) && v.spec.kind !== 'boat' && Math.abs(v.speed) > 4 && v.dustT <= 0 && v.pos.distanceToSquared(this.camera.position) < 90 * 90 && v.pos.y > WATER + 1.5) {
        v.dustT = 0.07; const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), k = Math.random() < 0.5 ? -1 : 1, hz = v.spec.half[2], hx = v.spec.half[0];
        tmpV.set(v.pos.x + cy * hx * k - sy * hz, v.pos.y + 0.3, v.pos.z - sy * hx * k - cy * hz);
        this.fx.dust(tmpV, -sy * v.speed * 0.15 + (Math.random() - 0.5), 0.8 + Math.random(), -cy * v.speed * 0.15 + (Math.random() - 0.5), v.spec.kind === 'tank' ? 1.6 : 1.1);
      }
      // vehicles flatten crates, fences and glass they drive into (barrels go off)
      if (!isAir(v) && v.spec.kind !== 'boat' && Math.abs(v.speed) > 2) for (const it of [...world.inRadius(v.pos, v.spec.half[0] + 0.3), ...world.inRadius(tmpV.set(v.pos.x + Math.sin(v.yaw) * v.spec.half[2] * Math.sign(v.speed), v.pos.y, v.pos.z + Math.cos(v.yaw) * v.spec.half[2] * Math.sign(v.speed)), v.spec.half[0] + 0.5)]) { const b = world.breakItem(it, this.fx); if (b) this.queueBoom(b, v.driver ?? this.player); }
      // damaged vehicles smoke
      v.smokeT -= dt;
      if (v.smokeT <= 0) {
        if (v.hp < v.spec.hp * 0.5) { v.smokeT = v.hp < v.spec.hp * 0.25 ? 0.12 : 0.2; this.fx.wreckSmoke(tmpV.copy(v.pos).setY(v.pos.y + v.spec.half[1] * 2)); }
        else if (v.driver) { v.smokeT = 0.12; v.exhaust.getWorldPosition(tmpV); this.fx.exhaust(tmpV); }
        else v.smokeT = 0.3;
      }
      // run over enemies
      const drv = v.driver as Unit | null;
      if (drv && !isAir(v) && v.spec.kind !== 'boat' && Math.abs(v.speed) > 6) {
        const r = v.spec.half[2] + 0.4;
        for (const e of this.units) {
          if (!e.alive || e.vehicle || e.team === drv.team) continue;
          if (Math.abs(e.pos.x - v.pos.x) < r && Math.abs(e.pos.z - v.pos.z) < r && Math.hypot(e.pos.x - v.pos.x, e.pos.z - v.pos.z) < r && Math.abs(e.pos.y - v.pos.y) < 2)
            this.damage(e, 300, drv, false, new THREE.Vector3(Math.sin(v.yaw) * v.speed, 6, Math.cos(v.yaw) * v.speed));
        }
      }
    }
    // rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t -= dt; const g = r.gad;
      if (r.lock) this.gear.steer(r, dt);
      r.v.y -= g.grav * dt;
      const step = r.v.length() * dt; const dir = tmpV.copy(r.v).normalize();
      const wt = rayHitWorld(r.m.position, dir, step), soft = g.thrown && g.id !== 'grenade';
      const hu = this.rayTargets(r.m.position, dir, step, r.team), hit = !(soft && hu.unit) && (hu.unit || hu.veh) && hu.t < wt;
      if (wt < step || hit || r.t <= 0) {
        const p = r.m.position.clone().addScaledVector(dir, Math.min(hit ? hu.t : wt, step));
        if (soft) { this.gear.land(r, p, hit ? hu.veh ?? null : null); this.endRocket(i, true); continue; }
        if (g.bolt) {
          if (hit && hu.unit) { const v = hu.unit, me = r.owner.isPlayer && !this.autopilot; this.damage(v, g.dmg * (hu.head ? 2 : 1), r.owner, false, dir.clone().multiplyScalar(4), g.id); this.fx.impact(p, 'robot', this.teamCol[v.team]); if (me) { this.stats.hits++; this.hitMarker = hu.head ? 2 : 1; if (hu.head) { sfx.headshot(); if (!v.alive) { this.stats.heads++; this.xp(50, 'HEADSHOT'); } } else sfx.hit(); } }
          else if (r.t > 0) { this.strike(p, !!hit); sfx.stick(this.player.pos.distanceTo(p), p); const it = world ? world.inRadius(p, 0.6)[0] : null; if (it) { const b = world.breakItem(it, this.fx); if (b) this.queueBoom(b, r.owner); } }
          this.endRocket(i); continue;
        }
        this.explode(p, r.owner, g); this.endRocket(i); continue;
      }
      r.m.position.addScaledVector(dir, step);
      if (g.thrown) { r.m.rotation.x += dt * 9; r.m.rotation.z += dt * 4; } else { r.m.quaternion.setFromUnitVectors(tmpV2.set(0, 1, 0), dir); if (!g.bolt) this.fx.trail(r.m.position, dir); }
    }
    this.gear.update(dt);
    if (this.race) this.race.update(); else if (this.mission) this.mission.update(dt); else { this.updatePoints(dt); this.updateSupplies(dt); }
    this.kits.update(dt); this.tactics.update(dt); this.fpv.update(dt); this.streaks.update(dt); this.waves?.update(dt); this.moments?.update(dt); this.chaos.reduceMotion = this.fx.reduceMotion; this.chaos.update(dt, this.fx, this.camera.position);
    // fronts + group leaders every 2 s
    this.frontT -= dt;
    if (this.frontT <= 0) {
      this.frontT = 2; this.computeFronts(0); this.computeFronts(1);
      for (let tm = 0; tm < 2; tm++) for (const g of this.groups[tm]) {
        const ld = g.find((m) => m.alive && !m.vehicle && !m.claim) ?? null;
        for (const m of g) m.lead = m === ld ? null : ld;
      }
    }
    // FINAL BATTLE: at the time mark or when a team drops under 25 tickets everyone converges on one point
    const mt = this.opts.long ? MATCH.long : MATCH.short;
    if (this.mode === 'conquest' && !this.over && !this.final && (this.time >= mt.final || this.tickets[0] < 25 || this.tickets[1] < 25)) this.startFinal();
    if (this.mode === 'frontline' && this.time >= FL_CAP && !this.over) this.endGame(this.tickets[0] >= this.tickets[1] ? 0 : 1);
    if (this.mode === 'conquest' && this.time >= mt.cap && !this.over) { this.over = true; this.winner = this.tickets[0] >= this.tickets[1] ? 0 : 1; this.events.push({ type: 'over', data: this.winner }); }
    for (const f of this.feed) f.t -= dt;
    this.feed = this.feed.filter((f) => f.t > 0);
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 5);
    this.killMark = Math.max(0, this.killMark - dt * 2.5);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2);
    this.fx.eye.copy(this.camera.position); this.fx.update(dt); updateDying(dt, floorAt, this.deathFx);
    if (this.mode !== 'waves' && !this.mission && !this.over && (this.tickets[0] <= 0 || this.tickets[1] <= 0)) {
      this.over = true; this.winner = this.tickets[0] > 0 ? 0 : 1;
      this.events.push({ type: 'over', data: this.winner });
    }
  }

  updateCamera(dt: number) {
    const u = this.player;
    if (this.fpv.drone.on) { // FPV drone: look through its camera
      const d = this.fpv.drone, cam = this.camera.position, cp = Math.cos(this.camPitch);
      cam.copy(d.pos);
      this.camera.lookAt(cam.x + Math.sin(this.camYaw) * cp * 10, cam.y + Math.sin(this.camPitch) * 10, cam.z + Math.cos(this.camYaw) * cp * 10);
      this.camera.rotateZ(Math.max(-0.25, Math.min(0.25, -input.moveX * 0.12)));
      if (Math.abs(this.camera.fov - 84) > 0.05) { this.camera.fov = 84; this.camera.updateProjectionMatrix(); }
      this.fx.camPos.copy(cam); this.viewGun.visible = false; u.model.root.visible = true;
      return;
    }
    if (this.fpv.tickAfter(dt)) { // short look at the drone's explosion
      const f = this.fpv, cam = this.camera.position;
      cam.copy(f.afterPos); this.camera.lookAt(f.afterLook);
      this.fx.camPos.copy(cam); this.viewGun.visible = false; u.model.root.visible = true;
      return;
    }
    let target: THREE.Vector3;
    if (u.alive && u.vehicle) target = tmpV.copy(u.vehicle.pos).setY(u.vehicle.pos.y + u.vehicle.spec.camUp);
    else if (u.alive) {
      this.eyeDrop += ((this.slideT > 0 ? 0.7 : u.crouch > 0.01 ? 0.62 * u.crouch : this.mantleT >= 0 ? 0.25 : 0) - this.eyeDrop) * Math.min(1, dt * 12);
      target = tmpV.copy(u.pos).setY(u.pos.y + 1.6 - this.eyeDrop);
    }
    else if (this.killer && this.killer.alive && this.killcamT < KILLCAM) {
      // killcam: slow orbit around whoever got you
      this.killcamT += dt;
      const k = this.killer, kp = k.vehicle ? k.vehicle.pos : k.pos;
      target = tmpV.copy(kp).setY(kp.y + (k.vehicle ? 2.2 : 1.5));
      this.camYaw += dt * 0.45; this.camPitch += (-0.2 - this.camPitch) * Math.min(1, dt * 3);
    } else { // waiting to deploy: look down over the deploy point towards the front
      const cam = this.camera.position, o = this.spawnOptions().find((q) => q.key === this.playerSpawnPoint) ?? { x: u.pos.x, z: u.pos.z }, f = POINTS[this.fronts[0][0] ?? 2];
      let dx = f.x - o.x, dz = f.z - o.z; const l = Math.hypot(dx, dz); if (l < 8) { dx = -BASES[0].x; dz = -BASES[0].z; } const k = 1 / (Math.hypot(dx, dz) || 1);
      const y = Math.max(height(o.x, o.z), l < 8 ? pointY(this.fronts[0][0] ?? 2) : 0) + 17, e = Math.min(1, dt * 2.2);
      if (this.killcamT < 9) { this.killcamT = 9; this.deadLook.copy(cam).add(camDir.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)).multiplyScalar(20)); }
      cam.lerp(tmpV.set(o.x - dx * k * 24, y, o.z - dz * k * 24), e); cam.y = Math.max(cam.y, height(cam.x, cam.z) + 4);
      this.deadLook.lerp(tmpV.set(o.x + dx * k * 26, y - 14, o.z + dz * k * 26), e); this.camera.lookAt(this.deadLook); this.camYaw = Math.atan2(this.deadLook.x - cam.x, this.deadLook.z - cam.z);
      if (Math.abs(this.camera.fov - 62) > 0.05) { this.camera.fov = 62; this.camera.updateProjectionMatrix(); }
      this.fx.camPos.copy(cam); this.viewGun.visible = false; u.model.root.visible = false; return;
    }
    const z = this.aimZoom;
    // over-the-shoulder: camera 0.7 m right and close, robot stands left of the crosshair; aiming = tight zoom over the shoulder
    let back = u.alive ? 2.7 - z * 1.25 : 7, side = u.alive ? 1.0 - z * 0.2 : 1.35, up = u.alive ? 0.22 - z * 0.08 : 0.45;
    if (!u.alive && this.killcamT < KILLCAM && this.killer) { back = this.killer.vehicle ? 11 : 5.2; side = 0; up = 0.5; }
    if (u.alive && u.vehicle) { back = u.vehicle.spec.camBack * (1 - z * 0.45); side = 0; up = 0.6; }
    else if (u.alive && this.firstPerson) { back = -0.35; side = 0.0; up = 0.12; }
    const vp = this.camPitch + this.kickP, vy = this.camYaw + this.kickY;
    const cy = Math.cos(vp), sy = Math.sin(vp);
    const fx = Math.sin(vy) * cy, fz = Math.cos(vy) * cy;
    const rx = -Math.cos(vy), rz = Math.sin(vy);
    const cam = this.camera.position;
    cam.set(target.x - fx * back + rx * side, target.y + up - sy * back, target.z - fz * back + rz * side);
    if (back > 0) { // camera collision: pull in toward the robot when terrain or a wall is between
      camDir.subVectors(cam, target); const len = camDir.length(); camDir.multiplyScalar(1 / len);
      const hit = rayHitWorld(target, camDir, len + 0.3);
      if (hit < len + 0.3) cam.copy(target).addScaledVector(camDir, Math.max(0.3, hit - 0.35));
    }
    const g = height(cam.x, cam.z) + 0.4;
    if (cam.y < g) cam.y = g;
    const sh = this.fx.shake;
    if (sh > 0.001) { const t = this.time * 38; this.shakeOff.set(Math.sin(t) * 0.7 + Math.sin(t * 2.3), Math.cos(t * 1.7) * 0.8, Math.sin(t * 1.3 + 1)).multiplyScalar(sh * sh * 0.12); cam.add(this.shakeOff); }
    this.camera.lookAt(cam.x + fx * 10, cam.y + sy * 10, cam.z + fz * 10);
    this.camRoll += ((u.alive && !u.vehicle && this.slideT > 0 && !this.reduceShake() ? 0.07 : 0) - this.camRoll) * Math.min(1, dt * 8);
    if (Math.abs(this.camRoll) > 0.001) this.camera.rotateZ(this.camRoll);
    this.fx.camPos.copy(cam);
    // a teammate right in front of the lens turns see-through instead of covering half the screen. An enemy never does: he must be seen most of all up close
    for (const o of this.units) {
      if (o.isPlayer || !o.alive || o.vehicle) continue;
      const d = this.foe(o, u) ? 9 : Math.hypot(o.pos.x - cam.x, o.pos.y + 1.1 - cam.y, o.pos.z - cam.z);
      setRobotFade(o.model, Math.max(0.35, Math.min(1, (d - 0.6) / 1.6)));
    }
    const fov = 70 - z * (70 - (u.vehicle ? 40 : u.weapon === 0 ? u.prim.zoomFov : 50)) + (u.vehicle || this.reduceShake() ? 0 : this.viewKick * Math.min(1.6, u.prim.kick * 34) * (1.1 - 0.7 * z));
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // hide own robot when the camera is inside it
    u.model.root.visible = u.alive && !u.vehicle && !(this.firstPerson);
    // which weapon is in the hands (gadget swaps the model too)
    if (u.alive) { const id = u.weapon === 1 ? u.gad.id : gk(u.prim); this.setViewGun(id); setGun(u.model, id); }
    this.viewGun.visible = u.alive && !u.vehicle && this.firstPerson && !this.over && (this.fpv.tablet.up < 0.16 && this.fpv.tablet.down < 0.12);
    const w = u.prim, gad = u.weapon === 1;
    const reloadK = gad ? (u.fireT > 0 ? 1 - u.fireT / (u.gad.thrown ? 0.7 : 0.9) : -1) : u.reloadT > 0 ? Math.min(1, 1 - u.reloadT / w.reload) : -1;
    const anim = { dt, fire: this.viewKick, reload: reloadK, charge: this.heat };
    if (this.viewGunGrp) animateGun(this.viewGunGrp, anim);
    if (this.viewLeft) { // left hand in a reload: to the magazine, down out of sight with it, back up with a fresh one, home to the handguard
      const { o, p, r, m } = this.viewLeft, t = reloadK, e = (a: number, b: number) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
      const at = t < 0 ? 0 : e(0.02, 0.16) * (1 - e(0.84, 0.98)), dn = t < 0 ? 0 : e(0.2, 0.42) * (1 - e(0.52, 0.74));
      o.position.lerpVectors(p, m, at); o.position.y -= dn * 0.4; o.position.z -= dn * 0.1; o.rotation.set(r.x + at * 0.25, r.y, r.z + at * 0.3);
    }
        this.sprintA += ((this.sprinting && z < 0.3 ? 1 : 0) - this.sprintA) * Math.min(1, dt * 8);
    this.swayX *= Math.max(0, 1 - dt * 9); this.swayY *= Math.max(0, 1 - dt * 9);
    if (this.viewGun.visible) {
      const hv = gad ? 1 : Math.min(1.6, w.kick * 34), k = this.viewKick * (0.05 + (gad ? 0.06 : w.kick * 1.4)) * (1.35 - 0.55 * z), rl = reloadK >= 0 ? Math.sin(reloadK * Math.PI) : 0;
      const sp = this.sprintA, mv = u.onGround ? u.moveAmt : 0.15;
      const bobF = sp > 0.5 ? 0.75 : 0.5, bobA = (0.012 + sp * 0.018) * mv;
      const bobY = Math.abs(Math.sin(u.walk * bobF)) * bobA * -1.2, bobX = Math.sin(u.walk * bobF) * bobA;
      const idle = Math.sin(this.time * 1.6) * 0.003 - this.gear.view(dt, this.camera) * 0.45;
      // hip position -> aim-down-sights: the sight line lands exactly on the screen centre
      const a = z * z * (3 - 2 * z), scoped = this.sightType === 'scope' || this.sightType === 'scope2', noSight = this.sightType === 'none', launcher = this.sightType === 'launcher';
      const pis = this.viewPistol && !gad;
      const hx = (pis ? 0.13 : 0.2) + bobX + this.swayX * 0.5 - sp * 0.05 - rl * 0.07, hy = (pis ? -0.15 : -0.19) + bobY + idle + rl * 0.03 - sp * 0.05 - this.swayY * 0.4 - (this.fpv.tablet.up >= 0 ? this.fpv.tablet.up * 2.4 : this.fpv.tablet.down * 2.8), hz = (pis ? -0.36 : -0.3) + k;
      const eye = pis ? 0.3 : this.sightType === 'iron' ? 0.19 : scoped ? 0.16 : 0.17; // close to the eye: the window fills the middle of the view and the stock is out of sight
      const ax = noSight ? 0.14 : launcher ? 0.17 + bobX * 0.15 : bobX * 0.15, ay = noSight ? -0.16 : launcher ? -0.24 + bobY * 0.2 : -this.sightY + bobY * 0.2, az = noSight ? -0.32 : launcher ? -0.42 + k * 0.6 : -eye + this.sightZ + k * 0.6;
      this.viewGun.position.set(hx + (ax - hx) * a, hy + (ay - hy) * a, hz + (az - hz) * a);
      // pitch: recoil + reload tilt + sprint lowered; yaw/roll: sway and sprint cant
      this.viewGun.rotation.set(
        (this.viewKick * (gad ? 0.05 : w.kick * 7.5)) * (1 - a * 0.75) + rl * 0.34 - sp * 0.35 + this.swayY * 1.2 * (1 - a),
        this.swayX * 1.4 * (1 - a) + sp * 0.5 - this.viewKick * this.kickSide * 0.035 * hv * (1 - a * 0.85),
        rl * -0.42 + (1 - a) * 0.02 + bobX * 2 + sp * 0.35 + this.viewKick * this.kickSide * 0.07 * hv * (1 - a * 0.8));
      this.viewGun.visible = !(scoped && z > 0.8); // the scope overlay takes over
    }
  }

  /** Throw a casing / spent cell out of the ejection port (first-person view gun or robot gun). */
  ejectShell(u: Unit) {
    const g = u.isPlayer && this.firstPerson ? this.viewGunGrp : u.model.gunModel; if (!g) return;
    const kind = g.userData.shell as 'brass' | 'cell' | 'shell' | 'none'; if (kind === 'none') return;
    const p = tmpV3.copy(g.userData.eject); g.localToWorld(p);
    if (u.isPlayer && this.firstPerson) { const ej = this.viewGun.getObjectByName('eject'); if (ej) ej.getWorldPosition(p); }
    const right = tmpV4.set(Math.cos(u.yaw), 0, -Math.sin(u.yaw)); // robot's right
    if (u.isPlayer && this.firstPerson) right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const v = right.multiplyScalar(2.2 + Math.random()).add(tmpV5.set((Math.random() - 0.5) * 0.6, 2 + Math.random(), (Math.random() - 0.5) * 0.6));
    if (!u.isPlayer) v.add(u.vel);
    this.fx.shell(p, v, kind, u.isPlayer && this.firstPerson ? 0.5 : 1);
  }
}

const camDir = new THREE.Vector3(), tmpV3 = new THREE.Vector3(), tmpV4 = new THREE.Vector3(), tmpV5 = new THREE.Vector3();
const robotSphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
export function angDiff(a: number, b: number) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function turn(a: number, b: number, max: number) { const d = angDiff(a, b); return a + Math.max(-max, Math.min(max, d)); }
