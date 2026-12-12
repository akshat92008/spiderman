import type {StreetSegment} from './streetSegments';

export interface Approach {segment:StreetSegment; end:0|1}
export interface Junction {id:string;x:number;z:number;approaches:Approach[];signal:boolean}
export type StreetGraph=Map<string,Junction>;
export const approachKey=(s:StreetSegment,end:0|1)=>s.id+':'+end;

// Match nearby endpoints in a small spatial grid. Do not connect crossing roads
// whose source geometry has no shared endpoint (e.g. grade-separated roads).
export function buildStreetGraph(segments:StreetSegment[]):StreetGraph{
  const size=2.5,buckets=new Map<string,Junction[]>(),graph:StreetGraph=new Map();
  const nodes:Junction[]=[];
  for(const s of segments)for(const end of [0,1] as const){
    const x=end?s.bx:s.ax,z=end?s.bz:s.az,ix=Math.floor(x/size),iz=Math.floor(z/size);
    let nearest:Junction|undefined,dist=1.8;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const n of buckets.get((ix+a)+'_'+(iz+b))??[]){
      const d=Math.hypot(n.x-x,n.z-z);if(d<dist){nearest=n;dist=d;}
    }
    if(!nearest){
      nearest={id:'j'+Math.round(x*10)+'_'+Math.round(z*10),x,z,approaches:[],signal:false};
      const key=ix+'_'+iz;const bucket=buckets.get(key)??[];bucket.push(nearest);buckets.set(key,bucket);nodes.push(nearest);
    }
    nearest.approaches.push({segment:s,end});graph.set(approachKey(s,end),nearest);
  }
  for(const n of nodes){
    n.signal=n.approaches.length>=3&&n.approaches.some(a=>n.approaches.some(b=>Math.abs(a.segment.dx*b.segment.dx+a.segment.dz*b.segment.dz)<.65));
  }
  return graph;
}
export function signalPhase(j:Junction,elapsed:number):number{
  // 12 seconds per direction with a two-second all-red clearance interval.
  const offset=((Math.round(j.x)*17+Math.round(j.z)*31)%28+28)%28;
  return ((elapsed+offset)%28+28)%28;
}
export function trafficGreen(j:Junction,s:StreetSegment,elapsed:number):boolean{
  if(!j.signal)return true;
  const phase=signalPhase(j,elapsed);
  return Math.abs(s.dx)>=Math.abs(s.dz)?phase<12:phase>=14&&phase<26;
}
export function crossingWindow(j:Junction,s:StreetSegment,elapsed:number):number{
  if(!j.signal)return 0;
  const phase=signalPhase(j,elapsed);
  if(Math.abs(s.dx)>=Math.abs(s.dz))return phase>=14&&phase<26?26-phase:0;
  return phase<12?12-phase:0;
}
export function onwardApproaches(j:Junction,current:StreetSegment,dir:number):Approach[]{
  return j.approaches.filter(a=>a.segment.id!==current.id).sort((a,b)=>{
    const alignment=(v:Approach)=>(v.segment.dx*current.dx+v.segment.dz*current.dz)*dir*(v.end?-1:1);
    return alignment(b)-alignment(a);
  });
}
