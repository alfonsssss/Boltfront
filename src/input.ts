// Keyboard/mouse with pointer lock, plus touch controls (left stick, right drag to look, buttons).
export const input = {
  keys: new Set<string>(),
  lookX: 0, lookY: 0,
  fire: false, aim: false, qAim: false,
  moveX: 0, moveY: 0, // touch stick
  jumpPressed: false, usePressed: false, orderPressed: false, viewPressed: false, reloadPressed: false, meleePressed: false, switchPressed: false, sprintTouch: false, slidePressed: false, dashPressed: false, abilPressed: false, useHeld: false, jumpHeld: false, streakPressed: false,
  locked: false,
  touch: false,
  wheel: 0, slotReq: -1,
};

let canvasEl: HTMLCanvasElement; let lastShift = -1e9;
(window as any).__input = input; // test aid
export let wantLock = true;
export function setWantLock(v: boolean) { wantLock = v; if (!v && document.pointerLockElement) document.exitPointerLock(); }
export function requestLock() {
  if (input.touch || !wantLock) return;
  try { const r = canvasEl.requestPointerLock() as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => {}); } catch {}
}

export function initInput(canvas: HTMLCanvasElement, touchMode: boolean) {
  canvasEl = canvas;
  input.touch = touchMode;
  const block = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
  addEventListener('keydown', (e) => {
    if (block.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    if (e.code === 'Space') input.jumpPressed = true;
    if (e.code === 'KeyR') input.reloadPressed = true;
    if (e.code === 'KeyV') input.meleePressed = true;
    if (e.code === 'KeyF') input.usePressed = true;
    if (e.code === 'KeyT') input.orderPressed = true;
    if (e.code === 'Digit1') input.slotReq = 0; if (e.code === 'Digit2') input.slotReq = 1; if (e.code === 'Digit3' || e.code === 'KeyE') input.switchPressed = true;
    if (e.code === 'KeyQ') input.qAim = true;
    if (e.code === 'KeyX') input.abilPressed = true;
    if (e.code === 'KeyZ') input.streakPressed = true;
    if (e.code === 'KeyC' || e.code === 'ControlLeft') input.slidePressed = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { const now = performance.now(); if (now - lastShift < 300) input.dashPressed = true; lastShift = now; }
  });
  addEventListener('keyup', (e) => { input.keys.delete(e.code); if (e.code === 'KeyQ') input.qAim = false; });
  addEventListener('blur', () => { input.keys.clear(); input.fire = false; input.aim = false; input.qAim = false; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { input.wheel += Math.sign(e.deltaY); }, { passive: true });
  let lockedAt = 0;
  document.addEventListener('pointerlockchange', () => { const was = input.locked; input.locked = document.pointerLockElement === canvas; if (input.locked && !was) lockedAt = performance.now(); if (!input.locked) { input.fire = false; input.aim = false; } });
  canvas.addEventListener('mousedown', (e) => {
    if (input.touch) return;
    if (!input.locked) { requestLock(); return; }
    if (e.button === 0) input.fire = true;
    if (e.button === 2) input.aim = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
  // the browser reports the cursor's jump to the middle as movement when it is captured: that must not turn the soldier
  addEventListener('mousemove', (e) => { if (input.locked && performance.now() - lockedAt > 120) { input.lookX += e.movementX; input.lookY += e.movementY; } });
}

/** Build on-screen touch controls into the given root. */
export function buildTouchControls(root: HTMLElement) {
  const wrap = document.createElement('div'); wrap.className = 'touch';
  wrap.innerHTML = `<div class="stick"><div class="knob"></div></div>
    <button class="tb fire" aria-label="Fire"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" stroke-width="2"/></svg></button>
    <button class="tb aimb" aria-label="Aim"><svg viewBox="0 0 24 24"><path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/></svg></button>
    <button class="tb jump" aria-label="Jump"><svg viewBox="0 0 24 24"><path d="M12 5l7 8h-4v6H9v-6H5z" fill="currentColor"/></svg></button>
    <button class="tb swap" aria-label="Switch weapon"><svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button>
    <button class="tb use" aria-label="Enter or exit vehicle"><svg viewBox="0 0 24 24"><path d="M4 15l2-6h12l2 6v4h-3v-2H7v2H4zM7 13h2M15 13h2" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    <button class="tb spade" aria-label="Spade"><svg viewBox="0 0 24 24"><path d="M3 21l8-8M10 8l6 6 4-3 1-7-7 1z" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></button>
    <button class="tb order" aria-label="Squad order"><svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3" fill="currentColor"/><circle cx="16" cy="8" r="3" fill="currentColor"/><path d="M3 19c0-4 10-4 10 0M11 19c0-4 10-4 10 0" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    <button class="tb streak" aria-label="Kill streak reward"><svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z" fill="currentColor"/></svg></button>
    <button class="tb abilb" aria-label="Class ability"><svg viewBox="0 0 24 24"><path d="M13 2L5 14h6l-2 8 9-12h-6z" fill="currentColor"/></svg></button>
    <button class="tb reload" aria-label="Reload"><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2-5M19 4v4h-4" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button>`;
  root.appendChild(wrap);
  const stick = wrap.querySelector('.stick') as HTMLElement, knob = wrap.querySelector('.knob') as HTMLElement;
  let stickId = -1, sx = 0, sy = 0, lookId = -1, lx = 0, ly = 0;
  const btn = (sel: string, down: () => void, up?: () => void) => {
    const b = wrap.querySelector(sel) as HTMLElement;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); down(); b.classList.add('on'); }, { passive: false });
    b.addEventListener('touchend', (e) => { e.preventDefault(); up?.(); b.classList.remove('on'); }, { passive: false });
  };
  btn('.fire', () => (input.fire = true), () => (input.fire = false));
  btn('.jump', () => { input.jumpPressed = true; input.jumpHeld = true; }, () => (input.jumpHeld = false));
  btn('.aimb', () => { input.qAim = !input.qAim; wrap.querySelector('.aimb')!.classList.toggle('held', input.qAim); }); // tap to aim, tap again to stop
  btn('.swap', () => (input.wheel = 1));
  btn('.reload', () => (input.reloadPressed = true));
  btn('.use', () => { input.usePressed = true; input.useHeld = true; }, () => (input.useHeld = false));
  btn('.spade', () => (input.meleePressed = true));
  btn('.abilb', () => (input.abilPressed = true));
  btn('.streak', () => (input.streakPressed = true));
  btn('.order', () => (input.orderPressed = true));
  // the fire button also aims while held: drag on it to look
  const fireBtn = wrap.querySelector('.fire') as HTMLElement;
  fireBtn.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; lookId = t.identifier; lx = t.clientX; ly = t.clientY; }, { passive: false });
  addEventListener('touchstart', (e) => {
    for (const t of Array.from(e.changedTouches)) {
      if ((t.target as HTMLElement).closest?.('.tb,.panel,button')) continue;
      if (t.clientX < innerWidth * 0.42 && stickId < 0) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        stick.style.left = sx - 60 + 'px'; stick.style.top = sy - 60 + 'px'; stick.classList.add('on');
      } else if (lookId < 0) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const l = Math.hypot(dx, dy), m = 50;
        if (l > m) { dx *= m / l; dy *= m / l; }
        input.moveX = dx / m; input.moveY = -dy / m; input.sprintTouch = l > m * 1.25;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (t.identifier === lookId) {
        input.lookX += (t.clientX - lx) * 2.2; input.lookY += (t.clientY - ly) * 2.2; lx = t.clientX; ly = t.clientY;
      }
    }
  }, { passive: true });
  const end = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === stickId) { stickId = -1; input.moveX = input.moveY = 0; input.sprintTouch = false; knob.style.transform = ''; stick.classList.remove('on'); stick.style.left = ''; stick.style.top = ''; }
      if (t.identifier === lookId) lookId = -1;
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
}
