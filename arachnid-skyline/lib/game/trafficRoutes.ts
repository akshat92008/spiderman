import type {StreetSegment} from './streetSegments';
import {streetPoint} from './streetSegments';

type Point={x:number;z:number};
type Directed={s:StreetSegment;forward:boolean};
export type TrafficRoute={points:Point[];distances:number[];length:number;segments:string[];tail:{segmentId:string;forward:boolean}};
type Clearance=(x:number,z:number,r:number)=>boolean;
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const start=(d:Directed):Point=>d.forward?{x:d.s.ax,z:d.s.az}:{x:d.s.bx,z:d.s.bz};
const end=(d:Directed):Point=>d.forward?{x:d.s.bx,z:d.s.bz}:{x:d.s.ax,z:d.s.az};
function lane(d:Directed,t:number){
  const offset=Math.min(d.s.width*.23,2.8);
  return streetPoint(d.s,d.forward?t:1-t,d.forward?offset:-offset);
}
function lineClear(a:Point,b:Point,clear:Clearance){
  const n=Math.max(1,Math.ceil(dist(a,b)/1.5));
  for(let i=0;i<=n;i++){const t=i/n;if(!clear(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,1.15))return false;}
  return true;
}
export function trafficRoute(seed:StreetSegment,forward:boolean,near:readonly StreetSegment[],clear:Clearance,maxSegments=6):TrafficRoute|null{
  let current:Directed={s:seed,forward};
  const first=lane(current,.18),last=lane(current,.82);
  if(!lineClear(first,last,clear))return null;
  const points=[first,last],used=new Set([seed.id]);
  while(used.size<maxSegments){
    const tip=end(current),begin=start(current);
    const choices: {d:Directed;score:number}[]=[];
    for(const s of near){
      if(used.has(s.id))continue;
      for(const forward of [true,false]){
        const d={s,forward};
        const gap=dist(tip,start(d));
        if(gap>2.5)continue;
        const next=end(d),dot=((tip.x-begin.x)*(next.x-start(d).x)+(tip.z-begin.z)*(next.z-start(d).z))/(current.s.length*s.length);
        if(dot<-.45)continue;
        choices.push({d,score:gap+(1-dot)*1.8});
      }
    }
    choices.sort((a,b)=>a.score-b.score||a.d.s.id.localeCompare(b.d.s.id));
    let chosen:Directed|undefined;
    for(const {d} of choices){
      // Lane-offset endpoints are joined with short, validated corner chords.
      const a=lane(current,.95),b=lane(d,.05),c=lane(d,.82);
      if(!lineClear(points[points.length-1],a,clear)||!lineClear(a,b,clear)||!lineClear(b,c,clear))continue;
      points.push(a,b,c);chosen=d;break;
    }
    if(!chosen)break;
    current=chosen;used.add(current.s.id);
  }
  const distances=[0];
  for(let i=1;i<points.length;i++)distances.push(distances[i-1]+dist(points[i-1],points[i]));
  return {points,distances,length:distances[distances.length-1],segments:[...used],tail:{segmentId:current.s.id,forward:current.forward}};
}
export function sampleTrafficRoute(route:TrafficRoute,distance:number){
  const d=Math.max(0,Math.min(route.length,distance));
  let i=1;
  while(i<route.distances.length-1&&route.distances[i]<d)i++;
  const a=route.points[i-1],b=route.points[i],span=route.distances[i]-route.distances[i-1];
  const t=span>1e-6?(d-route.distances[i-1])/span:0;
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,yaw:Math.atan2(b.x-a.x,b.z-a.z)};
}
export function trafficRouteClear(route:TrafficRoute,clear:Clearance){
  return route.points.every((p,i)=>i===0||lineClear(route.points[i-1],p,clear));
}
export function trafficTargetSpeed(x:number,z:number,yaw:number,speed:number,others:readonly Point[]){
  const dx=Math.sin(yaw),dz=Math.cos(yaw);
  let target=speed;
  for(const p of others){
    const rx=p.x-x,rz=p.z-z,forward=rx*dx+rz*dz,lateral=Math.abs(rx*dz-rz*dx);
    if(forward>0&&forward<13&&lateral<2.1)target=Math.min(target,speed*Math.max(0,Math.min(1,(forward-5.5)/7.5)));
  }
  return target;
}

export function extendTrafficRoute(route:TrafficRoute,streets:readonly StreetSegment[],clear:Clearance):TrafficRoute|null{
  const tail=streets.find(s=>s.id===route.tail.segmentId);
  if(!tail)return null;
  const extension=trafficRoute(tail,route.tail.forward,streets.filter(s=>s.id===tail.id||!route.segments.includes(s.id)),clear,5);
  if(!extension||extension.segments.length<2)return null;
  // The old route ends at t=.82 on its final lane, matching point 1 of the extension.
  const oldEnd=route.points[route.points.length-1];
  if(dist(oldEnd,extension.points[1])>.05)return null;
  const points=[oldEnd,...extension.points.slice(2)],distances=[0];
  for(let i=1;i<points.length;i++)distances.push(distances[i-1]+dist(points[i-1],points[i]));
  return {points,distances,length:distances[distances.length-1],segments:extension.segments,tail:extension.tail};
}

export type MovingTrafficPoint={x:number;z:number;yaw:number;speed:number;priority:number};
export function crossingTrafficSpeed(self:MovingTrafficPoint,desired:number,others:readonly MovingTrafficPoint[]){
  let target=desired;const dx=Math.sin(self.yaw),dz=Math.cos(self.yaw);
  for(const other of others){
    const ox=Math.sin(other.yaw),oz=Math.cos(other.yaw),det=dx*oz-dz*ox;if(Math.abs(det)<.55)continue;
    const rx=other.x-self.x,rz=other.z-self.z;
    if(Math.hypot(rx,rz)>27)continue;
    const t=(rx*oz-rz*ox)/det,u=(rx*dz-rz*dx)/det;
    if(t<1.1||t>14||u<-.8||u>14)continue;
    const ownETA=t/Math.max(1.5,self.speed,desired*.55),otherETA=Math.max(0,u)/Math.max(1.5,other.speed);
    if(Math.abs(ownETA-otherETA)>2.0&&u>3.5)continue;
    // Deterministic right-of-way breaks ties, while already committed vehicles clear the junction.
    if(u<3.5||otherETA<ownETA-.65||(Math.abs(ownETA-otherETA)<=.65&&other.priority<self.priority))target=Math.min(target,Math.sqrt(Math.max(0,(t-4.2)*2.8)));
  }
  return target;
}

/** Use braking distance and a hard gap cap, including stopped traffic. */
export function safeTrafficAdvance(speed:number,dt:number,gap:number,minimumGap=4.8){
 return Math.max(0,Math.min(Math.max(0,speed)*Math.max(0,dt),Math.max(0,gap-minimumGap)));
}
export function trafficLampState(speed:number,target:number,weather:'sunset'|'night'|'rain',emergency:boolean,elapsed:number){
 return {head:weather!=='sunset',tail:weather!=='sunset'||speed<.6||target<speed-.4,brake:speed<.6||target<speed-.4,emergency:emergency?Math.floor(elapsed*4)%2: -1};
}
