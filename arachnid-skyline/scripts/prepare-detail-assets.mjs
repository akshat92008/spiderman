import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('../public/models/city/detail/',import.meta.url));
await mkdir(dir,{recursive:true});
const sources=[
 {name:'brick',file:'brick.glb',url:'https://www.innerscene.com/api/library/detailed-facade-building-classic-brick-6-storeys-83165656/download',source:'https://www.innerscene.com/tools/library/3d-parts/detailed-facade-building-classic-brick-6-storeys-83165656',license:'CC0-1.0',limit:9000000},
 {name:'glass',file:'glass.glb',url:'https://www.innerscene.com/api/library/detailed-facade-building-modern-glass-office-14-storeys-fe7ed50e/download',source:'https://www.innerscene.com/tools/library/3d-parts/detailed-facade-building-modern-glass-office-14-storeys-fe7ed50e',license:'CC0-1.0',limit:6000000},
 {name:'sunsetHDR',file:'modern_buildings_1k.hdr',url:'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/modern_buildings_1k.hdr',source:'https://polyhaven.com/a/modern_buildings',license:'CC0-1.0',author:'Greg Zaal',limit:2000000,md5:'06c4c1d646485d82a49508b95360d94e',bytes:1628718}
];
function validate(b,s){
 if(b.length<1024||b.length>s.limit)return false;
 if(s.md5)return b.length===s.bytes&&createHash('md5').update(b).digest('hex')===s.md5;
 if(b.subarray(0,4).toString()!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)return false;
 try{const len=b.readUInt32LE(12);if(len>b.length-20||b.readUInt32LE(16)!==0x4e4f534a)return false;const j=JSON.parse(b.subarray(20,20+len).toString());return j.meshes?.length>0&&!j.buffers?.some(v=>v.uri&&!v.uri.startsWith('data:'))&&!j.images?.some(v=>v.uri&&!v.uri.startsWith('data:'));}catch{return false;}
}
const report=await Promise.all(sources.map(async s=>{
 try{
  const path=dir+s.file;let b;try{const old=await readFile(path);if(validate(old,s))b=old;}catch{}
  if(!b){const res=await fetch(s.url,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'FZStudios-asset-preparation/1.0'}});if(!res.ok)throw Error('HTTP '+res.status);const size=Number(res.headers.get('content-length')||0);if(size>s.limit)throw Error('asset too large');b=Buffer.from(await res.arrayBuffer());if(!validate(b,s))throw Error('unexpected file contents');await writeFile(path,b);}
  return {name:s.name,file:s.file,source:s.source,license:s.license,author:s.author,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),ready:true};
 }catch(err){console.warn('[asset] optional city detail '+s.name+': '+err);return {name:s.name,source:s.source,license:s.license,ready:false,error:String(err)};}
}));
await writeFile(dir+'manifest.json',JSON.stringify(report,null,2));
console.log('[asset] detailed city assets',report.map(a=>a.name+':'+a.ready).join(', '));
