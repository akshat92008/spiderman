// Standalone asset QA: no game imports, dependencies or runtime changes.
import {readdir,readFile,open,stat,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {imageDimensions,makeQualityReport} from './audit-asset-quality.mjs';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.dirname(app);
const rel=p=>path.relative(root,p).split(path.sep).join('/');
const media=/\.(fbx|glb|gltf|bin|png|jpe?g|webp|ogg|mp3|wav|mp4|zip|blend|obj)$/i;
async function walk(dir){
  let entries;try{entries=await readdir(dir,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const files=[];for(const e of entries){
    if(['node_modules','.next','.git'].includes(e.name))continue;
    const p=path.join(dir,e.name);if(e.isDirectory())files.push(...await walk(p));else if(e.isFile())files.push(p);
  }return files.sort();
}
async function head(file,n=256){const f=await open(file,'r');try{const b=Buffer.alloc(n);const {bytesRead}=await f.read(b,0,n,0);return b.subarray(0,bytesRead);}finally{await f.close();}}
export function lfsPointer(b){const m=b.toString('utf8').match(/^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\noid sha256:([a-f0-9]{64})\r?\nsize (\d+)/);return m?{sha256:m[1],bytes:Number(m[2])}:null;}
export function summarizeGltf(doc){
  const nodes=doc.nodes??[],skins=doc.skins??[],accessors=doc.accessors??[];
  const clips=(doc.animations??[]).map((a,i)=>{
    const targets=new Set(),channels=a.channels??[];let badChannels=0,duration=0;
    for(const ch of channels){
      const n=ch.target?.node,s=a.samplers?.[ch.sampler];
      if(!s||!Number.isInteger(n)||!nodes[n]||!accessors[s.input]||!accessors[s.output]){badChannels++;continue;}
      targets.add(n);const end=accessors[s.input]?.max?.[0];if(Number.isFinite(end))duration=Math.max(duration,end);
    }
    return {name:a.name??'unnamed_'+i,channels:channels.length,targetNodes:targets.size,badChannels,durationSeconds:duration||null};
  });
  const joints=new Set(skins.flatMap(s=>s.joints??[]));
  const triangles=(doc.meshes??[]).flatMap(m=>m.primitives??[]).reduce((n,p)=>{
    const count=accessors[p.indices??p.attributes?.POSITION]?.count??0;
    return n+((p.mode??4)===4?Math.floor(count/3):[5,6].includes(p.mode)?Math.max(0,count-2):0);
  },0);
  return {meshCount:(doc.meshes??[]).length,triangles,skinCount:skins.length,jointCount:joints.size,badJoints:[...joints].filter(i=>!nodes[i]).length,bones:[...joints].map(i=>nodes[i]?.name??'node_'+i),clips};
}
async function gltfDoc(file,bytes){
  if(path.extname(file).toLowerCase()==='.gltf')return JSON.parse(await readFile(file,'utf8'));
  const f=await open(file,'r');try{
    const h=Buffer.alloc(20);if((await f.read(h,0,20,0)).bytesRead!==20||h.toString('ascii',0,4)!=='glTF'||h.readUInt32LE(4)!==2)throw Error('Invalid glTF 2 header');
    if(h.readUInt32LE(8)!==bytes)throw Error('GLB length differs from file size');
    const len=h.readUInt32LE(12);
    if(h.readUInt32LE(16)!==0x4e4f534a||!len||len>32*1024*1024||len+20>bytes)throw Error('Invalid JSON chunk');
    const b=Buffer.alloc(len);if((await f.read(b,0,len,20)).bytesRead!==len)throw Error('Truncated JSON');
    return JSON.parse(b.toString('utf8').replace(/\0+$/,''));
  }finally{await f.close();}
}
// FBX node records use absolute end offsets. Inspect named animation stacks and
// bones without inflating compressed geometry or key arrays.
export function triangulatedPolygonIndices(values){
  let vertices=0,triangles=0;
  for(const index of values){vertices++;if(index<0){triangles+=Math.max(0,vertices-2);vertices=0;}}
  if(vertices)throw Error('Unterminated FBX polygon');return triangles;
}
function polygonArray(b,p,end){
  if(p+13>end||b[p]!==105)return null;
  const count=b.readUInt32LE(p+1),encoding=b.readUInt32LE(p+5),length=b.readUInt32LE(p+9);
  if(count>16000000||p+13+length>end||encoding>1)return null;
  const bytes=encoding?inflateSync(b.subarray(p+13,p+13+length),{maxOutputLength:count*4}):b.subarray(p+13,p+13+length);
  if(bytes.length!==count*4)throw Error('Invalid FBX polygon index array length');
  let vertices=0,triangles=0;for(let i=0;i<count;i++){vertices++;if(bytes.readInt32LE(i*4)<0){triangles+=Math.max(0,vertices-2);vertices=0;}}
  if(vertices)throw Error('Unterminated FBX polygon');return triangles;
}
async function hashFile(file){const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
export function summarizeFbx(b){
  if(b.subarray(0,20).toString('ascii')!=='Kaydara FBX Binary  '){
    const s=b.toString('utf8');if(!/FBXHeaderExtension|;\s*FBX/i.test(s.slice(0,8192)))throw Error('Unrecognized FBX signature');
    return {format:'ascii',version:null,clips:[...s.matchAll(/AnimationStack:\s*[-\d]+,\s*"([^"]+)"/g)].map(m=>m[1]),bones:[...s.matchAll(/Model:\s*[-\d]+,\s*"([^"]+)",\s*"LimbNode"/g)].map(m=>m[1]),meshCount:[...s.matchAll(/Geometry:\s*[-\d]+,\s*"[^"]+",\s*"Mesh"/g)].length};
  }
  if(b.length<27)throw Error('Truncated FBX header');
  const version=b.readUInt32LE(23),wide=version>=7500,h=wide?25:13,num=i=>wide?Number(b.readBigUInt64LE(i)):b.readUInt32LE(i);
  const clips=[],bones=[];let meshCount=0,nodes=0,triangles=0,polygonArrays=0,skippedArrays=0;
  function props(p,end,count){
    const v=[];for(let i=0;i<Math.min(count,4)&&p<end;i++){
      const t=String.fromCharCode(b[p++]);let n;
      if(t==='S'||t==='R'){if(p+4>end)break;n=b.readUInt32LE(p);p+=4;if(p+n>end)break;v.push(t==='S'?b.toString('utf8',p,p+n).split('\u0000')[0]:null);p+=n;continue;}
      n=({Y:2,C:1,I:4,F:4,D:8,L:8})[t];if(n){p+=n;v.push(null);continue;}
      if('fdlibc'.includes(t)){if(p+12>end)break;n=b.readUInt32LE(p+8);p+=12+n;v.push(null);continue;}break;
    }return v;
  }
  function scan(p,limit,depth){
    if(depth>80)throw Error('FBX nesting limit');
    while(p+h<=limit){
      const end=num(p),count=num(p+(wide?8:4)),size=num(p+(wide?16:8)),nl=b[p+h-1];if(!end)return;
      if(!Number.isSafeInteger(end)||end<=p||end>limit||p+h+nl+size>end)throw Error('Invalid FBX node range');
      if(++nodes>2_000_000)throw Error('FBX node limit');
      const name=b.toString('ascii',p+h,p+h+nl),start=p+h+nl,child=start+size;
      if(['AnimationStack','Model','Geometry'].includes(name)){
        const v=props(start,child,count);
        if(name==='AnimationStack')clips.push(v[1]??'unnamed');
        if(name==='Model'&&v[2]==='LimbNode')bones.push(v[1]??'unnamed');
        if(name==='Geometry'&&v[2]==='Mesh')meshCount++;
      }
      if(name==='PolygonVertexIndex'){const n=polygonArray(b,start,child);if(n===null)skippedArrays++;else{triangles+=n;polygonArrays++;}}
      if(child+h<=end)scan(child,end,depth+1);p=end;
    }
  }
  scan(27,b.length,0);return {format:'binary',version,clips,bones,meshCount,triangles:polygonArrays&&!skippedArrays?triangles:null,polygonArrays,skippedArrays};
}
export function extractReferences(s){return [...new Set([...s.matchAll(/['"](\/(?:models|audio|images|textures|video)\/[^'"\r\n]+?\.(?:fbx|glb|gltf|bin|png|jpe?g|webp|ogg|mp3|wav|mp4))['"]/gi)].map(m=>m[1]))];}
async function audit(){
  const errors=[],warnings=[],assets=[],refs=new Map();
  const issue=(list,file,code,detail)=>list.push({file,code,detail});
  const runtime=(await walk(path.join(app,'public'))).filter(f=>media.test(f));
  const source=process.argv.includes('--include-source')?(await Promise.all(['models','assets'].map(d=>walk(path.join(root,d))))).flat().filter(f=>media.test(f)):[];
  for(const [scope,files] of [['runtime',runtime],['source',source]])for(const f of files){
    const {size}=await stat(f),prefix=await head(f),pointer=lfsPointer(prefix),file=rel(f),ext=path.extname(f).toLowerCase();
    const row={file,scope,ext,bytes:pointer?.bytes??size,pointer:!!pointer};assets.push(row);
    if(pointer){row.sha256=pointer.sha256;if(scope==='runtime')issue(warnings,file,'LFS_POINTER','Payload not hydrated');continue;}
    row.sha256=await hashFile(f);
    if(ext==='.gltf'||ext==='.glb')try{
      const doc=await gltfDoc(f,size);Object.assign(row,summarizeGltf(doc));
      if(row.badJoints||row.clips.some(c=>c.badChannels))issue(errors,file,'GLTF_BINDINGS','Invalid joint or animation channel index');
      for(const uri of [...(doc.buffers??[]),...(doc.images??[])].map(x=>x.uri).filter(x=>typeof x==='string'&&!x.startsWith('data:'))){
        if(/^[a-z]+:/i.test(uri)){issue(warnings,file,'REMOTE_DEPENDENCY',uri);continue;}
        try{const target=path.resolve(path.dirname(f),decodeURIComponent(uri));if(!target.startsWith(root+path.sep)||!(await stat(target)).isFile())throw Error('Missing');if(lfsPointer(await head(target)))issue(warnings,file,'DEPENDENCY_POINTER',uri);}catch{issue(errors,file,'MISSING_DEPENDENCY',uri);}
      }
    }catch(e){issue(errors,file,'MODEL_PARSE',String(e));}
    else if(ext==='.fbx'){
      if(size>160*1024*1024)issue(warnings,file,'FBX_SIZE_LIMIT','Skipped metadata above 160 MiB');
      else try{Object.assign(row,summarizeFbx(await readFile(f)));}catch(e){issue(errors,file,'FBX_PARSE',String(e));}
    }else if(/\.(png|jpe?g|webp)$/i.test(ext)){
      const dims=imageDimensions(ext==='.png'?prefix:await head(f,Math.min(size,1024*1024)));
      if(dims&&dims.width>0&&dims.height>0){Object.assign(row,dims);if(row.width>2048||row.height>2048)issue(warnings,file,'LARGE_TEXTURE',row.width+'x'+row.height);}
      else issue(warnings,file,'IMAGE_DIMENSIONS','Image dimensions unavailable; check decode in browser');
    }
    if(scope==='runtime'&&size>25*1024*1024)issue(warnings,file,'LARGE_RUNTIME_ASSET','Over 25 MiB');
  }
  for(const dir of ['app','components','lib','scripts'])for(const f of await walk(path.join(app,dir))){
    if(!/\.(ts|tsx|js|mjs)$/.test(f)||f.includes('audit-asset-readiness'))continue;
    for(const uri of extractReferences(await readFile(f,'utf8'))){const list=refs.get(uri)??[];list.push(rel(f));refs.set(uri,list);}
  }
  for(const [uri,from] of refs)try{if(!(await stat(path.join(app,'public',uri.slice(1)))).isFile())throw Error('Missing');}catch{
    issue(uri==='/models/city/empire_state.glb'?warnings:errors,uri,'MISSING_LITERAL_REFERENCE',from.join(', '));
  }
  const quality=makeQualityReport(assets);
  const report={schema:2,quality,notes:['Static metadata only; not proof of mounted models or correct deformation.','Literal references omit dynamic paths.','Hydrate LFS before evaluating binary integrity.'],counts:{runtime:runtime.length,source:source.length,models:assets.filter(a=>/\.(glb|gltf|fbx)$/i.test(a.file)).length,refs:refs.size,errors:errors.length,warnings:warnings.length,lfsPointers:assets.filter(a=>a.pointer).length},assets,references:[...refs].map(([uri,files])=>({uri,files})),errors,warnings};
  const dest=path.join(app,'asset-verification','asset-readiness.json');await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.counts,null,2));console.log('QUALITY SUMMARY',JSON.stringify({pairs:quality.skeletonPairs.length,compatibleByName:quality.skeletonPairs.filter(p=>p.assessment.startsWith('names compatible')).length,requiresMapping:quality.skeletonPairs.filter(p=>p.assessment==='requires mapping').length,textures:quality.textureBudget.count,estimatedTextureMiB:Math.round(quality.textureBudget.totalEstimatedBytes/1048576)}));for(const e of errors.slice(0,35))console.error(e.code,e.file,e.detail);for(const w of warnings.slice(0,35))console.warn(w.code,w.file,w.detail);for(const pair of quality.skeletonPairs.filter(p=>p.assessment==='requires mapping'))console.log('SKELETON REVIEW',JSON.stringify(pair));
  const budget=quality.assetBudget;console.log('ASSET BUDGET',JSON.stringify({duplicateGroups:budget.duplicateGroups,duplicateRuntimeGroups:budget.duplicateRuntimeGroups,redundantRuntimeBytes:budget.redundantRuntimeBytes,potentialDecodedTextureSavings:budget.potentialDecodedTextureSavings,modelsWithTriangles:budget.modelsWithTriangles,modelsOverBudget:budget.modelsOverBudget}));for(const m of budget.modelReview.slice(0,15))console.log('MODEL REVIEW',JSON.stringify(m));for(const d of budget.duplicates.filter(d=>d.runtimeCopies>1).slice(0,12))console.log('DUPLICATE REVIEW',JSON.stringify(d));
  console.log('Report: '+rel(dest));
  if(process.argv.includes('--strict')&&errors.length)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await audit();
