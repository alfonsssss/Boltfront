// GameMonetize SDK wrapper. Same interface as platform.ts; vite swaps it in when building with --mode gamemonetize.
// The SDK itself is loaded in index.html (see vite.config.ts), which passes its events on as 'gamemonetize' window events.
type DeviceType = 'desktop' | 'tablet' | 'mobile';

const AD_WAIT = 1500;       // ms to wait for an ad before the player gets the game back
const AD_LIMIT = 120_000;   // ms before the game is handed back even if the SDK never reports the end of an ad

let waiting = false;  // an ad was asked for and has not started
let adShown = false;  // from SDK_GAME_PAUSE to SDK_GAME_START: the game stands still and is silent
let release: (() => void) | null = null;
let limit = 0;
const muteListeners: ((m: boolean) => void)[] = [];
const pauseListeners: ((p: boolean) => void)[] = [];

const setAd = (on: boolean) => {
  clearTimeout(limit);
  if (on) limit = window.setTimeout(() => setAd(false), AD_LIMIT);
  if (on !== adShown) { adShown = on; muteListeners.forEach((f) => f(on)); pauseListeners.forEach((f) => f(on)); }
  if (!on) release?.();
};

// an ad can also start after AD_WAIT has run out, so these count at any time
addEventListener('gamemonetize', (e) => {
  const name = (e as CustomEvent<string>).detail;
  if (name === 'SDK_GAME_PAUSE') setAd(true);
  else if (name === 'SDK_GAME_START') setAd(false);
});
if ((window as any).__gmAd) setAd(true); // the SDK opened an ad before this file had loaded

// the game sits inside a longer page: the wheel only scrolls the game's own lists
addEventListener('wheel', (e) => {
  for (let el = e.target as Element | null; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
  e.preventDefault();
}, { passive: false });

export const Platform = {
  async init() {},
  get muted() { return adShown; },
  get adPlaying() { return waiting || adShown; },
  onMuteChange(f: (m: boolean) => void) { muteListeners.push(f); },
  onAdPause(f: (p: boolean) => void) { pauseListeners.push(f); },

  get device(): DeviceType {
    const ua = navigator.userAgent;
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
    if (/Android|iPhone|iPod|Mobile/i.test(ua)) return 'mobile';
    return 'desktop';
  },

  loadingStart() {},
  loadingStop() {},
  gameplayStart() {},
  gameplayStop() {},
  happytime() {},

  /** Ad after a finished battle. The SDK keeps the minimum time between ads, so there is no timer here. */
  midgame(): Promise<void> {
    const sdk = (window as any).sdk as { showBanner?: () => void } | undefined;
    if (waiting || adShown || typeof sdk?.showBanner !== 'function') return Promise.resolve(); // not loaded, or an ad blocker
    return new Promise((resolve) => {
      waiting = true;
      const timer = setTimeout(() => { if (!adShown) release?.(); }, AD_WAIT);
      release = () => { clearTimeout(timer); release = null; waiting = false; resolve(); };
      try { sdk.showBanner!(); } catch { release?.(); }
    });
  },

  getItem(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  setItem(k: string, v: string) { try { localStorage.setItem(k, v); } catch {} },
};
