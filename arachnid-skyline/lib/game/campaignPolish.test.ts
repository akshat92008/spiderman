import test from 'node:test';
import assert from 'node:assert/strict';
import {bossPhaseHealthFloor} from './bossPatterns';
import {CAMPAIGN_OPERATIONS,TOTAL_CAMPAIGN_OPERATIONS} from './campaignOperations';

test('burst damage cannot skip authored boss phases',()=>{
 assert.equal(bossPhaseHealthFloor({hp:620,maxHp:620,phase:1,maxPhases:3}),409);
 assert.equal(bossPhaseHealthFloor({hp:409,maxHp:620,phase:2,maxPhases:3}),204);
 assert.equal(bossPhaseHealthFloor({hp:204,maxHp:620,phase:3,maxPhases:3}),0);
 assert.equal(bossPhaseHealthFloor({hp:340,maxHp:340,phase:1,maxPhases:2}),170);
});
test('reinforcements extend later combat without changing checkpoint indexes',()=>{
 assert.equal(TOTAL_CAMPAIGN_OPERATIONS,40);
 assert.equal(CAMPAIGN_OPERATIONS[1][1].waves?.length,2);
 for(const chapter of [2,3,4,5,6] as const){
  const waves=CAMPAIGN_OPERATIONS[chapter].find(o=>o.kind==='combat')?.waves;
  assert.ok(waves && waves.length>=3);
  assert.equal(waves[waves.length-1]?.length,4);
 }
 assert.equal(CAMPAIGN_OPERATIONS[8].find(o=>o.kind==='combat')?.waves?.length,4);
});

import {BossCinematicDirector,bossIntroDialogue} from '../engine/cinematicCutscene';
import {createBossState,createInitialCombatWorld,stepCombatAndAI} from './combat';
import {createInitialPlayerState} from './physics';
import {generateCityLayout} from './cityData';
import type {InputState} from './types';

test('boss entrances finish and skip at equivalent encounter positions',()=>{
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom','darkseid','abomination'] as const){
  const boss=createBossState(kind,{x:15,y:0,z:20});boss.active=true;
  const copy=createBossState(kind,{x:15,y:0,z:20});copy.active=true;
  const player=createInitialPlayerState({x:23,y:0,z:24},0);
  const normal=new BossCinematicDirector(),skip=new BossCinematicDirector();
  normal.start(kind,boss);skip.start(kind,copy);skip.skip(copy);
  let impacts=0;
  for(let i=0;i<2000&&normal.isActive();i++){
   const f=normal.update(1/60,boss,player);assert.ok(f.cameraPos.toArray().every(Number.isFinite));
   if(f.impactJustTriggered)impacts++;
  }
  assert.equal(normal.isActive(),false);assert.equal(impacts,1);assert.deepEqual(boss.position,copy.position);
  assert.equal(boss.action,copy.action);assert.equal(boss.attackCooldown,copy.attackCooldown);
 }
});
test('terminal combat states cannot award further simulation time or mutate encounters',()=>{
 const city=generateCityLayout(),world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState(city.spawnPos,0);
 world.outcome='defeat';const elapsed=world.elapsedSec,hp=world.boss.hp;
 stepCombatAndAI(player,world,{} as InputState,city,.1,[]);
 assert.equal(world.elapsedSec,elapsed);assert.equal(world.boss.hp,hp);
});

test('every cinematic plays the villain line and the appropriate hero response',()=>{
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom','darkseid','abomination'] as const){
  const boss=createBossState(kind,{x:15,y:0,z:20}),player=createInitialPlayerState({x:23,y:0,z:24},0),director=new BossCinematicDirector();
  boss.active=true;director.start(kind,boss);const heard=new Set<string>();
  for(let i=0;i<2000&&director.isActive();i++){
   director.update(1/60,boss,player);const line=director.getHudState()?.dialogue;if(line)heard.add(line.id);
  }
  assert.deepEqual([...heard],bossIntroDialogue(kind).map(l=>l.id));
 }
});


test('each chapter uses five distinct objective mechanics without changing save indexes',()=>{
 assert.equal(TOTAL_CAMPAIGN_OPERATIONS,40);
 for(const chapter of [1,2,3,4,5,6,7,8] as const){
  const ops=CAMPAIGN_OPERATIONS[chapter];
  assert.equal(ops.length,5);
  assert.equal(new Set(ops.map(o=>o.kind)).size,5);
 }
});

test('boss entrance camera and lens do not snap at the impact frame',()=>{
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom','darkseid','abomination'] as const){
  const boss=createBossState(kind,{x:15,y:0,z:20}),player=createInitialPlayerState({x:23,y:0,z:24},0),director=new BossCinematicDirector();
  boss.active=true;director.start(kind,boss);
  let previous:ReturnType<BossCinematicDirector['update']>|null=null,checked=false;
  for(let i=0;i<2000&&director.isActive();i++){
   const frame=director.update(1/60,boss,player);
   if(frame.impactJustTriggered&&previous){
    assert.ok(frame.cameraPos.distanceTo(previous.cameraPos)<.5,kind+' position jump');
    assert.ok(frame.cameraLook.distanceTo(previous.cameraLook)<1.5,kind+' aim jump');
    assert.ok(Math.abs(frame.fov-previous.fov)<.5,kind+' lens jump');
    checked=true;
   }
   previous={...frame,cameraPos:frame.cameraPos.clone(),cameraLook:frame.cameraLook.clone()};
  }
  assert.ok(checked);
 }
});


import {campaignPuzzleOrder} from './campaignOperations';
import {cinematicBossMotion} from './heavyHeroMotion';
import {brandNewDayTextureURL} from '../engine/heavyHeroAssets';
test('three circuit missions have unique valid solutions',()=>{
 const orders=([2,3,6] as const).map(c=>campaignPuzzleOrder(c));
 assert.equal(new Set(orders.map(a=>a.join(','))).size,3);
 for(const order of orders)assert.deepEqual([...order].sort(),[0,1,2]);
});
test('boss intro motion separates arrivals, contacts and speech instead of stretching one clip',()=>{
 assert.equal(cinematicBossMotion('hulk',.5,10,4).motion,'fall');
 assert.equal(cinematicBossMotion('hulk',2.7,10,4).motion,'land');
 assert.equal(cinematicBossMotion('hulk',3.5,10,4).motion,'roar');
 assert.equal(cinematicBossMotion('hulk',8,10,4).motion,'idle');
 assert.equal(cinematicBossMotion('doom',.5,10,4).motion,'hover');
 assert.equal(cinematicBossMotion('doom',3.5,10,4).motion,'cast');
 assert.equal(cinematicBossMotion('doom',8,10,4).motion,'hover');
});
test('Hulk texture resolution preserves exact archive filename case',()=>{
 assert.equal(brandNewDayTextureURL('C:\\export\\HERO_HULK01_S09_01_SP.PNG'),'/models/hulk/brand-new-day/hero_hulk01_S09_01_sp.png');
});
test('cinematic hero descends safely and does not retain a speaking pose at handoff',()=>{
 const boss=createBossState('hulk',{x:15,y:0,z:20}),player=createInitialPlayerState({x:23,y:8,z:24},0),director=new BossCinematicDirector();
 boss.active=true;player.groundY=0;player.grounded=false;director.start('hulk',boss);let speaks=false;
 for(let i=0;i<2000&&director.isActive();i++){director.update(1/60,boss,player);assert.ok(player.position.y>=0);speaks ||= Boolean(player.cinematicPose?.speaking);}
 assert.equal(player.position.y,0);assert.ok(player.grounded);assert.ok(speaks);assert.equal(player.cinematicPose,undefined);
});
