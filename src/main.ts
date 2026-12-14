import * as style3d from './style3d';
import * as soldierMod from './soldier';
import * as THREE from 'three';
import './style.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-900.css';
import { Platform } from './platform';
import { buildEnv, buildSky, buildLights, setShadowQuality, followSun, buildPost, shared, HAZE, Quality, Post } from './gfx';
import { buildTerrain, applyMap, POINTS, BASES, height, world, MAP, obstacles, lineOfSight, rayHitWorld, foliage } from './terrain';
import { Game, PRIMARIES, SECONDARIES, GADGETS, DEFAULT_OPTS, BattleOpts, Weapon, GameMode } from './game';
import { GunPreview, RobotPreview } from './preview';
import { buildNav, walkableTo } from './nav';
import { MAPS, CUR, pickMap, mapFromUrl } from './maps';
import { Tutorial } from './tutorial';
import { applyVariant, pickVariant, updateVariant, refreshPostLook, setLastStand, currentVariant, VariantId } from './variants';
import { HUD, RANKS, rankOf, rankXp, ICON, CONTROLS_HTML } from './ui';
import { initInput, buildTouchControls, input, requestLock } from './input';
import { initAudio, setMuted, sfx, setListener, updateAmbience, setMusicState, setMusic } from './audio';
import { TEAM_COLORS, SKINS, setPlayerSkin } from './robot';
import { KITS } from './kits';
import { applyAtt, allowed, current, SLOTS, type Slot } from './attach';
import type { Att } from './guns';
import { STREAKS, streakById } from './streaks';
import { SHOP, ShopId } from './waves';
import { DailySave, ensureDay, chById, battleValue, skinReward, XP_REWARD } from './daily';
import { isUnlocked, unlockOf, nextUnlock, unlocksAt, SKIN_NAMES } from './progress';

interface Save { tut?: boolean; map?: string; weather?: string; music?: boolean; xp10?: boolean; gfx?: number; rm?: boolean; dn?: boolean; xp: number; battles: number; wins: number; kills: number; sens: number; sound: boolean; prim: string; sec?: string; att?: Record<string, Att>; gad: string; kit: string; skin: string; owned: string[]; waveBest?: number; daily?: DailySave; opts: BattleOpts }
const SAVE_KEY = 'boltfront_v1';
function loadSave(): Save {
  const d: Save = { xp: 0, battles: 0, wins: 0, kills: 0, sens: 1, sound: true, prim: 'ak47', gad: 'rocket', kit: 'pilot', skin: 'standard', owned: undefined as any, opts: { ...DEFAULT_OPTS } };
  try { const s = Platform.getItem(SAVE_KEY); if (s) return { ...d, ...JSON.parse(s) }; } catch {}
  return d;
}
let save: Save;
const persist = () => Platform.setItem(SAVE_KEY, JSON.stringify(save));

const bootT: [string, number][] = ((window as any).__bootT = []); const mark = (n: string) => bootT.push([n, Math.round(performance.now())]);
async function boot() {
  mark('boot'); Platform.loadingStart();
  await Platform.init(); mark('sdk');
  save = loadSave();
  if (save.opts.long === undefined) { save.opts = { ...save.opts, tickets: 230, teamSize: 16, long: false }; persist(); } // faster matches are the new default
  if (!save.xp10) { save.xp *= 10; save.xp10 = true; persist(); } // XP is now counted like the in-battle popups (x10)
  if (!Array.isArray(save.owned)) { save.owned = [save.prim, save.gad]; persist(); } // unlock system: old saves keep the weapons they had picked
  const unl = (id: string) => isUnlocked(id, save.xp, save.owned);
  if (!unl(save.kit)) save.kit = 'pilot'; if (!save.sec || !unl(save.sec)) save.sec = 'm1911'; save.att ??= {}; if (!unl(save.skin)) save.skin = 'standard';
  setPlayerSkin(save.skin);
  const touch = Platform.device !== 'desktop';
  document.body.classList.toggle('is-touch', touch);

  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  // Always full quality. Performance comes from dynamic resolution (renderScale 0.6-1.0), never from switching features off.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  const DPR = Math.min(devicePixelRatio, 1.5); let renderScale = 1;
  renderer.setPixelRatio(DPR);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const quality: Quality = 2; if ('gfx' in save) { delete save.gfx; persist(); }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE.clone(), 120, 430);
  scene.background = HAZE.clone();
  scene.environment = buildEnv(renderer); (scene as any).environmentIntensity = 0.8;
  const sky = buildSky();
  scene.add(sky);
  const { sun, hemi, fill } = buildLights(scene, quality);

  applyMap(pickMap(mapFromUrl() ?? save.map));
  mark('renderer'); buildTerrain(scene); mark('terrain');
  buildNav(); mark('nav');
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1200);

  const uiRoot = document.getElementById('ui')!;
  const hud = new HUD(uiRoot);
  const tut = new Tutorial(uiRoot, touch); tut.onDone = () => { save.tut = true; persist(); }; let helpChipShown = false;
  (window as any).__tut = tut;
  const overlay = document.createElement('div'); overlay.className = 'overlay'; uiRoot.appendChild(overlay);
  initInput(canvas, touch);
  if (touch) buildTouchControls(uiRoot);

  let nvOn = false; // night-vision goggles (N)
  let game: Game; let preview: GunPreview | null = null; let garage: RobotPreview | null = null;
  const applyLoadout = () => {
    if (!game) return;
    game.playerPrim = applyAtt(PRIMARIES.find((w) => w.id === save.prim) ?? PRIMARIES[0], save.att?.[save.prim]);
    game.playerSec = applyAtt(SECONDARIES.find((w) => w.id === save.sec) ?? SECONDARIES[0], save.att?.[save.sec ?? 'm1911']);
    game.playerGad = GADGETS.find((w) => w.id === save.gad) ?? GADGETS[0];
    game.playerKit = save.kit as any;
  };
  const SETS: { key: keyof BattleOpts; label: string; vals: { v: any; t: string }[] }[] = [
    { key: 'teamSize', label: 'Soldiers per team', vals: [{ v: 8, t: '8' }, { v: 16, t: '16' }, { v: 22, t: '22' }, { v: 30, t: '30' }] },
    { key: 'difficulty', label: 'Difficulty', vals: [{ v: 0, t: 'Easy' }, { v: 1, t: 'Normal' }, { v: 2, t: 'Hard' }] },
    { key: 'tickets', label: 'Tickets', vals: [{ v: 150, t: '150' }, { v: 230, t: '230' }, { v: 350, t: '350' }] },
    { key: 'long', label: 'Match length', vals: [{ v: false, t: 'Short' }, { v: true, t: 'Long' }] },
    { key: 'vehicles', label: 'Vehicles', vals: [{ v: true, t: 'On' }, { v: false, t: 'Off' }] },
  ];
  const gfxHtml = () => `<div class="seg dn"><span>Damage numbers</span><div>${['On', 'Off'].map((t, i) => `<button data-dn="${i}" class="${(save.dn !== false) === !i ? 'sel' : ''}">${t}</button>`).join('')}</div></div><div class="seg mu"><span>Music</span><div>${['On', 'Off'].map((t, i) => `<button data-mu="${i}" class="${(save.music !== false) === !i ? 'sel' : ''}">${t}</button>`).join('')}</div></div><div class="seg rm"><span>Reduce motion</span><div>${['Off', 'On'].map((t, i) => `<button data-rm="${i}" class="${!!save.rm === !!i ? 'sel' : ''}">${t}</button>`).join('')}</div></div>`;
  const applyMotion = () => { if (game) game.fx.reduceMotion = !!save.rm; hud.reduceMotion = !!save.rm; document.body.classList.toggle('rm', !!save.rm); };
  const bindRm = () => overlay.querySelectorAll<HTMLElement>('.rm button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); sfx.click(); save.rm = b.dataset.rm === '1'; persist(); applyMotion();
    b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  const bindGfx = () => { bindRm(); overlay.querySelectorAll<HTMLElement>('.mu button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); sfx.click(); save.music = b.dataset.mu === '0'; persist(); setMusic(save.music);
    b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
  })); overlay.querySelectorAll<HTMLElement>('.dn button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); sfx.click(); save.dn = b.dataset.dn === '0'; persist(); if (game) game.dmgNumbers = save.dn;
    b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
  })); };
  const settingsHtml = () => `<div class="setg"><div class="lt">BATTLE SETTINGS</div><div class="opts">${gfxHtml()}<div class="seg wx"><span>Weather</span><div>${WEATHER.map(([v, t]) => `<button data-wx="${v}" class="${(save.weather ?? 'random') === v ? 'sel' : ''}">${t}</button>`).join('')}</div></div>${SETS.map((s) => `<div class="seg"><span>${s.label}</span><div>${s.vals.map((o) => `<button data-k="${s.key}" data-v="${o.v}" class="${save.opts[s.key] === o.v ? 'sel' : ''}">${o.t}</button>`).join('')}</div></div>`).join('')}</div></div>`;
  const WEATHER: [string, string][] = [['random', 'Random'], ['sunset', 'Sunset'], ['fog', 'Mist'], ['storm', 'Storm'], ['night', 'Night']];
  const bindSettings = () => {
    overlay.querySelectorAll<HTMLElement>('.maps button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); if (b.dataset.mapid === CUR.id) return;
      // the world (terrain, nav, props) is built once at boot: a new map loads fresh
      save.map = b.dataset.mapid; persist();
      b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b)); b.innerHTML = '<b>LOADING...</b>';
      const u = new URL(location.href); u.searchParams.delete('mapid'); setTimeout(() => location.replace(u.toString()), 60);
    }));
    overlay.querySelectorAll<HTMLElement>('.wx button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); save.weather = b.dataset.wx; persist();
      b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      if (save.weather !== 'random') applyVariant(pickVariant(save.weather), { renderer, scene, sky, sun, hemi, fill, post: () => post });
    }));
    overlay.querySelectorAll<HTMLElement>('.seg button[data-k]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click();
      const k = b.dataset.k as keyof BattleOpts; const raw = b.dataset.v!;
      (save.opts as any)[k] = raw === 'true' ? true : raw === 'false' ? false : +raw;
      persist();
      b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      newGame(); // rebuild the battle behind the menu with the new settings
    }));
  };
  // stat bars on the weapon cards (relative to the best primary in each stat)
  const st = (w: Weapon) => ({ dmg: w.dmg * w.pellets, rate: w.rate, range: w.range, ctl: 1 / (w.kick * 40 + w.spread * 30 + w.bloom * 60 + 0.2) });
  const mx = { dmg: 0, rate: 0, range: 0, ctl: 0 }; for (const w of PRIMARIES) { const s = st(w); for (const k of Object.keys(mx) as (keyof typeof mx)[]) mx[k] = Math.max(mx[k], s[k]); }
  const statBars = (w: Weapon) => { const s = st(w); return `<div class="stats">${([['dmg', 'DAMAGE'], ['rate', 'FIRE RATE'], ['range', 'RANGE'], ['ctl', 'CONTROL']] as const).map(([k, l]) => `<div><span>${l}</span><i><em style="width:${Math.round((s[k] / mx[k]) * 100)}%"></em></i></div>`).join('')}</div>`; };
  const lockTag = (id: string) => unl(id) ? '' : `<div class="lock"><svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/></svg>Rank ${unlockOf(id)!.rank + 1}</div>`;
  const lk = (id: string) => (unl(id) ? '' : 'locked');
  let loadTab: 'gear' | 'work' | 'skins' = 'gear'; let wsSlot: 'p' | 's' = 'p';
  const ALLW = [...PRIMARIES, ...SECONDARIES];
  const wsHtml = () => {
    const id = wsSlot === 'p' ? save.prim : save.sec!, base = ALLW.find((w) => w.id === id)!, a = save.att![id], w = applyAtt(base, a);
    const zoom = w.zoomFov <= 20 ? '8x' : w.zoomFov <= 32 ? '3x' : '1x';
    return `<div class="ws"><div class="wsw">${(['p', 's'] as const).map((k) => { const q = ALLW.find((x) => x.id === (k === 'p' ? save.prim : save.sec))!; return `<button data-ws="${k}" class="${wsSlot === k ? 'sel' : ''}"><span>${k === 'p' ? 'PRIMARY' : 'PISTOL'}</span><b>${q.name}</b></button>`; }).join('')}</div>
      <div class="wsg"><canvas class="wsc" data-gun="${w.key}"></canvas><div class="wsd">Zoom ${zoom} · Mag ${w.mag} · Reload ${w.reload.toFixed(1)} s${w.sup ? ' · Suppressed' : ''}</div></div>
      ${SLOTS.map((sl) => { const ok = allowed(base, sl.k), cur = current(base, a, sl.k); return `<div class="slot"><div class="lt">${sl.name}</div><div class="opts">${sl.list.filter((o) => ok.includes(o.id)).map((o) => `<button data-sl="${sl.k}" data-v="${o.id}" class="${cur === o.id ? 'sel' : ''}"><b>${o.name}</b><span>${o.desc}</span></button>`).join('')}</div></div>`; }).join('')}
      <button class="wsr">RESET TO FACTORY</button></div>`;
  };
  const skinsHtml = () => `<div class="row skins">${Object.keys(SKINS).map((id) => `<button class="wpn skn ${id === save.skin ? 'sel' : ''} ${lk(id)}" data-s="${id}"><i class="sw" style="background:linear-gradient(135deg,${SKINS[id].swatch[0]} 50%,${SKINS[id].swatch[1]} 50%)"></i><b>${SKIN_NAMES[id]}</b>${lockTag(id)}</button>`).join('')}</div>`;
  const loadoutHtml = (tabs = false) => `<div class="load">
      ${tabs ? `<div class="ltabs"><button data-tab="gear" class="${loadTab === 'gear' ? 'sel' : ''}">LOADOUT</button><button data-tab="work" class="${loadTab === 'work' ? 'sel' : ''}">WORKSHOP</button><button data-tab="skins" class="${loadTab === 'skins' ? 'sel' : ''}">SKINS</button></div>` : ''}
      ${tabs && loadTab === 'skins' ? skinsHtml() : tabs && loadTab === 'work' ? wsHtml() : `<div class="lt">CLASS</div>
      <div class="row kits">${KITS.map((k) => `<button class="wpn kit ${k.id === save.kit ? 'sel' : ''} ${lk(k.id)}" data-k="${k.id}"><b>${k.name}</b><em>${k.abil}</em><span>${k.desc}</span>${lockTag(k.id)}</button>`).join('')}</div>
      <div class="lt">PRIMARY WEAPON</div>
      <div class="row">${PRIMARIES.map((w) => `<button class="wpn ${w.id === save.prim ? 'sel' : ''} ${lk(w.id)}" data-p="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${statBars(w)}${lockTag(w.id)}</button>`).join('')}</div>
      <div class="lt">PISTOL</div>
      <div class="row">${SECONDARIES.map((w) => `<button class="wpn ${w.id === save.sec ? 'sel' : ''} ${lk(w.id)}" data-q="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${statBars(w)}${lockTag(w.id)}</button>`).join('')}</div>
      <div class="lt">GADGET</div>
      <div class="row g2">${GADGETS.map((w) => `<button class="wpn ${w.id === save.gad ? 'sel' : ''} ${lk(w.id)}" data-g="${w.id}"><canvas data-gun="${w.id}"></canvas><b>${w.name}</b><span>${w.desc}</span>${lockTag(w.id)}</button>`).join('')}</div>`}
    </div>`;
  /** pick an item; returns false (and does nothing) when it is still locked */
  const pick = (kind: 'p' | 'q' | 'g' | 'k' | 's', id: string) => {
    if (!unl(id)) return false;
    if (kind === 'p') save.prim = id; else if (kind === 'q') save.sec = id; else if (kind === 'g') save.gad = id; else if (kind === 'k') save.kit = id;
    else { save.skin = id; setPlayerSkin(id); garage?.clear(); }
    persist(); applyLoadout(); return true;
  };
  (window as any).__weaponsList = () => [...PRIMARIES.map((w) => [w.id, false, allowed(w, 'o')]), ...SECONDARIES.map((w) => [w.id, true, allowed(w, 'o')])];
  (window as any).__pick = pick; (window as any).__save = () => save;
  const rerenderLoad = () => { const l = overlay.querySelector('.load')!; l.outerHTML = loadoutHtml(true); bindLoadout(); };
  const bindLoadout = () => {
    overlay.querySelectorAll<HTMLElement>('.ws [data-ws]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); wsSlot = b.dataset.ws as any; rerenderLoad(); }));
    overlay.querySelectorAll<HTMLElement>('.ws [data-sl]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); const id = wsSlot === 'p' ? save.prim : save.sec!;
      const a = (save.att![id] ??= {}); (a as any)[b.dataset.sl as Slot] = b.dataset.v; persist(); applyLoadout(); rerenderLoad();
    }));
    overlay.querySelector('.ws .wsr')?.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); delete save.att![wsSlot === 'p' ? save.prim : save.sec!]; persist(); applyLoadout(); rerenderLoad(); });
    overlay.querySelectorAll<HTMLElement>('.ltabs button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); loadTab = b.dataset.tab as any;
      const l = overlay.querySelector('.load')!; l.outerHTML = loadoutHtml(true); bindLoadout();
    }));
    overlay.querySelectorAll<HTMLElement>('.wpn').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const kind = b.dataset.p ? 'p' : b.dataset.q ? 'q' : b.dataset.g ? 'g' : b.dataset.k ? 'k' : 's';
      const id = b.dataset.p ?? b.dataset.q ?? b.dataset.g ?? b.dataset.k ?? b.dataset.s!;
      if (!pick(kind, id)) { sfx.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; }
      sfx.click();
      overlay.querySelectorAll<HTMLElement>('.wpn').forEach((x) => x.classList.toggle('sel', x.dataset.p === save.prim || x.dataset.q === save.sec || x.dataset.g === save.gad || x.dataset.k === save.kit || x.dataset.s === save.skin));
    }));
  };
  const nextHtml = (xp: number) => { const n = nextUnlock(xp); if (!n) return '<div class="nxt">Everything unlocked</div>';
    const sw = n.u.kind === 'skin' ? `<i class="sw" style="background:linear-gradient(135deg,${SKINS[n.u.id].swatch[0]} 50%,${SKINS[n.u.id].swatch[1]} 50%)"></i>` : n.u.kind === 'kit' ? '' : `<canvas data-gun="${n.u.id}"></canvas>`;
    return `<div class="nxt">${sw}<div><span>NEXT UNLOCK · RANK ${n.u.rank + 1}</span><b>${n.u.name}</b><em>${n.left} XP left</em></div></div>`; };
  let post: Post | null = null;
  let state: 'start' | 'play' | 'paused' | 'dead' | 'over' = 'start';
  const newGame = () => {
    // clear previous robots/fx
    if (game) {
      for (const u of game.units) scene.remove(u.model.root);
      for (const v of game.vehicles) scene.remove(v.root);
      camera.remove(game.viewGun);
      game.dispose();
    }
    applyVariant(pickVariant(save.weather), { renderer, scene, sky, sun, hemi, fill, post: () => post });
    game = new Game(scene, camera, { ...DEFAULT_OPTS, ...save.opts });
    game.sensitivity = save.sens; game.dmgNumbers = save.dn !== false;
    applyMotion();
    nvOn = false; applyLoadout(); game.equipPlayer(true); // start every battle with the last used class, guns and attachments
    hud.g = game; hud.baseXp = save.xp; setLastStand(0);
    const qs = +(new URLSearchParams(location.search).get('streak') ?? 0); if (qs) game.streaks.avail = STREAKS.filter((q) => q.kills <= qs).map((q) => q.id);
  };
  newGame();
  (window as any).__game = () => game; (window as any).__renderer = renderer; (window as any).__post = () => post; (window as any).__sun = sun; (window as any).__height = height; (window as any).__points = POINTS; (window as any).__walk = walkableTo; (window as any).__input = input; (window as any).__map = () => CUR.id; (window as any).__sfx = sfx; (window as any).__style3d = style3d; (window as any).__soldier = soldierMod; (window as any).__obstacles = () => obstacles; (window as any).__T = { lineOfSight, rayHitWorld, foliage };
  (window as any).__setVariant = (id: VariantId) => applyVariant(id, { renderer, scene, sky, sun, hemi, fill, post: () => post });
  (window as any).__newGame = () => newGame();

  const applySound = () => { setMuted(!save.sound || Platform.muted); setMusic(save.music !== false); };
  Platform.onMuteChange(applySound); applySound();

  const applyQuality = () => {
    setShadowQuality(sun, quality);
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(DPR * renderScale);
    if (!post) post = buildPost(renderer, scene, camera, innerWidth, innerHeight);
    post.setSize(innerWidth, innerHeight);
  };
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    post?.setSize(w, h);
    document.documentElement.style.setProperty('--u', Math.min(w / 1280, h / 720) + '');
  };
  addEventListener('resize', resize); applyQuality(); resize(); refreshPostLook(post!);

  // ---------- overlays ----------
  // ---------- daily challenges ----------
  const daily = () => (save.daily = ensureDay(save.daily));
  const dailyExtra = () => ({ wave: game.waves ? game.waves.wave : 0, win: game.winner === 0, mode: game.mode, over: game.over });
  const dailyVal = (k: number) => { const d = daily(), c = chById(d.ids[k]), v = battleValue(c.metric, game.stats, dailyExtra()); return c.metric === 'wave' ? Math.max(d.prog[k], v) : d.prog[k] + v; };
  const rewardText = (k: number) => { if (k < 2) return `+${XP_REWARD[k]} XP`; const sk = skinReward(save.xp, save.owned); return sk ? `Skin: ${sk.name}` : `+${XP_REWARD[2]} XP`; };
  /** check live progress; completing one pays out at once */
  const dailyCheck = () => {
    const d = daily();
    d.ids.forEach((id, k) => {
      if (d.done[k]) return; const c = chById(id);
      if (dailyVal(k) >= c.n) {
        d.done[k] = true; d.prog[k] = c.n;
        const sk = k === 2 ? skinReward(save.xp, save.owned) : null;
        if (sk) save.owned.push(sk.id); else { save.xp += XP_REWARD[k]; hud.baseXp += XP_REWARD[k]; }
        persist(); sfx.capture(true);
        hud.banner('CHALLENGE COMPLETE', `${c.text} · ${sk ? 'New skin: ' + sk.name : '+' + XP_REWARD[k] + ' XP'}`, '#9fe07a');
      }
    });
  };
  /** end of battle: bank the battle's progress */
  const dailyCommit = () => { dailyCheck(); const d = daily(); d.ids.forEach((id, k) => { if (!d.done[k]) d.prog[k] = Math.min(chById(id).n, dailyVal(k)); }); persist(); };
  const dailyHtml = () => { const d = daily(); return `<div class="daily"><div class="dt">DAILY CHALLENGES</div>${d.ids.map((id, k) => { const c = chById(id), v = Math.min(c.n, d.prog[k]);
    return `<div class="dc ${d.done[k] ? 'done' : ''}"><div><span>${c.text}</span><em>${d.done[k] ? 'DONE' : rewardText(k)}</em></div><i><u style="width:${(v / c.n) * 100}%"></u></i><b>${v}/${c.n}</b></div>`; }).join('')}</div>`; };
  (window as any).__daily = () => daily(); (window as any).__dailyCheck = () => dailyCheck();
  const rankBlock = () => {
    const ri = rankOf(save.xp), next = ri < RANKS.length - 1 ? rankXp(ri + 1) : rankXp(ri), prev = rankXp(ri);
    const pct = ri < RANKS.length - 1 ? ((save.xp - prev) / (next - prev)) * 100 : 100;
    return `<div class="rank"><div class="rn"><span>RANK ${ri + 1}</span> ${RANKS[ri]}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="rx">${save.xp} / ${next} XP</div></div>${nextHtml(save.xp)}`;
  };
  const show = (html: string) => { overlay.innerHTML = html; overlay.classList.add('show'); };
  const hide = () => { overlay.classList.remove('show'); overlay.innerHTML = ''; document.body.classList.remove('battle-over', 'in-menu'); };

  const startPlay = () => {
    initAudio(); applySound();
    if (state === 'start') { game.equipPlayer(); tut.begin(!save.tut && !game.autopilot, !helpChipShown, game); helpChipShown = true; } // first battle ever: short tutorial; first battle of a session: 'Press H for help' chip
    hide(); state = 'play';
    requestLock();
    Platform.gameplayStart();
  };
  const MODES: [GameMode, string, string][] = [['conquest', 'CONQUEST', 'Hold more flags, drain tickets'], ['frontline', 'FRONTLINE', 'One point at a time, push the line'], ['waves', 'WAVES', 'Defend the core against waves']];
  const modesHtml = () => `<div class="lt">MAP</div><div class="modes maps">${MAPS.map((m) => `<button data-mapid="${m.id}" class="${CUR.id === m.id ? 'sel' : ''}"><b>${m.name}</b><span>${m.desc}</span></button>`).join('')}</div><div class="lt">GAME MODE</div><div class="modes">${MODES.map(([m, n, d]) => `<button data-m="${m}" class="${(save.opts.mode ?? 'conquest') === m ? 'sel' : ''}"><b>${n}</b><span>${m === 'waves' && save.waveBest ? `Best: wave ${save.waveBest}` : d}</span></button>`).join('')}</div>`;
  const showStart = () => {
    state = 'start'; document.body.classList.add('in-menu');
    show(`<div class="panel start garage">
      <div class="gcol">
        <div class="logo">BOLT<span>FRONT</span></div>
        <div class="sub">Two armies. Five flags. One island.</div>
        <div class="bay"><canvas data-robot="player" data-team="0" data-player="1"></canvas><div class="bayname">YOUR SOLDIER · TIDE CORPS</div></div>
        ${rankBlock()}
        ${dailyHtml()}
      </div>
      <div class="ocol">${modesHtml()}${loadoutHtml(true)}${settingsHtml()}</div>
      <button class="big go">${touch ? 'TAP TO DEPLOY' : 'CLICK TO DEPLOY'}</button>
    </div>`);
    bindLoadout(); bindSettings(); bindGfx();
    overlay.querySelectorAll<HTMLElement>('.modes:not(.maps) button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); save.opts.mode = b.dataset.m as GameMode; persist(); newGame();
      overlay.querySelectorAll('.modes:not(.maps) button').forEach((x) => x.classList.toggle('sel', x === b));
    }));
    overlay.querySelector('.go')!.addEventListener('click', (e) => { e.stopPropagation(); startPlay(); });
  };
  const showPause = () => {
    state = 'paused';
    Platform.gameplayStop();
    show(`<div class="panel pause">
      <h2>PAUSED</h2>
      <label class="opt">Sound <button class="tg snd">${save.sound ? 'ON' : 'OFF'}</button></label>
      ${gfxHtml()}
      <label class="opt">Mouse sensitivity <input class="sens" type="range" min="0.3" max="2.5" step="0.05" value="${save.sens}"></label>
      ${touch ? '' : `<div class="ctrl">${CONTROLS_HTML}</div>`}
      <button class="big go">RESUME</button>
      ${game.player.alive && !game.over ? `<button class="sec reload">CHANGE LOADOUT <span>counts as a death</span></button>` : ''}
      <button class="sec quit">RESTART BATTLE</button>
      <button class="sec menu">MAIN MENU <span>loadout, workshop, skins, settings</span></button>
    </div>`);
    overlay.querySelector('.reload')?.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); hide(); state = 'play'; game.redeploy(); });
    overlay.querySelector('.snd')!.addEventListener('click', (e) => { e.preventDefault(); save.sound = !save.sound; persist(); applySound(); (e.target as HTMLElement).textContent = save.sound ? 'ON' : 'OFF'; });
    overlay.querySelector('.sens')!.addEventListener('input', (e) => { save.sens = +(e.target as HTMLInputElement).value; game.sensitivity = save.sens; persist(); });
    bindGfx();
    overlay.querySelector('.go')!.addEventListener('click', () => startPlay());
    overlay.querySelector('.quit')!.addEventListener('click', () => { newGame(); startPlay(); });
    overlay.querySelector('.menu')!.addEventListener('click', (e) => { e.stopPropagation(); sfx.click(); newGame(); showStart(); });
  };
  let deployT = 0, deathPending: string | null = null, deathT = 0;
  let mapCache = '';
  const mapUrl = () => (mapCache ||= ((hud as any).terrainImg ?? hud.renderTerrain(300)).toDataURL());
  const smx = (x: number) => 50 - (x / (MAP * 2)) * 100, smz = (z: number) => 50 - (z / (MAP * 2)) * 100;
  const spotsHtml = () => {
    const def = game.defaultSpawn();
    if (game.playerSpawnPoint === -2 || !game.spawnOptions().some((o) => o.key === game.playerSpawnPoint && o.ok)) game.playerSpawnPoint = def;
    const f = game.fronts[0];
    return POINTS.map((p, i) => game.points[i].owner === 0 && !game.points[i].contested ? '' : `<div class="enemy ${f.includes(i) ? 'front' : ''}" style="left:${smx(p.x)}%;top:${smz(p.z)}%;background:${game.points[i].owner === 1 ? TEAM_COLORS[1] : '#e8e2d4'}">${p.name}</div>`).join('')
      + game.spawnOptions().map((o) => `<button class="spot ${o.squad ? 'mate' : ''} ${o.key === game.playerSpawnPoint ? 'sel' : ''} ${o.ok ? '' : 'off'} ${o.key === def ? 'def' : ''}" data-pi="${o.key}" style="left:${smx(o.x)}%;top:${smz(o.z)}%"${o.ok ? '' : ' disabled'}>${o.label}${o.ok ? '' : `<em>${o.why}</em>`}</button>`).join('');
  };
  const bindSpots = () => overlay.querySelectorAll<HTMLElement>('.spot').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); if (b.classList.contains('off')) return; game.playerSpawnPoint = +b.dataset.pi!; sfx.click();
    overlay.querySelectorAll('.spot').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  let spotRefresh = 0;
  const showDeath = (killer: string) => {
    state = 'dead';
    deployT = 5; game.playerSpawnPoint = -2; // -2 = pick the default (closest to the front)
    show(`<div class="panel death">
      ${killer ? `<h2>DESTROYED</h2><div class="by">by <b style="color:${TEAM_COLORS[1]}">${killer}</b></div>` : `<h2>REDEPLOY</h2><div class="by">Pick a new loadout and a deploy point</div>`}
      <div class="sp-title">CHOOSE DEPLOY POINT <span>FRONT: ${game.fronts[0].map((i) => POINTS[i].name).join(' + ')}</span></div>
      <div class="smap"><img alt="" src="${mapUrl()}"><div class="spots">${spotsHtml()}</div></div>
      <div class="dbtns"><button class="big go">DEPLOY <span class="cd"></span></button><button class="big quick">QUICK SPAWN${touch ? '' : ' <kbd>Space</kbd>'}</button></div>
      ${loadoutHtml(true)}
    </div>`);
    bindLoadout(); bindSpots();
    overlay.querySelector('.go')!.addEventListener('click', (e) => { e.stopPropagation(); deploy(); });
    overlay.querySelector('.quick')!.addEventListener('click', (e) => { e.stopPropagation(); quickSpawn(); });
  };
  let quickWanted = false;
  /** spawn at the default (front) option as soon as the respawn timer allows */
  const quickSpawn = () => { if (state !== 'dead') return; game.playerSpawnPoint = game.defaultSpawn(); quickWanted = true; deploy(); };
  const deploy = () => {
    if (state !== 'dead' || game.player.respawnT > 0.01) return;
    quickWanted = false;
    game.spawn(game.player);
    hide(); state = 'play'; requestLock();
  };
  let orbitA = 0;
  const countUp = (root: ParentNode) => root.querySelectorAll<HTMLElement>('[data-n]').forEach((el, k) => {
    const n = +el.dataset.n!, suf = el.dataset.s ?? ''; const t0 = performance.now() + 350 + k * 180;
    const step = (now: number) => { const f = Math.min(1, Math.max(0, (now - t0) / 900)); el.textContent = Math.round(n * (1 - (1 - f) ** 3)) + suf; if (f < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  const showOver = (winner: number) => {
    state = 'over';
    Platform.gameplayStop();
    const s = game.stats;
    dailyCommit();
    const W = game.waves, reached = W ? W.wave : 0, best = W && reached > (save.waveBest ?? 0);
    if (W && best) save.waveBest = reached;
    const xp = s.xp + (W ? 0 : winner === 0 ? 1500 : 500);
    const before = rankOf(save.xp), xpBefore = save.xp;
    save.xp += xp; save.battles++; save.kills += s.kills; if (winner === 0) save.wins++;
    persist();
    const after = rankOf(save.xp);
    const newUn: string[] = []; for (let r = before + 1; r <= after; r++) newUn.push(...unlocksAt(r).map((u) => u.name));
    if (winner === 0) Platform.happytime();
    document.exitPointerLock?.();
    const pct = (x: number, ri: number) => ri < RANKS.length - 1 ? ((x - rankXp(ri)) / (rankXp(ri + 1) - rankXp(ri))) * 100 : 100;
    const startPct = after > before ? 0 : pct(xpBefore, after), endPct = pct(save.xp, after);
    const acc = s.shots ? Math.round((s.hits / s.shots) * 100) : 0;
    const confetti = winner === 0 && !save.rm ? `<div class="confetti">${Array.from({ length: 70 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#19c9d6', '#ffcf6a', '#ffffff', '#9ff9ff'][i % 4]};animation-delay:${((i * 53) % 100) / 60}s;animation-duration:${2.6 + ((i * 29) % 10) / 6}s"></i>`).join('')}</div>` : '';
    // MVP: best robot of the battle (kills, captures, few deaths), from either army
    const mvp = [...game.units].sort((a, b) => (b.kills * 2 + b.caps * 3 - b.deaths * 0.5) - (a.kills * 2 + a.caps * 3 - a.deaths * 0.5))[0];
    const rows: [string, number, number][] = [['Kills', s.kills, 100], ['Headshots', s.heads, 50], ['Captures', s.caps, 150], ['Assists', s.assists, 50]];
    show(`${confetti}<div class="overfull ${winner === 0 ? 'win' : 'lose'}">
      <div class="otitle">${W ? 'OVERRUN' : winner === 0 ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="osub">${W ? `You held out until wave ${reached}${best ? ' · NEW BEST!' : ` · Best: wave ${save.waveBest ?? reached}`}` : winner === 0 ? 'Tide Corps holds the island' : 'Ember Legion took the island'}</div>
      <div class="ogrid">
        <div class="mvp"><div class="mvl">MVP</div><canvas data-robot="mvp" data-team="${mvp.team}" data-gun="${mvp.prim.id}" data-player="${mvp.isPlayer ? 1 : 0}" data-close="1"></canvas>
          <div class="mvn" style="color:${TEAM_COLORS[mvp.team]}">${mvp.isPlayer ? 'YOU' : mvp.name}</div><div class="mvs">${mvp.kills} kills · ${mvp.caps} captures · ${mvp.deaths} deaths</div></div>
        <div class="ores">
          <div class="stats">
            <div><b data-n="${s.kills}">0</b><span>Kills</span></div><div><b data-n="${s.deaths}">0</b><span>Deaths</span></div>
            <div><b data-n="${s.caps}">0</b><span>Captures</span></div><div><b data-n="${acc}" data-s="%">0%</b><span>Accuracy</span></div>
          </div>
          <div class="rew">${rows.map(([l, n, v]) => `<div><span>${l} <i>${n} × ${v}</i></span><b>+${n * v}</b></div>`).join('')}${W ? `<div><span>Waves cleared <i>${Math.max(0, reached - 1)}</i></span><b>incl.</b></div>` : `<div><span>${winner === 0 ? 'Victory bonus' : 'Battle bonus'}</span><b>+${winner === 0 ? 1500 : 500}</b></div>`}${s.best >= 3 ? `<div class="bst"><span>Best streak</span><b>${s.best}</b></div>` : ''}</div>
          <div class="xp">+<span data-n="${xp}">0</span> XP${after > before ? ` &nbsp;·&nbsp; <b>PROMOTED TO ${RANKS[after].toUpperCase()}</b>` : ''}</div>${newUn.length ? `<div class="unl">UNLOCKED: <b>${newUn.join(' · ')}</b></div>` : ''}
          <div class="rank"><div class="rn"><span>RANK ${after + 1}</span> ${RANKS[after]}</div><div class="bar"><i class="xpfill" style="width:${startPct}%"></i></div><div class="rx">${save.xp} / ${after < RANKS.length - 1 ? rankXp(after + 1) : rankXp(after)} XP</div></div>
          ${nextHtml(save.xp)}
        </div>
      </div>
      <div class="dbtns"><button class="big go">NEXT BATTLE</button><button class="big menu quick">MAIN MENU</button></div>
    </div>`);
    countUp(overlay); document.body.classList.add('battle-over');
    setTimeout(() => { const f = overlay.querySelector<HTMLElement>('.xpfill'); if (f) f.style.width = endPct + '%'; }, 700);
    overlay.querySelector('.go')!.addEventListener('click', async () => {
      hide();
      await Platform.midgame();
      newGame(); startPlay();
    });
    overlay.querySelector('.menu')!.addEventListener('click', async () => {
      hide();
      await Platform.midgame();
      newGame(); showStart();
    });
  };

  // airstrike: pick the spot on a map (the battle keeps running)
  let strikeEl: HTMLElement | null = null;
  const closeStrike = (x: number | null, z = 0) => { strikeEl?.remove(); strikeEl = null; game.streaks.pickStrike(x, z); if (state === 'play') requestLock(); };
  const showStrike = () => {
    document.exitPointerLock?.(); strikeEl?.remove();
    strikeEl = document.createElement('div'); strikeEl.className = 'strike';
    const p = game.player, pts = POINTS.map((q, i) => `<i style="left:${smx(q.x)}%;top:${smz(q.z)}%;width:1.6em;height:1.6em;margin:-.8em;background:${game.points[i].owner < 0 ? '#e8e2d4' : TEAM_COLORS[game.points[i].owner]};font-size:.8em;font-style:normal;font-weight:700;text-align:center;line-height:1.6em;color:#141018">${q.name}</i>`).join('');
    const en = game.units.filter((u) => u.alive && u.team === 1 && (u.markT > game.time || game.streaks.spyT[0] > game.time || u.pos.distanceTo(p.pos) < 45)).map((u) => `<i class="en" style="left:${smx(u.pos.x)}%;top:${smz(u.pos.z)}%"></i>`).join('');
    strikeEl.innerHTML = `<h2>${streakById(game.streaks.pickId).name} · ${touch ? 'TAP' : 'CLICK'} THE TARGET</h2><div class="sm"><img alt="" src="${mapUrl()}">${pts}${en}<i class="me" style="left:${smx(p.pos.x)}%;top:${smz(p.pos.z)}%"></i></div><button>CANCEL</button>`;
    uiRoot.appendChild(strikeEl);
    strikeEl.querySelector('.sm')!.addEventListener('click', (ev) => {
      ev.stopPropagation(); const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), me = ev as MouseEvent;
      const px = ((me.clientX - r.left) / r.width) * 100, pz = ((me.clientY - r.top) / r.height) * 100;
      sfx.click(); closeStrike((50 - px) * MAP * 2 / 100, (50 - pz) * MAP * 2 / 100);
    });
    strikeEl.querySelector('button')!.addEventListener('click', (ev) => { ev.stopPropagation(); closeStrike(null); });
  };
  (window as any).__strikeAt = (x: number, z: number) => closeStrike(x, z);
  // waves shop between waves (the battle keeps running, 20 s)
  let shopEl: HTMLElement | null = null;
  const shopHtml = () => { const W = game.waves!; return `<div class="sh"><h2>SHOP · NEXT WAVE ${W.wave + 1}</h2><span>Scrap <b>${W.scrap}</b> · ${Math.ceil(W.breakT)} s</span></div>
    <div class="items">${SHOP.map((it, k) => `<button class="it ${W.canBuy(it.id) ? '' : 'no'}" data-id="${it.id}"><b>${it.name}</b><span>${it.desc}</span><em>${W.lv[it.id] >= it.max ? 'MAX' : W.price(it.id) + ' scrap'}</em>${it.id !== 'core' ? `<i>${W.lv[it.id]}/${it.max}</i>` : ''}${touch ? '' : `<kbd>${k + 1}</kbd>`}</button>`).join('')}</div>
    <button class="go2">START WAVE ${W.wave + 1} NOW</button>`; };
  const closeShop = (start: boolean) => { shopEl?.remove(); shopEl = null; if (start && game.waves && game.waves.state === 'break') game.waves.breakT = 0; if (state === 'play') requestLock(); };
  const showShop = () => {
    if (!game.waves || game.autopilot) return;
    shopEl?.remove(); document.exitPointerLock?.();
    shopEl = document.createElement('div'); shopEl.className = 'shop'; shopEl.innerHTML = shopHtml(); uiRoot.appendChild(shopEl);
    shopEl.addEventListener('click', (ev) => {
      ev.stopPropagation(); const t = (ev.target as HTMLElement).closest('button'); if (!t) return;
      if (t.classList.contains('go2')) { closeShop(true); return; }
      if (game.waves!.buy(t.dataset.id as ShopId)) sfx.click(); else sfx.deny();
      shopEl!.innerHTML = shopHtml();
    });
  };
  addEventListener('keydown', (e) => { if (!shopEl || !game.waves) return; const k = +e.key; if (k >= 1 && k <= SHOP.length) { if (game.waves.buy(SHOP[k - 1].id)) sfx.click(); else sfx.deny(); shopEl.innerHTML = shopHtml(); } });
  setInterval(() => { if (shopEl && game.waves) { const sp = shopEl.querySelector('.sh span'); if (sp) sp.innerHTML = `Scrap <b>${game.waves.scrap}</b> · ${Math.ceil(game.waves.breakT)} s`; } }, 250);
  hud.onEvent = (e) => {
    if (e.type === 'waveClear') { showShop(); return; }
    if (e.type === 'shopClose') { if (shopEl) closeShop(false); return; }
    if (e.type === 'pickstrike') { showStrike(); return; }
    if (e.type === 'died') { if (strikeEl) closeStrike(null); if (shopEl) closeShop(false); document.exitPointerLock?.(); state = 'dead'; deathPending = e.data; deathT = performance.now() + (e.data === '' ? 0 : game.killer && game.killer.alive ? 3100 : 600); }
    if (e.type === 'laststand') { setLastStand(e.data === 0 ? 1 : 0.6); }
    if (e.type === 'final') { setLastStand(1); }
    if (e.type === 'over') { sfx.stinger(e.data === 0); orbitA = Math.atan2(camera.position.x, camera.position.z); setTimeout(() => showOver(e.data), 1800); }
  };

  document.addEventListener('pointerlockchange', () => {
    if (!touch && !document.pointerLockElement && state === 'play' && !strikeEl && !shopEl) showPause();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && state === 'play' && game.player.alive) { nvOn = !nvOn; sfx.click(); game.events.push({ type: 'order', data: nvOn ? 'NIGHT VISION ON' : 'NIGHT VISION OFF' }); }
    if (e.code === 'KeyP' && state === 'play') { document.exitPointerLock?.(); if (touch || !document.pointerLockElement) showPause(); }
    if (e.code === 'Enter' && state === 'dead') deploy();
    if (e.code === 'Space' && state === 'dead' && deathPending === null) quickSpawn();
  });
  // touch: a pause button
  if (touch) {
    const pb = document.createElement('button'); pb.className = 'pausebtn'; pb.setAttribute('aria-label', 'Pause');
    pb.innerHTML = '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>';
    pb.addEventListener('click', () => { if (state === 'play') showPause(); });
    uiRoot.appendChild(pb);
  }
  addEventListener('blur', () => { if (state === 'play' && touch) showPause(); });

  Platform.onAdPause((p) => { if (p) Platform.gameplayStop(); });

  // ---------- loop ----------
  let last = performance.now(), prevNow = last, fpsEma = 1 / 60, slowT = 0, frameNo = 0;
  const noAuto = location.search.includes('noauto');
  const tmpCam = new THREE.Vector3();
  let dailyT = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    const running = state === 'play' || state === 'dead' || state === 'over' || state === 'start';
    if (running && !Platform.adPlaying) {
      // in the start screen the player robot just stands at base
      // the battle waits behind the start card until the player deploys (robots stand at their bases)
      if (state === 'start') { input.lookX = input.lookY = 0; game.camYaw += dt * 0.05; game.player.protectT = 1; }
      if (state !== 'start' || game.autopilot) game.update(dt);
    }
    dailyT -= dt; if (dailyT <= 0 && (state === 'play' || state === 'dead')) { dailyT = 0.5; dailyCheck(); }
    if (state === 'dead' && deathPending !== null) { if (now >= deathT || game.killcamT >= 3.2) { const k = deathPending; deathPending = null; showDeath(k); } }
    if (state === 'dead' && deathPending === null) {
      const cd = overlay.querySelector('.cd'); const left = Math.max(0, game.player.respawnT);
      if (cd) cd.textContent = left > 0.01 ? `(${Math.ceil(left)})` : '';
      overlay.querySelector('.go')?.classList.toggle('wait', left > 0.01);
      deployT -= dt;
      if (left <= 0.01 && (quickWanted || (game.autopilot && deployT < -6))) deploy(); // quick spawn queued; idle auto deploy only for autopilot tests (player chooses when to deploy)
      // squad mates move and get into fights: refresh the spawn buttons a few times a second
      spotRefresh -= dt;
      if (spotRefresh <= 0) { spotRefresh = 0.3; const box = overlay.querySelector('.spots'); if (box) { box.innerHTML = spotsHtml(); bindSpots(); } }
    }
    game.updateCamera(dt);
    if (game.over) { // slow orbit around the battlefield after the battle
      orbitA += dt * 0.07;
      camera.position.lerp(tmpCam.set(Math.sin(orbitA) * 150, 70, Math.cos(orbitA) * 150), Math.min(1, dt * 1.2));
      camera.lookAt(0, 4, 0);
    }
    // dynamic resolution: aim for 60 fps by scaling the render resolution (0.6-1.0), at most every 0.5 s, in small steps
    if (!noAuto) {
      fpsEma += (Math.min(0.1, (now - prevNow) / 1000) - fpsEma) * 0.08;
      slowT += dt;
      if (slowT > 0.5) {
        slowT = 0;
        const next = fpsEma > 1 / 55 ? Math.max(0.6, renderScale - 0.05) : fpsEma < 1 / 66 ? Math.min(1, renderScale + 0.05) : renderScale;
        if (next !== renderScale) { renderScale = next; (window as any).__rs = next; renderer.setPixelRatio(DPR * renderScale); post?.setSize(innerWidth, innerHeight); }
      }
    }
    prevNow = now;
    game.fx.setViewport(renderer.domElement.height, camera.fov);
    shared.uTime.value += dt; style3d.STYLE_TIME.value = shared.uTime.value;
    world.update(dt, game.fx, camera.position, shared.uTime.value);
    updateVariant(dt);
    setListener(camera.position.x, camera.position.y, camera.position.z, game.camYaw);
    { const ch = height(camera.position.x, camera.position.z); updateAmbience(dt, Math.max(0, 1 - Math.max(0, ch - 1) / 10), currentVariant() === 'storm', currentVariant() === 'fog'); }
    setMusicState(game.over ? 0.15 : game.lastStand[0] || game.lastStand[1] ? 1 : Math.min(0.8, 0.15 + game.combat), state === 'start');
    followSun(sun, game.player.alive && !game.fpv.drone.on ? game.player.pos : camera.position);
    // the shadow box only covers ~40 m around the player; refresh it every second frame (1-frame lag is invisible)
    sun.shadow.autoUpdate = false; if ((frameNo++ & 1) === 0) sun.shadow.needsUpdate = true;
    sky.position.copy(camera.position);
    hud.update(dt);
    tut.update(dt, game, state === 'play' && !game.over);
    // the small 3D previews in the menu start after the loading screen is gone (their own shaders compile then)
    if (drawn >= 2 && overlay.classList.contains('show') && overlay.querySelector('canvas[data-gun]')) { preview ??= new GunPreview(); preview.frame(overlay, dt); }
    if (drawn >= 2 && overlay.classList.contains('show') && overlay.querySelector('canvas[data-robot]')) { garage ??= new RobotPreview(); garage.frame(overlay, dt, save.prim); }
    // night vision: only while playing on foot or in a vehicle; the FPV thermal camera takes over while flying a drone
    style3d.nightVisionU.value = nvOn && state === 'play' && game.player.alive && !game.over && style3d.thermalU.value < 0.5 ? 1 : 0;
    if (style3d.nightVisionU.value > 0.5) for (const u of game.units) if (u.alive && u.team !== 0) u.model.uni.uFlash.value = 1; // goggles pick out enemy soldiers (green silhouette, see gfx.ts)
    post!.composer.render(dt);
    if (drawn < 3 && ++drawn === 2) { mark('first-frame'); hideBoot(); }
  };
  let drawn = 0;
  // the loading screen stays until the first frames (with shadows) are on screen, so the menu never appears frozen
  const hideBoot = () => { const bootEl = document.getElementById('boot'); if (bootEl) { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 450); } Platform.loadingStop(); };
  // compile every shader while the loading screen is still up (parallel compile where the GPU driver supports it),
  // so the first frames don't freeze; then draw one frame behind the loading screen
  // the menu (and the battle behind it, with its soldiers, guns and vehicles) is built first so every one of its shaders is in the scene
  showStart(); mark('menu');
  mark('pre-compile');
  try { await renderer.compileAsync(scene, camera); } catch {}
  mark('compiled');
  requestAnimationFrame(loop);
}
boot();
