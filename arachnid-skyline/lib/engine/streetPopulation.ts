import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3,BuildingAABB} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import type {StreetSegment} from '../game/streetSegments';
import {createStreetGraph,lanePoint,type DirectedStreet} from '../game/streetGraph';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
interface Slot {node:THREE.Group; route:DirectedStreet|null; progress:number; phase:number; mixer?:THREE.AnimationMixer; speed:number; currentSpeed:number; turn?:{from:{x:number;z:number};to:{x:number;z:number};distance:number;length:number}; deadSince?:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false,lastUpdate=0;
  let graph=createStreetGraph([]), previousSegments:StreetSegment[]|null=null;
  const routeCache=new Map<string,boolean>();
  const blockCells=new Map<string,BuildingAABB[]>(), oversized:BuildingAABB[]=[];
  const cellSize=32;
  const cellKey=(x:number,z:number)=>x+','+z;
  function indexBuildings(){
    blockCells.clear();oversized.length=0;
    for(const b of city.buildings){
      const x0=Math.floor(b.minX/cellSize),x1=Math.floor(b.maxX/cellSize),z0=Math.floor(b.minZ/cellSize),z1=Math.floor(b.maxZ/cellSize);
      if((x1-x0+1)*(z1-z0+1)>64){oversized.push(b);continue;}
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const k=cellKey(x,z),bucket=blockCells.get(k)??[];bucket.push(b);blockCells.set(k,bucket);
      }
    }
  }
  let lastStats=-Infinity;
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d')!;
  const gradient=ctx.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,'rgba(0,0,0,.52)');gradient.addColorStop(.65,'rgba(0,0,0,.28)');gradient.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
  const shadowGeometry=new THREE.PlaneGeometry(1,1);
  const shadowMaterial=new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const shadows=new THREE.InstancedMesh(shadowGeometry,shadowMaterial,highQuality?68:34);
  shadows.frustumCulled=false;shadows.count=0;shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(shadows);
  const shadowDummy=new THREE.Object3D();
  let shadowCount=0;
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
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,clip?:THREE.AnimationClip)=>{
        const node=new THREE.Group(), model=SkeletonUtils.clone(g);node.add(model);node.visible=false;group.add(node);
        const mixer=clip?new THREE.AnimationMixer(model):undefined;
        if(mixer&&clip){const action=mixer.clipAction(clip);action.time=clip.duration*((i*.618)%1);action.play();}
        arr.push({node,route:null,progress:0,phase:(i+.5)/count,mixer,speed:arr===peds?1.1+(i%5)*.12:5.5+(i%4)*.65,currentSpeed:0});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?28:14;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      const walkers=npcs.filter(n=>n.walkClip);
      const pool=walkers.length?walkers:npcs;
      if(pool.length)for(let i=0,count=highQuality?40:20;i<count;i++){const npc=pool[i%pool.length];make(npc.group,peds,count,i,npc.walkClip);}
      document.documentElement.dataset.nycAnimatedPedestrianSlots=String(peds.filter(p=>p.mixer).length);
      ready=cars.length>0||peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length&&peds.every(p=>p.mixer)?'ready':ready?'partial':'error';
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    const overlaps=(b:BuildingAABB)=>b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint));
    if(oversized.some(overlaps))return false;
    for(let cx=Math.floor((x-r)/cellSize);cx<=Math.floor((x+r)/cellSize);cx++)for(let cz=Math.floor((z-r)/cellSize);cz<=Math.floor((z+r)/cellSize);cz++){
      if(blockCells.get(cellKey(cx,cz))?.some(overlaps))return false;
    }
    return true;
  }
  function valid(route:DirectedStreet,ped:boolean){
    const k=route.segment.id+':'+route.direction+':'+ped;
    const known=routeCache.get(k);if(known!==undefined)return known;
    const ok=[.04,.18,.4,.6,.82,.96].every(t=>{const p=lanePoint(route,t,ped);return clear(p.x,p.z,ped?.35:1.1);});
    routeCache.set(k,ok);return ok;
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(previousSegments!==segments){graph=createStreetGraph(segments);previousSegments=segments;routeCache.clear();indexBuildings();for(const slot of [...cars,...peds])slot.deadSince=undefined;}
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<170).sort((a,b)=>a.d-b.d).slice(0,100);
    function assign(slots:Slot[],ped:boolean){
      const occupied=new Set<string>();
      for(const slot of slots){
        if(slot.route&&graph.byId.has(slot.route.segment.id)&&Math.hypot(slot.node.position.x-pos.x,slot.node.position.z-pos.z)<195&&
          (slot.deadSince===undefined||elapsed-slot.deadSince<3||Math.hypot(slot.node.position.x-pos.x,slot.node.position.z-pos.z)<35)){
          occupied.add(slot.route.segment.id+':'+slot.route.direction);continue;
        }
        slot.route=null;slot.turn=undefined;slot.deadSince=undefined;slot.node.visible=false;
      }
      for(const slot of slots){
        if(slot.route)continue;
        for(const {s} of list){
          const directions: (1|-1)[]=slot.phase>.5?[-1,1]:[1,-1];
          const direction=directions.find(dir=>!occupied.has(s.id+':'+dir)&&valid({segment:s,direction:dir},ped));
          if(direction===undefined)continue;
          const route={segment:s,direction};const progress=.17+.65*slot.phase;
          const p=lanePoint(route,progress,ped);
          if(slots.some(other=>other!==slot&&other.route&&Math.hypot(other.node.position.x-p.x,other.node.position.z-p.z)<(ped?1.4:6)))continue;
          slot.route=route;slot.progress=progress;slot.currentSpeed=slot.speed;slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z),p.z);
          slot.node.rotation.y=Math.atan2(s.dx*direction,s.dz*direction);
          occupied.add(s.id+':'+direction);break;
        }
      }
    }
    assign(cars,false);assign(peds,true);lastRefresh=elapsed;
  }
  function nextRoute(slot:Slot,ped:boolean){
    const route=slot.route!;const from=lanePoint(route,1,ped);
    const choices=graph.successors(route).filter(next=>{
      if(!valid(next,ped))return false;
      const to=lanePoint(next,0,ped);
      return [.2,.5,.8].every(t=>clear(from.x+(to.x-from.x)*t,from.z+(to.z-from.z)*t,ped?.3:1.05));
    });
    if(!choices.length)return false;
    const index=choices.length>1&&slot.phase>.66?1:0;
    const next=choices[index],to=lanePoint(next,0,ped);
    slot.route=next;slot.progress=0;slot.deadSince=undefined;
    const length=Math.hypot(to.x-from.x,to.z-from.z);
    if(length>.05)slot.turn={from,to,distance:0,length};
    return true;
  }
  function place(slots:Slot[],ped:boolean,elapsed:number,dt:number,pos:Vec3){
    let visible=0;
    for(const slot of slots){
      if(!slot.route){slot.node.visible=false;continue;}
      const route=slot.route,s=route.segment,dir=route.direction;
      const vx=s.dx*dir,vz=s.dz*dir;
      let desired=slot.speed;
      // Local headway with acceleration/braking; no all-world NPC queries.
      for(const other of slots){
        if(other===slot||!other.route||!other.node.visible)continue;
        const dx=other.node.position.x-slot.node.position.x,dz=other.node.position.z-slot.node.position.z;
        const ahead=dx*vx+dz*vz,lateral=Math.abs(dx*vz-dz*vx);
        if(ahead>0&&lateral<(ped?.65:2.2))desired=Math.min(desired,Math.max(0,(ahead-(ped?.9:5.5))*(ped?1.4:1.1)));
      }
      if(slot.deadSince!==undefined)desired=0;
      slot.currentSpeed=THREE.MathUtils.lerp(slot.currentSpeed,desired,1-Math.exp(-dt*(desired<slot.currentSpeed?7:2.5)));
      const step=slot.currentSpeed*dt;
      let p:{x:number;z:number},yaw=Math.atan2(vx,vz);
      if(slot.turn){
        const t=slot.turn;t.distance=Math.min(t.length,t.distance+step);
        const u=t.distance/t.length;
        p={x:THREE.MathUtils.lerp(t.from.x,t.to.x,u),z:THREE.MathUtils.lerp(t.from.z,t.to.z,u)};
        yaw=Math.atan2(t.to.x-t.from.x,t.to.z-t.from.z);
        if(u>=1)slot.turn=undefined;
      }else{
        slot.progress=Math.min(1,slot.progress+step/Math.max(1,s.length));
        p=lanePoint(route,slot.progress,ped);
        if(slot.progress>=1&&slot.deadSince===undefined&&!nextRoute(slot,ped)){
          slot.deadSince??=elapsed;slot.currentSpeed=0;
        }
      }
      slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
      if(!slot.node.visible){slot.node.position.x=p.x;slot.node.position.z=p.z;continue;}
      const ground=city.groundHeightAt!(p.x,p.z);
      slot.node.position.set(p.x,ground+.075,p.z);
      const angle=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
      slot.node.rotation.y+=angle*(1-Math.exp(-dt*9));
      if(ped&&slot.mixer)slot.mixer.update(dt*slot.currentSpeed/1.35);
      if(shadowCount<shadows.instanceMatrix.count){
        shadowDummy.position.set(p.x,ground+.09,p.z);shadowDummy.rotation.set(-Math.PI/2,0,-slot.node.rotation.y);
        shadowDummy.scale.set(ped?.85:2.75,ped?.85:5.4,1);shadowDummy.updateMatrix();shadows.setMatrixAt(shadowCount++,shadowDummy.matrix);
      }
      visible++;
    }
    return visible;
  }
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();const dt=Math.min(.05,Math.max(0,elapsed-lastUpdate));lastUpdate=elapsed;if(!ready)return;
    if(previousSegments!==segments||elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    shadowCount=0;
    const vehicles=place(cars,false,elapsed,dt,pos),pedestrians=place(peds,true,elapsed,dt,pos);
    shadows.count=shadowCount;shadows.instanceMatrix.needsUpdate=true;
    if(elapsed-lastStats>.25){
      lastStats=elapsed;
      document.documentElement.dataset.nycVehicles=String(vehicles);
      document.documentElement.dataset.nycPedestrians=String(pedestrians);
      document.documentElement.dataset.nycConnectedRoutes=String(cars.filter(s=>s.route&&graph.successors(s.route).length).length);
    }
  },dispose(){disposed=true;for(const slot of peds){slot.mixer?.stopAllAction();if(slot.mixer)slot.mixer.uncacheRoot(slot.mixer.getRoot());}templates.forEach(t=>group.add(t));shadows.dispose();release(group);root.remove(group);}};
}
