// Build-time staging of the exact existing Brand New Day archive; no Blender.
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.dirname(app),source='models/characters/hulk-brand-new-day/source/Hulk (Brand New Day).zip';
const dest=path.join(app,'public/models/hulk/brand-new-day');
const sha='8fe0c6a04f658e91055bfea70688a9efd755d8ce';
const expected={'Hulk (Brand New Day).fbx':8679148,'hero_hulk01_S09_01.png':282729,'hero_hulk01_S09_01_sp.png':61892,'hero_hulk01_S09_02.png':268919,'hero_hulk01_S09_02_sp.png':64276,'hero_hulk01_S09_03.png':352760,'hero_hulk01_S09_03_sp.png':58321,'hero_hulk01_S09_04.png':265964,'hero_hulk01_S09_04_sp.png':67824,'kingpin_wp03.png':122702};
const digest=b=>createHash('sha256').update(b).digest('hex');
const valid=b=>b.length===10225933&&createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')===sha;
async function prepare(){
  let bytes;
  try{const b=await readFile(path.join(root,source));if(!valid(b))throw Error('Source archive checksum mismatch');bytes=b;}catch(e){if(e.code!=='ENOENT')throw e;}
  if(!bytes){
    // Existing repository asset pinned to immutable source commit; required on a subdirectory-only deployment.
    try{
      const url='https://raw.githubusercontent.com/akshat92008/spiderman/3b443126053b4d09a83f965601429cf3da22e919/'+source.split('/').map(encodeURIComponent).join('/');
      const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      const b=Buffer.from(await response.arrayBuffer());if(!valid(b))throw Error('Remote archive checksum mismatch');bytes=b;
    }catch(e){
      if(process.env.REQUIRE_HEAVY_HEROES==='1')throw e;
      console.warn('[heavy heroes] Brand New Day source unavailable; retain existing Hulk:',String(e));return;
    }
  }
  const entries=unzipSync(bytes,{filter:f=>Object.hasOwn(expected,f.name)&&f.originalSize===expected[f.name]});
  await mkdir(dest,{recursive:true});
  const files=[];
  for(const [name,size] of Object.entries(expected)){
    const b=entries[name];if(!b||b.length!==size)throw Error('Unexpected archive member '+name);
    const f=Buffer.from(b);
    if(name.endsWith('.fbx')?!f.subarray(0,20).toString().startsWith('Kaydara FBX Binary'):!f.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid asset header '+name);
    const file=name.endsWith('.fbx')?'hulk.fbx':name,target=path.join(dest,file);
    await writeFile(target+'.tmp',f);await rename(target+'.tmp',target);
    files.push({file,bytes:size,sha256:digest(f)});
  }
  await writeFile(path.join(dest,'manifest.json.tmp'),JSON.stringify({schema:1,installed:true,source,files},null,2)+'\n');
  await rename(path.join(dest,'manifest.json.tmp'),path.join(dest,'manifest.json'));
  console.log('[heavy heroes] Verified Brand New Day native FBX + 9 textures');
}
await prepare();
