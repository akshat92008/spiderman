import { generateCityLayout, type CityLayout } from './cityData';
import type { BuildingAABB, ZipPoint } from './types';
import { edgeNormal, footprintContains } from './buildingFootprints';

export const MANHATTAN_TILE_SIZE = 256;
export const MANHATTAN_MIN_TILE = -4;
export const MANHATTAN_MAX_TILE = 3;
export const MANHATTAN_SPAWN = { x: 233.35, y: 0, z: 139.8 };

export interface TileBuilding {
  p: number[][];
  h: number;
  m?: number;
  b?: number;
  a?: number;
  k?: string;
}
export interface TileRoad {
  p: number[];
  c: string;
  w?: number;
  b?: number;
}
export interface TileJson {
  v: number;
  x: number;
  z: number;
  buildings?: TileBuilding[];
  roads?: TileRoad[];
  areas?: Record<string, number[]>;
  trees?: number[];
}
export interface TileIndex {
  tileSize: number;
  regions: Record<string, { f: string; t: Record<string, [number, number]> }>;
  tiles: string[];
}
export function createManhattanPreviewLayout(): CityLayout {
  return {
    ...generateCityLayout(),
    mapKind: 'manhattan-preview',
    buildings: [],
    zipPoints: [],
    avenueXs: [],
    streetZs: [],
    worldHalfSize: 1024,
    waterlineZ: 1024,
    spawnPos: { ...MANHATTAN_SPAWN },
    spawnYaw: 0,
    // Surveyed open spaces from the pinned tile dataset. Gameplay locations are fictional.
    parkRect:{minX:865,maxX:935,minZ:-935,maxZ:-865},
    bossArenaCenter:{x:-840,y:9,z:84},
    harborPlaza:{center:{x:-840,y:9,z:84},radius:45},
    crimeLocations:{armoredHeist:{x:156,y:20.5,z:480},rooftopRaid:{x:227.5,y:106.4,z:269.6},waterfrontHostage:{x:-480,y:11.8,z:900}},
  };
}

// Source footprints and baked DEM building elevations share the render/physics datum.
export function buildingsForTile(tile: TileJson, ground?: (x:number,z:number)=>number): BuildingAABB[] {
  const result: BuildingAABB[] = [];
  for (let i = 0; i < (tile.buildings?.length ?? 0); i++) {
    const b = tile.buildings![i];
    const ring = b.p?.[0];
    if (!ring || ring.length < 6 || !Number.isFinite(b.h)) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k + 1 < ring.length; k += 2) {
      const x = tile.x * MANHATTAN_TILE_SIZE + ring[k] / 10;
      const z = tile.z * MANHATTAN_TILE_SIZE + ring[k + 1] / 10;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const elevation=ground?.((minX+maxX)/2,(minZ+maxZ)/2)??0;
    const base=Number.isFinite(b.b)?b.b!:elevation;
    const raised=Math.max(0,b.m??0);
    let minY=base+raised;
    const maxY=Math.max(minY+1,base+b.h);
    // Ground-level walls must reach the DEM, but elevated building parts retain their surveyed clearance.
    if(ground&&raised<.05){
      let low=elevation;
      for(let k=0;k+1<ring.length;k+=2)low=Math.min(low,ground(tile.x*MANHATTAN_TILE_SIZE+ring[k]/10,tile.z*MANHATTAN_TILE_SIZE+ring[k+1]/10));
      minY=Math.min(minY,low-.12);
    }
    const width = maxX - minX, depth = maxZ - minZ;
    if (!(width >= 1 && depth >= 1 && Number.isFinite(maxY))) continue;
    const style: BuildingAABB['style'] = b.a === 1 || maxY-base >= 100 ? 'glass_tower' : b.a === 10 ? 'art_deco' : 'brick_midrise';
    const footprint=b.p.filter(r=>r.length>=6&&r.length%2===0&&r.every(Number.isFinite)).map(r=>r.map((v,k)=>v/10+(k%2===0?tile.x:tile.z)*MANHATTAN_TILE_SIZE));
    if(!footprint.length)continue;
    result.push({ footprint,id: `osm_${tile.x}_${tile.z}_${i}`, x: (minX+maxX)/2, z: (minZ+maxZ)/2,
      minX,maxX,minZ,maxZ,minY,maxY,width,depth,height:maxY,style,colorIndex:i%4,
      hasSpire:false,hasHelipad:false,hasWaterTower:false,isClimbable:true,isSwingable:true });
  }
  return result;
}
export function zipPointsForBuildings(buildings: BuildingAABB[]): ZipPoint[] {
  const points: ZipPoint[] = [];
  for (const b of buildings) {
    if (b.maxY < 12 || b.width < 3 || b.depth < 3) continue;
    if(b.footprint){
      const ring=b.footprint[0];
      let count=0;
      for(let i=0;i<ring.length&&count<6;i+=2){
        const j=(i+2)%ring.length;
        if(Math.hypot(ring[j]-ring[i],ring[j+1]-ring[i+1])<2)continue;
        const n=edgeNormal(ring[i],ring[i+1],ring[j],ring[j+1],b.footprint);
        const x=(ring[i]+ring[j])/2-n.x*.5,z=(ring[i+1]+ring[j+1])/2-n.z*.5;
        if(!footprintContains(x,z,b.footprint))continue;
        points.push({id:`${b.id}_zip_${count++}`,buildingId:b.id,type:'ledge',position:{x,y:b.maxY+.25,z}});
      }
      continue;
    }
    const inset = Math.min(1, b.width / 4, b.depth / 4);
    for (const [i, x, z] of [[0,b.minX+inset,b.minZ+inset],[1,b.maxX-inset,b.minZ+inset],
      [2,b.minX+inset,b.maxZ-inset],[3,b.maxX-inset,b.maxZ-inset]]) {
      points.push({id:`${b.id}_zip_${i}`,buildingId:b.id,type:'ledge',position:{x,y:b.maxY+0.25,z}});
    }
  }
  return points;
}
export function tilesAround(x: number, z: number, radius: number): string[] {
  const cx = Math.floor(x/MANHATTAN_TILE_SIZE), cz = Math.floor(z/MANHATTAN_TILE_SIZE);
  const keys: [string,number][] = [];
  for (let tx=Math.max(MANHATTAN_MIN_TILE,cx-radius);tx<=Math.min(MANHATTAN_MAX_TILE,cx+radius);tx++) {
    for(let tz=Math.max(MANHATTAN_MIN_TILE,cz-radius);tz<=Math.min(MANHATTAN_MAX_TILE,cz+radius);tz++) {
      keys.push([`${tx}_${tz}`,(tx-cx)**2+(tz-cz)**2]);
    }
  }
  return keys.sort((a,b)=>a[1]-b[1]).map(k=>k[0]);
}

export function indexedTilesAround(x:number,z:number,radius:number,known:ReadonlySet<string>):string[]{
  const cx=Math.floor(x/MANHATTAN_TILE_SIZE),cz=Math.floor(z/MANHATTAN_TILE_SIZE);
  const keys:[string,number][]=[];
  for(let tx=cx-radius;tx<=cx+radius;tx++)for(let tz=cz-radius;tz<=cz+radius;tz++){
    const key=`${tx}_${tz}`;if(known.has(key))keys.push([key,(tx-cx)**2+(tz-cz)**2]);
  }
  return keys.sort((a,b)=>a[1]-b[1]).map(k=>k[0]);
}
