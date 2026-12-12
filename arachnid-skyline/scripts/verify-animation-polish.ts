// Real donor FBX / runtime target skeleton compatibility checks, no WebGL.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import * as THREE from 'three';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {prepareRetargetSource,importedBoneKey} from '../lib/engine/uploadedTraversal';
(globalThis as any).window=globalThis;
const original=THREE.TextureLoader.prototype.load;
THREE.TextureLoader.prototype.load=function(url,onLoad){const t=new THREE.Texture<HTMLImageElement>();t.userData.url=url;onLoad?.(t);return t;};
function readFbx(file:string){const bytes=Uint8Array.from(readFileSync(file));return new FBXLoader().parse(bytes.buffer,'');}
function readGlbRig(file:string){
 const b=readFileSync(file),doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
 const joints=new Set<number>((doc.skins??[]).flatMap((s:any)=>s.joints??[]));
 const nodes:THREE.Object3D[]=(doc.nodes??[]).map((n:any,i:number)=>{
   const o=joints.has(i)?new THREE.Bone():new THREE.Group();o.name=THREE.PropertyBinding.sanitizeNodeName(n.name??'node_'+i);
   if(n.matrix)new THREE.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);
   else{o.position.fromArray(n.translation??[0,0,0]);o.quaternion.fromArray(n.rotation??[0,0,0,1]);o.scale.fromArray(n.scale??[1,1,1]);}return o;
 });
 for(const [i,n] of (doc.nodes??[]).entries())for(const child of n.children??[])nodes[i].add(nodes[child]);
 const group=new THREE.Group();for(const n of nodes)if(!n.parent)group.add(n);
 return group;
}
const root='public/models/',stage=root+'animation-polish/';
const specs:Record<string,{file:string;motions:string[]}>={
 spider:{file:'spiderman/animations/stand.fbx',motions:['walk','sprint','hit','jump','land']},
 gangster:{file:'gangster/gangster.fbx',motions:['cover','coverWalk','hit','melee']},
 tactical:{file:'enemies/tactical/rig.fbx',motions:['cover','coverWalk','hit','melee']},
 quilted:{file:'enemies/quilted/rig.fbx',motions:['cover','coverWalk','hit','melee']},
 doom:{file:'doom/drdoom.fbx',motions:['cast','area','block','run','hit','defeat']},
 rhino:{file:'rhino/rhino.fbx',motions:['run','jump','land','melee','hit','defeat']},
 vulture:{file:'vulture/vulture.fbx',motions:['run','melee','hit','defeat']},
 citizen1:{file:'npcs/citizen_1.glb',motions:['run']},citizen2:{file:'npcs/citizen_2.glb',motions:['run']},
 police:{file:'npcs/police_officer.glb',motions:['run']},fireCaptain:{file:'npcs/fire-captain.glb',motions:['run']}
};
const donors=new Map<string,ReturnType<typeof prepareRetargetSource>>();
const errors:string[]=[],results:any[]=[];
try{
 for(const motion of new Set(Object.values(specs).flatMap(s=>s.motions)))try{
   const donor=readFbx(stage+motion+'.fbx'),clip=donor.animations[0];
   if(!clip)throw Error('No animation clip');donors.set(motion,prepareRetargetSource(clip,donor));
 }catch(e){errors.push(motion+': '+String(e));}
 for(const [id,s] of Object.entries(specs)){
  try{
   const target=s.file.endsWith('.glb')?readGlbRig(root+s.file):readFbx(root+s.file);
   const bones:string[]=[];target.traverse(o=>{if(o instanceof THREE.Bone)bones.push(importedBoneKey(o.name));});
   const accepted:string[]=[],rejected:string[]=[];
   for(const motion of s.motions){
    const clip=donors.get(motion)?.(target,id==='doom');
    if(!clip){rejected.push(motion);continue;}
    const bindings=clip.tracks.map(t=>THREE.PropertyBinding.findNode(target,t.name.slice(0,-'.quaternion'.length)));
    if(bindings.some(b=>!b)){rejected.push(motion);continue;}
    const before=bindings.map(b=>(b as THREE.Object3D).quaternion.clone());
    const mixer=new THREE.AnimationMixer(target);mixer.clipAction(clip).play();mixer.update(clip.duration*.4);target.updateMatrixWorld(true);
    const moving=bindings.some((b,i)=>before[i].angleTo((b as THREE.Object3D).quaternion)>.001);
    let finite=true;target.traverse(o=>{if(!o.matrixWorld.elements.every(Number.isFinite))finite=false;});
    mixer.stopAllAction();if(finite&&moving)accepted.push(motion);else rejected.push(motion);
   }
   results.push({id,bones:bones.length,accepted,rejected,coreNames:bones.slice(0,45)});
  }catch(e){results.push({id,error:String(e)});}
 }
 const report={donorsParsed:donors.size,errors,results,notes:'Resolved track bindings, nonzero pose changes and finite skeleton matrices only; GLB targets reconstructed from raw joint nodes, not browser rendering. Rejections must keep safe fallbacks.'};
 mkdirSync('asset-verification',{recursive:true});writeFileSync('asset-verification/animation-polish.json',JSON.stringify(report,null,2));
 console.log('ANIMATION POLISH REPORT',JSON.stringify(report));
 if(!donors.size||!results.some(r=>r.accepted?.length))process.exitCode=1;
}finally{THREE.TextureLoader.prototype.load=original;}
