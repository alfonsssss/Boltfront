import * as THREE from 'three';
import './style.css';
import '@fontsource/chakra-petch/latin-600.css';
import '@fontsource/chakra-petch/latin-700.css';
import { Platform } from './platform';
import { buildTerrain, POINTS, BASES } from './terrain';
import { Game } from './game';
import { buildNav } from './nav';
import { HUD, RANKS, rankOf, rankXp } from './ui';
import { initInput, buildTouchControls, input, requestLock } from './input';
import { initAudio, setMuted } from './audio';
import { TEAM_COLORS } from './robot';

interface Save { xp: number; battles: number; wins: number; kills: number; sens: number; sound: boolean }
const SAVE_KEY = 'boltfront_v1';
function loadSave(): Save {
  const d: Save = { xp: 0, battles: 0, wins: 0, kills: 0, sens: 1, sound: true };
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
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const fogCol = new THREE.Color('#f2b48a');
  scene.fog = new THREE.Fog(fogCol, 60, 330);
  scene.background = fogCol;
  // sky dome with a sunset gradient
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#3b4f8f') }, mid: { value: new THREE.Color('#d98a8a') }, bot: { value: new THREE.Color('#ffc58a') }, sun: { value: new THREE.Vector3(-0.55, 0.16, 0.82).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sun; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.12, h));
      float s = max(dot(vP, sun), 0.0); c += vec3(1.0,0.85,0.6) * pow(s, 280.0) * 1.2 + vec3(1.0,0.6,0.35) * pow(s, 8.0) * 0.35;
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight('#ffd9b8', '#6a4a5a', 1.25));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.1);
  sun.castShadow = true;
  const sm = lowEnd ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  const sunDir = new THREE.Vector3(-0.55, 0.62, 0.55).normalize();

  buildTerrain(scene);
  buildNav();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1200);

  const uiRoot = document.getElementById('ui')!;
  const hud = new HUD(uiRoot);
  const overlay = document.createElement('div'); overlay.className = 'overlay'; uiRoot.appendChild(overlay);
  initInput(canvas, touch);
  if (touch) buildTouchControls(uiRoot);

  let game: Game;
  let state: 'start' | 'play' | 'paused' | 'dead' | 'over' = 'start';
  const newGame = () => {
    // clear previous robots/fx
    if (game) {
      for (const u of game.units) scene.remove(u.model.root);
      for (const d of game.fx.debris) scene.remove(d.m);
      for (const r of game.rockets) scene.remove(r.m);
      scene.remove(game.fx.sparks);
      for (const f of game.flagMeshes) { scene.remove(f.pole); scene.remove(f.ring); }
    }
    game = new Game(scene, camera);
    game.sensitivity = save.sens;
    hud.g = game;
  };
  newGame();
  (window as any).__game = () => game;

  const applySound = () => setMuted(!save.sound || Platform.muted);
  Platform.onMuteChange(applySound); applySound();

  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    document.documentElement.style.setProperty('--u', Math.min(w / 1280, h / 720) + '');
  };
  addEventListener('resize', resize); resize();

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
    if (state === 'start' && save.battles < 3) hud.hintT = 12;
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
      <button class="big go">${touch ? 'TAP TO DEPLOY' : 'CLICK TO DEPLOY'}</button>
    </div>`);
    overlay.querySelector('.go')!.addEventListener('click', (e) => { e.stopPropagation(); startPlay(); });
  };
  const showPause = () => {
    state = 'paused';
    Platform.gameplayStop();
    show(`<div class="panel pause">
      <h2>PAUSED</h2>
      <label class="opt">Sound <button class="tg snd">${save.sound ? 'ON' : 'OFF'}</button></label>
      <label class="opt">Mouse sensitivity <input class="sens" type="range" min="0.3" max="2.5" step="0.05" value="${save.sens}"></label>
      <button class="big go">RESUME</button>
      <button class="sec quit">RESTART BATTLE</button>
    </div>`);
    overlay.querySelector('.snd')!.addEventListener('click', (e) => { e.preventDefault(); save.sound = !save.sound; persist(); applySound(); (e.target as HTMLElement).textContent = save.sound ? 'ON' : 'OFF'; });
    overlay.querySelector('.sens')!.addEventListener('input', (e) => { save.sens = +(e.target as HTMLInputElement).value; game.sensitivity = save.sens; persist(); });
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
      <button class="big go">DEPLOY <span class="cd"></span></button>
    </div>`);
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
    const p = game.player.pos;
    sun.position.set(p.x + sunDir.x * 100, p.y + sunDir.y * 100, p.z + sunDir.z * 100);
    sun.target.position.copy(p);
    sky.position.copy(camera.position);
    hud.update(dt);
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);

  // remove boot screen
  const bootEl = document.getElementById('boot');
  if (bootEl) { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 450); }
  Platform.loadingStop();
  showStart();
}
boot();
