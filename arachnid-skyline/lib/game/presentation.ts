import type { Vec3, PlayerState } from './types';
import { clamp, lenVec3, scaleVec3, subVec3, addVec3 } from './math';
import { raycastCity, type CityLayout } from './cityData';

/** Camera boom collision is applied after smoothing as well as before it. */
export function safeCameraPosition(anchor: Vec3, target: Vec3, city: CityLayout, clearance=.55): Vec3 {
  const delta=subVec3(target,anchor), distance=lenVec3(delta);
  if(distance<.001)return {...anchor};
  const dir=scaleVec3(delta,1/distance);
  const hit=raycastCity(anchor,dir,city.buildings,distance);
  const result=hit?addVec3(anchor,scaleVec3(dir,Math.max(.02,hit.distance-clearance))):{...target};
  const ground=city.groundHeightAt?.(result.x,result.z)??0;
  result.y=Math.max(ground+.85,result.y);
  // Lifting above a sloping street must not push the camera through another facade.
  const adjusted=subVec3(result,anchor), adjustedDistance=lenVec3(adjusted);
  if(adjustedDistance>.001){
    const adjustedDir=scaleVec3(adjusted,1/adjustedDistance);
    const obstruction=raycastCity(anchor,adjustedDir,city.buildings,adjustedDistance);
    if(obstruction)return addVec3(anchor,scaleVec3(adjustedDir,Math.max(.02,obstruction.distance-clearance)));
  }
  return result;
}

/** Map simulation time to a one-shot clip without looping or drifting at slow motion. */
export function attackClipProgress(attack: PlayerState['attackState']): number {
  if(!attack.active)return 0;
  const t=clamp(attack.timer/Math.max(.001,attack.duration),0,1);
  if(!attack.hitApplied&&(attack.type==='ground_slam'||attack.type==='web_strike'))return Math.min(.36,t);
  return Math.min(.999,t);
}

export function gameplayFov(speedMph:number,diving:boolean,combat:boolean):number {
  const base=combat?61:58;
  return clamp(base+Math.max(0,speedMph)*(combat?.10:.20)+(diving?5:0),base,combat?74:82);
}

export function cameraFraming(large:boolean,swing:boolean,diving:boolean,boss:boolean,wall:boolean,speedMph:number){
 if(swing)return {distance:(large?9.2:7.5)+clamp(speedMph*.034,0,3.2),height:large?2.4:1.55,lead:3.1,shoulder:0};
 if(diving)return {distance:8.7,height:2.8,lead:3.4,shoulder:0};
 if(boss)return {distance:large?9:7.5,height:large?3.1:2.4,lead:1.8,shoulder:0};
 if(wall)return {distance:6.8,height:2.2,lead:2.1,shoulder:0};
 return {distance:large?7:4.55+clamp(speedMph*.052,0,1.5),height:large?2.65:1.8,lead:1.9,shoulder:large?.55:.68};
}
