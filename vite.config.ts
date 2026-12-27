import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
// @ts-ignore plain JavaScript, no types
import { marker, plainGlb } from './tools/portalscan.mjs';

let out = 'dist';
const packModels: Plugin = {
  name: 'pack-models', apply: 'build', configResolved(c) { out = c.build.outDir; },
  closeBundle: { sequential: true, order: 'post', handler() { for (const f of readdirSync(`${out}/models`, { recursive: true }) as string[]) if (/\.(glb|bin)$/.test(f) && !f.endsWith('.gz.bin')) { const p = `${out}/models/${f}`; const b = readFileSync(p), z = [9, 8, 7, 6].map((level) => gzipSync(b, { level })); writeFileSync(`${p}.gz.bin`, z.find((q) => !marker(q)) ?? z[0]); rmSync(p); } } },
};
const CRAZYGAMES = /<script>window\.__sdk=[^\n]*crazygames-sdk-v3\.js[^\n]*<\/script>/;
const GAMEMONETIZE_ID = '4zad393cg58qrclh8qubrdlqn3g5072h'; // Squad Assault's own id at GameMonetize
// GameMonetize's own snippet; the events go on to platform.gamemonetize.ts
const GAMEMONETIZE_TAG = `<script>
window.SDK_OPTIONS = {
  gameId: "${GAMEMONETIZE_ID}",
  onEvent: function (event) {
    if (event.name === "SDK_GAME_PAUSE") window.__gmAd = true; else if (event.name === "SDK_GAME_START") window.__gmAd = false;
    window.dispatchEvent(new CustomEvent("gamemonetize", { detail: event.name }));
  }
};
(function (d, s, id) {
  var js, fjs = d.getElementsByTagName(s)[0];
  if (d.getElementById(id)) return;
  js = d.createElement(s); js.id = id;
  js.src = "https://api.gamemonetize.com/sdk.js";
  fjs.parentNode.insertBefore(js, fjs);
}(document, "script", "gamemonetize-sdk"));
</script>`;
const gmHtml: Plugin = {
  name: 'gamemonetize', apply: 'build',
  // runs before packModels: see tools/portalscan.mjs
  async closeBundle() { for (const f of readdirSync(`${out}/models`, { recursive: true }) as string[]) if (f.endsWith('.glb')) { const p = `${out}/models/${f}`, b = readFileSync(p), c = await plainGlb(b); if (c !== b) { writeFileSync(p, c); console.log(`marker taken out of ${f}`); } } },
  transformIndexHtml: { order: 'pre', handler(html) { if (!CRAZYGAMES.test(html)) throw new Error('CrazyGames SDK tag not found in index.html'); return html.replace(CRAZYGAMES, GAMEMONETIZE_TAG); } },
};

// `vite build` is the CrazyGames version, `--mode gamemonetize` the GameMonetize version (dist-gamemonetize, no CrazyGames code)
export default defineConfig(({ mode }) => {
  const gm = mode === 'gamemonetize';
  return {
    base: './', plugins: gm ? [gmHtml, packModels] : [packModels],
    define: { __GM__: JSON.stringify(gm) },
    resolve: { alias: gm ? [{ find: /^\.\/platform$/, replacement: fileURLToPath(new URL('./src/platform.gamemonetize.ts', import.meta.url)) }] : [] },
    build: { target: 'es2019', outDir: gm ? 'dist-gamemonetize' : 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
    server: { host: true, port: 5230 },
  };
});
