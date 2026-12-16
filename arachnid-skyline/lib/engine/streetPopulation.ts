import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
import {createStreetObstacleIndex,laneIsClear} from '../game/streetPopulationLayout';
import {trafficRoute,sampleTrafficRoute,trafficRouteClear,trafficTargetSpeed,crossingTrafficSpeed,extendTrafficRoute,safeTrafficAdvance,trafficLampState,type TrafficRoute} from '../game/trafficRoutes';
import {cityActivity,crowdReaction,crowdSpeed,mayRecycleTraffic,socialPauseEligible,roadsideIncidentEligible,responseCruise,type CrowdReaction} from '../game/cityImmersion';
import {approachKey,buildStreetGraph,trafficGreen,crossingWindow,type StreetGraph} from '../game/streetGraph';
import {chooseStreetTarget,moveStreetObject,type StreetActionResult,type StreetInteraction} from '../game/streetInteraction';
import {pedestrianStep, pedestrianCadence} from '../game/pedestrianMotion';
import {distantCar,fleetPaint,streetView,type StreetVisual} from './streetView';
interface Slot extends StreetVisual {police:boolean;node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number; mixer?:THREE.AnimationMixer; walk?:THREE.AnimationAction; run?:THREE.AnimationAction; idle?:THREE.AnimationAction; playing?:THREE.AnimationAction; speed:number; drive?:TrafficRoute; driveDistance?:number; driveSpeed?:number; walkTime?:number; yieldFactor?:number; nextExtension?:number;crossTarget?:number;crossAt?:number;crossCooldown?:number;animationDebt?:number;progress?:number;reaction?:CrowdReaction;motionSpeed?:number;watchX?:number;watchZ?:number;hit?:THREE.AnimationAction;disturbed?:{position:Vec3;home:Vec3;until:number;mode:'hit'|'pull'|'recover';push?:Vec3};lastPose?:number;lampSize?:THREE.Vector3;braking?:boolean;responding?:boolean;targetSpeed?:number;social?:THREE.AnimationAction;socialPeer?:Slot;socialUntil?:number;socialCooldown?:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const view=streetView(highQuality);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  // One instanced light mesh for the whole fleet: no expensive dynamic point lights.
  const lampGeo=new THREE.SphereGeometry(1,6,4),lampMat=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const lamps=new THREE.InstancedMesh(lampGeo,lampMat,40*6+8);lamps.count=0;lamps.frustumCulled=false;lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(lamps);
  const lampPosition=new THREE.Vector3(),lampScale=new THREE.Vector3(),lampRotation=new THREE.Quaternion(),lampMatrix=new THREE.Matrix4(),lampColor=new THREE.Color();
  let graph:StreetGraph=new Map(),roadById=new Map<string,StreetSegment>();
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d')!;const shade=ctx.createRadialGradient(32,32,4,32,32,31);shade.addColorStop(0,'rgba(10,15,18,.49)');shade.addColorStop(.55,'rgba(10,15,18,.23)');shade.addColorStop(1,'rgba(10,15,18,0)');ctx.fillStyle=shade;ctx.fillRect(0,0,64,64);
  const shadowTexture=new THREE.CanvasTexture(shadowCanvas),shadowGeometry=new THREE.PlaneGeometry(1,1),shadowMaterial=new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
  let elapsedReport=NaN,lastTime=-1,lastDiagnostics=-Infinity,lastSegments:StreetSegment[]|null=null;
  let lastPlayer:Vec3|null=null,playerSpeed=0;
  let tether:Slot|undefined,lastActionAt=-Infinity,streetHits=0,streetPulls=0;
  let incident:{car:Slot;responder?:Slot;until:number}|undefined,nextIncidentAt=24,nextSocialAt=0,incidentCount=0;
  const finishSocial=(slot:Slot,elapsed:number)=>{const peer=slot.socialPeer;slot.socialPeer=undefined;slot.socialUntil=0;slot.socialCooldown=elapsed+16;if(peer?.socialPeer===slot){peer.socialPeer=undefined;peer.socialUntil=0;peer.socialCooldown=elapsed+16;}};
  const cableGeo=new THREE.CylinderGeometry(.018,.018,1,5),cableMat=new THREE.MeshBasicMaterial({color:0xe5edf3});
  const cable=new THREE.Mesh(cableGeo,cableMat),cableFrom=new THREE.Vector3(),cableTo=new THREE.Vector3(),cableDir=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);cable.visible=false;group.add(cable);
  const releaseTether=()=>{if(tether?.disturbed)tether.disturbed={...tether.disturbed,mode:'recover',until:lastTime+7};tether=undefined;cable.visible=false;};
  const climate=()=>city.streetWeather??'sunset';
  let obstacles=createStreetObstacleIndex(city.buildings);
  let lastBuildings:typeof city.buildings[number][]=[];
  const activePositions:{slot:Slot;x:number;z:number;yaw:number;speed:number;priority:number}[]=[];
  const blockerPool:{x:number;z:number}[]=[];
  const crossingOthers:typeof activePositions=[];
  const trafficSummary:{x:number;z:number}[]=[];
  function release(g:THREE.Object3D){
    const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>(),sk=new Set<THREE.Skeleton>();
    g.traverse(o=>{if(o instanceof THREE.SkinnedMesh)sk.add(o.skeleton);if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);}}});
    sk.forEach(s=>s.dispose());gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  function start(){
    if(started)return;started=true;
    Promise.allSettled([loadVehicleTemplates(false),loadNpcTemplates(false)]).then(([v,n])=>{
      const vehicles=v.status==='fulfilled'?v.value:{templates:[],taxiTemplate:null,policeTemplate:null,ambulanceTemplate:null};
      const npcs=n.status==='fulfilled'?n.value:[];
      const source=[...vehicles.templates,...npcs.map(n=>n.group)];
      if(disposed){const tmp=new THREE.Group();source.forEach(g=>tmp.add(g));release(tmp);return;}
      templates.push(...source);
      const distantModels=new Map<THREE.Group,THREE.BufferGeometry>();
      const paint=[0x384555,0x963330,0xd4d7de,0x273953,0x46484b,0xf3f0eb,0x617272];
      const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.19});
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,walkClip?:THREE.AnimationClip,idleClip?:THREE.AnimationClip,police=false,runClip?:THREE.AnimationClip,hitClip?:THREE.AnimationClip,socialClip?:THREE.AnimationClip)=>{
        const node=new THREE.Group(),clone=SkeletonUtils.clone(g);
        node.add(clone);
        const shadow=new THREE.Mesh(shadowGeometry,shadowMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=arr===cars?.012:.035;shadow.scale.set(arr===cars?3.2:1.05,arr===cars?5.6:1.05,1);node.add(shadow);
        node.visible=false;group.add(node);
        const slot:Slot={police,node,model:clone,shadow,segment:null,offset:0,phase:(i+.5)/count,speed:1.05+(i%5)*.11};
        if(arr===cars){clone.updateMatrixWorld(true);slot.lampSize=new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3());
          let geometry=distantModels.get(g);
          if(!geometry){
            const kind=g===vehicles.taxiTemplate?'taxi':g===vehicles.ambulanceTemplate?'ambulance':g===vehicles.policeTemplate?'police':'civilian';
            geometry=distantCar(slot.lampSize,kind,fleetPaint(g,paint[i%paint.length]));
            distantModels.set(g,geometry);
          }
          slot.distant=new THREE.Mesh(geometry,material);
          slot.distant.visible=false;
          node.add(slot.distant);
        }
        if(walkClip||idleClip||runClip||hitClip){
          slot.mixer=new THREE.AnimationMixer(clone);
          if(walkClip)slot.walk=slot.mixer.clipAction(walkClip);
          if(runClip)slot.run=slot.mixer.clipAction(runClip);
          if(idleClip)slot.idle=slot.mixer.clipAction(idleClip);
          if(socialClip)slot.social=slot.mixer.clipAction(socialClip);
          if(hitClip){slot.hit=slot.mixer.clipAction(hitClip);slot.hit.setLoop(THREE.LoopOnce,1);slot.hit.clampWhenFinished=true;}
        }
        arr.push(slot);
      };
      const civilian=vehicles.templates.filter(g=>g!==vehicles.taxiTemplate&&g!==vehicles.policeTemplate&&g!==vehicles.ambulanceTemplate);
      const fleet=civilian.length?civilian:vehicles.templates;
      document.documentElement.dataset.nycVehicleTemplates=String(vehicles.templates.length);
      if(fleet.length)for(let i=0,count=highQuality?40:16;i<count;i++){
        const tpl=(i%13===0?vehicles.ambulanceTemplate:i%5===0?vehicles.taxiTemplate:i%11===0?vehicles.policeTemplate:null)??fleet[i%fleet.length];make(tpl,cars,count,i,undefined,undefined,tpl===vehicles.policeTemplate||tpl===vehicles.ambulanceTemplate);
      }
      const walkers=npcs.filter(n=>n.walkClip);
      const population=walkers.length?walkers:npcs;
      if(population.length)for(let i=0,count=highQuality?64:24;i<count;i++){
        const n=population[i%population.length];make(n.group,peds,count,i,n.walkClip,n.idleClip,n.kind==='police',n.runClip,n.hitClip,n.socialClip);
      }
      ready=cars.length+peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length&&peds.every(s=>s.walk)?'ready':ready?'partial':'error';
      document.documentElement.dataset.nycAnimatedNpcTemplates=String(npcs.filter(n=>n.walkClip||n.idleClip).length);
      document.documentElement.dataset.nycPopulationCapacity=JSON.stringify({cars:cars.length,pedestrians:peds.length,hitClips:peds.filter(s=>s.hit).length});
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    for(const b of obstacles(x,z,r))if(b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)))return false;
    return true;
  }
  // All ambient interactions operate on the real pooled street meshes. No mission NPCs are affected.
  function safeMotion(slot:Slot,x:number,z:number,r:number){
    if(!clear(x,z,r))return false;
    if(Math.abs(city.groundHeightAt!(x,z)-slot.node.position.y)>1.3)return false;
    return !cars.some(other=>other!==slot&&other.node.visible&&Math.hypot(other.node.position.x-x,other.node.position.z-z)<(cars.includes(slot)?3.2:1.5));
  }
  const interaction:StreetInteraction={
    release:releaseTether,hasTether:()=>!!tether,
    act(action,origin,forward,range):StreetActionResult|null{
      if(!ready||disposed)return null;
      if(action==='pull'&&tether){const result:StreetActionResult={position:{...tether.node.position},kind:cars.includes(tether)?'vehicle':'civilian',released:true};releaseTether();return result;}
      if(lastTime-lastActionAt<.25)return null;
      const candidates=(action==='hit'?peds:[...peds,...cars]).filter(slot=>slot.node.visible&&!slot.disturbed).map(slot=>({slot,position:{x:slot.node.position.x,y:slot.node.position.y,z:slot.node.position.z},kind:cars.includes(slot)?'vehicle' as const:'civilian' as const}));
      const chosen=chooseStreetTarget(candidates,origin,forward,range,t=>{
        const dx=t.position.x-origin.x,dz=t.position.z-origin.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.6));
        for(let i=1;i<n;i++)if(!clear(origin.x+dx*i/n,origin.z+dz*i/n,.12))return false;
        return true;
      });
      if(!chosen)return null;
      lastActionAt=lastTime;const slot=chosen.slot,home={...chosen.position};
      finishSocial(slot,lastTime);if(incident?.car===slot||incident?.responder===slot){incident=undefined;nextIncidentAt=lastTime+28;}
      slot.crossTarget=undefined;slot.crossAt=undefined;slot.driveSpeed=0;
      if(action==='pull'){tether=slot;streetPulls++;slot.disturbed={position:{...home},home,until:lastTime+7,mode:'pull'};}
      else{streetHits++;const dx=home.x-origin.x,dz=home.z-origin.z,len=Math.max(.01,Math.hypot(dx,dz));slot.disturbed={position:{...home},home,until:lastTime+.62,mode:'hit',push:{x:home.x+dx/len*1.25,y:home.y,z:home.z+dz/len*1.25}};}
      if(slot.hit){slot.playing?.fadeOut(.08);slot.hit.reset().setEffectiveTimeScale(1).fadeIn(.08).play();slot.playing=slot.hit;}
      return {position:home,kind:chosen.kind};
    }
  };
  city.streetInteraction=interaction;
  function disturbedStep(slot:Slot,elapsed:number,dt:number,pos:Vec3,ped:boolean):boolean{
    const state=slot.disturbed;if(!state)return false;
    if(state.mode==='pull'&&(elapsed>=state.until||Math.hypot(pos.x-state.position.x,pos.z-state.position.z)>30||Math.abs(pos.y-state.position.y)>4)){if(tether===slot)releaseTether();}
    const active=slot.disturbed!;
    if(active.mode==='hit'&&elapsed>=active.until){active.mode='recover';active.until=elapsed+7;}
    let goal=active.home,maxSpeed=ped?2.1:3.1;
    if(active.mode==='pull'){
      const dx=pos.x-active.position.x,dz=pos.z-active.position.z,dist=Math.hypot(dx,dz),stop=ped?2:4;
      goal=dist>stop?{x:pos.x-dx/dist*stop,y:active.position.y,z:pos.z-dz/dist*stop}:active.position;maxSpeed=ped?8:5.4;
    }else if(active.mode==='hit'){goal=active.push??active.position;maxSpeed=5;}
    const next=moveStreetObject(active.position,goal,maxSpeed*dt,ped?.34:1.08,(x,z,r)=>safeMotion(slot,x,z,r));
    next.y=city.groundHeightAt!(next.x,next.z)+.075;
    const moved=Math.hypot(next.x-active.position.x,next.z-active.position.z);
    if(moved>.003){const yaw=Math.atan2(next.x-active.position.x,next.z-active.position.z),turn=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));slot.node.rotation.y+=Math.max(-dt*7,Math.min(dt*7,turn));}
    active.position=next;slot.node.position.set(next.x,next.y,next.z);slot.node.visible=Math.hypot(next.x-pos.x,next.z-pos.z)<160;
    if(ped&&slot.mixer){
      const clip=active.mode==='hit'&&slot.hit?slot.hit:active.mode==='pull'?(slot.idle??slot.walk):moved>.002?(slot.walk??slot.idle):slot.idle;
      if(clip!==slot.playing){slot.playing?.fadeOut(.12);clip?.reset().fadeIn(.12).play();slot.playing=clip;}
      if(clip&&clip!==slot.hit)clip.setEffectiveTimeScale(1);
      if(slot.node.visible)slot.mixer.update(dt);
    }
    if(active.mode==='recover'&&Math.hypot(next.x-active.home.x,next.z-active.home.z)<.2){
      slot.disturbed=undefined;
      if(ped)slot.reaction={mood:'flee',remaining:2.4,cooldown:5,direction:slot.reaction?.direction??1};
    }else if(active.mode==='recover'&&elapsed>active.until&&Math.hypot(next.x-pos.x,next.z-pos.z)>45){slot.disturbed=undefined;slot.segment=null;slot.drive=undefined;slot.node.visible=false;lastRefresh=-Infinity;}
    return true;
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const changed=lastSegments!==segments||lastBuildings.length!==city.buildings.length||lastBuildings.some((b,i)=>b!==city.buildings[i]);
    if(changed){if(lastSegments!==segments){graph=buildStreetGraph(segments);roadById=new Map(segments.map(s=>[s.id,s]));}obstacles=createStreetObstacleIndex(city.buildings);lastBuildings=city.buildings.slice();lastSegments=segments;}
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    // Share busy streets across both sidewalks, without stacking walkers at the same point.
    function assign(slots:Slot[]){
      const counts=new Map<string,number>();
      const laneKey=(road:StreetSegment,offset:number)=>road.id+':'+Math.sign(offset);
      for(const slot of slots){
        if(slot.disturbed&&slot.segment){const k=laneKey(slot.segment,slot.offset);counts.set(k,(counts.get(k)??0)+1);continue;}
        const current=slot.segment,near=Math.hypot(slot.node.position.x-pos.x,slot.node.position.z-pos.z)<52;
        if(current&&list.some(o=>o.s.id===current.id&&o.d<125)&&(!changed||laneIsClear(current,slot.offset,.35,clear))&&(near||slot.phase<cityActivity(climate(),current.width>=11).pedestrians||slot.police)){
          const key=laneKey(current,slot.offset);counts.set(key,(counts.get(key)??0)+1);continue;
        }
        finishSocial(slot,elapsed);slot.segment=null;slot.node.visible=false;slot.progress=undefined;slot.reaction=undefined;slot.motionSpeed=0;slot.crossTarget=undefined;slot.crossAt=undefined;slot.crossCooldown=4;
      }
      const lanes=new Map<string,boolean>();
      for(const slot of slots){
        if(slot.segment)continue;
        let chosen=false;
        // First fill distinct sidewalk lanes, then add a second walker on long/wide avenues.
        for(const pass of [0,1,2]){
          if(chosen)break;
          for(const {s} of list){
            if(!slot.police&&slot.phase>=cityActivity(climate(),s.width>=11).pedestrians)continue;
            const offset=s.width/2+1.25,side=slot.phase>.5?-1:1;
            for(const lane of [offset*side,-offset*side]){
              const key=laneKey(s,lane),used=counts.get(key)??0;
              if(used>pass||used>=Math.max(1,Math.min(3,Math.floor(s.length/18))))continue;
              if(!lanes.has(key))lanes.set(key,laneIsClear(s,lane,.35,clear));
              if(!lanes.get(key))continue;
              for(const progress of [.2+.6*slot.phase,.25,.5,.75]){
                const point=streetPoint(s,progress,lane);
                if(Math.hypot(point.x-pos.x,point.z-pos.z)<12||slots.some(other=>other!==slot&&other.segment?.id===s.id&&Math.abs(other.offset-lane)<.7&&Math.abs((other.progress??0)-progress)*s.length<3))continue;
                slot.segment=s;slot.offset=lane;slot.progress=progress;slot.reaction={mood:'walk',remaining:0,cooldown:2+slot.phase*6,direction:slot.phase>.5?-1:1};
                slot.node.position.set(point.x,city.groundHeightAt!(point.x,point.z)+.075,point.z);
                slot.node.rotation.set(0,Math.atan2(s.dx,s.dz)+(slot.reaction.direction<0?Math.PI:0),0);
                slot.motionSpeed=0;slot.animationDebt=0;slot.mixer?.stopAllAction();slot.playing=undefined;
                counts.set(key,used+1);chosen=true;break;
              }
              if(chosen)break;
            }
            if(chosen)break;
          }
        }
      }
    }
    // Keep active vehicles on their actual route even after its first segment leaves the local list.
    const taken=new Set<string>();
    const near=list.map(o=>o.s);
    const knownIds=changed?new Set(segments.map(s=>s.id)):null;
    for(const slot of cars){
      if(slot.disturbed&&slot.drive){if(slot.segment)taken.add(slot.segment.id);continue;}
      const route=slot.drive;
      if(route){
        const p=sampleTrafficRoute(route,slot.driveDistance??0);
        const valid=!changed||(route.segments.every(id=>knownIds!.has(id))&&trafficRouteClear(route,clear));
        if(valid&&Math.hypot(p.x-pos.x,p.z-pos.z)<185&&(Math.hypot(p.x-pos.x,p.z-pos.z)<65||slot.phase<cityActivity(climate(),true).traffic||slot.police)&&!mayRecycleTraffic(route.length-(slot.driveDistance??0),slot.driveSpeed??0,Math.hypot(p.x-pos.x,p.z-pos.z))){if(slot.segment)taken.add(slot.segment.id);continue;}
      }
      slot.drive=undefined;slot.segment=null;slot.node.visible=false;slot.driveSpeed=0;
    }
    for(const slot of cars){
      if(slot.drive||(!slot.police&&slot.phase>=cityActivity(climate(),true).traffic))continue;
      for(const {s} of list){
        if(taken.has(s.id))continue;
        const route=trafficRoute(s,slot.phase>.5,near,clear);
        if(!route)continue;
        const distance=Math.min(route.length*.55,route.length*slot.phase);
        const p=sampleTrafficRoute(route,distance);
        // Avoid spawning on the player's doorstep or on another occupied lane.
        if(Math.hypot(p.x-pos.x,p.z-pos.z)<15||cars.some(c=>c!==slot&&c.drive&&Math.hypot(c.node.position.x-p.x,c.node.position.z-p.z)<8))continue;
        slot.drive=route;slot.driveDistance=distance;slot.driveSpeed=0;slot.segment=s;slot.nextExtension=0;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);slot.node.rotation.y=p.yaw;
        taken.add(s.id);break;
      }
    }
    assign(peds);lastRefresh=elapsed;
  }
  return {prepareView(camera:THREE.Camera){
    if(!ready)return;
    const counts=view(camera,cars,peds);
    if(elapsedReport!==lastDiagnostics){
      document.documentElement.dataset.nycStreetDraw=JSON.stringify(counts);
      elapsedReport=lastDiagnostics;
    }
  },update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();if(!ready)return;
    const dt=lastTime<0?0:Math.max(0,Math.min(.1,elapsed-lastTime));lastTime=elapsed;
    if(lastPlayer&&dt>.001)playerSpeed=playerSpeed*.7+Math.min(30,Math.hypot(pos.x-lastPlayer.x,pos.z-lastPlayer.z)/dt)*.3;
    lastPlayer={...pos};
    if(lastSegments!==segments||elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    let fleeing=0,policeResponding=0,observing=0,resting=0,socializing=0;
    const threatList=city.streetThreats??[];
    const distanceToThreat=(p:THREE.Vector3)=>threatList.reduce((d,e)=>Math.abs(e.y-p.y)<4?Math.min(d,Math.hypot(e.x-p.x,e.z-p.z)):d,Infinity);
    if(incident&&(elapsed>=incident.until||!incident.car.node.visible||!incident.car.drive||incident.car.disturbed||Math.hypot(incident.car.node.position.x-pos.x,incident.car.node.position.z-pos.z)>150)){incident=undefined;nextIncidentAt=elapsed+28;}
    if(!incident&&elapsed>=nextIncidentAt){nextIncidentAt=elapsed+5;const candidate=cars.find(car=>!car.police&&!car.disturbed&&car.node.visible&&car.drive&&roadsideIncidentEligible(Math.hypot(car.node.position.x-pos.x,car.node.position.z-pos.z),car.driveSpeed??0,car.drive.length-(car.driveDistance??0),distanceToThreat(car.node.position)<25));if(candidate){incident={car:candidate,until:elapsed+19};incidentCount++;}}
    if(incident&&!incident.responder){const target=incident.car.node.position;let best=Infinity;for(const police of cars){if(!police.police||!police.drive||police.disturbed||!police.node.visible)continue;const d=Math.hypot(target.x-police.node.position.x,target.z-police.node.position.z);if(d>100||d>=best)continue;let approaches=false;for(let ahead=0;ahead<100;ahead+=8){const p=sampleTrafficRoute(police.drive,(police.driveDistance??0)+ahead);if(Math.hypot(p.x-target.x,p.z-target.z)<15){approaches=true;break;}}if(approaches){incident.responder=police;best=d;}}}
    if(elapsed>=nextSocialAt){nextSocialAt=elapsed+1.2;let pairs=peds.filter(p=>p.socialPeer).length/2;for(const p of peds){if(pairs>=4)break;if(!p.segment||!p.node.visible||p.police||p.disturbed||p.socialPeer||p.crossTarget!==undefined||(p.socialCooldown??0)>elapsed||p.reaction?.mood!=='walk')continue;const partner=peds.find(q=>q!==p&&q.segment?.id===p.segment?.id&&q.node.visible&&!q.police&&!q.disturbed&&!q.socialPeer&&q.crossTarget===undefined&&q.reaction?.mood==='walk'&&(q.socialCooldown??0)<=elapsed&&Math.abs(q.offset-p.offset)<.7&&socialPauseEligible(Math.hypot(q.node.position.x-p.node.position.x,q.node.position.z-p.node.position.z),Math.min(distanceToThreat(p.node.position),distanceToThreat(q.node.position)),climate(),0));if(partner){p.socialPeer=partner;partner.socialPeer=p;p.socialUntil=partner.socialUntil=elapsed+3.5+p.phase*3;pairs++;}}}
    function place(slots:Slot[]){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        if(disturbedStep(slot,elapsed,dt,pos,true)){if(slot.node.visible)visible++;continue;}
        let t=slot.progress??.5;
        const oldPoint=streetPoint(s,t,slot.offset),ground=city.groundHeightAt!(oldPoint.x,oldPoint.z);
        let danger:Vec3|undefined,threatDistance=Infinity;
        for(const threat of threatList){if(Math.abs(threat.y-ground)>3.8)continue;const d=Math.hypot(threat.x-oldPoint.x,threat.z-oldPoint.z);if(d<threatDistance){threatDistance=d;danger=threat;}}
        const previous=slot.reaction??{mood:'walk',remaining:0,cooldown:0,direction:1};
        const heroDistance=Math.hypot(oldPoint.x-pos.x,oldPoint.z-pos.z);
        const atEnd=previous.direction===1?t>=.92:t<=.08;
        let reaction=crowdReaction(previous,{dt,phase:slot.phase,police:slot.police,heroDistance,heroHeight:Math.abs(ground-pos.y),heroSpeed:playerSpeed,threatDistance,threatAlong:danger?(danger.x-oldPoint.x)*s.dx+(danger.z-oldPoint.z)*s.dz:0,threatHeight:danger?Math.abs(danger.y-ground):Infinity,atEnd});
        // At a lane boundary never keep running into an invisible wall.
        if(reaction.mood==='flee'&&(reaction.direction===1?t>=.92:t<=.08))reaction={...reaction,direction:reaction.direction===1?-1:1};
        if(slot.socialPeer&&(elapsed>=(slot.socialUntil??0)||threatDistance<23||climate()==='rain'||!slot.socialPeer.node.visible||slot.socialPeer.disturbed||reaction.mood==='yield'||reaction.mood==='observe'))finishSocial(slot,elapsed);
        const socialPeer=slot.socialPeer;
        slot.reaction=reaction;
        slot.crossCooldown=Math.max(0,(slot.crossCooldown??4)-dt);
        const endpoint:0|1=t<.5?0:1,j=graph.get(approachKey(s,endpoint));
        if(!socialPeer&&slot.walk&&slot.crossTarget===undefined&&reaction.mood==='rest'&&j?.signal&&Math.min(t,1-t)*s.length<8&&(slot.crossCooldown??0)===0){
          const duration=Math.abs(slot.offset)*2/1.8+1,center=streetPoint(s,t,0);
          if(crossingWindow(j,s,elapsed)>duration&&laneIsClear(s,-slot.offset,.35,clear)&&!cars.some(c=>c.drive&&Math.hypot(c.node.position.x-center.x,c.node.position.z-center.z)<16)&&[.25,.5,.75].every(v=>{const p=streetPoint(s,t,slot.offset*(1-2*v));return clear(p.x,p.z,.4);})){slot.crossTarget=-slot.offset;slot.crossAt=t;}
        }
        const crossing=slot.crossTarget!==undefined;
        let crossDir=0;
        let targetSpeed=socialPeer?0:crowdSpeed(reaction.mood,slot.speed,climate());
        for(const other of slots){
          if(other===slot||other.segment?.id!==s.id||Math.abs(other.offset-slot.offset)>.65||other.progress===undefined)continue;
          const ahead=(other.progress-t)*reaction.direction*s.length;
          if(ahead>0&&ahead<2.4)targetSpeed*=Math.max(0,(ahead-.8)/1.6);
        }
        // Turn before translating, then accelerate. In particular a U-turn
        // cannot move the mesh backwards while its facing catches up.
        if(crossing){crossDir=Math.sign(slot.crossTarget!-slot.offset);targetSpeed=1.8;}
        const travelYaw=crossing?Math.atan2(-s.dz*crossDir,s.dx*crossDir):Math.atan2(s.dx,s.dz)+(reaction.direction<0?Math.PI:0);
        const watching=reaction.mood==='observe'||reaction.mood==='police';
        if(danger&&reaction.mood==='police'){slot.watchX=danger.x;slot.watchZ=danger.z;}
        const desiredYaw=socialPeer?Math.atan2(socialPeer.node.position.x-oldPoint.x,socialPeer.node.position.z-oldPoint.z):!crossing&&watching?Math.atan2((reaction.mood==='observe'?pos.x:slot.watchX??oldPoint.x)-oldPoint.x,(reaction.mood==='observe'?pos.z:slot.watchZ??oldPoint.z+1)-oldPoint.z):travelYaw;
        const step=pedestrianStep(slot.node.rotation.y,desiredYaw,slot.motionSpeed??0,targetSpeed,dt);
        slot.node.rotation.set(0,step.yaw,0);
        if(crossing){t=slot.crossAt!;slot.offset+=crossDir*Math.min(Math.abs(slot.crossTarget!-slot.offset),step.speed*dt);if(Math.abs(slot.offset-slot.crossTarget!)<.02){slot.offset=slot.crossTarget!;slot.crossTarget=undefined;slot.crossAt=undefined;slot.crossCooldown=18;}}
        else {
          const nextT=Math.max(.08,Math.min(.92,t+reaction.direction*step.speed*dt/s.length));
          const nextPoint=streetPoint(s,nextT,slot.offset);
          if(clear(nextPoint.x,nextPoint.z,.35))t=nextT;
          else{slot.reaction={...reaction,mood:'rest',remaining:.7,direction:reaction.direction===1?-1:1};targetSpeed=0;}
        }
        slot.progress=t;
        const p=streetPoint(s,t,slot.offset);
        slot.motionSpeed=dt>0?Math.hypot(p.x-oldPoint.x,p.z-oldPoint.z)/dt:0;
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        if(reaction.mood==='flee')fleeing++;if(reaction.mood==='police')policeResponding++;if(reaction.mood==='observe')observing++;if(reaction.mood==='rest')resting++;if(socialPeer)socializing++;
        const moving=slot.motionSpeed>.14;
        const running=slot.motionSpeed>1.95&&reaction.mood==='flee'&&!crossing;
        const next=socialPeer&&!moving?(slot.social??slot.idle):moving?(running?slot.run??slot.walk:slot.walk):slot.idle;
        if(slot.walk)slot.walk.setEffectiveTimeScale(pedestrianCadence(slot.motionSpeed,1.25));
        if(slot.run)slot.run.setEffectiveTimeScale(pedestrianCadence(slot.motionSpeed,3.2));
        if(next!==slot.playing){
          const previous=slot.playing;
          const phase=previous&&(previous===slot.walk||previous===slot.run)?(previous.time/Math.max(.001,previous.getClip().duration))%1:undefined;
          previous?.fadeOut(.22);
          if(next){
            next.reset().setEffectiveWeight(1);
            if(next===slot.walk||next===slot.run)next.time=next.getClip().duration*(phase??((slot.phase*7.61803398875)%1));
            else if(next===slot.idle)next.time=next.getClip().duration*((slot.phase*7.61803398875)%1);
            if(next===slot.walk)next.setEffectiveTimeScale(pedestrianCadence(slot.motionSpeed,1.25));
            else if(next===slot.run)next.setEffectiveTimeScale(pedestrianCadence(slot.motionSpeed,3.2));
            else next.setEffectiveTimeScale(1);
            if(previous)next.fadeIn(.22);
            next.play();
          }
          slot.playing=next;
        }
        if(slot.mixer){slot.animationDebt=(slot.animationDebt??0)+dt;const distance=Math.hypot(p.x-pos.x,p.z-pos.z),interval=distance<25?0:distance<60?1/20:1/8;if(slot.animationDebt>=interval){slot.mixer.update(slot.animationDebt);slot.animationDebt=0;}}
        visible++;
      }
      return visible;
    }
    activePositions.length=0;
    for(const s of cars){
      if(s.drive&&s.node.visible)activePositions.push({slot:s,x:s.node.position.x,z:s.node.position.z,yaw:s.node.rotation.y,speed:s.driveSpeed??0,priority:s.phase});
    }
    let vehicles=0;
    for(const slot of cars){
      if(disturbedStep(slot,elapsed,dt,pos,false)){if(slot.node.visible)vehicles++;continue;}
      let route=slot.drive;
      if(!route){slot.node.visible=false;continue;}
      let distance=slot.driveDistance??0;
      if(route.length-distance<.3&&elapsed>=(slot.nextExtension??0)){
        slot.nextExtension=elapsed+2;
        const next=extendTrafficRoute(route,segments,clear);
        if(next){slot.drive=route=next;slot.driveDistance=distance=0;}
      }
      const here=sampleTrafficRoute(route,distance);
      const cruise=(5.2+slot.phase*2.4)*cityActivity(climate(),true).driveSpeed;
      const ground=city.groundHeightAt!(here.x,here.z);
      blockerPool.length=0;crossingOthers.length=0;
      for(let bi=0;bi<activePositions.length;bi++){
        const p=activePositions[bi];
        if(p.slot!==slot){blockerPool.push(p);crossingOthers.push(p);}
      }
      if(Math.abs(pos.y-ground)<2.5)blockerPool.push({x:pos.x,z:pos.z});
      if(city.pursuitVehicle)blockerPool.push({x:city.pursuitVehicle.x,z:city.pursuitVehicle.z});
      const danger=(city.streetThreats??[]).some(e=>Math.hypot(e.x-here.x,e.z-here.z)<19&&Math.abs(e.y-ground)<4);
      if(danger&&slot.police)policeResponding++;
      const crossing=crossingTrafficSpeed({x:here.x,z:here.z,yaw:here.yaw,speed:slot.driveSpeed??0,priority:slot.phase},cruise,crossingOthers);
      let signalSpeed=cruise;
      const vx=Math.sin(here.yaw),vz=Math.cos(here.yaw);
      for(const id of route.segments){const s=roadById.get(id);if(!s)continue;for(const end of [0,1] as const){const j=graph.get(approachKey(s,end));if(!j?.signal||trafficGreen(j,s,elapsed))continue;const dx=j.x-here.x,dz=j.z-here.z,ahead=dx*vx+dz*vz,lateral=Math.abs(dx*vz-dz*vx),alignment=(s.dx*vx+s.dz*vz)*(end?1:-1);if(alignment>.65&&ahead>4.7&&ahead<16&&lateral<s.width*.5+2)signalSpeed=Math.min(signalSpeed,Math.sqrt(Math.max(0,(ahead-5.5)*5)));}}
      for(const ped of peds){if(ped.crossTarget===undefined||!ped.node.visible)continue;const dx=ped.node.position.x-here.x,dz=ped.node.position.z-here.z,forward=dx*vx+dz*vz;if(forward>0&&forward<15&&Math.abs(dx*vz-dz*vx)<4)signalSpeed=Math.min(signalSpeed,Math.sqrt(Math.max(0,(forward-5)*4)));}
      const incidentDistance=incident?Math.hypot(incident.car.node.position.x-here.x,incident.car.node.position.z-here.z):Infinity;
      const response=incident?.responder===slot;
      const target=Math.min(incident?.car===slot?0:response?responseCruise(incidentDistance,cruise):Infinity,signalSpeed,crossing,danger?(slot.police?0:1.4):cruise,trafficTargetSpeed(here.x,here.z,here.yaw,cruise,blockerPool),Math.sqrt(Math.max(0,(route.length-distance)*4)));
      const speed=slot.driveSpeed??0;
      slot.targetSpeed=target;slot.responding=(danger&&slot.police)||response;
      slot.driveSpeed=Math.max(0,speed+Math.max(-dt*6,Math.min(dt*2,target-speed)));
      let gap=Infinity;
      for(const other of blockerPool){const dx=other.x-here.x,dz=other.z-here.z,along=dx*vx+dz*vz;if(along>0&&Math.abs(dx*vz-dz*vx)<2.3)gap=Math.min(gap,along);}
      const advance=safeTrafficAdvance(slot.driveSpeed,dt,gap);
      if(dt>0&&advance<slot.driveSpeed*dt)slot.driveSpeed=advance/dt;
      slot.driveDistance=Math.min(route.length,distance+advance);
      slot.braking=slot.driveSpeed<speed-.05||target<.6;
      const p=sampleTrafficRoute(route,slot.driveDistance),look=sampleTrafficRoute(route,slot.driveDistance+1.7);
      slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
      const yaw=Math.hypot(look.x-p.x,look.z-p.z)>.05?Math.atan2(look.x-p.x,look.z-p.z):p.yaw;
      const turn=Math.atan2(Math.sin(yaw-slot.node.rotation.y),Math.cos(yaw-slot.node.rotation.y));
      slot.node.rotation.y+=Math.max(-dt*3,Math.min(dt*3,turn));
      slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
      if(slot.node.visible)vehicles++;
    }
    const pedestrians=place(peds);
    let lightCount=0,stopped=0;
    const putLamp=(slot:Slot,x:number,y:number,z:number,color:number,size:number)=>{if(lightCount>=lamps.instanceMatrix.count)return;lampPosition.set(x,y,z);lampRotation.setFromAxisAngle(up,slot.node.rotation.y);lampPosition.applyQuaternion(lampRotation).add(slot.node.position);lampScale.set(size,size*.7,size*.55);lampMatrix.compose(lampPosition,lampRotation,lampScale);lamps.setMatrixAt(lightCount,lampMatrix);lamps.setColorAt(lightCount++,lampColor.setHex(color));};
    for(const slot of cars){if(!slot.node.visible||!slot.lampSize)continue;const dim=slot.lampSize,weather=climate(),state=trafficLampState(slot.driveSpeed??0,slot.targetSpeed??0,weather,!!slot.responding,elapsed);if((slot.driveSpeed??0)<.4)stopped++;if(Math.hypot(slot.node.position.x-pos.x,slot.node.position.z-pos.z)>100)continue;
      const x=dim.x*.34,y=Math.max(.3,dim.y*.34),z=dim.z*.49;
      for(const side of [-1,1]){if(state.head)putLamp(slot,x*side,y,z,0xfff2cf,.13);if(state.tail||slot.disturbed)putLamp(slot,x*side,y,-z,state.brake?0xff2519:0x9e231c,state.brake?.16:.10);}
      if(incident?.car===slot&&Math.floor(elapsed*2)%2===0){for(const side of [-1,1]){putLamp(slot,x*side,y,-z,0xffad28,.17);putLamp(slot,x*side,y,z,0xffad28,.15);}}
      if(state.emergency>=0)putLamp(slot,state.emergency===0?-.36:.36,dim.y+.03,0,state.emergency===0?0xff3636:0x398aff,.17);
    }lamps.count=lightCount;lamps.instanceMatrix.needsUpdate=true;if(lamps.instanceColor)lamps.instanceColor.needsUpdate=true;
    trafficSummary.length=0;
    for(const slot of cars)if(slot.node.visible)trafficSummary.push({x:slot.node.position.x,z:slot.node.position.z});
    city.trafficVehicles=trafficSummary;
    if(tether?.disturbed&&tether.node.visible){const wrist=city.streetWrist??{x:pos.x,y:pos.y+1.25,z:pos.z};cableFrom.set(wrist.x,wrist.y,wrist.z);cableTo.copy(tether.node.position);cableTo.y+=cars.includes(tether)?.65:1.12;cableDir.subVectors(cableTo,cableFrom);const len=cableDir.length();cable.visible=len>.05;if(len>.05){cable.position.copy(cableFrom).addScaledVector(cableDir,.5);cable.quaternion.setFromUnitVectors(up,cableDir.normalize());cable.scale.set(1,len,1);}}else cable.visible=false;
    if(elapsed-lastDiagnostics>.5){
      document.documentElement.dataset.nycVehicles=String(vehicles);
      document.documentElement.dataset.nycVehicleLights=String(lightCount);
      document.documentElement.dataset.nycStoppedTraffic=String(stopped);
      document.documentElement.dataset.nycSocializing=String(socializing);
      document.documentElement.dataset.nycRoadsideIncidents=String(incidentCount);
      document.documentElement.dataset.nycRoadsideResponse=incident?(incident.responder?'responding':'breakdown'):'none';
      document.documentElement.dataset.nycAmbientHits=String(streetHits);
      document.documentElement.dataset.nycAmbientPulls=String(streetPulls);
      document.documentElement.dataset.nycAmbientTether=tether?(cars.includes(tether)?'vehicle':'civilian'):'none';
      document.documentElement.dataset.nycPedestrians=String(pedestrians);
      document.documentElement.dataset.nycWalkingPedestrians=String(peds.filter(s=>s.node.visible&&s.walk&&s.playing===s.walk).length);
      document.documentElement.dataset.nycConnectedTraffic=String(cars.filter(s=>s.node.visible&&(s.drive?.segments.length??0)>1).length);
      document.documentElement.dataset.nycFleeing=String(fleeing);
      document.documentElement.dataset.nycObservingHero=String(observing);
      document.documentElement.dataset.nycRestingPedestrians=String(resting);
      document.documentElement.dataset.nycStreetWeather=climate();
      document.documentElement.dataset.nycCrossing=String(peds.filter(p=>p.crossTarget!==undefined).length);document.documentElement.dataset.nycSignals=String([...new Set(graph.values())].filter(j=>j.signal).length);
      document.documentElement.dataset.nycPoliceResponse=String(policeResponding);
      lastDiagnostics=elapsed;
    }
  },dispose(){disposed=true;releaseTether();if(city.streetInteraction===interaction)city.streetInteraction=undefined;group.remove(cable,lamps);cableGeo.dispose();cableMat.dispose();lamps.dispose();lampGeo.dispose();lampMat.dispose();for(const s of peds){s.mixer?.stopAllAction();if(s.mixer)s.mixer.uncacheRoot(s.mixer.getRoot());}templates.forEach(t=>group.add(t));release(group);shadowGeometry.dispose();shadowMaterial.dispose();shadowTexture.dispose();root.remove(group);}};
}
