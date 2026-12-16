import type {BossAction,BossKind,BossState,Vec3} from './types';
import {clamp} from './math';
export interface BossPattern {action:BossAction;label:string;duration:number;radius:number;telegraph:BossState['telegraphType'];recovery:number;damage:number;}
const p=(action:BossAction,label:string,duration:number,radius:number,telegraph:BossState['telegraphType'],recovery:number,damage:number):BossPattern=>({action,label,duration,radius,telegraph,recovery,damage});
const patterns:Record<BossKind,BossPattern[][]>={
 darkseid:[[p('plasma_sweep','OMEGA BEAMS',2.2,5,'beam',1.8,20),p('claw_combo','TYRANT STRIKE',1.6,5.5,'ring',1.5,24)],[p('volt_blink','OMEGA STEP',1.55,5,'charge',1.7,25),p('hover_barrage','APOKOLIPS SHOCKWAVE',1.9,13,'ring',1.8,28),p('plasma_sweep','OMEGA BEAMS',2,5.5,'beam',1.6,23)],[p('leap_slam','OMEGA IMPACT',1.8,12,'ring',1.8,32),p('plasma_sweep','OMEGA JUDGMENT',1.9,6,'beam',1.6,27),p('overdrive_charge','TYRANT CHARGE',1.6,5.5,'charge',1.6,30)]],
 shocker:[[p('hover_barrage','VIBRO SHOCKWAVE',1.8,10,'ring',1.7,19),p('volt_storm','GAUNTLET VOLLEY',2.1,5,'beam',1.6,13)],
 [p('volt_storm','OVERCHARGED VOLLEY',1.8,6,'beam',1.6,16),p('hover_barrage','RESONANCE BURST',1.55,14,'ring',2,24),p('volt_blink','KINETIC DASH',1.55,3.8,'charge',1.35,18)]],
 lizard:[[p('claw_combo','PREDATORY CLAWS',1.35,4.8,'ring',1.3,19),p('leap_slam','PREDATOR POUNCE',1.5,7,'ring',1.6,24)],
 [p('overdrive_charge','FERAL LUNGE',1.55,4.4,'charge',1.65,26),p('claw_combo','RAPID CLAWS',1.2,5,'ring',1.2,22),p('leap_slam','SAVAGE POUNCE',1.45,9,'ring',1.8,27)],
 [p('leap_slam','LAST STAND POUNCE',1.35,10,'ring',1.8,30),p('overdrive_charge','DESPERATE LUNGE',1.35,5,'charge',1.6,28),p('claw_combo','FERAL COMBO',1.2,5.5,'ring',1.25,24)]],
 vulture:[[p('volt_blink','WING SWOOP',1.4,3.8,'charge',1.5,17),p('leap_slam','DIVE BOMB',1.65,6.8,'ring',1.7,19)],
 [p('volt_storm','FEATHER BARRAGE',2.1,9,'beam',1.8,12),p('volt_blink','WING SWOOP',1.25,4.2,'charge',1.3,18),p('leap_slam','DIVE BOMB',1.5,7.5,'ring',1.6,22)]],
 rhino:[[p('overdrive_charge','ARMORED CHARGE',1.85,4.5,'charge',1.6,25),p('claw_combo','HEAVY FIST',1.4,4.5,'ring',1.3,18)],
 [p('overdrive_charge','STAMPEDE',1.7,5,'charge',1.5,28),p('leap_slam','SEISMIC STOMP',1.8,9,'ring',1.5,24),p('claw_combo','HEAVY FIST',1.25,4.6,'ring',1.2,20)]],
 venom:[[p('claw_combo','SYMBIOTE CLAWS',1.35,4.5,'ring',1.2,17),p('leap_slam','TENDRIL SMASH',1.65,8,'ring',1.5,23)],
 [p('plasma_sweep','TENDRIL BARRAGE',2.2,4.2,'beam',1.5,14),p('claw_combo','SYMBIOTE CLAWS',1.3,5,'ring',1.2,19),p('leap_slam','TENDRIL SMASH',1.6,9,'ring',1.5,25)],
 [p('overdrive_charge','SYMBIOTE LUNGE',1.5,4.6,'charge',1.6,25),p('plasma_sweep','TENDRIL BARRAGE',2,4.2,'beam',1.3,16),p('leap_slam','TENDRIL SMASH',1.5,10,'ring',1.3,27)]],
 hulk:[[p('leap_slam','GAMMA LEAP',1.8,8,'ring',2,25),p('claw_combo','GAMMA COMBO',1.6,5.2,'ring',1.6,21),p('hover_barrage','THUNDERCLAP',1.6,12,'ring',1.8,20)],
 [p('hover_barrage','GAMMA THUNDERCLAP',1.4,15,'ring',1.7,25),p('overdrive_charge','RAMPAGE CHARGE',1.7,5.5,'charge',1.8,29),p('leap_slam','GAMMA LEAP',1.5,11,'ring',1.7,30),p('claw_combo','GAMMA COMBO',1.4,5.5,'ring',1.3,24)]],
 doom:[[p('plasma_sweep','ARCANE VOLLEY',2.3,5,'beam',1.6,15),p('volt_blink','MYSTIC DASH',1.5,4.5,'charge',1.5,20)],
 [p('hover_barrage','LATVERIAN SHOCKWAVE',1.8,11,'ring',1.6,22),p('plasma_sweep','ARCANE VOLLEY',2.2,5,'beam',1.4,17),p('volt_blink','MYSTIC DASH',1.4,4.5,'charge',1.4,23)],
 [p('plasma_sweep','SOVEREIGN BARRAGE',2.1,5,'beam',1.2,19),p('leap_slam','ARCANE METEOR',1.65,10,'ring',1.5,28),p('hover_barrage','LATVERIAN SHOCKWAVE',1.6,14,'ring',1.4,26),p('volt_blink','MYSTIC DASH',1.25,4.8,'charge',1.3,25)]],
 abomination:[
  [p('leap_slam','GAMMA METEOR',1.75,9,'ring',1.8,26),p('claw_combo','SAVAGE CLAWS',1.45,5.5,'ring',1.5,22),p('hover_barrage','RADIATION CLAP',1.65,12,'ring',1.7,24)],
  [p('overdrive_charge','MONSTER STAMPEDE',1.6,5.5,'charge',1.8,29),p('leap_slam','GAMMA CRATER',1.55,11,'ring',1.7,29),p('hover_barrage','MUTAGEN SHOCKWAVE',1.5,14,'ring',1.6,27)],
  [p('leap_slam','APOCALYPSE LEAP',1.45,13,'ring',1.65,33),p('overdrive_charge','GAMMA RAMPAGE',1.45,6,'charge',1.7,32),p('claw_combo','ABOMINATION FRENZY',1.3,6,'ring',1.4,28),p('hover_barrage','GAMMA NOVA',1.4,15,'ring',1.6,31)]
 ]
};
export function bossPattern(kind:BossKind,phase:number,index:number):BossPattern {
 const set=patterns[kind][clamp(phase-1,0,patterns[kind].length-1)];
 return set[((index%set.length)+set.length)%set.length];
}
export function bossAttackCrossed(before:number,after:number,threshold:number){return before<threshold&&after>=threshold;}
export function bossChargeEnd(start:Vec3,yaw:number,distance:number):Vec3{
 return {x:start.x-Math.sin(yaw)*distance,y:start.y,z:start.z-Math.cos(yaw)*distance};
}
export function bossRecoveryDamage(kind:BossKind,staggered:boolean,heavy:boolean):number{
 if(staggered)return kind==='hulk'||kind==='abomination'?1.75:1.45;
 return kind==='hulk'?(heavy?.85:.65):1;
}

/** A burst must not skip an authored boss phase. Preserve scripted states already below a gate. */
export function bossPhaseHealthFloor(b:Pick<BossState,'hp'|'maxHp'|'phase'|'maxPhases'>):number{
 const phases=b.maxPhases??2;
 if(b.phase>=phases)return 0;
 const ratio=phases===2?.5:b.phase===1?.66:.33;
 const gate=Math.floor(b.maxHp*ratio);
 return b.hp>gate?gate:0;
}
