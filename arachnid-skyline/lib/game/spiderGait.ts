// Continuous speed-space locomotion blend; missing donors are skipped safely.
export const GAIT_SPEEDS = { stand:0, walk:3.5, run:9.5, sprint:18 } as const;
export type GaitKey=keyof typeof GAIT_SPEEDS;
// Keep the authored web-release clip aligned with the airborne follow-through.
export const SWING_RELEASE_SECONDS=.44;
export function gaitBlendWeights(speed:number,available:readonly string[]):Partial<Record<GaitKey,number>>{
  const keys=(Object.keys(GAIT_SPEEDS) as GaitKey[]).filter(k=>available.includes(k));
  if(!keys.length)return {};
  const v=Number.isFinite(speed)?Math.max(0,speed):0;
  if(v<=GAIT_SPEEDS[keys[0]])return {[keys[0]]:1};
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1],b=keys[i],lo=GAIT_SPEEDS[a],hi=GAIT_SPEEDS[b];
    if(v<=hi){const f=(v-lo)/(hi-lo);return {[a]:1-f,[b]:f};}
  }
  return {[keys[keys.length-1]]:1};
}

export const DIRECTIONAL_SPEEDS:Readonly<Record<string,number>>={runBack:5.5,runLeft:6.5,runRight:6.5,strafeLeft:4,strafeRight:4};
export function directionalGaitWeights(vx:number,vz:number,yaw:number,available:readonly string[]):Record<string,number>{
  const speed=Math.hypot(vx,vz);
  const forward=gaitBlendWeights(speed,available) as Record<string,number>;
  if(!Number.isFinite(speed)||speed<.5||!Number.isFinite(yaw))return forward;
  const along=(-Math.sin(yaw)*vx-Math.cos(yaw)*vz)/speed;
  const lateral=(Math.cos(yaw)*vx-Math.sin(yaw)*vz)/speed;
  const side=lateral<0?['runLeft','strafeLeft']:['runRight','strafeRight'];
  const sideKey=side.find(k=>available.includes(k));
  const backKey=available.includes('runBack')?'runBack':undefined;
  const lateralWeight=sideKey?Math.max(0,Math.abs(lateral)-.15)/.85:0;
  const backWeight=backKey?Math.max(0,-along-.15)/.85:0;
  const sum=lateralWeight+backWeight,amount=Math.min(1,sum)*Math.min(1,speed/3);
  const result:Record<string,number>={};
  for(const [k,w] of Object.entries(forward))result[k]=w*(1-amount);
  if(sideKey&&sum>0)result[sideKey]=amount*lateralWeight/sum;
  if(backKey&&sum>0)result[backKey]=amount*backWeight/sum;
  return result;
}
export function swingCadence(vx:number,vy:number,vz:number,ropeLength:number):number{
  const angular=Math.hypot(vx,vy,vz)/Math.max(4,ropeLength);
  return Number.isFinite(angular)?Math.min(1.55,Math.max(.65,.65+angular*.35)):1;
}


/** Original takeoff/release clips and uploaded motion loops share simulation-owned timing. */
export const JUMP_TAKEOFF_SECONDS=.24;
export function landingSeconds(horizontalSpeed:number):number{return horizontalSpeed>5?.22:.42;}
export function traversalPhase(elapsed:number,seconds:number):number{
 return Number.isFinite(elapsed)&&Number.isFinite(seconds)&&seconds>0?Math.max(0,Math.min(.999,elapsed/seconds)):0;
}
export function swingLoopKey(hand:'left'|'right',available:readonly string[]):string{
 // Never substitute the opposite-handed performance: it conflicts with the web anchor.
 const matching=hand==='left'?'importedSwingA':'importedSwingB';
 return [matching,'hanging','braceDrop','swingStart','stand'].find(k=>available.includes(k))??'stand';
}
export function swingIntroSeconds(clipDuration:number):number{return Number.isFinite(clipDuration)&&clipDuration>0?Math.max(.18,Math.min(.32,clipDuration)):0;}

// Authored Standing Jump.fbx: measured pelvis curve (seconds). The source
// clip contains preparation, ascent, apex, descent, impact, and recovery.
export const FULL_GROUND_JUMP='groundJumpFull';
export const GROUND_JUMP_SOURCE={start:.48,apex:.90,contact:1.27,end:2.3666667} as const;
/** Map gameplay to the measured motion, with no extra world displacement. */
export function groundJumpSample(launchSpeed:number,vy:number,height:number,landingTime:number|null,landingDuration:number):number{
 const p=GROUND_JUMP_SOURCE;
 if(landingTime!==null)return p.contact+(p.end-p.contact)*traversalPhase(landingTime,landingDuration);
 if(!Number.isFinite(vy)||!Number.isFinite(height))return p.start;
 if(vy>=0){
  const ascent=1-Math.min(1,vy/Math.max(1,launchSpeed));
  return p.start+(p.apex-p.start)*ascent;
 }
 // Distance to the current support surface predicts impact velocity even
 // when the player releases jump early or lands on a higher platform.
 const impactSpeed=Math.sqrt(vy*vy+60*Math.max(0,height));
 return p.apex+(p.contact-p.apex)*Math.min(1,-vy/Math.max(.001,impactSpeed));
}
