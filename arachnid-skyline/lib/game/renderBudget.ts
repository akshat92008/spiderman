import type {Vec3} from './types';
/** Avoid loading/animating actors across the streamed map; keep a modest hysteresis band. */
export function actorWithinBudget(actor:Vec3,viewer:Vec3,wasResident:boolean,highQuality:boolean):boolean{
 const radius=highQuality?160:110,margin=wasResident?25:0;
 return (actor.x-viewer.x)**2+(actor.z-viewer.z)**2<=(radius+margin)**2&&Math.abs(actor.y-viewer.y)<=radius+margin;
}
export function renderScaleStep(current:number,max:number,fastWindows:number,fps:number,software:boolean){
 const floor=Math.min(software?.50:.60,max);
 let next=current,fast=fastWindows;
 if(fps<45){next=Math.max(floor,current-(fps<25?.15:.10));fast=0;}
 else if(fps>57){if(++fast>=3){next=Math.min(max,current+.05);fast=0;}}
 else fast=0;
 return {scale:next,fastWindows:fast};
}
