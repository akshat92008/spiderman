import { footprintOverlaps, rayFootprint } from './buildingFootprints';
import type { BuildingAABB, BuildingStyle, Vec3, ZipPoint } from './types';
import { NYC_REAL_BUILDINGS } from './nycBuildingsData';
import {createStreetObstacleIndex} from './streetPopulationLayout';

export interface CityLayout {
  mapKind?: 'legacy' | 'manhattan-preview';
  interiorKind?:import('./interiorLayout').InteriorKind;
  activeStreets?: import('./streetSegments').StreetSegment[];
  streetThreats?: Vec3[];
  streetInteraction?: import('./streetInteraction').StreetInteraction;
  streetWrist?: Vec3;
  streetPlayerHeight?: number;
  streetWeather?: import('./types').WeatherMode;
  pursuitVehicle?:Vec3;
  trafficVehicles?:{x:number;z:number}[];
  buildings: BuildingAABB[];
  zipPoints: ZipPoint[];
  avenueXs: number[]; // north-south roads (center X)
  streetZs: number[]; // east-west roads (center Z)
  parkRect: { minX: number; maxX: number; minZ: number; maxZ: number };
  harborPlaza: { center: Vec3; radius: number };
  waterlineZ: number; // south waterfront edge
  worldHalfSize: number;
  worldBounds?: { minX:number; maxX:number; minZ:number; maxZ:number };
  groundHeightAt?: (x:number,z:number)=>number;
  landAt?: (x:number,z:number)=>boolean;
  spawnPos: Vec3;
  spawnYaw: number;
  bossArenaCenter: Vec3;
  crimeLocations: {
    armoredHeist: Vec3;
    rooftopRaid: Vec3;
    waterfrontHostage: Vec3;
  };
}

// Index only explicitly registered streamed collider arrays; ad-hoc arrays retain exact legacy behavior.
const buildingIndices=new WeakMap<BuildingAABB[],{length:number;query:ReturnType<typeof createStreetObstacleIndex>;order:Map<BuildingAABB,number>}>();
export function refreshBuildingIndex(buildings:BuildingAABB[]){
 buildingIndices.set(buildings,{length:buildings.length,query:createStreetObstacleIndex(buildings),order:new Map(buildings.map((b,i)=>[b,i]))});
}
export function nearbyBuildings(buildings:BuildingAABB[],x:number,z:number,r:number):BuildingAABB[]{
 const idx=buildingIndices.get(buildings);
 if(!idx||idx.length!==buildings.length||!Number.isFinite(r)||r>384||r<0)return buildings;
 return [...idx.query(x,z,r)].sort((a,b)=>idx.order.get(a)!-idx.order.get(b)!);
}
export interface RayHit {
  point: Vec3;
  normal: Vec3;
  distance: number;
  building: BuildingAABB;
}

export const BLOCK_SIZE = 54;
export const ROAD_WIDTH = 16;
export const CELL_STRIDE = BLOCK_SIZE + ROAD_WIDTH; // 70m per city block

/**
 * Generates the real New York City Manhattan layout synchronized 1:1 with the user's
 * 81-building 3D NYC city model (`public/models/city/nyc_manhattan.glb`).
 * - Grand Avenue (x = 0, 28m wide) & Midtown Cross Blvd (z = 0, 28m wide) align directly with real streets
 * - All 81 skyscrapers (up to 200.5m tall) provide exact raycast web-anchors, wall-runs, and rooftop landings
 * - Real NYC plazas host Midtown Boss Fights (Vulture, Rhino, Dr. Doom) and Harbor Plaza (Venom)
 */
export function generateCityLayout(): CityLayout {
  const buildings: BuildingAABB[] = [];
  const zipPoints: ZipPoint[] = [];

  // Real open Manhattan avenues (N-S) & cross streets (E-W) from nyc_manhattan.glb (offset X=+46, Z=+4)
  const avenueXs = [-170, -86, 0, 90, 174];
  const streetZs = [-134, -67, 0, 73, 138];

  NYC_REAL_BUILDINGS.forEach(([rawId, minX, maxX, minY, maxY, minZ, maxZ], idx) => {
    const width = Math.max(2, maxX - minX);
    const depth = Math.max(2, maxZ - minZ);
    const height = Math.max(4, maxY);
    const x = (minX + maxX) * 0.5;
    const z = (minZ + maxZ) * 0.5;

    let style: BuildingStyle = 'glass_tower';
    if (height >= 120) style = 'spire_landmark';
    else if (rawId.includes('LOW_RISE') || height < 26) style = 'brick_midrise';
    else if (idx % 3 === 1) style = 'art_deco';

    const b: BuildingAABB = {
      id: `nyc_${rawId}`,
      x,
      z,
      width,
      depth,
      height,
      minX,
      maxX,
      minY: Math.min(0, minY),
      maxY: height,
      minZ,
      maxZ,
      style,
      colorIndex: idx % 4,
      hasSpire: height >= 130,
      hasHelipad: height >= 42 && height <= 70 && width >= 22 && depth >= 18,
      hasWaterTower: height >= 20 && height < 45 && idx % 2 === 0,
      isClimbable: true,
      isSwingable: true,
    };
    buildings.push(b);

    // Register rooftop corner zip points on every mid/high-rise skyscraper for Web Zip + Point Launch
    if (height >= 16) {
      const inset = Math.min(1.5, width * 0.2, depth * 0.2);
      const corners: [number, number][] = [
        [b.minX + inset, b.minZ + inset],
        [b.maxX - inset, b.minZ + inset],
        [b.minX + inset, b.maxZ - inset],
        [b.maxX - inset, b.maxZ - inset],
      ];
      corners.forEach(([cx, cz], cIdx) => {
        zipPoints.push({
          id: `${b.id}_zip_${cIdx}`,
          position: { x: cx, y: height + 0.25, z: cz },
          buildingId: b.id,
          type: b.hasSpire ? 'spire' : 'ledge',
        });
      });
    }
  });

  // Real open NYC Plaza B1_0_P1 (Midtown Park / Vulture, Rhino & Dr. Doom Arena)
  const parkRect = { minX: -46, maxX: -16, minZ: 105, maxZ: 127 };
  // Real open NYC Plaza B3_0_P0 (Harbor Waterfront / Venom Arena)
  const bossArenaCenter: Vec3 = { x: 116, y: 0, z: 118 };

  // Spawn hero in the center of real Manhattan Grand Avenue (x = 0, z = 48, 28m wide boulevard)
  // facing North (-Z, yaw = 0) straight down the skyscraper canyon!
  const spawnPos: Vec3 = { x: 0, y: 0, z: 48 };
  const spawnYaw = 0;

  return {
    buildings,
    zipPoints,
    avenueXs,
    streetZs,
    parkRect,
    harborPlaza: { center: bossArenaCenter, radius: 26 },
    waterlineZ: 156,
    worldHalfSize: 255,
    spawnPos,
    spawnYaw,
    bossArenaCenter,
    crimeLocations: {
      armoredHeist: { x: 0, y: 0, z: 0 }, // Grand Ave & Midtown Cross Blvd intersection
      rooftopRaid: { x: 32.1, y: 46.02, z: -25.3 }, // Real Midtown skyscraper rooftop (MID_RISE_B2_2_P0)
      waterfrontHostage: { x: 90, y: 0, z: 136 }, // Southern Waterfront Promenade
    },
  };
}

/**
 * Exact Ray vs AABB slab intersection returning nearest hit point & surface normal.
 */
export function rayIntersectAABB(
  origin: Vec3,
  dir: Vec3,
  b: BuildingAABB,
  maxDist: number
): RayHit | null {
  let tmin = 0.001;
  let tmax = maxDist;
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };

  // X slab
  if (Math.abs(dir.x) < 1e-7) {
    if (origin.x < b.minX || origin.x > b.maxX) return null;
  } else {
    const invD = 1 / dir.x;
    let t1 = (b.minX - origin.x) * invD;
    let t2 = (b.maxX - origin.x) * invD;
    let nx = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      nx = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitNormal = { x: nx, y: 0, z: 0 };
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-7) {
    if (origin.y < b.minY || origin.y > b.maxY) return null;
  } else {
    const invD = 1 / dir.y;
    let t1 = (b.minY - origin.y) * invD;
    let t2 = (b.maxY - origin.y) * invD;
    let ny = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      ny = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitNormal = { x: 0, y: ny, z: 0 };
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-7) {
    if (origin.z < b.minZ || origin.z > b.maxZ) return null;
  } else {
    const invD = 1 / dir.z;
    let t1 = (b.minZ - origin.z) * invD;
    let t2 = (b.maxZ - origin.z) * invD;
    let nz = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      nz = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitNormal = { x: 0, y: 0, z: nz };
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (tmin < 0.001 || tmin > maxDist) return null;

  return {
    point: {
      x: origin.x + dir.x * tmin,
      y: origin.y + dir.y * tmin,
      z: origin.z + dir.z * tmin,
    },
    normal: hitNormal,
    distance: tmin,
    building: b,
  };
}

/**
 * Raycasts against all buildings in the city and returns the closest real hit.
 */
export function raycastCity(
  origin: Vec3,
  dir: Vec3,
  buildings: BuildingAABB[],
  maxDist: number
): RayHit | null {
  let best: RayHit | null = null;
  let bestDist = maxDist;
  const endX=origin.x+dir.x*maxDist,endZ=origin.z+dir.z*maxDist;
  const candidates=nearbyBuildings(buildings,(origin.x+endX)*.5,(origin.z+endZ)*.5,Math.max(Math.abs(endX-origin.x),Math.abs(endZ-origin.z))*.5+.01);
  for (let i = 0; i < candidates.length; i++) {
    const b = candidates[i];
    const broad = rayIntersectAABB(origin, dir, b, bestDist);
    const hit = broad && b.footprint ? rayFootprint(origin,dir,b,bestDist) : broad;
    if (hit && hit.distance < bestDist) {
      bestDist = hit.distance;
      best = hit;
    }
  }
  return best;
}

/**
 * Returns the ground or rooftop height directly below (x, z) for a character at currentY.
 */
export function getSupportHeightAt(
  x: number,
  z: number,
  currentY: number,
  radius: number,
  buildings: BuildingAABB[]
): number {
  let supportY = 0;
  const candidates=nearbyBuildings(buildings,x,z,radius);
  for (let i = 0; i < candidates.length; i++) {
    const b = candidates[i];
    if (
      x + radius > b.minX &&
      x - radius < b.maxX &&
      z + radius > b.minZ &&
      z - radius < b.maxZ
    ) {
      if (b.footprint && !footprintOverlaps(x,z,radius,b.footprint)) continue;
      if (currentY >= b.maxY - 1.35 && b.maxY > supportY) {
        supportY = b.maxY;
      }
    }
  }
  return supportY;
}
