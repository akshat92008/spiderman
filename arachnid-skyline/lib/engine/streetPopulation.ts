import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3,BuildingAABB} from '../game/types';
import {advanceStreetProgress,streetIsClear} from '../game/streetPatrol';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
interface Slot {node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number;t:number;direction:number;police:boolean;speed:number;blockers:BuildingAABB[];mixer?:THREE.AnimationMixer;walk?:THREE.AnimationAction}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false,lastTime=0;
  let lastTime=-1,lastDiagnostics=-Infinity,lastSegments:StreetSegment[]|null=null;
  let lastPlayer:Vec3|null=null,playerSpeed=0;
  let obstacles=createStreetObstacleIndex(city.buildings);
  let lastBuildings:typeof city.buildings[number][]=[];
  function release(g:THREE.Object3D){
    const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>(),sk=new Set<THREE.Skeleton>();
    g.traverse(o=>{if(o instanceof THREE.SkinnedMesh)sk.add(o.skeleton);if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);}}});
    sk.forEach(s=>s.dispose());gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  function start(){
    if(started)return;started=true;
    Promise.all([loadVehicleTemplates(false),loadNpcTemplates(false)]).then(([vehicles,npcs])=>{
      const source=[...vehicles.templates,...npcs.map(n=>n.group)];
      if(disposed){const tmp=new THREE.Group();source.forEach(g=>tmp.add(g));release(tmp);return;}
      templates.push(...source);
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,police=false,clips:THREE.AnimationClip[]=[])=>{
        const node=new THREE.Group();const model=SkeletonUtils.clone(g);node.add(model);node.visible=false;group.add(node);
        const clip=clips.find(c=>/walk|locomotion/i.test(c.name));
        const mixer=clip?new THREE.AnimationMixer(model):undefined;
        const walk=clip&&mixer?mixer.clipAction(clip).play():undefined;
        arr.push({node,segment:null,offset:0,phase:(i+.5)/count,t:.5,direction:i%2?1:-1,police,speed:0,blockers:[],mixer,walk});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?12:8;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i,tpl===vehicles.policeTemplate);
      }
      if(npcs.length)for(let i=0,count=highQuality?18:10;i<count;i++)make(npcs[i%npcs.length].group,peds,count,i,npcs[i%npcs.length].kind==='police',npcs[i%npcs.length].clips);
      ready=cars.length>0&&peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=ready?'ready':'error';
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  const localBlockers=(s:StreetSegment)=>city.buildings.filter(b=>b.maxX>=Math.min(s.ax,s.bx)-s.width-4&&b.minX<=Math.max(s.ax,s.bx)+s.width+4&&b.maxZ>=Math.min(s.az,s.bz)-s.width-4&&b.minZ<=Math.max(s.az,s.bz)+s.width+4);
  const clear=(x:number,z:number,r:number,blockers:BuildingAABB[])=>streetIsClear(city,x,z,r,blockers);
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const changed=lastSegments!==segments||lastBuildings.length!==city.buildings.length||lastBuildings.some((b,i)=>b!==city.buildings[i]);
    if(changed){obstacles=createStreetObstacleIndex(city.buildings);lastBuildings=city.buildings.slice();lastSegments=segments;}
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&list.some(o=>o.s.id===slot.segment!.id&&o.d<125)&&(!changed||laneIsClear(slot.segment,slot.offset,ped?.35:1.15,clear))){
          slot.blockers=localBlockers(slot.segment);taken.add(slot.segment.id);continue;
        }
        slot.segment=null;slot.node.visible=false;slot.walkTime=undefined;slot.yieldFactor=1;
      }
      for(const slot of slots){
        if(slot.segment)continue;
        for(const {s} of list){
          if(taken.has(s.id))continue;
          const offset=ped?s.width/2+1.25:Math.min(s.width*.23,2.8);
          const side=slot.phase>.5?-1:1;
          const options=[offset*side,-offset*side];
          const blockers=localBlockers(s);
          const lane=options.find(o=>[.15,.24,.33,.42,.5,.58,.67,.76,.85].every(t=>{const p=streetPoint(s,t,o);return clear(p.x,p.z,ped?.35:1.15,blockers);}));
          if(lane===undefined)continue;
          slot.segment=s;slot.offset=lane;slot.t=.2+.6*slot.phase;slot.speed=0;slot.blockers=blockers;taken.add(s.id);break;
        }
      }
    }
    // Keep active vehicles on their actual route even after its first segment leaves the local list.
    const taken=new Set<string>();
    const near=list.map(o=>o.s);
    const knownIds=changed?new Set(segments.map(s=>s.id)):null;
    for(const slot of cars){
      const route=slot.drive;
      if(route){
        const p=sampleTrafficRoute(route,slot.driveDistance??0);
        const valid=!changed||(route.segments.every(id=>knownIds!.has(id))&&trafficRouteClear(route,clear));
        if(valid&&Math.hypot(p.x-pos.x,p.z-pos.z)<185&&!mayRecycleTraffic(route.length-(slot.driveDistance??0),slot.driveSpeed??0,Math.hypot(p.x-pos.x,p.z-pos.z))){route.segments.forEach(id=>taken.add(id));continue;}
      }
      slot.drive=undefined;slot.segment=null;slot.node.visible=false;slot.driveSpeed=0;
    }
    for(const slot of cars){
      if(slot.drive)continue;
      for(const {s} of list){
        if(taken.has(s.id))continue;
        const route=trafficRoute(s,slot.phase>.5,near.filter(n=>!taken.has(n.id)),clear);
        if(!route)continue;
        const distance=Math.min(route.length*.55,route.length*slot.phase);
        const p=sampleTrafficRoute(route,distance);
        // Avoid spawning on the player's doorstep or on another occupied lane.
        if(Math.hypot(p.x-pos.x,p.z-pos.z)<15||cars.some(c=>c!==slot&&c.drive&&Math.hypot(c.node.position.x-p.x,c.node.position.z-p.z)<8))continue;
        slot.drive=route;slot.driveDistance=distance;slot.driveSpeed=0;slot.segment=s;slot.nextExtension=0;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);slot.node.rotation.y=p.yaw;
        route.segments.forEach(id=>taken.add(id));break;
      }
    }
    assign(peds,true);lastRefresh=elapsed;
  }
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();if(!ready)return;
    const dt=Math.min(.1,Math.max(0,elapsed-lastTime));lastTime=elapsed;
    let fleeing=0,policeResponding=0,animatedPedestrians=0;
    const dt=lastTime<0?0:Math.max(0,Math.min(.1,elapsed-lastTime));lastTime=elapsed;
    if(lastPlayer&&dt>.001)playerSpeed=playerSpeed*.7+Math.min(30,Math.hypot(pos.x-lastPlayer.x,pos.z-lastPlayer.z)/dt)*.3;
    lastPlayer={...pos};
    if(lastSegments!==segments||elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        const previous=streetPoint(s,slot.t,slot.offset);
        const danger=(city.streetThreats??[]).find(e=>Math.hypot(e.x-previous.x,e.z-previous.z)<19&&Math.abs(e.y-city.groundHeightAt!(previous.x,previous.z))<4);
        let desired=ped?1.25:5.5;
        if(danger){
          if(slot.police){desired=0;policeResponding++;}
          else if(ped){
            desired=3.2;fleeing++;
            const away=(previous.x-danger.x)*s.dx+(previous.z-danger.z)*s.dz;
            slot.direction=away>0?1:-1;
          }else desired=1.4;
        }
        if(!ped){
          // Yield to the player and vehicles occupying the same forward corridor.
          const ahead=(x:number,z:number)=>{const dx=x-previous.x,dz=z-previous.z;return (dx*s.dx+dz*s.dz)*slot.direction>0&&Math.abs(-dx*s.dz+dz*s.dx)<2.3&&Math.hypot(dx,dz)<7;};
          if((Math.abs(pos.y-city.groundHeightAt!(previous.x,previous.z))<2.2&&ahead(pos.x,pos.z))||cars.some(other=>other!==slot&&other.node.visible&&ahead(other.node.position.x,other.node.position.z)))desired=0;
        }
        slot.speed+=(desired-slot.speed)*Math.min(1,dt*5);
        const next=advanceStreetProgress(slot.t,slot.direction,slot.speed,s.length,dt);
        const p=streetPoint(s,next.t,slot.offset);
        if(!clear(p.x,p.z,ped?.35:1.15,slot.blockers)){slot.direction*=-1;slot.speed=0;continue;}
        slot.t=next.t;slot.direction=next.direction;
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        const yaw=ped&&slot.police&&danger?Math.atan2(danger.x-p.x,danger.z-p.z):Math.atan2(s.dx,s.dz)+(slot.direction<0?Math.PI:0);
        const diff=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
        slot.node.rotation.y+=diff*Math.min(1,dt*8);
        if(slot.walk&&slot.mixer){slot.walk.setEffectiveTimeScale(slot.speed/1.25);slot.mixer.update(dt);animatedPedestrians++;}visible++;
      }
      return visible;
    }
    document.documentElement.dataset.nycVehicles=String(place(cars,false));
    document.documentElement.dataset.nycPedestrians=String(place(peds,true));
    document.documentElement.dataset.nycFleeing=String(fleeing);
    document.documentElement.dataset.nycPoliceResponse=String(policeResponding);
    document.documentElement.dataset.nycAnimatedPedestrians=String(animatedPedestrians);
  },dispose(){disposed=true;for(const slot of peds){slot.mixer?.stopAllAction();}templates.forEach(t=>group.add(t));release(group);root.remove(group);}};
}
