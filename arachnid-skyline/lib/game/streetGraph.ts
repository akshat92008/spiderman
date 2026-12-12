import {streetPoint,type StreetSegment} from './streetSegments';

export type DirectedStreet={segment:StreetSegment;direction:1|-1};
type Point={x:number;z:number};
const point=(s:StreetSegment,atEnd:boolean):Point=>atEnd?{x:s.bx,z:s.bz}:{x:s.ax,z:s.az};
const key=(x:number,z:number)=>Math.floor(x/3)+','+Math.floor(z/3);
export function laneOffset(route:DirectedStreet,pedestrian:boolean){
  const s=route.segment;
  return route.direction*(pedestrian?s.width/2+1.05:Math.min(s.width*.24,2.8));
}
export function lanePoint(route:DirectedStreet,t:number,pedestrian:boolean){
  return streetPoint(route.segment,route.direction===1?t:1-t,laneOffset(route,pedestrian));
}
export function createStreetGraph(segments:StreetSegment[]){
  const buckets=new Map<string,DirectedStreet[]>();
  const byId=new Map(segments.map(s=>[s.id,s]));
  for(const s of segments)for(const direction of [1,-1] as const){
    const p=point(s,direction===-1),k=key(p.x,p.z);
    const list=buckets.get(k)??[];list.push({segment:s,direction});buckets.set(k,list);
  }
  const cache=new Map<string,DirectedStreet[]>();
  function successors(route:DirectedStreet):DirectedStreet[]{
    const id=route.segment.id+':'+route.direction;
    const cached=cache.get(id);if(cached)return cached;
    const s=route.segment,p=point(s,route.direction===1),bx=Math.floor(p.x/3),bz=Math.floor(p.z/3);
    const candidates:DirectedStreet[]=[];
    for(let x=bx-1;x<=bx+1;x++)for(let z=bz-1;z<=bz+1;z++)for(const next of buckets.get(x+','+z)??[]){
      if(next.segment.id===s.id)continue;
      const q=point(next.segment,next.direction===-1);
      if(Math.hypot(q.x-p.x,q.z-p.z)>2.5)continue;
      const dot=(s.dx*next.segment.dx+s.dz*next.segment.dz)*route.direction*next.direction;
      if(dot<-.6)continue;
      candidates.push(next);
    }
    candidates.sort((a,b)=>alignment(route,b)-alignment(route,a)||a.segment.id.localeCompare(b.segment.id));
    cache.set(id,candidates);return candidates;
  }
  return {successors,byId};
}
function alignment(a:DirectedStreet,b:DirectedStreet){
  return (a.segment.dx*b.segment.dx+a.segment.dz*b.segment.dz)*a.direction*b.direction;
}
