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

/** Local road query for repeated surface clipping; retain exact segment tests at call sites. */
export function createRoadSurfaceIndex(roads:readonly StreetSegment[],cell=24){
 const grid=new Map<string,StreetSegment[]>();
 for(const s of roads){
   const pad=s.width/2+5;
   for(let x=Math.floor((Math.min(s.ax,s.bx)-pad)/cell);x<=Math.floor((Math.max(s.ax,s.bx)+pad)/cell);x++)
    for(let z=Math.floor((Math.min(s.az,s.bz)-pad)/cell);z<=Math.floor((Math.max(s.az,s.bz)+pad)/cell);z++){
     const key=x+':'+z,arr=grid.get(key);if(arr)arr.push(s);else grid.set(key,[s]);
    }
 }
 return (x:number,z:number):readonly StreetSegment[]=>grid.get(Math.floor(x/cell)+':'+Math.floor(z/cell))??[];
}
