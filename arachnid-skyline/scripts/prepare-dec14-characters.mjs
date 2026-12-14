// Stage only the four pinned Dec 14 uploads. Hydrate LFS pointers and copy
// external GLTF images into the exact relative paths used by the source.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),repo=path.resolve(app,'..');
const rev='da057fb22fae8af4e80ccde74d863fcec32c92d3';
const specs=[
 ['brand-new-day-mff','models/characters/spider-man_brand_new_day_mff.glb'],
 ['spider-man-mcu','models/characters/spider_man_mcu.glb'],
 ['magneto','models/characters/magneto-marvel-rivals/source/Magneto_Animated_PBR.glb'],
 ['darkseid','models/characters/darkseidtexturedrigged.glb']
];
const safe=(s)=>s.split('/').map(encodeURIComponent).join('/');
async function get(source){
 let bytes;
 try{bytes=await readFile(path.join(repo,source));}catch{}
 const pointer=bytes&&bytes.length<1024&&bytes.toString().startsWith('version https://git-lfs.github.com/spec/v1')?bytes.toString():null;
 if(!bytes||pointer){
  const host=pointer?'https://media.githubusercontent.com/media/':'https://raw.githubusercontent.com/';
  let r=await fetch(host+'akshat92008/spiderman/'+rev+'/'+safe(source),{signal:AbortSignal.timeout(120000)});
  if(!r.ok)r=await fetch('https://media.githubusercontent.com/media/akshat92008/spiderman/'+rev+'/'+safe(source),{signal:AbortSignal.timeout(120000)});
  if(!r.ok)throw Error(source+' HTTP '+r.status);
  bytes=Buffer.from(await r.arrayBuffer());
  if(pointer){
   const hash=pointer.match(/oid sha256:([a-f0-9]+)/)?.[1],size=Number(pointer.match(/size (\d+)/)?.[1]);
   if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('LFS integrity failed '+source);
  }
 }
 return bytes;
}
const report=[];
for(const [id,source] of specs){
 try{
  const bytes=await get(source);
  if(bytes.subarray(0,4).toString()!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB');
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  if(!doc.meshes?.length||!doc.skins?.length)throw Error('No skinned geometry');
  const dest=path.join(app,'public/models/dec13',id);
  await mkdir(dest,{recursive:true});
  // External texture URIs are resolved from the GLB directory by GLTFLoader.
  // Remap to local safe names; Magneto supplies a separate textures directory.
  const external=[...(doc.images??[]),...(doc.buffers??[])].filter(x=>x.uri&&!x.uri.startsWith('data:'));
  if(external.length){
   for(const [i,entry] of external.entries()){
    const uri=decodeURIComponent(entry.uri.replace(/\\/g,'/'));
    if(/^[a-z]+:|^\/\//i.test(uri))throw Error('Remote asset URI not supported');
    const name=path.posix.basename(uri),relative=path.posix.normalize(path.posix.join(path.posix.dirname(source),uri));
    const candidates=[relative,path.posix.join(path.posix.dirname(path.posix.dirname(source)),'textures',name),path.posix.join(path.posix.dirname(source),name)];
    let data;
    for(const candidate of candidates){if(!candidate.startsWith('models/characters/'))continue;try{data=await get(candidate);break;}catch{}}
    if(!data)throw Error('Missing external asset '+uri);
    entry.uri='textures/'+i+'-'+name;await mkdir(path.join(dest,'textures'),{recursive:true});await writeFile(path.join(dest,entry.uri),data);
   }
  }
  // Repack the JSON chunk while retaining the original binary chunk verbatim.
  const oldEnd=20+bytes.readUInt32LE(12),json=Buffer.from(JSON.stringify(doc)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,0x20);json.copy(padded);
  const header=Buffer.alloc(20);bytes.copy(header,0,0,20);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(20+padded.length+bytes.length-oldEnd,8);
  await writeFile(path.join(dest,'model.glb'),Buffer.concat([header,padded,bytes.subarray(oldEnd)]));
  report.push({id,ready:true,bytes:bytes.length,skins:doc.skins.length,meshes:doc.meshes.length,images:doc.images?.length??0,clips:(doc.animations??[]).map(a=>a.name??'unnamed')});
 }catch(error){report.push({id,ready:false,error:String(error)});console.error('[dec14]',id,error);}
}
await writeFile(path.join(app,'public/models/dec14-manifest.json'),JSON.stringify(report,null,2));
console.log('DEC14 CHARACTER REPORT',JSON.stringify(report));
if(report.some(r=>!r.ready)&&process.env.DEC14_STRICT==='1')throw Error('Dec 14 character staging incomplete');
