import * as THREE from 'three';

// Rest-relative retargeting for the optional user-supplied animation library.
// Existing hero meshes, materials, physics and root translation stay authoritative.
type Rest = { point?:THREE.Vector3; name:string; local:THREE.Quaternion; world:THREE.Quaternion; position?:THREE.Vector3; up?:THREE.Vector3; height?:number };
type Rig = Map<string,Rest>;
const spiderTargets=new WeakSet<Rig>();
export function markSpiderRig(root:THREE.Object3D){
  cacheImportedTargetPose(root);
  spiderTargets.add(targetCache.get(root)!);
}
const targetCache=new WeakMap<THREE.Object3D,Rig>();
const imported=new WeakMap<THREE.AnimationClip,{clip:THREE.AnimationClip; source:Rig; pelvis:boolean}>();
const CORE=['hips','spine','head',...['left','right'].flatMap(s=>['arm','forearm','hand','upleg','leg','foot'].map(p=>s+p))];
export function importedBoneKey(name:string):string {
  let original=name.split(/::|:|\|/).pop()!;
  // Sketchfab GLBs append exporter indices to Mixamo, Biped, and UE bone names. Preserve semantic digits, e.g. spine_01.
  if(/^mixamorig/i.test(original)||/^bip0*1[ _]/i.test(original)||/^(?:pelvis|root|head|neck(?:_\d+)?|spine_\d+|(?:clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_[lr])_0\d+$/i.test(original))original=original.replace(/_0\d+$/,'');
  const raw=original.replace(/^mixamorig\d*/i,'').replace(/^bip0*1[ _]*/i,'');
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
function snapshot(root:THREE.Object3D,donor=false):Rig {
  root.updateWorldMatrix(true,true);
  const rig:Rig=new Map(),duplicates=new Set<string>();
  // Use skeleton-parent coordinates, excluding outer model/world normalization.
  let hips:THREE.Object3D|undefined;
  root.traverse(o=>{if((o as THREE.Bone).isBone&&importedBoneKey(o.name)==='hips'&&!hips)hips=o;});
  if(!hips)return rig;
  const anchor=(hips as THREE.Object3D).parent;
  const inverse=anchor?anchor.getWorldQuaternion(new THREE.Quaternion()).invert():new THREE.Quaternion();
  // Blender preserves an FBX axis correction above the exported Mixamo hips.
  // Compare rotations in the same rest frame as the original Y-up skeleton.
  const pelvis=hips as THREE.Object3D;
  // Bip001 is an animated COM with exporter axis corrections. Its local
  // frame is not the Y-up humanoid frame used by the Mixamo master.
  const basis=/^Bip001_Pelvis_/i.test(pelvis.name)&&anchor?.parent
    ?root.getWorldQuaternion(new THREE.Quaternion()).invert()
    :/^mixamorig/i.test(pelvis.name)&&Math.abs(Math.abs(pelvis.quaternion.x)-Math.SQRT1_2)<.001
    ?pelvis.getWorldQuaternion(new THREE.Quaternion()).invert():inverse;
  root.traverse(o=>{
    if(!(o as THREE.Bone).isBone)return;
    const key=importedBoneKey(o.name);if(!key)return;
    // The uploaded web-swing FBX inserts same-name identity children for
    // separate mesh bindings. Only collapse these on the source side.
    // Independent skeletons or transformed duplicates remain ambiguous.
    if(donor && o.parent && (o.parent as THREE.Bone).isBone && o.name===o.parent.name &&
       o.position.lengthSq()<1e-10 && Math.abs(Math.abs(o.quaternion.w)-1)<1e-6 &&
       Math.max(Math.abs(o.scale.x-1),Math.abs(o.scale.y-1),Math.abs(o.scale.z-1))<1e-6)return;
    if(rig.has(key)){duplicates.add(key);return;}
    rig.set(key,{point:o.getWorldPosition(new THREE.Vector3()).applyQuaternion(basis),name:o.name,local:o.quaternion.clone().normalize(),world:basis.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion())).normalize()});
  });
  for(const key of duplicates)rig.delete(key);
  const h=rig.get('hips');
  if(h&&anchor){
    const center=anchor.worldToLocal((hips as THREE.Object3D).getWorldPosition(new THREE.Vector3()));
    let top=0,bottom=0;const up=new THREE.Vector3(0,1,0).applyQuaternion(inverse);
    root.traverse(o=>{if(!(o as THREE.Bone).isBone)return;const key=importedBoneKey(o.name);if(key==='head'||key==='leftfoot'||key==='rightfoot'){const y=anchor.worldToLocal(o.getWorldPosition(new THREE.Vector3())).sub(center).dot(up);top=Math.max(top,y);bottom=Math.min(bottom,y);}});
    h.position=(hips as THREE.Object3D).position.clone();h.up=up;h.height=top-bottom;
  }
  return rig;
}
export function cacheImportedTargetPose(root:THREE.Object3D):void {if(!targetCache.has(root))targetCache.set(root,snapshot(root));}
export function inspectBipedRig(root:THREE.Object3D):{complete:boolean;missing:string[]} {
  const rig=snapshot(root),missing=CORE.filter(key=>!rig.has(key));
  return {complete:missing.length===0,missing};
}
// Match the donor's upper and lower limb directions in a shared reference
// frame. Cancel the parent's adjustment at the next joint to preserve the
// authored wrist and ankle rotations instead of adding the bend twice.
function limbFrames(source:Rig,target:Rig){
  const adjustments=new Map<string,THREE.Quaternion>();
  const parents=new Map<string,string>();
  if(spiderTargets.has(target)&&source!==target){
    for(const side of ['left','right']){
      for(const chain of [['arm','forearm','hand'],['upleg','leg','foot']]){
        for(let i=0;i<2;i++){
          const a=side+chain[i],b=side+chain[i+1];
          const from=target.get(a)?.point,to=target.get(b)?.point;
          const start=source.get(a)?.point,end=source.get(b)?.point;
          if(!from||!to||!start||!end)continue;
          const dest=to.clone().sub(from),src=end.clone().sub(start);
          if(dest.lengthSq()<1e-12||src.lengthSq()<1e-12)continue;
          dest.normalize();src.normalize();
          if(dest.dot(src)<.3)continue;
          adjustments.set(a,new THREE.Quaternion().setFromUnitVectors(dest,src));
          parents.set(b,a);
        }
      }
    }
  }
  return {adjustments,parents};
}
function convert(clip:THREE.AnimationClip,source:Rig,target:Rig,pelvis=false):THREE.AnimationClip|null {
  if(!Number.isFinite(clip.duration)||clip.duration<=0||!CORE.every(k=>source.has(k)&&target.has(k)))return null;
  const tracks:THREE.KeyframeTrack[]=[],used=new Set<string>();
  const {adjustments,parents}=limbFrames(source,target);
  for(const t of clip.tracks){
    if(!t.name.endsWith('.quaternion')||t.getValueSize()!==4||t.times.length<1)continue;
    const key=importedBoneKey(t.name.slice(0,-11)),s=source.get(key),d=target.get(key);
    if(!s||!d||used.has(key))continue;
    const values=new Float32Array(t.values.length),q=new THREE.Quaternion(),previous=new THREE.Quaternion();
    const left=d.local.clone().multiply(d.world.clone().invert());
    const parent=adjustments.get(parents.get(key)??'');
    if(parent)left.multiply(parent.clone().invert());
    left.multiply(s.world).multiply(s.local.clone().invert());
    const right=s.world.clone().invert(),axis=adjustments.get(key);
    if(axis)right.multiply(axis);
    right.multiply(d.world);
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
  // Preserve only bounded vertical pelvis expression, never world locomotion.
  // Normalize in each skeleton parent's units, including cm-to-m donor changes.
  const sh=source.get('hips')!,dh=target.get('hips')!;
  const pos=pelvis&&clip.tracks.find(t=>t.name.endsWith('.position')&&importedBoneKey(t.name.slice(0,-9))==='hips'&&t.getValueSize()===3);
  if(pos&&pos.times.length>1&&sh.up&&dh.up&&dh.position&&(sh.height??0)>1e-5&&(dh.height??0)>1e-5){
    const a=new THREE.Vector3().fromArray(pos.values,0),values:number[]=[];
    const ratio=dh.height!/sh.height!,limit=dh.height!*.12;
    for(let i=0;i<pos.times.length;i++){
      const dy=new THREE.Vector3().fromArray(pos.values,i*3).sub(a).dot(sh.up)*ratio;
      const offset=Number.isFinite(dy)?THREE.MathUtils.clamp(dy,-limit,limit):0;
      values.push(...dh.position.clone().addScaledVector(dh.up,offset).toArray());
    }
    tracks.push(new THREE.VectorKeyframeTrack(dh.name+'.position',Array.from(pos.times),values));
  }else if(pelvis&&dh.position){
    tracks.push(new THREE.VectorKeyframeTrack(dh.name+'.position',[0,clip.duration],[...dh.position.toArray(),...dh.position.toArray()]));
  }
  const result=new THREE.AnimationClip(clip.name,clip.duration,tracks);
  imported.set(result,{clip,source,pelvis});return result;
}
// Reflect the Mixamo source before conversion, so Biped and other targets
// do not need symmetric local joint axes or matching exporter bone names.
export function mirrorSwingSource(clip:THREE.AnimationClip,root:THREE.Object3D,target:THREE.Object3D){
  const source=snapshot(root,true),mirrored:Rig=new Map();
  const swap=(key:string)=>key.replace(/^(left|right)/,side=>side==='left'?'right':'left');
  const reflect=(q:THREE.Quaternion)=>new THREE.Quaternion(q.x,-q.y,-q.z,q.w);
  for(const [key,bone] of source){
    const other=source.get(swap(key));
    if(!other)continue;
    const point=bone.point?.clone();if(point)point.x*=-1;
    mirrored.set(swap(key),{...bone,name:other.name,point,local:reflect(bone.local),world:reflect(bone.world)});
  }
  const tracks:THREE.KeyframeTrack[]=[];
  for(const t of clip.tracks){
    if(!t.name.endsWith('.quaternion')||t.getValueSize()!==4)continue;
    const bone=mirrored.get(swap(importedBoneKey(t.name.slice(0,-11))));
    if(!bone)continue;
    const copy=t.clone();copy.name=bone.name+'.quaternion';
    for(let i=0;i<copy.values.length;i+=4){copy.values[i+1]*=-1;copy.values[i+2]*=-1;}
    tracks.push(copy);
  }
  cacheImportedTargetPose(target);
  return convert(new THREE.AnimationClip('leftGrip',clip.duration,tracks),mirrored,targetCache.get(target)!,true);
}
export function retargetUploadedClip(clip:THREE.AnimationClip,sourceRoot:THREE.Object3D,target:THREE.Object3D,pelvis=false):THREE.AnimationClip|null {
  cacheImportedTargetPose(target);return convert(clip,snapshot(sourceRoot,true),targetCache.get(target)!,pelvis);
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
  const source=snapshot(root,true);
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
  cacheImportedTargetPose(target);return convert(data.clip,data.source,targetCache.get(target)!,data.pelvis);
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

// Native actions keep the exported pose. For incoming motion measure limb
// axes in bind space, relative to the live animated parent of the pelvis.
export function inheritTraversalPose(scene:THREE.Group,wrapper:THREE.Group){
  const pose=targetCache.get(scene);
  if(pose)targetCache.set(wrapper,pose);
}
export function cacheBipedTraversalPose(scene:THREE.Group){
  const skins:THREE.SkinnedMesh[]=[];
  scene.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skins.push(o);});
  const skeleton=skins.find(s=>s.skeleton.bones.some(b=>importedBoneKey(b.name)==='hips'))?.skeleton;
  if(!skeleton)return;
  const initial=snapshot(scene),saved=skeleton.bones.map(b=>[b,b.position.clone(),b.quaternion.clone(),b.scale.clone()] as const);
  const hip=skeleton.bones.find(b=>importedBoneKey(b.name)==='hips')!;
  const parent=hip.parent!.getWorldQuaternion(new THREE.Quaternion());
  const root=scene.getWorldQuaternion(new THREE.Quaternion());
  try{
    skeleton.pose();
    const bind=snapshot(scene),pelvis=bind.get('hips'),live=initial.get('hips');
    if(!pelvis||!live)return;
    pelvis.local=parent.invert().multiply(root).multiply(pelvis.world).normalize();
    pelvis.position=live.position;
    pelvis.up=live.up;
    pelvis.height=live.height;
    targetCache.set(scene,bind);
  }finally{
    for(const [b,p,q,s] of saved){b.position.copy(p);b.quaternion.copy(q);b.scale.copy(s);}
    scene.updateMatrixWorld(true);
  }
}
