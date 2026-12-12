import * as THREE from 'three';

// Rest-relative retargeting for the optional user-supplied animation library.
// Existing hero meshes, materials, physics and root translation stay authoritative.
type Rest = { name:string; local:THREE.Quaternion; world:THREE.Quaternion };
type Rig = Map<string,Rest>;
const targetCache=new WeakMap<THREE.Object3D,Rig>();
const imported=new WeakMap<THREE.AnimationClip,{clip:THREE.AnimationClip; source:Rig}>();
const CORE=['hips','spine','head',...['left','right'].flatMap(s=>['arm','forearm','hand','upleg','leg','foot'].map(p=>s+p))];
export function importedBoneKey(name:string):string {
  const raw=name.split(/::|:|\|/).pop()!.replace(/^mixamorig\d*/i,'').replace(/^bip0*1[ _]*/i,'');
  const n=raw.replace(/[^a-z0-9]/gi,'').toLowerCase();
  const aliases:Record<string,string>={pelvis:'hips',spine01:'spine',spine02:'spine1',spine03:'spine2',neck01:'neck',chest:'spine1'};
  if(aliases[n])return aliases[n];
  for(const [side,s] of [['left','l'],['right','r']]){
    const parts:Record<string,string[]>={shoulder:['clavicle','shoulder'],arm:['upperarm','arm'],forearm:['lowerarm','forearm'],hand:['hand'],upleg:['thigh','upperleg','upleg'],leg:['calf','shin','lowerleg','leg'],foot:['foot'],toebase:['ball','toe','toe0']};
    for(const [part,variants] of Object.entries(parts))if(variants.some(v=>n===v+s||n===s+v))return side+part;
    const finger=n.match(new RegExp('^(index|middle|pinky|ring|thumb)0([123])'+s+'$'));
    if(finger)return side+'hand'+finger[1]+finger[2];
  }
  return n;
}
function snapshot(root:THREE.Object3D):Rig {
  root.updateWorldMatrix(true,true);
  const rig:Rig=new Map(),duplicates=new Set<string>();
  // Use skeleton-parent coordinates, excluding outer model/world normalization.
  let hips:THREE.Object3D|undefined;
  root.traverse(o=>{if((o as THREE.Bone).isBone&&importedBoneKey(o.name)==='hips'&&!hips)hips=o;});
  if(!hips)return rig;
  const anchor=(hips as THREE.Object3D).parent;
  const inverse=anchor?anchor.getWorldQuaternion(new THREE.Quaternion()).invert():new THREE.Quaternion();
  root.traverse(o=>{
    if(!(o as THREE.Bone).isBone)return;
    const key=importedBoneKey(o.name);if(!key)return;
    if(rig.has(key)){duplicates.add(key);return;}
    rig.set(key,{name:o.name,local:o.quaternion.clone().normalize(),world:inverse.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion())).normalize()});
  });
  for(const key of duplicates)rig.delete(key);
  return rig;
}
export function cacheImportedTargetPose(root:THREE.Object3D):void {if(!targetCache.has(root))targetCache.set(root,snapshot(root));}
function convert(clip:THREE.AnimationClip,source:Rig,target:Rig):THREE.AnimationClip|null {
  if(!Number.isFinite(clip.duration)||clip.duration<=0||!CORE.every(k=>source.has(k)&&target.has(k)))return null;
  const tracks:THREE.QuaternionKeyframeTrack[]=[],used=new Set<string>();
  for(const t of clip.tracks){
    if(!t.name.endsWith('.quaternion')||t.getValueSize()!==4||t.times.length<1)continue;
    const key=importedBoneKey(t.name.slice(0,-11)),s=source.get(key),d=target.get(key);
    if(!s||!d||used.has(key))continue;
    const values=new Float32Array(t.values.length),q=new THREE.Quaternion(),previous=new THREE.Quaternion();
    const left=d.local.clone().multiply(d.world.clone().invert()).multiply(s.world).multiply(s.local.clone().invert());
    const right=s.world.clone().invert().multiply(d.world);
    let valid=true;
    for(let i=0;i<t.times.length;i++){
      if(!Number.isFinite(t.times[i])||(i&&t.times[i]<=t.times[i-1])){valid=false;break;}
      q.fromArray(t.values,i*4);
      if(!Number.isFinite(q.lengthSq())||q.lengthSq()<1e-8){valid=false;break;}
      q.premultiply(left).multiply(right).normalize();
      if(i&&previous.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);
      q.toArray(values,i*4);previous.copy(q);
    }
    if(!valid)continue;
    used.add(key);tracks.push(new THREE.QuaternionKeyframeTrack(d.name+'.quaternion',Array.from(t.times),Array.from(values)));
  }
  // Partial arm-only or malformed animations must never replace existing actions.
  if(!CORE.every(k=>used.has(k)))return null;
  const result=new THREE.AnimationClip(clip.name,clip.duration,tracks);
  imported.set(result,{clip,source});return result;
}
export function retargetUploadedClip(clip:THREE.AnimationClip,sourceRoot:THREE.Object3D,target:THREE.Object3D):THREE.AnimationClip|null {
  cacheImportedTargetPose(target);return convert(clip,snapshot(sourceRoot),targetCache.get(target)!);
}
// Some imported villains have independent duplicate bone names per skinned mesh.
// Use unique UUID bindings only for a non-cloned boss instance, and require all
// body-bearing skeletons to pass. This avoids animating just the first duplicate.
const multiCache=new WeakMap<THREE.Object3D,Rig[]>();
function skinRigs(root:THREE.Object3D):Rig[]{
 const cached=multiCache.get(root);if(cached)return cached;
 root.updateWorldMatrix(true,true);
 const rigs:Rig[]=[],seen=new Set<string>();
 root.traverse(o=>{
   if(!(o as THREE.SkinnedMesh).isSkinnedMesh)return;
   const mesh=o as THREE.SkinnedMesh,bones=mesh.skeleton.bones;
   const hips=bones.filter(b=>importedBoneKey(b.name)==='hips');
   if(hips.length!==1)return;
   const anchor=hips[0].parent,inv=anchor?anchor.getWorldQuaternion(new THREE.Quaternion()).invert():new THREE.Quaternion();
   const rig:Rig=new Map(),dupes=new Set<string>();
   for(const b of bones){
     const key=importedBoneKey(b.name);if(!key)continue;
     if(rig.has(key)){dupes.add(key);continue;}
     rig.set(key,{name:b.uuid,local:b.quaternion.clone().normalize(),world:inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())).normalize()});
   }
   for(const k of dupes)rig.delete(k);
   const identity=[...rig.values()].map(x=>x.name).sort().join(',');
   if(!seen.has(identity)){seen.add(identity);rigs.push(rig);}
 });
 multiCache.set(root,rigs);return rigs;
}
export function prepareRetargetSource(clip:THREE.AnimationClip,root:THREE.Object3D){
  const source=snapshot(root);
  return (target:THREE.Object3D,allowMultiSkin=false)=>{
    cacheImportedTargetPose(target);
    const direct=convert(clip,source,targetCache.get(target)!);if(direct||!allowMultiSkin)return direct;
    const rigs=skinRigs(target);if(!rigs.length)return null;
    const converted=rigs.map(r=>convert(clip,source,r));
    if(converted.some(c=>!c))return null;
    const tracks=new Map<string,THREE.KeyframeTrack>();
    for(const c of converted)for(const t of c!.tracks)tracks.set(t.name,t);
    return new THREE.AnimationClip(clip.name,clip.duration,[...tracks.values()]);
  };
}
export function isUploadedClip(clip:THREE.AnimationClip):boolean{return imported.has(clip);}
export function retargetUploadedToSuit(clip:THREE.AnimationClip,target:THREE.Object3D):THREE.AnimationClip|null {
  const data=imported.get(clip);if(!data)return null;
  cacheImportedTargetPose(target);return convert(data.clip,data.source,targetCache.get(target)!);
}

export const UPLOADED_FBX:readonly [string,string][]=[
  ['importedSwingA','web-swing.fbx'],['importedSwingB','swing-alternate.fbx'],
  ['importedRoll','run-to-roll.fbx'],['importedSwingLand','swing-to-land.fbx'],
  ['importedLowCrawl','low-crawl.fbx']
];
export const UPLOADED_UAL2:Readonly<Record<string,string>>={
  ClimbUp_1m:'importedVault', Hit_Knockback:'importedHit', NinjaJump_Start:'importedJump',
  NinjaJump_Idle_Loop:'importedAir', NinjaJump_Land:'importedLand',
  Slide_Start:'importedSlideStart', Slide_Loop:'importedSlide', Slide_Exit:'importedSlideExit',
  Melee_Hook:'importedHook', Melee_Hook_Rec:'importedHookRecovery'
};
