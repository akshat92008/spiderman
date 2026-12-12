import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
interface Slot {node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number; mixer?:THREE.AnimationMixer}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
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
        arr.push({node,segment:null,offset:0,phase,mixer});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?24:14;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      if(npcs.length)for(let i=0,count=highQuality?36:20;i<count;i++){const npc=npcs[i%npcs.length];make(npc.group,peds,count,i,npc.walkClip);}
      ready=cars.length>0||peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length?'ready':ready?'partial':'error';
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number,buildings:CityLayout['buildings']){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    return !buildings.some(b=>b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    // Restrict repeated footprint checks to the neighborhood containing these routes.
    const buildings=city.buildings.filter(b=>b.maxX>=pos.x-220&&b.minX<=pos.x+220&&b.maxZ>=pos.z-220&&b.minZ<=pos.z+220);
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&!taken.has(slot.segment.id)&&list.some(o=>o.s===slot.segment&&o.d<125)){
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
          const lane=options.find(o=>Array.from({length:Math.ceil(s.length/3)+1},(_,i)=>.15+.7*i/Math.ceil(s.length/3)).every(t=>{const p=streetPoint(s,t,o);return clear(p.x,p.z,ped?.35:1.15,buildings);}));
          if(lane===undefined)continue;
          slot.segment=s;slot.offset=lane;taken.add(s.id);break;
        }
      }
    }
    assign(cars,false);assign(peds,true);lastRefresh=elapsed;
  }
  let previousSegments:StreetSegment[]|null=null;
  let previousElapsed:number|null=null;
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();if(!ready)return;
    const dt=previousElapsed===null?0:Math.max(0,Math.min(.05,elapsed-previousElapsed));previousElapsed=elapsed;
    if(previousSegments!==segments||elapsed-lastRefresh>.8){refresh(elapsed,pos,segments);previousSegments=segments;}
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        // Short, bounded ambient routes, not a full road-graph traffic simulation.
        const moving=!ped||Boolean(slot.mixer);
        const speed=ped?1.35:7.8;
        const wave=moving?(elapsed*speed/(.7*s.length)+slot.phase)%2:slot.phase;
        const t=.15+.7*(wave<=1?wave:2-wave);
        const p=streetPoint(s,t,slot.offset);
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        slot.node.rotation.y=Math.atan2(s.dx,s.dz)+(ped?Math.PI:0)+(moving&&wave>1?Math.PI:0);
        if(slot.mixer)slot.mixer.update(dt);
        visible++;
      }
      return visible;
    }
    document.documentElement.dataset.nycVehicles=String(place(cars,false));
    document.documentElement.dataset.nycPedestrians=String(place(peds,true));
  },dispose(){if(disposed)return;disposed=true;for(const slot of peds){slot.mixer?.stopAllAction();if(slot.mixer)slot.mixer.uncacheRoot(slot.mixer.getRoot());}templates.forEach(t=>group.add(t));release(group);root.remove(group);cars.length=0;peds.length=0;templates.length=0;previousSegments=null;}};
}
