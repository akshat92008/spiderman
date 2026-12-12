import test from 'node:test';
import assert from 'node:assert/strict';
import {crossingTrafficSpeed} from './trafficRoutes';
test('crossing vehicle yields to earlier arrival or priority',()=>{const self={x:0,z:-7,yaw:0,speed:5,priority:.8};const other={x:-7,z:0,yaw:Math.PI/2,speed:5,priority:.2};assert.ok(crossingTrafficSpeed(self,6,[other])<6);assert.equal(crossingTrafficSpeed({...self,priority:.1},6,[other]),6);assert.equal(crossingTrafficSpeed(self,6,[{...other,z:45}]),6);});
