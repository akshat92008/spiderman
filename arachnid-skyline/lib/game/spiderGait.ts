// Continuous speed-space locomotion blend; missing donors are skipped safely.
export const GAIT_SPEEDS = { stand:0, walk:3.5, run:9.5, sprint:18 } as const;
export type GaitKey=keyof typeof GAIT_SPEEDS;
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
