import * as THREE from 'three';
import './style.css';
import '@fontsource/chakra-petch/latin-600.css';
import '@fontsource/chakra-petch/latin-700.css';
import { Platform } from './platform';
import { buildSky, buildLights, setShadowQuality, followSun, buildPost, shared, HAZE, Quality, Post } from './gfx';
import { buildTerrain, setDetail, POINTS, BASES } from './terrain';
import { Game, PRIMARIES, GADGETS, DEFAULT_OPTS, BattleOpts } from './game';
import { buildNav } from './nav';
import { HUD, RANKS, rankOf, rankXp } from './ui';
import { initInput, buildTouchControls, input, requestLock } from './input';
import { initAudio, setMuted, sfx } from './audio';
import { TEAM_COLORS } from './robot';

interface Save { gfx?: number; xp: number; battles: number; wins: number; kills: number; sens: number; sound: boolean; prim: string; gad: string; opts: BattleOpts }
const SAVE_KEY = 'boltfront_v1';
function loadSave(): Save {
  const d: Save = { xp: 0, battles: 0, wins: 0, kills: 0, sens: 1, sound: true, prim: 'rifle', gad: 'rocket', opts: { ...DEFAULT_OPTS } };
  try { const s = Platform.getItem(SAVE_KEY); if (s) return { ...d, ...JSON.parse(s) }; } catch {}
  return d;
}
let save: Save;
const persist = () => Platform.setItem(SAVE_KEY, JSON.stringify(save));

async function boot() {
  Platform.loadingStart();
  await Platform.init();
  save = loadSave();
  const touch = Platform.device !== 'desktop';
  document.body.classList.toggle('is-touch', touch);

  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const lowEnd = touch || (navigator.hardwareConcurrency || 4) <= 4;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowEnd ? 1.25 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  let quality: Quality = (save.gfx ?? (lowEnd ? 1 : 2)) as Quality;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE.clone(), 120, 430);
  scene.background = HAZE.clone();
  const sky = buildSky();
  scene.add(sky);
  const { sun } = buildLights(scene, quality);

  buildTerrain(scene);
  buildNav();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1200);

  const uiRoot = document.getElementById('ui')!;
  const hud = new HUD(uiRoot);
  const overlay = document.createElement('div'); overlay.className = 'overlay'; uiRoot.appendChild(overlay);
  initInput(canvas, touch);
  if (touch) buildTouchControls(uiRoot);

  let game: Game;
  const applyLoadout = () => {
    if (!game) return;
    game.playerPrim = PRIMARIES.find((w) => w.id === save.prim) ?? PRIMARIES[0];
    game.playerGad = GADGETS.find((w) => w.id === save.gad) ?? GADGETS[0];
  };
  // simple side-view silhouettes of each weapon
  const ICON: Record<string, string> = {
    rifle: '<path d="M4 14h40l4-3h10v4H48l-2 2H30l-3 6h-6l2-6H4z"/>',
    smg: '<path d="M14 13h26l3-2h6v4h-7l-2 2h-8l-2 7h-5l1-7h-6l-1 3h-4z"/>',
    scatter: '<path d="M2 12h44v6H32l-3 6h-7l2-6H2zM46 13h12v4H46z"/>',
    rail: '<path d="M0 14h52v3H38l-2 2H26l-3 5h-5l2-5H8l-2 3H2zM20 9h14v3H20z"/>',
    rocket: '<path d="M6 11h44l6 4-6 4H6zM18 19h5v5h-5z"/>',
    grenade: '<circle cx="30" cy="16" r="7"/><path d="M27 7h6v3h-6z"/>',
  };
  const SETS: { key: keyof BattleOpts; label: string; vals: { v: any; t: string }[] }[] = [
    { key: 'teamSize', label: 'Robots per team', vals: [{ v: 8, t: '8' }, { v: 14, t: '14' }, { v: 22, t: '22' }, { v: 30, t: '30' }] },
    { key: 'difficulty', label: 'Difficulty', vals: [{ v: 0, t: 'Easy' }, { v: 1, t: 'Normal' }, { v: 2, t: 'Hard' }] },
    { key: 'tickets', label: 'Tickets', vals: [{ v: 120, t: '120' }, { v: 220, t: '220' }, { v: 350, t: '350' }] },
    { key: 'vehicles', label: 'Vehicles', vals: [{ v: true, t: 'On' }, { v: false, t: 'Off' }] },
  ];
  const gfxHtml = () => `<div class="seg gfx"><span>Graphics</span><div>${['Low', 'Medium', 'High'].map((t, i) => `<button data-q="${i}" class="${quality === i ? 'sel' : ''}">${t}</button>`).join('')}</div></div>`;
  const bindGfx = () => overlay.querySelectorAll<HTMLElement>('.gfx button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); sfx.click(); quality = +b.dataset.q! as Quality; save.gfx = quality; persist(); applyQuality();
    b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  const settingsHtml = () => `<div class="setg"><div class="lt">BATTLE SETTINGS</div><div class="opts">${gfxHtml()}${SETS.map((s) => `<div class="seg"><span>${s.label}</span><div>${s.vals.map((o) => `<button data-k="${s.key}" data-v="${o.v}" class="${save.opts[s.key] === o.v ? 'sel' : ''}">${o.t}</button>`).join('')}</div></div>`).join('')}</div></div>`;
  const bindSettings = () => {
    overlay.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click();
      const k = b.dataset.k as keyof BattleOpts; const raw = b.dataset.v!;
      (save.opts as any)[k] = raw === 'true' ? true : raw === 'false' ? false : +raw;
      persist();
      b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      newGame(); // rebuild the battle behind the menu with the new settings
    }));
  };
  const loadoutHtml = () => `<div class="load">
      <div class="lt">PRIMARY WEAPON</div>
      <div class="row">${PRIMARIES.map((w) => `<button class="wpn ${w.id === save.prim ? 'sel' : ''}" data-p="${w.id}"><svg viewBox="0 0 60 28" fill="currentColor">${ICON[w.id]}</svg><b>${w.name}</b><span>${w.desc}</span></button>`).join('')}</div>
      <div class="lt">GADGET</div>
      <div class="row g2">${GADGETS.map((w) => `<button class="wpn ${w.id === save.gad ? 'sel' : ''}" data-g="${w.id}"><svg viewBox="0 0 60 28" fill="currentColor">${ICON[w.id]}</svg><b>${w.name}</b><span>${w.desc}</span></button>`).join('')}</div>
    </div>`;
  const bindLoadout = () => {
    overlay.querySelectorAll<HTMLElement>('.wpn').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.click();
      if (b.dataset.p) save.prim = b.dataset.p; if (b.dataset.g) save.gad = b.dataset.g;
      persist(); applyLoadout();
      overlay.querySelectorAll<HTMLElement>('.wpn').forEach((x) => x.classList.toggle('sel', x.dataset.p === save.prim || x.dataset.g === save.gad));
    }));
  };
  let state: 'start' | 'play' | 'paused' | 'dead' | 'over' = 'start';
  const newGame = () => {
    // clear previous robots/fx
    if (game) {
      for (const u of game.units) scene.remove(u.model.root);
      for (const v of game.vehicles) scene.remove(v.root);
      camera.remove(game.viewGun);
      for (const d of game.fx.debris) scene.remove(d.m);
      for (const r of game.rockets) scene.remove(r.m);
      scene.remove(game.fx.sparks);
      for (const f of game.flagMeshes) { scene.remove(f.pole); scene.remove(f.ring); }
    }
    game = new Game(scene, camera, { ...DEFAULT_OPTS, ...save.opts });
    game.sensitivity = save.sens;
    applyLoadout();
    hud.g = game;
  };
  newGame();
  (window as any).__game = () => game;

  const applySound = () => setMuted(!save.sound || Platform.muted);
  Platform.onMuteChange(applySound); applySound();

  let post: Post | null = null;
  const applyQuality = () => {
    setShadowQuality(sun, quality);
    renderer.shadowMap.type = quality === 0 ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 0 ? 1 : quality === 1 ? 1.25 : 1.75));
    if (quality > 0 && !post) post = buildPost(renderer, scene, camera, innerWidth, innerHeight);
    if (post) post.setSize(innerWidth, innerHeight);
    setDetail(scene, quality);
  };
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    post?.setSize(w, h);
    document.documentElement.style.setProperty('--u', Math.min(w / 1280, h / 720) + '');
  };
  addEventListener('resize', resize); applyQuality(); resize();

  // ---------- overlays ----------
  const rankBlock = () => {
    const ri = rankOf(save.xp), next = ri < RANKS.length - 1 ? rankXp(ri + 1) : rankXp(ri), prev = rankXp(ri);
    const pct = ri < RANKS.length - 1 ? ((save.xp - prev) / (next - prev)) * 100 : 100;
    return `<div class="rank"><div class="rn"><span>RANK ${ri + 1}</span> ${RANKS[ri]}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="rx">${save.xp} / ${next} XP</div></div>`;
  };
  const show = (html: string) => { overlay.innerHTML = html; overlay.classList.add('show'); };
  const hide = () => { overlay.classList.remove('show'); overlay.innerHTML = ''; };

  const startPlay = () => {
    initAudio(); applySound();
    if (state === 'start') { game.equipPlayer(); if (save.battles < 3) hud.hintT = 12; }
    hide(); state = 'play';
    requestLock();
    Platform.gameplayStart();
  };
  const showStart = () => {
    state = 'start';
    show(`<div class="panel start">
      <div class="logo">BOLT<span>FRONT</span></div>
      <div class="sub">Two robot armies. Five flags. One island.</div>
      ${rankBlock()}
      ${loadoutHtml()}
      ${settingsHtml()}
      <button class="big go">${touch ? 'TAP TO DEPLOY' : 'CLICK TO DEPLOY'}</button>
    </div>`);
    bindLoadout(); bindSettings(); bindGfx();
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
      <button class="big go">RESUME</button>
      <button class="sec quit">RESTART BATTLE</button>
    </div>`);
    overlay.querySelector('.snd')!.addEventListener('click', (e) => { e.preventDefault(); save.sound = !save.sound; persist(); applySound(); (e.target as HTMLElement).textContent = save.sound ? 'ON' : 'OFF'; });
    overlay.querySelector('.sens')!.addEventListener('input', (e) => { save.sens = +(e.target as HTMLInputElement).value; game.sensitivity = save.sens; persist(); });
    bindGfx();
    overlay.querySelector('.go')!.addEventListener('click', () => startPlay());
    overlay.querySelector('.quit')!.addEventListener('click', () => { newGame(); startPlay(); });
  };
  let deployT = 0;
  const showDeath = (killer: string) => {
    state = 'dead';
    deployT = 5;
    const spots = game.spawnSpots(0);
    show(`<div class="panel death">
      <h2>DESTROYED</h2><div class="by">by <b style="color:${TEAM_COLORS[1]}">${killer}</b></div>
      <div class="sp-title">CHOOSE DEPLOY POINT</div>
      <div class="spots">${spots.map((s) => `<button class="spot ${s.pi === game.playerSpawnPoint ? 'sel' : ''}" data-pi="${s.pi}">${s.pi < 0 ? 'BASE' : POINTS[s.pi].name}</button>`).join('')}</div>
      ${loadoutHtml()}
      <button class="big go">DEPLOY <span class="cd"></span></button>
    </div>`);
    bindLoadout();
    if (!spots.some((s) => s.pi === game.playerSpawnPoint)) game.playerSpawnPoint = -1;
    overlay.querySelectorAll<HTMLElement>('.spot').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); game.playerSpawnPoint = +b.dataset.pi!;
      overlay.querySelectorAll('.spot').forEach((x) => x.classList.toggle('sel', x === b));
    }));
    overlay.querySelector('.go')!.addEventListener('click', (e) => { e.stopPropagation(); deploy(); });
  };
  const deploy = () => {
    if (state !== 'dead' || game.player.respawnT > 0.01) return;
    game.spawn(game.player);
    hide(); state = 'play'; requestLock();
  };
  const showOver = (winner: number) => {
    state = 'over';
    Platform.gameplayStop();
    const s = game.stats;
    const xp = s.kills * 10 + s.caps * 30 + (winner === 0 ? 150 : 50);
    const before = rankOf(save.xp);
    save.xp += xp; save.battles++; save.kills += s.kills; if (winner === 0) save.wins++;
    persist();
    const after = rankOf(save.xp);
    if (winner === 0) Platform.happytime();
    document.exitPointerLock?.();
    show(`<div class="panel over ${winner === 0 ? 'win' : 'lose'}">
      <h1>${winner === 0 ? 'VICTORY' : 'DEFEAT'}</h1>
      <div class="stats">
        <div><b>${s.kills}</b><span>Kills</span></div><div><b>${s.deaths}</b><span>Deaths</span></div>
        <div><b>${s.caps}</b><span>Captures</span></div><div><b>${s.shots ? Math.round((s.hits / s.shots) * 100) : 0}%</b><span>Accuracy</span></div>
      </div>
      <div class="xp">+${xp} XP${after > before ? ` &nbsp;·&nbsp; <b>PROMOTED TO ${RANKS[after].toUpperCase()}</b>` : ''}</div>
      ${rankBlock()}
      <button class="big go">NEXT BATTLE</button>
    </div>`);
    overlay.querySelector('.go')!.addEventListener('click', async () => {
      hide();
      await Platform.midgame();
      newGame(); startPlay();
    });
  };

  hud.onEvent = (e) => {
    if (e.type === 'died') { document.exitPointerLock?.(); showDeath(e.data); }
    if (e.type === 'over') setTimeout(() => showOver(e.data), 1800);
  };

  document.addEventListener('pointerlockchange', () => {
    if (!touch && !document.pointerLockElement && state === 'play') showPause();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && state === 'play') { document.exitPointerLock?.(); if (touch || !document.pointerLockElement) showPause(); }
    if ((e.code === 'Enter' || e.code === 'Space') && state === 'dead') deploy();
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
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    const running = state === 'play' || state === 'dead' || state === 'over' || state === 'start';
    if (state === 'start') dt *= 1; // battle plays out in the background behind the start card
    if (running && !Platform.adPlaying) {
      // in the start screen the player robot just stands at base
      if (state === 'start') { input.lookX = input.lookY = 0; game.camYaw += dt * 0.05; game.player.protectT = 1; }
      game.update(dt);
    }
    if (state === 'dead') {
      const cd = overlay.querySelector('.cd'); const left = Math.max(0, game.player.respawnT);
      if (cd) cd.textContent = left > 0.01 ? `(${Math.ceil(left)})` : '';
      overlay.querySelector('.go')?.classList.toggle('wait', left > 0.01);
      deployT -= dt;
      if (left <= 0.01 && deployT < -6) deploy(); // auto deploy if idle
    }
    game.updateCamera(dt);
    shared.uTime.value += dt;
    followSun(sun, game.player.alive ? game.player.pos : camera.position);
    sky.position.copy(camera.position);
    hud.update(dt);
    if (post && quality > 0) post.composer.render(dt); else renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);

  // remove boot screen
  const bootEl = document.getElementById('boot');
  if (bootEl) { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 450); }
  Platform.loadingStop();
  showStart();
}
boot();
