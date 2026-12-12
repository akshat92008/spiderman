import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {CityLayout} from '../game/cityData';
import type {Vec3} from '../game/types';
import {footprintOverlaps} from '../game/buildingFootprints';
import {streetPoint,type StreetSegment} from '../game/streetSegments';
import {loadVehicleTemplates,loadNpcTemplates} from './modelLoader';
interface Slot {node:THREE.Group; segment:StreetSegment|null; offset:number; phase:number}
export function createStreetPopulation(root:THREE.Group,city:CityLayout,highQuality:boolean){
  const group=new THREE.Group();group.name='Supplied geographic street population';root.add(group);
  const cars:Slot[]=[],peds:Slot[]=[];const templates:THREE.Group[]=[];
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d')!;const gradient=ctx.createRadialGradient(32,32,4,32,32,31);gradient.addColorStop(0,'rgba(10,15,18,.43)');gradient.addColorStop(.6,'rgba(10,15,18,.23)');gradient.addColorStop(1,'rgba(10,15,18,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const shadowTex=new THREE.CanvasTexture(shadowCanvas),shadowMat=new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),shadowGeo=new THREE.PlaneGeometry(1,1);
  let disposed=false,started=false,lastRefresh=-Infinity,ready=false;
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
      const make=(g:THREE.Group,arr:Slot[],count:number,i:number)=>{
        const node=new THREE.Group();node.add(SkeletonUtils.clone(g));
        const shade=new THREE.Mesh(shadowGeo,shadowMat);shade.rotation.x=-Math.PI/2;shade.position.y=-.025;shade.scale.set(arr===cars?3.1:1.05,arr===cars?5.7:1.05,1);node.add(shade);node.visible=false;group.add(node);arr.push({node,segment:null,offset:0,phase:(i+.5)/count});
      };
      if(vehicles.templates.length)for(let i=0,count=highQuality?12:8;i<count;i++){
        const tpl=(i%4===0?vehicles.taxiTemplate:i%7===0?vehicles.policeTemplate:null)??vehicles.templates[i%vehicles.templates.length];make(tpl,cars,count,i);
      }
      if(npcs.length)for(let i=0,count=highQuality?18:10;i<count;i++)make(npcs[i%npcs.length].group,peds,count,i);
      ready=cars.length>0&&peds.length>0;lastRefresh=-Infinity;
      document.documentElement.dataset.nycStreetAssets=ready?'ready':'error';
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
    if(disposed||!city.groundHeightAt)return;start();if(!ready)return;
    if(elapsed-lastRefresh>.8)refresh(elapsed,pos,segments);
    function place(slots:Slot[],ped:boolean){
      let visible=0;
      for(const slot of slots){
        const s=slot.segment;if(!s){slot.node.visible=false;continue;}
        // Short, bounded ambient routes, not a full road-graph traffic simulation.
        const wave=ped?slot.phase:(elapsed*5.5/Math.max(14,s.length)+slot.phase)%2;
        const t=ped?.2+.6*wave:.15+.7*(wave<=1?wave:2-wave);
        const p=streetPoint(s,t,slot.offset);
        slot.node.visible=Math.hypot(p.x-pos.x,p.z-pos.z)<160;
        if(!slot.node.visible)continue;
        slot.node.position.set(p.x,city.groundHeightAt!(p.x,p.z)+.075,p.z);
        slot.node.rotation.y=Math.atan2(s.dx,s.dz)+(!ped&&wave>1?Math.PI:0);visible++;
      }
      return visible;
    }
    document.documentElement.dataset.nycVehicles=String(place(cars,false));
    document.documentElement.dataset.nycPedestrians=String(place(peds,true));
  },dispose(){disposed=true;templates.forEach(t=>group.add(t));release(group);shadowGeo.dispose();shadowMat.dispose();shadowTex.dispose();root.remove(group);}};
}
