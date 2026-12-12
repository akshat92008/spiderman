import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { SuitId } from '../game/types';
import { NYC_GLB_OFFSET_X, NYC_GLB_OFFSET_Z, NYC_REAL_BUILDINGS } from '../game/nycBuildingsData';

// 1x1 neutral white PNG data URI so broken embedded FBX Windows paths never trigger 404 console errors
const TRANSPARENT_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function createSafeLoadingManager(): THREE.LoadingManager {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    // Allow embedded GLB blob/data URIs and 3D model binaries; intercept ALL FBX-referenced texture images
    // because we explicitly bind our optimized PBR textures via a separate TextureLoader (zero 404s!)
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      return url;
    }
    // This manager is FBX-only. Texture references can be extensionless (e.g. `source`).
    return /\.fbx(?:\?.*)?$/i.test(url) ? url : TRANSPARENT_PIXEL;
  });
  return manager;
}

const sharedManager = createSafeLoadingManager();
const fbxLoader = new FBXLoader(sharedManager);
const gltfLoader = new GLTFLoader(new THREE.LoadingManager());
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();

function loadTex(url: string, isColor: boolean): THREE.Texture {
  const tex = texLoader.load(url);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function loadFbxAsync(url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    fbxLoader.load(url, resolve, undefined, reject);
  });
}

function loadGltfAsync(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
      undefined,
      reject
    );
  });
}

/**
 * Normalizes any loaded 3D character mesh so it stands flush at Y=0, centered on X/Z,
 * scaled to exact `targetHeight` meters, and rotated by `facingOffsetY` (default PI so +Z faces -Z).
 */
export function normalizeCharacterModel(
  raw: THREE.Object3D,
  targetHeight: number,
  facingOffsetY = Math.PI
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(raw);
  raw.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.y, 0.001);
  const scale = targetHeight / maxDim;
  raw.scale.multiplyScalar(scale);
  raw.rotation.y += facingOffsetY;
  raw.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(raw);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  raw.position.x -= center.x;
  raw.position.z -= center.z;
  raw.position.y -= scaledBox.min.y;

  return wrapper;
}

/**
 * Strips root horizontal motion from skeletal animation clips so the physics controller
 * drives world-space locomotion cleanly without visual drift.
 */
function stripRootHorizontalMotion(clip: THREE.AnimationClip): THREE.AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    if (
      track.name.endsWith('.position') &&
      /hips|root|pelvis/i.test(track.name)
    ) {
      const vals = track.values;
      if (vals.length >= 3) {
        const x0 = vals[0];
        const z0 = vals[2];
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = x0;
          vals[i + 2] = z0;
        }
      }
    }
  }
  return cloned;
}

// Reject incompatible clips instead of displaying a static, unanimated suit.
export function compatibleSuitClip(clip: THREE.AnimationClip, model: THREE.Object3D): THREE.AnimationClip | null {
  const tracks: THREE.KeyframeTrack[] = [];
  const canonical = (name: string) => name.toLowerCase().replace(/^mixamorig[:_]?/, '').replace(/[^a-z0-9]/g, '');
  const bones = new Map<string, THREE.Object3D>();
  model.traverse(obj => { if (obj.type === 'Bone') bones.set(canonical(obj.name), obj); });
  let rotationTracks = 0;
  for (const original of clip.tracks) {
    const parsed = THREE.PropertyBinding.parseTrackName(original.name);
    const source = parsed.nodeName || '';
    const exact = model.getObjectByName(source);
    const node = exact?.type === 'Bone' ? exact : bones.get(canonical(source));
    if (!node || parsed.propertyName !== 'quaternion') continue;
    const track = original.clone();
    track.name = node.name + '.quaternion';
    tracks.push(track);
    rotationTracks++;
  }
  return rotationTracks >= 12 ? new THREE.AnimationClip(clip.name, clip.duration, tracks) : null;
}

export interface SpiderManAssetBundle {
  model: THREE.Group;
  clips: Record<string, THREE.AnimationClip>;
  materials: THREE.MeshStandardMaterial[];
  diffuseMap: THREE.Texture;
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
}

export async function loadSpiderManAssets(
  castShadows: boolean,
  onClipLoaded?: (name: string, clip: THREE.AnimationClip) => void
): Promise<SpiderManAssetBundle> {
  const diffuseMap = loadTex('/models/spiderman/body_d.png', true);

  // Load base standing Spider-Man FBX mesh first so the real 3D hero appears immediately
  const baseFbx = await loadFbxAsync('/models/spiderman/animations/stand.fbx');

  const materials: THREE.MeshStandardMaterial[] = [];
  let leftHandBone: THREE.Object3D | null = null;
  let rightHandBone: THREE.Object3D | null = null;
  let spineBone: THREE.Object3D | null = null;

  baseFbx.traverse((obj) => {
    if (obj instanceof THREE.Bone || obj.type === 'Bone') {
      const n = obj.name.toLowerCase();
      if (!leftHandBone && (n.includes('lefthand') || n.includes('l_hand') || n.includes('hand_l') || n.includes('left_hand'))) {
        leftHandBone = obj;
      }
      if (!rightHandBone && (n.includes('righthand') || n.includes('r_hand') || n.includes('hand_r') || n.includes('right_hand'))) {
        rightHandBone = obj;
      }
      if (!spineBone && (n.includes('spine2') || n.includes('spine1') || n.includes('chest') || n.includes('upperchest'))) {
        spineBone = obj;
      }
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({
        map: diffuseMap,
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.16,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  if (baseFbx.animations && baseFbx.animations.length > 0) {
    clips.stand = stripRootHorizontalMotion(baseFbx.animations[0]);
  }

  const model = normalizeCharacterModel(baseFbx, 1.84, Math.PI);

  // Stream remaining 16 FBX traversal & Mixamo martial-arts fighting/kicking clips in the background!
  const animFiles: [string, string][] = [
    ['run', '/models/spiderman/animations/run.fbx'],
    ['jumpUp', '/models/spiderman/jumpUp.fbx'],
    ['jumpDown', '/models/spiderman/animations/jumpDown.fbx'],
    ['swingStart', '/models/spiderman/animations/swingStart.fbx'],
    ['swingEnd', '/models/spiderman/animations/swingEnd.fbx'],
    ['hanging', '/models/spiderman/animations/hanging.fbx'],
    ['braceDrop', '/models/spiderman/animations/braceDrop.fbx'],
    ['strafeLeft', '/models/spiderman/animations/strafeLeft.fbx'],
    ['strafeRight', '/models/spiderman/animations/starfeRight.fbx'],
    ['fightIdle', '/models/spiderman/animations/fightIdle.fbx'],
    ['punch1', '/models/spiderman/animations/punch1.fbx'],
    ['crossPunch', '/models/spiderman/animations/crossPunch.fbx'],
    ['hookPunch', '/models/spiderman/animations/hookPunch.fbx'],
    ['punch2', '/models/spiderman/animations/punch2.fbx'],
    ['kick', '/models/spiderman/animations/kick.fbx'],
    ['roundhouseKick', '/models/spiderman/animations/roundhouseKick.fbx'],
  ];

  void (async () => {
    for (const [name, url] of animFiles) {
      try {
        const animObj = await loadFbxAsync(url);
        if (animObj.animations && animObj.animations.length > 0) {
          const cleaned = stripRootHorizontalMotion(animObj.animations[0]);
          clips[name] = cleaned;
          onClipLoaded?.(name, cleaned);
        }
        animObj.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry?.dispose();
          }
        });
      } catch {
        // Non-fatal: fallback to stand clip if an individual animation fails
      }
    }
  })();

  return {
    model,
    clips,
    materials,
    diffuseMap,
    leftHandBone,
    rightHandBone,
    spineBone,
  };
}

export interface BossModelBundle {
  model: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: Record<string, THREE.AnimationClip>;
  materials: THREE.MeshStandardMaterial[];
}

export async function loadVultureModel(castShadows: boolean): Promise<BossModelBundle> {
  const fbx = await loadFbxAsync('/models/vulture/vulture.fbx');
  const mapD = loadTex('/models/vulture/d.jpg', true);
  const mapN = loadTex('/models/vulture/n.png', false);
  const mapM = loadTex('/models/vulture/m.png', false);
  const mapAO = loadTex('/models/vulture/ao.png', false);

  const materials: THREE.MeshStandardMaterial[] = [];
  fbx.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({
        map: mapD,
        normalMap: mapN,
        metalnessMap: mapM,
        aoMap: mapAO,
        metalness: 0.62,
        roughness: 0.38,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  if (fbx.animations && fbx.animations.length > 0) {
    clips.idle = fbx.animations[0];
  }
  const model = normalizeCharacterModel(fbx, 2.65, Math.PI);
  const mixer = Object.keys(clips).length > 0 ? new THREE.AnimationMixer(fbx) : null;
  return { model, mixer, clips, materials };
}

export async function loadRhinoModel(castShadows: boolean): Promise<BossModelBundle> {
  const fbx = await loadFbxAsync('/models/rhino/rhino.fbx');
  const mapD = loadTex('/models/rhino/d.jpg', true);
  const mapN = loadTex('/models/rhino/n.png', false);
  const mapR = loadTex('/models/rhino/r.png', false);
  const mapM = loadTex('/models/rhino/m.png', false);
  const mapE = loadTex('/models/rhino/e.png', true);
  const mapAO = loadTex('/models/rhino/ao.png', false);

  const materials: THREE.MeshStandardMaterial[] = [];
  fbx.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({
        map: mapD,
        normalMap: mapN,
        roughnessMap: mapR,
        metalnessMap: mapM,
        emissiveMap: mapE,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 0.55,
        aoMap: mapAO,
        metalness: 0.65,
        roughness: 0.44,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  if (fbx.animations && fbx.animations.length > 0) {
    clips.idle = fbx.animations[0];
  }
  const model = normalizeCharacterModel(fbx, 2.95, Math.PI);
  const mixer = Object.keys(clips).length > 0 ? new THREE.AnimationMixer(fbx) : null;
  return { model, mixer, clips, materials };
}

export async function loadVenomModel(castShadows: boolean): Promise<BossModelBundle> {
  const { scene, animations } = await loadGltfAsync('/models/venom/venom.glb');
  const materials: THREE.MeshStandardMaterial[] = [];

  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.roughness = Math.min(m.roughness, 0.34);
          m.metalness = Math.max(m.metalness, 0.12);
          materials.push(m);
        }
      }
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  for (const clip of animations) {
    const cleaned = stripRootHorizontalMotion(clip);
    clips[clip.name] = cleaned;
  }

  const model = normalizeCharacterModel(scene, 2.85, Math.PI);
  const mixer = animations.length > 0 ? new THREE.AnimationMixer(scene) : null;
  return { model, mixer, clips, materials };
}

export interface EnemyTemplateAsset {
  template: THREE.Group;
  cloneInstance: (tintHex: number) => { group: THREE.Group; materials: THREE.MeshStandardMaterial[] };
}

async function loadEnemyFbxTemplate(
  fbxUrl: string,
  diffuseUrl: string,
  bumpUrl: string | null,
  targetHeight: number,
  castShadows: boolean
): Promise<EnemyTemplateAsset> {
  const fbx = await loadFbxAsync(fbxUrl);
  const mapD = loadTex(diffuseUrl, true);
  const mapB = bumpUrl ? loadTex(bumpUrl, false) : null;

  fbx.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const matParams: THREE.MeshStandardMaterialParameters = {
        map: mapD,
        roughness: 0.62,
        metalness: 0.18,
      };
      if (mapB) {
        matParams.bumpMap = mapB;
        matParams.bumpScale = 0.03;
      }
      obj.material = new THREE.MeshStandardMaterial(matParams);
    }
  });

  const template = normalizeCharacterModel(fbx, targetHeight, Math.PI);

  return {
    template,
    cloneInstance: (tintHex: number) => {
      const cloned = SkeletonUtils.clone(template) as THREE.Group;
      const materials: THREE.MeshStandardMaterial[] = [];
      cloned.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const matParams: THREE.MeshStandardMaterialParameters = {
            map: mapD,
            color: new THREE.Color(tintHex),
            roughness: 0.58,
            metalness: 0.22,
          };
          if (mapB) {
            matParams.bumpMap = mapB;
            matParams.bumpScale = 0.03;
          }
          const mat = new THREE.MeshStandardMaterial(matParams);
          obj.material = mat;
          obj.castShadow = castShadows;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
          materials.push(mat);
        }
      });
      return { group: cloned, materials };
    },
  };
}

export function loadGangsterTemplate(castShadows: boolean): Promise<EnemyTemplateAsset> {
  return loadEnemyFbxTemplate(
    '/models/gangster/gangster.fbx',
    '/models/gangster/d.jpg',
    '/models/gangster/bump.jpg',
    1.84,
    castShadows
  );
}

export function loadBruteTemplate(castShadows: boolean): Promise<EnemyTemplateAsset> {
  return loadEnemyFbxTemplate(
    '/models/brute/containment.fbx',
    '/models/brute/d.jpg',
    null,
    2.38,
    castShadows
  );
}

/**
 * Playable Marvel Rivals Hulk (repacked 8.65MB GLB with 11 real skeletal animations).
 */
export async function loadHulkHeroModel(castShadows: boolean): Promise<BossModelBundle> {
  const { scene, animations } = await loadGltfAsync('/models/hulk/hulk.glb');
  const materials: THREE.MeshStandardMaterial[] = [];

  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.roughness = Math.min(m.roughness, 0.56);
          materials.push(m);
        }
      }
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  for (const clip of animations) {
    clips[clip.name] = stripRootHorizontalMotion(clip);
  }

  const model = normalizeCharacterModel(scene, 2.68, Math.PI);
  const mixer = animations.length > 0 ? new THREE.AnimationMixer(scene) : null;
  return { model, mixer, clips, materials };
}

/**
 * Playable Hulkbuster Mark 44 Veronica Heavy Armor (real PBR textured 3D FBX + procedural thruster rig).
 */
export async function loadHulkbusterHeroModel(castShadows: boolean): Promise<BossModelBundle> {
  const fbx = await loadFbxAsync('/models/hulkbuster/hulkbuster.fbx');
  const mapD = loadTex('/models/hulkbuster/d.jpg', true);
  const mapN = loadTex('/models/hulkbuster/n.jpg', false);
  const mapR = loadTex('/models/hulkbuster/r.jpg', false);
  const mapM = loadTex('/models/hulkbuster/m.jpg', false);

  const materials: THREE.MeshStandardMaterial[] = [];
  fbx.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({
        map: mapD,
        normalMap: mapN,
        roughnessMap: mapR,
        metalnessMap: mapM,
        metalness: 0.82,
        roughness: 0.28,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const model = normalizeCharacterModel(fbx, 2.95, Math.PI);
  return { model, mixer: null, clips: {}, materials };
}

/**
 * Chapter 06 Final Boss: Real 3D Doctor Doom (Victor Von Doom) with steel armor & emerald cape PBR maps.
 */
export async function loadDrDoomModel(castShadows: boolean): Promise<BossModelBundle> {
  const fbx = await loadFbxAsync('/models/doom/drdoom.fbx');
  const mapD = loadTex('/models/doom/drdoom_d.png', true);
  const mapN = loadTex('/models/doom/drdoom_n.png', false);
  const mapS = loadTex('/models/doom/drdoom_s.png', false);
  const capeD = loadTex('/models/doom/1901_cape_d.png', true);
  const capeN = loadTex('/models/doom/1901_cape_n.png', false);

  const materials: THREE.MeshStandardMaterial[] = [];
  fbx.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const isCape = /cape|cloak|cloth/i.test(obj.name);
      const mat = new THREE.MeshStandardMaterial({
        map: isCape ? capeD : mapD,
        normalMap: isCape ? capeN : mapN,
        roughnessMap: isCape ? undefined : mapS,
        metalness: isCape ? 0.12 : 0.78,
        roughness: isCape ? 0.72 : 0.32,
        emissive: new THREE.Color(isCape ? 0x052e16 : 0x022c22),
        emissiveIntensity: 0.28,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const clips: Record<string, THREE.AnimationClip> = {};
  if (fbx.animations && fbx.animations.length > 0) {
    clips.idle = stripRootHorizontalMotion(fbx.animations[0]);
  }
  const model = normalizeCharacterModel(fbx, 2.38, Math.PI);
  const mixer = Object.keys(clips).length > 0 ? new THREE.AnimationMixer(fbx) : null;
  return { model, mixer, clips, materials };
}

export interface RealNycCityBundle {
  scene: THREE.Group;
  roadMaterials: THREE.MeshStandardMaterial[];
  buildingMaterials: THREE.MeshStandardMaterial[];
  collisionMatches: number;
}

/**
 * Loads the user's real 81-building 3D New York City Manhattan GLB (`nyc_manhattan.glb`, 4.0 MB Meshopt),
 * aligned 1:1 with `NYC_REAL_BUILDINGS` physics/web-swinging coordinates.
 */
export async function loadRealNycCity(castShadows: boolean): Promise<RealNycCityBundle> {
  const { scene } = await loadGltfAsync('/models/city/nyc_manhattan.glb');
  scene.position.set(NYC_GLB_OFFSET_X, 0, NYC_GLB_OFFSET_Z);
  scene.updateMatrixWorld(true);
  let collisionMatches = 0;
  const actual = new THREE.Box3();
  for (const [id, minX, maxX, minY, maxY, minZ, maxZ] of NYC_REAL_BUILDINGS) {
    const node = scene.getObjectByName('CITY_Bldg_' + id);
    if (!node) continue;
    actual.setFromObject(node, true);
    if (!actual.isEmpty() && Math.max(
      Math.abs(actual.min.x - minX), Math.abs(actual.max.x - maxX),
      Math.abs(actual.min.y - minY), Math.abs(actual.max.y - maxY),
      Math.abs(actual.min.z - minZ), Math.abs(actual.max.z - maxZ)
    ) <= 3) collisionMatches++;
    else console.warn('Manhattan AABB mismatch', id, [minX,maxX,minY,maxY,minZ,maxZ], actual.min.toArray(), actual.max.toArray());
  }
  if (collisionMatches !== NYC_REAL_BUILDINGS.length) {
    console.warn('Manhattan collision alignment:', collisionMatches, '/', NYC_REAL_BUILDINGS.length);
  }

  const roadMaterials: THREE.MeshStandardMaterial[] = [];
  const buildingMaterials: THREE.MeshStandardMaterial[] = [];
  const seenRoad = new Set<THREE.Material>();
  const seenBldg = new Set<THREE.Material>();

  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const name = obj.name || '';
      const isGround = /Road|Sidewalk|Terrain|Water|Intersection|Plaza/i.test(name);
      obj.castShadow = castShadows && !isGround;
      obj.receiveShadow = true;
      obj.frustumCulled = true;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map) m.map.anisotropy = 4;
          if (/Road|Intersection/i.test(name)) {
            if (!seenRoad.has(m)) {
              seenRoad.add(m);
              roadMaterials.push(m);
            }
          } else if (/Bldg|Rooftop/i.test(name) || /window|glass/i.test(m.name || '')) {
            if (!seenBldg.has(m)) {
              seenBldg.add(m);
              buildingMaterials.push(m);
            }
          }
        }
      }
    }
  });

  return { scene, roadMaterials, buildingMaterials, collisionMatches };
}

// The additional supplied city FBX is a distant backdrop, outside the playable AABB grid.
export async function loadCityBackdrop(): Promise<THREE.Group> {
  const raw = await loadFbxAsync('/models/city/nyc_skyline.fbx');
  const group = new THREE.Group();
  group.add(raw);
  const bounds = new THREE.Box3().setFromObject(raw);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.x + size.y + size.z) || Math.max(size.x, size.z) < 0.001) throw new Error('Invalid skyline extent');
  raw.scale.multiplyScalar(260 / Math.max(size.x, size.z));
  raw.updateMatrixWorld(true);
  const scaled = new THREE.Box3().setFromObject(raw);
  const center = scaled.getCenter(new THREE.Vector3());
  raw.position.x -= center.x;
  raw.position.z -= center.z;
  raw.position.y -= scaled.min.y;
  group.position.set(0, 0, -430);
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = true;
    }
  });
  return group;
}

export interface SpiderSuitModelBundle {
  suitId: SuitId;
  model: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
}

const SUIT_FBX_SPECS: Partial<
  Record<
    SuitId,
    {
      fbx: string;
      d: string;
      n: string;
      m: string;
      r: string;
      metalness: number;
      roughness: number;
    }
  >
> = {
  advanced_scarlet: {
    fbx: '/models/suits/advanced_suit.fbx',
    d: '/models/suits/advanced_suit_d.jpg',
    n: '/models/suits/advanced_suit_n.jpg',
    m: '/models/suits/advanced_suit_m.jpg',
    r: '/models/suits/advanced_suit_r.jpg',
    metalness: 0.24,
    roughness: 0.44,
  },
  iron_arachnid: {
    fbx: '/models/suits/iron_spider.fbx',
    d: '/models/suits/iron_spider_d.jpg',
    n: '/models/suits/iron_spider_n.jpg',
    m: '/models/suits/iron_spider_m.jpg',
    r: '/models/suits/iron_spider_r.jpg',
    metalness: 0.78,
    roughness: 0.24,
  },
  stealth_noir: {
    fbx: '/models/suits/symbiote_suit.fbx',
    d: '/models/suits/symbiote_suit_d.jpg',
    n: '/models/suits/symbiote_suit_n.jpg',
    m: '/models/suits/symbiote_suit_m.jpg',
    r: '/models/suits/symbiote_suit_r.jpg',
    metalness: 0.36,
    roughness: 0.22,
  },
};

/**
 * Loads one of the user's real Mixamo-rigged 3D Spider-Man suit FBXs with full 4-map PBR textures.
 * All 17 Mixamo animations share the exact `mixamorig:*` skeleton and play natively on these meshes!
 */
export async function loadSpiderManSuitModel(
  suitId: SuitId,
  castShadows: boolean
): Promise<SpiderSuitModelBundle | null> {
  const spec = SUIT_FBX_SPECS[suitId];
  if (!spec) return null;

  const fbx = await loadFbxAsync(spec.fbx);
  const mapD = loadTex(spec.d, true);
  const mapN = loadTex(spec.n, false);
  const mapM = loadTex(spec.m, false);
  const mapR = loadTex(spec.r, false);

  const materials: THREE.MeshStandardMaterial[] = [];
  let leftHandBone: THREE.Object3D | null = null;
  let rightHandBone: THREE.Object3D | null = null;
  let spineBone: THREE.Object3D | null = null;

  fbx.traverse((obj) => {
    if (obj instanceof THREE.Bone || obj.type === 'Bone') {
      const n = obj.name.toLowerCase();
      if (!leftHandBone && (n.includes('lefthand') || n.includes('hand_l'))) leftHandBone = obj;
      if (!rightHandBone && (n.includes('righthand') || n.includes('hand_r'))) rightHandBone = obj;
      if (!spineBone && (n.includes('spine2') || n.includes('spine1'))) spineBone = obj;
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadows;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mat = new THREE.MeshStandardMaterial({
        map: mapD,
        normalMap: mapN,
        metalnessMap: mapM,
        roughnessMap: mapR,
        metalness: spec.metalness,
        roughness: spec.roughness,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  const model = normalizeCharacterModel(fbx, 1.84, Math.PI);
  return { suitId, model, materials, leftHandBone, rightHandBone, spineBone };
}

export interface VehicleTemplateSet {
  templates: THREE.Group[];
  taxiTemplate: THREE.Group | null;
  policeTemplate: THREE.Group | null;
}

function normalizeVehicleMesh(raw: THREE.Object3D, targetLength: number): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(raw);
  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxHoriz = Math.max(size.x, size.z, 0.01);
  const scale = targetLength / maxHoriz;
  raw.scale.multiplyScalar(scale);
  // Align longest horizontal axis along +Z for road spline driving
  if (size.x > size.z) {
    raw.rotation.y += Math.PI / 2;
  }
  raw.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(raw);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  raw.position.x -= center.x;
  raw.position.z -= center.z;
  raw.position.y -= scaledBox.min.y;
  return wrapper;
}

export async function loadVehicleTemplates(castShadows: boolean): Promise<VehicleTemplateSet> {
  const templates: THREE.Group[] = [];
  let taxiTemplate: THREE.Group | null = null;
  let policeTemplate: THREE.Group | null = null;

  // 1. Load real Crown Victoria NYPD Police Cruiser (with roof lightbar) & NYC Yellow Taxi (`nypd_taxi.glb`)
  try {
    const { scene } = await loadGltfAsync('/models/vehicles/nypd_taxi.glb');
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadows;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial && m.emissiveIntensity > 1.8) {
            m.emissiveIntensity = 1.6;
          }
        }
      }
    });

    const rootNode = scene.getObjectByName('Root') ?? scene.children[0]?.children[0] ?? scene;
    const policeGroup = new THREE.Group();
    const taxiGroup = new THREE.Group();
    let hasPolice = false;
    let hasTaxi = false;

    for (const child of rootNode.children) {
      const n = (child.name || '').toLowerCase();
      if (n.includes('001') && n.includes('car')) {
        // NYC Yellow Taxi rig — reset baked 14-degree showcase yaw & offset
        const taxiClone = SkeletonUtils.clone(child);
        taxiClone.position.set(0, 0, 0);
        taxiClone.rotation.set(0, 0, 0);
        taxiClone.quaternion.identity();
        taxiGroup.add(taxiClone);
        hasTaxi = true;
      } else {
        // NYPD Crown Victoria + roof lightbar + license plate siblings share exact local coords
        const policePart = SkeletonUtils.clone(child);
        policeGroup.add(policePart);
        if (n.includes('car')) hasPolice = true;
      }
    }

    // Preserve Sketchfab_model Z-up -> Y-up rotation (-90° around X)
    if (hasPolice) {
      policeGroup.rotation.x = -Math.PI / 2;
      const normPolice = normalizeVehicleMesh(policeGroup, 4.95);
      policeTemplate = normPolice;
      templates.push(normPolice);
    }
    if (hasTaxi) {
      taxiGroup.rotation.x = -Math.PI / 2;
      const normTaxi = normalizeVehicleMesh(taxiGroup, 4.95);
      taxiTemplate = normTaxi;
      templates.push(normTaxi);
    }
  } catch {
    // Non-fatal fallback to remaining vehicles
  }

  // 2. Load the 4 civilian Manhattan 3D vehicles (Retro Car, Sport Sedan, Muscle Coupe, Luxury SUV)
  const urls = [
    { url: '/models/vehicles/retro_car.glb', len: 4.5 },
    { url: '/models/vehicles/sport_sedan.glb', len: 4.7 },
    { url: '/models/vehicles/muscle_coupe.glb', len: 4.75 },
    { url: '/models/vehicles/luxury_suv.glb', len: 5.05 },
    { url: '/models/vehicles/boxy-off-roader.glb', len: 4.6 },
    { url: '/models/vehicles/electric-fastback.glb', len: 4.7 },
    { url: '/models/vehicles/executive-sedan.glb', len: 4.9 },
    { url: '/models/vehicles/grand-tourer.glb', len: 4.6 },
    { url: '/models/vehicles/hot-hatchback.glb', len: 4.1 },
    { url: '/models/vehicles/luxury-limousine.glb', len: 5.8 },
  ];

  for (let i = 0; i < urls.length; i++) {
    try {
      const { scene } = await loadGltfAsync(urls[i].url);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = castShadows;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
      });
      const norm = normalizeVehicleMesh(scene, urls[i].len);
      templates.push(norm);
      if (!taxiTemplate && i === 0) taxiTemplate = norm;
      if (!policeTemplate && i === 1) policeTemplate = norm;
    } catch {
      // Non-fatal fallback
    }
  }
  return { templates, taxiTemplate, policeTemplate };
}

export interface NpcTemplateItem {
  kind: 'police' | 'citizen';
  group: THREE.Group;
}

const npcTemplateCache = new Map<boolean, Promise<NpcTemplateItem[]>>();
export function loadNpcTemplates(castShadows: boolean): Promise<NpcTemplateItem[]> {
  const cached = npcTemplateCache.get(castShadows);
  if (cached) return cached;
  const promise = loadNpcTemplatesInternal(castShadows);
  npcTemplateCache.set(castShadows, promise);
  return promise;
}

async function loadNpcTemplatesInternal(castShadows: boolean): Promise<NpcTemplateItem[]> {
  const specs: { kind: 'police' | 'citizen'; url: string }[] = [
    { kind: 'police', url: '/models/npcs/police_officer.glb' },
    { kind: 'citizen', url: '/models/npcs/citizen_1.glb' },
    { kind: 'citizen', url: '/models/npcs/citizen_2.glb' },
  ];
  const out: NpcTemplateItem[] = [];
  for (const s of specs) {
    try {
      const { scene } = await loadGltfAsync(s.url);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = castShadows;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
      });
      out.push({
        kind: s.kind,
        group: normalizeCharacterModel(scene, 1.78, Math.PI),
      });
    } catch {
      // Non-fatal fallback
    }
  }
  return out;
}


