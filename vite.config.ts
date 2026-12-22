import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

let out = 'dist';
const packModels: Plugin = {
  name: 'pack-models', apply: 'build', configResolved(c) { out = c.build.outDir; },
  closeBundle() { for (const f of readdirSync(`${out}/models`, { recursive: true }) as string[]) if (/\.(glb|bin)$/.test(f) && !f.endsWith('.gz.bin')) { const p = `${out}/models/${f}`; writeFileSync(`${p}.gz.bin`, gzipSync(readFileSync(p), { level: 9 })); rmSync(p); } },
};
export default defineConfig({
  base: './', plugins: [packModels],
  build: { target: 'es2019', outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
  server: { host: true, port: 5230 },
});
