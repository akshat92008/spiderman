import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {importedBoneKey,retargetUploadedClip,retargetUploadedToSuit,cacheImportedTargetPose,isUploadedClip} from './uploadedTraversal';

const names=['Hips','Spine','Head','LeftArm','LeftForeArm','LeftHand','LeftUpLeg','LeftLeg','LeftFoot','RightArm','RightForeArm','RightHand','RightUpLeg','RightLeg','RightFoot'];
const other=['pelvis','spine_01','Head','upperarm_l','lowerarm_l','hand_l','thigh_l','calf_l','foot_l','upperarm_r','lowerarm_r','hand_r','thigh_r','calf_r','foot_r'];
function rig(names:string[],offset=0){
  const root=new THREE.Group(),bones=names.map(n=>{const b=new THREE.Bone();b.name=n;b.rotation.z=offset;return b;});
  root.add(bones[0]);for(const b of bones.slice(1))bones[0].add(b);root.updateMatrixWorld(true);
  return {root,bones};
}
function motion(bones:THREE.Bone[]){
  const tracks=bones.map(b=>{const a=b.quaternion.clone(),z=a.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.3));return new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',[0,1],[...a.toArray(),...z.toArray()]);});
  return new THREE.AnimationClip('motion',1,[...tracks,new THREE.VectorKeyframeTrack(bones[0].name+'.position',[0,1],[0,0,0,100,10,10])]);
}
test('canonical names match imported Mixamo and UAL2 conventions',()=>{
  assert.equal(importedBoneKey('mixamorig:LeftForeArm'),'leftforearm');
  assert.equal(importedBoneKey('mixamorigHips'),'hips');
  assert.equal(importedBoneKey('spine_03'),'spine2');
  assert.equal(importedBoneKey('upperarm_r'),'rightarm');
  assert.equal(importedBoneKey('index_02_l'),'lefthandindex2');
});
test('rest-relative rotation preserves target bind pose and drops root translation',()=>{
  const a=rig(other,.2),b=rig(names,.5);
  const clip=retargetUploadedClip(motion(a.bones),a.root,b.root);
  assert.ok(clip);assert.equal(clip.tracks.length,names.length);
  assert.ok(isUploadedClip(clip));assert.ok(clip.tracks.every(t=>t.name.endsWith('.quaternion')));
  for(let i=0;i<b.bones.length;i++){
    const q=new THREE.Quaternion().fromArray(clip.tracks[i].values);
    assert.ok(q.angleTo(b.bones[i].quaternion)<.001);
  }
});
test('alternate suit is mapped directly from original donor using cached rest pose',()=>{
  const a=rig(other),b=rig(names,.3),c=rig(names,.8);cacheImportedTargetPose(c.root);
  const expected=c.bones[0].quaternion.clone();
  c.bones[0].rotation.x=1.2;
  const clip=retargetUploadedClip(motion(a.bones),a.root,b.root);assert.ok(clip);
  const suit=retargetUploadedToSuit(clip,c.root);assert.ok(suit);
  assert.ok(new THREE.Quaternion().fromArray(suit.tracks[0].values).angleTo(expected)<.001);
});
test('incomplete motion fails safely instead of overriding original gameplay actions',()=>{
  const a=rig(other),b=rig(names);
  assert.equal(retargetUploadedClip(motion(a.bones.slice(0,3)),a.root,b.root),null);
});

test('Biped and fire captain bone aliases resolve without weakening core completeness',()=>{
  assert.equal(importedBoneKey('Bip001 L Thigh'),'leftupleg');
  assert.equal(importedBoneKey('Bip01_R_Forearm'),'rightforearm');
  assert.equal(importedBoneKey('upperleg_l'),'leftupleg');
  assert.equal(importedBoneKey('lowerleg_r'),'rightleg');
});

test('optional hero pelvis motion preserves bounded height without horizontal drift',()=>{
 const a=rig(other),b=rig(names);
 a.bones[2].position.y=100;a.bones[8].position.y=-100;a.bones[14].position.y=-100;
 b.bones[2].position.y=1;b.bones[8].position.y=-1;b.bones[14].position.y=-1;
 const result=retargetUploadedClip(motion(a.bones),a.root,b.root,true);assert.ok(result);
 const track=result.tracks.find(t=>t.name==='Hips.position');assert.ok(track);
 assert.ok(Math.abs(track.values[4]-.1)<.001);assert.equal(track.values[3],0);assert.equal(track.values[5],0);
});

test('Blender Mixamo axis correction preserves upright poses on converted skins',()=>{
 const source=rig(names),target=rig(names.map(n=>'mixamorig'+n));
 target.root.rotation.x=Math.PI/2;
 target.bones[0].rotation.x=-Math.PI/2;
 const clip=motion(source.bones);
 const arm=clip.tracks.find(t=>t.name==='LeftArm.quaternion')!;
 const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),.4);
 arm.values.set(q.toArray(),4);
 const mapped=retargetUploadedClip(clip,source.root,target.root);
 assert.ok(mapped);
 const result=mapped.tracks.find(t=>t.name==='mixamorigLeftArm.quaternion')!;
 assert.ok(new THREE.Quaternion().fromArray(result.values,4).normalize().angleTo(q)<.001);
});
