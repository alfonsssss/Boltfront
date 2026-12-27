import * as style3d from './style3d';
import * as soldierMod from './soldier';
import * as vehiclesMod from './vehicles';
import * as THREE from 'three';
import './style.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-900.css';
import { Platform } from './platform';
import { buildEnv, buildSky, buildLights, setShadowQuality, followSun, buildPost, shared, HAZE, Quality, Post } from './gfx';
import { loadKit, hookShadowPass } from './kit';
import { planTerrain, buildTerrain, updateMapLod, applyMap, pointY, floorAt, coverDist, POINTS, viewR, BASES, height, world, MAP, obstacles, lineOfSight, rayHitWorld, foliage } from './terrain';
import { Game, PRIMARIES, SECONDARIES, GADGETS, DEFAULT_OPTS, BattleOpts, Weapon, GameMode } from './game';
import { GunPreview, RobotPreview } from './preview';
import { buildNav, walkableTo, setFlagY, navStats, flowDir, findPath, routeCost } from './nav';
import * as solidsMod from './solids';
import { MAPS, BATTLE_MAPS, CUR, pickMap, mapFromUrl } from './maps';
import { Tutorial } from './tutorial';
import { applyVariant, pickVariant, updateVariant, refreshPostLook, setLastStand, currentVariant, VariantId } from './variants';
import { HUD, RANKS, rankOf, rankXp } from './ui';
import { initInput, buildTouchControls, input, requestLock } from './input';
import { initAudio, setMuted, sfx, setListener, updateAmbience, setRoom, setMusicState, setMusic, setVolumes } from './audio';
import { TEAM_COLORS, setPlayerSkin } from './robot';
import { applyAtt, allowed } from './attach';
import { loadGunModels, loadGun, loadAllGuns } from './guns';
import { STREAKS, streakById } from './streaks';
import { RACE_GUNS } from './race';
import { SECTIONS, loadGear, missionGear } from './mission';
import { SHOP, ShopId } from './waves';
import { DailySave, ensureDay, chById, battleValue, skinReward, XP_REWARD } from './daily';
import { ladder, nextStep } from './attach';
import { ALLW } from './menu/common';
import { isUnlocked, nextUnlock, unlocksAt, oldUnlocks } from './progress';
import { loadSave, SAVE_KEY, type Save } from './save';
import { createMenu, type MenuCtx } from './menu';
import { breathe, onProgress, progress } from './breathe';

let save: Save;
const persist = () => Platform.setItem(SAVE_KEY, JSON.stringify(save));

const bootT: [string, number][] = ((window as any).__bootT = []); const mark = (n: string) => bootT.push([n, Math.round(performance.now())]);
async function boot() {
  mark('boot');
  // The page already shows the menu (index.html, #pre). Everything below happens behind it, side by side: downloads, the SDK and the ground of the map.
  const pre = (window as any).__pre as { go: boolean; progress(p: number): void }; onProgress((p) => pre.progress(p));
  progress('ground', 0, 2); progress('build', 0, 2); progress('draw', 0, 2);
  const guess = pickMap(mapFromUrl() ?? loadSave().start); applyMap(guess); setFlagY((p) => pointY(POINTS.indexOf(p as any)));
  let kit = Promise.all([loadKit(guess.id, true), guess.solo ? loadGear(true) : null, soldierMod.loadSoldiers(), vehiclesMod.loadVehicles(), loadGunModels('guns_a', true), ...[loadSave().prim, loadSave().sec ?? 'm1911', loadSave().gad].map((id) => loadGun(id, true))]) as Promise<unknown>;
  const sdk = Platform.init().then(() => Platform.loadingStart()); // the SDK only exists after init: Loading Start must come after it
  await breathe(); await planTerrain(); mark('ground'); await sdk; mark('sdk');
  // ?fresh = start over as a brand-new player (test aid): wipes the save once, then drops the flag from the URL
  if (new URLSearchParams(location.search).has('fresh')) { Platform.setItem(SAVE_KEY, ''); try { localStorage.removeItem(SAVE_KEY); } catch {} const u = new URL(location.href); u.searchParams.delete('fresh'); history.replaceState(null, '', u.toString()); }
  save = loadSave();
  if (save.opts.long === undefined) { save.opts = { ...save.opts, tickets: 230, teamSize: 16, long: false }; persist(); } // faster matches are the new default
  if (!save.xp10) { save.xp *= 10; save.xp10 = true; persist(); } // XP is now counted like the in-battle popups (x10)
  if (!Array.isArray(save.owned)) { save.owned = [save.prim, save.gad]; persist(); } // unlock system: old saves keep the weapons they had picked
  if (!save.arms2) { if (save.battles > 0 || save.xp > 0) save.owned = [...new Set([...save.owned, ...oldUnlocks(save.xp)])]; save.arms2 = true; persist(); }
  save.wk ??= {};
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

  if (!mapFromUrl() && save.start && save.start !== guess.id && MAPS.some((m) => m.id === save.start)) { applyMap(pickMap(save.start)); kit = Promise.all([kit, loadKit(CUR.id, true)]); await planTerrain(); } // the CrazyGames account remembers another map than this browser
  hookShadowPass(scene, sun);
  mark('renderer'); await kit; mark('models'); soldierMod.attachSoldiers(scene); await buildTerrain(scene); mark('terrain');
  await buildNav(); mark('nav');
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
    game.tune = (w) => applyAtt(w, save.att?.[w.id]);
    game.playerPrim = applyAtt(PRIMARIES.find((w) => w.id === save.prim) ?? PRIMARIES[0], save.att?.[save.prim]);
    game.playerSec = applyAtt(SECONDARIES.find((w) => w.id === save.sec) ?? SECONDARIES[0], save.att?.[save.sec ?? 'm1911']);
    game.playerGad = GADGETS.find((w) => w.id === save.gad) ?? GADGETS[0];
    game.playerKit = save.kit as any;
    if (game.mission) { const m = missionGear(save.att); game.playerPrim = m.prim; game.playerSec = m.sec; game.playerGad = m.gad; game.playerKit = m.kit; } // the mission has its own gear
  };
  const applyMotion = () => { if (game) game.fx.reduceMotion = !!save.rm; hud.reduceMotion = !!save.rm; document.body.classList.toggle('rm', !!save.rm); };
  /** pick an item; returns false (and does nothing) when it is still locked */
  const pick = (kind: 'p' | 'q' | 'g' | 'k' | 's', id: string) => {
    if (!unl(id)) return false;
    if (kind === 'p') save.prim = id; else if (kind === 'q') save.sec = id; else if (kind === 'g') save.gad = id; else if (kind === 'k') save.kit = id;
    else { save.skin = id; setPlayerSkin(id); garage?.clear(); }
    persist(); applyLoadout(); return true;
  };
  (window as any).__prims = [...PRIMARIES, ...SECONDARIES]; (window as any).__weaponsList = () => [...PRIMARIES.map((w) => [w.id, false, allowed(w, 'o')]), ...SECONDARIES.map((w) => [w.id, true, allowed(w, 'o')])];
  (window as any).__pick = pick; (window as any).__save = () => save;
  let post: Post | null = null; let orbit = false; // the camera circles the battlefield (result screen)
  let state: 'start' | 'play' | 'paused' | 'dead' | 'over' = 'start';
  const newGame = () => {
    // clear previous robots/fx
    if (game) {
      for (const u of game.units) scene.remove(u.model.root);
      for (const v of game.vehicles) scene.remove(v.root);
      camera.remove(game.viewGun);
      game.dispose();
    }
    orbit = false; hud.reset(); tut.stop(); document.body.classList.remove('ending', 'battle-over', 'is-dead');
    applyVariant(pickVariant(save.weather), { renderer, scene, sky, sun, hemi, fill, post: () => post });
    if (!!CUR.solo !== (save.opts.mode === 'mission')) save.opts.mode = CUR.solo ? 'mission' : 'conquest'; // the mission and its building belong together
    game = new Game(scene, camera, { ...DEFAULT_OPTS, ...save.opts, ...(save.battles === 0 && !(window as any).__hold ? { difficulty: 0 } : {}) }); // the very first battle is a gentle one
    game.sensitivity = save.sens; game.dmgNumbers = save.dn !== false;
    applyMotion();
    nvOn = false; applyLoadout(); game.equipPlayer(true); // start every battle with the last used class, guns and attachments
    hud.g = game; hud.baseXp = save.xp; setLastStand(0);
    const qs = +(new URLSearchParams(location.search).get('streak') ?? 0); if (qs) game.streaks.avail = STREAKS.filter((q) => q.kills <= qs).map((q) => q.id);
  };
  newGame();
  (window as any).__game = () => game; (window as any).__los = (a: THREE.Vector3, b: THREE.Vector3) => lineOfSight(a.x, a.y + 1.7, a.z, b.x, b.y + 1.4, b.z); (window as any).__soldier = soldierMod; (window as any).__vehicles = vehiclesMod; (window as any).__newGame = newGame; (window as any).__renderer = renderer; (window as any).__post = () => post; (window as any).__sun = sun; (window as any).__height = height; (window as any).__points = POINTS; (window as any).__bases = BASES; (window as any).__walk = walkableTo; (window as any).__input = input; (window as any).__map = () => CUR.id; (window as any).__sfx = sfx; (window as any).__style3d = style3d; (window as any).__soldier = soldierMod; (window as any).__obstacles = () => obstacles; (window as any).__T = { lineOfSight, rayHitWorld, foliage, floorAt, coverDist, pointY, navStats, flowDir, findPath, routeCost, solids: solidsMod };
  (window as any).__setVariant = (id: VariantId) => applyVariant(id, { renderer, scene, sky, sun, hemi, fill, post: () => post });
  (window as any).__newGame = () => newGame(); (window as any).__THREE = THREE;

  const vol = () => (save.vol ??= { master: 1, fx: 1, music: 1 });
  const applySound = () => { setMuted(!save.sound || Platform.muted); setMusic(save.music !== false); setVolumes(vol()); };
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
        hud.toast(`Challenge done: ${c.text}. ${sk ? 'New skin: ' + sk.name : '+' + XP_REWARD[k] + ' XP'}`, '#9cc06a');
      }
    });
  };
  /** end of battle: bank the battle's progress */
  const dailyCommit = () => { dailyCheck(); const d = daily(); d.ids.forEach((id, k) => { if (!d.done[k]) d.prog[k] = Math.min(chById(id).n, dailyVal(k)); }); persist(); };
  (window as any).__daily = () => daily(); (window as any).__dailyCheck = () => dailyCheck();
  const show = (html: string) => { menu.close(); document.body.classList.remove('is-dead'); overlay.classList.remove('dead'); overlay.innerHTML = html; overlay.classList.add('show'); };
  const hide = () => { menu.close(); hud.clearVerdict(); document.body.classList.remove('is-dead'); overlay.classList.remove('show', 'dead'); overlay.innerHTML = ''; document.body.classList.remove('battle-over', 'in-menu'); };

  const startPlay = () => {
    initAudio(); applySound();
    if (state === 'start') { game.equipPlayer(); if (save.tut && save.startIn && !game.autopilot) game.startInVehicle(game.vehicles.find((v) => v.team === 0 && v.alive && v.spec.kind === save.startIn)); tut.begin(!save.tut && !game.autopilot, !helpChipShown, game); helpChipShown = true; } // first battle ever: short tutorial; first battle of a session: 'Press H for help' chip
    hide(); state = 'play'; input.lookX = input.lookY = 0; // mouse movement on the result screen must not turn the soldier
    requestLock();
    Platform.gameplayStart();
  };
  const showStart = () => { state = 'start'; document.body.classList.add('in-menu'); menu.home(); };
  const showPause = () => {
    state = 'paused';
    Platform.gameplayStop(); document.body.classList.add('in-menu');
    menu.pause({
      canRedeploy: game.player.alive && !game.over && !game.race && !game.mission,
      resume: () => startPlay(),
      redeploy: () => { sfx.click(); hide(); state = 'play'; game.redeploy(); },
      restart: () => { newGame(); startPlay(); },
      mainMenu: () => { sfx.click(); newGame(); showStart(); },
    });
  };
  let deployT = 0;
  let mapCache = '';
  const mapImg = (id: string) => `./maps/${id}.jpg`;
  const mapUrl = () => (mapCache ||= ((hud as any).terrainImg ?? hud.renderTerrain(300)).toDataURL());
  // ---------- menu (src/menu): home, play flow, loadout, skins, workshop, challenges, settings, pause ----------
  let held = false; let snap: ((c: HTMLCanvasElement) => void) | null = null, stillEl: HTMLCanvasElement | null = null;
  /** freeze the picture: a copy of the next frame lies over the 3D view */
  const still = () => new Promise<void>((ok) => { snap = (c) => { const q = stillEl = document.createElement('canvas'); q.className = 'still'; q.width = Math.min(1280, c.width); q.height = Math.round(q.width * c.height / c.width); q.getContext('2d')!.drawImage(c, 0, 0, q.width, q.height); uiRoot.before(q); ok(); }; });
  const dropStill = () => { const q = stillEl; stillEl = null; if (!q) return; q.classList.add('gone'); setTimeout(() => q.remove(), 300); };
  let building = 0; // a map is being swapped: the loop stands still until the new one is there
  const menuCtx: MenuCtx = {
    get save() { return save; }, persist, overlay, touch, unl, pick,
    game: () => game, newGame, startPlay, applySound, vol, applyMotion,
    previewWeather: (id) => { if (state === 'start' && id !== 'random') applyVariant(pickVariant(id), { renderer, scene, sky, sun, hemi, fill, post: () => post }); },
    mapImg, daily, rewardText, dirty: false,
    switchMap: async (id) => {
      if (id === CUR.id) return;
      save.map = id; persist(); building++;
      const models = Promise.all([loadKit(id), pickMap(id).solo ? loadGear() : null]); applyMap(pickMap(id)); await planTerrain(); await models; await buildTerrain(scene); await buildNav();
      hud.terrainImg = null; mapCache = '';
      newGame(); await breathe();
      // compile the new map's shaders now, behind the menu, so the first frames of the battle don't stall
      renderer.setRenderTarget(post!.composer.readBuffer);
      try { await renderer.compileAsync(scene, camera); } catch {}
      renderer.setRenderTarget(null); building--;
      const u = new URL(location.href); if (u.searchParams.has('mapid')) { u.searchParams.delete('mapid'); history.replaceState(null, '', u.toString()); }
    },
  };
  const menu = createMenu(menuCtx);
  // menu clicks are a user gesture: start the audio there, so clicks, sliders and the menu music work before the first battle
  overlay.addEventListener('pointerdown', () => { if (state === 'start' || state === 'paused') { initAudio(); applySound(); } });
  const smx = (x: number) => 50 - (x / (viewR() * 2)) * 100, smz = (z: number) => 50 - (z / (viewR() * 2)) * 100;
  /** deploy points as a row of buttons: HQ, own flags, squad mates (the ones in a fight are greyed out) */
  const spotsHtml = () => {
    const opts = game.spawnOptions().filter((o) => o.ok || !o.squad);
    if (game.playerSpawnPoint === -2 || ![...opts, ...game.vehicleSpawns()].some((o) => o.key === game.playerSpawnPoint && o.ok)) game.playerSpawnPoint = game.defaultSpawn();
    return '<span>Deploy at</span>' + opts.map((o) => `<button class="spot ${o.key === game.playerSpawnPoint ? 'sel' : ''} ${o.ok ? '' : 'off'}" data-pi="${o.key}"${o.ok ? '' : ` disabled title="${o.why.toLowerCase()}"`}>${o.key === -1 ? 'Base' : o.label}</button>`).join('');
  };
  /** second row: start in one of the team's vehicles; a destroyed one shows when it is back */
  const ridesHtml = () => {
    const v = game.vehicleSpawns(); if (!v.length) return '';
    return '<span>or start in</span>' + v.map((o) => `<button class="spot ${o.key === game.playerSpawnPoint ? 'sel' : ''} ${o.ok ? '' : 'off'}" data-pi="${o.key}"${o.ok ? '' : ' disabled'}>${o.label}${o.ok ? '' : ` <small>${o.why}</small>`}</button>`).join('');
  };
  const pickSpot = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.spot'); if (!b || b.classList.contains('off')) return;
    e.stopPropagation(); game.playerSpawnPoint = +b.dataset.pi!; sfx.click(); overlay.querySelectorAll('.spot').forEach((x) => x.classList.toggle('sel', x === b));
  };
  let spotRefresh = 0, deadAt = 0, deployWanted = false;
  /** down: a strip at the bottom with one big DEPLOY; the battle goes on behind it. The player decides when to go back in. */
  const showDeath = (killer: string) => {
    state = 'dead'; deadAt = performance.now(); deployT = 5; deployWanted = false; game.playerSpawnPoint = -2; // -2 = pick the default (closest to the front)
    const k = game.killer, foe = !!killer && !!k && k !== game.player;
    show(`<div class="strip">
      <div class="sby">${killer ? `Taken down by<b class="${foe ? 'e' : ''}">${killer}</b>${foe ? (k!.vehicle ? k!.vehicle.spec.name.toLowerCase() : k!.prim.name) : ''}` : '<b>Redeploy</b>Pick where to go back in'}</div>
      <button class="go sgo"><span>DEPLOY</span>${touch ? '' : '<kbd>Space</kbd>'}</button>
      <div class="sright">${game.race ? `<span>Gun ${game.race.at(game.player) + 1} of ${RACE_GUNS.length}<b>${game.race.weapon(game.player).name}</b></span>` : game.mission ? `<span>${game.mission.lives === 1 ? 'Last life' : `${game.mission.lives} lives left`}<b>${game.mission.section.name}</b></span>` : `<div class="spots">${spotsHtml()}</div>`}</div>
      ${game.race || game.mission ? '' : `<div class="srow"><div class="spots rides">${ridesHtml()}</div><button class="b2 sload">Loadout</button></div>`}
    </div>`);
    overlay.classList.add('dead'); document.body.classList.add('is-dead');
    overlay.querySelectorAll('.spots').forEach((q) => q.addEventListener('click', pickSpot));
    overlay.querySelector('.sgo')!.addEventListener('click', (e) => { e.stopPropagation(); deploy(); });
    overlay.querySelector('.sload')?.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click(); const old = overlay.querySelector('.lpanel'); if (old) { old.remove(); return; }
      const d = document.createElement('div'); d.className = 'lpanel'; d.innerHTML = menu.respawn.html(); overlay.appendChild(d); menu.respawn.bind(d);
    });
  };
  /** back in; pressed during the countdown it goes as soon as the countdown ends */
  let deploys = 0, adDone = false; // GameMonetize: deploys since the last ad, and whether this deploy has had its ad
  const lockOrPause = () => setTimeout(() => { if (!touch && state === 'play' && !input.locked) showPause(); }, 700); // after an ad the browser may refuse to capture the mouse: wait in the pause menu, not in the line of fire
  const deploy = () => {
    if (state !== 'dead' || game.over) return;
    if (__GM__ && Platform.adPlaying) return;
    if (game.player.respawnT > 0.01) { deployWanted = true; return; }
    if (__GM__ && !adDone && ++deploys >= 3) { // every third deploy has an ad first; the battle stands still meanwhile (see the loop)
      deploys = 0; deployWanted = false; void Platform.midgame().then(() => { adDone = true; deploy(); adDone = false; lockOrPause(); }); return;
    }
    deployWanted = false; game.spawn(game.player);
    hide(); state = 'play'; input.lookX = input.lookY = 0; requestLock();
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
    const M = game.mission, D = game.opts.difficulty, mins = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, was = save.mis?.[D] ?? 0, fast = !!M && winner === 0 && (!was || game.time < was);
    if (fast) { save.mis = [0, 1, 2].map((k) => k === D ? Math.floor(game.time) : save.mis?.[k] ?? 0); }
    const xp = s.xp + (W ? 0 : winner === 0 ? 1500 : game.race ? Math.max(500, 1400 - 200 * game.race.place(game.player)) : 500);
    const before = rankOf(save.xp), xpBefore = save.xp;
    save.xp += xp; save.battles++; save.kills += s.kills; if (winner === 0) save.wins++;
    const lad = Object.entries(s.killsBy).map(([id, n]) => ({ w: ALLW.find((q) => q.id === id), n })).filter((q) => q.w).sort((a, b) => b.n - a.n).slice(0, 2).map(({ w, n }) => {
      const was = save.wk![w!.id] ?? 0, now = was + n; return { w: w!, was, now, got: ladder(w!).filter((q) => q.kills > was && q.kills <= now), nx: nextStep(w!, now) };
    });
    for (const [id, n] of Object.entries(s.killsBy)) if (ALLW.some((q) => q.id === id)) save.wk![id] = (save.wk![id] ?? 0) + n;
    persist();
    const after = rankOf(save.xp);
    const newUn: string[] = []; for (let r = before + 1; r <= after; r++) newUn.push(...unlocksAt(r).map((u) => u.name));
    if (winner === 0) Platform.happytime();
    document.exitPointerLock?.();
    const pct = (x: number, ri: number) => ri < RANKS.length - 1 ? ((x - rankXp(ri)) / (rankXp(ri + 1) - rankXp(ri))) * 100 : 100;
    const startPct = after > before ? 0 : pct(xpBefore, after), endPct = pct(save.xp, after), nx = nextUnlock(save.xp, save.owned);
    // best soldier of the battle (kills, flags, few deaths), from either army
    const mvp = [...game.units].sort((a, b) => (b.kills * 2 + b.caps * 3 - b.deaths * 0.5) - (a.kills * 2 + a.caps * 3 - a.deaths * 0.5))[0];
    const next = W || M ? CUR : BATTLE_MAPS[(BATTLE_MAPS.findIndex((m) => m.id === CUR.id) + 1) % BATTLE_MAPS.length]; // the next battle is on the next map
    const gap = Math.abs(game.tickets[0] - game.tickets[1]);
    const R = game.race, place = R ? R.place(game.player) : 0;
    const line = M ? (winner === 0 ? `You stopped the launch in ${mins(game.time)}. ${fast ? 'Your best time!' : `Best: ${mins(was)}`}` : `Out of lives in part ${M.at + 1} of ${SECTIONS.length}: ${M.section.name.toLowerCase()}`) : R ? (winner === 0 ? `Through all ${RACE_GUNS.length} guns first` : R.at(R.winner!) >= RACE_GUNS.length ? `${R.winner!.name} got through all ${RACE_GUNS.length} guns first` : `Time. ${R.winner!.name} was ahead`) : W ? `You held out until wave ${reached}. ${best ? 'New best!' : `Best: wave ${save.waveBest ?? reached}`}` : winner === 0 ? (gap < 20 ? `That was close. ${CUR.name} is ours` : `${CUR.name} is ours`) : gap < 20 ? `So close. ${gap} tickets short` : `Ember Legion took ${CUR.name}`;
    show(`<div class="end ${winner === 0 ? 'win' : 'lose'}">
      <div>
        <h1>${W ? 'Overrun' : M ? (winner === 0 ? 'Mission complete' : 'Mission failed') : winner === 0 ? 'Victory' : 'Defeat'}</h1>
        <div class="eline">${line}</div>
        <div class="enum"><div><b data-n="${s.kills}">0</b><span>kills</span></div>${R ? `<div><b data-n="${Math.min(RACE_GUNS.length, R.at(game.player) + 1)}">0</b><span>guns used</span></div><div><b data-n="${place}">0</b><span>place of ${game.units.length}</span></div>` : M ? `<div><b data-n="${M.left}">0</b><span>guards left</span></div>` : `<div><b data-n="${s.caps}">0</b><span>flags taken</span></div>`}<div><b data-n="${s.deaths}">0</b><span>deaths</span></div>${s.best >= 3 ? `<div><b data-n="${s.best}">0</b><span>kills in a row</span></div>` : ''}</div>
        <div class="exp"><div class="xr"><span>${RANKS[after]}</span><b>+<span data-n="${xp}">0</span> XP</b></div><div class="xbar"><i class="xpfill" style="width:${startPct}%"></i></div>
          ${newUn.length ? `<div class="enew">New: ${newUn.join(', ')}</div>` : after > before ? '<div class="enew">Promoted</div>' : ''}${nx ? `<div class="enx">${nx.left.toLocaleString('en')} XP to ${nx.u.name}</div>` : ''}</div>
        ${lad.length ? `<div class="elad">${lad.map((q) => `<div><b>${q.w.name}</b>${q.nx ? `<div class="xbar"><i style="width:${Math.round((q.now / q.nx.kills) * 100)}%"></i></div>` : ''}<span>${q.got.length ? `<em>New: ${q.got.map((g) => g.name).join(', ')}</em>` : ''}${q.nx ? `${q.nx.kills - q.now} more kill${q.nx.kills - q.now === 1 ? '' : 's'} for ${q.nx.name}` : 'Mastered'}</span>${q.got.length ? `<button class="b2 eput" data-w="${q.w.id}">Put it on</button>` : ''}</div>`).join('')}</div>` : ''}
        ${M ? '' : `<div class="mvp2">Best soldier: <b>${mvp.isPlayer ? 'you' : mvp.name}</b>, ${mvp.kills} kill${mvp.kills === 1 ? "" : "s"}${R ? '' : ` and ${mvp.caps} flag${mvp.caps === 1 ? "" : "s"}`}</div>`}
      </div>
      <div>
        <div class="next"><img alt="" src="${mapImg(next.id)}"><div class="nt">${M ? 'Mission' : 'Next battle'}<b>${next.name}</b></div><button class="go enext"><span>${W || (M && winner) ? 'TRY AGAIN' : M ? 'PLAY AGAIN' : 'NEXT BATTLE'}</span></button></div>
        <button class="b2 emenu">Main menu</button>
      </div>
    </div>`);
    overlay.querySelectorAll<HTMLButtonElement>('.eput').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const q = lad.find((x) => x.w.id === b.dataset.w)!, a = ((save.att ??= {})[q.w.id] ??= {}) as Record<string, string>; for (const g of q.got) a[g.k] = g.id; persist(); applyLoadout(); sfx.reload(); b.textContent = 'On'; b.disabled = true; }));
    countUp(overlay); hud.clearVerdict(); document.body.classList.remove('ending'); document.body.classList.add('battle-over');
    setTimeout(() => { const f = overlay.querySelector<HTMLElement>('.xpfill'); if (f) f.style.width = endPct + '%'; }, 700);
    let busy = false, ready: Promise<void> | null = null;
    // while the result is read, a still of this battle stays behind it and the next map is built out of sight
    const prepare = () => ready ??= (async () => {
      if (next.id === CUR.id) return; await still(); held = true; await menuCtx.switchMap(next.id); document.body.classList.add('battle-over');
    })();
    setTimeout(() => { if (!busy && state === 'over') void prepare(); }, 2600);
    const leave = async (toMenu: boolean) => {
      if (busy) return; busy = true; const b = overlay.querySelector('.enext span'); if (b) b.textContent = 'LOADING';
      await Platform.midgame(); await new Promise((ok) => setTimeout(ok, 40));
      if (next.id !== CUR.id || ready) await prepare(); else newGame();
      held = false; last = performance.now(); hide(); if (toMenu) showStart(); else startPlay(); dropStill();
      if (__GM__) { deploys = 0; if (!toMenu) lockOrPause(); }
    };
    overlay.querySelector('.enext')!.addEventListener('click', () => leave(false));
    overlay.querySelector('.emenu')!.addEventListener('click', () => leave(true));
  };

  // airstrike: pick the spot on a map (the battle keeps running)
  let strikeEl: HTMLElement | null = null;
  const closeStrike = (x: number | null, z = 0) => { strikeEl?.remove(); strikeEl = null; game.streaks.pickStrike(x, z); if (state === 'play') requestLock(); };
  const showStrike = () => {
    document.exitPointerLock?.(); strikeEl?.remove();
    strikeEl = document.createElement('div'); strikeEl.className = 'strike';
    const p = game.player, pts = POINTS.map((q, i) => `<i style="left:${smx(q.x)}%;top:${smz(q.z)}%;width:1.6em;height:1.6em;margin:-.8em;background:${game.points[i].owner < 0 ? '#e8e2d4' : TEAM_COLORS[game.points[i].owner]};font-size:.8em;font-style:normal;font-weight:700;text-align:center;line-height:1.6em;color:#141018">${q.name}</i>`).join('');
    const en = game.units.filter((u) => u.alive && u.team === 1 && (u.markT > game.time || game.streaks.spyT[0] > game.time || u.pos.distanceTo(p.pos) < 45)).map((u) => `<i class="en" style="left:${smx(u.pos.x)}%;top:${smz(u.pos.z)}%"></i>`).join('');
    strikeEl.innerHTML = `<h2>${streakById(game.streaks.pickId).name}: ${touch ? 'tap' : 'click'} the target</h2><div class="sm"><img alt="" src="${mapUrl()}">${pts}${en}<i class="me" style="left:${smx(p.pos.x)}%;top:${smz(p.pos.z)}%"></i></div><button>Cancel</button>`;
    uiRoot.appendChild(strikeEl);
    strikeEl.querySelector('.sm')!.addEventListener('click', (ev) => {
      ev.stopPropagation(); const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), me = ev as MouseEvent;
      const px = ((me.clientX - r.left) / r.width) * 100, pz = ((me.clientY - r.top) / r.height) * 100;
      sfx.click(); closeStrike((50 - px) * viewR() * 2 / 100, (50 - pz) * viewR() * 2 / 100);
    });
    strikeEl.querySelector('button')!.addEventListener('click', (ev) => { ev.stopPropagation(); closeStrike(null); });
  };
  (window as any).__strikeAt = (x: number, z: number) => closeStrike(x, z);
  // waves shop between waves (the battle keeps running, 20 s)
  let shopEl: HTMLElement | null = null;
  const shopHtml = () => { const W = game.waves!; return `<div class="sh"><h2>Next wave: ${W.wave + 1}</h2><span>Scrap <b>${W.scrap}</b>, ${Math.ceil(W.breakT)} s</span></div>
    <div class="items">${SHOP.map((it, k) => `<button class="it ${W.canBuy(it.id) ? '' : 'no'}" data-id="${it.id}"><b>${it.name}</b><span>${it.desc}</span><em>${W.lv[it.id] >= it.max ? 'MAX' : W.price(it.id) + ' scrap'}</em>${it.id !== 'core' ? `<i>${W.lv[it.id]}/${it.max}</i>` : ''}${touch ? '' : `<kbd>${k + 1}</kbd>`}</button>`).join('')}</div>
    <button class="go2">Start wave ${W.wave + 1} now</button>`; };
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
  setInterval(() => { if (shopEl && game.waves) { const sp = shopEl.querySelector('.sh span'); if (sp) sp.innerHTML = `Scrap <b>${game.waves.scrap}</b>, ${Math.ceil(game.waves.breakT)} s`; } }, 250);
  /** kills in this battle on top of the saved ones; tells when an attachment is earned */
  const told = new Set<string>();
  const checkLadder = () => { for (const [id, n] of Object.entries(game.stats.killsBy)) { const w = ALLW.find((q) => q.id === id); if (!w) continue; const was = save.wk![id] ?? 0; for (const st of ladder(w)) if (st.kills > was && st.kills <= was + n && !told.has(id + st.id)) { told.add(id + st.id); hud.toast(`${w.name}: ${st.name} earned`, '', true); sfx.ready(); } } };
  hud.onEvent = (e) => {
    if (e.type === 'kill') checkLadder();
    if (e.type === 'waveClear') { showShop(); return; }
    if (e.type === 'shopClose') { if (shopEl) closeShop(false); return; }
    if (e.type === 'pickstrike') { showStrike(); return; }
    if (e.type === 'died') { if (game.over) return; if (strikeEl) closeStrike(null); if (shopEl) closeShop(false); document.exitPointerLock?.(); showDeath(e.data); }
    if (e.type === 'laststand') { setLastStand(e.data === 0 ? 1 : 0.6); }
    if (e.type === 'final') { setLastStand(1); }
    if (e.type === 'over') { // slow motion and one big word, then the result
      sfx.stinger(e.data === 0); if (strikeEl) closeStrike(null); if (state === 'dead') hide(); state = 'over'; document.body.classList.add('ending');
      hud.banner(game.waves ? 'Overrun' : game.mission ? (e.data === 0 ? 'Launch stopped' : 'Mission failed') : e.data === 0 ? 'Victory' : 'Defeat', '', e.data === 0 ? '#7fe0e8' : '#ff9f6b', true);
      setTimeout(() => { orbitA = Math.atan2(camera.position.x, camera.position.z); orbit = true; showOver(e.data); }, 2100);
    }
  };

  document.addEventListener('pointerlockchange', () => {
    if (!touch && !document.pointerLockElement && state === 'play' && !strikeEl && !shopEl) showPause();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && state === 'play' && game.player.alive) { nvOn = !nvOn; sfx.click(); game.events.push({ type: 'order', data: nvOn ? 'NIGHT VISION ON' : 'NIGHT VISION OFF' }); }
    if (e.code === 'KeyP' && state === 'play') { document.exitPointerLock?.(); if (touch || !document.pointerLockElement) showPause(); }
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && state === 'dead' && performance.now() - deadAt > 500) deploy(); // not the jump that was already on its way
    if (e.code === 'Enter' && !e.repeat && state === 'over') overlay.querySelector<HTMLElement>('.enext')?.click();
  });
  // touch: a pause button
  if (touch) {
    const pb = document.createElement('button'); pb.className = 'pausebtn'; pb.setAttribute('aria-label', 'Pause');
    pb.innerHTML = '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>';
    pb.addEventListener('click', () => { if (state === 'play') showPause(); });
    uiRoot.appendChild(pb);
  }
  addEventListener('blur', () => { if (state === 'play' && touch) showPause(); });

  Platform.onAdPause((p) => { if (__GM__) { if (p) { document.exitPointerLock?.(); if (state === 'play') showPause(); } } else if (p) Platform.gameplayStop(); }); // GameMonetize: an ad that comes late, in the middle of play, leaves the player in the pause menu

  // ---------- loop ----------
  let roomT = 0, last = performance.now(), prevNow = last, fpsEma = 1 / 60, slowT = 0, frameNo = 0;
  const noAuto = location.search.includes('noauto');
  const tmpCam = new THREE.Vector3();
  let dailyT = 0;
  const loop = (now: number) => {
    if (!(window as any).__hold) requestAnimationFrame(loop); // tests stop the clock with __hold and draw single frames with __frame
    let dt = Math.min(0.05, (now - last) / 1000); last = now; if (building || held) return;
    const running = state === 'play' || state === 'dead' || state === 'over' || state === 'start';
    if (running && !Platform.adPlaying) {
      // in the start screen the player robot just stands at base
      // the battle waits behind the start card until the player deploys (robots stand at their bases)
      if (state === 'start') { input.lookX = input.lookY = 0; game.camYaw += dt * 0.05; game.player.protectT = 1; }
      if (state !== 'start' || game.autopilot) game.update(game.over ? dt * 0.4 : dt);
    }
    dailyT -= dt; if (dailyT <= 0 && (state === 'play' || state === 'dead')) { dailyT = 0.5; dailyCheck(); }
    if (state === 'dead') {
      const left = Math.max(0, game.player.respawnT), go = overlay.querySelector('.sgo'), t = __GM__ && Platform.adPlaying ? 'LOADING' : left > 0.01 ? `DEPLOY IN ${Math.ceil(left)}` : 'DEPLOY';
      if (go) { go.classList.toggle('wait', left > 0.01); const sp = go.firstElementChild!; if (sp.textContent !== t) sp.textContent = t; }
      deployT -= dt;
      if (left <= 0.01 && (deployWanted || (game.autopilot && deployT < -6))) deploy(); // idle deploy only for autopilot tests: the player chooses when to go back in
      if (game.mission) game.playerSpawnPoint = -1; spotRefresh -= dt; // squad mates move and get into fights: refresh the deploy points a few times a second
      if (spotRefresh <= 0) { spotRefresh = 0.3; for (const [sel, f] of [['.sright .spots', spotsHtml], ['.rides', ridesHtml]] as const) { const box = overlay.querySelector(sel), h = f(); if (box && box.innerHTML !== h) box.innerHTML = h; } }
    }
    if ((window as any).__view) (window as any).__view(camera); else game.updateCamera(dt);
    if (state === 'start') game.viewGun.visible = false; // the menu shows the battlefield, not the gun
    if (game.over && orbit) { // slow orbit around the battlefield after the battle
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
    if ((roomT -= dt) <= 0) { roomT = 0.35; let n = 0; const c = camera.position; for (const [ox, oz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) if (solidsMod.ceilingAt(c.x + ox, c.z + oz, c.y - 1.2) < c.y + 8) n++; setRoom(state === 'start' ? 0 : n >= 4 ? 1 : n >= 3 ? 0.6 : n >= 2 ? 0.3 : 0); }
    setListener(camera.position.x, camera.position.y, camera.position.z, game.camYaw);
    { const ch = height(camera.position.x, camera.position.z); updateAmbience(dt, Math.max(0, 1 - Math.max(0, ch - 1) / 10), currentVariant() === 'storm', currentVariant() === 'fog', CUR.id === 'island' || CUR.id === 'canyon'); }
    setMusicState(game.over ? 0.15 : game.lastStand[0] || game.lastStand[1] ? 1 : Math.min(0.8, 0.15 + game.combat), state === 'start');
    followSun(sun, game.player.alive && !game.fpv.drone.on ? game.player.pos : camera.position);
    // the shadow box only covers ~40 m around the player; refresh it every second frame (1-frame lag is invisible)
    sun.shadow.autoUpdate = false; if ((frameNo++ & 1) === 0) sun.shadow.needsUpdate = true;
    updateMapLod(camera.position, 70 / camera.fov);
    sky.position.copy(camera.position);
    hud.update(dt);
    tut.update(dt, game, state === 'play' && !game.over);
    // the small 3D previews in the menu start after the loading screen is gone (their own shaders compile then)
    if (drawn >= 2 && overlay.classList.contains('show') && overlay.querySelector('canvas[data-gun]')) { preview ??= new GunPreview(); preview.frame(overlay, dt); }
    if (drawn >= 2 && overlay.classList.contains('show') && overlay.querySelector('canvas[data-robot]')) { garage ??= new RobotPreview(); garage.frame(overlay, dt, save.prim); }
    // night vision: only while playing on foot or in a vehicle; the FPV thermal camera takes over while flying a drone
    style3d.nightVisionU.value = nvOn && state === 'play' && game.player.alive && !game.over && style3d.thermalU.value < 0.5 ? 1 : 0;
    if (style3d.nightVisionU.value > 0.5) for (const u of game.units) if (u.alive && u.team !== 0) u.model.uni.uFlash.value = 1; // goggles pick out enemy soldiers (green silhouette, see gfx.ts)
    game.fpv.drawFeed(renderer); post!.composer.render(dt);
    if (snap) { snap(renderer.domElement); snap = null; }
    if (drawn < 3 && ++drawn === 1) { mark('first-frame'); progress('draw', 1); hideBoot(); }
  };
  let drawn = 0; (window as any).__frame = loop; (window as any).__state = () => state; (window as any).__cam = camera; (window as any).__scene = scene;
  // the loading screen stays until the first frames (with shadows) are on screen, so the menu never appears frozen
  const hideBoot = () => { const el = document.getElementById('pre'); el?.classList.add('gone'); setTimeout(() => el?.remove(), 350); Platform.loadingStop(); void loadAllGuns(); };
  // compile every shader while the loading screen is still up (parallel compile where the GPU driver supports it),
  // so the first frames don't freeze; then draw one frame behind the loading screen
  // the menu (and the battle behind it, with its soldiers, guns and vehicles) is built first so every one of its shaders is in the scene
  if (!pre.go) showStart(); mark('menu'); await breathe();
  // compile for the composer's offscreen target (linear colour space): that is where the scene is really drawn,
  // compiling for the canvas would build a second, unused set of every program
  renderer.setRenderTarget(post!.composer.readBuffer);
  try { await renderer.compileAsync(scene, camera); } catch {}
  renderer.setRenderTarget(null);
  mark('compiled'); progress('draw', 0.6); await breathe();
  if (pre.go) { menu.close(); startPlay(); } // PLAY was pressed while the battle was still loading
  requestAnimationFrame(loop);
}
boot();
