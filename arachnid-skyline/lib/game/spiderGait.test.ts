import test from 'node:test';
import assert from 'node:assert/strict';
import {gaitBlendWeights} from './spiderGait';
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
