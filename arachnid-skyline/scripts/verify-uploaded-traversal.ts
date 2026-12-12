import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {UPLOADED_FBX,UPLOADED_UAL2,prepareRetargetSource} from '../lib/engine/uploadedTraversal';
(globalThis as any).window=globalThis;
const original=THREE.TextureLoader.prototype.load;
THREE.TextureLoader.prototype.load=function(url,onLoad){const t=new THREE.Texture<HTMLImageElement>();onLoad?.(t);return t;};
const root='public/models/',dir=root+'spiderman/user-traversal/';
function fbx(path:string){return new FBXLoader().parse(Uint8Array.from(readFileSync(path)).buffer,'');}
async function main(){
 try{
 const donors=new Map<string,ReturnType<typeof prepareRetargetSource>>();
 const ual=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(dir+'ual2-standard.glb')).buffer,'');
 assert.equal(ual.animations.length,43);
 for(const [source,name] of Object.entries(UPLOADED_UAL2)){
   const clip=ual.animations.find(c=>c.name===source);assert.ok(clip,source);donors.set(name,prepareRetargetSource(clip,ual.scene));
 }
 for(const [name,file] of UPLOADED_FBX){
   if(!existsSync(dir+file))continue;
   const source=fbx(dir+file);const clip=source.animations.find(c=>c.duration>0&&c.tracks.some(t=>t.name.endsWith('.quaternion')));
   assert.ok(clip,name);donors.set(name,prepareRetargetSource(clip,source));
 }
 const results=[];
 for(const path of ['spiderman/animations/stand.fbx','suits/advanced_suit.fbx','suits/iron_spider.fbx','suits/symbiote_suit.fbx']){
   const target=fbx(root+path);const accepted=[],rejected=[];
   for(const [name,retarget] of donors){
     const c=retarget(target);if(!c){rejected.push(name);continue;}
     const bindings=c.tracks.map(t=>THREE.PropertyBinding.findNode(target,t.name.slice(0,-11)) as THREE.Object3D|null);
     if(bindings.some(x=>!x)){rejected.push(name);continue;}
     const before=bindings.map(x=>x!.quaternion.clone());const mixer=new THREE.AnimationMixer(target);
     mixer.clipAction(c).play();mixer.update(c.duration*.42);target.updateMatrixWorld(true);
     const moved=bindings.some((x,i)=>x!.quaternion.angleTo(before[i])>.001);
     const finite=bindings.every(x=>x!.matrixWorld.elements.every(Number.isFinite));
     mixer.stopAllAction();if(moved&&finite)accepted.push(name);else rejected.push(name);
   }
   results.push({path,accepted,rejected});
 }
 console.log('UPLOADED CLIP VERIFICATION',JSON.stringify({sourceClips:ual.animations.length,donors:donors.size,results}));
 assert.ok(results.every(x=>x.rejected.length===0),'Uploaded donor retargeting rejected one or more clips');
 }finally{THREE.TextureLoader.prototype.load=original;}
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
