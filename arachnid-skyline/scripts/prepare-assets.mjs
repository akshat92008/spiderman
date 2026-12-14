import { mkdir, copyFile, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(app, 'public', 'models');
const draco = path.join(publicDir, 'draco');
await mkdir(draco, { recursive: true });
for (const name of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  await copyFile(path.join(app, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf', name), path.join(draco, name));
}
const hash = '7cd6bcd6ef422aa6796348e77f140c0bf3e91d3d1f381935676d086fd868d1e4';
const name = 'empire_state_building_new_york_city_ny_usa.glb';
const dest = path.join(publicDir, 'city', 'empire_state.glb');
const valid = bytes => bytes.length === 11556464 && bytes.subarray(0,4).toString() === 'glTF' && createHash('sha256').update(bytes).digest('hex') === hash;
let bytes;
for (const candidate of [dest, path.resolve(app, '..', 'models', 'environments', name)]) {
  try { const buffer = await readFile(candidate); if (valid(buffer)) { bytes = buffer; break; } } catch {}
}
if (!bytes) {
  try {
    const response = await fetch('https://media.githubusercontent.com/media/akshat92008/spiderman/main/models/environments/' + name, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!valid(buffer)) throw new Error('LFS object has wrong signature, size or checksum');
    bytes = buffer;
  } catch (error) { console.warn('[asset] Empire State LFS hydration unavailable:', String(error)); }
}
if (bytes) { await writeFile(dest, bytes); console.log('[asset] Original Empire State Building verified and hydrated'); }
for (const filename of ['city/nyc_original.glb', 'city/nyc_manhattan.glb', 'spiderman/animations/stand.fbx', 'spiderman/body_d.png', 'spiderman/animations/swingStart.fbx', 'spiderman/animations/swingEnd.fbx', 'spiderman/animations/hanging.fbx', 'suits/iron_spider.fbx', 'suits/advanced_suit.fbx', 'suits/symbiote_suit.fbx', 'gangster/gangster.fbx', 'gangster/animations/idle-aiming.fbx']) {
  const file = path.join(publicDir, filename);
  const info = await stat(file);
  if (info.size < 1000) throw new Error('Asset missing or pointer only: ' + filename);
  console.log('[asset] ' + filename + ' ' + info.size + ' bytes');
}

// Reject missing or pointer-only source surfaces and their separate texture packs.
for (const suit of ["advanced_suit","iron_spider","symbiote_suit"]) {
  for (const suffix of ['_textured.fbx','_d_original.png','_n_original.png','_m_original.png','_r_original.png']) {
    const file = path.join(publicDir,'suits',suit+suffix);
    const info = await stat(file);
    if (info.size < 1000) throw new Error('Missing suit asset: '+file);
  }
}

// Verify the exact exported source asset before deployment.
const sewer=await readFile(path.join(publicDir,'environments','sewer.glb'));
const sewerMeta=JSON.parse(await readFile(path.join(publicDir,'environments','sewer.json'),'utf8'));
if(sewer.subarray(0,4).toString()!=='glTF'||sewer.length!==sewerMeta.bytes||createHash('sha256').update(sewer).digest('hex')!==sewerMeta.output_sha256)throw Error('Sewer export integrity check failed');
console.log('[asset] Verified modular sewer GLB:',sewerMeta.meshes,'meshes /',sewerMeta.images,'embedded images');
// Hydrate the pinned source snapshot; the checked-in Midtown subset remains a fallback.
await import('./prepare-heavy-heroes.mjs');
await import('./prepare-animation-polish.mjs');
await import('./prepare-hulk-motion-donor.mjs');
await import('./prepare-manhattan.mjs');

await import('./prepare-detail-assets.mjs');
await import('./prepare-dec14-characters.mjs');

// Runtime suits are pre-rigged. The original 53 MiB static GLB is an offline
// conversion input only and cannot be substituted for a playable skin.
for(const id of ['brand-new-day-game','friendly-neighborhood-game']){
  const bytes=await readFile(path.join(publicDir,'dec13',id,'model.glb'));
  if(bytes.toString('ascii',0,4)!=='glTF'||bytes.length!==bytes.readUInt32LE(8))throw Error('Invalid gameplay model: '+id);
  const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  if(!gltf.skins?.length||!gltf.images?.length)throw Error('Missing rig or textures: '+id);
}
