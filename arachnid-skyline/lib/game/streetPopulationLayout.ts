import type {BuildingAABB} from './types';
import type {StreetSegment} from './streetSegments';
import {streetPoint} from './streetSegments';

const CELL=32;
const key=(x:number,z:number)=>x+','+z;
// Rebuilt only when the streamed building collection changes. Large structures
// use a separate list rather than exploding the number of occupied cells.
export function createStreetObstacleIndex(buildings:readonly BuildingAABB[]){
  const cells=new Map<string,BuildingAABB[]>(),large:BuildingAABB[]=[];
  for(const b of buildings){
    const x0=Math.floor(b.minX/CELL),x1=Math.floor(b.maxX/CELL);
    const z0=Math.floor(b.minZ/CELL),z1=Math.floor(b.maxZ/CELL);
    if((x1-x0+1)*(z1-z0+1)>64){large.push(b);continue;}
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
      const k=key(x,z),list=cells.get(k);
      if(list)list.push(b);else cells.set(k,[b]);
    }
  }
  return (x:number,z:number,r:number)=>{
    const found=new Set(large);
    for(let cx=Math.floor((x-r)/CELL);cx<=Math.floor((x+r)/CELL);cx++)
      for(let cz=Math.floor((z-r)/CELL);cz<=Math.floor((z+r)/CELL);cz++)
        for(const b of cells.get(key(cx,cz))??[])found.add(b);
    return found;
  };
}

// Constant world-space walking speed, independent of length of street segment.
// Pause briefly at the endpoints for a visually readable direction change.
export function pedestrianRoute(s:StreetSegment,elapsed:number,phase:number,speed:number){
  const span=s.length*.6,travel=span/Math.max(.1,speed),period=2*(travel+.6);
  const clock=((elapsed+phase*period)%period+period)%period;
  const returning=clock>=travel+.6;
  const local=clock-(returning?travel+.6:0);
  const progress=Math.min(1,local/travel);
  const t=.2+.6*(returning?1-progress:progress);
  return {t,returning,moving:local<travel};
}
export function laneIsClear(s:StreetSegment,offset:number,r:number,clear:(x:number,z:number,r:number)=>boolean){
  // Match the complete traversed interval, not just a handful of checkpoints.
  const samples=Math.max(2,Math.ceil(s.length*.7/2));
  for(let i=0;i<=samples;i++){
    const p=streetPoint(s,.15+.7*i/samples,offset);
    if(!clear(p.x,p.z,r))return false;
  }
  return true;
}
