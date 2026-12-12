import * as THREE from 'three';
import {interiorBlocks,ROOM_CEILING,type InteriorKind} from '../game/interiorLayout';
import type {CitySceneHandle} from './cityBuilder';
import {loadWarehouseProp} from './modelLoader';
import {reportAsset} from './assetStatus';
export function buildInteriorScene(kind:InteriorKind,high:boolean):CitySceneHandle{
 const root=new THREE.Group();root.name='Playable '+kind;
 const loader=new THREE.TextureLoader(),owned=new Set<THREE.Texture>(),geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>();let disposed=false;
 const texture=(path:string,color:boolean)=>{const t=loader.load(path);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=4;owned.add(t);return t;};
 const concrete=texture('/textures/nyc-scans/concrete-aged-color.png',true),normal=texture('/textures/nyc-scans/concrete-aged-normal.png',false),orm=texture('/textures/nyc-scans/concrete-aged-orm.png',false),brick=texture('/textures/nyc/brick_d.jpg',true),brickNormal=texture('/textures/nyc/brick_n.jpg',false);
 const material=(opts:THREE.MeshStandardMaterialParameters)=>{const m=new THREE.MeshStandardMaterial(opts);mats.add(m);return m;};
 const wall=material({color:kind==='laboratory'?0xd1d8d5:kind==='sewer'?0x858279:0xa4a39c,map:kind==='sewer'?brick:concrete,normalMap:kind==='sewer'?brickNormal:normal,roughnessMap:kind==='sewer'?undefined:orm,normalScale:new THREE.Vector2(.45,.45),roughness:1});
 const floor=material({color:kind==='laboratory'?0xbfc8c8:kind==='sewer'?0x6a7b7a:0x9d9a8f,map:concrete,normalMap:normal,roughnessMap:orm,roughness:kind==='sewer'?.58:.93});
 const steel=material({color:0x565f64,roughness:.66,metalness:.4}),dark=material({color:0x262f35,roughness:.74,metalness:.25}),wood=material({color:0x8b7251,roughness:.92,map:concrete}),paint=material({color:kind==='laboratory'?0xb0bfbe:0x777b70,roughness:.7}),yellow=material({color:0xc3a551,roughness:.8});
 const lit=material({color:0xe8e5d5,emissive:kind==='sewer'?0xc4d0af:0xe1eaff,emissiveIntensity:.8,roughness:.65}),monitor=material({color:0x273e43,emissive:0x315c61,emissiveIntensity:.42,roughness:.37});
 function mesh(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number){geos.add(g);const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.receiveShadow=true;o.castShadow=high;root.add(o);return o;}
 function box(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material,scale=1){const g=new THREE.BoxGeometry(w,h,d),uv=g.getAttribute('uv');for(let i=0;i<uv.count;i++){const face=Math.floor(i/4),u=face<2?d:w,v=face===2||face===3?d:h;uv.setXY(i,uv.getX(i)*u/scale,uv.getY(i)*v/scale);}return mesh(g,m,x,y,z);}
 box(0,-.16,0,36,.3,60,floor,3);box(0,ROOM_CEILING+.25,0,37,.5,61,dark,4);
 for(const b of interiorBlocks(kind)){
  if(b.kind==='wall'||b.kind==='partition'){box(b.x,b.h/2,b.z,b.w,b.h,b.d,wall,3);if(b.kind==='wall')box(b.x,.22,b.z,b.w+.08,.44,b.d+.08,dark);continue;}
  if(b.kind==='rack'){
    for(const dx of [-1,1])for(const dz of [-1,1])box(b.x+dx*(b.w/2-.13),b.h/2,b.z+dz*(b.d/2-.13),.17,b.h,.17,steel);
    for(let y=.5;y<b.h;y+=1.25){box(b.x,y,b.z,b.w,.11,b.d,steel);for(const dz of [-.25,.25])box(b.x,y+.48,b.z+dz*b.d,b.w*.72,.8,b.d*.35,wood,1.3);}
  }else if(b.kind==='bench'||b.kind==='console'){
    box(b.x,.55,b.z,b.w*.94,1.1,b.d*.94,paint,2);box(b.x,b.h-.07,b.z,b.w,.14,b.d,steel,2);
    for(let z=b.z-b.d*.3;z<=b.z+b.d*.3;z+=1.5){box(b.x,b.h+.06,z,.7,.12,.48,dark);if(b.kind==='console'||kind==='laboratory')box(b.x-.32,b.h+.45,z,.08,.62,.8,monitor);}
  }else if(b.kind==='pipe'){
    const pipe=mesh(new THREE.CylinderGeometry(.62,.62,b.d,16),steel,b.x,b.h*.5,b.z);pipe.rotation.x=Math.PI/2;
    for(const dz of [-1,1]){const ring=mesh(new THREE.CylinderGeometry(.78,.78,.22,16),dark,b.x,b.h*.5,b.z+dz*b.d*.4);ring.rotation.x=Math.PI/2;}
    box(b.x,.25,b.z,b.w,.5,b.d,wall,2);
  }else box(b.x,b.h/2,b.z,b.w,b.h,b.d,wood,1.5);
 }
 for(let z=-25;z<=25;z+=10){
   box(0,7.25,z,36,.45,.45,steel);
   for(const x of [-10,0,10]){box(x,7.01,z,3.1,.12,.35,lit);}
   for(const x of [-17.7,17.7]){box(x,3.7,z,.55,7.4,.55,steel);box(x,.45,z,.6,.9,.6,yellow);}
 }
 for(let z=-20;z<=20;z+=20){const light=new THREE.PointLight(kind==='sewer'?0xb4cfa9:kind==='hideout'?0xf7d1a2:0xdcecff,95,24,1.65);light.position.set(0,6.6,z);root.add(light);}
 for(const x of [-17,17])for(let z=-24;z<=24;z+=12)box(x,5.8,z,.2,.18,11.7,steel);
 // Aisle paint and a dry central pedestrian strip keep the route legible.
 for(const x of [-4.5,4.5])box(x,.012,0,.10,.018,57,yellow);
 if(kind==='sewer'){const water=material({color:0x314b45,roughness:.23,metalness:.15,normalMap:normal});for(const x of [-10,10])box(x,.008,0,2.8,.012,58,water,4);}
 if(kind==='warehouse'||kind==='hideout'){
   // Replace reserved decorative bays with supplied props; their larger surrounding blocks are collidable.
   for(const [name,height,x,z] of [['Steel_Drum',.95,-12,-19],['Cable_Reel',.95,12,-19],['Traffic_Cone',.6,-12,14]] as const){
     loadWarehouseProp(name,height).then(o=>{if(disposed){release(o);return;}o.position.set(x,0,z);root.add(o);}).catch(()=>{});
   }
 }
 function release(o:THREE.Object3D){o.traverse(n=>{if(n instanceof THREE.Mesh){geos.add(n.geometry);for(const m of Array.isArray(n.material)?n.material:[n.material]){mats.add(m);for(const t of Object.values(m))if(t instanceof THREE.Texture)owned.add(t);}}});if(disposed){geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());owned.forEach(t=>t.dispose());}}
 const waterMesh=new THREE.Mesh();waterMesh.visible=false;root.add(waterMesh);
 reportAsset('city','ready','Playable '+kind+' interior');
 document.documentElement.dataset.interiorReady=kind;
 document.documentElement.dataset.interiorCollisionBlocks=String(interiorBlocks(kind).length);
 return {root,waterMesh,readyAt:()=>true,traversalReadyAt:()=>true,setWeatherMode(){},updateDynamicCity(){},dispose(){disposed=true;release(root);}};
}
