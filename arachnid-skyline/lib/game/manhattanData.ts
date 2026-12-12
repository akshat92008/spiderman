import { generateCityLayout, type CityLayout } from './cityData';
import type { BuildingAABB, ZipPoint } from './types';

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
  };
}

// AABB massing intentionally matches the existing physics exactly. Original polygon
// rings remain in the attributed source files for a later polygon-collision upgrade.
// Terrain is flattened in this compatibility preview, not in the source database.
export function buildingsForTile(tile: TileJson): BuildingAABB[] {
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
    const minY = Math.max(0, b.m ?? 0), maxY = Math.max(minY + 1, b.h);
    const width = maxX - minX, depth = maxZ - minZ;
    if (!(width >= 1 && depth >= 1 && Number.isFinite(maxY))) continue;
    const style: BuildingAABB['style'] = b.a === 1 || maxY >= 100 ? 'glass_tower' : b.a === 10 ? 'art_deco' : 'brick_midrise';
    result.push({ id: `osm_${tile.x}_${tile.z}_${i}`, x: (minX+maxX)/2, z: (minZ+maxZ)/2,
      minX,maxX,minZ,maxZ,minY,maxY,width,depth,height:maxY,style,colorIndex:i%4,
      hasSpire:false,hasHelipad:false,hasWaterTower:false,isClimbable:true,isSwingable:true });
  }
  return result;
}
export function zipPointsForBuildings(buildings: BuildingAABB[]): ZipPoint[] {
  const points: ZipPoint[] = [];
  for (const b of buildings) {
    if (b.maxY < 12 || b.width < 3 || b.depth < 3) continue;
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
