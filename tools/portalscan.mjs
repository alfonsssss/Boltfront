// GameMonetize's upload check looks for script markers in every file, also inside gzipped ones, and compressed mesh data can hold
// one by chance ("<?=" in kit_silo.glb, 2026-12-27). plainGlb() takes such a piece out of its compression, which loses nothing;
// scan() lists what is left.   node tools/portalscan.mjs <folder>
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { MeshoptDecoder } from 'meshoptimizer';

const MARKERS = /<\?=|<\?php|<%=|<%@|__halt_compiler|base64_decode|shell_exec|passthru/i;
export const marker = (buf) => MARKERS.exec(buf.toString('latin1'))?.[0] ?? null;

export async function plainGlb(buf) {
  if (!marker(buf)) return buf;
  await MeshoptDecoder.ready;
  const n = buf.readUInt32LE(12), json = JSON.parse(buf.toString('utf8', 20, 20 + n)), bin = buf.subarray(28 + n), parts = [];
  let at = 0;
  const put = (b) => { const o = at, pad = Buffer.alloc(-b.length & 3); parts.push(b, pad); at += b.length + pad.length; return o; };
  // the compressed pieces live in buffer 0; buffer 1 is the size of everything unpacked and holds no bytes
  for (const v of json.bufferViews) {
    const x = v.extensions?.EXT_meshopt_compression;
    if (!x) { if (v.buffer === 0) v.byteOffset = put(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)); continue; }
    const src = bin.subarray(x.byteOffset ?? 0, (x.byteOffset ?? 0) + x.byteLength);
    if (!marker(src)) { x.byteOffset = put(src); continue; }
    const out = new Uint8Array(x.count * x.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, x.count, x.byteStride, src, x.mode, x.filter);
    v.buffer = 0; v.byteOffset = put(Buffer.from(out)); v.byteLength = out.length; delete v.extensions;
  }
  json.buffers[0].byteLength = at;
  let head = Buffer.from(JSON.stringify(json)); head = Buffer.concat([head, Buffer.alloc(-head.length & 3, 0x20)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + at, 8); h.writeUInt32LE(head.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  b.writeUInt32LE(at, 0); b.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, head, b, ...parts]);
}

export function scan(root) {
  const hits = [];
  for (const f of readdirSync(root, { recursive: true })) {
    const p = join(root, f); if (!statSync(p).isFile()) continue; const b = readFileSync(p);
    for (const [where, data] of [['', b], ...(b[0] === 0x1f && b[1] === 0x8b ? [[' (unpacked)', gunzipSync(b)]] : [])]) { const m = marker(data); if (m) hits.push(`${f}${where}: ${m}`); }
  }
  return hits;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { const h = scan(process.argv[2] || 'dist-gamemonetize'); console.log(h.length ? h.join('\n') : 'no markers'); process.exit(h.length ? 1 : 0); }
