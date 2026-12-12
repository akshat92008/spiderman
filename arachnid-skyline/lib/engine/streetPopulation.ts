import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
import {createStreetObstacleIndex,pedestrianRoute,laneIsClear} from '../game/streetPopulationLayout';
import {trafficRoute,sampleTrafficRoute,trafficRouteClear,trafficTargetSpeed,crossingTrafficSpeed,extendTrafficRoute,type TrafficRoute} from '../game/trafficRoutes';
import {pedestrianYield,mayRecycleTraffic} from '../game/cityImmersion';
import {approachKey,buildStreetGraph,trafficGreen,crossingWindow,type StreetGraph} from '../game/streetGraph';
interface Slot {police:boolean;node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number; mixer?:THREE.AnimationMixer; walk?:THREE.AnimationAction; run?:THREE.AnimationAction; idle?:THREE.AnimationAction; playing?:THREE.AnimationAction; speed:number; drive?:TrafficRoute; driveDistance?:number; driveSpeed?:number; walkTime?:number; yieldFactor?:number; nextExtension?:number;crossTarget?:number;crossAt?:number;crossCooldown?:number;animationDebt?:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let graph:StreetGraph=new Map(),roadById=new Map<string,StreetSegment>();
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d')!;const shade=ctx.createRadialGradient(32,32,4,32,32,31);shade.addColorStop(0,'rgba(10,15,18,.49)');shade.addColorStop(.55,'rgba(10,15,18,.23)');shade.addColorStop(1,'rgba(10,15,18,0)');ctx.fillStyle=shade;ctx.fillRect(0,0,64,64);
  const shadowTexture=new THREE.CanvasTexture(shadowCanvas),shadowGeometry=new THREE.PlaneGeometry(1,1),shadowMaterial=new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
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
    Promise.allSettled([loadVehicleTemplates(false),loadNpcTemplates(false)]).then(([v,n])=>{
      const vehicles=v.status==='fulfilled'?v.value:{templates:[],taxiTemplate:null,policeTemplate:null};
      const npcs=n.status==='fulfilled'?n.value:[];
      const source=[...vehicles.templates,...npcs.map(n=>n.group)];
      if(disposed){const tmp=new THREE.Group();source.forEach(g=>tmp.add(g));release(tmp);return;}
      templates.push(...source);
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,walkClip?:THREE.AnimationClip,idleClip?:THREE.AnimationClip,police=false,runClip?:THREE.AnimationClip)=>{
        const node=new THREE.Group(),clone=SkeletonUtils.clone(g);
        node.add(clone);
        const shadow=new THREE.Mesh(shadowGeometry,shadowMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=-.025;shadow.scale.set(arr===cars?3.2:1.05,arr===cars?5.6:1.05,1);node.add(shadow);
        node.visible=false;group.add(node);
        const slot:Slot={police,node,segment:null,offset:0,phase:(i+.5)/count,speed:1.05+(i%5)*.11};
        if(walkClip||idleClip||runClip){
          slot.mixer=new THREE.AnimationMixer(clone);
          if(walkClip)slot.walk=slot.mixer.clipAction(walkClip);
          if(runClip)slot.run=slot.mixer.clipAction(runClip);
          if(idleClip)slot.idle=slot.mixer.clipAction(idleClip);
        }
        arr.push(slot);
      };
      const civilian=vehicles.templates.filter(g=>g!==vehicles.taxiTemplate&&g!==vehicles.policeTemplate);
      const fleet=civilian.length?civilian:vehicles.templates;
      document.documentElement.dataset.nycVehicleTemplates=String(vehicles.templates.length);
      if(fleet.length)for(let i=0,count=highQuality?28:14;i<count;i++){
        const tpl=(i%5===0?vehicles.taxiTemplate:i%11===0?vehicles.policeTemplate:null)??fleet[i%fleet.length];make(tpl,cars,count,i,undefined,undefined,tpl===vehicles.policeTemplate);
      }
      const walkers=npcs.filter(n=>n.walkClip);
      const population=walkers.length?walkers:npcs;
      if(population.length)for(let i=0,count=highQuality?40:20;i<count;i++){
        const n=population[i%population.length];make(n.group,peds,count,i,n.walkClip,n.idleClip,n.kind==='police',n.runClip);
      }
      ready=cars.length+peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length&&peds.every(s=>s.walk)?'ready':ready?'partial':'error';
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
    if(changed){if(lastSegments!==segments){graph=buildStreetGraph(segments);roadById=new Map(segments.map(s=>[s.id,s]));}obstacles=createStreetObstacleIndex(city.buildings);lastBuildings=city.buildings.slice();lastSegments=segments;}
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&list.some(o=>o.s.id===slot.segment!.id&&o.d<125)&&(!changed||laneIsClear(slot.segment,slot.offset,ped?.35:1.15,clear))){
          taken.add(slot.segment.id);continue;
        }
        slot.segment=null;slot.node.visible=false;slot.walkTime=undefined;slot.yieldFactor=1;slot.crossTarget=undefined;slot.crossAt=undefined;slot.crossCooldown=4;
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
    const dt=lastTime<0?0:Math.max(0,Math.min(.1,elapsed-lastTime));lastTime=elapsed;
    if(lastPlayer&&dt>.001)playerSpeed=playerSpeed*.7+Math.min(30,Math.hypot(pos.x-lastPlayer.x,pos.z-lastPlayer.z)/dt)*.3;
    lastPlayer={...pos};
    if(lastSegments!==segments||elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    let fleeing=0,policeResponding=0;
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        // Short, bounded ambient routes, not a full road-graph traffic simulation.
        const wave=(elapsed*5.5/Math.max(14,s.length)+slot.phase)%2;
        const danger=(city.streetThreats??[]).find(e=>Math.hypot(e.x-slot.node.position.x,e.z-slot.node.position.z)<19&&Math.abs(e.y-slot.node.position.y)<4);
        const factor=danger?(slot.police?0:2.3):pedestrianYield(Math.hypot(slot.node.position.x-pos.x,slot.node.position.z-pos.z),Math.abs(slot.node.position.y-pos.y),playerSpeed);
        if(danger){if(slot.police)policeResponding++;else fleeing++;}
        slot.yieldFactor=(slot.yieldFactor??1)+Math.max(-dt*4,Math.min(dt*2,factor-(slot.yieldFactor??1)));
        slot.walkTime=(slot.walkTime??elapsed)+dt*slot.yieldFactor;
        const route=ped?pedestrianRoute(s,slot.walkTime,slot.phase,slot.speed):null;
        let t=ped?(route?.t??(.2+.6*slot.phase)):.15+.7*(wave<=1?wave:2-wave);
        slot.crossCooldown=Math.max(0,(slot.crossCooldown??4)-dt);
        const endpoint:0|1=t<.5?0:1,j=graph.get(approachKey(s,endpoint));
        if(ped&&slot.walk&&slot.crossTarget===undefined&&!danger&&!route?.moving&&j?.signal&&Math.min(t,1-t)*s.length<7&&(slot.crossCooldown??0)===0){
          const duration=Math.abs(slot.offset)*2/1.8+1,center=streetPoint(s,t,0);
          if(crossingWindow(j,s,elapsed)>duration&&laneIsClear(s,-slot.offset,.35,clear)&&!cars.some(c=>c.drive&&Math.hypot(c.node.position.x-center.x,c.node.position.z-center.z)<16)&&[.25,.5,.75].every(v=>{const p=streetPoint(s,t,slot.offset*(1-2*v));return clear(p.x,p.z,.4);})){slot.crossTarget=-slot.offset;slot.crossAt=t;}
        }
        const crossing=slot.crossTarget!==undefined;
        let crossDir=0;if(crossing){t=slot.crossAt!;slot.walkTime-=dt*slot.yieldFactor;crossDir=Math.sign(slot.crossTarget!-slot.offset);slot.offset+=crossDir*Math.min(Math.abs(slot.crossTarget!-slot.offset),1.8*dt);if(Math.abs(slot.offset-slot.crossTarget!)<.02){slot.offset=slot.crossTarget!;slot.crossTarget=undefined;slot.crossAt=undefined;slot.crossCooldown=18;}}
        const p=streetPoint(s,t,slot.offset);
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        const yaw=crossing?Math.atan2(-s.dz*crossDir,s.dx*crossDir):slot.police&&danger?Math.atan2(danger.x-p.x,danger.z-p.z):Math.atan2(s.dx,s.dz)+((ped?route?.returning:wave>1)?Math.PI:0);
        const turn=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
        slot.node.rotation.y+=Math.max(-dt*9,Math.min(dt*9,turn));
        const fleeingRun=!!danger&&!slot.police&&slot.yieldFactor>1.35;
        const next=crossing?slot.walk:route?.moving&&slot.yieldFactor>.12?(fleeingRun?slot.run??slot.walk:slot.walk)??slot.idle:slot.idle??slot.walk;
        if(slot.walk)slot.walk.timeScale=Math.max(.15,slot.yieldFactor);
        if(slot.run)slot.run.timeScale=Math.max(.45,Math.min(1.35,slot.speed*slot.yieldFactor/3.2));
        if(next!==slot.playing){slot.playing?.fadeOut(.15);next?.reset().fadeIn(.15).play();slot.playing=next;}
        if(slot.mixer){slot.animationDebt=(slot.animationDebt??0)+dt;const distance=Math.hypot(p.x-pos.x,p.z-pos.z),interval=distance<30?0:distance<70?1/20:1/8;if(slot.animationDebt>=interval){slot.mixer.update(slot.animationDebt);slot.animationDebt=0;}}
        visible++;
      }
      return visible;
    }
    const positions=cars.filter(s=>s.drive).map(s=>({slot:s,x:s.node.position.x,z:s.node.position.z,yaw:s.node.rotation.y,speed:s.driveSpeed??0,priority:s.phase}));
    city.trafficVehicles=cars.filter(slot=>slot.node.visible).map(slot=>({x:slot.node.position.x,z:slot.node.position.z}));
    let vehicles=0;
    for(const slot of cars){
      let route=slot.drive;
      if(!route){slot.node.visible=false;continue;}
      let distance=slot.driveDistance??0;
      if(route.length-distance<.3&&elapsed>=(slot.nextExtension??0)){
        slot.nextExtension=elapsed+2;
        const reserved=new Set(cars.filter(c=>c!==slot&&c.drive).flatMap(c=>c.drive!.segments));
        const next=extendTrafficRoute(route,segments.filter(s=>!reserved.has(s.id)||s.id===route!.tail.segmentId),clear);
        if(next){slot.drive=route=next;slot.driveDistance=distance=0;}
      }
      const here=sampleTrafficRoute(route,distance);
      const cruise=5.2+slot.phase*2.4;
      const ground=city.groundHeightAt!(here.x,here.z);
      const blockers=positions.filter(p=>p.slot!==slot).map(p=>({x:p.x,z:p.z}));
      if(Math.abs(pos.y-ground)<2.5)blockers.push({x:pos.x,z:pos.z});
      if(city.pursuitVehicle)blockers.push({x:city.pursuitVehicle.x,z:city.pursuitVehicle.z});
      const danger=(city.streetThreats??[]).some(e=>Math.hypot(e.x-here.x,e.z-here.z)<19&&Math.abs(e.y-ground)<4);
      if(danger&&slot.police)policeResponding++;
      const crossing=crossingTrafficSpeed({...here,speed:slot.driveSpeed??0,priority:slot.phase},cruise,positions.filter(p=>p.slot!==slot));
      let signalSpeed=cruise;
      const vx=Math.sin(here.yaw),vz=Math.cos(here.yaw);
      for(const id of route.segments){const s=roadById.get(id);if(!s)continue;for(const end of [0,1] as const){const j=graph.get(approachKey(s,end));if(!j?.signal||trafficGreen(j,s,elapsed))continue;const dx=j.x-here.x,dz=j.z-here.z,ahead=dx*vx+dz*vz,lateral=Math.abs(dx*vz-dz*vx),alignment=(s.dx*vx+s.dz*vz)*(end?1:-1);if(alignment>.65&&ahead>4.7&&ahead<16&&lateral<s.width*.5+2)signalSpeed=Math.min(signalSpeed,Math.sqrt(Math.max(0,(ahead-5.5)*5)));}}
      for(const ped of peds){if(ped.crossTarget===undefined||!ped.node.visible)continue;const dx=ped.node.position.x-here.x,dz=ped.node.position.z-here.z,forward=dx*vx+dz*vz;if(forward>0&&forward<15&&Math.abs(dx*vz-dz*vx)<4)signalSpeed=Math.min(signalSpeed,Math.sqrt(Math.max(0,(forward-5)*4)));}
      const target=Math.min(signalSpeed,crossing,danger?(slot.police?0:1.4):cruise,trafficTargetSpeed(here.x,here.z,here.yaw,cruise,blockers),Math.sqrt(Math.max(0,(route.length-distance)*4)));
      const speed=slot.driveSpeed??0;
      slot.driveSpeed=Math.max(0,speed+Math.max(-dt*5,Math.min(dt*2,target-speed)));
      slot.driveDistance=Math.min(route.length,distance+slot.driveSpeed*dt);
      const p=sampleTrafficRoute(route,slot.driveDistance),look=sampleTrafficRoute(route,slot.driveDistance+1.7);
      slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
      const yaw=Math.hypot(look.x-p.x,look.z-p.z)>.05?Math.atan2(look.x-p.x,look.z-p.z):p.yaw;
      const turn=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
      slot.node.rotation.y+=Math.max(-dt*3,Math.min(dt*3,turn));
      slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
      if(slot.node.visible)vehicles++;
    }
    const pedestrians=place(peds,true);
    if(elapsed-lastDiagnostics>.5){
      document.documentElement.dataset.nycVehicles=String(vehicles);
      document.documentElement.dataset.nycPedestrians=String(pedestrians);
      document.documentElement.dataset.nycWalkingPedestrians=String(peds.filter(s=>s.node.visible&&s.walk&&s.playing===s.walk).length);
      document.documentElement.dataset.nycConnectedTraffic=String(cars.filter(s=>s.node.visible&&(s.drive?.segments.length??0)>1).length);
      document.documentElement.dataset.nycFleeing=String(fleeing);
      document.documentElement.dataset.nycCrossing=String(peds.filter(p=>p.crossTarget!==undefined).length);document.documentElement.dataset.nycSignals=String([...new Set(graph.values())].filter(j=>j.signal).length);
      document.documentElement.dataset.nycPoliceResponse=String(policeResponding);
      lastDiagnostics=elapsed;
    }
  },dispose(){disposed=true;for(const s of peds){s.mixer?.stopAllAction();if(s.mixer)s.mixer.uncacheRoot(s.mixer.getRoot());}templates.forEach(t=>group.add(t));release(group);shadowGeometry.dispose();shadowMaterial.dispose();shadowTexture.dispose();root.remove(group);}};
}
