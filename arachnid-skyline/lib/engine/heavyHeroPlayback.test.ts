import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {heavyHeroMotion,heavyBossMotion,resolveHeavyClip} from '../game/heavyHeroMotion';
import {HeavyMotionDriver} from './heavyHeroPlayback';
import {brandNewDayTextureURL,nativeHeavyClips} from './heavyHeroAssets';

const bnd=['idle','walk','dash','atk01','atk02','hit','stun','die','wait','skill01'].map(n=>'Armature|hero_hulk01_S09@'+n);
test('native Brand New Day clip names map to known actions without guessing skill numbers',()=>{
  for(const [motion,suffix] of [['idle','idle'],['walk','walk'],['run','dash'],['punch','atk01'],['punch2','atk02'],['heavy','atk02'],['hit','hit'],['defeat','die']] as const)assert.equal(resolveHeavyClip(bnd,motion),bnd.find(n=>n.endsWith('@'+suffix)));
  assert.equal(resolveHeavyClip(bnd,'fall'),bnd[0]);assert.equal(resolveHeavyClip(['Idle_C'],'run'),'Idle_C');
  assert.equal(resolveHeavyClip(['unknown'],'idle'),null);
});
test('heavy hero and boss states distinguish combat, flight and defeat',()=>{
  assert.equal(heavyHeroMotion('melee_2',false,false,0),'punch2');
  assert.equal(heavyHeroMotion('hit_react',true,true,10),'hit');
  assert.equal(heavyHeroMotion('fall',true,true,12),'flight');
  assert.equal(heavyHeroMotion('fall',true,true,0),'hover');
  assert.equal(heavyBossMotion('defeated',1),'defeat');
  assert.equal(heavyHeroMotion('web_shot',true,true,0),'cast');
  assert.equal(heavyHeroMotion('web_pull',false,false,0),'throw');
  assert.equal(heavyBossMotion('leap_slam',.9),'slam');
});
test('texture lookup only resolves original archive texture names',()=>{
 assert.equal(brandNewDayTextureURL('C:\\source\\hero_hulk01_S09_01.png'),'/models/hulk/brand-new-day/hero_hulk01_S09_01.png');
 assert.ok(brandNewDayTextureURL('https://invalid.example/a.png').startsWith('data:'));
});
test('root translation cannot drive physics-controlled horizontal movement',()=>{
 const src=new THREE.AnimationClip('Walk',1,[new THREE.QuaternionKeyframeTrack('Bip001.quaternion',[0,1],[0,0,0,1,0,0,0,1]),new THREE.VectorKeyframeTrack('Bip001.position',[0,1],[1,2,3,10,4,30])]);
 const result=nativeHeavyClips([src]).Walk;
 assert.deepEqual(Array.from(result.tracks[1].values),[1,2,3,1,4,3]);
 assert.equal(src.tracks[1].values[3],10);
});
test('native playback clamps one shots, loops idle, restarts and follows attack clock',()=>{
 const bone=new THREE.Bone();bone.name='hips';
 const root=new THREE.Group();root.add(bone);
 const make=(name:string)=>new THREE.AnimationClip(name,1,[new THREE.QuaternionKeyframeTrack('hips.quaternion',[0,1],[0,0,0,1,0,.70710678,0,.70710678])]);
 const clips={Idle:make('Idle'),Punch:make('Punch')},mixer=new THREE.AnimationMixer(root),bundle={clips,mixer},driver=new HeavyMotionDriver();
 assert.ok(driver.step(bundle,'idle',.1));assert.equal(mixer.clipAction(clips.Idle).loop,THREE.LoopRepeat);
 driver.step(bundle,'punch',.1,1,.2,.6);const a=mixer.clipAction(clips.Punch);
 assert.equal(a.loop,THREE.LoopOnce);assert.ok(a.clampWhenFinished);assert.ok(a.paused);assert.ok(Math.abs(a.time-.6)<.00001);
 driver.step(bundle,'punch',.1,1,.01,.1);assert.ok(Math.abs(a.time-.1)<.00001);
 driver.step(bundle,'idle',.1);assert.equal(driver.currentClip,'Idle');
 driver.reset(bundle);assert.equal(driver.currentClip,null);
});
