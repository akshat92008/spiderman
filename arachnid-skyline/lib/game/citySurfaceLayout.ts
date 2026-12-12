import type {StreetSegment} from './streetSegments';
export type SurfaceProfile='highrise'|'neighbourhood'|'green'|'waterfront';
export function surfaceProfile(buildings:readonly {maxY:number;minY:number}[],parkFraction:number,shoreFraction:number):SurfaceProfile{
  if(shoreFraction>.22)return 'waterfront';
  if(parkFraction>.22)return 'green';
  return buildings.filter(b=>b.maxY-b.minY>65).length>Math.max(3,buildings.length*.17)?'highrise':'neighbourhood';
}
export function insideCrossStreet(x:number,z:number,dx:number,dz:number,roads:readonly StreetSegment[],margin=0){
  return roads.some(s=>{
    if(Math.abs(dx*s.dx+dz*s.dz)>.8)return false;
    const along=(x-s.ax)*s.dx+(z-s.az)*s.dz;
    if(along<-margin||along>s.length+margin)return false;
    return Math.abs((x-s.ax)*s.dz-(z-s.az)*s.dx)<s.width/2+margin;
  });
}
