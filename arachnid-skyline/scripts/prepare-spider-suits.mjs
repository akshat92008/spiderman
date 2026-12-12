import { mkdir, copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(app, '..', 'models', 'characters');
const dest = path.join(app, 'public', 'models', 'suits', 'supplied');
await mkdir(dest, { recursive: true });
const stem = 'Meshy_AI_Spider_Man_20261211_texture';
for (const [id, suffix] of [['original_1',''],['original_2','-1'],['original_3','-2']]) {
  const dir = path.join(root, 'spiderman-20261211-textured'+suffix, stem+'_fbx');
  for (const [from,to] of [['.fbx','.fbx'],['.png','_d.png'],['_normal.png','_n.png'],['_metallic.png','_m.png'],['_roughness.png','_r.png']]) {
    const source = path.join(dir,stem+from);
    const bytes = await readFile(source);
    if (from === '.fbx' ? !bytes.subarray(0,23).toString().startsWith('Kaydara FBX Binary') : bytes.readUInt32BE(0) !== 0x89504e47) throw new Error('Invalid supplied suit source: '+source);
    await copyFile(source,path.join(dest,id+to));
  }
  console.log('[suits] Prepared exact supplied Spider-Man mesh and four maps:',id);
}
