import * as THREE from 'three';
import {importedBoneKey} from './uploadedTraversal';

// The supplied suit-up action includes a one-frame export before the full take.
// Prefer the longest usable skeletal take, never a camera or visibility sample.
export function armorTakes(clips:THREE.AnimationClip[]){
  return clips.filter(c=>c.duration>=.25 && Number.isFinite(c.duration)
    && c.tracks.some(t=>t.name.endsWith('.quaternion')&&t.times.length>2))
    .sort((a,b)=>b.duration-a.duration || b.tracks.length-a.tracks.length);
}

// Bake rotations once on the actual standing donor before skin transfer.
// Targets are in donor space (+Z forward). Solve the proximal joint first,
// then compensate the elbow and knee for the parent's rotation.
export function buildArmorMotion(root:THREE.Group,heavy:boolean){
  const bones=new Map<string,THREE.Bone>();
  root.traverse(o=>{if(o instanceof THREE.Bone)bones.set(importedBoneKey(o.name),o);});
  const rest=new Map([...bones].map(([name,b])=>[name,b.quaternion.clone()]));
  const reset=()=>{for(const [name,b] of bones)b.quaternion.copy(rest.get(name)!);root.updateMatrixWorld(true);};
  const clips:Record<string,THREE.AnimationClip>={};
  const spread=heavy?.48:.29;
  for(const [key,duration] of [['hover',2.4],['flight',1.6],['cast',.36],['takeoff',.48]] as const){
    const times:number[]=[],samples=new Map<string,number[]>();
    for(let i=0;i<=24;i++){
      reset();
      const t=i/24,w=Math.sin(t*Math.PI*2),glide=key==='flight';
      times.push(t*duration);
      const aim=(name:string,tip:string,x:number,y:number,z:number)=>{
        const b=bones.get(name),end=bones.get(tip);
        if(!b||!end||!b.parent)return;
        const inv=b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        const axis=end.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(inv);
        const goal=new THREE.Vector3(x,y,z).normalize().applyQuaternion(inv);
        b.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis,goal)).normalize();
        b.updateMatrixWorld(true);
      };
      for(const side of ['left','right']){
        const sign=side==='left'?1:-1;
        const fire=key==='cast'&&side==='right'?Math.sin(Math.PI*Math.min(1,t*2.7)*.5)*(1-Math.max(0,t-.72)/.28):0;
        const lift=key==='takeoff'?Math.sin(Math.PI*t):0;
        const reach=glide&&side==='left'?1:0;
        aim(side+'arm',side+'forearm',sign*(spread+.05*w+.3*lift),-1+fire*.94+reach*1.84,-.26+fire*1.26+reach*.8);
        aim(side+'forearm',side+'hand',sign*.15,-1+fire+reach*1.96,.14+fire*.86+reach*.16);
        aim(side+'upleg',side+'leg',sign*.13,-1,(glide?.08:.31)+.06*w*sign+.35*lift);
        aim(side+'leg',side+'foot',sign*.03,-1,(glide?-.14:-.4)+.04*w-.42*lift);
      }
      const neck=bones.get('neck');
      if(neck)neck.rotateX(glide?-.56:-.05+.03*w);
      for(const [name,b] of bones){
        if(!/^(?:neck|(?:left|right)(?:arm|forearm|upleg|leg))$/.test(name))continue;
        const values=samples.get(b.name)??[];
        const q=b.quaternion;
        if(values.length&&q.dot(new THREE.Quaternion().fromArray(values,values.length-4))<0)values.push(-q.x,-q.y,-q.z,-q.w);
        else values.push(...q.toArray());
        samples.set(b.name,values);
      }
    }
    if(samples.size>=8)clips[key]=new THREE.AnimationClip(key,duration,[...samples].map(([bone,values])=>new THREE.QuaternionKeyframeTrack(bone+'.quaternion',times,values)));
  }
  reset();
  return clips;
}
