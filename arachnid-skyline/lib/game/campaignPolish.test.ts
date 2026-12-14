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
 assert.equal(TOTAL_CAMPAIGN_OPERATIONS,30);
 assert.equal(CAMPAIGN_OPERATIONS[1][1].waves?.length,2);
 for(const chapter of [2,3,4,5,6] as const){
  const waves=CAMPAIGN_OPERATIONS[chapter].find(o=>o.kind==='combat')?.waves;
  assert.ok(waves && waves.length>=3);
  assert.equal(waves[waves.length-1]?.length,4);
 }
});

import {BossCinematicDirector,bossIntroDialogue} from '../engine/cinematicCutscene';
import {createBossState,createInitialCombatWorld,stepCombatAndAI} from './combat';
import {createInitialPlayerState} from './physics';
import {generateCityLayout} from './cityData';
import type {InputState} from './types';

test('boss entrances finish and skip at equivalent encounter positions',()=>{
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom'] as const){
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
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom'] as const){
  const boss=createBossState(kind,{x:15,y:0,z:20}),player=createInitialPlayerState({x:23,y:0,z:24},0),director=new BossCinematicDirector();
  boss.active=true;director.start(kind,boss);const heard=new Set<string>();
  for(let i=0;i<2000&&director.isActive();i++){
   director.update(1/60,boss,player);const line=director.getHudState()?.dialogue;if(line)heard.add(line.id);
  }
  assert.deepEqual([...heard],bossIntroDialogue(kind).map(l=>l.id));
 }
});


test('each chapter uses five distinct objective mechanics without changing save indexes',()=>{
 assert.equal(TOTAL_CAMPAIGN_OPERATIONS,30);
 for(const chapter of [1,2,3,4,5,6] as const){
  const ops=CAMPAIGN_OPERATIONS[chapter];
  assert.equal(ops.length,5);
  assert.equal(new Set(ops.map(o=>o.kind)).size,5);
 }
});

test('boss entrance camera and lens do not snap at the impact frame',()=>{
 for(const kind of ['shocker','lizard','vulture','rhino','venom','hulk','doom'] as const){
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
