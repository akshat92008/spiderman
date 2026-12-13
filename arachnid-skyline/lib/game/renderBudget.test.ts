import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shadowCadence} from './renderBudget';

test('shadow updates adapt to sustained frame pressure and recover',()=>{
 assert.equal(shadowCadence(60,17),24);
 assert.equal(shadowCadence(48,26),16);
 assert.equal(shadowCadence(58,56),10);
 assert.equal(shadowCadence(24,42),10);
 assert.equal(shadowCadence(60,19),24);
});
