import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
import {createStreetObstacleIndex,pedestrianRoute,laneIsClear} from '../game/streetPopulationLayout';
interface Slot {node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number; mixer?:THREE.AnimationMixer; walk?:THREE.AnimationAction; idle?:THREE.AnimationAction; playing?:THREE.AnimationAction; speed:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
  let lastTime=-1,lastDiagnostics=-Infinity,lastSegments:StreetSegment[]|null=null;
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
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,walkClip?:THREE.AnimationClip,idleClip?:THREE.AnimationClip)=>{
        const node=new THREE.Group(),clone=SkeletonUtils.clone(g);
        node.add(clone);node.visible=false;group.add(node);
        const slot:Slot={node,segment:null,offset:0,phase:(i+.5)/count,speed:1.05+(i%5)*.11};
        if(walkClip||idleClip){
          slot.mixer=new THREE.AnimationMixer(clone);
          if(walkClip)slot.walk=slot.mixer.clipAction(walkClip);
          if(idleClip)slot.idle=slot.mixer.clipAction(idleClip);
        }
        arr.push(slot);
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?12:8;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      if(npcs.length)for(let i=0,count=highQuality?18:10;i<count;i++){
        const n=npcs[i%npcs.length];make(n.group,peds,count,i,n.walkClip,n.idleClip);
      }
      ready=cars.length+peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length?'ready':'error';
      document.documentElement.dataset.nycAnimatedNpcTemplates=String(npcs.filter(n=>n.walkClip||n.idleClip).length);
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    for(const b of obstacles(x,z,r))if(b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)))return false;
    return true;
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const changed=lastSegments!==segments||lastBuildings.length!==city.buildings.length||lastBuildings.some((b,i)=>b!==city.buildings[i]);
    if(changed){obstacles=createStreetObstacleIndex(city.buildings);lastBuildings=city.buildings.slice();lastSegments=segments;}
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&list.some(o=>o.s.id===slot.segment!.id&&o.d<125)&&(!changed||laneIsClear(slot.segment,slot.offset,ped?.35:1.15,clear))){
          taken.add(slot.segment.id);continue;
        }
        slot.segment=null;slot.node.visible=false;
      }
      for(const slot of slots){
        if(slot.segment)continue;
        for(const {s} of list){
          if(taken.has(s.id))continue;
          const offset=ped?s.width/2+1.25:Math.min(s.width*.23,2.8);
          const side=slot.phase>.5?-1:1;
          const options=[offset*side,-offset*side];
          const lane=options.find(o=>laneIsClear(s,o,ped?.35:1.15,clear));
          if(lane===undefined)continue;
          slot.segment=s;slot.offset=lane;taken.add(s.id);break;
        }
      }
    }
    assign(cars,false);assign(peds,true);lastRefresh=elapsed;
  }
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();if(!ready)return;
    const dt=lastTime<0?0:Math.max(0,Math.min(.1,elapsed-lastTime));lastTime=elapsed;
    if(lastSegments!==segments||elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        // Short, bounded ambient routes, not a full road-graph traffic simulation.
        const wave=(elapsed*5.5/Math.max(14,s.length)+slot.phase)%2;
        const route=ped&&slot.walk?pedestrianRoute(s,elapsed,slot.phase,slot.speed):null;
        const t=ped?(route?.t??(.2+.6*slot.phase)):.15+.7*(wave<=1?wave:2-wave);
        const p=streetPoint(s,t,slot.offset);
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        const yaw=Math.atan2(s.dx,s.dz)+((ped?route?.returning:wave>1)?Math.PI:0);
        const turn=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
        slot.node.rotation.y+=Math.max(-dt*9,Math.min(dt*9,turn));
        const next=route?.moving?slot.walk:slot.idle;
        if(next!==slot.playing){slot.playing?.fadeOut(.15);next?.reset().fadeIn(.15).play();slot.playing=next;}
        if(slot.mixer)slot.mixer.update(dt);
        visible++;
      }
      return visible;
    }
    const vehicles=place(cars,false),pedestrians=place(peds,true);
    if(elapsed-lastDiagnostics>.5){
      document.documentElement.dataset.nycVehicles=String(vehicles);
      document.documentElement.dataset.nycPedestrians=String(pedestrians);
      document.documentElement.dataset.nycWalkingPedestrians=String(peds.filter(s=>s.node.visible&&s.walk&&s.playing===s.walk).length);
      lastDiagnostics=elapsed;
    }
  },dispose(){disposed=true;for(const s of peds){s.mixer?.stopAllAction();if(s.mixer)s.mixer.uncacheRoot(s.mixer.getRoot());}templates.forEach(t=>group.add(t));release(group);root.remove(group);}};
}
