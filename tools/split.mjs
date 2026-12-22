// Splits a model file into the parts the game loads one after another (first what every battle needs, then the rest in the background).
//   node tools/split.mjs kit    -> public/models/kit_base.glb (used on three maps or more) + kit_<map>.glb
//   node tools/split.mjs guns   -> public/models/guns_a.glb (carried in the first battle) + guns/<id>.glb, one for each of the others
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { build } from 'esbuild';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';

await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const src = async (file) => { const r = await build({ entryPoints: [file], bundle: true, write: false, format: 'esm', platform: 'node' }); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')); };
const what = process.argv[2], from = `.models/${what}.glb`; if (!existsSync(from)) throw new Error(`${from} is missing: run tools/blender/build.sh ${what}`);

const groups = {};
if (what === 'kit') {
  const { MAPS } = await src('src/maps.ts'), use = {};
  for (const m of MAPS) for (const id of new Set([...m.layout.half, ...m.layout.one].map((p) => p[0]).concat(m.layout.cover))) (use[id] ??= new Set()).add(m.id);
  groups.kit_base = (id) => !use[id] || use[id].size > 2; for (const m of MAPS) groups[`kit_${m.id}`] = (id) => !!use[id] && use[id].size < 3 && use[id].has(m.id);
} else {
  const { FIRST_GUNS } = await src('src/gunsets.ts'); const base = (n) => n.split('_')[0];
  groups.guns_a = (n) => FIRST_GUNS.includes(base(n)); mkdirSync('public/models/guns', { recursive: true });
  const doc = await io.read(from), ids = new Set(doc.getRoot().listNodes().map((n) => base(n.getName())).filter((n) => n && !FIRST_GUNS.includes(n))); for (const id of ids) groups[`guns/${id}`] = (n) => base(n) === id;
  writeFileSync('src/gunfiles.json', JSON.stringify([...ids]) + '\n');
}
for (const [name, keep] of Object.entries(groups)) {
  const doc = await io.read(from); let n = 0;
  for (const s of doc.getRoot().listScenes()) for (const node of s.listChildren()) if (keep(what === 'kit' ? node.getName().replace(/_lo$/, '') : node.getName())) n++; else { node.dispose(); }
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder })); const out = `public/models/${name}.glb`; await io.write(out, doc); console.log(name, n, 'models', Math.round(statSync(out).size / 1024), 'kB');
}
