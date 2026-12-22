// Models are gzipped in the built game (vite.config.ts packs them): half the download, whatever the host does with unknown file types.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export async function loadPacked(url: string): Promise<ArrayBuffer> {
  const r = await fetch(import.meta.env.PROD ? `${url}.gz.bin` : url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await r.arrayBuffer(), m = new Uint8Array(b, 0, 2);
  return m[0] === 0x1f && m[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
}
export const loadGlb = async (url: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await loadPacked(url), '');
