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
