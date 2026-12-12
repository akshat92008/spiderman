import type { StreetSegment } from './streetSegments';
import { streetPoint } from './streetSegments';

export function streetDistance(s:StreetSegment,x:number,z:number){
  const t=Math.max(0,Math.min(s.length,(x-s.ax)*s.dx+(z-s.az)*s.dz));
  return Math.hypot(x-s.ax-t*s.dx,z-s.az-t*s.dz);
}

// Only street-facing ground-floor walls should carry shop fronts.
export function isStreetFront(x:number,z:number,nx:number,nz:number,streets:readonly StreetSegment[]){
  return streets.some(s=>{
    const t=Math.max(0,Math.min(s.length,(x-s.ax)*s.dx+(z-s.az)*s.dz));
    const dx=s.ax+t*s.dx-x,dz=s.az+t*s.dz-z,d=Math.hypot(dx,dz);
    return d>.1&&d>=s.width*.5-.5&&d<=s.width*.5+7&&
      (dx*nx+dz*nz)/d>.65&&Math.abs(s.dx*nx+s.dz*nz)<.55;
  });
}

export interface StreetFurnitureSpot {
  x:number;z:number;yaw:number;kind:'bench'|'bin'|'bollard';side:number;
}
export function streetFurniture(streets:readonly StreetSegment[],clear:(x:number,z:number,r:number)=>boolean,limit:number){
  const result:StreetFurnitureSpot[]=[];
  for(const s of streets){
    if(s.length<24||s.width<7)continue;
    for(const side of [-1,1]){
      if(result.length>=limit)return result;
      const kind:StreetFurnitureSpot['kind']=result.length%4===0?'bench':result.length%4===1?'bin':'bollard';
      const t=side===1?.35:.65;
      const p=streetPoint(s,t,side*(s.width*.5+1.9));
      const r=kind==='bench'?1.05:.45;
      if(streets.some(other=>streetDistance(other,p.x,p.z)<other.width*.5+r+.2))continue;
      if(result.some(other=>Math.hypot(other.x-p.x,other.z-p.z)<5))continue;
      if(!clear(p.x,p.z,r))continue;
      result.push({...p,side,kind,yaw:-Math.atan2(s.dz,s.dx)+(side===1?0:Math.PI)});
    }
  }
  return result;
}
