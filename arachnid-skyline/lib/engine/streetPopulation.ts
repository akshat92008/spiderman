import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {approachKey,buildStreetGraph,crossingWindow,onwardApproaches,trafficGreen,type Junction,type StreetGraph} from '../game/streetGraph';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';

interface Slot {
  node:THREE.Group;segment:StreetSegment|null;offset:number;phase:number;
  t:number;dir:1|-1;speed:number;mixer?:THREE.AnimationMixer;
  animationDebt:number;pause:number;reactionCooldown:number;committed:boolean;
  crossing:boolean;crossTarget:number;crossCooldown:number;
}
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const lane=(s:StreetSegment,ped:boolean,dir:number)=>dir*(ped?s.width/2+1.25:Math.min(s.width*.23,2.8));

export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Geographic street life';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[],templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
  let graph:StreetGraph=new Map(),previousSegments:StreetSegment[]|null=null,previousElapsed:number|null=null;
  let nearbyBuildings:CityLayout['buildings']=[],clearCache=new Map<string,boolean>();
  // Shared signal geometry and bounded instance pools: no per-light draw calls.
  const signalGroup=new THREE.Group();root.add(signalGroup);
  const poleGeo=new THREE.CylinderGeometry(.065,.1,1,8),caseGeo=new THREE.BoxGeometry(1,1,1),bulbGeo=new THREE.SphereGeometry(.115,8,6);
  const poleMat=new THREE.MeshStandardMaterial({color:0x77766a,roughness:.7,metalness:.3});
  const caseMat=new THREE.MeshStandardMaterial({color:0x323735,roughness:.75});
  const bulbMat=new THREE.MeshBasicMaterial({color:0xffffff});
  const capacity=highQuality?48:28;
  const poles=new THREE.InstancedMesh(poleGeo,poleMat,capacity),cases=new THREE.InstancedMesh(caseGeo,caseMat,capacity);
  const bulbs=new THREE.InstancedMesh(bulbGeo,bulbMat,capacity*2);
  poles.count=cases.count=bulbs.count=0;
  poles.frustumCulled=cases.frustumCulled=bulbs.frustumCulled=false;
  signalGroup.add(poles,cases,bulbs);
  const dummy=new THREE.Object3D(),red=new THREE.Color(0xff3830),green=new THREE.Color(0x44ed69),off=new THREE.Color(0x192823);
  const signals:{j:Junction;s:StreetSegment;end:0|1}[]=[];
  let signalSecond=-1;
  function release(g:THREE.Object3D){
    const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>(),sk=new Set<THREE.Skeleton>();
    g.traverse(o=>{if(o instanceof THREE.SkinnedMesh)sk.add(o.skeleton);if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);}}});
    sk.forEach(s=>s.dispose());gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  function start(){
    if(started)return;started=true;
    Promise.allSettled([loadVehicleTemplates(false),loadNpcTemplates(false)]).then(([vehicleResult,npcResult])=>{
      const vehicles=vehicleResult.status==='fulfilled'?vehicleResult.value:{templates:[],taxiTemplate:null,policeTemplate:null};
      const npcs=npcResult.status==='fulfilled'?npcResult.value:[];
      const source=[...vehicles.templates,...npcs.map(n=>n.group)];
      if(disposed){const tmp=new THREE.Group();source.forEach(g=>tmp.add(g));release(tmp);return;}
      templates.push(...source);
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number,walkClip?:THREE.AnimationClip)=>{
        const node=new THREE.Group();const clone=SkeletonUtils.clone(g);node.add(clone);node.visible=false;group.add(node);
        const phase=(i+.5)/count;const mixer=walkClip?new THREE.AnimationMixer(clone):undefined;
        if(mixer&&walkClip){const action=mixer.clipAction(walkClip).play();action.time=phase*walkClip.duration;}
        arr.push({node,segment:null,offset:0,phase,t:phase,dir:1,speed:0,mixer,animationDebt:0,pause:0,reactionCooldown:0,committed:false,crossing:false,crossTarget:0,crossCooldown:0});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?30:18;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      if(npcs.length)for(let i=0,count=highQuality?48:26;i<count;i++){const npc=npcs[i%npcs.length];make(npc.group,peds,count,i,npc.walkClip);}
      ready=cars.length>0||peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length?'ready':ready?'partial':'error';
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    return !nearbyBuildings.some(b=>b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
  }
  function laneClear(s:StreetSegment,ped:boolean,offset:number){
    const key=s.id+':'+ped+':'+offset;
    const cached=clearCache.get(key);if(cached!==undefined)return cached;
    const n=Math.ceil(s.length/3);
    let ok=true;for(let i=0;i<=n;i++){const p=streetPoint(s,.06+.88*i/n,offset);if(!clear(p.x,p.z,ped?.35:1.15)){ok=false;break;}}
    clearCache.set(key,ok);return ok;
  }
  function setInstance(mesh:THREE.InstancedMesh,i:number,x:number,y:number,z:number,sx:number,sy:number,sz:number){
    dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
  }
  function refreshSignals(pos:Vec3){
    const unique=[...new Set(graph.values())].filter(j=>j.signal&&Math.hypot(j.x-pos.x,j.z-pos.z)<115).sort((a,b)=>Math.hypot(a.x-pos.x,a.z-pos.z)-Math.hypot(b.x-pos.x,b.z-pos.z));
    signals.length=0;
    for(const j of unique)for(const a of j.approaches){
      if(signals.length>=capacity)break;
      const s=a.segment,dir=a.end?1:-1;
      const p=streetPoint(s,a.end?1-Math.min(.3,4/s.length):Math.min(.3,4/s.length),lane(s,true,dir));
      if(!clear(p.x,p.z,.25))continue;
      const i=signals.length,y=city.groundHeightAt!(p.x,p.z);
      signals.push({j,s,end:a.end});
      setInstance(poles,i,p.x,y+1.9,p.z,1,3.8,1);
      setInstance(cases,i,p.x,y+3.55,p.z,.32,.62,.32);
      setInstance(bulbs,i*2,p.x,y+3.7,p.z,1.55,1,1.55);
      setInstance(bulbs,i*2+1,p.x,y+3.4,p.z,1.55,1,1.55);
    }
    poles.count=cases.count=signals.length;bulbs.count=signals.length*2;
    poles.instanceMatrix.needsUpdate=cases.instanceMatrix.needsUpdate=bulbs.instanceMatrix.needsUpdate=true;signalSecond=-1;
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<160).sort((a,b)=>a.d-b.d).slice(0,120);
    const near=new Set(list.map(o=>o.s));
    nearbyBuildings=city.buildings.filter(b=>b.maxX>=pos.x-235&&b.minX<=pos.x+235&&b.maxZ>=pos.z-235&&b.minZ<=pos.z+235);
    clearCache=new Map();
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&near.has(slot.segment)){
          taken.add(slot.segment.id+':'+Math.sign(slot.offset));continue;
        }
        slot.segment=null;slot.node.visible=false;slot.crossing=false;slot.committed=false;
      }
      for(const slot of slots){
        if(slot.segment)continue;
        for(const {s} of list){
          const dirs: (1|-1)[]=slot.phase>.5?[-1,1]:[1,-1];
          const dir=dirs.find(d=>!taken.has(s.id+':'+d)&&laneClear(s,ped,lane(s,ped,d)));
          if(dir===undefined)continue;
          slot.segment=s;slot.dir=dir;slot.offset=lane(s,ped,dir);slot.t=.18+.64*slot.phase;slot.speed=0;
          slot.pause=0;slot.reactionCooldown=0;slot.crossCooldown=4;slot.node.visible=false;
          taken.add(s.id+':'+dir);break;
        }
      }
    }
    assign(cars,false);assign(peds,true);refreshSignals(pos);lastRefresh=elapsed;
  }
  function findNext(slot:Slot,ped:boolean,j:Junction){
    const current=slot.segment!;
    // Prefer continuing the same heading; avoid abrupt U-turns at intersections.
    for(const a of onwardApproaches(j,current,slot.dir)){
      const dir:1|-1=a.end?-1:1;
      const alignment=(current.dx*a.segment.dx+current.dz*a.segment.dz)*slot.dir*dir;
      if(!ped&&alignment<-.2)continue;
      // Keep turns within a checked local route corridor.
      const off=lane(a.segment,ped,dir);
      const start=streetPoint(a.segment,a.end?.94:.06,off);
      const end=streetPoint(current,slot.dir>0?.94:.06,slot.offset);
      if(Math.hypot(start.x-end.x,start.z-end.z)>25||![.25,.5,.75].every(t=>clear(end.x+(start.x-end.x)*t,end.z+(start.z-end.z)*t,ped?.35:1.15)))continue;
      if(!laneClear(a.segment,ped,off))continue;
      const pool=ped?peds:cars;
      if(pool.some(o=>o!==slot&&o.segment===a.segment&&Math.abs(o.t-(a.end?1:0))*a.segment.length<(ped?2:8)))continue;
      return {segment:a.segment,dir,off,t:a.end?1:0};
    }
    return null;
  }
  function updateSlot(slot:Slot,ped:boolean,elapsed:number,dt:number,pos:Vec3){
    const s=slot.segment;if(!s){slot.node.visible=false;return false;}
    const p0=streetPoint(s,slot.t,slot.offset);
    const distance=Math.hypot(p0.x-pos.x,p0.z-pos.z);
    const visible=distance<(highQuality?165:135);
    if(!visible){slot.node.visible=false;return false;}
    const ground=city.groundHeightAt!(p0.x,p0.z);
    slot.reactionCooldown=Math.max(0,slot.reactionCooldown-dt);slot.crossCooldown=Math.max(0,slot.crossCooldown-dt);
    if(ped&&!slot.crossing&&distance<4.5&&Math.abs(pos.y-ground)<3&&slot.reactionCooldown===0){
      slot.pause=1.4+slot.phase;slot.reactionCooldown=9;
    }
    slot.pause=Math.max(0,slot.pause-dt);
    const end:0|1=slot.dir>0?1:0,j=graph.get(approachKey(s,end));
    const remaining=(slot.dir>0?1-slot.t:slot.t)*s.length;
    let target=ped?(slot.mixer?1.05+slot.phase*.5:0):6.5+slot.phase*3;
    if(slot.pause>0)target=0;
    // A pedestrian can cross at a signalized approach while its road is red.
    if(ped&&slot.mixer&&j?.signal&&remaining<6&&remaining>2&&slot.crossCooldown===0&&!slot.crossing){
      const crossingTime=Math.abs(slot.offset)*2/2.0+1;
      const carNear=cars.some(c=>c.segment===s&&Math.abs(c.t-slot.t)*s.length<12);
      if(!carNear&&crossingWindow(j,s,elapsed)>crossingTime&&laneClear(s,true,-slot.offset)&&[.25,.5,.75].every(t=>{const p=streetPoint(s,slot.t,slot.offset*(1-2*t));return clear(p.x,p.z,.4);})){
        slot.crossing=true;slot.crossTarget=-slot.offset;slot.pause=0;
      }
    }
    let crossDir=0;
    if(slot.crossing){
      crossDir=Math.sign(slot.crossTarget-slot.offset);
      slot.offset+=crossDir*Math.min(Math.abs(slot.crossTarget-slot.offset),2*dt);
      if(Math.abs(slot.crossTarget-slot.offset)<.015){slot.offset=slot.crossTarget;slot.crossing=false;slot.crossCooldown=18;}
      target=0;
    }
    if(!ped){
      if(j?.signal&&!slot.committed&&!trafficGreen(j,s,elapsed))target=Math.min(target,Math.max(0,(remaining-5)*1.7));
      const leader=cars.filter(o=>o!==slot&&o.segment===s&&o.dir===slot.dir&&(o.t-slot.t)*slot.dir>0).reduce((gap,o)=>Math.min(gap,Math.abs(o.t-slot.t)*s.length),Infinity);
      target=Math.min(target,Math.max(0,(leader-6)*1.4));
      if(remaining<9&&peds.some(o=>o.crossing&&o.segment===s&&Math.abs(o.t-slot.t)*s.length<10))target=0;
      if(remaining<4.8&&(!j||trafficGreen(j,s,elapsed)))slot.committed=true;
    }
    const next=j&&remaining<7?findNext(slot,ped,j):null;
    if(!ped&&!next&&remaining<7)target=Math.min(target,Math.max(0,(remaining-2)*1.5));
    slot.speed+= (target-slot.speed)*(1-Math.exp(-dt*(target<slot.speed?7:2.8)));
    if(target===0&&slot.speed<.09)slot.speed=0;
    if(!slot.crossing)slot.t=clamp(slot.t+slot.dir*slot.speed*dt/s.length,0,1);
    if(remaining<.35&&!slot.crossing){
      if(next){slot.segment=next.segment;slot.dir=next.dir;slot.offset=next.off;slot.t=next.t;slot.committed=false;}
      else if(ped){slot.dir=slot.dir===1?-1:1;slot.committed=false;}
    }
    // A dead-end car waits rather than reversing into oncoming traffic. Recycle
    // only outside the camera neighborhood on the normal streaming refresh.
    const route=slot.segment!,p=streetPoint(route,slot.t,slot.offset);
    const y=city.groundHeightAt!(p.x,p.z)+.075;
    const desiredYaw=slot.pause>0&&ped?Math.atan2(pos.x-p.x,pos.z-p.z)+Math.PI:
      crossDir&&ped?Math.atan2(-route.dz*crossDir,route.dx*crossDir)+Math.PI:
      Math.atan2(route.dx,route.dz)+(ped?Math.PI:0)+(slot.dir<0?Math.PI:0);
    if(!slot.node.visible){slot.node.position.set(p.x,y,p.z);slot.node.rotation.y=desiredYaw;}
    else {
      const blend=1-Math.exp(-dt*13);slot.node.position.lerp(dummy.position.set(p.x,y,p.z),blend);
      const diff=Math.atan2(Math.sin(desiredYaw-slot.node.rotation.y),Math.cos(desiredYaw-slot.node.rotation.y));
      slot.node.rotation.y+=diff*blend;
    }
    slot.node.visible=true;
    if(slot.mixer){
      slot.animationDebt+=dt;
      const interval=distance<28?0:distance<65?1/20:1/8;
      if(slot.animationDebt>=interval){slot.mixer.timeScale=slot.crossing?1.35:slot.speed>.08?slot.speed/1.35:0;slot.mixer.update(slot.animationDebt);slot.animationDebt=0;}
    }
    return true;
  }
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();
    const dt=previousElapsed===null?0:Math.max(0,Math.min(.05,elapsed-previousElapsed));previousElapsed=elapsed;
    if(previousSegments!==segments){graph=buildStreetGraph(segments);previousSegments=segments;lastRefresh=-Infinity;}
    if(elapsed-lastRefresh>1.3)refresh(elapsed,pos,segments);
    if(Math.floor(elapsed)!==signalSecond){
      signalSecond=Math.floor(elapsed);
      signals.forEach(({j,s},i)=>{const open=trafficGreen(j,s,elapsed);bulbs.setColorAt(i*2,open?off:red);bulbs.setColorAt(i*2+1,open?green:off);});
      if(bulbs.instanceColor)bulbs.instanceColor.needsUpdate=true;
    }
    if(!ready)return;
    let vc=0,pc=0,walking=0,crossing=0;
    for(const slot of cars)if(updateSlot(slot,false,elapsed,dt,pos))vc++;
    for(const slot of peds)if(updateSlot(slot,true,elapsed,dt,pos)){pc++;if(slot.mixer&&slot.speed>.08)walking++;if(slot.crossing)crossing++;}
    if(Math.floor(elapsed*2)!==Math.floor((elapsed-dt)*2)||dt===0){
      const data=document.documentElement.dataset;data.nycVehicles=String(vc);data.nycPedestrians=String(pc);data.nycWalking=String(walking);data.nycCrossing=String(crossing);data.nycSignals=String(signals.length);
    }
  },dispose(){
    if(disposed)return;disposed=true;
    for(const slot of peds){slot.mixer?.stopAllAction();if(slot.mixer)slot.mixer.uncacheRoot(slot.mixer.getRoot());}
    templates.forEach(t=>group.add(t));release(group);root.remove(group);root.remove(signalGroup);
    [poles,cases,bulbs].forEach(m=>m.dispose());[poleGeo,caseGeo,bulbGeo].forEach(g=>g.dispose());[poleMat,caseMat,bulbMat].forEach(m=>m.dispose());
    cars.length=0;peds.length=0;templates.length=0;previousSegments=null;graph.clear();clearCache.clear();
  }};
}
