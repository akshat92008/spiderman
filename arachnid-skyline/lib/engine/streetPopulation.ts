import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
interface Slot {node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number; mixer?:THREE.AnimationMixer; speed:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false,lastUpdate=0;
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
        arr.push({node,segment:null,offset:0,phase:(i+.5)/count,mixer,speed:arr===peds?1.1+(i%5)*.12:5.5+(i%4)*.65});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?28:14;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      const walkers=npcs.filter(n=>n.walkClip);
      const pool=walkers.length?walkers:npcs;
      if(pool.length)for(let i=0,count=highQuality?40:20;i<count;i++){const npc=pool[i%pool.length];make(npc.group,peds,count,i,npc.walkClip);}
      document.documentElement.dataset.nycAnimatedPedestrianSlots=String(peds.filter(p=>p.mixer).length);
      ready=cars.length>0||peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=cars.length&&peds.length?'ready':ready?'partial':'error';
    }).catch(e=>{if(!disposed){document.documentElement.dataset.nycStreetAssets='error';console.warn('Street asset population unavailable',e);}});
  }
  function clear(x:number,z:number,r:number){
    if(!city.landAt?.(x,z))return false;
    const y=city.groundHeightAt!(x,z);
    return !city.buildings.some(b=>b.minY<y+3&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
  }
  function refresh(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    const list=segments.map(s=>({s,d:Math.hypot((s.ax+s.bx)/2-pos.x,(s.az+s.bz)/2-pos.z)})).filter(o=>o.d<155).sort((a,b)=>a.d-b.d).slice(0,85);
    function assign(slots:Slot[],ped:boolean){
      const taken=new Set<string>();
      for(const slot of slots){
        if(slot.segment&&list.some(o=>o.s.id===slot.segment!.id&&o.d<125)){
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
          const lane=options.find(o=>[.18,.4,.6,.82].every(t=>{const p=streetPoint(s,t,o);return clear(p.x,p.z,ped?.35:1.15);}));
          if(lane===undefined)continue;
          slot.segment=s;slot.offset=lane;taken.add(s.id);break;
        }
      }
    }
    assign(cars,false);assign(peds,true);lastRefresh=elapsed;
  }
  return {update(elapsed:number,pos:Vec3,segments:StreetSegment[]){
    if(disposed||!city.groundHeightAt)return;start();const dt=Math.min(.05,Math.max(0,elapsed-lastUpdate));lastUpdate=elapsed;if(!ready)return;
    if(elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        // Short, bounded ambient routes, not a full road-graph traffic simulation.
        // Each pooled actor traverses its local segment at a bounded, varied speed.
        const wave=(elapsed*slot.speed/Math.max(14,s.length*.7)+slot.phase*2)%2;
        const t=.15+.7*(wave<=1?wave:2-wave);
        const p=streetPoint(s,t,slot.offset);
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        slot.node.rotation.y=Math.atan2(s.dx,s.dz)+(wave>1?Math.PI:0);
        if(ped&&slot.mixer)slot.mixer.update(dt*slot.speed/1.35);
        visible++;
      }
      return visible;
    }
    document.documentElement.dataset.nycVehicles=String(place(cars,false));
    document.documentElement.dataset.nycPedestrians=String(place(peds,true));
  },dispose(){disposed=true;for(const slot of peds){slot.mixer?.stopAllAction();if(slot.mixer)slot.mixer.uncacheRoot(slot.mixer.getRoot());}templates.forEach(t=>group.add(t));release(group);root.remove(group);}};
}
