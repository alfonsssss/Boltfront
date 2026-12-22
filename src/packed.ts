// Models are gzipped in the built game (vite.config.ts packs them): half the download, whatever the host does with unknown file types.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { progress } from './breathe';

/** download a file, reporting how much has arrived */
export async function fetchBytes(url: string, track = false): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const size = +(r.headers.get('content-length') ?? 0); if (!track || !size || !r.body) return r.arrayBuffer();
  const parts: Uint8Array[] = [], rd = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress(url, n / size); } // compressed on the way: n can pass size, progress() clamps
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
}
export async function loadPacked(url: string, track = false): Promise<ArrayBuffer> {
  const b = await fetchBytes(import.meta.env.PROD ? `${url}.gz.bin` : url, track), m = new Uint8Array(b, 0, 2);
  return m[0] === 0x1f && m[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
}
export const loadGlb = async (url: string, track = false) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await loadPacked(url, track), '');
