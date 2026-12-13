import test from 'node:test';
import assert from 'node:assert/strict';
import {gaitBlendWeights,directionalGaitWeights,swingCadence} from './spiderGait';
test('gait blends continuously through adjacent speed anchors',()=>{
 assert.deepEqual(gaitBlendWeights(6.5,['stand','walk','run','sprint']),{walk:.5,run:.5});
 assert.deepEqual(gaitBlendWeights(13.75,['stand','walk','run','sprint']),{run:.5,sprint:.5});
 assert.deepEqual(gaitBlendWeights(30,['stand','walk','run','sprint']),{sprint:1});
});
test('missing clips do not leave the character in bind pose',()=>{
 assert.deepEqual(gaitBlendWeights(5,['stand','run']),{stand:1-5/9.5,run:5/9.5});
 assert.deepEqual(gaitBlendWeights(4,['run']),{run:1});
 assert.deepEqual(gaitBlendWeights(NaN,[]),{});
});

test('directional blending follows local velocity and preserves normalized weights',()=>{
 const keys=['stand','walk','run','sprint','runLeft','runRight','runBack'];
 assert.equal(directionalGaitWeights(7,0,0,keys).runRight,1);
 assert.equal(directionalGaitWeights(-7,0,0,keys).runLeft,1);
 assert.equal(directionalGaitWeights(0,7,0,keys).runBack,1);
 assert.equal(directionalGaitWeights(0,-7,0,keys).runBack??0,0);
 const diagonal=directionalGaitWeights(5,-5,0,keys);
 assert.ok(Math.abs(Object.values(diagonal).reduce((a,b)=>a+b,0)-1)<1e-8);
 assert.deepEqual(directionalGaitWeights(7,0,0,['stand','run']),gaitBlendWeights(7,['stand','run']));
});
test('swing cadence follows angular speed rather than horizontal speed alone',()=>{
 assert.ok(swingCadence(20,0,0,10)>swingCadence(20,0,0,40));
 assert.ok(swingCadence(20,15,0,20)>swingCadence(20,0,0,20));
 assert.equal(swingCadence(100,0,0,4),1.55);
});

import {traversalPhase,swingLoopKey,swingIntroSeconds,landingSeconds,JUMP_TAKEOFF_SECONDS} from './spiderGait';
test('swing selection uses matching supplied clips and never opposite handedness',()=>{
 const all=['hanging','importedSwingA','importedSwingB','swingStart'];
 assert.equal(swingLoopKey('left',all),'importedSwingA');assert.equal(swingLoopKey('right',all),'importedSwingB');
 assert.equal(swingLoopKey('right',['importedSwingA','hanging']),'hanging');
 assert.equal(swingLoopKey('left',[]),'stand');
});
test('traversal one-shots use bounded gameplay timing',()=>{
 assert.equal(traversalPhase(JUMP_TAKEOFF_SECONDS/2,JUMP_TAKEOFF_SECONDS),.5);
 assert.equal(traversalPhase(100,.44),.999);assert.equal(traversalPhase(-1,.44),0);
 assert.equal(traversalPhase(1,0),0);assert.equal(swingIntroSeconds(3),.32);
 assert.equal(landingSeconds(6),.22);assert.equal(landingSeconds(0),.42);
});

import {jumpClipSet,jumpAirPhase} from './spiderGait';
test('jump selects a coherent authored family and a safe legacy fallback',()=>{
 assert.deepEqual(jumpClipSet(['importedJump','importedAir','importedLand','jumpUp','jumpDown']),{takeoff:'importedJump',air:'importedAir',land:'importedLand'});
 assert.deepEqual(jumpClipSet(['jumpUp','braceDrop','jumpDown','importedAir']),{takeoff:'jumpUp',air:'braceDrop',land:'jumpDown'});
});
test('air pose advances continuously from ascent to descent without wrapping',()=>{
 const phases=[18,12,6,0,-6,-12,-20].map(jumpAirPhase);
 assert.ok(phases.every((v,i)=>i===0||v>=phases[i-1]));
 assert.ok(phases[0]>.0&&phases.at(-1)!<1);
 assert.equal(jumpAirPhase(NaN),.5);
});
