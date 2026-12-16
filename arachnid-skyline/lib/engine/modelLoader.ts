import {civilianMotion} from './civilianMotion';
import {armorTakes,buildArmorMotion} from './armorMotion';
import {unpackMotion,type TraversalData} from './packedTraversal';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { reportAsset } from './assetStatus';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { SuitId } from '../game/types';
import {DEC13_MODELS,uploadUrl} from './dec13Assets';
import { transferTexturedSurface,transferArmorSurfaces } from './suitSkinTransfer';
import { markSpiderRig, mirrorSwingSource, inheritTraversalPose, cacheBipedTraversalPose, cacheImportedTargetPose, inspectBipedRig, isUploadedClip, retargetUploadedToSuit, retargetUploadedClip, prepareRetargetSource, importedBoneKey, UPLOADED_FBX, UPLOADED_UAL2 } from './uploadedTraversal';
import { BRAND_NEW_DAY_DIR, parseBrandNewDay, nativeHeavyClips, bindHeavyClipToAllCopies, standardizeHeavyMaterials } from './heavyHeroAssets';
import { resolveHeavyClip } from '../game/heavyHeroMotion';
import { NYC_GLB_OFFSET_X, NYC_GLB_OFFSET_Z } from '../game/nycBuildingsData';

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
    if (/\.(png|jpe?g|tga|bmp|tif|tiff|psd|dds)(\?.*)?$/i.test(url)) {
      return TRANSPARENT_PIXEL;
    }
    return url;
  });
  return manager;
}

const sharedManager = createSafeLoadingManager();
const gltfLoader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('/models/draco/');
gltfLoader.setDRACOLoader(draco);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();

function loadTex(url: string, isColor: boolean): THREE.Texture {
  const tex = texLoader.load(url);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

async function modelBytes(url: string, format: 'glb' | 'fbx'): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(url + ' HTTP ' + response.status);
  const bytes = await response.arrayBuffer();
  const head = new TextDecoder().decode(bytes.slice(0, 32));
  if (format === 'glb' && !head.startsWith('glTF')) throw new Error(url + ' is not a binary GLB (possibly an LFS pointer or HTML response)');
  if (format === 'fbx' && !head.startsWith('Kaydara FBX Binary') && !head.includes('FBX')) throw new Error(url + ' is not an FBX');
  return bytes;
}

async function loadFbxAsync(url: string): Promise<THREE.Group> {
  const bytes = await modelBytes(url, 'fbx');
  // A separate parser for each source: do not reuse mutable FBXLoader state.
  return new FBXLoader(sharedManager).parse(bytes, url.slice(0, url.lastIndexOf('/') + 1));
}

export async function loadGltfAsync(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  const bytes = await modelBytes(url, 'glb');
  const gltf = await gltfLoader.parseAsync(bytes, url.slice(0, url.lastIndexOf('/') + 1));
  return { scene: gltf.scene, animations: gltf.animations || [] };
}


/** Uploaded sources use a dedicated texture resolver; original FBX loading stays untouched. */
export async function loadDec13Model(id:string):Promise<{scene:THREE.Group;animations:THREE.AnimationClip[]}>{
 const spec=DEC13_MODELS.find(s=>s.id===id&&s.status==='staged'),url=uploadUrl(id);
 if(!spec||!url)throw Error('Upload is not staged: '+id);
 if(spec.format==='glb')return loadGltfAsync(url);
 const base=url.slice(0,url.lastIndexOf('/')+1),manager=new THREE.LoadingManager();
 const names=new Map(spec.textures.map(n=>[n.toLowerCase(),n]));
 manager.setURLModifier(raw=>{if(raw.startsWith('blob:')||raw.startsWith('data:'))return raw;let name=raw.replace(/\\/g,'/').split('/').pop()??'';try{name=decodeURIComponent(name);}catch{}const match=names.get(name.toLowerCase());return match?base+'textures/'+encodeURIComponent(match):TRANSPARENT_PIXEL;});
 const scene=new FBXLoader(manager).parse(await modelBytes(url,'fbx'),base);
 return {scene,animations:scene.animations??[]};
}
export function uploadedModelStats(scene:THREE.Object3D){
 let meshes=0,skins=0,triangles=0;scene.traverse(o=>{if(o instanceof THREE.Mesh){meshes++;triangles+=Math.floor((o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3);if(o instanceof THREE.SkinnedMesh)skins++;}});return {meshes,skins,triangles};
}
export function releaseUploadedModel(scene:THREE.Object3D){const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skins=new Set<THREE.Skeleton>();scene.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skins.add(o.skeleton);if(o instanceof THREE.Mesh){geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){mats.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v);}}});skins.forEach(x=>x.dispose());geos.forEach(x=>x.dispose());mats.forEach(x=>x.dispose());textures.forEach(x=>x.dispose());}

async function loadVerifiedTexture(url: string, isColor: boolean): Promise<THREE.Texture> {
  const texture = await texLoader.loadAsync(url);
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function meshCount(root: THREE.Object3D): number {
  let count = 0;
  root.traverse(obj => { if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry?.attributes.position?.count) count++; });
  return count;
}

export function retargetClipToRig(clip: THREE.AnimationClip, root: THREE.Object3D): THREE.AnimationClip | null {
  // A matching bone name does not imply a matching bind pose. Only copy a
  // clip when its original rig rest pose is available for a proper conversion.
  return isUploadedClip(clip) ? retargetUploadedToSuit(clip, root) : null;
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
      /(?:hips|root|pelvis)(?:\]|\s*)\.position$/i.test(track.name)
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

const dedicatedSpiderTraversal=new WeakSet<THREE.AnimationClip>();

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

  const baseStand=baseFbx.animations?.[0]?stripRootHorizontalMotion(baseFbx.animations[0]):null;
  const retargetStand=baseStand?prepareRetargetSource(baseStand,baseFbx):null;
  const model = normalizeCharacterModel(baseFbx, 1.84, Math.PI);
  const rig=inspectBipedRig(model);
  if(!rig.complete)throw new Error('Spider-Man base rig is missing animation joints: '+rig.missing.join(', '));
  const clips: Record<string, THREE.AnimationClip> = {};
  markSpiderRig(model);
  const stand=retargetStand?.(model,true)??baseStand;
  if(stand){stand.name='stand';clips.stand=stand;}
  cacheImportedTargetPose(model);
  // Explicit donor priorities, independent of asynchronous download order.
  // Uploaded traversal beats unrelated dash/hit aliases; native Iron Spider
  // combat beats old generic punches. Legacy sources fill only real gaps.
  const priorities=new Map<string,number>(clips.stand?[['stand',3]]:[]);
  const publishClip=(key:string,clip:THREE.AnimationClip,priority:number)=>{
    if((priorities.get(key)??-1)>=priority)return;
    priorities.set(key,priority);if(priority===3)dedicatedSpiderTraversal.add(clip);
    clips[key]=clip;onClipLoaded?.(key,clip);
  };
  void sharedIronSpiderClips(model).then(mapped=>{
    for(const [key,clip] of Object.entries(mapped)){
      publishClip(key,clip,2);
    }
    if(typeof document!=='undefined')document.documentElement.dataset.sharedIronSpiderBase=Object.keys(mapped).join(',')||'incompatible';
  }).catch(error=>console.warn('Shared Iron Spider motion unavailable',error));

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
    ['runBack', '/models/spiderman/animations/runBack.fbx'],
    ['runLeft', '/models/spiderman/animations/runLeft.fbx'],
    ['runRight', '/models/spiderman/animations/runRight.fbx'],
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
          const original=animObj.animations[0];
          const mapped=retargetUploadedClip(original,animObj,model,true);
          // A rejected retarget must not silently play unbound source tracks.
          // All remaining legacy actions must pass the same full-body gate.
          if(mapped){mapped.name=name;publishClip(name,mapped,1);}
          else console.warn('Rejected incompatible legacy Spider-Man clip: '+name);
        }
        releaseUploadedModel(animObj);
      } catch {
        // Non-fatal: fallback to stand clip if an individual animation fails
      }
    }
  })();

  // A complete authored standing-jump performance. The legacy jumpUp and
  // jumpDown FBXs contain only two keys (one frame interval), so never use
  // them when this complete, validated source is available.
  void (async()=>{let donor:THREE.Group|undefined;try{
    donor=await loadFbxAsync('/models/spiderman/user-traversal/standing-jump-full.fbx');
    const source=donor.animations[0];
    if(!source||source.duration<2||!source.tracks.some(t=>t.times.length>=30))throw Error('Full jump donor has no continuous motion');
    const mapped=retargetUploadedClip(source,donor,model,true);
    if(!mapped)throw Error('Full jump donor incompatible with base skeleton');
    mapped.name='groundJumpFull';publishClip('groundJumpFull',mapped,3);
    document.documentElement.dataset.fullGroundJump='ready';
  }catch(error){document.documentElement.dataset.fullGroundJump='fallback';console.warn('Full ground jump unavailable',error);}
  finally{if(donor)releaseUploadedModel(donor);}})();
  void streamUploadedTraversal(model,(name,clip)=>publishClip(name,clip,3));
  void (async()=>{let donor:THREE.Group|undefined;try{donor=await loadFbxAsync('/models/spiderman/animations/dec13-low-crawl.fbx');const source=donor.animations[0];const mapped=source&&retargetUploadedClip(source,donor,model,true);if(mapped){mapped.name='dec13LowCrawl';publishClip('dec13LowCrawl',mapped,3);document.documentElement.dataset.dec13Crawl='ready';}else document.documentElement.dataset.dec13Crawl='incompatible';}catch{document.documentElement.dataset.dec13Crawl='error';}finally{if(donor)releaseUploadedModel(donor);}})();
  void (async()=>{for(const [key,donor] of Object.entries({walk:'walk',sprint:'sprint',importedHit:'hit',importedJump:'jump',importedLand:'land'})){const clip=await polishClip(donor,model);if(clip){clip.name=key;publishClip(key,clip,0);}}})();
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

async function streamUploadedTraversal(target: THREE.Group, publish: (name:string, clip:THREE.AnimationClip)=>void): Promise<void> {
  const dir='/models/spiderman/user-traversal/';
  const accepted:string[]=[], rejected:string[]=[];
  const emit=()=>{if(typeof document!=='undefined'){document.documentElement.dataset.importedTraversalReady=accepted.join(',');document.documentElement.dataset.importedTraversalRejected=rejected.join(',');}};
  function disposeDonor(root:THREE.Object3D) {
    const geometries=new Set<THREE.BufferGeometry>(), mats=new Set<THREE.Material>(), maps=new Set<THREE.Texture>(), skeletons=new Set<THREE.Skeleton>();
    root.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){geometries.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material]){mats.add(mat);for(const v of Object.values(mat))if(v instanceof THREE.Texture)maps.add(v);}if((m as THREE.SkinnedMesh).isSkinnedMesh)skeletons.add((m as THREE.SkinnedMesh).skeleton);}});
    geometries.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());maps.forEach(t=>t.dispose());skeletons.forEach(s=>s.dispose());
  }
  function register(name:string,clip:THREE.AnimationClip|undefined,root:THREE.Object3D):boolean{
    if(name==='importedRoll'&&clip&&clip.duration>1.8)
      register('runningRoll',THREE.AnimationUtils.subclip(clip,'runningRoll',25,43,30),root);
    if(name==='importedSwingLand'&&clip&&clip.duration>1.7)
      clip=THREE.AnimationUtils.subclip(clip,name,32,57,30);
    const converted:THREE.AnimationClip|null|undefined=clip&&retargetUploadedClip(clip,root,target,true);
    // The alternate take keeps the hands clear of the face. Publish the
    // matched pair together so streamed FBX and packed JSON behave alike.
    if(converted&&clip&&name==='importedSwingB'&&Math.abs(clip.duration-73/30)<.005){
      const left=mirrorSwingSource(clip,root,target);
      if(left){
        const right=retargetUploadedClip(clip,root,target,true);
        if(right){
          left.name='swingGripLeft';right.name='swingGripRight';
          publish(left.name,left);publish(right.name,right);
          accepted.push(left.name,right.name);
        }
      }
    }
    if(converted){converted.name=name;publish(name,converted);accepted.push(name);}else rejected.push(name);
    emit();
    return !!converted;
  }
  let installedFiles:Set<string>;
  try{
    const manifest=await fetch(dir+'manifest.json',{signal:AbortSignal.timeout(5000),cache:'no-store'});
    if(!manifest.ok)return;
    const installed=await manifest.json();if(installed?.schema!==1||installed?.installed!==true)return;
    const entries=installed.files??installed.assets;
    installedFiles=new Set(Array.isArray(entries)?entries.map((f:{file?:string;name?:string;path?:string}|string)=>typeof f==='string'?f:f.file??f.name??f.path??''):[]);
    // Legacy complete bundle manifest remains supported.
    if(!installedFiles.size)installedFiles=new Set([...UPLOADED_FBX.map(([,file])=>file),'ual2-standard.glb']);
  }catch{return;}
  // Decode small motion data before the general library. Keep original FBXs
  // as a fallback when a deployment has an older motion pack.
  const packed:TraversalData=await fetch(dir+'motion.json',{signal:AbortSignal.timeout(8000)})
    .then(r=>r.ok?r.json():{}).catch(()=>({}));
  const ready=new Set<string>();
  for(const [name,file] of UPLOADED_FBX){
    const data=packed[file.slice(0,-4)];
    if(!data||!installedFiles.has(file))continue;
    try{
      const {root,clip}=unpackMotion(data,name);
      if(register(name,clip,root))ready.add(name);
    }catch(error){console.warn('Falling back to traversal FBX',name,error);}
  }
  emit();
  // Load compact UAL2 first so jumping is available before large swing donors finish.
  if(installedFiles.has('ual2-standard.glb')){
    let source:THREE.Group|undefined;
    try{const gltf=await loadGltfAsync(dir+'ual2-standard.glb');source=gltf.scene;
      for(const [original,name] of Object.entries(UPLOADED_UAL2))register(name,gltf.animations.find(c=>c.name===original),source);
    }catch{rejected.push('UAL2');emit();}finally{if(source)disposeDonor(source);}
  }
  for(const [name,file] of UPLOADED_FBX){
    if(ready.has(name)||!installedFiles.has(file))continue;
    let source:THREE.Group|undefined;
    try{source=await loadFbxAsync(dir+file);register(name,source.animations[0],source);}
    catch{rejected.push(name);emit();}
    finally{if(source)disposeDonor(source);}
  }

}

// Lazy, shared donor parsing. Only rotation tracks and rest snapshots survive.
const polishDonors=new Map<string,Promise<ReturnType<typeof prepareRetargetSource>|null>>();
let polishManifest:Promise<Set<string>>|undefined;
function availablePolish(){
 return polishManifest??=(async()=>{
   try{const r=await fetch('/models/animation-polish/manifest.json',{signal:AbortSignal.timeout(5000)});if(!r.ok)return new Set<string>();const j=await r.json();return new Set<string>(j.schema===1&&Array.isArray(j.files)?j.files.map((x:{key:string})=>x.key):[]);}catch{return new Set<string>();}
 })();
}
async function polishClip(name:string,target:THREE.Object3D,allowMultiSkin=false):Promise<THREE.AnimationClip|undefined>{
 if(!(await availablePolish()).has(name))return;
 let job=polishDonors.get(name);
 if(!job){job=(async()=>{try{
   const f=await loadFbxAsync('/models/animation-polish/'+name+'.fbx');
   const clip=f.animations[0];const result=clip?prepareRetargetSource(clip,f):null;
   f.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}if(o instanceof THREE.SkinnedMesh)o.skeleton.dispose();});
   return result;
 }catch{return null;}})();polishDonors.set(name,job);}
 const mapped=(await job)?.(target,allowMultiSkin);if(mapped){mapped.name=name;return mapped;}return undefined;
}
async function addPolishClips(target:THREE.Object3D,clips:Record<string,THREE.AnimationClip>,spec:Record<string,string>,allowMultiSkin=false){
 cacheImportedTargetPose(target);
 for(const [key,donor] of Object.entries(spec)){if(clips[key])continue;const c=await polishClip(donor,target,allowMultiSkin);if(c)clips[key]=c;}
}
export interface BossModelBundle {
  model: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: Record<string, THREE.AnimationClip>;
  materials: THREE.MeshStandardMaterial[];
}

function addNativeAnimationClips(
  animations: readonly THREE.AnimationClip[],
  clips: Record<string, THREE.AnimationClip>,
  names: Record<string, string>,
) {
  const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [key, sourceName] of Object.entries(names)) {
    const needle = normalize(sourceName);
    const clip = animations.find((candidate) => normalize(candidate.name).endsWith(needle));
    if (!clip) continue;
    const native = clip.clone();
    native.name = key;
    clips[key] = native;
  }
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
  addNativeAnimationClips(fbx.animations ?? [], clips, {
    idle: 'Anim_Vulture_Idle',
    flight: 'Anim_Vulture_Basic',
    hover: 'Anim_Vulture_Passive',
    takeoff: 'Anim_Vulture_Entry',
    dive: 'Anim_Vulture_Dive',
    fall: 'Anim_Vulture_Dive',
    land: 'Anim_Vulture_Basic_Landing',
    slam: 'Anim_Vulture_Dive_Landing',
    punch: 'Anim_Vulture_Corkscrew',
    punch2: 'Anim_Vulture_Corkscew_End',
    heavy: 'Anim_Vulture_Ultimate',
    cast: 'Anim_Vulture_Ultimate',
    area: 'Anim_Vulture_Ultimate',
    transform: 'Anim_Vulture_Ultimate_MoveTo',
    roar: 'Anim_Vulture_Entry',
    defeat: 'Anim_Vulture_Fatality_RM',
  });
  if (!clips.idle && fbx.animations?.length) clips.idle = fbx.animations[0];
  await addPolishClips(fbx,clips,{run:'run',hit:'hit',defeat:'defeat',melee:'melee'});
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
  addNativeAnimationClips(fbx.animations ?? [], clips, {
    idle: 'Anim_Rhino_Shell_Fidget',
    roar: 'Anim_MaleBig_Entry',
    transform: 'Anim_Rhino_Ultimate_Start',
    takeoff: 'Anim_Rhino_Passive_OnStart',
    heavy: 'Anim_Rhino_Ultimate_Start',
    slam: 'Anim_Rhino_Shell',
  });
  if (!clips.idle && fbx.animations?.length) clips.idle = fbx.animations[0];
  await addPolishClips(fbx,clips,{run:'run',hit:'hit',defeat:'defeat',melee:'melee',jump:'jump',land:'land'});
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
  clips?: Record<string, THREE.AnimationClip>;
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
  if (!meshCount(fbx)) throw new Error('Enemy FBX has no renderable mesh: ' + fbxUrl);
  const [mapD, mapB] = await Promise.all([loadVerifiedTexture(diffuseUrl, true), bumpUrl ? loadVerifiedTexture(bumpUrl, false) : Promise.resolve(null)]);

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

export async function loadGangsterTemplate(castShadows: boolean): Promise<EnemyTemplateAsset> {
  reportAsset('gangster', 'loading', 'Supplied Gangster 2255 rig');
  const template = await loadEnemyFbxTemplate(
    '/models/gangster/gangster.fbx',
    '/models/gangster/d.jpg',
    '/models/gangster/bump.jpg',
    1.84,
    castShadows
  );
  // Bind only matching skeletal rotation tracks. The source and destination FBXs may
  // use different namespace prefixes; preserve the gangster's own bone translations.
  const normalize = (name: string) => name.split(':').pop()!.replace(/^mixamorig\d*/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const bones = new Map<string, string>();
  template.template.traverse(obj => {
    if (obj instanceof THREE.Bone) bones.set(normalize(obj.name), obj.name);
  });
  const specs = { idle: 'idle', aim: 'idle-aiming', walk: 'walk-forward', run: 'run-forward', strafe: 'walk-right', ko: 'death-from-front' };
  const clips: Record<string, THREE.AnimationClip> = {};
  await Promise.all(Object.entries(specs).map(async ([key, file]) => {
    try {
      const asset = await loadFbxAsync('/models/gangster/animations/' + file + '.fbx');
      const source = asset.animations[0];
      if (!source) return;
      const tracks: THREE.KeyframeTrack[] = [];
      for (const track of source.tracks) {
        if (!track.name.endsWith('.quaternion')) continue;
        const name = track.name.slice(0, -'.quaternion'.length);
        const target = bones.get(normalize(name));
        if (!target) continue;
        const mapped = track.clone();
        mapped.name = target + '.quaternion';
        tracks.push(mapped);
      }
      if (tracks.length >= 8) clips[key] = new THREE.AnimationClip(key, source.duration, tracks);
      else console.warn('Gangster animation skeleton mismatch:', key, tracks.length);
    } catch (error) {
      console.warn('Gangster animation unavailable:', key, error);
    }
  }));
  await addPolishClips(template.template,clips,{cover:'cover',coverWalk:'coverWalk',hit:'hit',melee:'melee'});
  template.clips = clips;
  reportAsset('gangster', clips.idle && clips.aim ? 'ready' : 'error', 'Gangster 2255 · ' + Object.keys(clips).length + ' matched rifle animations' + (clips.idle && clips.aim ? '' : ' (idle/aim missing)'));
  return template;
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
// Retain only motion snapshots, never the previous Hulk's geometry or materials.
let hulkMotionDonor:Promise<Map<string,ReturnType<typeof prepareRetargetSource>>>|undefined;
async function supplementHulkMotions(target:THREE.Object3D,clips:Record<string,THREE.AnimationClip>){
 const donors=await (hulkMotionDonor??=(async()=>{
   const out=new Map<string,ReturnType<typeof prepareRetargetSource>>();
   try{const response=await fetch('/models/hulk/motion-donor/manifest.json',{signal:AbortSignal.timeout(5000)});
     if(!response.ok||!(await response.json()).installed)return out;
     const gltf=await loadGltfAsync('/models/hulk/motion-donor/motions.glb');
     for(const clip of gltf.animations)out.set(clip.name,prepareRetargetSource(clip,gltf.scene));
   }catch(e){console.warn('Supplemental Hulk motions unavailable',e);}return out;
 })());
 const spec={jump:'Jump_Start_C',fall:'Jump_Falling_C',land:'Jump_Land_C',slam:'101291_Jump_Attack_Land',grab:'101197_PickUp_End',throw:'101199_Throw_End',clap:'101221_GammaLightning',heavy:'Smashing'};
 for(const [key,name] of Object.entries(spec)){const clip=donors.get(name)?.(target,true);if(clip){clip.name=key;clips[key]=bindHeavyClipToAllCopies(clip,target);}}
 await addPolishClips(target,clips,{jump:'jump',land:'land'},true);
 for(const k of Object.keys(clips))bindHeavyClipToAllCopies(clips[k],target);
 if(typeof document!=='undefined')document.documentElement.dataset.hulkSupplementalClips=Object.keys(spec).filter(k=>clips[k]).join(',');
}
/** Keep normalization on a parent that native animation tracks cannot overwrite. */
export function normalizeBossModel(raw:THREE.Object3D,height:number,facing=Math.PI):THREE.Group{
 if(!meshCount(raw))throw new Error('Boss asset contains no renderable geometry');
 const wrapper=new THREE.Group(),pivot=new THREE.Group();
 wrapper.add(pivot);pivot.add(raw);pivot.rotation.y=facing;
 wrapper.updateMatrixWorld(true);
 const box=new THREE.Box3().setFromObject(pivot),size=box.getSize(new THREE.Vector3());
 if(box.isEmpty()||![size.x,size.y,size.z].every(Number.isFinite)||size.y<.0001)throw new Error('Invalid boss model bounds');
 pivot.scale.setScalar(height/size.y);wrapper.updateMatrixWorld(true);
 const scaled=new THREE.Box3().setFromObject(pivot),center=scaled.getCenter(new THREE.Vector3());
 pivot.position.set(-center.x,-scaled.min.y,-center.z);
 wrapper.updateMatrixWorld(true);
 return wrapper;
}
export async function loadHulkHeroModel(castShadows: boolean): Promise<BossModelBundle> {
  // Primary Hulk: Clean single-skeleton Marvel Rivals GLB (zero nested skeleton compounding) + matching Rivals motion donor clips.
  try {
    const { scene, animations } = await loadGltfAsync('/models/hulk/hulk.glb');
    if (!meshCount(scene)) throw new Error('Marvel Rivals Hulk GLB has no mesh');
    const materials: THREE.MeshStandardMaterial[] = [];
    const clipBones = new Set<string>();
    scene.traverse((obj) => {
      if (obj instanceof THREE.Bone) clipBones.add(obj.name);
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadows;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            const isHair = /hair|lash|brow/i.test(m.name + ' ' + obj.name);
            const isEyeOverlay = /eyes_02|cornea|tear/i.test(m.name + ' ' + obj.name);
            if (isHair) {
              m.transparent = false;
              m.alphaTest = 0.35;
              m.depthWrite = true;
            } else if (!isEyeOverlay) {
              m.transparent = false;
              m.alphaTest = 0;
              m.alphaMap = null;
              m.depthWrite = true;
            }
            if (!m.metalnessMap) m.metalness = 0.05;
            if (!m.roughnessMap) m.roughness = Math.max(m.roughness ?? 0.62, 0.58);
            m.needsUpdate = true;
            materials.push(m);
          }
        }
      }
    });

    const clips: Record<string, THREE.AnimationClip> = {};
    for (const clip of animations) {
      clips[clip.name] = stripRootHorizontalMotion(clip);
    }

    // Bind extra Marvel Rivals clips directly (exact same 278-bone skeleton, no retargeting required).
    try {
      const resp = await fetch('/models/hulk/motion-donor/manifest.json', { signal: AbortSignal.timeout(4000) });
      if (resp.ok && (await resp.json()).installed) {
        const donor = await loadGltfAsync('/models/hulk/motion-donor/motions.glb');
        for (const src of donor.animations) {
          if (clips[src.name]) continue;
          const matching = src.tracks.filter((t) => clipBones.has(t.name.slice(0, t.name.lastIndexOf('.'))));
          if (matching.length >= 12) {
            clips[src.name] = stripRootHorizontalMotion(new THREE.AnimationClip(src.name, src.duration, matching));
          }
        }
      }
    } catch {
      // Optional supplemental Rivals clips; base GLB already includes 11 complete motions.
    }

    const model = normalizeBossModel(scene, 2.68, Math.PI);
    model.name = 'Marvel Rivals Hulk';
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.hulkSource = 'marvel-rivals';
      document.documentElement.dataset.hulkNativeClips = Object.keys(clips).join(',');
    }
    const mixer = Object.keys(clips).length > 0 ? new THREE.AnimationMixer(scene) : null;
    return { model, mixer, clips, materials };
  } catch (error) {
    console.warn('Marvel Rivals Hulk failed; attempting Brand New Day fallback', error);
  }

  const response = await fetch(BRAND_NEW_DAY_DIR + 'manifest.json', { signal: AbortSignal.timeout(5000), cache: 'no-store' });
  if (!response.ok || (await response.json()).installed !== true) throw new Error('No Hulk model available');
  const scene = parseBrandNewDay(await modelBytes(BRAND_NEW_DAY_DIR + 'hulk.fbx', 'fbx'));
  const canonical = new Map<string, THREE.Bone>();
  scene.traverse((o) => { if (o instanceof THREE.Bone && !canonical.has(o.name)) canonical.set(o.name, o); });
  scene.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) {
      const shared = o.skeleton.bones.map((b) => canonical.get(b.name) ?? b);
      o.bind(new THREE.Skeleton(shared, o.skeleton.boneInverses), o.bindMatrix);
    }
  });
  const dupes: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o instanceof THREE.Bone && o !== canonical.get(o.name)) dupes.push(o); });
  for (const d of dupes) d.parent?.remove(d);
  const clips = nativeHeavyClips(scene.animations);
  for (const c of Object.values(clips)) {
    c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale'));
  }
  const materials = standardizeHeavyMaterials(scene, castShadows);
  const model = normalizeBossModel(scene, 2.68);
  model.name = 'Brand New Day Hulk';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.hulkSource = 'brand-new-day';
    document.documentElement.dataset.hulkNativeClips = Object.keys(clips).join(',');
  }
  return { model, mixer: new THREE.AnimationMixer(scene), clips, materials };
}

/**
 * Playable Hulkbuster Mark 44 Veronica Heavy Armor (real PBR textured 3D FBX + procedural thruster rig).
 */

/** Map the supplied Iron Spider's actual native animations, retaining mechanical and web bones. */
const IRON_SPIDER_NATIVE:Record<string,string>={stand:'idle',nativeIdle02:'idle02',nativeIdle03:'idle03',nativeIdle04:'idle04',walk:'walk',punch1:'atk-01',crossPunch:'atk-02',importedRoll:'dash',importedHit:'hit',nativeWebShot:'skill03-01',nativeWebPull:'skill03-02',nativeFinisher:'skill05',nativeComboA:'skill02-01',nativeComboB:'skill02-02',nativeComboC:'skill02-03',nativeSkill01A:'skill01-01',nativeSkill01B:'skill01-02',nativeSkill04A:'skill04-01',nativeSkill04B:'skill04-02',nativeSkill07B:'skill07-02',nativeSkill07C:'skill07-03',nativeSkill07D:'skill07-04',nativeStun:'stun',nativeWait:'wait',nativeDefeat:'die',nativeDialogueIdle:'dialog_idle',nativeDialogueSpeak:'dialog_speak',nativeDialogueAngry:'dialog_angry'};
function ironSpiderNativeClips(scene:THREE.Group,animations:THREE.AnimationClip[]){
 const out:Record<string,THREE.AnimationClip>={};
 for(const source of animations){
   const suffix=source.name.split('@').at(-1)??source.name;
   if(source.duration<=0||!Number.isFinite(source.duration)||/_cam$/.test(suffix))continue;
   const clip=source.clone();
   clip.tracks=clip.tracks.filter(t=>{const name=t.name.slice(0,t.name.lastIndexOf('.')),bone=scene.getObjectByName(name);if(!(bone instanceof THREE.Bone))return false;
     if(t.name.endsWith('.position')&&(/^(?:_?rootJoint|hero_spiderman01_S05|Bip001)(?:_0\d+)?$/i.test(name)||importedBoneKey(name)==='hips')){
       for(let i=0;i<t.values.length;i+=3){t.values[i]=t.values[0];t.values[i+2]=t.values[2];if(importedBoneKey(name)!=='hips')t.values[i+1]=t.values[1];}
     }return true;});
   if(clip.tracks.length>=15)out[suffix]=clip;
 }
 return out;
}
// Recover the A-pose shared by the donor and the standing Mixamo body.
// The initial scene is already animated. Only reset this private donor.
function restoreBipedReference(scene:THREE.Group){
  const skins:THREE.SkinnedMesh[]=[];
  scene.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skins.push(o);});
  const skeleton=skins.find(m=>m.skeleton.bones.some(b=>importedBoneKey(b.name)==='hips'))?.skeleton;
  if(!skeleton)throw Error('Missing Biped bind matrices');
  skeleton.pose();
  scene.updateMatrixWorld(true);
}
// Cache only animation tracks and rest-pose snapshots, never an extra rendered
// Iron Spider mesh. Each destination is independently full-body validated.
let sharedIronSpiderDonors:Promise<Map<string,ReturnType<typeof prepareRetargetSource>>>|undefined;
function loadSharedIronSpiderDonors(){
  return sharedIronSpiderDonors??=(async()=>{
    const out=new Map<string,ReturnType<typeof prepareRetargetSource>>();
    let scene:THREE.Group|undefined;
    try{
      const loaded=await loadDec13Model('iron-spider');scene=loaded.scene;
      const raw=ironSpiderNativeClips(scene,loaded.animations);

      restoreBipedReference(scene);
      for(const [key,name] of Object.entries(IRON_SPIDER_NATIVE)){
        const source=raw[name];if(!source)continue;
        const body=source.clone();
        // Only skeletal rotations on humanoid joints; native web geometry,
        // camera channels and mechanical appendages remain on Iron Spider.
        body.tracks=body.tracks.filter(t=>{
          if(!t.name.endsWith('.quaternion'))return false;
          const k=importedBoneKey(t.name.slice(0,-11));
          return /^(hips|spine[12]?|neck|head|(?:left|right)(?:shoulder|arm|forearm|hand|upleg|leg|foot|toebase|hand(?:thumb|index|middle|ring|pinky)[123]))$/.test(k);
        });
        // The inspected GLB omits constant pelvis/spine rotation channels in
        // idle, dialog_idle and skill07-03. Restore only these verified omissions.
        if(name==='idle'||name==='dialog_idle'||name==='skill07-03'){
          const tracked=new Set(body.tracks.map(t=>importedBoneKey(t.name.slice(0,-11))));
          for(const boneKey of name==='skill07-03'?['hips']:['hips','spine']){
            if(tracked.has(boneKey))continue;
            const bones:THREE.Bone[]=[];
            scene.traverse(o=>{if(o instanceof THREE.Bone&&importedBoneKey(o.name)===boneKey)bones.push(o);});
            if(bones.length===1){
              const q=bones[0].quaternion.toArray();
              body.tracks.push(new THREE.QuaternionKeyframeTrack(bones[0].name+'.quaternion',[0,body.duration],[...q,...q]));
            }
          }
        }
        // Biped's animated parent carries the body rotation, not the pelvis
        // channel. Collapse its local rotation into the humanoid hips before
        // transferring; otherwise the limbs act against a frozen torso.
        const hips:THREE.Bone[]=[];
        scene.traverse(o=>{if(o instanceof THREE.Bone&&importedBoneKey(o.name)==='hips')hips.push(o);});
        if(hips.length===1&&hips[0].parent instanceof THREE.Bone){
          const hip=hips[0],parent=hip.parent as THREE.Bone;
          const rootTrack=source.tracks.find(t=>t.name===parent.name+'.quaternion');
          const hipTrack=body.tracks.find(t=>t.name===hip.name+'.quaternion');
          if(rootTrack&&hipTrack&&rootTrack.getValueSize()===4&&hipTrack.getValueSize()===4){
            const times=Array.from(new Set([...rootTrack.times,...hipTrack.times])).sort((a,b)=>a-b);
            const sample=(track:THREE.KeyframeTrack,time:number)=>{
              const ts=track.times;let hi=0;while(hi<ts.length-1&&ts[hi]<time)hi++;
              const lo=Math.max(0,hi-1),q=new THREE.Quaternion().fromArray(track.values,lo*4);
              if(lo!==hi)q.slerp(new THREE.Quaternion().fromArray(track.values,hi*4),THREE.MathUtils.clamp((time-ts[lo])/Math.max(.00001,ts[hi]-ts[lo]),0,1));
              return q.normalize();
            };
            const inv=parent.quaternion.clone().invert(),values:number[]=[];
            for(const time of times)values.push(...inv.clone().multiply(sample(rootTrack,time)).multiply(sample(hipTrack,time)).normalize().toArray());
            body.tracks=body.tracks.filter(t=>t!==hipTrack);
            body.tracks.push(new THREE.QuaternionKeyframeTrack(hip.name+'.quaternion',times,values));
          }
        }
        body.name=key;
        out.set(key,prepareRetargetSource(body,scene));
      }
    }catch(error){console.warn('Iron Spider shared donor unavailable',error);}
    finally{if(scene)releaseUploadedModel(scene);}
    return out;
  })();
}
// The Iron Spider export starts in an already posed idle. Relative transfer
// of that pose leaves unrelated rigs in their bind stance. Use the supplied
// humanoid idle for those rigs and keep the native idle on Iron Spider.
let standingSource:Promise<ReturnType<typeof prepareRetargetSource>>|undefined;
function standingMotion(){
  return standingSource??=loadFbxAsync('/models/spiderman/animations/stand.fbx').then(scene=>{
    try{return prepareRetargetSource(scene.animations[0],scene);}
    finally{releaseUploadedModel(scene);}
  });
}
async function sharedIronSpiderClips(target:THREE.Object3D):Promise<Record<string,THREE.AnimationClip>>{
  markSpiderRig(target);
  const clips:Record<string,THREE.AnimationClip>={};
  for(const [key,convert] of await loadSharedIronSpiderDonors()){
    if(key==='stand'||key.startsWith('nativeIdle'))continue;
    // Never accept partial mappings or copy unbound source tracks.
    const mapped=convert(target);
    if(mapped){mapped.name=key;clips[key]=mapped;}
  }
  const idle=(await standingMotion().catch(()=>null))?.(target);
  if(idle){idle.name='stand';clips.stand=idle;}
  return clips;
}

async function loadNativeIronSpiderSuit(castShadows:boolean):Promise<SpiderSuitModelBundle>{
 const {scene,animations}=await loadDec13Model('iron-spider');try{
   const stats=uploadedModelStats(scene),rig=inspectBipedRig(scene),raw=ironSpiderNativeClips(scene,animations);if(!stats.skins||!rig.complete||!raw.idle||!raw.walk||!raw['atk-01']||!raw['skill03-01'])throw Error('Incomplete native Iron Spider rig'+(rig.missing.length?': '+rig.missing.join(', '):''));
   const nativeClips:Record<string,THREE.AnimationClip>={};
   for(const [key,name] of Object.entries(IRON_SPIDER_NATIVE))if(raw[name]){const clip=raw[name].clone();clip.name=key;nativeClips[key]=clip;}
   // Native skin and original web/arm geometry stay intact. Physics supplies motion.
   const materials=standardizeHeavyMaterials(scene,castShadows);
   let leftHandBone:THREE.Object3D|null=null,rightHandBone:THREE.Object3D|null=null,spineBone:THREE.Object3D|null=null;
   scene.traverse(o=>{if(o instanceof THREE.Bone){const k=importedBoneKey(o.name);if(k==='lefthand')leftHandBone=o;if(k==='righthand')rightHandBone=o;if(k==='spine1'||k==='spine2')spineBone=o;}});
   // The supplied accessory vertices are mirrored and use a different
   // unit scale. Align their hub (-32.13 Y) to the bind joint (+1.37 Y).
   // Size the hero using the body alone, then restore the native skinned arms.
   const accessory=scene.getObjectByName('Object_122');
   const mechanicalArms=accessory instanceof THREE.SkinnedMesh?accessory:undefined;
   const parent=mechanicalArms?.parent;
   mechanicalArms?.removeFromParent();
   cacheBipedTraversalPose(scene);
   const model=normalizeCharacterModel(scene,1.84,Math.PI);
   inheritTraversalPose(scene,model);
   markSpiderRig(model);
   if(mechanicalArms&&parent){
     const geo=mechanicalArms.geometry;
     geo.scale(-.0425,-.0425,-.0425).translate(0,0,.033);
     const index=geo.index;
     if(index){
       for(let i=0;i<index.count;i+=3){
         const first=index.getX(i);
         index.setX(i,index.getX(i+1));index.setX(i+1,first);
       }
       index.needsUpdate=true;
     }
     mechanicalArms.visible=false;
     parent.add(mechanicalArms);
   }
   model.name='Infinity War Iron Spider · native animated model';
   document.documentElement.dataset.ironSpiderNativeClips=Object.keys(nativeClips).join(',');
   return {suitId:'iron_arachnid',mechanicalArms,model,materials,leftHandBone,rightHandBone,spineBone,nativeClips,nativeAuthoredKeys:new Set(Object.keys(nativeClips))};
 }catch(error){releaseUploadedModel(scene);throw error;}
}
// Match only explicit armor motion names; never label a melee/idle clip as flight.
const ARMOR_MOTIONS:Record<string,RegExp>={
 idle:/^(?:idle|idle_c|standing[ _-]?idle|fight[ _-]?idle)(?:[ _-]?loop)?$/i,
 transform:/^(?:.*tosuit|transform(?:ation)?|suit[ _-]?up)$/i,
 walk:/^walk(?:[ _-]?(?:fwd|forward|loop|c))*$/i,
 run:/^(?:run|sprint)(?:[ _-]?(?:fwd|forward|loop|c))*$/i,
 jump:/^jump(?:[ _-]?(?:start|takeoff))?$/i,
 fall:/^(?:fall|jump[ _-]?(?:falling|loop))$/i,
 land:/^(?:land(?:ing)?|jump[ _-]?land)$/i,
 flight:/^(?:fly|flight|flying)(?:[ _-]?(?:forward|fwd|loop))?$/i,
 hover:/^(?:hover|(?:fly|flight|flying)[ _-]?idle)(?:[ _-]?loop)?$/i,
 takeoff:/^(?:take[ _-]?off|fly[ _-]?start|flight[ _-]?start)$/i,
 punch:/^(?:punch[ _-]?1?|atk[ _-]?01|attack[ _-]?01|melee)$/i,
 punch2:/^(?:punch[ _-]?2|atk[ _-]?02|attack[ _-]?02)$/i,
 heavy:/^(?:heavy[ _-]?attack|smash(?:ing)?|ground[ _-]?slam)$/i,
 cast:/^(?:repulsor(?:[ _-]?(?:shot|fire|attack))?|fire[ _-]?repulsor|cast)$/i,
 area:/^(?:area|unibeam|chest[ _-]?beam)$/i,
 dodge:/^(?:dodge|roll|evade|dash)$/i,
 hit:/^(?:hit|hit[ _-]?react|stagger|stun)$/i,
 defeat:/^(?:die|death|defeat|knockout)$/i,
 block:/^(?:block|shield|guard)$/i,
};
type ArmorDonor={source:string;convert:ReturnType<typeof prepareRetargetSource>};
let ironMotionDonors:Promise<Map<string,ArmorDonor[]>>|undefined;
async function ironDonors(){
 return ironMotionDonors??=(async()=>{
  const out=new Map<string,ArmorDonor[]>();
  for(const id of ['iron-man-native','iron-man']){
   let scene:THREE.Group|undefined;
   try{
    const loaded=await loadDec13Model(id);scene=loaded.scene;
    for(const clip of armorTakes(loaded.animations)){
     const suffix=(clip.name.split(/[@|:]/).at(-1)??clip.name).replace(/(?:_CMM)?(?:\.\d+)?$/i,'').replace(/^HighTower_Tomato_STG01_Male_/i,'');
     const key=Object.entries(ARMOR_MOTIONS).find(([,pattern])=>pattern.test(suffix))?.[0];
     if(!key)continue;
     const candidates=out.get(key)??[];
     candidates.push({source:id+':'+clip.name,convert:prepareRetargetSource(clip,scene)});
     out.set(key,candidates);
    }
    if(out.has('idle')&&out.has('flight')&&out.has('walk')&&out.has('punch'))break;
   }catch(error){console.warn('Iron Man donor unavailable: '+id,error);}
   finally{if(scene)releaseUploadedModel(scene);}
  }
  return out;
 })();
}
async function rigStaticArmor(surface:THREE.Group,height:number,castShadows:boolean,name:string,maxRms:number):Promise<BossModelBundle>{
 let donor:THREE.Group|undefined;
 try{
  donor=await loadFbxAsync('/models/spiderman/animations/stand.fbx');
  if(!donor.animations[0])throw Error('Missing humanoid rig idle');
  cacheImportedTargetPose(donor);
  const clips:Record<string,THREE.AnimationClip>={};
  const idle=retargetUploadedClip(donor.animations[0],donor,donor,true);if(idle){idle.name='idle';clips.idle=idle;}
  // Use the first compatible original armor motion, then fill only missing slots.
  const nativeSources:Record<string,string>={};
  for(const [key,candidates] of await ironDonors()){
    for(const candidate of candidates){const clip=candidate.convert(donor);if(!clip)continue;clip.name=key;clips[key]=clip;nativeSources[key]=candidate.source;break;}
  }
  for(const [key,clip] of Object.entries(buildArmorMotion(donor,height>2.5)))clips[key]??=clip;
  await addPolishClips(donor,clips,{walk:'walk',run:'run',jump:'jump',land:'land',punch:'melee',heavy:'melee',cast:'cast',area:'area',hit:'hit',defeat:'defeat',block:'block'});
  if(typeof document!=='undefined')document.documentElement.dataset.armorOriginalSources=JSON.stringify(nativeSources);
  if(!clips.idle||!clips.walk||!clips.punch)throw Error('Armor has incomplete locomotion/combat donor');
  const model=normalizeCharacterModel(donor,height,Math.PI),armor=normalizeCharacterModel(surface,height,Math.PI);
  const parts=transferArmorSurfaces(model,armor,maxRms);const materials=standardizeHeavyMaterials(model,castShadows);model.name=name;
  document.documentElement.dataset.armorRigParts=String(parts.length);document.documentElement.dataset.armorRigClips=Object.keys(clips).join(',');
  return {model,mixer:new THREE.AnimationMixer(model),clips,materials};
 }catch(error){if(donor)releaseUploadedModel(donor);throw error;}
}
export async function loadIronManArmorModel(castShadows:boolean):Promise<BossModelBundle>{
 try{
  const {scene,animations}=await loadGltfAsync('/models/runtime/ironman_mark7.glb');
  if(!meshCount(scene))throw Error('Mark VII runtime GLB has no mesh');
  const materials=standardizeHeavyMaterials(scene,castShadows);
  for(const m of materials){
   m.roughness=Math.max(m.roughness??0.45,0.45);
   if(m.emissiveMap)m.emissiveIntensity=Math.max(m.emissiveIntensity??1.5,1.5);
  }
  const clips=nativeHeavyClips(animations??[],scene);
  if(!clips.idle)throw Error('Mark VII runtime GLB missing idle clip');
  const model=normalizeBossModel(scene,2.05,Math.PI);
  model.name='Iron Man Mark VII (Animated PBR Rig)';
  if(typeof document!=='undefined'){
   document.documentElement.dataset.armorOriginalSources=JSON.stringify({runtime:'/models/runtime/ironman_mark7.glb'});
   document.documentElement.dataset.armorRigClips=Object.keys(clips).join(',');
  }
  return {model,mixer:new THREE.AnimationMixer(scene),clips,materials};
 }catch(error){
  console.warn('Animated Mark VII runtime GLB unavailable; falling back to static transfer',error);
  const {scene}=await loadDec13Model('iron-man-mark7');
  try{return await rigStaticArmor(scene,2.05,castShadows,'Iron Man Mark VII · transferred humanoid rig',.28);}
  catch(fallbackError){releaseUploadedModel(scene);throw fallbackError;}
 }
}
const ABOMINATION_BONES:Record<string,string>={bonearmature:'hips',bone001armature:'spine',bone002armature:'spine1',bone003armature:'neck',bone004armature:'head',bone005armature:'leftshoulder',bone006armature:'leftarm',bone007armature:'leftforearm',bone008armature:'lefthand',bone031armature:'rightshoulder',bone032armature:'rightarm',bone033armature:'rightforearm',bone034armature:'righthand',bone028armature:'leftupleg',bone029armature:'leftleg',bone030armature:'leftfoot',bone054armature:'rightupleg',bone055armature:'rightleg',bone056armature:'rightfoot'};
export async function loadDec13OpponentBundle(id:'punisher'|'abomination'|'magneto'|'darkseid',castShadows:boolean):Promise<BossModelBundle>{
 const {scene,animations}=await loadDec13Model(id);
 try{
  if(id==='punisher')scene.traverse(o=>{if(o instanceof THREE.Bone&&/^(Head_0525|Hand_L_047|Hand_R_0106)$/.test(o.name))o.name='socket_'+o.name;});
  if(id==='abomination')scene.traverse(o=>{if(o instanceof THREE.Bone){const name=ABOMINATION_BONES[o.name.toLowerCase().replace(/[^a-z0-9]/g,'')];if(name)o.name=name;}});
  cacheImportedTargetPose(scene);
  const clips:Record<string,THREE.AnimationClip>={};
  if(id==='darkseid'){
   // Exact names from the staged GLB's verified animation inventory. Generic
   // humanoid regexes never matched IDLE002, MOVE001, ATTACK001 or SKILL004.
   const native=nativeHeavyClips(animations,scene);
   const mapping:Record<string,string>={idle:'IDLE002',walk:'MOVE001',run:'MOVE001',melee:'ATTACK001',punch:'ATTACK001',punch2:'ATTACK002',heavy:'ATTACK003',aim:'SKILL004',cast:'SKILL004',area:'SKILL005_Combo',hit:'DAMAGE001',ko:'DIE001',defeat:'DIE001',roar:'DETECT001',transform:'DETECT001',dodge:'AVOID001',grab:'GRAB001'};
   for(const [key,source] of Object.entries(mapping)){
    if(native[source]){const clip=native[source].clone();clip.name=key;clips[key]=clip;}
   }
   if(typeof document!=='undefined')document.documentElement.dataset.darkseidNativeClips=Object.keys(clips).join(',');
  }else if(id==='magneto'){
   // Native animation tracks bind to this exact original skeleton. Do not
   // remap native villain motion to a Spider-Man skeleton unless needed.
   const rules:Record<string,RegExp>={idle:/(?:idle|stand|wait)(?:[_ -]?loop)?$/i,walk:/(?:walk|move[_ -]?forward|fly[_ -]?f)(?:[_ -]?(?:loop|c))?$/i,run:/(?:run|sprint|fly[_ -]?f)(?:[_ -]?(?:loop|c))?$/i,melee:/(?:melee(?:attack)?|attack|atk|punch|strike|skill)[_ -]?(?:0?1|a)?$/i,aim:/(?:aim|cast|shoot|blast|projectile|ranged|skill)[_ -]?(?:0?1|a)?$/i,hit:/(?:hit|hit[_ -]?react|stagger|damage|giddiness)$/i,ko:/(?:die|death|defeat|knockout|ko)$/i};
   for(const [key,rule] of Object.entries(rules)){
    const source=animations.find(a=>a.duration>0&&Number.isFinite(a.duration)&&rule.test(a.name)&&a.tracks.some(t=>t.name.endsWith('.quaternion')));
    if(source){const native=stripRootHorizontalMotion(source);native.name=key;clips[key]=native;}
   }
   if(typeof document!=='undefined')document.documentElement.dataset[id+'NativeClips']=Object.keys(clips).join(',');
  }
  if(id!=='darkseid'){
  const idle=await loadFbxAsync('/models/npcs/animations/idle.fbx');
  try{if(idle.animations[0]){const c=retargetUploadedClip(idle.animations[0],idle,scene);if(c&&!clips.idle){c.name='idle';clips.idle=c;}}}finally{releaseUploadedModel(idle);}
  await addPolishClips(scene,clips,{walk:'walk',run:'run',hit:'hit',ko:'defeat',melee:'melee',aim:id==='punisher'?'aim':'melee',cover:'cover',coverWalk:'coverWalk'});
  }
  if(!clips.idle||!clips.walk||!clips.aim||!clips.melee)throw Error('Opponent rig incompatible: '+id+' bound '+Object.keys(clips).join(','));
  const materials=standardizeHeavyMaterials(scene,castShadows);const model=id==='darkseid'?normalizeBossModel(scene,2.6):normalizeCharacterModel(scene,id==='abomination'?2.38:id==='magneto'?1.96:1.88,Math.PI);model.name=id==='darkseid'?'Darkseid':id==='magneto'?'Magneto':id==='abomination'?'Abomination':'Punisher';
  return {model,mixer:new THREE.AnimationMixer(id==='darkseid'?scene:model),clips,materials};
 }catch(error){releaseUploadedModel(scene);throw error;}
}
export async function loadAbominationBossModel(castShadows:boolean):Promise<BossModelBundle>{
 const {scene}=await loadDec13Model('abomination');
 try{
  scene.traverse(o=>{if(o instanceof THREE.Bone){const name=ABOMINATION_BONES[o.name.toLowerCase().replace(/[^a-z0-9]/g,'')];if(name)o.name=name;}});
  cacheImportedTargetPose(scene);
  const clips:Record<string,THREE.AnimationClip>={};
  const idle=await loadFbxAsync('/models/npcs/animations/idle.fbx');
  try{if(idle.animations[0]){const c=retargetUploadedClip(idle.animations[0],idle,scene);if(c){c.name='idle';clips.idle=c;}}}finally{releaseUploadedModel(idle);}
  await addPolishClips(scene,clips,{walk:'walk',run:'run',jump:'jump',land:'land',hit:'hit',defeat:'defeat',melee:'melee',punch:'melee'});
  await supplementHulkMotions(scene,clips);
  clips.punch??=clips.melee;clips.heavy??=clips.melee;clips.roar??=clips.heavy??clips.idle;
  const materials=standardizeHeavyMaterials(scene,castShadows);
  for(const m of materials){m.roughness=Math.max(m.roughness,0.52);m.metalness=Math.min(m.metalness,0.08);}
  const model=normalizeBossModel(scene,2.78,Math.PI);
  model.name='Abomination (Emil Blonsky)';
  if(typeof document!=='undefined')document.documentElement.dataset.abominationBossClips=Object.keys(clips).join(',');
  return {model,mixer:new THREE.AnimationMixer(scene),clips,materials};
 }catch(error){releaseUploadedModel(scene);throw error;}
}
export async function loadDec13NativePreview(id:'iron-spider'|'iron-man-native'|'fortnite-iron-man',castShadows:boolean):Promise<BossModelBundle>{
 const {scene,animations}=await loadDec13Model(id);
 const clips=id==='iron-spider'?ironSpiderNativeClips(scene,animations):nativeHeavyClips(animations,scene);
 const materials=standardizeHeavyMaterials(scene,castShadows);
 const model=normalizeCharacterModel(scene,1.84,Math.PI);model.name=id+' · native source';
 return {model,mixer:Object.keys(clips).length?new THREE.AnimationMixer(model):null,clips,materials};
}

export async function loadHulkbusterHeroModel(castShadows: boolean): Promise<BossModelBundle> {
  // Primary Hulkbuster: User-provided Crimson Colossus PBR model simplified to ~38k tris with 21 native Mixamo + flight clips.
  try {
    const { scene, animations } = await loadGltfAsync('/models/runtime/crimson_buster.glb');
    if (!meshCount(scene)) throw Error('Crimson Colossus Hulkbuster GLB has no renderable mesh');
    const materials = standardizeHeavyMaterials(scene, castShadows);
    for (const m of materials) {
      m.roughness = Math.max(m.roughness ?? 0.44, 0.44);
      if (m.emissiveMap) m.emissiveIntensity = Math.max(m.emissiveIntensity ?? 1.4, 1.4);
    }
    const clips = nativeHeavyClips(animations ?? [], scene);
    if (!resolveHeavyClip(Object.keys(clips), 'idle') || !Object.keys(clips).length) {
      throw Error('Invalid Crimson Colossus Hulkbuster clip bundle');
    }
    const model = normalizeBossModel(scene, 2.95, Math.PI);
    model.name = 'Hulkbuster Crimson Colossus (Animated PBR Rig)';
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.hulkbusterSource = 'crimson-animated';
      document.documentElement.dataset.hulkbusterNativeClips = Object.keys(clips).join(',');
      document.documentElement.dataset.armorRigClips = Object.keys(clips).join(',');
    }
    return { model, mixer: new THREE.AnimationMixer(scene), clips, materials };
  } catch (error) {
    console.warn('Crimson Colossus Hulkbuster unavailable; falling back to legacy buster asset', error);
  }
  let usingRuntimeGlb = true;
  const fbx = await loadGltfAsync('/models/runtime/buster.glb').then(g=>g.scene)
    .catch(()=>{usingRuntimeGlb=false;return loadFbxAsync('/models/hulkbuster/hulkbuster.fbx');});
  if (!meshCount(fbx)) throw new Error('Hulkbuster FBX has no renderable mesh');
  const [mapD, mapN, mapR, mapM] = await Promise.all([
    loadVerifiedTexture('/models/hulkbuster/d_original.png', true),
    loadVerifiedTexture('/models/hulkbuster/n_original.png', false),
    loadVerifiedTexture('/models/hulkbuster/r_original.png', false),
    loadVerifiedTexture('/models/hulkbuster/m_original.png', false),
  ]);
  if (usingRuntimeGlb) {
    // runtime/buster.glb stores glTF V-coordinates (1 - FBX V), matching flipY = false.
    for (const tex of [mapD, mapN, mapR, mapM]) {
      tex.flipY = false;
      tex.needsUpdate = true;
    }
  }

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
        metalness: 0.45,
        roughness: 0.42,
      });
      obj.material = mat;
      materials.push(mat);
    }
  });

  if(!fbx.animations.length){try{const rigged=await rigStaticArmor(fbx,2.95,castShadows,'Hulkbuster Mark 44 · transferred humanoid rig',.58);document.documentElement.dataset.hulkbusterSource='transferred-rig';document.documentElement.dataset.hulkbusterNativeClips=Object.keys(rigged.clips).join(',');return rigged;}catch(error){console.warn('Hulkbuster transfer rejected; retaining original armor',error);}}
  const model = normalizeCharacterModel(fbx, 2.95, Math.PI);
  const clips=nativeHeavyClips(fbx.animations);
  if(typeof document!=='undefined')document.documentElement.dataset.hulkbusterSource=Object.keys(clips).length?'native-fbx':'static-fbx';
  return { model, mixer: Object.keys(clips).length?new THREE.AnimationMixer(fbx):null, clips, materials };
}

/**
 * Chapter 06 Boss: Rigged Meshy AI Doctor Doom (Victor Von Doom) GLB with 1024px PBR maps
 * (albedo, tangent normal, metallic/roughness) and 17 native Pro Magic Pack animations.
 */
export async function loadDrDoomModel(castShadows: boolean): Promise<BossModelBundle> {
  const { scene, animations } = await loadGltfAsync('/models/doom/drdoom.glb');
  if (!meshCount(scene)) throw new Error('Doctor Doom GLB has no renderable mesh');
  const materials = standardizeHeavyMaterials(scene, castShadows);
  let hasAlbedo = false, hasNormal = false, hasRoughMetal = false;
  for (const m of materials) {
    m.roughness = Math.max(m.roughness, 0.42);
    if (m.map) hasAlbedo = true;
    if (m.normalMap) hasNormal = true;
    if (m.roughnessMap || m.metalnessMap) hasRoughMetal = true;
  }
  const decodedCount = (materials.length > 0 ? 1 : 0) + (hasAlbedo ? 2 : 0) + (hasNormal ? 1 : 0) + (hasRoughMetal ? 1 : 0);
  if (typeof document !== 'undefined') document.documentElement.dataset.doomTextures = `${decodedCount}/5`;

  const clips: Record<string, THREE.AnimationClip> = nativeHeavyClips(animations ?? [], scene);
  const nativeIdle = resolveHeavyClip(Object.keys(clips), 'idle');
  if (nativeIdle) clips.idle = clips[nativeIdle];
  if (typeof document !== 'undefined') document.documentElement.dataset.doomNativeClips = Object.keys(clips).join(',');

  const model = normalizeBossModel(scene, 2.38, Math.PI);
  model.name = 'Doctor Doom (PBR + Pro Magic Rig)';
  const mixer = Object.keys(clips).length > 0 ? new THREE.AnimationMixer(scene) : null;
  return { model, mixer, clips, materials };
}

export interface RealNycCityBundle {
  scene: THREE.Group;
  roadMaterials: THREE.MeshStandardMaterial[];
  buildingMaterials: THREE.MeshStandardMaterial[];
}

/**
 * Loads the user's real 81-building 3D New York City Manhattan GLB (`nyc_manhattan.glb`, 4.0 MB Meshopt),
 * aligned 1:1 with `NYC_REAL_BUILDINGS` physics/web-swinging coordinates.
 */
export async function loadRealNycCity(castShadows: boolean, preferOriginal = false): Promise<RealNycCityBundle> {
  reportAsset('city', 'loading', preferOriginal ? 'Original supplied NYC GLB' : 'Optimized supplied NYC GLB');
  let scene: THREE.Group;
  let source = preferOriginal ? '/models/city/nyc_original.glb' : '/models/city/nyc_manhattan.glb';
  try {
    scene = (await loadGltfAsync(source)).scene;
    if (!meshCount(scene)) throw new Error('Preferred city has no renderable meshes');
  } catch (error) {
    console.warn('Preferred NYC GLB failed, trying alternate supplied model', error);
    source = preferOriginal ? '/models/city/nyc_manhattan.glb' : '/models/city/nyc_original.glb';
    scene = (await loadGltfAsync(source)).scene;
    if (!meshCount(scene)) throw new Error('Alternate city has no renderable meshes');
  }
  scene.name = source.includes('original') ? 'Supplied NYC original GLB' : 'Supplied NYC optimized GLB';
  scene.position.set(NYC_GLB_OFFSET_X, 0, NYC_GLB_OFFSET_Z);
  reportAsset('city', 'ready', scene.name + ' · ' + meshCount(scene) + ' meshes');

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
          if (m.map) m.map.anisotropy = 8;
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

  return { scene, roadMaterials, buildingMaterials };
}

// This is the user's exact LFS landmark, never a procedural substitute.
export async function loadEmpireStateModel(castShadows: boolean): Promise<THREE.Group> {
  reportAsset('empire', 'loading', 'Supplied Empire State Building');
  let scene: THREE.Group;
  try {
    scene = (await loadGltfAsync('/models/city/empire_state.glb')).scene;
  } catch {
    scene = (await loadGltfAsync('https://media.githubusercontent.com/media/akshat92008/spiderman/main/models/environments/empire_state_building_new_york_city_ny_usa.glb')).scene;
  }
  if (!meshCount(scene)) throw new Error('Empire State Building has no meshes');
  scene.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) { (obj as THREE.Mesh).castShadow = castShadows; (obj as THREE.Mesh).receiveShadow = true; }
  });
  const model = normalizeCharacterModel(scene, 185, 0);
  model.name = 'Supplied Empire State Building GLB';
  return model;
}

// Dedicated user traversal may replace a shared donor, but never a suit's own authored clip.
export function shouldUseSharedSpiderClip(bundle:SpiderSuitModelBundle,key:string,clip:THREE.AnimationClip):boolean {
  return !bundle.nativeClips?.[key] || (dedicatedSpiderTraversal.has(clip) && !bundle.nativeAuthoredKeys?.has(key));
}

export interface SpiderSuitModelBundle {
  suitId: SuitId;
  model: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
  mechanicalArms?: THREE.SkinnedMesh;
  nativeClips?: Record<string,THREE.AnimationClip>;
  nativeAuthoredKeys?: ReadonlySet<string>;
}

const SUIT_FBX_SPECS: Partial<
  Record<
    SuitId,
    {
      fbx: string;
      surface: string;
      d: string;
      n: string;
      m: string;
      r: string;
      metalness: number;
      roughness: number;
    }
  >
> = {
  advanced_suit: {
    fbx: '/models/suits/advanced_suit.fbx',
    surface: '/models/suits/advanced_suit_textured.fbx',
    d: '/models/suits/advanced_suit_d_original.png',
    n: '/models/suits/advanced_suit_n_original.png',
    m: '/models/suits/advanced_suit_m_original.png',
    r: '/models/suits/advanced_suit_r_original.png',
    metalness: 0.24,
    roughness: 0.44,
  },
  iron_arachnid: {
    fbx: '/models/suits/iron_spider.fbx',
    surface: '/models/suits/iron_spider_textured.fbx',
    d: '/models/suits/iron_spider_d_original.png',
    n: '/models/suits/iron_spider_n_original.png',
    m: '/models/suits/iron_spider_m_original.png',
    r: '/models/suits/iron_spider_r_original.png',
    metalness: 0.78,
    roughness: 0.24,
  },
  stealth_noir: {
    fbx: '/models/suits/symbiote_suit.fbx',
    surface: '/models/suits/symbiote_suit_textured.fbx',
    d: '/models/suits/symbiote_suit_d_original.png',
    n: '/models/suits/symbiote_suit_n_original.png',
    m: '/models/suits/symbiote_suit_m_original.png',
    r: '/models/suits/symbiote_suit_r_original.png',
    metalness: 0.36,
    roughness: 0.22,
  },

};

/**
 * Loads a real Spider-Man suit FBX, transfers its UV surface onto a validated biped rig,
 * and retargets shared clips from stored source rest poses instead of assuming identical bind poses.
 */
const PS4_BONE_MAP: Record<string, string> = {
  pelvis: 'mixamorigHips',
  spine_1: 'mixamorigSpine',
  spine_3: 'mixamorigSpine1',
  spine_6: 'mixamorigSpine2',
  head_neck_lower: 'mixamorigNeck',
  head_neck_upper: 'mixamorigHead',
  arm_left_shoulder_1: 'mixamorigLeftShoulder',
  arm_left_shoulder_2: 'mixamorigLeftArm',
  arm_left_elbow: 'mixamorigLeftForeArm',
  arm_left_wrist: 'mixamorigLeftHand',
  arm_right_shoulder_1: 'mixamorigRightShoulder',
  arm_right_shoulder_2: 'mixamorigRightArm',
  arm_right_elbow: 'mixamorigRightForeArm',
  arm_right_wrist: 'mixamorigRightHand',
  leg_left_thigh: 'mixamorigLeftUpLeg',
  leg_left_knee: 'mixamorigLeftLeg',
  leg_left_ankle: 'mixamorigLeftFoot',
  leg_left_toes: 'mixamorigLeftToeBase',
  leg_right_thigh: 'mixamorigRightUpLeg',
  leg_right_knee: 'mixamorigRightLeg',
  leg_right_ankle: 'mixamorigRightFoot',
  leg_right_toes: 'mixamorigRightToeBase',
};

async function loadPs4SuitModel(castShadows: boolean): Promise<SpiderSuitModelBundle> {
  const base = '/models/suits/ps4-advanced/';
  const candidate = await loadFbxAsync(base + 'ps4.fbx');
  try {
    const textureKeys = ['Body', 'Head', 'Legs', 'Gloves', 'Shoes', 'Spider', 'Webshooter', 'Gauntlet', 'Eyeshutter', 'Eye'] as const;
    const loadedTex = await Promise.all(textureKeys.map((k) => loadVerifiedTexture(base + k + '.png', true)));
    const texByKey = Object.fromEntries(textureKeys.map((k, i) => [k, loadedTex[i]])) as Record<(typeof textureKeys)[number], THREE.Texture>;

    const removeShells: THREE.Object3D[] = [];
    const keptSkins: THREE.SkinnedMesh[] = [];
    candidate.traverse((o) => {
      if (o instanceof THREE.Mesh && /^27_/i.test(o.name)) {
        o.visible = false;
        removeShells.push(o);
      } else if (o instanceof THREE.SkinnedMesh) {
        keptSkins.push(o);
      }
    });
    if (!keptSkins.length) throw Error('PS4 suit has no skinned meshes');

    for (const s of removeShells) s.removeFromParent();

    // Cinema4D FBX nests identity wrapper bones under each structural joint; unify all 13 meshes on one structural skeleton.
    const structuralByName = new Map<string, THREE.Bone>();
    candidate.traverse((o) => {
      if (o instanceof THREE.Bone && !structuralByName.has(o.name) && o.parent?.name !== o.name) {
        structuralByName.set(o.name, o);
      }
    });
    const baseBones = keptSkins[0].skeleton.bones.map((b) => structuralByName.get(b.name) ?? b);
    const sharedSkeleton = new THREE.Skeleton(baseBones, keptSkins[0].skeleton.boneInverses);
    const primaryBones = new Set<THREE.Object3D>(baseBones);
    for (const skin of keptSkins) skin.bind(sharedSkeleton, skin.bindMatrix);

    let unusedIdx = 0;
    candidate.traverse((o) => {
      if (o instanceof THREE.Bone && !primaryBones.has(o)) {
        o.name = 'ps4_unused_' + (++unusedIdx);
      }
    });
    for (const bone of sharedSkeleton.bones) {
      if (PS4_BONE_MAP[bone.name]) bone.name = PS4_BONE_MAP[bone.name];
    }

    const rig = inspectBipedRig(candidate);
    if (!rig.complete) throw Error('PS4 suit missing rig joints: ' + rig.missing.join(', '));
    cacheImportedTargetPose(candidate);

    const materials: THREE.MeshStandardMaterial[] = [];
    const pickTexture = (meshName: string): { map: THREE.Texture; metalness: number; roughness: number; emissive?: number } => {
      if (/spider|white/i.test(meshName)) return { map: texByKey.Spider, metalness: 0.14, roughness: 0.36 };
      if (/webshooter/i.test(meshName)) return { map: texByKey.Webshooter, metalness: 0.65, roughness: 0.28 };
      if (/gauntlet/i.test(meshName)) return { map: texByKey.Gauntlet, metalness: 0.45, roughness: 0.36 };
      if (/eyeshutter/i.test(meshName)) return { map: texByKey.Eyeshutter, metalness: 0.25, roughness: 0.38 };
      if (/eye|lens/i.test(meshName)) return { map: texByKey.Eye, metalness: 0.08, roughness: 0.22, emissive: 0x1e293b };
      if (/glove/i.test(meshName)) return { map: texByKey.Gloves, metalness: 0.12, roughness: 0.45 };
      if (/shoe/i.test(meshName)) return { map: texByKey.Shoes, metalness: 0.15, roughness: 0.42 };
      if (/leg/i.test(meshName)) return { map: texByKey.Legs, metalness: 0.12, roughness: 0.44 };
      if (/head/i.test(meshName)) return { map: texByKey.Head, metalness: 0.1, roughness: 0.46 };
      return { map: texByKey.Body, metalness: 0.12, roughness: 0.44 };
    };

    let leftHandBone: THREE.Object3D | null = null;
    let rightHandBone: THREE.Object3D | null = null;
    let spineBone: THREE.Object3D | null = null;
    for (const bone of sharedSkeleton.bones) {
      if (bone.name === 'mixamorigLeftHand') leftHandBone = bone;
      if (bone.name === 'mixamorigRightHand') rightHandBone = bone;
      if (bone.name === 'mixamorigSpine2' || (!spineBone && bone.name === 'mixamorigSpine1')) spineBone = bone;
    }

    for (const o of keptSkins) {
      o.castShadow = castShadows;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const spec = pickTexture(o.name);
      const mat = new THREE.MeshStandardMaterial({
        name: o.name,
        map: spec.map,
        metalness: spec.metalness,
        roughness: spec.roughness,
        emissive: new THREE.Color(spec.emissive ?? 0x000000),
        emissiveIntensity: spec.emissive ? 0.22 : 0,
      });
      for (const old of Array.isArray(o.material) ? o.material : [o.material]) old?.dispose();
      o.material = mat;
      materials.push(mat);
    }

    const nativeClips = await sharedIronSpiderClips(candidate);
    if (!nativeClips.stand) {
      const stand = await loadFbxAsync('/models/spiderman/animations/stand.fbx');
      try {
        if (stand.animations[0]) {
          const mapped = retargetUploadedClip(stand.animations[0], stand, candidate, true);
          if (mapped) nativeClips.stand = mapped;
        }
      } finally {
        releaseUploadedModel(stand);
      }
    }
    if (!nativeClips.stand) throw Error('PS4 suit could not bind standing clip');

    const model = normalizeCharacterModel(candidate, 1.84, Math.PI);
    model.name = 'Insomniac Spider-Man PS4 · Advanced Suit';
    inheritTraversalPose(candidate, model);
    markSpiderRig(model);
    return { suitId: 'ps4_advanced', model, materials, leftHandBone, rightHandBone, spineBone, nativeClips };
  } catch (error) {
    releaseUploadedModel(candidate);
    throw error;
  }
}

export async function loadSpiderManSuitModel(
  suitId: SuitId,
  castShadows: boolean
): Promise<SpiderSuitModelBundle | null> {
  if (suitId === 'ps4_advanced') return loadPs4SuitModel(castShadows);
  const uploadedId=suitId==='brand_new_day'?'brand-new-day':suitId==='official_spider'?'spider-man-official':suitId==='friendly_neighborhood'?'friendly-neighborhood-game':suitId==='brand_new_day_mff'?'brand-new-day-mff':suitId==='spider_man_mcu'?'spider-man-mcu':null;
  if(uploadedId){
    let candidate:THREE.Group|undefined;
    try{
      const loaded=await loadDec13Model(uploadedId);
      candidate=loaded.scene;
      if(uploadedId==='spider-man-official'){
        // The supplied FBX points at a workstation path and has no bound diffuse.
        const dir='/models/dec13/spider-man-official/textures/';
        const [map,roughnessMap]=await Promise.all([loadVerifiedTexture(dir+'body.webp',true),loadVerifiedTexture(dir+'roughness.webp',false)]);
        for(const t of [map,roughnessMap])t.wrapS=t.wrapT=THREE.RepeatWrapping;
        const surface=new THREE.MeshStandardMaterial({map,roughnessMap,roughness:.85,metalness:.08});
        candidate.traverse(o=>{
          if(!(o instanceof THREE.Mesh))return;
          for(const mat of Array.isArray(o.material)?o.material:[o.material])mat.dispose();
          o.material=surface;
        });
      }
      if(uploadedId==='friendly-neighborhood-game'){
        candidate.traverse(o=>{
          if(o instanceof THREE.Mesh&&/^Lense/i.test(o.name)){
            o.material=new THREE.MeshStandardMaterial({color:0xd9e5ee,metalness:.18,roughness:.32});
          }
        });
      }
      const stats=uploadedModelStats(candidate);
      if(!stats.skins||!stats.meshes||stats.triangles>220000)throw Error('New suit exceeds mesh budget or has no skinned mesh');
      const rig=inspectBipedRig(candidate);
      if(!rig.complete)throw Error('Suit rig is missing animation joints: '+rig.missing.join(', '));
      cacheImportedTargetPose(candidate);
      // Preserve authored, same-model motion first; shared Iron Spider only fills missing slots.
      const nativeClips:Record<string,THREE.AnimationClip>={};
      const sharedClips=await sharedIronSpiderClips(candidate);
      if(!sharedClips.stand){
        // A missing legacy asset must not prevent a suit with an authored idle from loading.
        try{
          const stand=await loadFbxAsync('/models/spiderman/animations/stand.fbx');
          try{if(stand.animations[0]){const mapped=retargetUploadedClip(stand.animations[0],stand,candidate,true);if(mapped)sharedClips.stand=mapped;}}finally{releaseUploadedModel(stand);}
        }catch(error){console.warn('Legacy suit idle unavailable',error);}
      }
      const rules:[string,RegExp][]=[['stand',/^(?:.*[@_:])?(?:idle|stand)(?:_loop)?$/i],['walk',/^(?:.*[@_:])?walk(?:_forward|_loop)?$/i],['run',/^(?:.*[@_:])?run(?:_forward|_loop)?$/i],['sprint',/^(?:.*[@_:])?sprint(?:_forward|_loop)?$/i],['importedJump',/jump[_ -]?(?:start|takeoff)$/i],['importedAir',/jump[_ -]?(?:idle|loop|air)(?:_loop)?$/i],['importedLand',/jump[_ -]?land$/i],['dec13LowCrawl',/low[_ -]?crawl$/i],['importedSwingA',/web[_ -]?swing(?:ing)?(?:_loop)?$/i]];
      rules.push(
        ['punch1',/^(?:.*[@|:])?(?:atk[ _-]?01|punch[ _-]?1?|attack[ _-]?01)$/i],
        ['crossPunch',/^(?:.*[@|:])?(?:atk[ _-]?02|cross[ _-]?punch|attack[ _-]?02)$/i],
        ['hookPunch',/^(?:.*[@|:])?hook[ _-]?punch$/i],
        ['roundhouseKick',/^(?:.*[@|:])?roundhouse[ _-]?kick$/i],
        ['kick',/^(?:.*[@|:])?kick$/i],
        ['punch2',/^(?:.*[@|:])?(?:uppercut|punch[ _-]?2)$/i],
        ['importedRoll',/^(?:.*[@|:])?(?:roll|dodge|dash|evade)$/i],
        ['importedHit',/^(?:.*[@|:])?(?:hit|hit[ _-]?react|stagger)$/i],
        ['nativeWebShot',/^(?:.*[@|:])?(?:web[ _-]?(?:shot|shoot)|skill03-01)$/i],
        ['nativeWebPull',/^(?:.*[@|:])?(?:web[ _-]?pull|skill03-02)$/i],
        ['nativeFinisher',/^(?:.*[@|:])?finisher$/i],
        ['nativeAirAttack',/^(?:.*[@|:])?(?:air[ _-]?attack|aerial[ _-]?(?:attack|kick|punch))$/i],
        ['importedSwingB',/^(?:.*[@|:])?swing[ _-]?(?:alternate|right)$/i],
        ['importedSlide',/^(?:.*[@|:])?slide(?:[ _-]?loop)?$/i],
        ['importedVault',/^(?:.*[@|:])?(?:vault|ledge[ _-]?vault)$/i]
      );
      for(const [key,pattern] of rules){
        for(const source of loaded.animations.filter(clip=>pattern.test(clip.name))){
          const converted=retargetUploadedClip(source,candidate,candidate,true);
          if(!converted)continue;
          converted.name=key;nativeClips[key]=converted;break;
        }
      }
      const ownKeys=Object.keys(nativeClips);
      // A suit-specific attack must also take precedence over shared combo overrides.
      const ownCombat:Record<string,string>={nativeComboA:'crossPunch',nativeComboB:'hookPunch',nativeComboC:'roundhouseKick',nativeSkill04A:'kick',nativeSkill01A:'punch2'};
      for(const [slot,key] of Object.entries(ownCombat))if(nativeClips[key]){const alias=nativeClips[key].clone();alias.name=slot;nativeClips[slot]=alias;}
      const nativeAuthoredKeys=new Set(Object.keys(nativeClips));
      for(const [key,clip] of Object.entries(sharedClips))if(!nativeClips[key])nativeClips[key]=clip;
      if(typeof document!=='undefined')document.documentElement.dataset.dec13OwnMotion=ownKeys.join(',');
      if(!nativeClips.stand)throw Error('New suit cannot bind to its own idle, native Iron Spider or legacy full-body idle');
      const materials:THREE.MeshStandardMaterial[]=[];let leftHandBone:THREE.Object3D|null=null,rightHandBone:THREE.Object3D|null=null,spineBone:THREE.Object3D|null=null;
      candidate.traverse(o=>{if(o instanceof THREE.Bone){const k=importedBoneKey(o.name);if(k==='lefthand')leftHandBone=o;if(k==='righthand')rightHandBone=o;if(k==='spine2'||(!spineBone&&k==='spine1'))spineBone=o;}if(o instanceof THREE.Mesh){o.castShadow=castShadows;o.receiveShadow=true;o.frustumCulled=false;for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat instanceof THREE.MeshStandardMaterial){mat.emissiveIntensity=Math.min(.3,mat.emissiveIntensity);materials.push(mat);}}});
      const model=normalizeCharacterModel(candidate,1.84,Math.PI);model.name='Dec13 '+uploadedId;document.documentElement.dataset.dec13Suit=uploadedId+':ready';delete document.documentElement.dataset.dec13SuitError;document.documentElement.dataset.dec13SuitClips=Object.keys(nativeClips).join(',');
      inheritTraversalPose(candidate,model);
      markSpiderRig(model);
      return {suitId,model,materials,leftHandBone,rightHandBone,spineBone,nativeClips,nativeAuthoredKeys};
    }catch(error){if(candidate)releaseUploadedModel(candidate);document.documentElement.dataset.dec13Suit=uploadedId+':rejected';document.documentElement.dataset.dec13SuitError=String(error);console.warn('New suit not compatible; retaining existing hero',error);throw error;}
  }
  const spec = SUIT_FBX_SPECS[suitId];
  if (!spec) return null;
  if(suitId==='iron_arachnid'){try{return await loadNativeIronSpiderSuit(castShadows);}catch(error){console.warn('Keeping original Iron Spider rig',error);}}

  const [fbx, originalSurface] = await Promise.all([loadFbxAsync(spec.fbx), loadFbxAsync(spec.surface)]);
  if (!meshCount(fbx) || !meshCount(originalSurface)) throw new Error('Suit donor or surface is empty: ' + suitId);
  const model = normalizeCharacterModel(fbx, 1.84, Math.PI);
  const surface = normalizeCharacterModel(originalSurface, 1.84, Math.PI);
  const rig=inspectBipedRig(model);
  if(!rig.complete)throw new Error(suitId+' rig is missing animation joints: '+rig.missing.join(', '));
  const skinned = transferTexturedSurface(model, surface, .06);
  const [mapD, mapN, mapM, mapR] = await Promise.all([
    loadVerifiedTexture(spec.d, true),
    loadVerifiedTexture(spec.n, false),
    loadVerifiedTexture(spec.m, false),
    loadVerifiedTexture(spec.r, false),
  ]);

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
    if (obj === skinned && obj instanceof THREE.Mesh) {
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

  model.name = 'Supplied Mixamo suit: ' + suitId + ' · UV/PBR skin transfer';
  const nativeClips=await sharedIronSpiderClips(model);
  return { suitId, model, materials, leftHandBone, rightHandBone, spineBone, nativeClips };
}

export interface VehicleTemplateSet {
  templates: THREE.Group[];
  taxiTemplate: THREE.Group | null;
  policeTemplate: THREE.Group | null;
  ambulanceTemplate?: THREE.Group | null;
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

/** Dedicated getaway car, loaded once on demand from a supplied GLB. */
export async function loadPursuitVehicle():Promise<THREE.Group>{
 const {scene}=await loadGltfAsync('/models/vehicles/sport_sedan.glb');
 if(!meshCount(scene))throw Error('Getaway vehicle has no meshes');
 scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true;}});
 return normalizeVehicleMesh(scene,4.7);
}
function isMobilePerfMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer:coarse)').matches ||
    new URLSearchParams(window.location.search).get('quality') === 'low'
  );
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
        obj.frustumCulled = !(obj as THREE.SkinnedMesh).isSkinnedMesh;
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

  // 2. Load civilian Manhattan 3D vehicles (compact core set on mobile/low-quality to save RAM & bandwidth)
  const mobilePerf = isMobilePerfMode();
  const urls = [
    { url: '/models/vehicles/retro_car.glb', len: 4.5 },
    { url: '/models/vehicles/sport_sedan.glb', len: 4.7 },
    { url: '/models/vehicles/muscle_coupe.glb', len: 4.75 },
    { url: '/models/vehicles/luxury_suv.glb', len: 5.05 },
    ...(mobilePerf
      ? []
      : [
          { url: '/models/vehicles/boxy-off-roader.glb', len: 4.85 },
          { url: '/models/vehicles/electric-fastback.glb', len: 4.65 },
          { url: '/models/vehicles/executive-sedan.glb', len: 4.95 },
          { url: '/models/vehicles/hot-hatchback.glb', len: 4.1 },
          { url: '/models/vehicles/grand-tourer.glb', len: 4.9 },
          { url: '/models/vehicles/luxury-limousine.glb', len: 6.0 },
        ]),
  ];

  for (let i = 0; i < urls.length; i++) {
    try {
      const { scene } = await loadGltfAsync(urls[i].url);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = castShadows;
          obj.receiveShadow = true;
          obj.frustumCulled = !(obj as THREE.SkinnedMesh).isSkinnedMesh;
        }
      });
      const norm = normalizeVehicleMesh(scene, urls[i].len);
      templates.push(norm);

    } catch {
      // Non-fatal fallback
    }
  }
  let ambulanceTemplate:THREE.Group|null=null;
  const emergencyIds = mobilePerf ? ['police-cruiser'] : ['police-cruiser', 'ambulance'];
  for(const id of emergencyIds){try{const {scene}=id==='police-cruiser'?await loadGltfAsync('/models/runtime/police-cruiser.glb'):await loadDec13Model(id);const stats=uploadedModelStats(scene);if(!stats.meshes||stats.triangles>180000){releaseUploadedModel(scene);continue;}scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=false;o.receiveShadow=true;}});const model=normalizeVehicleMesh(scene,id==='ambulance'?5.7:4.95);model.name='Dec13 '+id;templates.push(model);if(id==='police-cruiser')policeTemplate=model;else ambulanceTemplate=model;}catch(error){console.warn('New vehicle unavailable:',id,error);}}
  return { templates, taxiTemplate, policeTemplate, ambulanceTemplate };
}

export interface NpcTemplateItem {
  kind: 'police' | 'citizen';
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  walkClip?: THREE.AnimationClip;
  idleClip?: THREE.AnimationClip;
  runClip?: THREE.AnimationClip;
  hitClip?: THREE.AnimationClip;
  socialClip?: THREE.AnimationClip;
}

// Street placement owns translation. Native clips keep their authored limb and
// pelvis motion, but root motion cannot override the normalized model transform.
function inPlaceNpcClip(source:THREE.AnimationClip,scene:THREE.Group):THREE.AnimationClip{
  const clip=source.clone();
  clip.tracks=clip.tracks.filter(track=>{
    const dot=track.name.lastIndexOf('.'),name=track.name.slice(0,dot),property=track.name.slice(dot+1);
    const node=scene.getObjectByName(name)??scene.getObjectByProperty('uuid',name);
    if(node===scene||name===''||name===scene.name)return false;
    if(property!=='position'||!node||track.getValueSize()!==3)return true;
    const key=importedBoneKey(node.name);
    if(key!=='hips'&&key!=='root'&&key!=='rootjoint'&&!(!(node instanceof THREE.Bone)&&/armature|root/i.test(node.name)))return true;
    // FBX-converted rigs may have a rotated parent. Project pelvis displacement
    // onto the true world-up direction expressed in parent-local coordinates.
    const up=new THREE.Vector3(0,1,0);
    if(node.parent)up.applyQuaternion(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    const anchor=new THREE.Vector3().fromArray(track.values),sample=new THREE.Vector3();
    for(let i=0;i<track.values.length;i+=3){
      const height=key==='hips'?sample.fromArray(track.values,i).sub(anchor).dot(up):0;
      sample.copy(anchor).addScaledVector(up,height).toArray(track.values,i);
    }
    return true;
  });
  return clip;
}
const validNpcMotion=(c:THREE.AnimationClip)=>Number.isFinite(c.duration)&&c.duration>0&&c.tracks.some(t=>t.name.endsWith('.quaternion')&&t.times.length>1);
const forwardNpcWalk=(c:THREE.AnimationClip)=>validNpcMotion(c)&&/walk/i.test(c.name)&&!/back|strafe|left|right|turn|start|stop|end|transition/i.test(c.name);
const idleNpcMotion=(c:THREE.AnimationClip)=>validNpcMotion(c)&&/idle|stand/i.test(c.name)&&!/fight|combat|aim|death|hit|start|end|transition/i.test(c.name);
export async function loadNpcTemplates(castShadows: boolean): Promise<NpcTemplateItem[]> {
  const mobilePerf = isMobilePerfMode();
  const specs: { kind: 'police' | 'citizen'; url: string; upload?:string }[] = [
    { kind: 'police', url: '/models/npcs/police_officer.glb' },
    { kind: 'citizen', url: '/models/npcs/citizen_1.glb' },
    { kind: 'citizen', url: '/models/npcs/citizen_2.glb' },
    { kind: 'citizen', url: '/models/npcs/fire-captain.glb' },
    ...(mobilePerf
      ? []
      : DEC13_MODELS.filter(x=>x.status==='staged'&&(x.role==='citizen'||x.role==='police')&&['business-man','female-officer','talking-man'].includes(x.id)).map(x=>({kind:x.role as 'citizen'|'police',url:'/models/runtime/'+x.id+'.glb',upload:x.id}))),
  ];
  const out: NpcTemplateItem[] = [];
  const reports:{id:string;status:string;triangles?:number}[]=[];
  for (const s of specs) {
    try {
      const { scene, animations } = await loadGltfAsync(s.url);
      const stats=uploadedModelStats(scene);
      if(s.upload&&(!stats.skins||stats.triangles>65000||!stats.meshes)){reports.push({id:s.upload,status:stats.skins?'geometry-budget':'unrigged',triangles:stats.triangles});releaseUploadedModel(scene);continue;}
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if(s.upload)for(const material of Array.isArray(obj.material)?obj.material:[obj.material]){
            if(material instanceof THREE.MeshStandardMaterial){
              material.metalness=Math.min(material.metalness,.05);
              material.roughness=Math.max(material.roughness,.72);
            }
          }
          obj.castShadow = castShadows;
          obj.receiveShadow = true;
          obj.frustumCulled = !(obj as THREE.SkinnedMesh).isSkinnedMesh;
        }
      });
      const group=normalizeCharacterModel(scene,1.78,0);
      const actions=civilianMotion(group);
      const clips=animations.map(c=>inPlaceNpcClip(c,scene));
      actions.walkClip=clips.find(forwardNpcWalk)??actions.walkClip;
      actions.idleClip=clips.find(idleNpcMotion)??actions.idleClip;
      actions.runClip=clips.find(c=>validNpcMotion(c)&&/^(run|sprint|jog)$/i.test(c.name))??actions.runClip;
      reports.push({id:s.upload??s.url,status:'animated',triangles:stats.triangles});
      out.push({kind:s.kind,group,clips,...actions});
    } catch(error) {
      if(s.upload)reports.push({id:s.upload,status:'load-error'});
    }
  }
  document.documentElement.dataset.nycDec13NpcReport=JSON.stringify(reports);
  return out;
}



/** Load a supplied citizen for real rescue/escort actors, rather than colored capsules. */
export async function loadMissionCivilian(castShadows:boolean):Promise<NpcTemplateItem>{
 const {scene,animations}=await loadGltfAsync('/models/npcs/citizen_1.glb');
 if(!meshCount(scene))throw Error('Mission citizen mesh is empty');
 scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=castShadows;o.receiveShadow=true;o.frustumCulled=!(o instanceof THREE.SkinnedMesh);}});
 const group=normalizeCharacterModel(scene,1.78,0);
 return {kind:'citizen',group,clips:animations,...civilianMotion(group)};
}

// CC0 Warehouse Essentials: exact supplied GLBs, normalized only for world scale.
export async function loadWarehouseProp(name: string, height: number): Promise<THREE.Group> {
  const {scene} = await loadGltfAsync('/models/vendor/warehouse/'+name+'.glb');
  if(!meshCount(scene))throw new Error('Empty warehouse GLB '+name);
  const bounds=new THREE.Box3().setFromObject(scene);
  const size=bounds.getSize(new THREE.Vector3());
  if(size.y<=0||!Number.isFinite(size.y))throw new Error('Invalid warehouse prop bounds '+name);
  const holder=new THREE.Group();
  const scale=height/size.y;
  const center=bounds.getCenter(new THREE.Vector3());
  scene.scale.setScalar(scale);scene.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
  scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=false;o.receiveShadow=true;}});
  holder.add(scene);holder.name=name;return holder;
}

// Same-character donors for tactical/quilted. Brawler has no matching rig in the source tree; use a guarded humanoid transfer.
export async function loadMeshyEnemyTemplate(kind:'tactical'|'quilted'|'brawler'|'punisher'|'abomination'|'magneto'|'darkseid',castShadows:boolean):Promise<EnemyTemplateAsset>{
  if(kind==='punisher'||kind==='abomination'||kind==='magneto'||kind==='darkseid'){const bundle=await loadDec13OpponentBundle(kind,castShadows);return {template:bundle.model,clips:bundle.clips,cloneInstance:()=>{const group=SkeletonUtils.clone(bundle.model) as THREE.Group;const materials:THREE.MeshStandardMaterial[]=[];group.traverse(o=>{if(o instanceof THREE.Mesh){const clone=(mat:THREE.Material)=>{const next=mat.clone();if(next instanceof THREE.MeshStandardMaterial)materials.push(next);return next;};o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);}});return {group,materials};}};}
  const base='/models/enemies/'+kind+'/';
  const donorPath=kind==='brawler'?'/models/enemies/tactical/rig.fbx':base+'rig.fbx';
  const [donor,surface]=await Promise.all([loadFbxAsync(donorPath),loadFbxAsync(base+'surface.fbx')]);
  if(!meshCount(donor)||!meshCount(surface))throw new Error(kind+' missing donor/surface mesh');
  const height=kind==='brawler'?2.38:kind==='tactical'?1.84:1.9;
  const template=normalizeCharacterModel(donor,height,Math.PI);
  const uvSurface=normalizeCharacterModel(surface,height,Math.PI);
  const skin=transferTexturedSurface(template,uvSurface,kind==='brawler'?.30:undefined);
  const [map,normalMap,metalnessMap,roughnessMap]=await Promise.all([
    loadVerifiedTexture(base+'d.png',true),loadVerifiedTexture(base+'n.png',false),
    loadVerifiedTexture(base+'m.png',false),loadVerifiedTexture(base+'r.png',false)
  ]);
  const params:THREE.MeshStandardMaterialParameters={map,normalMap,metalnessMap,roughnessMap,metalness:.55,roughness:.85};
  skin.material=new THREE.MeshStandardMaterial(params);skin.castShadow=castShadows;skin.receiveShadow=true;
  skin.frustumCulled=false;
  const normalize=(name:string)=>name.split(':').pop()!.replace(/^mixamorig\d*/i,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
  const bones=new Map<string,string>();
  template.traverse(o=>{if((o as THREE.Bone).isBone)bones.set(normalize(o.name),o.name);});
  const clips:Record<string,THREE.AnimationClip>={};
  for(const key of ['idle','aim','walk','run','strafe','ko']){
    const brawlerClips:Record<string,string>={idle:'/models/spiderman/animations/fightIdle.fbx',aim:'/models/spiderman/animations/crossPunch.fbx',walk:'/models/enemies/tactical/animations/walk.fbx',run:'/models/spiderman/animations/run.fbx',strafe:'/models/spiderman/animations/starfeRight.fbx',ko:'/models/enemies/tactical/animations/ko.fbx'};
    const anim=await loadFbxAsync(kind==='brawler'?brawlerClips[key]:base+'animations/'+key+'.fbx');
    const source=anim.animations[0];if(!source)continue;
    const tracks:THREE.KeyframeTrack[]=[];
    for(const track of source.tracks){
      if(!track.name.endsWith('.quaternion'))continue;
      const bone=bones.get(normalize(track.name.slice(0,-'.quaternion'.length)));
      if(!bone)continue;const mapped=track.clone();mapped.name=bone+'.quaternion';tracks.push(mapped);
    }
    if(tracks.length>=8)clips[key]=new THREE.AnimationClip(key,source.duration,tracks);
  }
  await addPolishClips(template,clips,kind==='brawler'?{hit:'hit',melee:'melee'}:{cover:'cover',coverWalk:'coverWalk',hit:'hit',melee:'melee'});
  if(!clips.idle||!clips.walk||!clips.aim)throw new Error(kind+' incomplete animation binding');
  return {template,clips,cloneInstance:()=>{
    const group=SkeletonUtils.clone(template) as THREE.Group;
    const materials:THREE.MeshStandardMaterial[]=[];
    group.traverse(o=>{if(o instanceof THREE.Mesh&&o.visible&&o.geometry.getAttribute('skinWeight')){
      const material=new THREE.MeshStandardMaterial(params);o.material=material;materials.push(material);
      o.castShadow=castShadows;o.receiveShadow=true;o.frustumCulled=false;
    }});
    return {group,materials};
  }};
}

/** Exact Blender-exported modular kit. Keep original transforms and materials for future level assembly. */
export async function loadSewerKit(castShadows=true):Promise<THREE.Group>{
  const {scene}=await loadGltfAsync('/models/environments/sewer.glb');
  if(meshCount(scene)<53)throw Error('Supplied sewer kit is incomplete');
  scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=castShadows;o.receiveShadow=true;}});
  scene.name='Supplied modular sewer kit';
  return scene;
}

/** Exact supplied Meshy character assets. Preserve the original UV surfaces and PBR maps. */
export async function loadSideBossModel(kind:'shocker'|'lizard',castShadows:boolean):Promise<BossModelBundle>{
 if(kind==='shocker'){
  const asset=await loadMeshyEnemyTemplate('quilted',castShadows);
  const {group:model,materials}=asset.cloneInstance(0xffffff);
  model.scale.setScalar(2.12/1.9);
  const clips={...asset.clips};
  // Additional authored spell motions are retargeted onto the same Mixamo skeleton.
  await bindBossMotion(model,clips,{burst:'/models/bosses/shocker/burst.fbx',volley:'/models/bosses/shocker/volley.fbx',hit:'/models/bosses/shocker/hit.fbx'});
  return {model,mixer:new THREE.AnimationMixer(model),clips,materials};
 }
 const base='/models/bosses/lizard/';
 const [surface,map,normalMap,metalnessMap,roughnessMap]=await Promise.all([
  loadFbxAsync(base+'surface.fbx'),loadVerifiedTexture(base+'d.png',true),loadVerifiedTexture(base+'n.png',false),loadVerifiedTexture(base+'m.png',false),loadVerifiedTexture(base+'r.png',false)
 ]);
 if(!meshCount(surface))throw Error('Verdant Tyrant textured surface has no mesh');
 const model=normalizeCharacterModel(surface,2.95,Math.PI);
 const params:THREE.MeshStandardMaterialParameters={map,normalMap,metalnessMap,roughnessMap,metalness:.12,roughness:.85};
 const materials:THREE.MeshStandardMaterial[]=[];
 const paint=(mesh:THREE.Mesh)=>{const m=new THREE.MeshStandardMaterial(params);mesh.material=m;mesh.castShadow=castShadows;mesh.receiveShadow=true;mesh.frustumCulled=false;materials.push(m);};
 let target=model;
 const hasSkin=(root:THREE.Object3D)=>{let found=false;root.traverse(o=>{if(o instanceof THREE.SkinnedMesh&&o.geometry.getAttribute('skinWeight'))found=true;});return found;};
 if(!hasSkin(model)){
  try{
   const source=await loadFbxAsync(base+'source.fbx');
   if(hasSkin(source)){
    const donor=normalizeCharacterModel(source,2.95,Math.PI);
    const skin=transferTexturedSurface(donor,model,.22);paint(skin);target=donor;
   }
  }catch(err){console.warn('Verdant Tyrant same-character skin transfer unavailable:',err);}
 }
 if(target===model)model.traverse(o=>{if(o instanceof THREE.Mesh&&o.geometry.getAttribute('uv'))paint(o);});
 if(!materials.length)throw Error('Verdant Tyrant has no UV-mapped renderable surface');
 const clips:Record<string,THREE.AnimationClip>={};
 if(hasSkin(target)){
  await bindBossMotion(target,clips,{
   idle:'/models/spiderman/animations/fightIdle.fbx',run:'/models/spiderman/animations/run.fbx',
   walk:'/models/enemies/tactical/animations/walk.fbx',claw:'/models/spiderman/animations/hookPunch.fbx',
   leap:'/models/bosses/lizard/leap.fbx',hit:'/models/bosses/shocker/hit.fbx',ko:'/models/enemies/tactical/animations/ko.fbx'
  });
 }
 if(typeof document!=='undefined')document.documentElement.dataset.lizardRig=Object.keys(clips).length?'retargeted-'+Object.keys(clips).length:'unrigged-supplied-surface';
 return {model:target,mixer:Object.keys(clips).length?new THREE.AnimationMixer(target):null,clips,materials};
}
async function bindBossMotion(model:THREE.Group,clips:Record<string,THREE.AnimationClip>,sources:Record<string,string>):Promise<void>{
 const normalize=(name:string)=>name.split(':').pop()!.replace(/^mixamorig\d*/i,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
 const bones=new Map<string,string>();model.traverse(o=>{if((o as THREE.Bone).isBone)bones.set(normalize(o.name),o.name);});
 if(!bones.size)return;
 await Promise.all(Object.entries(sources).map(async ([key,url])=>{
  try{
   const animation=await loadFbxAsync(url),source=animation.animations[0];
   if(!source)return;
   const tracks:THREE.KeyframeTrack[]=[];
   for(const track of source.tracks){if(!track.name.endsWith('.quaternion'))continue;
    const bone=bones.get(normalize(track.name.slice(0,-'.quaternion'.length)));if(!bone)continue;
    const copy=track.clone();copy.name=bone+'.quaternion';tracks.push(copy);
   }
   if(tracks.length>=8)clips[key]=new THREE.AnimationClip(key,source.duration,tracks);
  }catch(error){console.warn('Boss animation unavailable',key,error);}
 }));
}
