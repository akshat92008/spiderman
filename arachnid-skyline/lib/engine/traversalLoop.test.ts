import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {seamlessTraversalClip} from './traversalLoop';
test('swing loops close rotation and pelvis seams without modifying source or combat',()=>{
 const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),1.2);
 const source=new THREE.AnimationClip('swing',2,[new THREE.QuaternionKeyframeTrack('Hips.quaternion',[0,1,2],[0,0,0,1,...q.toArray(),...q.toArray()]),new THREE.VectorKeyframeTrack('Hips.position',[0,1,2],[0,0,0,0,.12,0,0,.2,0])]);
 const smooth=seamlessTraversalClip('importedSwingA',source);
 assert.notEqual(smooth,source);assert.equal(smooth.duration,source.duration);
 const rot=smooth.tracks[0],pos=smooth.tracks[1];
 assert.ok(new THREE.Quaternion().fromArray(rot.values,rot.values.length-4).angleTo(new THREE.Quaternion().fromArray(rot.values))<.001);
 assert.deepEqual(Array.from(pos.values.slice(-3)),Array.from(pos.values.slice(0,3)));
 assert.ok(Math.abs(source.tracks[1].values[7]-.2)<.001);
 assert.equal(seamlessTraversalClip('punch1',source),source);
 assert.equal(seamlessTraversalClip('importedSwingA',source),smooth);
});
