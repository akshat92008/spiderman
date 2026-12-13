import type {Vec3} from './types';
export type StreetAction='hit'|'pull';
export interface StreetActionResult{position:Vec3;kind:'civilian'|'vehicle';released?:boolean}
export interface StreetInteraction{act(action:StreetAction,origin:Vec3,forward:Vec3,range:number):StreetActionResult|null;release():void;hasTether():boolean}
export interface StreetTarget{position:Vec3;kind:'civilian'|'vehicle'}
export function chooseStreetTarget<T extends StreetTarget>(targets:readonly T[],origin:Vec3,forward:Vec3,range:number,visible:(t:T)=>boolean):T|undefined{
 let best:T|undefined,score=Infinity;
 for(const t of targets){
  const dx=t.position.x-origin.x,dz=t.position.z-origin.z,dy=t.position.y-origin.y,dist=Math.hypot(dx,dz);
  if(dist>range||Math.abs(dy)>2.6||dist<.05)continue;
  const alignment=(dx*forward.x+dz*forward.z)/dist;
  if(alignment<(dist<1.6?-.1:.65)||!visible(t))continue;
  const cost=dist+4*(1-alignment);if(cost<score){best=t;score=cost;}
 }return best;
}
export function moveStreetObject(position:Vec3,target:Vec3,maxStep:number,radius:number,clear:(x:number,z:number,r:number)=>boolean):Vec3{
 const dx=target.x-position.x,dz=target.z-position.z,distance=Math.hypot(dx,dz);
 if(distance<1e-6||maxStep<=0)return {...position};
 const step=Math.min(distance,maxStep),count=Math.max(1,Math.ceil(step/.3));
 let result={...position};
 for(let i=1;i<=count;i++){const f=step/distance*i/count,x=position.x+dx*f,z=position.z+dz*f;if(!clear(x,z,radius))break;result={x,y:position.y,z};}
 return result;
}
