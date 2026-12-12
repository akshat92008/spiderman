import test from 'node:test';
import assert from 'node:assert/strict';
import {facadeRepeat} from './architectureLayout';
test('frontages and floors use complete window bays',()=>{assert.equal(facadeRepeat(19.2,19.2,8),1);assert.equal(facadeRepeat(9.7,19.2,8),.5);assert.equal(facadeRepeat(3.2,25.6,8),.125);assert.equal(facadeRepeat(0,25.6,8),0);});
