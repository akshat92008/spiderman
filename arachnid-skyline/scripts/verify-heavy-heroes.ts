// Actual supplied FBX parser and mixer test, independent of WebGL/browser timing.
// Texture bytes are verified by the staging script; this substitutes a texture
// object for browser image decoding so native assignments can be checked in Node.
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareRetargetSource,importedBoneKey} from '../lib/engine/uploadedTraversal';
import assert from 'node:assert/strict';
import {parseBrandNewDay,standardizeHeavyMaterials,nativeHeavyClips} from '../lib/engine/heavyHeroAssets';
import {resolveHeavyClip, type HeavyMotion} from '../lib/game/heavyHeroMotion';
import {HeavyMotionDriver} from '../lib/engine/heavyHeroPlayback';
(globalThis as any).window=globalThis;
const original=THREE.TextureLoader.prototype.load;
const requested:string[]=[];
THREE.TextureLoader.prototype.load=function(url,onLoad){
 requested.push(url);const t=new THREE.Texture<HTMLImageElement>();t.userData.resolvedURL=this.manager.resolveURL((this.path??'')+url);onLoad?.(t);return t;
};
const file='public/models/hulk/brand-new-day/hulk.fbx';
const bytes=Uint8Array.from(readFileSync(file));
async function verify(){try{
 const root=parseBrandNewDay(bytes.buffer),clips=nativeHeavyClips(root.animations,root);
 const mats=standardizeHeavyMaterials(root,false);
 let meshes=0,skinned=0;const mapped:string[]=[];
 root.traverse(o=>{if((o as THREE.Mesh).isMesh)meshes++;if((o as THREE.SkinnedMesh).isSkinnedMesh)skinned++;});
 for(const m of mats)if(m.map)mapped.push(m.map.userData.resolvedURL??m.map.name);
 assert.equal(meshes,5);assert.ok(skinned>0);assert.equal(Object.keys(clips).length,19);
 console.log('HULK MATERIAL DIAGNOSTICS',JSON.stringify({requested,materials:mats.map(m=>({name:m.name,map:m.map?.name,resolved:m.map?.userData.resolvedURL,color:m.color.getHexString()})),meshes,skinned}));
 assert.ok(mapped.some(n=>/hero_hulk01_S09_0[1-4]\.png/i.test(n)),'Original diffuse textures not bound');
 const bundle={mixer:new THREE.AnimationMixer(root),clips},driver=new HeavyMotionDriver();
 const selected:Record<string,string|null>={};
 for(const motion of ['idle','walk','run','punch','punch2','hit','defeat'] as HeavyMotion[]){
   assert.ok(driver.step(bundle,motion,.15,1,0));selected[motion]=driver.currentClip;
   assert.notEqual(driver.currentClip,null);
   root.updateMatrixWorld(true);
   root.traverse(o=>{assert.ok(o.matrixWorld.elements.every(Number.isFinite),'Non-finite pose matrix '+o.name);});
 }
 console.log('NATIVE HULK VERIFIED',JSON.stringify({meshes,skinned,materials:mats.length,mapped,clips:Object.values(clips).map(c=>({name:c.name,duration:c.duration,tracks:c.tracks.length})),selected}));
 driver.reset(bundle);
 const donorBytes=Uint8Array.from(readFileSync('public/models/hulk/motion-donor/motions.glb'));
 const gltf=await new GLTFLoader().parseAsync(donorBytes.buffer,'');
 const accepted:string[]=[],rejected:string[]=[];
 const inspect=(o:THREE.Object3D)=>{const rows:{name:string;key:string;bone:boolean}[]=[];o.traverse(n=>rows.push({name:n.name,key:importedBoneKey(n.name),bone:(n as THREE.Bone).isBone===true}));return rows;};
 console.log('HULK RIG COUNTS',JSON.stringify({source:inspect(gltf.scene).filter(x=>x.bone).length,target:inspect(root).filter(x=>x.bone).length}));
 for(const c of gltf.animations){
   const mapped=prepareRetargetSource(c,gltf.scene)(root,true);
   if(!mapped){rejected.push(c.name);continue;}
   const m=new THREE.AnimationMixer(root),bindings=mapped.tracks.map(t=>THREE.PropertyBinding.findNode(root,t.name.slice(0,-11)));
   if(bindings.some(b=>!b)){rejected.push(c.name);continue;}
   const before=bindings.map(b=>(b as THREE.Object3D).quaternion.clone());
   m.clipAction(mapped).play();m.update(mapped.duration*.4);root.updateMatrixWorld(true);
   const changed=bindings.some((b,i)=>before[i].angleTo((b as THREE.Object3D).quaternion)>.001);
   m.stopAllAction();if(changed)accepted.push(c.name);else rejected.push(c.name);
 }
 console.log('HULK SUPPLEMENTAL VERIFIED',JSON.stringify({clips:gltf.animations.length,accepted,rejected,bytes:donorBytes.length}));
 assert.equal(accepted.length,gltf.animations.length,'Supplemental Hulk motion rejection');
}finally{THREE.TextureLoader.prototype.load=original;}}
void verify().catch(e=>{console.error(e);process.exitCode=1;});
