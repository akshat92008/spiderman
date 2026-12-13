import * as THREE from 'three';
type RestBone=[string,number[],number[],number[]];
type Packed={bones:Record<string,RestBone>;duration:number;tracks:THREE.AnimationClipJSON['tracks']};
export type TraversalData=Record<string,Packed>;

export function unpackMotion(data:Packed,name:string){
  const root=new THREE.Group(),nodes=new Map<string,THREE.Bone>();
  for(const [key,[,position,rotation,scale]] of Object.entries(data.bones)){
    const bone=new THREE.Bone();
    bone.name=key;bone.position.fromArray(position);bone.quaternion.fromArray(rotation).normalize();bone.scale.fromArray(scale);
    nodes.set(key,bone);
  }
  for(const [key,[parent]] of Object.entries(data.bones)){
    (nodes.get(parent)??root).add(nodes.get(key)!);
  }
  const clip=THREE.AnimationClip.parse({name,tracks:data.tracks,duration:data.duration,uuid:THREE.MathUtils.generateUUID(),blendMode:THREE.NormalAnimationBlendMode});
  return {root,clip};
}
