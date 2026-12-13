import test from 'node:test';
import assert from 'node:assert/strict';
import {pedestrianStep,pedestrianCadence} from './pedestrianMotion';
test('pedestrian stops before reversing rather than skating backwards',()=>{
 const step=pedestrianStep(0,Math.PI,1.2,1.2,.1);
 assert.equal(step.speed,0);assert.ok(step.yaw>0&&step.yaw<Math.PI);
});
test('aligned walker accelerates smoothly and cannot exceed desired speed',()=>{
 const step=pedestrianStep(0,0,0,1.25,.1);
 assert.ok(step.speed>0&&step.speed<.4);
 assert.equal(pedestrianStep(0,0,1.25,0,.1).speed,0);
});
test('crossing turns use shortest arc and actual speed controls cadence',()=>{
 const step=pedestrianStep(Math.PI-.05,-Math.PI+.05,1,1.25,.1);
 assert.ok(step.yaw>Math.PI-.05);
 assert.equal(pedestrianCadence(0,1.25),0);
 assert.equal(pedestrianCadence(1.25,1.25),1);
});
