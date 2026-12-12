// Create a small skeleton-only donor GLB from the user's full Marvel Rivals Hulk.
// No mesh, textures, or unrelated animations are shipped in the output.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.dirname(app);
const source='models/characters/hulk-marvel-rivals/source/Hulk.glb';
const pinned='2bab9b27beb50e3f5a47cb8a9e54bbc83a3a6fb1';
const commit='3b443126053b4d09a83f965601429cf3da22e919';
const clipsWanted=['Jump_Start_C','Jump_Falling_C','Jump_Land_C','101291_Jump_Attack_Land','101197_PickUp_End','101199_Throw_End','101221_GammaLightning','Smashing'];
const hash=b=>createHash('sha256').update(b).digest('hex');
async function stage(){
 let b;
 try{b=await readFile(path.join(root,source));}catch(e){
   if(e.code!=='ENOENT')throw e;
   const response=await fetch('https://raw.githubusercontent.com/akshat92008/spiderman/'+commit+'/'+source.split('/').map(encodeURIComponent).join('/'),{signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw Error('HTTP '+response.status);b=Buffer.from(await response.arrayBuffer());
 }
 if(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')!==pinned)throw Error('Hulk source blob mismatch');
 if(b.subarray(0,4).toString()!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid source GLB');
 const jl=b.readUInt32LE(12),d=JSON.parse(b.subarray(20,20+jl).toString());
 const binStart=20+jl+8,bin=b.subarray(binStart,binStart+b.readUInt32LE(20+jl));
 if(b.readUInt32LE(24+jl)!==0x004e4942||d.buffers?.length!==1)throw Error('Expected one embedded BIN buffer');
 const chosen=clipsWanted.map(name=>{const clip=d.animations.find(a=>a.name===name);if(!clip)throw Error('Missing source clip '+name);return structuredClone(clip);});
 // Retargeting consumes rotations only. Keep the exact body joints needed by
 // the Biped target; omit 250+ auxiliary/twist/face/volume tracks and unused
 // position/scale curves without altering the source hierarchy or rest pose.
 const core=new Set(['pelvis','spine_01','head',...['l','r'].flatMap(s=>['upperarm','lowerarm','hand','thigh','calf','foot'].map(n=>n+'_'+s))]);
 const optional=new Set(['spine_02','spine_03','neck_01',...['l','r'].flatMap(s=>['clavicle','ball','toe','toes'].map(n=>n+'_'+s))]);
 for(const a of chosen){
   const old=a.samplers, remap=new Map(), samplers=[], used=new Set();
   a.channels=a.channels.filter(c=>{
     const name=d.nodes[c.target.node]?.name?.toLowerCase();
     if(c.target.path!=='rotation'||!(core.has(name)||optional.has(name)))return false;
     used.add(name);return true;
   }).map(c=>{
     if(!remap.has(c.sampler)){remap.set(c.sampler,samplers.length);samplers.push(old[c.sampler]);}
     return {...c,sampler:remap.get(c.sampler)};
   });
   if([...core].some(n=>!used.has(n)))throw Error('Missing core rotation channel in '+a.name);
   a.samplers=samplers;
 }
 const views=[],accessors=[],chunks=[],viewMap=new Map(),accMap=new Map();
 let offset=0;
 function copyView(i){
   if(viewMap.has(i))return viewMap.get(i);
   const v=d.bufferViews[i];
   if(!v||v.buffer!==0||v.extensions)throw Error('Unsupported compressed/external animation view');
   const begin=v.byteOffset??0,end=begin+v.byteLength;
   if(begin<0||end>bin.length)throw Error('Animation view outside buffer');
   const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
   const dest={...v,buffer:0,byteOffset:offset};delete dest.target;
   const index=views.length;views.push(dest);viewMap.set(i,index);chunks.push(bin.subarray(begin,end));offset+=v.byteLength;return index;
 }
 function copyAccessor(i){
   if(accMap.has(i))return accMap.get(i);
   const a=structuredClone(d.accessors[i]);if(!a)throw Error('Missing accessor');
   if(a.bufferView!==undefined)a.bufferView=copyView(a.bufferView);
   if(a.sparse){a.sparse.indices.bufferView=copyView(a.sparse.indices.bufferView);a.sparse.values.bufferView=copyView(a.sparse.values.bufferView);}
   const index=accessors.length;accessors.push(a);accMap.set(i,index);return index;
 }
 for(const a of chosen)for(const s of a.samplers){s.input=copyAccessor(s.input);s.output=copyAccessor(s.output);}
 const nodes=d.nodes.map(n=>{const o={};for(const k of ['name','children','translation','rotation','scale','matrix'])if(n[k]!==undefined)o[k]=n[k];return o;});
 const skins=d.skins.map(s=>({joints:s.joints,...(s.skeleton!==undefined?{skeleton:s.skeleton}:{})}));
 const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad;
 const doc={asset:{version:'2.0',generator:'FZ asset animation-only extraction'},scene:d.scene??0,scenes:d.scenes.map(s=>({nodes:s.nodes??[]})),nodes,skins,animations:chosen,accessors,bufferViews:views,buffers:[{byteLength:offset}]};
 let json=Buffer.from(JSON.stringify(doc));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
 const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+8+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const bh=Buffer.alloc(8);bh.writeUInt32LE(offset,0);bh.writeUInt32LE(0x004e4942,4);
 const out=Buffer.concat([header,json,bh,...chunks]);
 if(out.length>=b.length)throw Error('Animation extraction was not smaller than original');
 const dest=path.join(app,'public/models/hulk/motion-donor');await mkdir(dest,{recursive:true});
 await writeFile(path.join(dest,'motions.glb'),out);await writeFile(path.join(dest,'manifest.json'),JSON.stringify({schema:1,installed:true,source,bytes:out.length,sha256:hash(out),clips:clipsWanted},null,2)+'\n');
 console.log('HULK MOTION DONOR',JSON.stringify({sourceBytes:b.length,bytes:out.length,clips:clipsWanted}));
}
try{await stage();}catch(e){if(process.env.REQUIRE_HULK_MOTION_DONOR==='1')throw e;console.warn('[hulk donor]',String(e));}
