import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source='models/characters/spider-man_brand_new_day__spider-man.glb';
const destination=path.join(app,'public/models/dec13/brand-new-day/model.glb');
const valid=b=>b.length===55695132&&b.subarray(0,4).toString()==='glTF'&&createHash('sha256').update(b).digest('hex')==='2546737588e6dece38bc0a416809a61929fe3fec75464aade0d7b6537a74672b';
let bytes;
for(const candidate of [destination,path.resolve(app,'..',source)]){try{const b=await readFile(candidate);if(valid(b)){bytes=b;break;}}catch{}}
if(!bytes){try{const r=await fetch('https://media.githubusercontent.com/media/akshat92008/spiderman/4a0bd934c49edad7f73b0a23c910754f19e8b593/'+source,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(!valid(b))throw Error('LFS bytes failed checksum');bytes=b;}catch(error){console.warn('[Dec13] Brand New Day unavailable; existing suits remain available:',String(error));}}
if(bytes){await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,bytes);console.log('[Dec13] Brand New Day GLB verified and hydrated');}
