import * as THREE from 'three';
const LOOP_KEYS=new Set(['importedSwingA','importedSwingB','importedAir','hanging']);
const cache=new WeakMap<THREE.AnimationClip,THREE.AnimationClip>();
/** Close non-cyclic traversal donors without changing combat, source tracks or root motion. */
export function seamlessTraversalClip(key:string,clip:THREE.AnimationClip):THREE.AnimationClip{
 if(!LOOP_KEYS.has(key)||!Number.isFinite(clip.duration)||clip.duration<.32)return clip;
 const previous=cache.get(clip);if(previous)return previous;
 const duration=clip.duration,tail=Math.min(.30,duration*.16),start=duration-tail;
 const tracks=clip.tracks.map(track=>{
  const n=track.getValueSize(),quat=track.name.endsWith('.quaternion')&&n===4;
  if((!quat&&!(track.name.endsWith('.position')&&n===3))||track.times.length<2)return track.clone();
  const first=Array.from(track.values.slice(0,n)),last=Array.from(track.values.slice(-n));
  if(quat){
   const q0=new THREE.Quaternion().fromArray(first).normalize(),q1=new THREE.Quaternion().fromArray(last).normalize();
   if(q0.angleTo(q1)<.012)return track.clone();
  }else if(Math.hypot(...first.map((v,i)=>v-last[i]))<1e-5)return track.clone();
  const sample=(t:number)=>{
   let hi=0;while(hi<track.times.length-1&&track.times[hi]<t)hi++;
   const lo=Math.max(0,hi-1),dt=track.times[hi]-track.times[lo],f=dt>0?THREE.MathUtils.clamp((t-track.times[lo])/dt,0,1):0;
   const av=Array.from(track.values.slice(lo*n,(lo+1)*n)),bv=Array.from(track.values.slice(hi*n,(hi+1)*n));
   return quat?new THREE.Quaternion().fromArray(av).normalize().slerp(new THREE.Quaternion().fromArray(bv).normalize(),f).toArray():av.map((v,i)=>THREE.MathUtils.lerp(v,bv[i],f));
  };
  const times:number[]=[],values:number[]=[];
  for(let i=0;i<track.times.length;i++)if(track.times[i]<start){times.push(track.times[i]);values.push(...Array.from(track.values.slice(i*n,(i+1)*n)));}
  // A smoothstep envelope keeps the original performance until the final short seam.
  for(let i=0;i<=8;i++){
   const f=i/8,t=start+tail*f,w=f*f*(3-2*f),v=sample(t);
   times.push(t);
   values.push(...(quat?new THREE.Quaternion().fromArray(v).slerp(new THREE.Quaternion().fromArray(first).normalize(),w).normalize().toArray():v.map((x,j)=>THREE.MathUtils.lerp(x,first[j],w))));
  }
  return quat?new THREE.QuaternionKeyframeTrack(track.name,times,values):new THREE.VectorKeyframeTrack(track.name,times,values);
 });
 const result=new THREE.AnimationClip(clip.name,duration,tracks,clip.blendMode);
 cache.set(clip,result);return result;
}
