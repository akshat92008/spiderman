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

// Optional user-provided GLB: the newer armor can be dropped into this exact
// source path without editing characterRig or replacing the original FBX.
// No candidate is manufactured from the currently unrigged model.
async function prepareAnimatedArmor(){
  const source=path.join(root,'models/characters/hulkbuster-animated/source/Hulkbuster.glb');
  const target=path.join(app,'public/models/hulkbuster/animated');
  let bytes;
  try{bytes=await readFile(source);}catch(e){if(e.code==='ENOENT')return;throw e;}
  if(bytes.length<20||bytes.subarray(0,4).toString()!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid animated Hulkbuster GLB');
  const len=bytes.readUInt32LE(12);if(len>32*1024*1024||len+20>bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid GLB JSON chunk');
  const doc=JSON.parse(bytes.subarray(20,20+len).toString());
  if(!(doc.meshes?.length>0)||!(doc.animations?.length>0)||!doc.animations.some(a=>a.channels?.some(c=>c.target?.path==='rotation')))throw Error('Hulkbuster source contains no usable animated geometry');
  if([...(doc.buffers??[]),...(doc.images??[])].some(x=>x.uri&&!x.uri.startsWith('data:')))throw Error('Animated Hulkbuster must be a self-contained GLB');
  await mkdir(target,{recursive:true});await writeFile(path.join(target,'hulkbuster.glb.tmp'),bytes);await rename(path.join(target,'hulkbuster.glb.tmp'),path.join(target,'hulkbuster.glb'));
  await writeFile(path.join(target,'manifest.json.tmp'),JSON.stringify({schema:1,installed:true,sha256:digest(bytes),bytes:bytes.length,clips:doc.animations.map(a=>a.name??'unnamed')},null,2)+'\n');
  await rename(path.join(target,'manifest.json.tmp'),path.join(target,'manifest.json'));
  console.log('[heavy heroes] Verified optional animated Hulkbuster GLB');
}
await prepareAnimatedArmor();
