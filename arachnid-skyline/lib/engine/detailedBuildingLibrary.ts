import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {loadGltfAsync} from './modelLoader';
import type {DetailFit} from '../game/detailedBuildingFit';
type Entry={name:string;file?:string;ready:boolean};
export function createDetailedBuildingLibrary(high:boolean){
 let disposed=false;const templates=new Map<string,THREE.Group>(),pending=new Map<string,Promise<THREE.Group|null>>();
 const manifest=fetch('/models/city/detail/manifest.json').then(r=>r.ok?r.json() as Promise<Entry[]>:[]).catch(()=>[] as Entry[]);
 const disposeGroup=(g:THREE.Group)=>{const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>();g.traverse(o=>{if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const t of Object.values(m))if(t instanceof THREE.Texture)ts.add(t);}}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());};
 async function load(kind:string){
   const record=(await manifest).find(a=>a.name===kind&&a.ready&&a.file);
   if(!record||disposed)return null;
   const raw=(await loadGltfAsync('/models/city/detail/'+record.file)).scene;raw.updateMatrixWorld(true);
   const groups=new Map<string,{m:THREE.Material;gs:THREE.BufferGeometry[]}>(),old=new Set<THREE.BufferGeometry>();
   let triangles=0,unsupported=false;
   raw.traverse(o=>{if(!(o instanceof THREE.Mesh))return;old.add(o.geometry);if(Array.isArray(o.material)||o instanceof THREE.SkinnedMesh){unsupported=true;return;}const geom=o.geometry.clone();geom.applyMatrix4(o.matrixWorld);const geo=geom.index?geom.toNonIndexed():geom;if(geo!==geom)geom.dispose();triangles+=geo.getAttribute('position').count/3;const key=o.material.uuid+':'+Object.keys(geo.attributes).sort().join(',');let item=groups.get(key);if(!item){item={m:o.material,gs:[]};groups.set(key,item);}item.gs.push(geo);});
   if(unsupported||triangles<100||triangles>280000||groups.size>80){groups.forEach(x=>x.gs.forEach(g=>g.dispose()));disposeGroup(raw);return null;}
   const group=new THREE.Group();
   for(const {m,gs} of groups.values()){const g=mergeGeometries(gs,false);if(g){gs.forEach(a=>a.dispose());const mesh=new THREE.Mesh(g,m);mesh.castShadow=high;mesh.receiveShadow=true;group.add(mesh);}else for(const a of gs){const mesh=new THREE.Mesh(a,m);mesh.castShadow=high;mesh.receiveShadow=true;group.add(mesh);}}
   old.forEach(g=>g.dispose());if(disposed){disposeGroup(group);return null;}
   templates.set(kind,group);return group;
 }
 function get(kind:string){if(!pending.has(kind))pending.set(kind,load(kind).catch(e=>{console.warn('Detailed building fallback',kind,e);return null;}));return pending.get(kind)!;}
 async function attach(fit:DetailFit,base:number,parent:THREE.Group,fallback:THREE.Group){
   const model=await get(fit.kind);if(!model||disposed||!parent.parent)return false;
   const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   if(![size.x,size.y,size.z].every(n=>Number.isFinite(n)&&n>0))return false;
   const instance=model.clone(true);instance.scale.set(fit.w/size.x,fit.h/size.y,fit.d/size.z);instance.position.set(-center.x*instance.scale.x,-box.min.y*instance.scale.y,-center.z*instance.scale.z);
   const group=new THREE.Group();group.position.set(fit.x,base,fit.z);group.rotation.y=fit.yaw;group.name='detailed '+fit.kind+' building';group.add(instance);parent.add(group);fallback.visible=false;
   return true;
 }
 return {attach,dispose(){disposed=true;templates.forEach(disposeGroup);templates.clear();}};
}
