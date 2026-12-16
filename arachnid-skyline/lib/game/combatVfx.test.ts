import test from 'node:test';
import assert from 'node:assert/strict';
import {BOSS_FX,combatFxStyle} from './combatVfx';
import type {BossKind} from './types';
test('all nine campaign and side bosses have valid effect palettes',()=>{const kinds:BossKind[]=['vulture','rhino','venom','hulk','doom','shocker','lizard','darkseid','abomination'];for(const source of kinds){assert.ok(BOSS_FX[source].sparks>0);const fx=combatFxStyle({type:'boss_slam',source,position:{x:0,y:0,z:0}});assert.equal(fx?.primary,BOSS_FX[source].primary);assert.ok((fx?.ring??0)>0);}assert.equal(new Set(kinds.map(k=>BOSS_FX[k].primary)).size,kinds.length);});
