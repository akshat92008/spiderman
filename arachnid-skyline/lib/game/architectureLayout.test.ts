import {expect,test} from 'bun:test';
import {facadeRepeat} from './architectureLayout';
test('frontages and floors use complete window bays',()=>{expect(facadeRepeat(19.2,19.2,8)).toBe(1);expect(facadeRepeat(9.7,19.2,8)).toBe(.5);expect(facadeRepeat(3.2,25.6,8)).toBe(.125);expect(facadeRepeat(0,25.6,8)).toBe(0);});
