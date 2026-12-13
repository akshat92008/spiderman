import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {civilianMotion} from './civilianMotion';
import {importedBoneKey} from './uploadedTraversal';

type Joint={name?:string;translation?:number[];rotation?:number[];scale?:number[];matrix?:number[];children?:number[]};
// Use the shipped skeleton hierarchies without decoding textures or a WebGL context.
function skeleton(path:string){
  const data=readFileSync('public/models/'+path+'.glb');
  const gltf=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
  const nodes:Joint[]=gltf.nodes;
  const joints=new Set(gltf.skins.flatMap((s:{joints:number[]})=>s.joints));
  const names=new Map<string,T.Object3D>();
  const bones=nodes.map((n,i)=>{
    const b=joints.has(i)?new T.Bone():new T.Group();
    b.name=T.PropertyBinding.sanitizeNodeName(n.name??'');
    if(n.matrix)b.applyMatrix4(new T.Matrix4().fromArray(n.matrix));
    if(n.translation)b.position.fromArray(n.translation);
    if(n.scale)b.scale.fromArray(n.scale);
    if(n.rotation)b.quaternion.fromArray(n.rotation);
    if(joints.has(i))names.set(importedBoneKey(b.name),b);
    return b;
  });
  nodes.forEach((n,i)=>n.children?.forEach(j=>bones[i].add(bones[j])));
  const group=new T.Group();
  for(const i of gltf.scenes[gltf.scene??0].nodes)group.add(bones[i]);
  return {group,point:(key:string)=>names.get(key)!.getWorldPosition(new T.Vector3())};
}

for(const id of ['npcs/police_officer','npcs/citizen_1','npcs/citizen_2','npcs/fire-captain',
  'runtime/business-man','runtime/talking-man','runtime/female-officer']){
  test(id+' remains upright and advances opposite arm and leg over a full stride',()=>{
    const {group,point}=skeleton(id);
    const actions=civilianMotion(group);
    const mixer=new T.AnimationMixer(group);
    for(const clip of Object.values(actions)){
      assert.ok(clip.validate());
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      let low=Infinity,high=-Infinity;
      for(let i=0;i<24;i++){
        mixer.update(clip.duration/24);
        const head=point('head'),hips=point('hips');
        assert.ok(head.y>hips.y&&Math.abs(head.x-hips.x)<(head.y-hips.y)*.25,'lateral tilt');
        const feet=point('leftfoot').z-point('rightfoot').z;
        high=Math.max(high,feet);low=Math.min(low,feet);
        if(clip===actions.walkClip&&Math.abs(feet)>(head.y-hips.y)*.5){
          assert.ok(feet*(point('lefthand').z-point('righthand').z)<0,'arm opposition');
        }
      }
      if(clip===actions.walkClip||clip===actions.runClip)assert.ok(low<0&&high>0);
    }
  });
}
