import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import type { CityLayout } from '../game/cityData';
import type { BuildingAABB, ZipPoint } from '../game/types';

const BASE = '/models/city/expansion/';
const WHITE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const LOTS = [[-136,-205],[-84,-205],[-32,-205],[32,-205],[84,-205],[136,-205],[-136,-154],[-84,-154],[84,-154],[136,-154]] as const;
const buildingName = /building|tower|condo|skyscraper|apartment|office|hotel|high.?rise|mid.?rise|house/i;
const excludedName = /road|sidewalk|tree|lamp|ground|terrain|car|roof.?prop|window|door|glass|fence/i;

async function getBytes(name: string): Promise<ArrayBuffer> {
  const response = await fetch(BASE + name, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(name + ' HTTP ' + response.status);
  return response.arrayBuffer();
}
function finiteBox(box: THREE.Box3): boolean {
  return !box.isEmpty() && [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite);
}
function overlaps(a: THREE.Box3, b: BuildingAABB): boolean {
  return a.min.x < b.maxX + 2 && a.max.x > b.minX - 2 && a.min.z < b.maxZ + 2 && a.max.z > b.minZ - 2;
}
export interface ExpansionBundle {
  root: THREE.Group;
  buildings: BuildingAABB[];
  zipPoints: ZipPoint[];
  missingTextures: number;
}

export async function loadCityExpansion(city: CityLayout, castShadows: boolean): Promise<ExpansionBundle> {
  const manager = new THREE.LoadingManager();
  const missing = new Set<string>();
  manager.setURLModifier(url => {
    if (/^(blob:|data:)/.test(url)) return url;
    if (/\.(png|jpe?g|tga|bmp|tif?f|psd|dds)(\?.*)?$/i.test(url)) {
      missing.add(url);
      // Original external Windows-path textures were not supplied. Use available
      // local city textures where the filename indicates a clear material match.
      const name = url.toLowerCase().split(/[\\/]/).pop() || '';
      const normal = /normal|_n\./.test(name);
      if (/brick/.test(name)) return '/textures/nyc/brick_' + (normal ? 'n' : 'd') + '.jpg';
      if (/concrete/.test(name)) return '/textures/nyc/concrete_' + (normal ? 'n' : 'd') + '.jpg';
      if (/asphalt|road/.test(name)) return '/textures/nyc/asphalt_' + (normal ? 'n' : 'd') + '.jpg';
      if (!normal && /metal|steel/.test(name)) return '/textures/nyc/metal_d.jpg';
      if (!normal && /stone/.test(name)) return '/textures/nyc/stone_d.jpg';
      return WHITE;
    }
    return url;
  });
  const bytes = await getBytes('district.fbx');
  if (!new TextDecoder().decode(bytes.slice(0,23)).startsWith('Kaydara FBX Binary')) throw new Error('Invalid district FBX');
  const source = new FBXLoader(manager).parse(bytes, BASE);
  source.updateMatrixWorld(true);
  const all: { node: THREE.Object3D; box: THREE.Box3; score: number }[] = [];
  source.traverse(node => {
    if (node === source || excludedName.test(node.name)) return;
    if (!(node as THREE.Mesh).isMesh && !buildingName.test(node.name)) return;
    const box = new THREE.Box3().setFromObject(node);
    if (!finiteBox(box)) return;
    const s = box.getSize(new THREE.Vector3());
    if (Math.min(s.x,s.z,s.y) <= 0 || s.y < Math.max(s.x,s.z)*0.45 || s.y > Math.max(s.x,s.z)*18 || Math.min(s.x,s.z) < Math.max(s.x,s.z)*0.12) return;
    all.push({node, box, score: s.x*s.y*s.z*(buildingName.test(node.name)?3:1)});
  });
  all.sort((a,b) => b.score-a.score);
  const chosen: typeof all = [];
  for (const item of all) {
    if (chosen.some(other => {
      let node: THREE.Object3D | null = item.node;
      while (node) { if (node === other.node) return true; node = node.parent; }
      node = other.node;
      while (node) { if (node === item.node) return true; node = node.parent; }
      return other.box.containsPoint(item.box.getCenter(new THREE.Vector3())) || item.box.containsPoint(other.box.getCenter(new THREE.Vector3()));
    })) continue;
    chosen.push(item);
    if (chosen.length >= LOTS.length) break;
  }
  const root = new THREE.Group();
  root.name = 'Supplied FBX north district';
  const buildings: BuildingAABB[] = [];
  const zipPoints: ZipPoint[] = [];
  const pendingMaterials = new Set<THREE.Material>();
  for (const [i, item] of chosen.entries()) {
    const clone = item.node.clone(true);
    clone.matrix.copy(item.node.matrixWorld);
    clone.matrixAutoUpdate = false;
    const group = new THREE.Group();
    group.add(clone);
    const size = item.box.getSize(new THREE.Vector3());
    const center = item.box.getCenter(new THREE.Vector3());
    const scale = Math.min(32/Math.max(size.x,size.z), 110/size.y);
    const [x,z] = LOTS[i];
    group.scale.setScalar(scale);
    group.position.set(x-center.x*scale, -item.box.min.y*scale, z-center.z*scale);
    group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(group);
    if (!finiteBox(b) || b.max.y < 8 || b.min.z < -city.worldHalfSize+5 || b.max.z > -135 || [...city.buildings,...buildings].some(existing => overlaps(b,existing))) continue;
    const dimensions = b.getSize(new THREE.Vector3());
    const id = 'fbx_north_' + i;
    group.name = id + '_' + item.node.name;
    group.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = castShadows;
      node.receiveShadow = true;
      for (const mat of Array.isArray(node.material)?node.material:[node.material]) pendingMaterials.add(mat);
    });
    buildings.push({ id, x, z, width:dimensions.x, depth:dimensions.z, height:b.max.y, minX:b.min.x,maxX:b.max.x,minY:0,maxY:b.max.y,minZ:b.min.z,maxZ:b.max.z,style:'glass_tower',colorIndex:i%4,hasSpire:false,hasHelipad:false,hasWaterTower:false,isClimbable:true,isSwingable:true });
    const inset = Math.min(1.5,dimensions.x*.2,dimensions.z*.2);
    for (const [j,corner] of [[b.min.x+inset,b.min.z+inset],[b.max.x-inset,b.min.z+inset],[b.min.x+inset,b.max.z-inset],[b.max.x-inset,b.max.z-inset]].entries()) {
      zipPoints.push({id:id+'_zip_'+j,position:{x:corner[0],y:b.max.y+.25,z:corner[1]},buildingId:id,type:'ledge'});
    }
    root.add(group);
  }
  // Keep a continuous ground surface below the new northern district.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320,110),new THREE.MeshStandardMaterial({color:0x777b81,roughness:.95}));
  ground.rotation.x=-Math.PI/2;
  ground.position.set(0,-.03,-190);
  ground.receiveShadow=true;
  root.add(ground);
  if (!buildings.length) { disposeCityExpansion(root); disposeCityExpansion(source); throw new Error('No suitable playable FBX buildings found'); }
  // Release source-only geometry and materials; retained clones share those resources.
  const retainedGeometry = new Set<THREE.BufferGeometry>();
  root.traverse(o => { if (o instanceof THREE.Mesh) retainedGeometry.add(o.geometry); });
  source.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!retainedGeometry.has(o.geometry)) o.geometry.dispose();
    for (const mat of Array.isArray(o.material)?o.material:[o.material]) if (!pendingMaterials.has(mat)) mat.dispose();
  });
  return {root,buildings,zipPoints,missingTextures:missing.size};
}

export async function loadManhattanSkyline(): Promise<THREE.Group> {
  const bytes = await getBytes('skyline.obj');
  const root = new OBJLoader().parse(new TextDecoder().decode(bytes));
  const box = new THREE.Box3().setFromObject(root);
  if (!finiteBox(box)) throw new Error('Manhattan OBJ has no geometry');
  const size = box.getSize(new THREE.Vector3());
  if (size.x<=0 || size.y<=0 || size.z<=0) throw new Error('Manhattan OBJ has invalid bounds');
  const tex = await new THREE.TextureLoader().loadAsync(BASE+'skyline.jpg');
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=2;
  const material=new THREE.MeshStandardMaterial({map:tex,roughness:.9,metalness:0});
  root.traverse(node=>{
    if (node instanceof THREE.Mesh) {
      for (const old of Array.isArray(node.material)?node.material:[node.material]) old.dispose();
      node.material=material;
      node.castShadow=false;
      node.receiveShadow=false;
    }
  });
  const scale=Math.min(760/size.x,220/size.y,190/size.z);
  const center=box.getCenter(new THREE.Vector3());
  root.scale.setScalar(scale);
  // Keep all geometry north of the playable world, within the existing far plane.
  root.position.set(-center.x*scale,-box.min.y*scale,-285-box.max.z*scale);
  root.name='Supplied textured Manhattan OBJ skyline';
  return root;
}

export function disposeCityExpansion(root: THREE.Object3D): void {
  const geometries=new Set<THREE.BufferGeometry>();
  const materials=new Set<THREE.Material>();
  const textures=new Set<THREE.Texture>();
  root.traverse(node=>{
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const mat of Array.isArray(node.material)?node.material:[node.material]) {
      materials.add(mat);
      for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  geometries.forEach(g=>g.dispose());
  materials.forEach(m=>m.dispose());
  textures.forEach(t=>t.dispose());
}
