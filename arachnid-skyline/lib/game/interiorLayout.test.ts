import test from 'node:test';import assert from 'node:assert/strict';import {createInteriorLayout,interiorBlocks,parseInterior,INTERIOR_OBJECTIVES,interiorScanProgress} from './interiorLayout';
test('interiors have collision geometry, open spawn and enclosed walls',()=>{for(const kind of ['warehouse','laboratory','sewer','hideout'] as const){const city=createInteriorLayout(kind);assert.equal(city.buildings.length,interiorBlocks(kind).length);assert.ok(city.landAt!(0,23));assert.ok(!city.landAt!(19,0));assert.ok(city.buildings.every(b=>!b.isSwingable&&!b.isClimbable));assert.ok(!city.buildings.some(b=>b.minX<0&&b.maxX>0&&b.minZ<23&&b.maxZ>23));}assert.equal(parseInterior('bad'),null);});

test('interior missions spawn in clear lanes and require all guards defeated plus sustained scanning',()=>{for(const kind of ['warehouse','laboratory','sewer','hideout'] as const){const city=createInteriorLayout(kind),op=INTERIOR_OBJECTIVES[kind];for(const point of [op.target,...op.spawns])assert.ok(!city.buildings.some(b=>point.x+.6>b.minX&&point.x-.6<b.maxX&&point.z+.6>b.minZ&&point.z-.6<b.maxZ));}assert.equal(interiorScanProgress(1,1,true,1,0),0);assert.equal(interiorScanProgress(1,1,true,0,4),0);assert.equal(interiorScanProgress(1,1,false,0,0),0);assert.equal(interiorScanProgress(2,1,true,0,2),2.5);});

import {atInteriorExit,INTERIOR_EXIT} from './interiorLayout';
test('interior exit is accessible from its clear central aisle',()=>{assert.equal(atInteriorExit(INTERIOR_EXIT),true);assert.equal(atInteriorExit({x:0,y:0,z:23}),false);assert.equal(atInteriorExit({x:0,y:4,z:27}),false);});


import {CAMPAIGN_INTERIOR_BEATS,advanceInteriorBeat} from './interiorLayout';
test('authored campaign interior targets and reinforcements occupy traversable lanes',()=>{
 for(const kind of ['warehouse','laboratory','sewer','hideout'] as const){
  const city=createInteriorLayout(kind),beats=CAMPAIGN_INTERIOR_BEATS[kind];
  assert.ok(beats.length>=3);assert.equal(beats.at(-1)?.kind,'extract');
  for(const beat of beats)for(const point of [beat.target,...(beat.reinforcements??[])]){
   assert.ok(city.landAt!(point.x,point.z));
   assert.ok(!city.buildings.some(b=>point.x+.6>b.minX&&point.x-.6<b.maxX&&point.z+.6>b.minZ&&point.z-.6<b.maxZ),kind+' '+beat.label+' is blocked');
  }
 }
});
test('interior web interaction, defended upload and extraction require actual inputs',()=>{
 const web=CAMPAIGN_INTERIOR_BEATS.sewer[0],defend=CAMPAIGN_INTERIOR_BEATS.hideout[1],extract=CAMPAIGN_INTERIOR_BEATS.warehouse[2];
 assert.equal(advanceInteriorBeat(web,0,1,7,0,false,true).complete,false);
 assert.equal(advanceInteriorBeat(web,0,1,5,0,false,false).complete,false);
 assert.equal(advanceInteriorBeat(web,0,1,5,0,false,true).complete,true);
 assert.deepEqual(advanceInteriorBeat(defend,0,8,3,2,false,false),{progress:8,complete:false});
 assert.equal(advanceInteriorBeat(defend,8,1,3,0,false,false).complete,true);
 assert.equal(advanceInteriorBeat(defend,4,2,9,2,false,false).progress,3);
 assert.equal(advanceInteriorBeat(extract,0,1,0,0,false,false).complete,false);
 assert.equal(advanceInteriorBeat(extract,0,1,0,0,true,false).complete,true);
});


import {interiorBossComplete,interiorDeadline} from './interiorLayout';
test('campaign hideout and sewer require their specific boss to be defeated before extraction',()=>{
 for(const [kind,boss] of [['hideout','shocker'],['sewer','lizard']] as const){
  const beats=CAMPAIGN_INTERIOR_BEATS[kind],beat=beats.find(b=>b.boss===boss)!;
  assert.ok(beat);assert.ok(beats.indexOf(beat)<beats.length-1);
  assert.equal(interiorBossComplete(beat,{kind:boss,action:'idle',hp:0,active:false}),false);
  assert.equal(interiorBossComplete(beat,{kind:boss,action:'staggered',hp:10,active:true}),false);
  assert.equal(interiorBossComplete(beat,{kind:boss,action:'defeated',hp:0,active:false}),true);
  assert.equal(interiorBossComplete(beat,{kind:'doom',action:'defeated',hp:0,active:false}),false);
  assert.equal(advanceInteriorBeat(beat,0,10,0,0,true,true).complete,false);
 }
});
test('the sewer escape has a bounded window and all other extractions remain untimed',()=>{
 const escape=CAMPAIGN_INTERIOR_BEATS.sewer.at(-1)!;
 assert.equal(interiorDeadline(escape,0),25);
 assert.equal(interiorDeadline(escape,11),14);
 assert.equal(interiorDeadline(escape,26),0);
 assert.equal(interiorDeadline(CAMPAIGN_INTERIOR_BEATS.warehouse.at(-1)!,26),undefined);
});
