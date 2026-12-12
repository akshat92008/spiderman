import type {EnemyState,PlayerState,Vec3} from './types';
import {forwardFromYaw,horizDistVec3} from './math';
export function attackContactFraction(type:PlayerState['attackState']['type']):number{
 switch(type){case 'light_1':return .34;case 'light_2':return .39;case 'light_3':return .41;case 'light_4':return .48;case 'uppercut':return .35;case 'air_combo':return .38;case 'finisher':return .56;case 'heavy':return .48;default:return .36;}
}
export function shieldFacesAttacker(enemy:Pick<EnemyState,'yaw'|'position'>,attacker:Vec3):boolean{
 const dx=attacker.x-enemy.position.x,dz=attacker.z-enemy.position.z,d=Math.hypot(dx,dz);
 if(d<.05)return true;
 const f=forwardFromYaw(enemy.yaw);return (f.x*dx+f.z*dz)/d>=.15;
}
export function squadAttackAllowed(enemy:EnemyState,active:readonly EnemyState[],bossPressure:boolean):boolean{
 const engaged=active.filter(e=>e.hasAttackToken&&e.hp>0&&(e.aiState==='windup'||e.aiState==='attack'));
 if(engaged.length>=(bossPressure?2:3))return false;
 if(enemy.archetype==='marksman'&&engaged.some(e=>e.archetype==='marksman'))return false;
 if(enemy.archetype==='brute'&&engaged.some(e=>e.archetype==='brute'))return false;
 return true;
}
export function squadOrbit(enemy:EnemyState,player:Vec3,slot:number):Vec3{
 const dx=player.x-enemy.position.x,dz=player.z-enemy.position.z,d=Math.max(.01,Math.hypot(dx,dz));
 const sign=slot%2===0?1:-1,desired=enemy.archetype==='brute'?4.8:3.7;
 const radial=Math.max(-2.2,Math.min(2.2,(d-desired)*1.4)),orbit=enemy.archetype==='acrobat'?3.5:2.3;
 return {x:dx/d*radial-dz/d*sign*orbit,y:0,z:dz/d*radial+dx/d*sign*orbit};
}
export function finisherView(progress:number){const t=Math.max(0,Math.min(1,progress));return Math.sin(Math.PI*t)**2;}
export function sameElevation(a:Vec3,b:Vec3,limit=2.5){return Math.abs(a.y-b.y)<=limit;}
