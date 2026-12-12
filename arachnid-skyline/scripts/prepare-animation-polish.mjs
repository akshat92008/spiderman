// Stage only selected existing animation donors. Keep all originals unchanged.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.dirname(app);
const magic='models/animations/pro-magic-pack/',rifle='models/props/pro-rifle-pack-1/';
const specs={melee:'arachnid-skyline/public/models/spiderman/animations/crossPunch.fbx',walk:magic+'Standing Walk Forward.fbx',sprint:magic+'Standing Sprint Forward.fbx',run:magic+'Standing Run Forward.fbx',hit:magic+'Standing React Large From Front.fbx',land:magic+'Standing Land To Standing Idle.fbx',jump:magic+'Standing Jump Running.fbx',defeat:magic+'Standing React Death Backward.fbx',cast:magic+'Standing 1H Magic Attack 01.fbx',area:magic+'Standing 2H Magic Area Attack 01.fbx',block:magic+'Standing Block Idle.fbx',cover:rifle+'idle crouching aiming.fbx',coverWalk:rifle+'walk crouching forward.fbx',aim:rifle+'idle aiming.fbx'};
const dest=path.join(app,'public/models/animation-polish');await mkdir(dest,{recursive:true});
const files=[];
for(const [key,source] of Object.entries(specs)){
 try{
   const bytes=await readFile(path.join(root,source));
   if(!bytes.subarray(0,20).toString().startsWith('Kaydara FBX Binary'))throw Error('Invalid FBX');
   await writeFile(path.join(dest,key+'.fbx'),bytes);
   files.push({key,source,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
 }catch(e){if(process.env.REQUIRE_ANIMATION_POLISH==='1')throw e;console.warn('[animation polish]',key,String(e));}
}
await writeFile(path.join(dest,'manifest.json'),JSON.stringify({schema:1,files},null,2)+'\n');
console.log('[animation polish] Staged '+files.length+' existing animation donors');
