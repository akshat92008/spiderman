import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {BuildingAABB} from '../game/types';
import type {CityLayout} from '../game/cityData';
import type {LandmarkCtx} from '../game/vendor/nycroam/landmarks/kit';
import {loadEmpireStateModel} from './modelLoader';

type Fit={cx:number;cz:number;rot:number;w:number;d:number;roofH:number;keptH:number;topW:number;topD:number};
type SetName='midtown-south'|'midtown-east'|'fidi';
const SOURCES:Record<string,SetName>={'empire-state':'midtown-south','one-bryant':'midtown-south','chrysler':'midtown-east','one-vanderbilt':'midtown-east','432-park':'midtown-east','chase-hq':'midtown-east','one-wtc':'fidi'};
const ESB_SOURCE_IDS=new Set([17,18,19,20,21,22,23,24,74].map(i=>'osm_-1_4_'+i));
export function isEmpireSourceBuilding(id:string){return ESB_SOURCE_IDS.has(id);}
async function loadSet(name:SetName){
  if(name==='midtown-south')return (await import('../game/vendor/nycroam/landmarks/sets/midtown-south')).builders;
  if(name==='midtown-east')return (await import('../game/vendor/nycroam/landmarks/sets/midtown-east')).builders;
  return (await import('../game/vendor/nycroam/landmarks/sets/fidi')).builders;
}
function collider(id:string,r:number[],minY:number,maxY:number):BuildingAABB{
  const xs=r.filter((_,i)=>i%2===0),zs=r.filter((_,i)=>i%2===1);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  return {id,footprint:[r],minX,maxX,minZ,maxZ,minY,maxY,x:(minX+maxX)/2,z:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ,height:maxY,style:'spire_landmark',colorIndex:0,hasSpire:false,hasHelipad:false,hasWaterTower:false,isClimbable:true,isSwingable:true};
}
function rotateRing(r:number[],f:Fit){
  const c=Math.cos(f.rot),s=Math.sin(f.rot),out:number[]=[];
  for(let i=0;i<r.length;i+=2)out.push(f.cx+r[i]*c+r[i+1]*s,f.cz-r[i]*s+r[i+1]*c);
  return out;
}
function hull(points:number[][]):number[]{
  const a=points.sort((p,q)=>p[0]-q[0]||p[1]-q[1]),lower:number[][]=[],upper:number[][]=[];
  const cross=(p:number[],q:number[],r:number[])=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(const p of a){while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
  for(let i=a.length-1;i>=0;i--){const p=a[i];while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
  return lower.slice(0,-1).concat(upper.slice(0,-1)).flat();
}
// Authored landmark solid primitives are converted before material batching.
function primitiveColliders(raw:THREE.Group,f:Fit,gy:number,id:string){
  raw.updateMatrixWorld(true);
  const candidates:{ring:number[];lo:number;hi:number;area:number}[]=[];
  raw.traverse(o=>{
    if(!(o instanceof THREE.Mesh)||o.userData.noCollision||o.userData.passable)return;
    const box=new THREE.Box3().setFromObject(o),s=box.getSize(new THREE.Vector3());
    if(s.y<2||Math.min(s.x,s.z)<.5||!Number.isFinite(s.y))return;
    let ring=[box.min.x,box.min.z,box.max.x,box.min.z,box.max.x,box.max.z,box.min.x,box.max.z];
    // Horizontal extruded shapes preserve their outline instead of sealing corner streets.
    if(o.geometry instanceof THREE.ExtrudeGeometry){
      const params=o.geometry.parameters,shapes=Array.isArray(params.shapes)?params.shapes:[params.shapes];
      const pts=shapes.flatMap(shape=>shape.getPoints(8).map(p=>{const v=new THREE.Vector3(p.x,p.y,0).applyMatrix4(o.matrixWorld);return [v.x,v.z];}));
      const h=hull(pts);if(h.length>=6&&h.length<=48)ring=h;
    }
    candidates.push({ring,lo:box.min.y<2?0:box.min.y,hi:box.max.y,area:s.x*s.z});
  });
  return candidates.sort((a,b)=>b.area-a.area).slice(0,48).map((b,i)=>collider('lm_'+id+'_'+i,rotateRing(b.ring,f),gy+b.lo,gy+b.hi));
}
function mergeLandmark(raw:THREE.Group,castShadows:boolean){
  raw.updateMatrixWorld(true);
  const groups=new Map<string,{material:THREE.Material;geometries:THREE.BufferGeometry[]}>();
  const original=new Set<THREE.BufferGeometry>();
  raw.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    original.add(o.geometry);
    if(Array.isArray(o.material))return;
    const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);
    const geo=g.index?g.toNonIndexed():g;if(geo!==g)g.dispose();
    const key=o.material.uuid+':'+Object.keys(geo.attributes).sort().join(',');
    let item=groups.get(key);if(!item){item={material:o.material,geometries:[]};groups.set(key,item);}
    item.geometries.push(geo);
  });
  const group=new THREE.Group();
  for(const {material,geometries} of groups.values()){
    const combined=mergeGeometries(geometries,false);
    if(combined){const mesh=new THREE.Mesh(combined,material);mesh.castShadow=castShadows;mesh.receiveShadow=true;group.add(mesh);geometries.forEach(g=>g.dispose());}
    else for(const g of geometries){const mesh=new THREE.Mesh(g,material);mesh.castShadow=castShadows;mesh.receiveShadow=true;group.add(mesh);}
  }
  original.forEach(g=>g.dispose());return group;
}
interface Landmark {id:string;group:THREE.Group;buildings:BuildingAABB[];exact:boolean}
export function createLandmarkStream(city:CityLayout,root:THREE.Group,castShadows:boolean,onChanged:()=>void){
  const fits=new Map<string,Fit>(),loaded=new Map<string,Landmark>(),loading=new Set<string>(),failed=new Set<string>();
  let disposed=false;
  let activeColliderIds='';
  async function initialize(){
    const r=await fetch('/manhattan/landmarks-fit.json');if(!r.ok)throw Error('Landmark fit HTTP '+r.status);
    const j=await r.json() as {fits:Record<string,Fit>};
    for(const [id,f] of Object.entries(j.fits))if(SOURCES[id])fits.set(id,f);
  }
  async function build(id:string,f:Fit){
    if(loading.has(id)||loaded.has(id)||failed.has(id)||disposed)return;
    loading.add(id);
    try{
      const builders=await loadSet(SOURCES[id]),make=builders[id];if(!make)throw Error('Missing upstream builder '+id);
      const ground=city.groundHeightAt!,gy=ground(f.cx,f.cz);
      const ctx:LandmarkCtx={fit:f,groundAt:(dx,dz)=>{const [x,z]=rotateRing([dx,dz],f);return ground(x,z);},clearRoad:(x,z)=>[x,z]};
      const authored=make(ctx);
      const buildings=primitiveColliders(authored,f,gy,id);
      let group=mergeLandmark(authored,castShadows),exact=false;
      if(id==='empire-state'){
        try{
          // The source GLB replaces the visual massing; keep conservative source tier
          // colliders + authored crown colliders until mesh-accurate collision is added.
          const model=await loadEmpireStateModel(castShadows);
          const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3());
          if(size.x<=0||size.y<=0||size.z<=0)throw Error('Invalid original Empire bounds');
          if((size.x>size.z)!==(f.w>f.d))model.rotation.y=Math.PI/2;
          model.updateMatrixWorld(true);
          const aligned=new THREE.Box3().setFromObject(model),span=aligned.getSize(new THREE.Vector3());
          model.scale.set(f.w/span.x,f.roofH/span.y,f.d/span.z);
          model.updateMatrixWorld(true);
          const fitted=new THREE.Box3().setFromObject(model),center=fitted.getCenter(new THREE.Vector3());
          model.position.set(-center.x,-fitted.min.y,-center.z);
          const replacement=new THREE.Group();replacement.add(model);
          group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});group=replacement;exact=true;
          document.documentElement.dataset.nycEmpire='ready';
        }catch(e){document.documentElement.dataset.nycEmpire='fallback';console.warn('Original landmark fallback',e);}
      }
      if(disposed){group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});return;}
      group.position.set(f.cx,gy,f.cz);group.rotation.y=f.rot;group.name='NYC landmark '+id;
      root.add(group);loaded.set(id,{id,group,buildings,exact});
      document.documentElement.dataset.nycLandmarks=String(loaded.size);onChanged();
    }catch(e){failed.add(id);console.warn('Landmark load failed',id,e);}
    finally{loading.delete(id);}
  }
  return {initialize,update(x:number,z:number){
    // At most one new detailed landmark build at a time; cache seven authored assets.
    const ordered=[...fits].sort((a,b)=>Math.hypot(a[1].cx-x,a[1].cz-z)-Math.hypot(b[1].cx-x,b[1].cz-z));
    for(const [id,f] of ordered){
      const distance=Math.hypot(f.cx-x,f.cz-z),item=loaded.get(id);
      if(item)item.group.visible=distance<1150;
      else if(distance<1050&&loading.size===0&&!failed.has(id)){void build(id,f);}
    }
    const ids=[...loaded.values()].filter(l=>Math.hypot(l.group.position.x-x,l.group.position.z-z)<1150).map(l=>l.id).join(',');
    if(ids!==activeColliderIds){activeColliderIds=ids;onChanged();}
  },colliders(x:number,z:number){return [...loaded.values()].filter(l=>Math.hypot(l.group.position.x-x,l.group.position.z-z)<1150).flatMap(l=>l.buildings);},
  empireReplaced(){return loaded.get('empire-state')?.exact===true;},
  dispose(){disposed=true;for(const {group} of loaded.values()){root.remove(group);group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});}loaded.clear();}
  };
}
