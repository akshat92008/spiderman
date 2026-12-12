import * as THREE from 'three';
import type { CityLayout } from '../game/cityData';
import { buildingsForTile, zipPointsForBuildings, indexedTilesAround, MANHATTAN_TILE_SIZE, type TileIndex, type TileJson } from '../game/manhattanData';
import { edgeNormal,footprintOverlaps } from '../game/buildingFootprints';
import { createTerrainSampler,createLandSampler,type TerrainGrid,type LandOutline } from '../game/manhattanTerrain';
import { decodeTileBinary } from '../game/vendor/nycroam/tileBinary';
import type { BuildingAABB, Vec3, WeatherMode } from '../game/types';
import type { CitySceneHandle } from './cityBuilder';
import type { ProceduralTextureSet } from './textures';
import { reportAsset } from './assetStatus';
import { createLandmarkStream,isEmpireSourceBuilding } from './geographicLandmarks';
import { loadWarehouseProp } from './modelLoader';
import { streetSegments,type StreetSegment } from '../game/streetSegments';
import { createStreetPopulation } from './streetPopulation';
import { createArchitecturalMaterials,facadeVariant,FACADE_SPANS } from './architecturalMaterials';
import { createCityDetailKit } from './cityDetailKit';
import {urbanInfill,streetFacing} from '../game/urbanInfill';
import {createFacadeGeometry} from './facadeGeometry';

interface ResidentTile { group: THREE.Group; buildings: BuildingAABB[]; geometry: THREE.BufferGeometry[]; streets:StreetSegment[]; detail:{lamps:number;roofDetails:number;leafClusters:number}; infill:number; facadeParts:number; empireFallback?:THREE.Group }
interface RegionSpan { file:string; offset:number; length:number }
const BASE='/manhattan/';
const ROAD_WIDTHS: Record<string,number> = { primary:14,secondary:11,tertiary:9,residential:7,unclassified:7,service:4,pedestrian:5,footway:2.5,path:2,cycleway:2.5 };
const cross=(a:THREE.Vector2,b:THREE.Vector2,c:THREE.Vector2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
type MeshData={positions:number[];uvs:number[]};
function triangle(data:MeshData,a:number[],b:number[],c:number[],uvA:number[],uvB:number[],uvC:number[]){
  data.positions.push(...a,...b,...c);data.uvs.push(...uvA,...uvB,...uvC);
}
function appendFootprint(b:BuildingAABB,walls:MeshData,roofs:MeshData,shop?:MeshData,ground?: (x:number,z:number)=>number,streets:StreetSegment[]=[]){
  if(!b.footprint)return;
  const rings=b.footprint;
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
    const len=Math.hypot(bx-ax,bz-az);if(len<.01)continue;
    const n=edgeNormal(ax,az,bx,bz,rings);
    const span=FACADE_SPANS[facadeVariant(b.style,b.id)];
    function section(target:MeshData,lo:number,hi:number,u:number,v:number){
      if(hi-lo<.03)return;
      const a=[ax,lo,az],c=[bx,hi,bz],d=[ax,hi,az],e=[bx,lo,bz];
      if((bz-az)*n.x-(bx-ax)*n.z>0){
        triangle(target,a,c,e,[0,0],[u,v],[u,0]);triangle(target,a,d,c,[0,0],[0,v],[u,v]);
      }else{
        triangle(target,a,e,c,[0,0],[u,0],[u,v]);triangle(target,a,c,d,[0,0],[u,v],[0,v]);
      }
    }
    const storefront=shop&&ground&&b.minY<=ground((ax+bx)/2,(az+bz)/2)+1.5&&b.maxY-b.minY>=8&&len>=4&&streetFacing(ax,az,bx,bz,n,streets);
    const split=storefront?b.minY+3.8:b.minY;
    if(storefront)section(shop!,b.minY,split,len/13,1);
    section(walls,split,b.maxY,len/span[0],(b.maxY-split)/span[1]);
  }
  const contours=rings.map(r=>{
    const out:THREE.Vector2[]=[];
    for(let i=0;i<r.length;i+=2){
      if(i&&r[i]===r[i-2]&&r[i+1]===r[i-1])continue;
      out.push(new THREE.Vector2(r[i],r[i+1]));
    }
    if(out.length>3&&out[0].equals(out[out.length-1]))out.pop();
    return out;
  }).filter(r=>r.length>=3);
  if(!contours.length)return;
  const vertices=contours.flat();
  const faces=THREE.ShapeUtils.triangulateShape(contours[0],contours.slice(1));
  for(const face of faces){
    let [a,c,d]=face.map(i=>vertices[i]);
    if(cross(a,c,d)>0)[c,d]=[d,c]; // X/Z clockwise faces point up in Three.js.
    triangle(roofs,[a.x,b.maxY,a.y],[c.x,b.maxY,c.y],[d.x,b.maxY,d.y],
      [a.x/12,a.y/12],[c.x/12,c.y/12],[d.x/12,d.y/12]);
  }
}
export function buildManhattanPreviewScene(city: CityLayout,textures: ProceduralTextureSet,castShadows:boolean): CitySceneHandle {
  const root=new THREE.Group();root.name='NYC Roam geographic traversal preview';
  const trunkGeo=new THREE.CylinderGeometry(.16,.25,1,6);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x685541,roughness:.95});
  const treeTransform=new THREE.Object3D();
  // Geographic geometry has meter-based UVs, not the legacy grid's normalized UVs.
  const ownedTextures:THREE.Texture[]=[];
  const normalized=(source:THREE.Texture)=>{const t=source.clone();t.repeat.set(1,1);t.needsUpdate=true;ownedTextures.push(t);return t;};
  const streetTextureLoader=new THREE.TextureLoader();
  const surface=(name:string,color:boolean)=>{const t=streetTextureLoader.load('/textures/nyc/'+name+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=4;ownedTextures.push(t);return t;};
  const floorMat=new THREE.MeshStandardMaterial({color:0xd4d3ce,map:surface('sidewalk_d',true),roughness:.94});
  const roadMat=new THREE.MeshStandardMaterial({color:0x91979a,map:surface('asphalt_d',true),normalMap:surface('asphalt_n',false),normalScale:new THREE.Vector2(.55,.55),roughness:.91,side:THREE.DoubleSide});
  const stripeMat=new THREE.MeshStandardMaterial({color:0xd3c9a5,roughness:.9,side:THREE.DoubleSide});
  const parkMat=new THREE.MeshStandardMaterial({color:0x566b3f,roughness:1,side:THREE.DoubleSide});
  const roofMat=new THREE.MeshStandardMaterial({color:0x7b807e,map:normalized(textures.rooftopSurface),roughness:.8,side:THREE.DoubleSide});
  const architecture=createArchitecturalMaterials(castShadows);
  const facades=architecture.facades;
  const detailKit=createCityDetailKit();
  const facadeGeometry=createFacadeGeometry();
  const pavementMat=new THREE.MeshStandardMaterial({color:0xc1bdb5,map:surface('sidewalk_d',true),roughness:.94,side:THREE.DoubleSide});
  const curbMat=new THREE.MeshStandardMaterial({color:0xb7b4a8,roughness:.96,side:THREE.DoubleSide});
  const crossingMat=new THREE.MeshStandardMaterial({color:0xd3d2c7,roughness:.93,side:THREE.DoubleSide});

  const baseGeo=new THREE.PlaneGeometry(40000,40000);
  const baseMat=new THREE.MeshStandardMaterial({color:0x314c5b,roughness:.8});
  const waterMesh=new THREE.Mesh(baseGeo,baseMat);waterMesh.rotation.x=-Math.PI/2;waterMesh.position.y=-.1;root.add(waterMesh);
  const residents=new Map<string,ResidentTile>(),known=new Set<string>(),spans=new Map<string,RegionSpan>();
  const distant=new Map<string,THREE.InstancedMesh>();
  const distantGeometry=new THREE.BoxGeometry(1,1,1);
  const distantMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88});
  const distantTransform=new THREE.Object3D(),distantColor=new THREE.Color();
  function removeDistant(key:string){
    const mesh=distant.get(key);if(!mesh)return;
    root.remove(mesh);mesh.dispose();distant.delete(key);
  }
  function addDistant(key:string,tile:TileJson){
    const buildings=buildingsForTile(tile,city.groundHeightAt).filter(b=>b.maxY-b.minY>=9&&b.width>=3&&b.depth>=3);
    if(!buildings.length)return;
    const mesh=new THREE.InstancedMesh(distantGeometry,distantMaterial,buildings.length);
    for(const [i,b] of buildings.entries()){
      distantTransform.position.set(b.x,(b.minY+b.maxY)/2,b.z);
      distantTransform.rotation.set(0,0,0);
      distantTransform.scale.set(b.width,b.maxY-b.minY,b.depth);distantTransform.updateMatrix();mesh.setMatrixAt(i,distantTransform.matrix);
      const colors=b.style==='glass_tower'?[0x788d9b,0x82939b]:b.style==='art_deco'?[0xb2aca0,0x989b98]:[0x937e71,0xa2978a];
      mesh.setColorAt(i,distantColor.setHex(colors[b.colorIndex%2]));
    }
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
    mesh.name='distant_skyline_'+key;mesh.castShadow=false;mesh.receiveShadow=false;root.add(mesh);distant.set(key,mesh);
  }
  const regions=new Map<string,ArrayBuffer>(),pending=new Map<string,Promise<void>>(),failures=new Map<string,number>();
  const controller=new AbortController();
  let disposed=false,ready=false,dirty=false,full=false;
  const streetPopulation=createStreetPopulation(root,city,castShadows);
  let activeStreets:StreetSegment[]=[];
  const landmarks=createLandmarkStream(city,root,castShadows,()=>{dirty=true;});
  const dressing=new THREE.Group();dressing.name='Supplied waterfront environment props';root.add(dressing);
  let dressingStarted=false;
  function updateDressing(pos:Vec3){
    const center=city.crimeLocations.waterfrontHostage;
    const near=Math.hypot(pos.x-center.x,pos.z-center.z)<650;
    dressing.visible=near;
    if(!near||dressingStarted)return;dressingStarted=true;
    const specs=[['Crate_Large',-12,12,1.2],['Steel_Drum',12,12,.9],['Pallet',-15,14,.18],['Traffic_Cone',15,14,.65],['Safety_Barrier',0,19,1],['Cable_Reel',-15,-14,1.15],['Tripod_Worklight',15,-14,1.55]] as const;
    Promise.allSettled(specs.map(async ([name,dx,dz,height])=>{
      const prop=await loadWarehouseProp(name,height);
      if(disposed){disposeDressing(prop);return;}
      const x=center.x+dx,z=center.z+dz;prop.position.set(x,city.groundHeightAt!(x,z)+.02,z);dressing.add(prop);
    })).then(results=>{if(!disposed)document.documentElement.dataset.nycWarehouse=results.every(r=>r.status==='fulfilled')?'ready':'error';});
  }
  function disposeDressing(group:THREE.Object3D){
    const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>();
    group.traverse(o=>{if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);}}});
    gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  async function fetchIndex(){
    const [dem,outline]=await Promise.all(['terrain.json','outline.json'].map(async f=>{const r=await fetch(BASE+f,{signal:controller.signal});if(!r.ok)throw Error(f+' HTTP '+r.status);return r.json();}));
    if(disposed)return;
    city.groundHeightAt=createTerrainSampler(dem as TerrainGrid);
    city.landAt=createLandSampler(outline as LandOutline);
    await landmarks.initialize();
    const ground=city.groundHeightAt;
    for(const point of [city.spawnPos,city.bossArenaCenter,city.harborPlaza.center,city.crimeLocations.armoredHeist,city.crimeLocations.waterfrontHostage])point.y=ground(point.x,point.z);
    document.documentElement.dataset.manhattanTerrain='ready';
    let index:TileIndex;
    try{
      const res=await fetch(BASE+'full-index.json',{signal:controller.signal});
      if(!res.ok)throw new Error('Full dataset unavailable');
      index=await res.json() as TileIndex;
      if(index.tileSize!==256||index.tiles.length!==3237)throw new Error('Invalid full map index');
      full=true;
    }catch{
      const res=await fetch(BASE+'index.json',{signal:controller.signal});
      if(!res.ok)throw new Error('Bundled Midtown index unavailable');
      index=await res.json() as TileIndex;
      if(index.tileSize!==256||index.tiles.length!==64)throw new Error('Invalid Midtown index');
    }
    if(disposed)return;
    for(const key of index.tiles)known.add(key);
    for(const region of Object.values(index.regions))for(const [key,[offset,length]] of Object.entries(region.t)){
      if(!known.has(key)||!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<5)throw new Error('Invalid index span '+key);
      spans.set(key,{file:region.f,offset,length});
    }
    if(spans.size!==known.size)throw new Error('Incomplete index');
    const coords=[...known].map(k=>k.split('_').map(Number));
    city.worldBounds={minX:Math.min(...coords.map(c=>c[0]))*256,maxX:(Math.max(...coords.map(c=>c[0]))+1)*256,
      minZ:Math.min(...coords.map(c=>c[1]))*256,maxZ:(Math.max(...coords.map(c=>c[1]))+1)*256};
    city.worldHalfSize=Math.max(...Object.values(city.worldBounds).map(Math.abs));
    ready=true;document.documentElement.dataset.manhattanCoverage=String(known.size);
  }
  reportAsset('city','loading','Loading geographic map index');
  fetchIndex().catch(error=>{if(!disposed)reportAsset('city','error',String(error));});
  function requestRegion(file:string){
    if(regions.has(file)||pending.has(file)||pending.size>=4||Date.now()<(failures.get(file)??0))return;
    const job=fetch(BASE+file,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw new Error(file+' HTTP '+r.status);
      const bytes=await r.arrayBuffer();if(disposed)return;
      regions.set(file,bytes);failures.delete(file);
    }).catch(e=>{if(!disposed){failures.set(file,Date.now()+5000);console.warn('Map region retry:',String(e));}})
      .finally(()=>pending.delete(file));
    pending.set(file,job);
  }
  function addTile(key:string,tile:TileJson){
    const group=new THREE.Group(),geometry:THREE.BufferGeometry[]=[];group.name='manhattan_'+key;
    const ground=city.groundHeightAt!;
    const land=city.landAt!;
    const ox=tile.x*256,oz=tile.z*256;
    // 8 m DEM tessellation; shoreline cells are clipped by source outline classification.
    // Adjacent tiles sample identical edge coordinates, preventing terrain cracks.
    const groundVerts:number[]=[],groundUV:number[]=[];
    const step=8;
    function landTri(a:number[],b:number[],c:number[]){
      if(!land((a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3))return;
      for(const [x,z] of [a,b,c]){groundVerts.push(x,ground(x,z),z);groundUV.push(x/2.5,z/2.5);}
    }
    for(let x=ox;x<ox+256;x+=step)for(let z=oz;z<oz+256;z+=step){
      landTri([x,z],[x,z+step],[x+step,z]);landTri([x+step,z],[x,z+step],[x+step,z+step]);
    }
    const localStreets=streetSegments(tile);
    const neighbors:TileJson[]=[];
    let neighborDataReady=true;
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      if(!dx&&!dz)continue;
      const span=spans.get((tile.x+dx)+'_'+(tile.z+dz));if(!span)continue;
      const buffer=regions.get(span.file);
      if(!buffer){neighborDataReady=false;continue;}
      neighbors.push(decodeTileBinary(buffer.slice(span.offset,span.offset+span.length)));
    }
    const surveyed=buildingsForTile(tile,ground);
    const protectedPoints=[
      {point:city.spawnPos,radius:22},{point:city.bossArenaCenter,radius:70},
      {point:city.harborPlaza.center,radius:city.harborPlaza.radius+12},
      ...Object.values(city.crimeLocations).map(point=>({point,radius:38}))
    ];
    const infill=neighborDataReady?urbanInfill(tile,localStreets,surveyed,ground,land,protectedPoints,neighbors):[];
    const buildings=surveyed.concat(infill);
    const walls:MeshData[]=facades.map(()=>({positions:[],uvs:[]}));
    const roofs:MeshData={positions:[],uvs:[]};
    const shops:MeshData[]=architecture.storefronts.map(()=>({positions:[],uvs:[]}));
    const empireFallback=new THREE.Group();
    const empireWalls:MeshData={positions:[],uvs:[]},empireRoofs:MeshData={positions:[],uvs:[]};
    for(const b of buildings){if(isEmpireSourceBuilding(b.id))appendFootprint(b,empireWalls,empireRoofs);else appendFootprint(b,walls[facadeVariant(b.style,b.id)],roofs,shops[b.style==='brick_midrise'?1:0],ground,localStreets);}
    function mesh(data:MeshData,material:THREE.Material,shadow:boolean,parent:THREE.Group=group){
      if(!data.positions.length)return;
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
      if(data.uvs.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uvs,2));
      g.computeVertexNormals();g.computeBoundingSphere();geometry.push(g);
      const m=new THREE.Mesh(g,material);m.castShadow=shadow;m.receiveShadow=true;parent.add(m);
    }
    mesh({positions:groundVerts,uvs:groundUV},floorMat,false);
    walls.forEach((w,i)=>mesh(w,facades[i],castShadows));shops.forEach((s,i)=>mesh(s,architecture.storefronts[i],castShadows));mesh(roofs,roofMat,castShadows);
    mesh(empireWalls,facades[2],castShadows,empireFallback);mesh(empireRoofs,roofMat,castShadows,empireFallback);group.add(empireFallback);
    const roadVerts:number[]=[],stripeVerts:number[]=[],curbVerts:number[]=[],crossingVerts:number[]=[],pavementVerts:number[]=[];
    for(const road of tile.roads??[]){
      if(road.b)continue;
      const half=Math.max(.7,Math.min(20,(road.w?road.w/10:(ROAD_WIDTHS[road.c]??3))/2));
      for(let i=0;i+3<road.p.length;i+=2){
        const ax=ox+road.p[i]/10,az=oz+road.p[i+1]/10,bx=ox+road.p[i+2]/10,bz=oz+road.p[i+3]/10;
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<.05)continue;
        const nx=-dz/len,nz=dx/len;
        const ribbon=(out:number[],x1:number,z1:number,x2:number,z2:number,w:number,offset:number)=>{
          const p=(x:number,z:number)=>[x,ground(x,z)+offset,z];
          const a=p(x1+nx*w,z1+nz*w),b=p(x2+nx*w,z2+nz*w),c=p(x2-nx*w,z2-nz*w),d=p(x1-nx*w,z1-nz*w);
          out.push(...a,...b,...c,...a,...c,...d);
        };
        // Subdivide long segments to follow the same DEM surface as traversal.
        for(let k=0;k<len;k+=8){
          const end=Math.min(len,k+8);
          ribbon(roadVerts,ax+dx*k/len,az+dz*k/len,ax+dx*end/len,az+dz*end/len,half,.06);
          if(half>=3&&/^(primary|secondary|tertiary|residential|unclassified)$/.test(road.c)){
            for(const sign of [-1,1]){
              const off=sign*(half+1.0),x1=ax+dx*k/len+nx*off,z1=az+dz*k/len+nz*off,x2=ax+dx*end/len+nx*off,z2=az+dz*end/len+nz*off;
              if(land(x1,z1)&&land(x2,z2))ribbon(pavementVerts,x1,z1,x2,z2,.9,.048);
            }
          }
        }
        if(half>=3&&/^(primary|secondary|tertiary|residential|unclassified)$/.test(road.c)){
          for(let k=3;k+2<len-2;k+=7)ribbon(stripeVerts,ax+dx*k/len,az+dz*k/len,ax+dx*(k+2)/len,az+dz*(k+2)/len,.075,.085);
          for(const sign of [-1,1])for(let k=0;k<len;k+=8){const end=Math.min(len,k+8),off=sign*(half+.12);ribbon(curbVerts,ax+dx*k/len+nx*off,az+dz*k/len+nz*off,ax+dx*end/len+nx*off,az+dz*end/len+nz*off,.13,.115);}
          if(len>22&&half>=4&&localStreets.some(s=>Math.abs(s.dx*dx/len+s.dz*dz/len)<.65&&Math.min(Math.hypot(s.ax-ax,s.az-az),Math.hypot(s.bx-ax,s.bz-az))<4)){
            for(let off=-half+.8;off<half-.5;off+=1.1)ribbon(crossingVerts,ax+dx*4/len+nx*off,az+dz*4/len+nz*off,ax+dx*7/len+nx*off,az+dz*7/len+nz*off,.27,.093);
          }
        }
      }
    }
    const pavementUV:number[]=[];for(let i=0;i<pavementVerts.length;i+=3)pavementUV.push(pavementVerts[i]/2,pavementVerts[i+2]/2);
    mesh({positions:pavementVerts,uvs:pavementUV},pavementMat,false);
    const roadUV:number[]=[];for(let i=0;i<roadVerts.length;i+=3)roadUV.push(roadVerts[i]/3,roadVerts[i+2]/3);
    mesh({positions:roadVerts,uvs:roadUV},roadMat,false);mesh({positions:stripeVerts,uvs:[]},stripeMat,false);mesh({positions:curbVerts,uvs:[]},curbMat,false);mesh({positions:crossingVerts,uvs:[]},crossingMat,false);
    const parks:number[]=[];
    for(const [kind,verts] of Object.entries(tile.areas??{})){
      if(!/park|grass|forest|garden|green|recreation/i.test(kind))continue;
      const stride=tile.v>=2?3:2;
      for(let i=0;i+stride-1<verts.length;i+=stride){const x=ox+verts[i]/10,z=oz+verts[i+1]/10;parks.push(x,ground(x,z)+.035,z);}
    }
    if(parks.length%9===0)mesh({positions:parks,uvs:[]},parkMat,false);
    const stride=tile.v>=2?3:2,treePoints=tile.trees??[],total=Math.floor(treePoints.length/stride),count=Math.min(total,280);
    const treeDetails:{x:number;y:number;z:number;h:number}[]=[];
    if(count>0){
      for(let n=0;n<count;n++){
        const i=Math.floor(n*total/count)*stride,x=ox+treePoints[i]/10,z=oz+treePoints[i+1]/10,y=ground(x,z);
        const h=4.5+((n*17+tile.x*3+tile.z*7)%11+11)%11*.25;
        treeDetails.push({x,y,z,h});
      }
    }
    // Add trees only inside mapped vegetation triangles, with road/building and spacing guards.
    const generatedLimit=castShadows?32:14;let generated=0;
    for(const [kind,verts] of Object.entries(tile.areas??{})){
      if(!/^(park|grass|wood|garden|forest)$/.test(kind))continue;
      for(let i=0;i+stride*3-1<verts.length&&generated<generatedLimit;i+=stride*3){
        const a={x:ox+verts[i]/10,z:oz+verts[i+1]/10},b={x:ox+verts[i+stride]/10,z:oz+verts[i+stride+1]/10},c={x:ox+verts[i+stride*2]/10,z:oz+verts[i+stride*2+1]/10};
        const area=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))/2;if(area<45)continue;
        const samples=area>320?[[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]:[[1/3,1/3,1/3]];
        for(const [u,v,w] of samples){
          if(generated>=generatedLimit)break;
          const x=a.x*u+b.x*v+c.x*w,z=a.z*u+b.z*v+c.z*w;
          if(!land(x,z)||treeDetails.some(t=>Math.hypot(t.x-x,t.z-z)<8))continue;
          if(buildings.some(b=>x+1.8>b.minX&&x-1.8<b.maxX&&z+1.8>b.minZ&&z-1.8<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,1.8,b.footprint))))continue;
          if((tile.roads??[]).some(r=>{
            const half=Math.max(.7,Math.min(20,(r.w?r.w/10:(ROAD_WIDTHS[r.c]??3))/2));
            for(let j=0;j+3<r.p.length;j+=2){
              const ax=ox+r.p[j]/10,az=oz+r.p[j+1]/10,dx=(r.p[j+2]-r.p[j])/10,dz=(r.p[j+3]-r.p[j+1])/10,l=dx*dx+dz*dz;
              const t=l?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l)):0;
              if(Math.hypot(x-ax-t*dx,z-az-t*dz)<half+2.2)return true;
            }return false;
          }))continue;
          const h=4.2+((i+tile.x*17+tile.z*7)%11+11)%11*.22;
          treeDetails.push({x,y:ground(x,z),z,h});generated++;
        }
      }
    }
    if(treeDetails.length){
      const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,treeDetails.length);
      for(const [i,{x,y,z,h}] of treeDetails.entries()){
        treeTransform.position.set(x,y+h*.25,z);treeTransform.scale.set(1,h*.5,1);treeTransform.updateMatrix();trunks.setMatrixAt(i,treeTransform.matrix);
      }
      trunks.instanceMatrix.needsUpdate=true;trunks.computeBoundingSphere();group.add(trunks);trunks.receiveShadow=true;
    }
    const detail=detailKit.attach(group,localStreets,buildings,ground,land,treeDetails,castShadows);
    const facadeParts=facadeGeometry.attach(group,buildings.filter(b=>!isEmpireSourceBuilding(b.id)),localStreets,ground,castShadows);
    removeDistant(key);root.add(group);residents.set(key,{group,geometry,buildings,streets:localStreets,detail,infill:infill.length,facadeParts,empireFallback});dirty=true;
  }
  function removeTile(key:string,record:ResidentTile){
    root.remove(record.group);record.group.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();});record.geometry.forEach(g=>g.dispose());residents.delete(key);dirty=true;
  }
  function readyAt(pos:Vec3):boolean{
    const key=`${Math.floor(pos.x/256)}_${Math.floor(pos.z/256)}`;
    return ready&&known.has(key)&&indexedTilesAround(pos.x,pos.z,1,known).every(k=>residents.has(k));
  }
  function updateDynamicCity(_dt:number,_elapsed:number,pos?:Vec3){
    if(disposed||!ready||!pos)return;
    landmarks.update(pos.x,pos.z);updateDressing(pos);
    const wanted=indexedTilesAround(pos.x,pos.z,2,known),keep=new Set(wanted);
    const context=indexedTilesAround(pos.x,pos.z,3,known);
    const contextSet=new Set(context);
    for(const key of distant.keys())if(!contextSet.has(key)||residents.has(key))removeDistant(key);
    const neededFiles=new Set(context.map(k=>spans.get(k)!.file));
    for(const [key,record] of residents)if(!keep.has(key))removeTile(key,record);
    for(const key of context)requestRegion(spans.get(key)!.file);
    let budget=2;
    for(const key of wanted){
      if(!budget)break;
      if(residents.has(key))continue;
      const span=spans.get(key)!,bytes=regions.get(span.file);if(!bytes)continue;
      const [tx,tz]=key.split('_').map(Number);
      // Wait for source neighbors before making deterministic infill decisions.
      // On a failed request retain surveyed geometry instead of blocking gameplay.
      let waiting=false;
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
        const neighbor=spans.get((tx+dx)+'_'+(tz+dz));
        if(neighbor&&!regions.has(neighbor.file)&&!failures.has(neighbor.file))waiting=true;
      }
      if(waiting)continue;
      try{
        if(span.offset+span.length>bytes.byteLength)throw new Error('Invalid tile slice');
        const tile=decodeTileBinary(bytes.slice(span.offset,span.offset+span.length));
        if(key!==`${tile.x}_${tile.z}`)throw new Error('Incorrect tile coordinates');
        addTile(key,tile);budget--;
      }catch(e){reportAsset('city','error',String(e));}
    }
    // Coarse skyline silhouettes use surveyed positions only. They bridge streaming gaps
    // until full geometry takes over; never enter the collision or swing-anchor lists.
    let skylineBudget=castShadows?3:1;
    for(const key of context){
      if(!skylineBudget)break;if(residents.has(key)||distant.has(key)||keep.has(key))continue;
      const span=spans.get(key)!,bytes=regions.get(span.file);if(!bytes)continue;
      try{
        if(span.offset+span.length>bytes.byteLength)continue;
        const tile=decodeTileBinary(bytes.slice(span.offset,span.offset+span.length));
        if(key!==tile.x+'_'+tile.z)continue;
        addDistant(key,tile);skylineBudget--;
      }catch{/* Detailed tiles retain their existing error path. */}
    }
    // Bounded region cache; retain the current neighbourhood, evict older buffers.
    for(const file of regions.keys())if(regions.size>12&&!neededFiles.has(file))regions.delete(file);
    if(dirty){
      for(const t of residents.values())if(t.empireFallback)t.empireFallback.visible=!landmarks.empireReplaced();
      const buildings=[...residents.values()].flatMap(t=>t.buildings).concat(landmarks.colliders(pos.x,pos.z));
      city.buildings.splice(0,city.buildings.length,...buildings);
      const zips=zipPointsForBuildings(buildings);city.zipPoints.splice(0,city.zipPoints.length,...zips);
      activeStreets=[...residents.values()].flatMap(t=>t.streets);
      const details=[...residents.values()].map(t=>t.detail);
      document.documentElement.dataset.nycVisualDetail=JSON.stringify({facades:facades.length,storefronts:architecture.storefronts.length,infill:[...residents.values()].reduce((n,t)=>n+t.infill,0),facadeParts:[...residents.values()].reduce((n,t)=>n+t.facadeParts,0),lamps:details.reduce((n,d)=>n+d.lamps,0),leafClusters:details.reduce((n,d)=>n+d.leafClusters,0),roofDetails:details.reduce((n,d)=>n+d.roofDetails,0)});
      dirty=false;document.documentElement.dataset.manhattanResident=String(residents.size);
      document.documentElement.dataset.manhattanBuildings=String(buildings.length);
    }
    document.documentElement.dataset.nycSkylineTiles=String(distant.size);
    if(readyAt(pos))streetPopulation.update(_elapsed,pos,activeStreets);
    if(readyAt(pos))reportAsset('city','ready',(full?'NYC Roam full dataset':'NYC Roam bundled Midtown')+' · polygon buildings and matched collision');
  }
  function setWeatherMode(mode:WeatherMode){roadMat.roughness=mode==='rain'?.32:.91;floorMat.roughness=mode==='rain'?.62:.94;architecture.setWeather(mode);detailKit.setWeather(mode==='night');}
  reportAsset('empire','ready','Original Empire State model retained in original campaign');
  return {root,waterMesh,readyAt,setWeatherMode,updateDynamicCity,dispose:()=>{
    disposed=true;controller.abort();streetPopulation.dispose();landmarks.dispose();disposeDressing(dressing);for(const [k,r] of residents)removeTile(k,r);
    for(const key of distant.keys())removeDistant(key);distantGeometry.dispose();distantMaterial.dispose();
    regions.clear();pending.clear();trunkGeo.dispose();baseGeo.dispose();architecture.dispose();detailKit.dispose();facadeGeometry.dispose();
    [floorMat,roadMat,stripeMat,parkMat,roofMat,baseMat,trunkMat,curbMat,crossingMat,pavementMat].forEach(m=>m.dispose());ownedTextures.forEach(t=>t.dispose());
  }};
}
