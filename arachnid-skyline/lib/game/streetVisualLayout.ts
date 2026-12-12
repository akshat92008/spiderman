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

export interface JunctionSignal {x:number;z:number;yaw:number}
export function junctionSignals(streets:readonly StreetSegment[],clear:(x:number,z:number,r:number)=>boolean,limit:number){
  const out:JunctionSignal[]=[],junctions:{x:number;z:number}[]=[];
  const roads=streets.filter(s=>s.width>=7);
  for(let i=0;i<roads.length;i++)for(let j=i+1;j<roads.length;j++){
    if(out.length>=limit)return out;
    const a=roads[i],b=roads[j],det=a.dx*b.dz-a.dz*b.dx;
    if(Math.abs(det)<.65)continue;
    const dx=b.ax-a.ax,dz=b.az-a.az;
    const t=(dx*b.dz-dz*b.dx)/det,u=(dx*a.dz-dz*a.dx)/det;
    if(t<-1||t>a.length+1||u<-1||u>b.length+1)continue;
    const x=a.ax+a.dx*t,z=a.az+a.dz*t;
    if(junctions.some(p=>Math.hypot(p.x-x,p.z-z)<9))continue;
    junctions.push({x,z});
    // Solve for offsets normal to both roads: works for rotated Manhattan grids.
    for(const sa of [-1,1])for(const sb of [-1,1]){
      if(out.length>=limit)return out;
      const da=sa*(a.width/2+1.05),db=sb*(b.width/2+1.05);
      const ox=(da*b.dx-db*a.dx)/det,oz=(da*b.dz-db*a.dz)/det;
      const px=x+ox,pz=z+oz;
      if(roads.some(s=>streetDistance(s,px,pz)<s.width/2+.55)||!clear(px,pz,.5))continue;
      if(out.some(p=>Math.hypot(p.x-px,p.z-pz)<4))continue;
      out.push({x:px,z:pz,yaw:Math.atan2(x-px,z-pz)});
    }
  }
  return out;
}
