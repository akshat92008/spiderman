import * as THREE from 'three';
import type { CityLayout } from '../game/cityData';
import { buildingsForTile, zipPointsForBuildings, tilesAround, MANHATTAN_TILE_SIZE, type TileIndex, type TileJson } from '../game/manhattanData';
import { decodeTileBinary } from '../game/vendor/nycroam/tileBinary';
import type { BuildingAABB, Vec3, WeatherMode } from '../game/types';
import type { CitySceneHandle } from './cityBuilder';
import type { ProceduralTextureSet } from './textures';
import { reportAsset } from './assetStatus';

interface ResidentTile { group: THREE.Group; buildings: BuildingAABB[]; geometry: THREE.BufferGeometry[] }
const BASE='/manhattan/';
const ROAD_WIDTHS: Record<string,number> = { primary:14,secondary:11,tertiary:9,residential:7,unclassified:7,service:4,pedestrian:5,footway:2.5,path:2,cycleway:2.5 };

export function buildManhattanPreviewScene(city: CityLayout,textures: ProceduralTextureSet,castShadows:boolean): CitySceneHandle {
  const root = new THREE.Group();
  root.name='NYC Roam Midtown massing preview';
  const unitBox = new THREE.BoxGeometry(1,1,1);
  const floorGeo = new THREE.PlaneGeometry(MANHATTAN_TILE_SIZE,MANHATTAN_TILE_SIZE);
  const floorMat = new THREE.MeshStandardMaterial({color:0x999b98,map:textures.nycSidewalkDiffuse,roughness:.9});
  const roadMat = new THREE.MeshStandardMaterial({color:0x34383d,roughness:.93});
  const parkMat = new THREE.MeshStandardMaterial({color:0x566b3f,roughness:1});
  const roofMat = new THREE.MeshStandardMaterial({color:0x7b807e,map:textures.rooftopSurface,roughness:.8});
  const facades = [
    new THREE.MeshStandardMaterial({color:0xc2c4c5,map:textures.glassFacade,roughness:.45,metalness:.25}),
    new THREE.MeshStandardMaterial({color:0xd2c6b5,map:textures.artDecoFacade,roughness:.8}),
    new THREE.MeshStandardMaterial({color:0xbaa193,map:textures.brickFacade,roughness:.85})
  ];
  const baseGeo = new THREE.PlaneGeometry(2048,2048);
  const baseMat = new THREE.MeshStandardMaterial({color:0x777b7e,roughness:1});
  const waterMesh = new THREE.Mesh(baseGeo,baseMat);
  waterMesh.rotation.x=-Math.PI/2;waterMesh.position.y=-.04;
  root.add(waterMesh);
  const residents=new Map<string,ResidentTile>();
  const decoded=new Map<string,TileJson>();
  let disposed=false,failed=false,ready=false,dirty=false;
  const matrices=new THREE.Object3D();
  const materialArrays=facades.map(m=>[m,m,roofMat,roofMat,m,m]);
  const indexPromise=fetch(BASE+'index.json').then(async r=>{
    if(!r.ok)throw new Error('Midtown index HTTP '+r.status);
    const index=await r.json() as TileIndex;
    if(index.tileSize!==MANHATTAN_TILE_SIZE||index.tiles.length!==64)throw new Error('Unexpected Midtown index');
    return index;
  });
  reportAsset('city','loading','Loading attributed Midtown map tiles');
  // No remote runtime dependency: all four original region binaries ship with the game.
  indexPromise.then(async index=>{
    const regionEntries=await Promise.all(Object.values(index.regions).map(async region=>{
      const r=await fetch(BASE+region.f);if(!r.ok)throw new Error(region.f+' HTTP '+r.status);
      return {region,buffer:await r.arrayBuffer()};
    }));
    if(disposed)return;
    for(const {region,buffer} of regionEntries) {
      for(const [key,[offset,length]] of Object.entries(region.t)){
        if(offset<0||length<5||offset+length>buffer.byteLength)throw new Error('Invalid tile span '+key);
        const tile=decodeTileBinary(buffer.slice(offset,offset+length));
        if(key!==`${tile.x}_${tile.z}`)throw new Error('Incorrect tile coordinates '+key);
        decoded.set(key,tile);
      }
    }
    if(decoded.size!==64)throw new Error('Incomplete Midtown snapshot');
    ready=true;
  }).catch(error=>{
    if(disposed)return;failed=true;reportAsset('city','error',String(error));
  });

  function addTile(key:string,tile:TileJson) {
    const group=new THREE.Group(),geometry:THREE.BufferGeometry[]=[];
    group.name='manhattan_'+key;
    const floor=new THREE.Mesh(floorGeo,floorMat);
    floor.rotation.x=-Math.PI/2;
    floor.position.set((tile.x+.5)*MANHATTAN_TILE_SIZE,0,(tile.z+.5)*MANHATTAN_TILE_SIZE);
    floor.receiveShadow=true;group.add(floor);
    const buildings=buildingsForTile(tile);
    for(let style=0;style<3;style++){
      const set=buildings.filter(b=>(b.style==='glass_tower'?0:b.style==='art_deco'?1:2)===style);
      if(!set.length)continue;
      const mesh=new THREE.InstancedMesh(unitBox,materialArrays[style],set.length);
      for(let i=0;i<set.length;i++){
        const b=set[i];
        matrices.position.set(b.x,(b.minY+b.maxY)/2,b.z);
        matrices.scale.set(b.width,b.maxY-b.minY,b.depth);
        matrices.updateMatrix();mesh.setMatrixAt(i,matrices.matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
      mesh.castShadow=castShadows;mesh.receiveShadow=true;group.add(mesh);
    }
    // One road ribbon geometry per tile, using real centerlines and tagged widths.
    const roadVerts:number[]=[];
    const ox=tile.x*MANHATTAN_TILE_SIZE,oz=tile.z*MANHATTAN_TILE_SIZE;
    for(const road of tile.roads??[]){
      if(road.b)continue; // no pretend walkable bridge decks
      const half=Math.max(.7,Math.min(20,(road.w?road.w/10:(ROAD_WIDTHS[road.c]??3))/2));
      for(let i=0;i+3<road.p.length;i+=2){
        const ax=ox+road.p[i]/10,az=oz+road.p[i+1]/10,bx=ox+road.p[i+2]/10,bz=oz+road.p[i+3]/10;
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<.05)continue;
        const nx=-dz/len*half,nz=dx/len*half,y=.035;
        roadVerts.push(ax+nx,y,az+nz,bx+nx,y,bz+nz,bx-nx,y,bz-nz,
          ax+nx,y,az+nz,bx-nx,y,bz-nz,ax-nx,y,az-nz);
      }
    }
    if(roadVerts.length){
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(roadVerts,3));
      geo.computeVertexNormals();geometry.push(geo);
      const roads=new THREE.Mesh(geo,roadMat);roads.receiveShadow=true;group.add(roads);
    }
    const parks:number[]=[];
    for(const [kind,verts] of Object.entries(tile.areas??{})){
      if(!/park|grass|forest|garden|green|recreation/i.test(kind))continue;
      const stride=tile.v>=2?3:2;
      for(let i=0;i+stride-1<verts.length;i+=stride)parks.push(ox+verts[i]/10,.018,oz+verts[i+1]/10);
    }
    if(parks.length>=9&&parks.length%9===0){
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(parks,3));g.computeVertexNormals();
      geometry.push(g);group.add(new THREE.Mesh(g,parkMat));
    }
    root.add(group);residents.set(key,{group,geometry,buildings});dirty=true;
  }
  function removeTile(key:string,record:ResidentTile){
    root.remove(record.group);record.group.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose()});
    record.geometry.forEach(g=>g.dispose());residents.delete(key);dirty=true;
  }
  function readyAt(pos:Vec3):boolean{
    return ready&&!failed&&tilesAround(pos.x,pos.z,1).every(k=>residents.has(k));
  }
  function updateDynamicCity(_dt:number,_elapsed:number,pos?:Vec3){
    if(disposed||!ready||failed||!pos)return;
    const wanted=tilesAround(pos.x,pos.z,2),keep=new Set(wanted);
    for(const [key,record] of residents)if(!keep.has(key))removeTile(key,record);
    // Near tiles first; at most two integration operations per animation frame.
    let budget=2;
    for(const key of wanted){
      if(!budget)break;
      const tile=decoded.get(key);if(!tile||residents.has(key))continue;
      addTile(key,tile);budget--;
    }
    if(dirty){
      const buildings=[...residents.values()].flatMap(t=>t.buildings);
      city.buildings.splice(0,city.buildings.length,...buildings);
      const zips=zipPointsForBuildings(buildings);
      city.zipPoints.splice(0,city.zipPoints.length,...zips);
      dirty=false;
      document.documentElement.dataset.manhattanResident=String(residents.size);
      document.documentElement.dataset.manhattanBuildings=String(buildings.length);
    }
    if(readyAt(pos))reportAsset('city','ready','NYC Roam Midtown preview · original OSM tiles · matched massing colliders');
  }
  function setWeatherMode(mode:WeatherMode){
    roadMat.roughness=mode==='rain'?.55:.93;
    floorMat.roughness=mode==='rain'?.65:.9;
  }
  // Separate landmark models are not registered in this preview's coordinate system.
  reportAsset('empire','ready','Not used in Midtown massing preview; retained in original campaign');
  return {root,waterMesh,readyAt,setWeatherMode,updateDynamicCity,dispose:()=>{
    disposed=true;
    for(const [k,r] of residents)removeTile(k,r);
    decoded.clear();
    unitBox.dispose();floorGeo.dispose();baseGeo.dispose();
    [floorMat,roadMat,parkMat,roofMat,baseMat,...facades].forEach(m=>m.dispose());
  }};
}
