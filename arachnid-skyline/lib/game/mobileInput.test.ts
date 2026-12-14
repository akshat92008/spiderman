import test from 'node:test';
import assert from 'node:assert/strict';
import {MobileInput} from './mobileInput';
test('touch supports simultaneous movement, swing and attacks',()=>{const t=new MobileInput();t.setMove(.7,.8);assert.ok(Math.hypot(t.moveX,t.moveZ)<=1.00001);t.set('swing',true);t.set('attack',true);assert.ok(t.down('swing')&&t.pressed('attack'));t.consume();assert.equal(t.pressed('attack'),false);assert.equal(t.down('swing'),true);t.set('attack',false);assert.equal(t.down('attack'),false);t.set('attack',true);assert.equal(t.pressed('attack'),true);});
test('cancel, pause or focus loss clears all touch state',()=>{const t=new MobileInput();t.setMove(1,1);t.set('scan',true);t.set('jump',true);t.reset();assert.equal(t.moveX,0);assert.equal(t.moveZ,0);assert.equal(t.down('scan'),false);assert.equal(t.pressed('jump'),false);t.setMove(NaN,1);assert.equal(t.moveX,0);assert.equal(t.moveZ,1);});
