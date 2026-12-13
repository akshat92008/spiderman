import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {armorGeometry} from "./suitSkinTransfer";
import {armorTakes,buildArmorMotion} from './armorMotion';
import {resolveHeavyClip} from '../game/heavyHeroMotion';
import {unpackMotion,type TraversalData} from './packedTraversal';
import {readFileSync} from 'node:fs';

test('armor playback rejects placeholder takes and prefers exact action slots',()=>{
  const take=(duration:number)=>new T.AnimationClip('suit',duration,[
    new T.QuaternionKeyframeTrack('Hips.quaternion',[0,duration/2,duration],[0,0,0,1,0,0,0,1,0,0,0,1])
  ]);
  assert.deepEqual(armorTakes([take(.03),take(5.33)]).map(c=>c.duration),[5.33]);
  assert.equal(resolveHeavyClip(['Smashing','heavy'],'heavy'),'heavy');
});
test('armor bake restores the bind pose and closes both flight loops',()=>{
  const root=new T.Group();
  for(const side of ['Left','Right'])for(const parts of [['Arm','ForeArm','Hand'],['UpLeg','Leg','Foot']]){
    let parent:T.Object3D=root;
    for(const part of parts){
      const bone=new T.Bone();bone.name=side+part;bone.position.y=-1;
      parent.add(bone);parent=bone;
    }
  }
  const clips=buildArmorMotion(root,false);
  root.traverse(b=>assert.equal(b.quaternion.w,1));
  for(const key of ['hover','flight','cast','takeoff']){
    assert.equal(clips[key].tracks.length,8);
    for(const track of clips[key].tracks){
      assert.ok(track.values.every(Number.isFinite));
      if(key==='hover'||key==='flight')assert.ok(new T.Quaternion().fromArray(track.values).angleTo(new T.Quaternion().fromArray(track.values,track.values.length-4))<.001);
    }
  }
});
test('compact traversal sources have unique, usable skeletons and keyed motion',()=>{
  const data:TraversalData=JSON.parse(readFileSync('public/models/spiderman/user-traversal/motion.json','utf8'));
  for(const key of ['web-swing','swing-alternate','run-to-roll','swing-to-land','low-crawl']){
    const {root,clip}=unpackMotion(data[key],key);
    assert.ok(clip.duration>.3&&clip.validate());
    const bones=new Set<string>();
    root.traverse(o=>{if(o instanceof T.Bone)bones.add(o.name);});
    assert.equal(bones.size,Object.keys(data[key].bones).length);
    assert.ok(clip.tracks.filter(t=>bones.has(t.name.split('.')[0])).length>=15);
  }
});

test('packed Hulkbuster vertices survive metre-scale transforms without clamping',()=>{
  const source=new T.BufferGeometry();
  source.setAttribute('position',new T.Int16BufferAttribute([0,32767,0],3,true));
  const result=armorGeometry(source).scale(1,2.95,1);
  assert.ok(Math.abs(result.attributes.position.getY(0)-2.95)<1e-5);
  assert.equal(source.attributes.position.getY(0),1);
});
