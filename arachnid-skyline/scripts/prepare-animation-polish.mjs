// Stage only selected existing animation donors. Keep all originals unchanged.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.dirname(app);
const magic='models/animations/pro-magic-pack/',rifle='models/props/pro-rifle-pack-1/';
const specs={melee:'arachnid-skyline/public/models/spiderman/animations/crossPunch.fbx',walk:magic+'Standing Walk Forward.fbx',sprint:magic+'Standing Sprint Forward.fbx',run:magic+'Standing Run Forward.fbx',hit:magic+'Standing React Large From Front.fbx',land:magic+'Standing Land To Standing Idle.fbx',jump:magic+'Standing Jump Running.fbx',defeat:magic+'Standing React Death Backward.fbx',cast:magic+'Standing 1H Magic Attack 01.fbx',area:magic+'Standing 2H Magic Area Attack 01.fbx',block:magic+'Standing Block Idle.fbx',cover:rifle+'idle crouching aiming.fbx',coverWalk:rifle+'walk crouching forward.fbx',aim:rifle+'idle aiming.fbx'};
const pins={"melee":"333959c1d9098ece647f944ee27461ff83406e91","walk":"ca48dca7fcc5bed57cb86fe0be162dfac5737ab8","sprint":"5f02601a0691834cda22f4734cb56bde30f6d95c","run":"7e56e056ed649ed3d9872663620a2ee0c783b02b","hit":"68d6c75b89b46c41838c31a2350216c5d64d1a22","land":"aeddf9af63b3dac8df458a6ad4c3bcd51f7868b6","jump":"2e7c752a19efe38a308875580f7dbedf9cad9738","defeat":"e2fd543babe631c9a454b88f813e251dfa6dbced","cast":"57b15059a80e47dbb4ff5eaa2542ab5ab6dbf042","area":"43f6cbcf7a22df55a8a482907a8b0d33c0b24b4a","block":"b76c63557b9dc1dafb76e063ca116ef39bff9026","cover":"7999f273d31eca919eb328bae00c37e6c8f4405a","coverWalk":"c40b39efd2f34eb1fa3e9d44959f3434e8e7d1a9","aim":"d2b9cb6d581e63ca422e3023845fe4088fa33d55"};
const pinnedCommit='3b443126053b4d09a83f965601429cf3da22e919';
const valid=(bytes,key)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===pins[key];
const dest=path.join(app,'public/models/animation-polish');await mkdir(dest,{recursive:true});
const files=[];
for(const [key,source] of Object.entries(specs)){
 try{
   let bytes;
   try{bytes=await readFile(path.join(root,source));}catch(e){if(e.code!=='ENOENT')throw e;const response=await fetch('https://raw.githubusercontent.com/akshat92008/spiderman/'+pinnedCommit+'/'+source.split('/').map(encodeURIComponent).join('/'),{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('HTTP '+response.status);bytes=Buffer.from(await response.arrayBuffer());}
   if(!valid(bytes,key))throw Error('Pinned source checksum mismatch');
   if(!bytes.subarray(0,20).toString().startsWith('Kaydara FBX Binary'))throw Error('Invalid FBX');
   await writeFile(path.join(dest,key+'.fbx'),bytes);
   files.push({key,source,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
 }catch(e){if(process.env.REQUIRE_ANIMATION_POLISH==='1')throw e;console.warn('[animation polish]',key,String(e));}
}
await writeFile(path.join(dest,'manifest.json'),JSON.stringify({schema:1,files},null,2)+'\n');
console.log('[animation polish] Staged '+files.length+' existing animation donors');
