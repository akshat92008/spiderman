import * as THREE from 'three';
import {refreshBuildingIndex,type CityLayout} from '../game/cityData';
import { buildingsForTile, zipPointsForBuildings, indexedTilesAround, MANHATTAN_TILE_SIZE, type TileIndex, type TileJson } from '../game/manhattanData';
import { edgeNormal, footprintOverlaps } from '../game/buildingFootprints';
import { createTerrainSampler,createLandSampler,type TerrainGrid,type LandOutline } from '../game/manhattanTerrain';
import { decodeTileBinary } from '../game/vendor/nycroam/tileBinary';
import type { BuildingAABB, Vec3, WeatherMode, ZipPoint } from '../game/types';
import type { CitySceneHandle } from './cityBuilder';
import type { ProceduralTextureSet } from './textures';
import { reportAsset } from './assetStatus';
import { createLandmarkStream,isEmpireSourceBuilding } from './geographicLandmarks';
import { loadWarehouseProp } from './modelLoader';
import { streetSegments,type StreetSegment } from '../game/streetSegments';
import { createStreetPopulation } from './streetPopulation';
import { createArchitecturalMaterials,facadeVariant,FACADE_SPANS } from './architecturalMaterials';
import {facadePhase,facadeRepeat,architecturalFace,architectureHash} from '../game/architectureLayout';
import { createCityDetailKit } from './cityDetailKit';
import {urbanInfill} from '../game/urbanInfill';
import {createFacadeGeometry} from './facadeGeometry';
import { isStreetFront } from '../game/streetVisualLayout';
import {createStreetObstacleIndex} from '../game/streetPopulationLayout';
import {distanceToCityTile,retainedCityTiles,cityDetailVisible,traversalTilesReady,prioritizedCityTiles,streamingBuildBudget} from '../game/cityStreamingBudget';
import {surfaceProfile,insideCrossStreet,createRoadSurfaceIndex,type SurfaceProfile} from '../game/citySurfaceLayout';
import {createDetailedBuildingLibrary} from './detailedBuildingLibrary';
import {detailedBuildingFit} from '../game/detailedBuildingFit';
import {createRiverNormal} from './riverSurface';
import {indexShoreEdges,type ShoreEdge} from '../game/shorelineLayout';

interface ResidentTile { group: THREE.Group; buildings: BuildingAABB[]; geometry: THREE.BufferGeometry[]; streets:StreetSegment[]; zipPoints:ZipPoint[]; closeDetail:THREE.Group; farDetail:THREE.Group; profile:SurfaceProfile; shoreline:number; detail:{lamps:number;lampPools:number;roofDetails:number;leafClusters:number;streetFurniture:number;signals:number;roofUnits:number;waterTowers:number}; infill:number; facadeParts:number; sidewalkMeters:number; crosswalkBars:number; publicSpaceTriangles:number; empireFallback?:THREE.Group }
interface RegionSpan { file:string; offset:number; length:number }
const BASE='/manhattan/';
const ROAD_WIDTHS: Record<string,number> = { primary:14,secondary:11,tertiary:9,residential:7,unclassified:7,service:4,pedestrian:5,footway:2.5,path:2,cycleway:2.5 };
const cross=(a:THREE.Vector2,b:THREE.Vector2,c:THREE.Vector2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
type MeshData={positions:number[];uvs:number[];colors?:number[]};
function triangle(data:MeshData,a:number[],b:number[],c:number[],uvA:number[],uvB:number[],uvC:number[]){
  data.positions.push(...a,...b,...c);data.uvs.push(...uvA,...uvB,...uvC);
}
function appendFootprint(b:BuildingAABB,walls:MeshData,roofs:MeshData,shop?:MeshData,ground?: (x:number,z:number)=>number,streets:readonly StreetSegment[]=[],party?:MeshData,adjacent?:(x:number,z:number,r:number)=>Iterable<BuildingAABB>){
  if(!b.footprint)return;
  const rings=b.footprint;
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
    const len=Math.hypot(bx-ax,bz-az);if(len<.01)continue;
    const n=edgeNormal(ax,az,bx,bz,rings);
    const face=architecturalFace(b.style,b.id,b.maxY-b.minY,Math.max(b.width,b.depth)),span=FACADE_SPANS[face.variant];
    function section(target:MeshData,lo:number,hi:number,u:number,v:number,isShop=false){
      if(hi-lo<.03)return;
      const a=[ax,lo,az],c=[bx,hi,bz],d=[ax,hi,az],e=[bx,lo,bz];
      const phase=facadePhase(b.id,i,isShop),u0=target===party?0:phase.u,v0=target===party?0:phase.v;
      const uvA=[u0,v0],uvC=[u0+u,v0+v],uvD=[u0,v0+v],uvE=[u0+u,v0];
      if((bz-az)*n.x-(bx-ax)*n.z>0){
        triangle(target,a,c,e,uvA,uvC,uvE);triangle(target,a,d,c,uvA,uvD,uvC);
      }else{
        triangle(target,a,e,c,uvA,uvE,uvC);triangle(target,a,c,d,uvA,uvC,uvD);
      }
      const colors=target.colors??(target.colors=[]);
      const variant=.91+.07*Math.sin(b.x*.037+b.z*.061);
      for(let k=target.positions.length-18;k<target.positions.length;k+=3){
        const height=target.positions[k+1]-b.minY;
        const contact=.72+.28*Math.min(1,Math.max(0,height/8));
        colors.push(variant*contact,variant*contact,variant*contact);
      }
    }
    const storefront=shop&&ground&&b.minY<=ground((ax+bx)/2,(az+bz)/2)+1.5&&b.maxY-b.minY>=8&&len>=4&&isStreetFront((ax+bx)/2,(az+bz)/2,n.x,n.z,streets);
    const split=storefront?b.minY+3.8:b.minY;
    if(storefront)section(shop!,b.minY,split,len/13,1,true);
    const mx=(ax+bx)/2+n.x*.5,mz=(az+bz)/2+n.z*.5;
    const close=party&&adjacent&&[...adjacent(mx,mz,1.5)].find(o=>o!==b&&o.minY<split+2&&o.maxY>split+3&&mx>o.minX-1.5&&mx<o.maxX+1.5&&mz>o.minZ-1.5&&mz<o.maxZ+1.5&&(!o.footprint||footprintOverlaps(mx,mz,1.5,o.footprint)));
    const partyTop=close?Math.min(b.maxY,close.maxY):party&&face.blank&&!storefront&&architectureHash(b.id+':'+i)%3===0?b.maxY:split;
    if(party&&partyTop>split+.1)section(party,split,partyTop,len/3,(partyTop-split)/3);
    const upper=Math.max(split,partyTop);
    section(walls,upper,b.maxY,facadeRepeat(len,span[0],8),facadeRepeat(b.maxY-upper,span[1],8));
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
      [a.x/3,a.y/3],[c.x/3,c.y/3],[d.x/3,d.y/3]);
  }
}
export function buildManhattanPreviewScene(city: CityLayout,textures: ProceduralTextureSet,castShadows:boolean): CitySceneHandle {
  const root=new THREE.Group();root.name='NYC Roam geographic traversal preview';
  const detailedLibrary=createDetailedBuildingLibrary(castShadows);
  document.documentElement.dataset.nycDetailedBuildings='0';
  const trunkGeo=new THREE.CylinderGeometry(.10,.19,1,8);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x685541,roughness:.95});
  const treeTransform=new THREE.Object3D();
  // Geographic geometry has meter-based UVs, not the legacy grid's normalized UVs.
  const ownedTextures:THREE.Texture[]=[];
  const normalized=(source:THREE.Texture)=>{const t=source.clone();t.repeat.set(1,1);t.needsUpdate=true;ownedTextures.push(t);return t;};
  const streetTextureLoader=new THREE.TextureLoader();
  const surface=(name:string,color:boolean)=>{const t=streetTextureLoader.load('/textures/nyc/'+name+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=castShadows?8:4;ownedTextures.push(t);return t;};
  let scansLoaded=0;
  const scan=(name:string,color:boolean)=>{const t=streetTextureLoader.load('/textures/nyc-scans/'+name+'.png',()=>{document.documentElement.dataset.nycGroundScans=String(++scansLoaded);},undefined,error=>console.warn('NYC scan load failed',name,error));t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=castShadows?8:4;ownedTextures.push(t);return t;};
  function scanMaterial(base:string,color:number,normalStrength:number,vertexColors=false){
    const orm=scan(base+'-orm',false);
    return new THREE.MeshStandardMaterial({color,map:scan(base+'-color',true),normalMap:scan(base+'-normal',false),normalScale:new THREE.Vector2(normalStrength,normalStrength),roughnessMap:orm,roughness:1,metalness:0,side:THREE.DoubleSide,vertexColors});
  }
  const floorMat=scanMaterial('concrete-aged',0xd7d5cb,.45,true);
  const roadMat=scanMaterial('asphalt-worn',0xb3b3b3,.48,true);
  const stripeMat=new THREE.MeshStandardMaterial({color:0xd3c9a5,roughness:.9,side:THREE.DoubleSide});
  const parkMat=new THREE.MeshStandardMaterial({color:0xe0dfc5,map:normalized(textures.parkGrass),roughness:1,side:THREE.DoubleSide,vertexColors:true});
  const roofMat=scanMaterial('roof-gravel',0x858986,.67);
  roofMat.envMapIntensity=.50;
  roofMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 roofGrid=vMapUv*vec2(1.5,.45);
      vec2 joint=abs(fract(roofGrid+.5)-.5)/max(fwidth(roofGrid),vec2(.001));
      float seam=1.-smoothstep(.1,.8,min(joint.x,joint.y));
      float fade=1.-smoothstep(38.,120.,length(vViewPosition));
      float roofPatch=fract(dot(floor(roofGrid),vec2(.231,.437)));
      diffuseColor.rgb*=1.+fade*(.12*(roofPatch-.5)-.22*seam);
    `);
  };
  const architecture=createArchitecturalMaterials(castShadows);
  const facades=architecture.facades;
  const detailKit=createCityDetailKit();
  const facadeGeometry=createFacadeGeometry();
  const seawallMat=new THREE.MeshStandardMaterial({color:0x999991,map:surface('sidewalk_d',true),roughness:.95,side:THREE.DoubleSide});
  const curbMat=new THREE.MeshStandardMaterial({color:0xb7b4a8,roughness:.96,side:THREE.DoubleSide});
  const crossingMat=new THREE.MeshStandardMaterial({color:0xd3d2c7,roughness:.93,side:THREE.DoubleSide});
  const sidewalkMat=floorMat.clone();sidewalkMat.color.setHex(0xc4c1b9);
  const plazaMat=sidewalkMat.clone();plazaMat.color.setHex(0xb6b4aa);
  const pierMat=floorMat.clone();pierMat.color.setHex(0xa39a89);
  const sportsMat=roadMat.clone();sportsMat.color.setHex(0x647a6c);
  roadMat.envMapIntensity=.48;
  sidewalkMat.envMapIntensity=.66;
  // Use lateral distance in metres so wear tracks follow curved roads.
  roadMat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 lateral; varying vec2 vStreet;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vStreet=lateral;');
    shader.fragmentShader='varying vec2 vStreet;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        float across=abs(vStreet.x), halfWidth=vStreet.y;
        float lanes=clamp(floor(halfWidth/3.1+.45),1.,4.);
        float laneWidth=halfWidth/lanes;
        float offset=abs(mod(across,laneWidth)-laneWidth*.5);
        float track=(1.-smoothstep(.09,.47,abs(offset-.79)))*smoothstep(2.1,3.2,halfWidth);
        float gutter=1.-smoothstep(.08,.85,halfWidth-across);
        float patchMask=texture2D(map,vMapUv*.23).r;
        diffuseColor.rgb*=clamp(.83+patchMask*.65-.17*track-.38*gutter,.38,1.2);
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float wet=1.-smoothstep(.4,.85,roughness);
        roughnessFactor=clamp(roughnessFactor-.05*track+wet*(.19-.35*gutter-.58*patchMask),.15,1.);
      `);
  };
  const sandMat=floorMat.clone();sandMat.color.setHex(0xd6bc90);sandMat.normalScale.set(.18,.18);
  const contactMat=new THREE.MeshBasicMaterial({color:0x262b2c,transparent:true,opacity:.38,vertexColors:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
  // Vertex alpha is supplied separately; black fades at building edges without hardware shadows.
  contactMat.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float shade; varying float vShade;').replace('#include <begin_vertex>','#include <begin_vertex>\nvShade=shade;');shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vShade;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vShade;');};
  const seamMat=new THREE.MeshStandardMaterial({color:0x8b8980,roughness:1,side:THREE.DoubleSide});

  const baseGeo=new THREE.PlaneGeometry(40000,40000);
  const riverNormal=createRiverNormal();ownedTextures.push(riverNormal);
  const baseMat=new THREE.MeshStandardMaterial({color:0x344d58,roughness:.48,metalness:.08,normalMap:riverNormal,normalScale:new THREE.Vector2(.65,.65)});
  const waterMesh=new THREE.Mesh(baseGeo,baseMat);waterMesh.rotation.x=-Math.PI/2;waterMesh.position.y=-.1;root.add(waterMesh);
  const residents=new Map<string,ResidentTile>(),known=new Set<string>(),spans=new Map<string,RegionSpan>();
 const distant=new Map<string,THREE.Mesh>();
  const distantEmpty=new Set<string>();
  const distantMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,vertexColors:true,side:THREE.DoubleSide});
  const distantColor=new THREE.Color();
  function removeDistant(key:string){
    const mesh=distant.get(key);if(!mesh)return;
    root.remove(mesh);mesh.geometry.dispose();distant.delete(key);
  }
  function addDistant(key:string,tile:TileJson){
    const buildings=buildingsForTile(tile,city.groundHeightAt).filter(b=>b.maxY-b.minY>=9&&b.width>=3&&b.depth>=3);
    if(!buildings.length){distantEmpty.add(key);return;}
    const positions:number[]=[],colors:number[]=[];
    for(const b of buildings){
      if(!b.footprint)continue;
      const walls:MeshData={positions:[],uvs:[]},roofs:MeshData={positions:[],uvs:[]};
      appendFootprint(b,walls,roofs);
      const palette=b.style==='glass_tower'?[0x788d9b,0x82939b]:b.style==='art_deco'?[0xb2aca0,0x989b98]:[0x937e71,0xa2978a];
      distantColor.setHex(palette[b.colorIndex%2]);
      for(const [part,tint] of [[walls,1],[roofs,.84]] as const){
        for(let i=0;i<part.positions.length;i+=3){positions.push(part.positions[i],part.positions[i+1],part.positions[i+2]);colors.push(distantColor.r*tint,distantColor.g*tint,distantColor.b*tint);}
      }
    }
    if(!positions.length){distantEmpty.add(key);return;}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,distantMaterial);
    mesh.name='distant_skyline_'+key;mesh.castShadow=false;mesh.receiveShadow=false;root.add(mesh);distant.set(key,mesh);
  }
  const regions=new Map<string,ArrayBuffer>(),pending=new Map<string,Promise<void>>(),failures=new Map<string,number>();
  const controller=new AbortController();
  let disposed=false,ready=false,dirty=false,full=false;
  const tileFailures=new Map<string,number>();
  let lastStreamStats=-Infinity,streamBuildMs=0,streamBuildCount=0;
  const streetPopulation=createStreetPopulation(root,city,castShadows);
  let activeStreets:StreetSegment[]=[];
  let shoreEdges=new Map<string,ShoreEdge[]>();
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
    shoreEdges=indexShoreEdges(outline as LandOutline);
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
    const groundVerts:number[]=[],groundUV:number[]=[];let landSamples=0,waterSamples=0;
    const step=8;
    function landTri(a:number[],b:number[],c:number[]){
      if(!land((a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3)){waterSamples++;return;}landSamples++;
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
      try{neighbors.push(decodeTileBinary(buffer.slice(span.offset,span.offset+span.length)));}catch{neighborDataReady=false;}
    }
    // Include short surveyed road pieces and nearby cross-tile approaches for surface clipping.
    const visualStreets=[tile,...neighbors].flatMap(t=>streetSegments(t,.5)).filter(s=>Math.max(s.ax,s.bx)>=ox-22&&Math.min(s.ax,s.bx)<=ox+278&&Math.max(s.az,s.bz)>=oz-22&&Math.min(s.az,s.bz)<=oz+278);
    const surveyed=buildingsForTile(tile,ground);
    const protectedPoints=[
      {point:city.spawnPos,radius:22},{point:city.bossArenaCenter,radius:70},
      {point:city.harborPlaza.center,radius:city.harborPlaza.radius+12},
      ...Object.values(city.crimeLocations).map(point=>({point,radius:38}))
    ];
    const infill=neighborDataReady?urbanInfill(tile,localStreets,surveyed,ground,land,protectedPoints,neighbors):[];
    const buildings=surveyed.concat(infill);
    const nearbyObstacles=createStreetObstacleIndex(buildings),nearRoads=createRoadSurfaceIndex(visualStreets);
    const crossStreet=(x:number,z:number,dx:number,dz:number,margin:number)=>insideCrossStreet(x,z,dx,dz,nearRoads(x,z),margin);
    const contactPositions:number[]=[],contactAlpha:number[]=[];
    // Terrain-conforming baked contact shadows are visible even on performance graphics.
    for(const b of buildings){
      if(!b.footprint||b.maxY-b.minY<5)continue;
      for(const ring of b.footprint)for(let i=0;i<ring.length;i+=2){
        const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1],len=Math.hypot(bx-ax,bz-az);if(len<1)continue;
        const n=edgeNormal(ax,az,bx,bz,b.footprint);const width=Math.min(3.4,1+(b.maxY-b.minY)*.03);
        // A low sun casts long shadows across the street. Extend shade
        // only on the sheltered side when hardware shadows are unavailable.
        const lee=Math.max(0,-.84*n.x-.54*n.z);
        const reach=castShadows?0:lee*Math.min(13,(b.maxY-b.minY)*.48);
        for(let k=0;k<len;k+=5){const t=k/len,u=Math.min(1,(k+5)/len),x=ax+(bx-ax)*t,z=az+(bz-az)*t,X=ax+(bx-ax)*u,Z=az+(bz-az)*u;
          if(!land(x+n.x*width,z+n.z*width)||!land(X+n.x*width,Z+n.z*width)||b.minY>ground((x+X)/2,(z+Z)/2)+1.4)continue;
          const v=(x:number,z:number)=>[x,ground(x,z)+.126,z];
          const a=v(x,z),d=v(X,Z),q=v(x+n.x*width,z+n.z*width),e=v(X+n.x*width,Z+n.z*width);
          contactPositions.push(...a,...d,...e,...a,...e,...q);contactAlpha.push(1,1,0,1,0,0);
          if(reach>width&&land(X-.84*reach,Z-.54*reach)){
            const far=v(X-.84*reach,Z-.54*reach),start=v(x-.84*reach,z-.54*reach);
            contactPositions.push(...a,...d,...far,...a,...far,...start);
            contactAlpha.push(.86,.86,0,.86,0,0);
          }
        }
      }
    }
    const walls:MeshData[]=facades.map(()=>({positions:[],uvs:[]}));
    const partyWalls:MeshData[]=architecture.partyWalls.map(()=>({positions:[],uvs:[]}));
    const roofs:MeshData={positions:[],uvs:[]};
    const shops:MeshData[]=architecture.storefronts.map(()=>({positions:[],uvs:[]}));
    const empireFallback=new THREE.Group();
    const detailedFallbacks:{b:BuildingAABB;fit:NonNullable<ReturnType<typeof detailedBuildingFit>>;walls:MeshData;roofs:MeshData;variant:number}[]=[];
    const candidates=/^(0_0|0_1|1_0|1_1)$/.test(key)?buildings.filter(b=>!isEmpireSourceBuilding(b.id)&&b.minY<=ground(b.x,b.z)+.3).map(b=>({b,fit:detailedBuildingFit(b)})).filter(a=>a.fit&&!buildings.some(o=>o!==a.b&&o.minY>a.b.minY+.3&&o.maxY>a.b.maxY-2&&o.x>a.b.minX&&o.x<a.b.maxX&&o.z>a.b.minZ&&o.z<a.b.maxZ)).sort((a,b)=>Math.hypot(a.b.x-city.spawnPos.x,a.b.z-city.spawnPos.z)-Math.hypot(b.b.x-city.spawnPos.x,b.b.z-city.spawnPos.z)).slice(0,2):[];
    const chosen=new Map(candidates.map(a=>[a.b.id,a.fit!]));
    const empireWalls:MeshData={positions:[],uvs:[]},empireRoofs:MeshData={positions:[],uvs:[]};
    for(const b of buildings){if(isEmpireSourceBuilding(b.id))appendFootprint(b,empireWalls,empireRoofs);else {const variant=architecturalFace(b.style,b.id,b.maxY-b.minY,Math.max(b.width,b.depth)).variant;const fit=chosen.get(b.id);if(fit){const w:MeshData={positions:[],uvs:[]},r:MeshData={positions:[],uvs:[]};appendFootprint(b,w,r);detailedFallbacks.push({b,fit,walls:w,roofs:r,variant});}else appendFootprint(b,walls[variant],roofs,shops[b.style==='brick_midrise'?1:0],ground,localStreets,partyWalls[variant>=4?0:1],nearbyObstacles);}}
    function mesh(data:MeshData,material:THREE.Material,shadow:boolean,parent:THREE.Group=group){
      if(!data.positions.length)return;
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
      if(data.uvs.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uvs,2));
      if(data.colors?.length)g.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
      if(material===roadMat)g.setAttribute('lateral',new THREE.Float32BufferAttribute(lateral,2));
      if(material===floorMat||material===sidewalkMat||material===roadMat||material===parkMat||material===plazaMat||material===pierMat||material===sportsMat||material===sandMat){
        const colors:number[]=[];
        for(let i=0;i<data.positions.length;i+=3){const x=data.positions[i],z=data.positions[i+2];const f=material===parkMat?.83+.085*Math.sin(x*.075+z*.11)+.065*Math.cos(x*.13-z*.075):.91+.045*Math.sin(x*.17+z*.11)+.035*Math.cos(x*.07-z*.19);colors.push(f,f,f);}
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      }
      g.computeVertexNormals();g.computeBoundingSphere();geometry.push(g);
      const m=new THREE.Mesh(g,material);m.castShadow=shadow;m.receiveShadow=true;parent.add(m);
    }
    mesh({positions:groundVerts,uvs:groundUV},floorMat,false);
    const coast:MeshData={positions:[],uvs:[]};
    let shoreline=0;
    for(const edge of shoreEdges.get(key)??[]){
      const {ax,az,bx,bz}=edge,ay=ground(ax,az),by=ground(bx,bz),length=Math.hypot(bx-ax,bz-az);
      // Only exposed banks receive an edge skirt; avoid drawing artificial walls in low water.
      if(Math.max(ay,by)<.25)continue;
      const a=[ax,-.2,az],b=[bx,-.2,bz],c=[bx,Math.max(0,by),bz],e=[ax,Math.max(0,ay),az];
      triangle(coast,a,b,c,[0,0],[length/3,0],[length/3,by/3]);
      triangle(coast,a,c,e,[0,0],[length/3,by/3],[0,ay/3]);shoreline+=length;
    }
    mesh(coast,seawallMat,false);
    walls.forEach((w,i)=>mesh(w,facades[i],castShadows));partyWalls.forEach((w,i)=>mesh(w,architecture.partyWalls[i],false));shops.forEach((s,i)=>mesh(s,architecture.storefronts[i],false));mesh(roofs,roofMat,false);
    for(const d of detailedFallbacks){const fallback=new THREE.Group();mesh(d.walls,facades[d.variant],castShadows,fallback);mesh(d.roofs,roofMat,castShadows,fallback);group.add(fallback);void detailedLibrary.attach(d.fit,d.b.minY,group,fallback).then(ok=>{if(ok&&!disposed&&group.parent){document.documentElement.dataset.nycDetailedBuildings=String(Number(document.documentElement.dataset.nycDetailedBuildings||0)+1);}});}
    mesh(empireWalls,facades[2],castShadows,empireFallback);mesh(empireRoofs,roofMat,castShadows,empireFallback);group.add(empireFallback);
    const lateral:number[]=[];
    const roadVerts:number[]=[],stripeVerts:number[]=[],curbVerts:number[]=[],crossingVerts:number[]=[],pathVerts:number[]=[],sidewalkVerts:number[]=[],seamVerts:number[]=[];
    let sidewalkMeters=0,crosswalkBars=0;
    const onRoad=(x:number,z:number,margin=0)=>nearRoads(x,z).some(s=>{const t=(x-s.ax)*s.dx+(z-s.az)*s.dz;return t>=-margin&&t<=s.length+margin&&Math.abs((x-s.ax)*s.dz-(z-s.az)*s.dx)<s.width/2+margin;});
    const frontageClear=(x:number,z:number,r:number)=>land(x,z)&&![...nearbyObstacles(x,z,r)].some(b=>x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&b.minY<ground(x,z)+1.5&&b.maxY>ground(x,z)&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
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
          if(out===roadVerts)lateral.push(w,w,w,w,-w,w,w,w,-w,w,-w,w);
        };
        // Subdivide long segments to follow the same DEM surface as traversal.
        // OSM crossing links are markings, never raised concrete ribbons across a traffic lane.
        if(road.c==='crossing'){
          for(let k=.45;k+.45<len;k+=.95){
            const m=k+.225,x=ax+dx*m/len,z=az+dz*m/len;
            if(!onRoad(x,z,.15))continue;
            ribbon(crossingVerts,ax+dx*k/len,az+dz*k/len,ax+dx*(k+.45)/len,az+dz*(k+.45)/len,Math.min(1.65,Math.max(.9,half)),.089);crosswalkBars++;
          }continue;
        }
        const isPath=/^(footway|path|cycleway|pedestrian|steps)$/.test(road.c);
        const span=isPath?2:8;
        for(let k=0;k<len;k+=span){const end=Math.min(len,k+span),m=(k+end)/2;if(isPath&&onRoad(ax+dx*m/len,az+dz*m/len,.25))continue;ribbon(isPath?pathVerts:roadVerts,ax+dx*k/len,az+dz*k/len,ax+dx*end/len,az+dz*end/len,half,isPath?.068:.06);}
        if(half>=3&&/^(primary|secondary|tertiary|residential|unclassified)$/.test(road.c)){
          const lanes=Math.min(4,Math.max(1,Math.floor(half/3.1+.45)));
          for(let k=3;k+2<len-2;k+=7){
            const ux=dx/len,uz=dz/len;
            if(crossStreet(ax+ux*(k+1),az+uz*(k+1),ux,uz,1.1))continue;
            for(let line=1-lanes;line<lanes;line++){
              const off=line*half/lanes,x=ax+ux*k+nx*off,z=az+uz*k+nz*off;
              ribbon(line?crossingVerts:stripeVerts,x,z,x+ux*2,z+uz*2,line?.058:.075,.085);
            }
          }
          // Raised-looking slab bands (visual only) taper where actual building footprints or junctions interrupt them.
          for(const sign of [-1,1])for(let k=0;k<len;k+=3){
            const end=Math.min(len,k+3),mid=(k+end)/2,ux=dx/len,uz=dz/len;
            for(const width of [2.0,1.4,.8]){
              const off=sign*(half+.24+width/2),x=ax+ux*mid+nx*off,z=az+uz*mid+nz*off;
              if(crossStreet(x,z,ux,uz,2.5))break;
              const valid=[k,mid,end].every(d=>[half+.30,half+.24+width-.08].every(o=>{const X=ax+ux*d+nx*sign*o,Z=az+uz*d+nz*sign*o;return !onRoad(X,Z,.08)&&frontageClear(X,Z,.08);}));
              if(!valid)continue;
              ribbon(sidewalkVerts,ax+ux*k+nx*off,az+uz*k+nz*off,ax+ux*end+nx*off,az+uz*end+nz*off,width/2,.098);
              const joint=end-.025;if(end-k>1)ribbon(seamVerts,ax+ux*joint+nx*off,az+uz*joint+nz*off,ax+ux*end+nx*off,az+uz*end+nz*off,width/2,.101);
              sidewalkMeters+=end-k;break;
            }
          }
          for(const sign of [-1,1])for(let k=0;k<len;k+=3){const end=Math.min(len,k+3),off=sign*(half+.12),m=(k+end)/2;if([k,m,end].some(t=>crossStreet(ax+dx*t/len+nx*off,az+dz*t/len+nz*off,dx/len,dz/len,1.5)))continue;ribbon(curbVerts,ax+dx*k/len+nx*off,az+dz*k/len+nz*off,ax+dx*end/len+nx*off,az+dz*end/len+nz*off,.13,.115);}

        }
      }
    }
    const roadUV:number[]=[];for(let i=0;i<roadVerts.length;i+=3)roadUV.push(roadVerts[i]/2,roadVerts[i+2]/2);
    mesh({positions:roadVerts,uvs:roadUV},roadMat,false);
    const sidewalkUV:number[]=[];for(let i=0;i<sidewalkVerts.length;i+=3)sidewalkUV.push(sidewalkVerts[i]/1.8,sidewalkVerts[i+2]/1.8);
    mesh({positions:sidewalkVerts,uvs:sidewalkUV},sidewalkMat,false);mesh({positions:seamVerts,uvs:[]},seamMat,false);

    const pathUV:number[]=[];for(let i=0;i<pathVerts.length;i+=3)pathUV.push(pathVerts[i]/2.5,pathVerts[i+2]/2.5);mesh({positions:pathVerts,uvs:pathUV},floorMat,false);mesh({positions:stripeVerts,uvs:[]},stripeMat,false);mesh({positions:curbVerts,uvs:[]},curbMat,false);mesh({positions:crossingVerts,uvs:[]},crossingMat,false);
    const parks:number[]=[],plazas:number[]=[],piers:number[]=[],sports:number[]=[],sands:number[]=[];
    for(const [kind,verts] of Object.entries(tile.areas??{})){
      const target=/^(park|grass|wood|forest|garden|green|recreation)$/.test(kind)?parks:kind==='plaza'?plazas:kind==='pier'?piers:/^(sports|playground)$/.test(kind)?sports:kind==='sand'?sands:null;
      if(!target)continue;
      const stride=tile.v>=2?3:2;
      for(let i=0;i+stride-1<verts.length;i+=stride){const x=ox+verts[i]/10,z=oz+verts[i+1]/10;target.push(x,ground(x,z)+(target===parks?.035:.044),z);}
    }
    let parkArea=0;for(let i=0;i+8<parks.length;i+=9)parkArea+=Math.abs((parks[i+3]-parks[i])*(parks[i+8]-parks[i+2])-(parks[i+6]-parks[i])*(parks[i+5]-parks[i+2]))/2;
    const profile=surfaceProfile(buildings,parkArea/(256*256),waterSamples/Math.max(1,waterSamples+landSamples));
    // Distinct ground palettes using existing vertex colours and material batches.
    const tint=profile==='waterfront'?[.88,.93,.95]:profile==='green'?[.91,.95,.87]:profile==='highrise'?[.98,.98,.99]:[.98,.94,.90];
    for(const child of group.children){if(!(child instanceof THREE.Mesh)||child.material!==floorMat)continue;const colors=child.geometry.getAttribute('color');if(!colors)continue;for(let i=0;i<colors.count;i++)colors.setXYZ(i,colors.getX(i)*tint[0],colors.getY(i)*tint[1],colors.getZ(i)*tint[2]);colors.needsUpdate=true;}
    for(const [positions,material,scale] of [[parks,parkMat,2.7],[plazas,plazaMat,1.6],[piers,pierMat,2.2],[sports,sportsMat,2.8],[sands,sandMat,3]] as const){if(positions.length%9!==0)continue;const uv:number[]=[];for(let i=0;i<positions.length;i+=3)uv.push(positions[i]/scale,positions[i+2]/scale);mesh({positions,uvs:uv},material,false);}
    const publicSpaceTriangles=(plazas.length+piers.length+sports.length+sands.length)/9;
    const stride=tile.v>=2?3:2,treePoints=tile.trees??[],total=Math.floor(treePoints.length/stride),count=Math.min(total,280);
    const treeDetails:{x:number;y:number;z:number;h:number}[]=[];
    for(let n=0;n<count;n++){
      const i=Math.floor(n*total/count)*stride,x=ox+treePoints[i]/10,z=oz+treePoints[i+1]/10,y=ground(x,z);
      const h=4.5+((n*17+tile.x*3+tile.z*7)%11+11)%11*.25;
      treeDetails.push({x,y,z,h});
    }
    // Add trees only inside mapped vegetation triangles, with road/building and spacing guards.
    const generatedLimit=castShadows?20:10;let generated=0;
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
    const closeDetail=new THREE.Group(),farDetail=new THREE.Group();closeDetail.name='near street detail';farDetail.name='distant foliage';farDetail.visible=false;group.add(closeDetail,farDetail);
    // Soft canopy shade shares the existing contact mesh on low settings.
    if(!castShadows)for(const {x,z,h} of treeDetails){
      const radius=Math.min(3.4,h*.42),cx=x+radius*.28,cz=z+radius*.18;
      const edge=(i:number)=>{
        const angle=i*Math.PI/5,X=cx+Math.cos(angle)*radius,Z=cz+Math.sin(angle)*radius*.78;
        return [X,ground(X,Z)+.128,Z];
      };
      for(let i=0;i<10;i++){
        contactPositions.push(cx,ground(cx,cz)+.128,cz,...edge(i),...edge(i+1));
        contactAlpha.push(.95,0,0);
      }
    }
    if(contactPositions.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(contactPositions,3));g.setAttribute('shade',new THREE.Float32BufferAttribute(contactAlpha,1));const colors=new Float32Array(contactAlpha.length*3).fill(1);g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.computeBoundingSphere();geometry.push(g);const shade=new THREE.Mesh(g,contactMat);shade.name='facade-contact-shadows';group.add(shade);}
    const detail=detailKit.attach(group,localStreets,buildings.filter(b=>!chosen.has(b.id)),ground,land,treeDetails,castShadows,closeDetail,farDetail);
    const facadeParts=facadeGeometry.attach(closeDetail,buildings.filter(b=>!isEmpireSourceBuilding(b.id)&&!chosen.has(b.id)),localStreets,ground,castShadows);
    removeDistant(key);root.add(group);residents.set(key,{group,geometry,buildings,streets:localStreets,zipPoints:zipPointsForBuildings(buildings),closeDetail,farDetail,profile,shoreline,detail,infill:infill.length,facadeParts,sidewalkMeters,crosswalkBars,publicSpaceTriangles,empireFallback});dirty=true;
  }
  function removeTile(key:string,record:ResidentTile){
    detailKit.detach(record.group);root.remove(record.group);record.group.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();});record.geometry.forEach(g=>g.dispose());residents.delete(key);dirty=true;
  }
  function readyAt(pos:Vec3):boolean{
    const key=`${Math.floor(pos.x/256)}_${Math.floor(pos.z/256)}`;
    return ready&&known.has(key)&&indexedTilesAround(pos.x,pos.z,1,known).every(k=>residents.has(k));
  }
  function traversalReadyAt(pos:Vec3){return ready&&traversalTilesReady(pos.x,pos.z,known,residents);}
  let lastStreamCellX = NaN, lastStreamCellZ = NaN, lastWanted: string[] = [];
  function updateDynamicCity(_dt:number,_elapsed:number,pos?:Vec3,velocity?:Vec3){
    detailKit.updateSignals(_elapsed);
    if(disposed||!ready||!pos)return;
    riverNormal.offset.set((_elapsed*.008)%1,(_elapsed*.004)%1);
    landmarks.update(pos.x,pos.z);updateDressing(pos);
    const cellX = Math.floor(pos.x / 24), cellZ = Math.floor(pos.z / 24);
    const cellChanged = cellX !== lastStreamCellX || cellZ !== lastStreamCellZ;
    const needsStreamWork = cellChanged || dirty || pending.size > 0 || lastWanted.some(k => !residents.has(k));
    if (needsStreamWork) {
      lastStreamCellX = cellX; lastStreamCellZ = cellZ;
      const wanted=prioritizedCityTiles(indexedTilesAround(pos.x,pos.z,2,known),pos.x,pos.z,velocity?.x??0,velocity?.z??0),keep=retainedCityTiles(wanted,residents.keys(),pos.x,pos.z,castShadows?6:4);
      lastWanted = wanted;
      const context=indexedTilesAround(pos.x,pos.z,3,known);
      const contextSet=new Set(context);
      for(const key of distant.keys())if(!contextSet.has(key)||residents.has(key))removeDistant(key);
      for(const key of distantEmpty)if(!contextSet.has(key))distantEmpty.delete(key);
      const neededFiles=new Set(context.map(k=>spans.get(k)!.file));
      for(const [key,record] of residents)if(!keep.has(key))removeTile(key,record);
      for(const key of wanted)requestRegion(spans.get(key)!.file);
      for(const key of context)requestRegion(spans.get(key)!.file);
      // While playing, spread noncritical geometry construction across frames instead of batching it.
      let budget=streamingBuildBudget(traversalReadyAt(pos),castShadows);
      const started=performance.now();
      for(const key of wanted){
        if(!budget||(budget<2&&performance.now()-started>4))break;
        if(residents.has(key)||Date.now()<(tileFailures.get(key)??0))continue;
        const span=spans.get(key)!,bytes=regions.get(span.file);if(!bytes)continue;
        budget--;
        const tileStarted=performance.now();
        try{
          if(span.offset+span.length>bytes.byteLength)throw new Error('Invalid tile slice');
          const tile=decodeTileBinary(bytes.slice(span.offset,span.offset+span.length));
          if(key!==`${tile.x}_${tile.z}`)throw new Error('Incorrect tile coordinates');
          addTile(key,tile);tileFailures.delete(key);
        }catch(e){tileFailures.set(key,Date.now()+5000);reportAsset('city','error',String(e));}
        finally{streamBuildMs+=performance.now()-tileStarted;streamBuildCount++;}
      }
      // Coarse skyline silhouettes use surveyed positions only. They bridge streaming gaps
      // until full geometry takes over; never enter the collision or swing-anchor lists.
      let skylineBudget=castShadows?2:1;
      for(const key of [...context].sort((a,b)=>distanceToCityTile(a,pos.x,pos.z)-distanceToCityTile(b,pos.x,pos.z))){
        if(!skylineBudget)break;if(residents.has(key)||distant.has(key)||distantEmpty.has(key))continue;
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
      for(const [key,record] of residents){
        const distance=distanceToCityTile(key,pos.x,pos.z);
        record.closeDetail.visible=cityDetailVisible(distance,record.closeDetail.visible,castShadows);
        record.farDetail.visible=!record.closeDetail.visible;
      }
      for(const key of tileFailures.keys())if(!keep.has(key))tileFailures.delete(key);
    }
    const changed=dirty;
    if(dirty){
      for(const t of residents.values())if(t.empireFallback)t.empireFallback.visible=!landmarks.empireReplaced();
      const landmarkBuildings=landmarks.colliders(pos.x,pos.z);
      const buildings=[...residents.values()].flatMap(t=>t.buildings).concat(landmarkBuildings);
      city.buildings.splice(0,city.buildings.length,...buildings);refreshBuildingIndex(city.buildings);
      const zips=[...residents.values()].flatMap(t=>t.zipPoints).concat(zipPointsForBuildings(landmarkBuildings));city.zipPoints.splice(0,city.zipPoints.length,...zips);
      activeStreets=[...residents.values()].flatMap(t=>t.streets);
      city.activeStreets=activeStreets;
      const details=[...residents.values()].map(t=>t.detail);
      const profiles={highrise:0,neighbourhood:0,green:0,waterfront:0};for(const r of residents.values())profiles[r.profile]++;
      document.documentElement.dataset.nycDistrictProfiles=JSON.stringify(profiles);
      document.documentElement.dataset.nycVisualDetail=JSON.stringify({facades:facades.length,storefronts:architecture.storefronts.length,infill:[...residents.values()].reduce((n,t)=>n+t.infill,0),facadeParts:[...residents.values()].reduce((n,t)=>n+t.facadeParts,0),lamps:details.reduce((n,d)=>n+d.lamps,0),lampPools:details.reduce((n,d)=>n+d.lampPools,0),leafClusters:details.reduce((n,d)=>n+d.leafClusters,0),roofDetails:details.reduce((n,d)=>n+d.roofDetails,0),streetFurniture:details.reduce((n,d)=>n+d.streetFurniture,0),signals:details.reduce((n,d)=>n+d.signals,0),roofUnits:details.reduce((n,d)=>n+d.roofUnits,0),waterTowers:details.reduce((n,d)=>n+d.waterTowers,0),publicSpaceTriangles:[...residents.values()].reduce((n,r)=>n+r.publicSpaceTriangles,0),crosswalkBars:[...residents.values()].reduce((n,r)=>n+r.crosswalkBars,0),sidewalkMeters:Math.round([...residents.values()].reduce((n,r)=>n+r.sidewalkMeters,0)),shorelineMeters:Math.round([...residents.values()].reduce((n,r)=>n+r.shoreline,0))});
      dirty=false;document.documentElement.dataset.manhattanResident=String(residents.size);
      document.documentElement.dataset.manhattanBuildings=String(buildings.length);
    }
    if(changed||_elapsed-lastStreamStats>=1){
      document.documentElement.dataset.nycSkylineTiles=String(distant.size);
      document.documentElement.dataset.nycStreaming=JSON.stringify({resident:residents.size,required:lastWanted.length,nearDetail:[...residents.values()].filter(t=>t.closeDetail.visible).length,buildCount:streamBuildCount,buildMs:Number(streamBuildMs.toFixed(2)),regionBuffers:regions.size,pending:pending.size});
      lastStreamStats=_elapsed;streamBuildMs=0;streamBuildCount=0;
    }
    if(traversalReadyAt(pos))streetPopulation.update(_elapsed,pos,activeStreets);
    if(readyAt(pos))reportAsset('city','ready',(full?'NYC Roam full dataset':'NYC Roam bundled Midtown')+' · polygon buildings and matched collision');
  }
  function setWeatherMode(mode:WeatherMode){city.streetWeather=mode;baseMat.color.setHex(mode==='night'?0x233646:mode==='rain'?0x3b4650:0x344d58);baseMat.roughness=mode==='rain'?.66:.48;baseMat.normalScale.setScalar(mode==='rain'?.9:.65);roadMat.roughness=mode==='rain'?.38:.91;floorMat.roughness=mode==='rain'?.62:.94;sidewalkMat.roughness=floorMat.roughness;plazaMat.roughness=floorMat.roughness;pierMat.roughness=floorMat.roughness;sportsMat.roughness=roadMat.roughness;contactMat.opacity=mode==='night'?.24:.38;roadMat.color.setHex(mode==='rain'?0x737d82:0x767a7b);floorMat.color.setHex(mode==='rain'?0xa3a8a5:0xbebdb6);roofMat.roughness=mode==='rain'?.46:.8;architecture.setWeather(mode);detailKit.setWeather(mode==='night');}
  reportAsset('empire','ready','Original Empire State model retained in original campaign');
  return {prepareView:streetPopulation.prepareView,root,waterMesh,readyAt,traversalReadyAt,setWeatherMode,updateDynamicCity,dispose:()=>{
    disposed=true;controller.abort();streetPopulation.dispose();landmarks.dispose();disposeDressing(dressing);for(const [k,r] of residents)removeTile(k,r);
    for(const key of distant.keys())removeDistant(key);distantMaterial.dispose();
    regions.clear();pending.clear();tileFailures.clear();shoreEdges.clear();trunkGeo.dispose();baseGeo.dispose();architecture.dispose();detailKit.dispose();facadeGeometry.dispose();detailedLibrary.dispose();
    [floorMat,roadMat,stripeMat,parkMat,roofMat,baseMat,trunkMat,curbMat,crossingMat,seawallMat,sidewalkMat,seamMat,contactMat,plazaMat,pierMat,sportsMat,sandMat].forEach(m=>m.dispose());ownedTextures.forEach(t=>t.dispose());
  }};
}
