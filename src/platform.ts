// CrazyGames HTML5 SDK v3 wrapper with safe fallbacks when the SDK is missing or disabled.
// This build deliberately has NO rewarded-ad buttons (Basic Launch disables ads and QA rejects dead ad buttons).
type DeviceType = 'desktop' | 'tablet' | 'mobile';

interface CGSDK {
  init(): Promise<void>;
  environment: 'local' | 'crazygames' | 'disabled';
  game: {
    loadingStart(): void; loadingStop(): void; gameplayStart(): void; gameplayStop(): void; happytime(): void;
    settings: { muteAudio: boolean };
    addSettingsChangeListener(fn: (s: { muteAudio: boolean }) => void): void;
  };
  ad: { requestAd(type: 'midgame' | 'rewarded', cb: { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void }): void };
  user?: { systemInfo?: { device?: { type?: DeviceType }; locale?: string } };
  data?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
}

let sdk: CGSDK | null = null;
let inGameplay = false;
let adPlaying = false;
let muteFromSdk = false;
const muteListeners: ((m: boolean) => void)[] = [];
const pauseListeners: ((p: boolean) => void)[] = [];
let lastMidgame = 0;
const startTime = performance.now();

export const Platform = {
  async init() {
    await Promise.race([(window as any).__sdk, new Promise((ok) => setTimeout(ok, 2500))]); // the script loads beside the game (index.html)
    const s = (window as any).CrazyGames?.SDK as CGSDK | undefined;
    if (!s) return;
    try {
      await Promise.race([s.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('sdk timeout')), 4000))]);
      if (s.environment === 'disabled') return;
      sdk = s;
      muteFromSdk = !!s.game.settings?.muteAudio;
      s.game.addSettingsChangeListener?.((st) => { muteFromSdk = !!st.muteAudio; muteListeners.forEach((f) => f(Platform.muted)); });
    } catch { console.warn('[platform] SDK unavailable, using fallbacks'); }
  },
  get muted() { return muteFromSdk || adPlaying; },
  get adPlaying() { return adPlaying; },
  onMuteChange(f: (m: boolean) => void) { muteListeners.push(f); },
  onAdPause(f: (p: boolean) => void) { pauseListeners.push(f); },

  get device(): DeviceType {
    const t = sdk?.user?.systemInfo?.device?.type;
    if (t) return t;
    const forced = new URLSearchParams(location.search).get('device');
    if (forced === 'mobile' || forced === 'tablet' || forced === 'desktop') return forced;
    const ua = navigator.userAgent;
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet';
    if (/Android|iPhone|iPod|Mobile/i.test(ua)) return 'mobile';
    return 'desktop';
  },

  loadingStart() { try { sdk?.game.loadingStart(); } catch {} },
  loadingStop() { try { sdk?.game.loadingStop(); } catch {} },
  gameplayStart() { if (inGameplay) return; inGameplay = true; try { sdk?.game.gameplayStart(); } catch {} },
  gameplayStop() { if (!inGameplay) return; inGameplay = false; try { sdk?.game.gameplayStop(); } catch {} },
  happytime() { try { sdk?.game.happytime(); } catch {} },

  /** Midgame ad at a natural break (after a run). Never in the first 3 minutes; the SDK also rate-limits. */
  midgame(): Promise<void> {
    return new Promise((resolve) => {
      const now = performance.now();
      // TEMP (dev): no simulated ads on localhost. Remove the 'local' check before publishing.
      if (!sdk || sdk.environment === 'local' || now - startTime < 180_000 || now - lastMidgame < 180_000) return resolve();
      lastMidgame = now;
      const end = () => { adPlaying = false; muteListeners.forEach((f) => f(Platform.muted)); pauseListeners.forEach((f) => f(false)); resolve(); };
      pauseListeners.forEach((f) => f(true));
      try {
        sdk.ad.requestAd('midgame', {
          adStarted: () => { adPlaying = true; muteListeners.forEach((f) => f(true)); },
          adFinished: end, adError: end,
        });
      } catch { end(); }
    });
  },

  getItem(k: string): string | null {
    try { if (sdk?.data) { const v = sdk.data.getItem(k); if (v != null) return v; } } catch {}
    try { return localStorage.getItem(k); } catch { return null; }
  },
  setItem(k: string, v: string) {
    try { sdk?.data?.setItem(k, v); } catch {}
    try { localStorage.setItem(k, v); } catch {}
  },
};
