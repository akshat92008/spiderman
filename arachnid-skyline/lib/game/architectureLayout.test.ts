import test from 'node:test';
import assert from 'node:assert/strict';
import {facadeRepeat,architecturalFace} from './architectureLayout';
test('frontages and floors use complete window bays',()=>{assert.equal(facadeRepeat(19.2,19.2,8),1);assert.equal(facadeRepeat(9.7,19.2,8),.5);assert.equal(facadeRepeat(3.2,25.6,8),.125);assert.equal(facadeRepeat(0,25.6,8),0);});

test('facade families differ by height and use',()=>{assert.equal(architecturalFace('warehouse','a',10,30).family,'warehouse');assert.equal(architecturalFace('brick_midrise','a',10,8).family,'brownstone');assert.ok(['curtain','ribbon'].includes(architecturalFace('glass_tower','a',100,30).family));assert.ok(['deco','limestone'].includes(architecturalFace('art_deco','a',45,15).family));});
