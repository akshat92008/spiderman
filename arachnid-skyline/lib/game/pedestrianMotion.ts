/** Smooth acceleration and facing for pedestrians; translation is always in
 * the requested travel direction, so stop while turning through a large angle. */
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function pedestrianStep(yaw:number,targetYaw:number,speed:number,targetSpeed:number,dt:number){
  dt=clamp(dt,0,.1);
  const delta=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
  const nextYaw=yaw+clamp(delta,-dt*5.5,dt*5.5);
  const remaining=Math.abs(Math.atan2(Math.sin(targetYaw-nextYaw),Math.cos(targetYaw-nextYaw)));
  const aligned=clamp((Math.PI/3-remaining)/(Math.PI/3-.15),0,1);
  const desired=Math.max(0,targetSpeed)*aligned;
  const nextSpeed=clamp(desired,Math.max(0,speed-4.8*dt),speed+2.8*dt);
  return {yaw:nextYaw,speed:remaining>=Math.PI/3?0:Math.min(nextSpeed,Math.max(0,targetSpeed))};
}
export function pedestrianCadence(actualSpeed:number,nominalSpeed:number){
  return clamp(actualSpeed/Math.max(.1,nominalSpeed),0,2.2);
}
