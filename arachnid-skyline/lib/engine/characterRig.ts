import * as THREE from 'three';
import { seamlessTraversalClip } from './traversalLoop';
import { cacheImportedTargetPose, importedBoneKey } from './uploadedTraversal';
import { HeavyMotionDriver } from './heavyHeroPlayback';
import { heavyHeroMotion } from '../game/heavyHeroMotion';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AnimationState, PlayableHeroId, PlayerState, SuitId } from '../game/types';
import type { ProceduralTextureSet } from './textures';
import { getSuitMeta } from '../game/gadgetsAndStory';
import { clamp, damp } from '../game/math';
import { attackClipProgress } from '../game/presentation';
import { directionalGaitWeights, GAIT_SPEEDS, DIRECTIONAL_SPEEDS, SWING_RELEASE_SECONDS, swingCadence, JUMP_TAKEOFF_SECONDS, landingSeconds, traversalPhase, swingLoopKey, swingIntroSeconds, FULL_GROUND_JUMP, GROUND_JUMP_SOURCE, groundJumpSample, type GaitKey } from '../game/spiderGait';
import { reportAsset } from './assetStatus';
import {
  loadHulkHeroModel,
  loadHulkbusterHeroModel,
  loadIronManArmorModel, releaseUploadedModel,
  loadSpiderManAssets,
  loadSpiderManSuitModel,
  retargetClipToRig,
  shouldUseSharedSpiderClip,
  meshCount,
  type BossModelBundle,
  type SpiderManAssetBundle,
  type SpiderSuitModelBundle,
} from './modelLoader';

// A rig-local skeletal crawl cycle for the supplied Mixamo-style humanoids.
 // Compute rotations from each rig's bind-pose bone directions, rather than copying a
 // normal running clip onto a vertical surface. Missing rigs retain the authored fallback.
function createWallCrawlClip(model:THREE.Object3D):THREE.AnimationClip|null {
  model.updateMatrixWorld(true);
  const bones=new Map<string,THREE.Bone>();
  model.traverse(o=>{const add=(b:THREE.Object3D)=>{if((b as THREE.Bone).isBone)bones.set(importedBoneKey(b.name),b as THREE.Bone);};add(o);if(o instanceof THREE.SkinnedMesh)o.skeleton.bones.forEach(add);});
  const times=[0,.25,.5,.75,1];
  const tracks:THREE.KeyframeTrack[]=[];
  const orientation=model.getWorldQuaternion(new THREE.Quaternion());
  for(const side of ['left','right'] as const){
    const arm=bones.get(side+'arm'),forearm=bones.get(side+'forearm'),hand=bones.get(side+'hand');
    const thigh=bones.get(side+'upleg'),shin=bones.get(side+'leg'),foot=bones.get(side+'foot');
    const sideSign=side==='left'?1:-1;
    const bind=(bone:THREE.Bone|undefined,child:THREE.Bone|undefined,kind:string)=>{
      if(!bone||!child||!bone.parent)return;
      const parentQ=bone.parent.getWorldQuaternion(new THREE.Quaternion());
      const inv=parentQ.clone().invert();
      const from=child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
      if(from.lengthSq()<.01)return;
      const values:number[]=[];
      for(const t of times){
        const wave=Math.sin(t*Math.PI*2+(side==='right'?Math.PI:0));
        const spread=Math.sign(from.clone().applyQuaternion(orientation.clone().invert()).x)||sideSign;
        const target=kind==='arm'?new THREE.Vector3(spread*.6,.55+wave*.26,-.65):
          kind==='forearm'?new THREE.Vector3(spread*.1,.85,-.5-wave*.12):
          kind==='thigh'?new THREE.Vector3(spread*.38,-.65+wave*.22,-.68):
          new THREE.Vector3(spread*.05,-.85,.35-wave*.2);
        target.normalize().applyQuaternion(orientation);
        const delta=new THREE.Quaternion().setFromUnitVectors(from,target);
        const q=inv.clone().multiply(delta).multiply(parentQ).multiply(bone.quaternion).normalize();
        values.push(q.x,q.y,q.z,q.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
    };
    bind(arm,forearm,'arm');bind(forearm,hand,'forearm');
    bind(thigh,shin,'thigh');bind(shin,foot,'shin');
  }
  return tracks.length===8?new THREE.AnimationClip('wallCrawl',1,tracks):null;
}
// Two-bone surface contact correction after the crawl mixer. The authored cycle
// supplies the limb rhythm; world-space stance targets prevent planted limbs
// from sliding as the physics capsule moves along a facade.
type CrawlChain={upper:THREE.Bone;lower:THREE.Bone;tip:THREE.Bone;offset:number;clearance:number;anchor:THREE.Vector3|null};
type CrawlContacts={chains:CrawlChain[];building:string;normal:THREE.Vector3};
const crawlContacts=new WeakMap<THREE.Object3D,CrawlContacts>();
function contactRig(model:THREE.Object3D):CrawlContacts{
  const cached=crawlContacts.get(model);if(cached)return cached;
  const bones=new Map<string,THREE.Bone>();
  model.traverse(o=>{const add=(b:THREE.Object3D)=>{if((b as THREE.Bone).isBone)bones.set(importedBoneKey(b.name),b as THREE.Bone);};add(o);if(o instanceof THREE.SkinnedMesh)o.skeleton.bones.forEach(add);});
  const chains:CrawlChain[]=[];
  for(const side of ['left','right'] as const){
    for(const [u,l,t,off,clearance] of [['arm','forearm','hand',0,.045],['upleg','leg','foot',.5,.105]] as const){
      const upper=bones.get(side+u),lower=bones.get(side+l),tip=bones.get(side+t);
      if(upper&&lower&&tip)chains.push({upper,lower,tip,offset:(off+(side==='right'?.5:0))%1,clearance,anchor:null});
    }
  }
  const state={chains,building:'',normal:new THREE.Vector3()};crawlContacts.set(model,state);return state;
}
function turnBoneToward(bone:THREE.Bone,child:THREE.Bone,target:THREE.Vector3){
  if(!bone.parent)return;
  const p=bone.getWorldPosition(new THREE.Vector3()),from=child.getWorldPosition(new THREE.Vector3()).sub(p),to=target.clone().sub(p);
  if(from.lengthSq()<1e-8||to.lengthSq()<1e-8)return;
  const delta=new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
  const world=bone.getWorldQuaternion(new THREE.Quaternion()),parent=bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(delta).multiply(world)).normalize();
  bone.updateWorldMatrix(true,false);
}
function solveContact(chain:CrawlChain,target:THREE.Vector3,normal:THREE.Vector3){
  const a=chain.upper.getWorldPosition(new THREE.Vector3()),b=chain.lower.getWorldPosition(new THREE.Vector3()),c=chain.tip.getWorldPosition(new THREE.Vector3());
  const l1=a.distanceTo(b),l2=b.distanceTo(c),dir=target.clone().sub(a);
  if(l1<.015||l2<.015||dir.lengthSq()<1e-8)return;
  const distance=clamp(dir.length(),Math.abs(l1-l2)+.002,(l1+l2)*.985);
  dir.normalize();
  // Bend away from the wall using the current joint's bend plane, with an
  // outward normal fallback when the original chain is straight.
  const bend=b.clone().sub(a);bend.addScaledVector(dir,-bend.dot(dir));
  if(bend.lengthSq()<1e-5)bend.copy(normal).addScaledVector(dir,-normal.dot(dir));
  if(bend.lengthSq()<1e-5)return;
  bend.normalize();
  const along=(l1*l1-l2*l2+distance*distance)/(2*distance),height=Math.sqrt(Math.max(0,l1*l1-along*along));
  const mid=a.clone().addScaledVector(dir,along).addScaledVector(bend,height);
  const end=a.clone().addScaledVector(dir,distance);
  turnBoneToward(chain.upper,chain.lower,mid);turnBoneToward(chain.lower,chain.tip,end);
}
function applyCrawlContacts(model:THREE.Object3D,player:PlayerState,phase:number){
  const state=contactRig(model);
  if(state.chains.length!==4)return;
  const normal=new THREE.Vector3(player.wall.normal.x,0,player.wall.normal.z).normalize();
  if(normal.lengthSq()<.5)return;
  if(state.building!==player.wall.buildingId||state.normal.dot(normal)<.96){state.chains.forEach(c=>c.anchor=null);state.building=player.wall.buildingId;state.normal.copy(normal);}
  const plane=new THREE.Vector3(player.position.x,player.position.y,player.position.z).addScaledVector(normal,-player.radius);
  const moving=Math.hypot(player.velocity.x,player.velocity.y,player.velocity.z)>.12;
  model.updateWorldMatrix(true,false);
  for(const chain of state.chains){
    const cycle=((phase+chain.offset)%1+1)%1,planted=!moving||cycle<.62;
    const tip=chain.tip.getWorldPosition(new THREE.Vector3()),base=chain.upper.getWorldPosition(new THREE.Vector3());
    const reach=base.distanceTo(chain.lower.getWorldPosition(new THREE.Vector3()))+chain.lower.getWorldPosition(new THREE.Vector3()).distanceTo(tip);
    const projected=tip.clone().addScaledVector(normal,chain.clearance-tip.clone().sub(plane).dot(normal));
    if(planted){
      if(!chain.anchor||chain.anchor.distanceTo(base)>reach*.97)chain.anchor=projected;
      // Keep the lock on the current facade plane even at slight polygon seams.
      chain.anchor.addScaledVector(normal,chain.clearance-chain.anchor.clone().sub(plane).dot(normal));
    }else chain.anchor=null;
    const target=chain.anchor??projected.addScaledVector(normal,.16*Math.sin(Math.PI*(cycle-.62)/.38));
    solveContact(chain,target,normal);
  }
}
function resetCrawlContacts(model:THREE.Object3D){const state=crawlContacts.get(model);if(state){state.building='';state.chains.forEach(c=>c.anchor=null);}}

// Limited post-mixer contact correction on the current physics ground plane.
type GroundLock={anchor:THREE.Vector3|null;weight:number};
const groundLocks=new WeakMap<THREE.Object3D,Map<THREE.Bone,GroundLock>>();
const footRestClearance=new WeakMap<THREE.Object3D,Map<THREE.Bone,number>>();
const upVector=new THREE.Vector3(0,1,0);
function blendContact(chain:CrawlChain,target:THREE.Vector3,normal:THREE.Vector3,weight:number){
  const a=chain.upper.quaternion.clone(),b=chain.lower.quaternion.clone();
  solveContact(chain,target,normal);
  chain.upper.quaternion.copy(a.slerp(chain.upper.quaternion,weight));
  chain.lower.quaternion.copy(b.slerp(chain.lower.quaternion,weight));
  chain.upper.updateWorldMatrix(true,false);
}
// Normalizing a bind pose does not put the animated shoe soles on the
// pavement. Measure the rendered skin once in steady idle, in world units.
const soleOffsets=new WeakMap<THREE.Object3D,number>();
function measureSoles(model:THREE.Object3D,ground:number){
  model.updateWorldMatrix(true,true);
  const point=new THREE.Vector3();
  let lowest=Infinity;
  model.traverseVisible(o=>{
    if(!(o instanceof THREE.SkinnedMesh))return;
    const count=o.geometry.attributes.position.count;
    const step=Math.max(1,Math.floor(count/4096));
    for(let i=0;i<count;i+=step){
      o.getVertexPosition(i,point).applyMatrix4(o.matrixWorld);
      lowest=Math.min(lowest,point.y);
    }
  });
  const gap=lowest-ground;
  return Number.isFinite(gap)&&Math.abs(gap)<.14?clamp(.003-gap,-.10,.10):0;
}
function applyGroundContacts(model:THREE.Object3D,player:PlayerState,dt:number){
  const moving=['walk','run','sprint'].includes(player.animState);
  if(!player.grounded||player.wall.active||player.attackState.active||Math.abs(player.position.y-player.groundY)>.18){groundLocks.delete(model);return;}
  model.updateWorldMatrix(true,false);
  const legs=contactRig(model).chains.filter(c=>c.clearance>.08);
  document.documentElement.dataset.heroGroundChains=String(legs.length);
  let calibration=footRestClearance.get(model);if(!calibration){calibration=new Map();footRestClearance.set(model,calibration);}
  if(player.animState==='idle'){
    // The actual ankle pivot can be higher than the shoe sole; calibrate in a
    // stable idle pose, never from an airborne or attacking frame.
    for(const chain of legs){const y=chain.tip.getWorldPosition(new THREE.Vector3()).y-player.groundY;
      if(y>=0&&y<.35)calibration.set(chain.tip,y);}
    groundLocks.delete(model);return;
  }
  if(!moving){groundLocks.delete(model);return;}
  let state=groundLocks.get(model);if(!state){state=new Map();groundLocks.set(model,state);}
  for(const chain of legs){
    let lock=state.get(chain.tip);if(!lock){lock={anchor:null,weight:0};state.set(chain.tip,lock);}
    const tip=chain.tip.getWorldPosition(new THREE.Vector3()),base=chain.upper.getWorldPosition(new THREE.Vector3()),mid=chain.lower.getWorldPosition(new THREE.Vector3());
    const reach=base.distanceTo(mid)+mid.distanceTo(tip);
    const y=player.groundY+(calibration.get(chain.tip)??chain.clearance);
    const low=tip.y-y<(lock.anchor ? .16 : .11)&&tip.y-y>-.35;
    if(lock.anchor&&(lock.anchor.distanceTo(base)>reach*.98||Math.hypot(lock.anchor.x-tip.x,lock.anchor.z-tip.z)>.40||Math.abs(lock.anchor.y-y)>.15))lock.anchor=null;
    if(!low)lock.anchor=null;
    else if(!lock.anchor&&Math.abs(tip.y-y)<.30)lock.anchor=new THREE.Vector3(tip.x,y,tip.z);
    lock.weight=damp(lock.weight,lock.anchor?1:0,22,dt);
    if(lock.anchor&&lock.weight>.01)blendContact(chain,lock.anchor,upVector,lock.weight*.9);
  }
}
// Three can skip writing identical samples. Restore the pre-IK pose before
// each mixer evaluation so a held frame never accumulates contact corrections.
const contactPose=new WeakMap<THREE.Object3D,Map<THREE.Bone,THREE.Quaternion>>();
function restoreContactPose(model:THREE.Object3D){
  contactPose.get(model)?.forEach((q,bone)=>bone.quaternion.copy(q));
}
function saveContactPose(model:THREE.Object3D){
  let pose=contactPose.get(model);
  if(!pose){
    pose=new Map();
    for(const chain of contactRig(model).chains){
      pose.set(chain.upper,new THREE.Quaternion());
      pose.set(chain.lower,new THREE.Quaternion());
    }
    contactPose.set(model,pose);
  }
  pose.forEach((q,bone)=>q.copy(bone.quaternion));
}

// Timings measured on the supplied 30 fps FBXs. Other suit-specific clips
// retain their own clocks. Both 73-frame donors include a dismount after
// the overhead section. Ease through the loaded section in both directions.
function swingSample(key:string,duration:number,phase:number){
  if(key==='swingStart'&&Math.abs(duration-61/30)<.005)return phase*.46;
  if(key==='swingEnd'&&Math.abs(duration-56/30)<.005)return .16+phase*.38;
  return phase*duration;
}
function loadedSwingTime(cycles:number){
  return .42*(1-Math.cos(2*Math.PI*cycles));
}

const swingGrip=new WeakMap<THREE.Object3D,{hand:string;direction:THREE.Vector3;weight:number}>();
function applySwingHandContact(model:THREE.Object3D,player:PlayerState){
  const attached=player.swing.active&&(player.animState==='swing_left'||player.animState==='swing_right');
  const saved=swingGrip.get(model);
  if(player.attackState.active||player.hitReactTimer>0||(!attached&&(player.animState!=='swing_release'||!saved||player.animTime>=.14))){
    swingGrip.delete(model);return;
  }
  const handKey=attached?player.swing.hand:saved?.hand;
  const arm=contactRig(model).chains.find(c=>c.clearance<.08&&importedBoneKey(c.tip.name)===handKey+'hand');
  if(!arm)return;
  model.updateWorldMatrix(true,false);
  const shoulder=arm.upper.getWorldPosition(new THREE.Vector3()),elbow=arm.lower.getWorldPosition(new THREE.Vector3()),hand=arm.tip.getWorldPosition(new THREE.Vector3());
  const grip=saved??{hand:player.swing.hand,direction:new THREE.Vector3(),weight:0};
  if(attached){
    grip.hand=player.swing.hand;
    const anchor=player.swing.anchor;
    grip.direction.set(anchor.x,anchor.y,anchor.z).sub(shoulder);
    grip.weight=.32*THREE.MathUtils.smoothstep(player.swing.swingTime,.04,.26);
    swingGrip.set(model,grip);
  }
  const dir=grip.direction;
  if(dir.lengthSq()<.01)return;
  const reach=shoulder.distanceTo(elbow)+elbow.distanceTo(hand);
  const goal=shoulder.clone().addScaledVector(dir.normalize(),reach*.88);
  // Guide the wrist toward the web direction rather than stretching to the remote anchor.
  goal.lerp(hand,.28);
  // Preserve the authored hanging pose and use a restrained wrist correction.
  blendContact(arm,goal,upVector,grip.weight*(attached?1:1-THREE.MathUtils.smoothstep(player.animTime,0,.14)));
}

export interface HeroRig {
  root: THREE.Group;
  contactShadow: THREE.Mesh;
  leftWristMarker: THREE.Object3D;
  rightWristMarker: THREE.Object3D;
  setArmor: (armor:'mark7'|'buster') => void;
  setHero: (heroId: PlayableHeroId) => void;
  setSuit: (suitId: SuitId) => void;
  triggerWebGesture: (kind:'shot'|'pull') => void;
  loadCustomModel: (url: string, name: string) => Promise<void>;
  clearCustomModel: () => void;
  getCustomModelName: () => string | null;
  update: (player: PlayerState, dt: number, elapsed: number, suitPowerActive?: boolean) => void;
  getWristWorldPosition: (hand: 'left' | 'right', target: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

/**
 * Builds Scarlet Weaver — a high-detail sculpted 32+ part composite 3D superhero rig
 * with beveled chest/abdominal plates, 8-legged metallic arachnid chest & back emblem,
 * expressive shutter eye lenses, wrist web-shooters, 4 articulated Iron-Arachnid mechanical
 * golden spider-arms, live 4-Suit switcher, and optional GLTF/GLB custom model import!
 */
export function createHeroRig(textures: ProceduralTextureSet, castShadows: boolean): HeroRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Container for procedural fallback rig vs real 3D Spider-Man FBX vs user-imported .glb
  const proceduralRoot = new THREE.Group();
  bodyPivot.add(proceduralRoot);

  let activeHeroId: PlayableHeroId = 'spiderman';
  let spiderAsset: SpiderManAssetBundle | null = null;
  let spiderMixer: THREE.AnimationMixer | null = null;
  const spiderActions: Record<string, THREE.AnimationAction> = {};
  let currentClipKey = '';
  let activeSuitId: SuitId = 'advanced_scarlet';
  let disposed = false;

  // Real Mixamo-rigged 3D Spider-Man suit FBXs (Advanced Suit, Iron Spider, Symbiote Black Suit)
  interface LoadedSuitRig {
    bundle: SpiderSuitModelBundle;
    mixer: THREE.AnimationMixer;
    actions: Record<string, THREE.AnimationAction>;
    currentClip: string;
  }
  const suitRigs: Partial<Record<SuitId, LoadedSuitRig>> = {};
  const suitLoading: Partial<Record<SuitId, boolean>> = {};

  // Playable Hulk (Marvel Rivals 3D animated GLB) & Hulkbuster Mark 44 (real PBR FBX + jet thrusters)
  let hulkAsset: BossModelBundle | null = null;
  let hulkLoading = false;
  const hulkDriver = new HeavyMotionDriver();
  const busterDriver = new HeavyMotionDriver();
  let hulkbusterAsset: BossModelBundle | null = null;
  let armorChoice:'mark7'|'buster'=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('armor')==='mark7'?'mark7':'buster';
  let mountedArmor:typeof armorChoice|null=null;
  let loadingArmor=false;
  let suitUp=0,launch=0,wasFlying=false;

  let customModelGroup: THREE.Object3D | null = null;
  let customMixer: THREE.AnimationMixer | null = null;
  let customModelName: string | null = null;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Distinct PBR materials dynamically updated by active Suit
  const primarySuitMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xd11926,
      map: textures.heroSuitRed,
      roughness: 0.38,
      metalness: 0.22,
    })
  );
  const secondarySuitMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.heroSuitBlue,
      roughness: 0.62,
      metalness: 0.16,
    })
  );
  const trimArmorMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.18,
      metalness: 0.88,
    })
  );
  const obsidianTrimMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.28,
      metalness: 0.45,
    })
  );
  const eyeLensMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xeef6ff,
      emissiveIntensity: 0.95,
      roughness: 0.08,
      metalness: 0.2,
    })
  );
  const ironArmMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x92400e,
      emissiveIntensity: 0.3,
      roughness: 0.16,
      metalness: 0.92,
    })
  );

  // Pelvis / Hips root (y = 0.96 when standing)
  const hips = new THREE.Group();
  hips.position.y = 0.96;
  proceduralRoot.add(hips);

  const pelvisMesh = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 12)), secondarySuitMat);
  pelvisMesh.scale.set(1.08, 1, 0.72);
  pelvisMesh.castShadow = castShadows;
  hips.add(pelvisMesh);

  // Sculpted V-shaped athletic waist belt
  const belt = new THREE.Mesh(tg(new THREE.BoxGeometry(0.38, 0.065, 0.24)), primarySuitMat);
  belt.position.y = 0.07;
  hips.add(belt);
  const beltBuckle = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.045, 0)), trimArmorMat);
  beltBuckle.scale.set(1.2, 0.8, 0.4);
  beltBuckle.position.set(0, 0.07, -0.125);
  hips.add(beltBuckle);

  // Torso (Sculpted athletic chest + pec armor + abs + 8-legged arachnid emblem)
  const torso = new THREE.Group();
  torso.position.y = 0.11;
  hips.add(torso);

  const chestMesh = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.25, 0.17, 0.48, 14)),
    primarySuitMat
  );
  chestMesh.scale.set(1.14, 1, 0.7);
  chestMesh.position.y = 0.24;
  chestMesh.castShadow = castShadows;
  torso.add(chestMesh);

  // Sculpted pectoral & abdominal contour plates
  const pecGeo = tg(new THREE.SphereGeometry(0.115, 10, 8));
  const leftPec = new THREE.Mesh(pecGeo, primarySuitMat);
  leftPec.scale.set(1.1, 0.85, 0.6);
  leftPec.position.set(-0.095, 0.35, -0.125);
  const rightPec = leftPec.clone();
  rightPec.position.x = 0.095;
  torso.add(leftPec, rightPec);

  const absPlate = new THREE.Mesh(tg(new THREE.BoxGeometry(0.2, 0.2, 0.08)), primarySuitMat);
  absPlate.position.set(0, 0.16, -0.125);
  torso.add(absPlate);

  // Trapezius / collar ridge
  const collar = new THREE.Mesh(tg(new THREE.TorusGeometry(0.14, 0.032, 8, 16)), trimArmorMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.47, 0);
  torso.add(collar);

  // Oblique secondary armor panels
  const sidePanelGeo = tg(new THREE.BoxGeometry(0.085, 0.35, 0.21));
  const leftSide = new THREE.Mesh(sidePanelGeo, secondarySuitMat);
  leftSide.position.set(-0.21, 0.2, 0);
  const rightSide = new THREE.Mesh(sidePanelGeo, secondarySuitMat);
  rightSide.position.set(0.21, 0.2, 0);
  torso.add(leftSide, rightSide);

  // Sculpted 8-legged Metallic Arachnid Chest & Back Emblem
  const buildSpiderEmblem = (zPos: number, scaleMult: number) => {
    const emb = new THREE.Group();
    emb.position.set(0, 0.32, zPos);
    emb.scale.setScalar(scaleMult);
    const core = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.055, 0)), trimArmorMat);
    core.scale.set(0.75, 1.35, 0.32);
    emb.add(core);
    const legGeo = tg(new THREE.BoxGeometry(0.14, 0.018, 0.018));
    for (let side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const leg = new THREE.Mesh(legGeo, trimArmorMat);
        leg.position.set(side * 0.075, 0.045 - k * 0.032, 0);
        leg.rotation.z = side * (0.55 - k * 0.35);
        emb.add(leg);
      }
    }
    return emb;
  };
  torso.add(buildSpiderEmblem(-0.18, 1.0));
  torso.add(buildSpiderEmblem(0.175, 1.18));

  // --- 4 ARTICULATED IRON-SPIDER MECHANICAL BACK ARMS (mounted on bodyPivot so they work on the real 3D Spider-Man FBX!) ---
  const ironArmsGroup = new THREE.Group();
  ironArmsGroup.position.set(0, 1.38, 0.14);
  ironArmsGroup.scale.setScalar(1.38);
  ironArmsGroup.visible = false;
  bodyPivot.add(ironArmsGroup);

  const ironArmJoints: { base: THREE.Group; tip: THREE.Group; side: number; idx: number }[] = [];
  const segGeo = tg(new THREE.CylinderGeometry(0.028, 0.038, 0.62, 8));
  const tipGeo = tg(new THREE.ConeGeometry(0.036, 0.56, 8));
  for (const side of [-1, 1]) {
    for (let idx = 0; idx < 2; idx++) {
      const base = new THREE.Group();
      base.position.set(side * 0.12, idx === 0 ? 0.08 : -0.06, 0.02);
      const upper = new THREE.Mesh(segGeo, ironArmMat);
      upper.position.set(side * 0.22, 0.25, 0.14);
      upper.rotation.z = -side * 0.65;
      upper.rotation.x = 0.4;
      base.add(upper);

      const tip = new THREE.Group();
      tip.position.set(side * 0.44, 0.48, 0.26);
      const pincer = new THREE.Mesh(tipGeo, ironArmMat);
      pincer.position.set(side * 0.12, 0.04, -0.26);
      pincer.rotation.x = -Math.PI * 0.52;
      pincer.rotation.z = side * 0.25;
      tip.add(pincer);
      base.add(tip);

      ironArmsGroup.add(base);
      ironArmJoints.push({ base, tip, side, idx });
    }
  }

  // Head & Expressive Mechanical Shutter Lenses
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.54;
  torso.add(headGroup);

  const neck = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.068, 0.082, 0.11, 10)), primarySuitMat);
  neck.position.y = 0.02;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(tg(new THREE.SphereGeometry(0.146, 18, 16)), primarySuitMat);
  cranium.scale.set(0.92, 1.09, 1.02);
  cranium.position.y = 0.145;
  cranium.castShadow = castShadows;
  headGroup.add(cranium);

  // Subtle sculpted jawline contour
  const jaw = new THREE.Mesh(tg(new THREE.ConeGeometry(0.095, 0.12, 10)), primarySuitMat);
  jaw.rotation.x = Math.PI;
  jaw.position.set(0, 0.04, -0.04);
  headGroup.add(jaw);

  const makeEye = (side: number) => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.052, 0.155, -0.128);
    eyeGrp.rotation.y = side * -0.28;
    eyeGrp.rotation.z = side * 0.24;

    const rim = new THREE.Mesh(tg(new THREE.BoxGeometry(0.072, 0.048, 0.025)), obsidianTrimMat);
    const lens = new THREE.Mesh(tg(new THREE.BoxGeometry(0.054, 0.03, 0.029)), eyeLensMat);
    lens.position.z = -0.004;
    eyeGrp.add(rim, lens);
    return eyeGrp;
  };
  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);
  headGroup.add(leftEye, rightEye);

  // Articulated Sculpted Arms (Shoulder -> Deltoid -> Bicep -> Elbow -> Gauntlet -> Web-Shooter -> Hand)
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.295, 0.44, 0);
    torso.add(shoulder);

    const deltoid = new THREE.Mesh(tg(new THREE.SphereGeometry(0.092, 12, 10)), primarySuitMat);
    deltoid.scale.set(1.0, 1.15, 0.95);
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(
      tg(new THREE.CapsuleGeometry(0.064, 0.22, 6, 10)),
      secondarySuitMat
    );
    upperArm.position.y = -0.15;
    upperArm.castShadow = castShadows;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.31;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      tg(new THREE.CapsuleGeometry(0.055, 0.2, 6, 10)),
      primarySuitMat
    );
    forearm.position.y = -0.13;
    forearm.castShadow = castShadows;
    elbow.add(forearm);

    // Metallic Wrist Web-Shooter Cuff + Glowing Emitter Core
    const shooter = new THREE.Mesh(
      tg(new THREE.CylinderGeometry(0.062, 0.056, 0.075, 12)),
      trimArmorMat
    );
    shooter.position.y = -0.24;
    elbow.add(shooter);

    const emitter = new THREE.Mesh(tg(new THREE.SphereGeometry(0.022, 8, 8)), eyeLensMat);
    emitter.position.set(0, -0.25, -0.055);
    elbow.add(emitter);

    const hand = new THREE.Mesh(tg(new THREE.BoxGeometry(0.07, 0.095, 0.058)), primarySuitMat);
    hand.position.y = -0.305;
    elbow.add(hand);

    const wristMarker = new THREE.Object3D();
    wristMarker.position.set(0, -0.28, -0.045);
    elbow.add(wristMarker);

    return { shoulder, elbow, wristMarker };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Articulated Sculpted Legs (Hip -> Thigh -> Knee Armor -> Shin -> Tactical Boot)
  const makeLeg = (side: -1 | 1) => {
    const hipJoint = new THREE.Group();
    hipJoint.position.set(side * 0.125, -0.06, 0);
    hips.add(hipJoint);

    const thigh = new THREE.Mesh(
      tg(new THREE.CapsuleGeometry(0.086, 0.3, 6, 10)),
      secondarySuitMat
    );
    thigh.position.y = -0.21;
    thigh.castShadow = castShadows;
    hipJoint.add(thigh);

    const thighStripe = new THREE.Mesh(tg(new THREE.BoxGeometry(0.03, 0.26, 0.06)), primarySuitMat);
    thighStripe.position.set(side * 0.075, -0.2, 0);
    hipJoint.add(thighStripe);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hipJoint.add(knee);

    const shin = new THREE.Mesh(
      tg(new THREE.CapsuleGeometry(0.068, 0.3, 6, 10)),
      primarySuitMat
    );
    shin.position.y = -0.21;
    shin.castShadow = castShadows;
    knee.add(shin);

    const kneePad = new THREE.Mesh(tg(new THREE.BoxGeometry(0.085, 0.095, 0.055)), obsidianTrimMat);
    kneePad.position.set(0, -0.02, -0.06);
    knee.add(kneePad);

    const boot = new THREE.Mesh(tg(new THREE.BoxGeometry(0.115, 0.105, 0.25)), primarySuitMat);
    boot.position.set(0, -0.43, -0.052);
    boot.castShadow = castShadows;
    knee.add(boot);

    const sole = new THREE.Mesh(tg(new THREE.BoxGeometry(0.12, 0.026, 0.26)), obsidianTrimMat);
    sole.position.set(0, -0.48, -0.052);
    knee.add(sole);

    return { hipJoint, knee };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Soft Grounded Contact Shadow Disc
  const contactShadow = new THREE.Mesh(
    tg(new THREE.CircleGeometry(0.88, 20)),
    tm(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;

  const applySuitToSpiderMesh = (suitId: SuitId) => {
    if (!spiderAsset) return;
    for (const mat of spiderAsset.materials) {
      if (['advanced_scarlet','advanced_suit','brand_new_day','official_spider','brand_new_day_mff','spider_man_mcu','ps4_advanced'].includes(suitId)) {
        // Authentic Stark Enhanced Spider-Man texture
        mat.map = spiderAsset.diffuseMap;
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.roughness = 0.42;
        mat.metalness = 0.15;
      } else if (suitId === 'stealth_noir') {
        // Sleek Symbiote Black Suit
        mat.map = spiderAsset.diffuseMap;
        mat.color.setHex(0x1e222e);
        mat.emissive.setHex(0x0b1220);
        mat.emissiveIntensity = 0.35;
        mat.roughness = 0.18;
        mat.metalness = 0.45;
      } else if (suitId === 'iron_arachnid') {
        // Metallic Crimson-Gold Iron Spider Nano-Armor
        mat.map = spiderAsset.diffuseMap;
        mat.color.setHex(0xffd2b8);
        mat.emissive.setHex(0x450a0a);
        mat.emissiveIntensity = 0.25;
        mat.roughness = 0.2;
        mat.metalness = 0.78;
      } else {
        // Velocity MK-II Electric Cobalt Suit
        mat.map = spiderAsset.diffuseMap;
        mat.color.setHex(0x60a5fa);
        mat.emissive.setHex(0x0284c7);
        mat.emissiveIntensity = 0.38;
        mat.roughness = 0.24;
        mat.metalness = 0.62;
      }
      mat.needsUpdate = true;
    }
  };

  // --- HULKBUSTER JET THRUSTERS & CHEST ARC REACTOR FX ---
  const hulkbusterFxGroup = new THREE.Group();
  hulkbusterFxGroup.visible = false;
  bodyPivot.add(hulkbusterFxGroup);

  const thrusterMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const bootJetGeo=tg(new THREE.ConeGeometry(.095,.72,12).translate(0,.36,0));
  const bootJets=['left','right'].map(side=>{
    const jet=new THREE.Mesh(bootJetGeo,thrusterMat);
    jet.rotation.x=Math.PI;
    hulkbusterFxGroup.add(jet);
    return {side,jet,foot:null as THREE.Bone|null};
  });

  // --- HULK GAMMA RAGE AURA RING ---
  const hulkAuraMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.35,
      wireframe: true,
      depthWrite: false,
    })
  );
  const hulkAuraMesh = new THREE.Mesh(tg(new THREE.IcosahedronGeometry(1.75, 1)), hulkAuraMat);
  hulkAuraMesh.position.y = 1.45;
  hulkAuraMesh.visible = false;
  bodyPivot.add(hulkAuraMesh);

  const getActiveSuitRig = (): LoadedSuitRig | null => {
    if (activeHeroId !== 'spiderman' || customModelGroup) return null;
    return suitRigs[activeSuitId] ?? null;
  };

  const syncActiveHeroVisibility = () => {
    const isSpider = activeHeroId === 'spiderman';
    const isHulk = activeHeroId === 'hulk';
    const isBuster = activeHeroId === 'hulkbuster';
    const activeSuitRig = getActiveSuitRig();

    if (customModelGroup) {
      customModelGroup.visible = isSpider;
    }
    for (const key of Object.keys(suitRigs) as SuitId[]) {
      const rig = suitRigs[key];
      if (rig) {
        rig.bundle.model.visible = isSpider && !customModelGroup && key === activeSuitId;
      }
    }
    if (spiderAsset) {
      spiderAsset.model.visible = isSpider && !customModelGroup && !activeSuitRig;
    }
    if (hulkAsset) {
      hulkAsset.model.visible = isHulk;
    }
    if (hulkbusterAsset) {
      hulkbusterAsset.model.visible = isBuster;
    }
    // Show procedural fallback only if active hero mesh hasn't finished streaming yet
    const hasLoadedActiveMesh =
      (isSpider && (Boolean(activeSuitRig) || Boolean(spiderAsset) || Boolean(customModelGroup))) ||
      (isHulk && Boolean(hulkAsset)) ||
      (isBuster && Boolean(hulkbusterAsset));
    // Never represent the player as the block-shaped procedural rig while a real Spider-Man asset loads.
    proceduralRoot.visible = !hasLoadedActiveMesh && !isSpider;
    const diagnostic=document.documentElement.dataset;
    delete diagnostic.heroMountedSuit;
    delete diagnostic.heroMountedSource;
    delete diagnostic.heroMountedNativeClips;
    if (isSpider && !customModelGroup && activeSuitRig) {
      diagnostic.heroMountedSuit=activeSuitId;
      diagnostic.heroMountedSource=activeSuitRig.bundle.model.name;
      diagnostic.heroMountedNativeClips=Object.keys(activeSuitRig.bundle.nativeClips??{}).join(',');
      reportAsset('hero', 'ready', activeSuitRig.bundle.model.name + ' · ' + meshCount(activeSuitRig.bundle.model) + ' meshes');
    }
    if (isSpider && !customModelGroup && spiderAsset && (activeSuitId === 'advanced_scarlet' || activeSuitId === 'velocity_mk2')) {
      diagnostic.heroMountedSuit=activeSuitId;
      diagnostic.heroMountedSource='original Stark FBX rig';
      reportAsset('hero', 'ready', activeSuitId + ' · original Stark FBX rig · ' + meshCount(spiderAsset.model) + ' meshes');
    }
    if(isBuster&&hulkbusterAsset&&mountedArmor===armorChoice)reportAsset('hero','ready',hulkbusterAsset.model.name);
    ironArmsGroup.visible = false;
    hulkbusterFxGroup.visible = isBuster;
  };

  const ensureSuitModelLoaded = (suitId: SuitId) => {
    if (suitRigs[suitId] || suitLoading[suitId]) return;
    if (suitId === 'advanced_scarlet' || suitId === 'velocity_mk2') return;
    suitLoading[suitId] = true;
    if (suitId === activeSuitId) reportAsset('hero', 'loading', 'Suit: ' + suitId);
    loadSpiderManSuitModel(suitId, castShadows)
      .then((bundle) => {
        if (disposed) {if(bundle)releaseUploadedModel(bundle.model);return;}
        if(!bundle){suitLoading[suitId]=false;if(suitId===activeSuitId)reportAsset('hero','error','Suit model unavailable: '+suitId);return;}
        cacheImportedTargetPose(bundle.model);
        const mixer = new THREE.AnimationMixer(bundle.model);
        const actions: Record<string, THREE.AnimationAction> = {};
        for(const [key,clip] of Object.entries(bundle.nativeClips??{}))actions[key]=mixer.clipAction(seamlessTraversalClip(key,clip));
        if (spiderAsset) {
          for (const [clipName, clip] of Object.entries(spiderAsset.clips)) {
            if(actions[clipName]&&!shouldUseSharedSpiderClip(bundle,clipName,clip))continue;
            const mapped = retargetClipToRig(clip, bundle.model);
            if (mapped) actions[clipName] = mixer.clipAction(seamlessTraversalClip(clipName,mapped));
          }
        }
        const crawl=createWallCrawlClip(bundle.model);
        if(crawl)actions.wallCrawl=mixer.clipAction(crawl);
        let currentClip = '';
        if (actions.stand) {
          actions.stand.play();
          currentClip = 'stand';
        }
        bodyPivot.add(bundle.model);
        suitRigs[suitId] = { bundle, mixer, actions, currentClip };
        suitLoading[suitId] = false;
        // Retain only the active and most recently loaded inactive suit, limiting GPU memory.
        for (const key of Object.keys(suitRigs) as SuitId[]) {
          if (key === suitId || key === activeSuitId) continue;
          const old = suitRigs[key];
          if (!old) continue;
          old.mixer.stopAllAction();
          old.mixer.uncacheRoot(old.bundle.model);
          bodyPivot.remove(old.bundle.model);
          releaseUploadedModel(old.bundle.model);
          delete suitRigs[key];
        }
        syncActiveHeroVisibility();
      })
      .catch((error) => {
        suitLoading[suitId] = false;
        console.error('Suit failed:', suitId, error);
        if (suitId === activeSuitId) reportAsset('hero', 'error', suitId + ': ' + String(error));
      });
  };

  // Keep the previous suit on screen while streaming. Serialize requests so
  // rapid changes cannot retain two high-density transfers or mount stale data.
  async function streamArmor(){
    if(disposed||loadingArmor||mountedArmor===armorChoice)return;
    const requested=armorChoice;
    loadingArmor=true;
    const status=document.documentElement.dataset;
    status.assetHulkbuster='loading';
    reportAsset('hero','loading',requested==='mark7'?'Iron Man Mark VII':'Hulkbuster');
    try{
      const next=await (requested==='mark7'?loadIronManArmorModel:loadHulkbusterHeroModel)(castShadows);
      if(disposed||requested!==armorChoice){releaseUploadedModel(next.model);return;}
      if(hulkbusterAsset){
        busterDriver.reset(hulkbusterAsset);
        hulkbusterAsset.model.removeFromParent();
        releaseUploadedModel(hulkbusterAsset.model);
      }
      mountedArmor=requested;
      hulkbusterAsset=next;
      bodyPivot.add(next.model);
      for(const socket of bootJets)socket.foot=null;
      next.model.traverse(o=>{
        if(o instanceof THREE.Bone)for(const socket of bootJets){
          if(importedBoneKey(o.name)===socket.side+'foot')socket.foot=o;
        }
      });
      suitUp=next.clips.transform?.duration??0;
      wasFlying=false;launch=0;
      busterDriver.step(next,suitUp?'transform':'idle',0);
      status.assetHulkbuster='ready';
      status.armorMounted=requested;
      status.assetHulkbusterMeshes=String(meshCount(next.model));
      syncActiveHeroVisibility();
    }catch(e){
      if(!disposed&&requested===armorChoice){
        status.assetHulkbuster='error';
        if(activeHeroId==='hulkbuster')reportAsset('hero','error',requested+' · '+String(e));
        if(!hulkbusterAsset&&requested==='mark7')armorChoice='buster';
      }
    }finally{
      loadingArmor=false;
      if(!disposed&&requested!==armorChoice){
        if(mountedArmor===armorChoice){status.assetHulkbuster='ready';syncActiveHeroVisibility();}
        else void streamArmor();
      }
    }
  }
  function setArmor(choice:'mark7'|'buster'){
    armorChoice=choice;
    if(activeHeroId==='hulkbuster')void streamArmor();
  }

  const setHero = (heroId: PlayableHeroId) => {
    if(activeHeroId!==heroId){suitUp=0;launch=0;wasFlying=false;}
    activeHeroId = heroId;
    if (heroId === 'hulk' && !hulkAsset && !hulkLoading) {
      hulkLoading = true;
      loadHulkHeroModel(castShadows)
        .then((bundle) => {
          if (disposed) return;
          hulkAsset = bundle;
          bodyPivot.add(bundle.model);
          hulkDriver.step(bundle,'idle',0);
          syncActiveHeroVisibility();
        })
        .catch(() => {
          hulkLoading = false;
        });
    } else if (heroId === 'hulkbuster') {
      void streamArmor();
    }
    syncActiveHeroVisibility();
  };

  const setSuit = (suitId: SuitId) => {
    activeSuitId = suitId;
    const meta = getSuitMeta(suitId);
    primarySuitMat.color.setHex(meta.primaryHex);
    primarySuitMat.metalness = meta.metalness;
    primarySuitMat.roughness = meta.roughness;
    secondarySuitMat.color.setHex(meta.secondaryHex);
    secondarySuitMat.metalness = Math.max(0.15, meta.metalness * 0.7);
    trimArmorMat.color.setHex(meta.trimHex);
    eyeLensMat.emissive.setHex(meta.emissiveHex);
    eyeLensMat.emissiveIntensity = meta.emissiveIntensity;
    applySuitToSpiderMesh(suitId);
    if ((suitId === 'advanced_scarlet' || suitId === 'velocity_mk2') && !spiderAsset) reportAsset('hero', 'loading', 'Original Stark FBX rig');
    ensureSuitModelLoaded(suitId);
    syncActiveHeroVisibility();
  };
  // The saved suit is applied by GameEngine; avoid loading an unused Iron Spider at startup.

  // Keep an interrupted pose in the normalized blend until its weight
  // reaches zero. A unique slot also handles rapid successive replacements.
  let outgoingId=0;
  const retirePose=(actions:Record<string,THREE.AnimationAction>,action:THREE.AnimationAction)=>{
    action.paused=true;
    actions['outgoing:'+outgoingId++]=action;
  };
  const installMotion=(actions:Record<string,THREE.AnimationAction>,mixer:THREE.AnimationMixer,key:string,clip:THREE.AnimationClip)=>{
    const next=mixer.clipAction(seamlessTraversalClip(key,clip));
    const old=actions[key];
    if(old===next)return;
    if(old){
      if(old.isScheduled()&&old.getEffectiveWeight()>.002)retirePose(actions,old);
      else {old.stop();mixer.uncacheAction(old.getClip());}
    }
    actions[key]=next;
  };

  // Stream the real Spider-Man FBX & all 17 Mixamo clips (binding clips to BOTH base mesh AND all 3D suit FBXs!)
  loadSpiderManAssets(castShadows, (name, clip) => {
    if (disposed) return;
    if (spiderMixer) {
      installMotion(spiderActions,spiderMixer,name,clip);
    }
    for (const rig of Object.values(suitRigs)) {
      if (rig && shouldUseSharedSpiderClip(rig.bundle,name,clip)) {
        const mapped = retargetClipToRig(clip, rig.bundle.model);
        if (mapped) {
          installMotion(rig.actions,rig.mixer,name,mapped);
        }
      }
    }
  })
    .then((bundle) => {
      if (disposed) return;
      spiderAsset = bundle;
      spiderMixer = new THREE.AnimationMixer(bundle.model);
      for (const [key, clip] of Object.entries(bundle.clips)) {
        spiderActions[key] = spiderMixer.clipAction(seamlessTraversalClip(key,clip));
        for (const rig of Object.values(suitRigs)) {
          if (rig && (!rig.actions[key] || shouldUseSharedSpiderClip(rig.bundle,key,clip))) {
            const mapped = retargetClipToRig(clip, rig.bundle.model);
            if (!mapped) continue;
            installMotion(rig.actions,rig.mixer,key,mapped);
            if (key === 'stand' && !rig.currentClip) {
              rig.actions[key].play();
              rig.currentClip = 'stand';
            }
          }
        }
      }
      const crawl=createWallCrawlClip(bundle.model);
      if(crawl)spiderActions.wallCrawl=spiderMixer.clipAction(crawl);
      if (spiderActions.stand) {
        spiderActions.stand.play();
        currentClipKey = 'stand';
      }
      bodyPivot.add(bundle.model);
      applySuitToSpiderMesh(activeSuitId);
      syncActiveHeroVisibility();
    })
    .catch((error) => {
      if (!disposed && (activeSuitId === 'advanced_scarlet' || activeSuitId === 'velocity_mk2')) reportAsset('hero', 'error', 'Original Stark FBX: ' + String(error));
      console.error('Base Spider-Man and animation stream failed:', error);
    });

  const clearCustomModel = () => {
    if (customModelGroup) {
      bodyPivot.remove(customModelGroup);
      customModelGroup = null;
    }
    customMixer = null;
    customModelName = null;
    if (spiderAsset) {
      spiderAsset.model.visible = true;
      proceduralRoot.visible = false;
    } else {
      proceduralRoot.visible = activeHeroId !== 'spiderman';
    }
  };

  const loadCustomModel = async (url: string, name: string): Promise<void> => {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    clearCustomModel();

    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.01 ? 1.82 / size.y : 1.0;
    model.scale.setScalar(scale);
    box.setFromObject(model);
    model.position.y -= box.min.y;
    model.rotation.y = Math.PI;
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).castShadow = castShadows;
      }
    });

    if (gltf.animations && gltf.animations.length > 0) {
      customMixer = new THREE.AnimationMixer(model);
      customMixer.clipAction(gltf.animations[0]).play();
    }

    customModelGroup = model;
    customModelName = name;
    bodyPivot.add(model);
    proceduralRoot.visible = false;
    if (spiderAsset) spiderAsset.model.visible = false;
  };

  let webGesture:{key:'nativeWebShot'|'nativeWebPull';remaining:number}|null=null,webGestureRestart=false;
  const triggerWebGesture=(kind:'shot'|'pull')=>{webGesture={key:kind==='shot'?'nativeWebShot':'nativeWebPull',remaining:kind==='shot'?.85:.65};webGestureRestart=true;};
  let lastSwingAt=-Infinity;
  let releaseAge=-1;
  let fallTime=0,landingPrep=0,fallSample=.57,fallLean=0,fallBank=0;
  let fallRecovery=0;
  // Keep the shoulders open while the leading knee stays flexed. Delay
  // the leg tracks independently, then converge on the original contact
  // frame. Physics and the grounded pivot own vertical displacement.
  function makeFallAction(drop:THREE.AnimationAction){
    const donor=drop.getClip();
    const tracks=donor.tracks.filter(t=>t.name.endsWith('.quaternion')).map(t=>{
      const key=importedBoneKey(t.name.slice(0,-11));
      if(!/^(left|right)(upleg|leg|foot|toebase)$/.test(key))return t;
      const copy=t.clone(),delay=key.startsWith('left')?.19:.075;
      for(let i=0;i<copy.times.length;i++){
        const time=copy.times[i];
        copy.times[i]=time+delay*(1-THREE.MathUtils.smoothstep(time,.40,.78));
      }
      return copy;
    });
    return drop.getMixer().clipAction(new THREE.AnimationClip('controlledFall',donor.duration,tracks));
  }
  function selectFall(actions:Record<string,THREE.AnimationAction>,state:AnimationState,player:PlayerState,dt:number){
    const landing=state==='land_hard'&&fallTime>0;
    const falling=state==='fall'&&!player.grounded&&!player.swing.active&&!player.wall.active;
    const drop=actions.braceDrop;
    if((!falling&&!landing)||!drop||groundJumpRun||player.attackState.active||player.hitReactTimer>0){
      fallTime=0;landingPrep=0;fallLean=0;fallBank=0;
      return false;
    }
    if(!actions.controlledFall)actions.controlledFall=makeFallAction(drop);
    const v=player.velocity,speed=Math.hypot(v.x,v.z);
    if(landing){
      // Integrate instead of dividing elapsed time by a changing duration.
      // Braking below the run threshold must not rewind the crouch.
      fallRecovery=Math.min(1,fallRecovery+Math.max(0,dt)/landingSeconds(speed));
      fallSample=.78+.54*fallRecovery;
      fallLean=0;fallBank=0;
      return true;
    }
    fallRecovery=0;
    const down=Math.max(0,-v.y),height=Math.max(0,player.position.y-player.groundY);
    // Stable positive root of height = down*t + 15*t*t.
    const remaining=2*height/Math.max(.001,down+Math.sqrt(down*down+60*height));
    const prep=1-THREE.MathUtils.smoothstep(remaining,.03,.29);
    const pressure=THREE.MathUtils.smoothstep(down,1,36);
    const side=Math.cos(player.yaw)*v.x-Math.sin(player.yaw)*v.z;
    fallTime+=Math.max(0,dt);
    landingPrep=damp(landingPrep,prep,prep>landingPrep?30:9,dt);
    const glide=.57+.077*pressure+.023*Math.sin(fallTime*3.6);
    fallSample=THREE.MathUtils.lerp(glide,.78,landingPrep);
    fallLean=-(.10+.31*pressure+.13*clamp(speed/24,0,1))*(1-landingPrep);
    fallBank=clamp(-side*.012+.035*Math.sin(fallTime*2.7),-.23,.23)*(1-landingPrep);
    return true;
  }
  // The simulation changes release -> jump -> fall, resetting animTime at
  // each boundary. Carry one visual clock until a new player action takes over.
  function updateSwingLaunch(state:AnimationState,player:PlayerState,dt:number){
    if(player.grounded||player.swing.active||player.wall.active||player.attackState.active||player.hitReactTimer>0)return -1;
    if(state==='swing_release')return player.animTime;
    if(releaseAge>=0&&(state==='jump'||state==='fall'))return releaseAge+Math.max(0,dt);
    return -1;
  }
  function launchSample(age:number){
    // braceDrop has a tucked reach, arm spread and staggered recovery.
    // Stay clear of its final standing pose even on a long fall.
    const t=Math.max(0,age);
    if(t<.52)return .28+t;
    return .80+.47*(1-Math.exp(-2.13*(t-.52)));
  }
  let previousSpiderState:AnimationState='idle';
  let previousSpiderTime=-1;
  let lastSpiderActions:Record<string,THREE.AnimationAction>|undefined;
  let slideExitUntil=-Infinity;
  const attackClockOwned=new WeakSet<THREE.AnimationAction>();
  const traversalClockOwned=new WeakSet<THREE.AnimationAction>();
  let rollingDodge=false;
  let crawlWeight=0,soleOffset=0;
  const oneShots=new Set([FULL_GROUND_JUMP,'runningRoll','nativeWebShot','nativeWebPull','nativeFinisher','nativeComboA','nativeComboB','nativeComboC','nativeSkill01A','nativeSkill01B','nativeSkill04A','nativeSkill07B','nativeAirAttack','jumpUp','jumpDown','swingEnd','swingStart','punch1','punch2','crossPunch','hookPunch','kick','roundhouseKick','importedRoll','importedSwingLand','importedVault','importedJump','importedLand','importedHit','importedHook','importedHookRecovery','importedSlideStart','importedSlideExit']);
  const gaitClips=new Set(['walk','run','sprint',...Object.keys(DIRECTIONAL_SPEEDS)]);
  const traversalBlendClips=new Set(['controlledFall','swingLaunch','swingGripLeft','swingGripRight',FULL_GROUND_JUMP,'swingStart','importedSwingA','importedSwingB','hanging','swingEnd','importedSwingLand','importedJump','importedAir','importedLand','jumpUp','jumpDown','braceDrop']);
  const groundLocomotionStates=new Set(['idle','walk','run','sprint']);
  const gaitClock=new WeakMap<object,{phase:number;rate:number}>();
  let diagnosticClock=0,diagnosticKey='';
  const loadedPhase=new WeakMap<THREE.AnimationAction,number>();
  const swingRate=new WeakMap<object,number>();
  let groundJumpRun:{actions:Record<string,THREE.AnimationAction>;launch:number;sample:number}|null=null;
  const chooseClip=(actions:Record<string,THREE.AnimationAction>,key:string,attack:boolean)=>{
    const fallback:Record<string,string[]>={nativeAirAttack:['roundhouseKick','kick','punch1'],nativeWebShot:['swingStart'],nativeWebPull:['swingStart'],nativeIdle02:['stand'],nativeIdle03:['stand'],nativeIdle04:['stand'],importedSwingA:['hanging','braceDrop','swingStart'],importedSwingB:['hanging','braceDrop','swingStart'],importedRoll:['run','walk'],importedSwingLand:['importedLand','jumpDown'],importedVault:['jumpUp'],importedJump:['jumpUp'],importedAir:['braceDrop'],importedLand:['jumpDown'],importedSlide:['jumpDown'],importedHit:['stand'],importedHook:['hookPunch'],hookPunch:['importedHook','crossPunch'],wallCrawl:['importedLowCrawl','braceDrop','hanging'],jumpUp:['swingEnd','braceDrop'],jumpDown:['braceDrop'],swingEnd:['hanging','braceDrop'],braceDrop:['hanging','jumpDown'],hanging:['swingStart','braceDrop'],swingStart:['hanging'],walk:['run','stand'],sprint:['run','walk'],run:['walk','stand']};
    return [key,...(fallback[key]??[]),...(attack?['punch1']:[]),'stand'].find(k=>!!actions[k])??'stand';
  };
  // Grounded web skills contain cinematic leaps. Use the hand and arm
  // performance over the current gait while gameplay owns displacement.
  const webLayers=new WeakMap<THREE.AnimationAction,THREE.AnimationAction>();
  const webLayer=(base:THREE.AnimationAction)=>{
    const existing=webLayers.get(base);
    if(existing)return existing;
    const source=base.getClip();
    const tracks=source.tracks.filter(t=>t.name.endsWith('.quaternion')&&
      /^(left|right)(arm|forearm|hand)/.test(importedBoneKey(t.name.slice(0,-11))));
    const action=base.getMixer().clipAction(new THREE.AnimationClip(source.name+'Arms',source.duration,tracks));
    webLayers.set(base,action);
    return action;
  };
  // Normalize all live action weights; synchronize adjacent gaits to one step phase.
  const driveSpiderActions=(actions:Record<string,THREE.AnimationAction>,previousKey:string,key:string,speed:number,player:PlayerState,dt:number,restarted:boolean)=>{
    const web=(key==='nativeWebShot'||key==='nativeWebPull')&&!player.attackState.active;
    if(web){
      const layer=webLayer(actions[key]);
      if(actions.webArms!==layer)actions.webArms?.stop();
      actions.webArms=layer;
    }
    const locomotion=!player.cinematicPose&&player.grounded&&groundLocomotionStates.has(player.animState)&&!player.attackState.active&&key!=='importedSlideExit'&&key!=='nativeWebShot'&&key!=='nativeWebPull'&&key!=='nativeFinisher'&&!key.startsWith('nativeIdle');
    const v=Math.hypot(player.velocity.x,player.velocity.z);
    const gait=web&&!player.grounded?{[actions.importedAir?'importedAir':'stand']:1}:locomotion||web?directionalGaitWeights(player.velocity.x,player.velocity.z,player.yaw,Object.keys(actions)):{};
    const desired:Record<string,number>=Object.keys(gait).length?gait:{[key]:1};
    const layer=actions.webArms;
    if(layer){
      if(web&&(!layer.isScheduled()||previousKey!==key||restarted)){
        layer.reset().setLoop(THREE.LoopOnce,1);
        layer.clampWhenFinished=true;
        layer.setEffectiveWeight(0).play();
      }
      if(layer.isScheduled()){
        const weight=damp(layer.getEffectiveWeight(),web?1:0,23,dt);
        if(!web&&weight<.002)layer.stop();
        else layer.setEffectiveWeight(weight).setEffectiveTimeScale(web?speed:1);
      }
    }
    // One stable gait phase per suit/mixer, not whichever action has the largest
    // weight this frame. This prevents phase snapping as walk/run weights cross.
    const clock=gaitClock.get(actions)??{phase:0,rate:0};
    gaitClock.set(actions,clock);
    const phase=clock.phase;
    let phaseRate=0,gaitTotal=0;
    for(const [k,w] of Object.entries(desired)){
      if(!gaitClips.has(k)||!actions[k]||w<=0)continue;
      phaseRate+=w*clamp(v/(DIRECTIONAL_SPEEDS[k]??GAIT_SPEEDS[k as GaitKey]),.25,2.4)/Math.max(.001,actions[k].getClip().duration);gaitTotal+=w;
    }
    if(gaitTotal>0){
      phaseRate/=gaitTotal;
      clock.rate=clock.rate>0?damp(clock.rate,phaseRate,12,dt):phaseRate;
      phaseRate=clock.rate;
      clock.phase=(phase+phaseRate*dt)%1;
    }else{clock.rate=0;}
    for(const [k,w] of Object.entries(desired)){
      const action=actions[k];if(!action||w<=0)continue;
      if(!action.isScheduled()||(oneShots.has(k)&&k===key&&(previousKey!==key||(restarted&&k!==FULL_GROUND_JUMP)))){
        const prior=action.isScheduled()?action.getEffectiveWeight():0;
        if(prior>.002){
          // A repeated strike, hit or grab can reuse the same Three action.
          // Share immutable tracks but keep the previous sample independent.
          const clip=action.getClip();
          const hold=action.getMixer().clipAction(new THREE.AnimationClip(clip.name,clip.duration,clip.tracks,clip.blendMode));
          hold.time=action.time;
          hold.setLoop(THREE.LoopOnce,1).setEffectiveWeight(prior).play();
          retirePose(actions,hold);
        }
        loadedPhase.delete(action);attackClockOwned.delete(action);traversalClockOwned.delete(action);action.reset();
        action.setLoop(oneShots.has(k)?THREE.LoopOnce:THREE.LoopRepeat,oneShots.has(k)?1:Infinity);
        action.clampWhenFinished=oneShots.has(k);action.setEffectiveWeight(0);
        if((locomotion||web)&&gaitClips.has(k))action.time=phase*action.getClip().duration;
        action.play();
      }
      if((locomotion||web)&&gaitClips.has(k)&&phaseRate>0){
        action.time=phase*action.getClip().duration;
        action.setEffectiveTimeScale(phaseRate*action.getClip().duration);
      }else action.setEffectiveTimeScale(k===key?speed:1);
    }
    const weighted:{action:THREE.AnimationAction;weight:number;target:number}[]=[];
    let total=0;
    const traversalTransition=traversalBlendClips.has(key)||traversalBlendClips.has(previousKey);
    const blendRate=player.attackState.active?38:key===FULL_GROUND_JUMP?22:traversalTransition?11.5:oneShots.has(key)?20:14;
    for(const [k,action] of Object.entries(actions)){
      if(action===layer||!action.isScheduled())continue;
      const target=desired[k]??0;
      const weight=damp(action.getEffectiveWeight(),target,blendRate,Math.max(0,dt));
      if(target===0&&weight<.002){
        action.stop();attackClockOwned.delete(action);traversalClockOwned.delete(action);
        if(k.startsWith('outgoing:')){
          action.getMixer().uncacheAction(action.getClip());
          delete actions[k];
        }
        continue;
      }
      weighted.push({action,weight,target});total+=weight;
    }
    for(const x of weighted)x.action.setEffectiveWeight(total>1e-6?x.weight/total:x.target);
    if(!web&&!locomotion&&actions[key])syncActionClock(actions[key],player,speed,key,dt);
    // Keep outgoing simulation samples frozen while fading. Resuming the
    // original timeline here would play the dismount during the next grab.
    diagnosticClock+=dt;
    if(diagnosticKey!==key||diagnosticClock>=.12){
      diagnosticClock=0;diagnosticKey=key;
      document.documentElement.dataset.heroAnimationWeights=weighted.map(x=>x.action.getClip().name+':'+x.action.getEffectiveWeight().toFixed(3)).join(',');
      document.documentElement.dataset.heroAnimationBlend=Object.entries(desired).filter(([,w])=>w>.01).map(([k,w])=>k+':'+w.toFixed(2)).join(',');
    }
  };
  const selectClipForState = (state: AnimationState): { key: string; speed: number } => {
    switch (state) {
      case 'idle':
        return { key: 'stand', speed: 1.0 };
      case 'walk':
        return { key: 'walk', speed: 1.0 };
      case 'run':
        return { key: 'run', speed: 1.15 };
      case 'sprint':
        return {key:'sprint',speed:1};
      case 'wall_run_vertical':
      case 'wall_run_left':
      case 'wall_run_right':
        return { key: 'run', speed: 1.48 };
      case 'wall_climb':
        return { key: 'wallCrawl', speed: 1.0 };
      case 'jump':
      case 'double_jump':
        return { key: 'importedJump', speed: 1.0 };
      case 'flip':
        return { key: 'importedJump', speed: 1.15 };
      case 'ledge_vault':
        return { key: 'importedVault', speed: 1.15 };
      case 'fall':
        return { key: 'importedAir', speed: 1.0 };
      case 'dive':
      case 'ground_slam':
        return { key: 'braceDrop', speed: 1.05 };
      case 'land_hard':
        return { key: 'importedLand', speed: 1.0 };
      case 'slide':
        return { key: 'importedSlide', speed: 1.0 };
      case 'swing_left':
        return { key: 'importedSwingA', speed: 1.0 };
      case 'swing_right':
        return { key: 'importedSwingB', speed: 1.0 };
      case 'swing_release':
      case 'web_zip':
        return { key: 'swingEnd', speed: 1.25 };
      case 'dodge':
        return { key: 'importedRoll', speed: 1.45 };
      case 'hit_react':
        return { key: 'importedHit', speed: 1.0 };
      case 'melee_1':
        return { key: 'punch1', speed: 1.45 };
      case 'melee_2':
        return { key: 'crossPunch', speed: 1.45 };
      case 'melee_3':
        return { key: 'hookPunch', speed: 1.25 };
      case 'melee_4':
        return { key: 'roundhouseKick', speed: 1.38 };
      case 'heavy_attack':
        return { key: 'kick', speed: 1.35 };
      case 'uppercut':
        return { key: 'punch2', speed: 1.45 };
      case 'air_attack':
        return { key: 'nativeAirAttack', speed: 1.15 };
      case 'finisher':
        return { key: 'roundhouseKick', speed: 1.5 };
      case 'web_shot':
        return { key: 'nativeWebShot', speed: 2.5 };
      case 'web_pull':
        return { key: 'nativeWebPull', speed: 1.5 };
      default:
        return { key: 'stand', speed: 1.0 };
    }
  };

  const selectHulkClip = (state: AnimationState): { key: string; speed: number } => {
    switch (state) {
      case 'walk':
        return { key: 'Walk_Fwd_C', speed: 1.05 };
      case 'run':
      case 'sprint':
        return { key: 'Run_Fwd_C', speed: 1.18 };
      case 'jump':
      case 'double_jump':
      case 'flip':
      case 'swing_left':
      case 'swing_right':
        return { key: 'Jump_Start_C', speed: 1.05 };
      case 'fall':
      case 'dive':
        return { key: 'Jump_Falling_C', speed: 1.0 };
      case 'land_hard':
      case 'ground_slam':
        return { key: '101291_Jump_Attack_Land', speed: 1.15 };
      case 'melee_1':
      case 'melee_2':
      case 'melee_3':
      case 'melee_4':
      case 'heavy_attack':
      case 'uppercut':
      case 'air_attack':
      case 'finisher':
        return { key: 'Smashing', speed: 1.35 };
      case 'web_shot':
      case 'web_pull':
        return { key: '101199_Throw_Start', speed: 1.35 };
      default:
        return { key: 'Idle_C', speed: 1.0 };
    }
  };

  // Attack clips follow the gameplay clock. The mixer still advances fades, but
  // cannot loop a punch or race ahead during hitstop and perfect-dodge slowdown.
  const syncActionClock=(action:THREE.AnimationAction,player:PlayerState,speed:number,key:string,dt:number)=>{
    if(player.attackState.active&&player.hitReactTimer<=0){
      action.enabled=true;
      attackClockOwned.add(action);
      action.paused=true;
      action.time=attackClipProgress(player.attackState)*action.getClip().duration;
    }else{
      if(attackClockOwned.has(action)){attackClockOwned.delete(action);action.paused=false;}
      const duration=action.getClip().duration;
      if(key==='controlledFall'){
        traversalClockOwned.add(action);action.enabled=true;action.paused=true;
        action.time=Math.min(duration*.99,fallSample);
        return;
      }
      if(key==='swingLaunch'&&releaseAge>=0){
        traversalClockOwned.add(action);action.enabled=true;action.paused=true;
        action.time=Math.min(duration*.98,launchSample(releaseAge));
        return;
      }
      if(player.swing.active&&(key==='swingGripLeft'||key==='swingGripRight')){
        // Follow the pendulum, with the legs trailing on descent and
        // tucking as the hero rises. Stop before the donor's dismount.
        const v=player.velocity;
        const arc=clamp(v.y/Math.max(6,Math.hypot(v.x,v.y,v.z)),-1,1);
        const goal=.41+.40*arc;
        const sample=damp(loadedPhase.get(action)??goal,goal,8,dt);
        loadedPhase.set(action,sample);
        traversalClockOwned.add(action);action.enabled=true;action.paused=true;
        action.time=sample;
        return;
      }
      if(player.swing.active&&(key==='importedSwingA'||key==='importedSwingB')&&Math.abs(duration-73/30)<.005){
        const phase=((loadedPhase.get(action)??0)+Math.max(0,dt)*speed/duration)%1;
        loadedPhase.set(action,phase);
        traversalClockOwned.add(action);action.enabled=true;action.paused=true;
        action.time=loadedSwingTime(phase);
        return;
      }
      let progress:number|undefined;
      if(key===FULL_GROUND_JUMP&&groundJumpRun)progress=traversalPhase(groundJumpRun.sample,GROUND_JUMP_SOURCE.end);
      else if(key==='importedVault'&&player.animState==='ledge_vault')progress=traversalPhase(player.animTime,player.animTime+Math.max(0,player.vaultTimer));
      else if((key==='runningRoll'||key==='importedRoll')&&player.animState==='dodge')progress=traversalPhase(.34-player.dodgeTimer,.34);
      else if(key==='swingStart'&&player.swing.active)progress=traversalPhase(player.swing.swingTime,swingIntroSeconds(action.getClip().duration));
      else if(key==='swingEnd'&&player.animState==='swing_release')progress=traversalPhase(player.animTime,SWING_RELEASE_SECONDS);
      else if((key==='jumpUp'||key==='importedJump')&&(player.animState==='jump'||player.animState==='double_jump'))progress=traversalPhase(player.animTime,JUMP_TAKEOFF_SECONDS);
      else if((key==='jumpDown'||key==='importedLand'||key==='importedSwingLand')&&player.animState==='land_hard')progress=traversalPhase(player.animTime,landingSeconds(Math.hypot(player.velocity.x,player.velocity.z)));
      if(progress!==undefined){
        traversalClockOwned.add(action);action.enabled=true;action.paused=true;
        action.time=swingSample(key,duration,progress);
      }else{
        if(traversalClockOwned.has(action)){traversalClockOwned.delete(action);action.paused=false;}
        action.setEffectiveTimeScale(speed);
      }
    }
  };
  // Joint smoothing targets
  const pose = {
    hipsY: 0.96,
    bodyPitch: 0,
    bodyRoll: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    headPitch: 0,
    lShX: 0,
    lShZ: 0.12,
    lElX: -0.25,
    rShX: 0,
    rShZ: -0.12,
    rElX: -0.25,
    lHipX: 0,
    lKneeX: 0.1,
    rHipX: 0,
    rKneeX: 0.1,
    eyeSquint: 1,
  };

  const update = (player: PlayerState, dt: number, elapsed: number, suitPowerActive = false) => {
    if(webGesture){webGesture.remaining-=dt;if(webGesture.remaining<=0)webGesture=null;}
    root.position.set(player.position.x, player.position.y, player.position.z);
    root.rotation.y = player.yaw;
    bodyPivot.position.set(0,0,0);

    if (customMixer) {
      customMixer.update(dt);
    }

    // Contact shadow follows hero X/Z at current ground/rooftop Y and fades with altitude
    const alt = Math.max(0, player.position.y - player.groundY);
    contactShadow.position.set(player.position.x, player.groundY + 0.13, player.position.z);
    const shadowScale = THREE.MathUtils.clamp(1.15 - alt * 0.022, 0.35, 1.2)*(player.activeHero==='spiderman'?1:1.7);
    contactShadow.scale.setScalar(shadowScale);
    (contactShadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
      0.72 - alt * 0.035,
      0,
      0.72
    );
    contactShadow.visible=alt<22;

    // Hit flash or Suit Power overdrive glow
    if (player.hitFlashTimer > 0) {
      primarySuitMat.emissive.setRGB(0.65, 0.2, 0.2);
    } else if (suitPowerActive) {
      const pulse = 0.28 + Math.sin(elapsed * 12) * 0.14;
      primarySuitMat.emissive.setRGB(pulse * 0.3, pulse * 0.75, pulse);
    } else {
      primarySuitMat.emissive.setRGB(0, 0, 0);
    }

    // Mechanical arms are deployed only during the explicitly equipped Iron Spider power.
    const arms=getActiveSuitRig()?.bundle.mechanicalArms;
    if(arms)arms.visible=suitPowerActive||player.animState==='finisher'||player.animState==='heavy_attack';
    ironArmsGroup.visible = !arms && activeHeroId === 'spiderman' && activeSuitId === 'iron_arachnid' && suitPowerActive && !customModelGroup;
    if (ironArmsGroup.visible) {
      const freq = suitPowerActive ? 11 : 3.2;
      const amp = suitPowerActive ? 0.42 : 0.14;
      for (const arm of ironArmJoints) {
        const phase = elapsed * freq + arm.idx * 1.4 + (arm.side > 0 ? 0.7 : 0);
        arm.base.rotation.z = arm.side * (0.12 + Math.sin(phase) * amp);
        arm.tip.rotation.x = Math.cos(phase) * (amp * 0.8);
      }
    }

    const t = player.animTime;
    const gait = player.distanceTraveled * 2.15;
    let hipsY = 0.96;
    let bodyPitch = 0;
    let bodyRoll = player.roll;
    let torsoPitch = 0.08;
    let torsoYaw = 0;
    let headPitch = 0;
    let lShX = 0.1;
    let lShZ = 0.14;
    let lElX = -0.35;
    let rShX = 0.1;
    let rShZ = -0.14;
    let rElX = -0.35;
    let lHipX = 0.05;
    let lKneeX = 0.12;
    let rHipX = -0.05;
    let rKneeX = 0.12;
    let eyeSquint = 1.0;

    switch (player.animState) {
      case 'idle': {
        const breath = Math.sin(elapsed * 2.6);
        hipsY = 0.94 + breath * 0.015;
        torsoPitch = 0.12 + breath * 0.02;
        lShX = 0.18;
        lShZ = 0.16;
        lElX = -0.55;
        rShX = 0.14;
        rShZ = -0.16;
        rElX = -0.52;
        lHipX = -0.12;
        lKneeX = 0.24;
        rHipX = 0.1;
        rKneeX = 0.2;
        break;
      }
      case 'walk':
      case 'run':
      case 'sprint': {
        const isSprint = player.animState === 'sprint';
        const amp = isSprint ? 1.05 : player.animState === 'run' ? 0.8 : 0.45;
        const s = Math.sin(gait);
        const c = Math.cos(gait);
        hipsY = 0.92 + Math.abs(c) * 0.06;
        torsoPitch = isSprint ? 0.42 : 0.22;
        torsoYaw = s * 0.18;
        lHipX = s * amp;
        rHipX = -s * amp;
        lKneeX = Math.max(0.1, -c * amp * 1.15);
        rKneeX = Math.max(0.1, c * amp * 1.15);
        lShX = -s * amp * 0.9;
        rShX = s * amp * 0.9;
        lElX = -1.15;
        rElX = -1.15;
        lShZ = 0.15;
        rShZ = -0.15;
        eyeSquint = isSprint ? 0.78 : 0.95;
        break;
      }
      case 'swing_left':
      case 'swing_right': {
        const isRight = player.animState === 'swing_right';
        const vy = player.velocity.y;
        bodyPitch = THREE.MathUtils.clamp(-vy * 0.025, -0.45, 0.55);
        torsoPitch = 0.28;
        torsoYaw = isRight ? 0.3 : -0.3;
        if (isRight) {
          rShX = -2.85;
          rShZ = -0.15;
          rElX = -0.12;
          lShX = 0.85;
          lShZ = 0.65;
          lElX = -0.8;
        } else {
          lShX = -2.85;
          lShZ = 0.15;
          lElX = -0.12;
          rShX = 0.85;
          rShZ = -0.65;
          rElX = -0.8;
        }
        lHipX = -1.05;
        lKneeX = 1.45;
        rHipX = -0.45;
        rKneeX = 1.05;
        hipsY = 1.04;
        eyeSquint = 0.72;
        break;
      }
      case 'swing_release':
      case 'flip': {
        bodyPitch = -(t * 10.5) % (Math.PI * 2);
        lHipX = -1.3;
        lKneeX = 1.9;
        rHipX = -1.25;
        rKneeX = 1.85;
        lShX = -0.7;
        rShX = -0.7;
        lElX = -1.5;
        rElX = -1.5;
        eyeSquint = 1.15;
        break;
      }
      case 'dive': {
        bodyPitch = 1.42;
        torsoPitch = -0.25;
        headPitch = -0.75;
        lShX = 0.95;
        lShZ = 0.32;
        lElX = -0.25;
        rShX = 0.95;
        rShZ = -0.32;
        rElX = -0.25;
        lHipX = 0.25;
        lKneeX = 0.45;
        rHipX = 0.15;
        rKneeX = 0.35;
        eyeSquint = 0.65;
        break;
      }
      case 'jump':
      case 'double_jump':
      case 'fall': {
        torsoPitch = 0.35;
        lHipX = -0.95;
        lKneeX = 1.35;
        rHipX = -0.35;
        rKneeX = 0.8;
        lShX = -0.95;
        lShZ = 0.55;
        lElX = -0.65;
        rShX = -0.65;
        rShZ = -0.55;
        rElX = -0.85;
        break;
      }
      case 'wall_run_vertical':
      case 'wall_climb': {
        const s = Math.sin(elapsed * (player.animState === 'wall_run_vertical' ? 16 : 7));
        bodyPitch = -1.32;
        torsoPitch = 0.2;
        lHipX = s * 0.9;
        rHipX = -s * 0.9;
        lKneeX = 0.7;
        rKneeX = 0.7;
        lShX = -1.6 - s * 0.6;
        rShX = -1.6 + s * 0.6;
        lElX = -0.9;
        rElX = -0.9;
        break;
      }
      case 'wall_run_left':
      case 'wall_run_right': {
        const sign = player.animState === 'wall_run_right' ? 1 : -1;
        const s = Math.sin(elapsed * 16);
        bodyRoll = sign * 1.15;
        torsoPitch = 0.35;
        lHipX = s * 0.95;
        rHipX = -s * 0.95;
        lKneeX = 0.65;
        rKneeX = 0.65;
        lShX = -s * 0.8;
        rShX = s * 0.8;
        lElX = -1.0;
        rElX = -1.0;
        break;
      }
      case 'slide': {
        hipsY = 0.45;
        bodyPitch = -0.78;
        lHipX = -0.9;
        lKneeX = 0.15;
        rHipX = 0.2;
        rKneeX = 1.5;
        lShX = 0.7;
        rShX = -0.4;
        break;
      }
      case 'dodge': {
        bodyPitch = (t * 14) % (Math.PI * 2);
        lHipX = -1.1;
        lKneeX = 1.7;
        rHipX = -1.1;
        rKneeX = 1.7;
        eyeSquint = 1.25;
        break;
      }
      case 'ledge_vault': {
        hipsY = 1.1;
        bodyPitch = 0.65;
        lHipX = -1.2;
        lKneeX = 1.4;
        rHipX = -0.8;
        rKneeX = 1.2;
        lShX = 0.8;
        rShX = 0.8;
        break;
      }
      case 'web_zip': {
        bodyPitch = 0.85;
        lShX = -2.4;
        rShX = -2.4;
        lElX = -0.15;
        rElX = -0.15;
        lHipX = 0.45;
        rHipX = 0.25;
        lKneeX = 0.9;
        rKneeX = 0.6;
        eyeSquint = 0.7;
        break;
      }
      case 'melee_1': {
        torsoYaw = -0.75;
        torsoPitch = 0.25;
        rShX = -1.65;
        rElX = -0.15;
        lShX = 0.4;
        lElX = -1.1;
        lHipX = -0.3;
        rHipX = 0.35;
        eyeSquint = 0.65;
        break;
      }
      case 'melee_2': {
        torsoYaw = 0.75;
        torsoPitch = 0.28;
        lShX = -1.7;
        lElX = -0.15;
        rShX = 0.4;
        rElX = -1.1;
        rHipX = -0.35;
        lHipX = 0.3;
        eyeSquint = 0.65;
        break;
      }
      case 'melee_3':
      case 'melee_4':
      case 'heavy_attack': {
        torsoYaw = t * 14;
        torsoPitch = -0.2;
        rHipX = -1.65;
        rKneeX = 0.1;
        lHipX = 0.25;
        lShX = -0.7;
        rShX = 0.8;
        eyeSquint = 0.58;
        break;
      }
      case 'uppercut': {
        torsoYaw = -0.65;
        torsoPitch = -0.35;
        rShX = -2.75;
        rElX = -0.3;
        lHipX = -0.8;
        lKneeX = 1.2;
        eyeSquint = 0.62;
        break;
      }
      case 'air_attack': {
        bodyPitch = 0.35;
        torsoYaw = Math.sin(t * 22) * 0.9;
        rHipX = -1.45;
        rKneeX = 0.25;
        lHipX = -0.6;
        lKneeX = 1.4;
        rShX = -1.5;
        lShX = 0.7;
        eyeSquint = 0.6;
        break;
      }
      case 'ground_slam': {
        bodyPitch = 0.65;
        lShX = -2.2;
        rShX = -2.2;
        lElX = -0.3;
        rElX = -0.3;
        lHipX = -0.9;
        rHipX = -0.9;
        lKneeX = 1.2;
        rKneeX = 1.2;
        eyeSquint = 0.55;
        break;
      }
      case 'finisher': {
        bodyPitch = (t * 16) % (Math.PI * 2);
        rShX = -2.4;
        lShX = -2.4;
        rHipX = -1.4;
        lHipX = 0.6;
        eyeSquint = 0.5;
        break;
      }
      case 'hit_react': {
        torsoPitch = -0.45;
        lShX = 0.5;
        rShX = 0.5;
        lShZ = 0.7;
        rShZ = -0.7;
        eyeSquint = 1.35;
        break;
      }
      default:
        break;
    }

    if (player.spiderSenseActive) eyeSquint = 1.38;

    const blend = 16;
    pose.hipsY = damp(pose.hipsY, hipsY, blend, dt);
    pose.bodyPitch =
      player.animState === 'flip' || player.animState === 'dodge' || player.animState === 'finisher'
        ? bodyPitch
        : damp(pose.bodyPitch, bodyPitch, blend, dt);
    pose.bodyRoll = damp(pose.bodyRoll, bodyRoll, blend, dt);
    pose.torsoPitch = damp(pose.torsoPitch, torsoPitch, blend, dt);
    pose.torsoYaw = damp(pose.torsoYaw, torsoYaw, blend, dt);
    pose.headPitch = damp(pose.headPitch, headPitch, blend, dt);
    pose.lShX = damp(pose.lShX, lShX, blend, dt);
    pose.lShZ = damp(pose.lShZ, lShZ, blend, dt);
    pose.lElX = damp(pose.lElX, lElX, blend, dt);
    pose.rShX = damp(pose.rShX, rShX, blend, dt);
    pose.rShZ = damp(pose.rShZ, rShZ, blend, dt);
    pose.rElX = damp(pose.rElX, rElX, blend, dt);
    pose.lHipX = damp(pose.lHipX, lHipX, blend, dt);
    pose.lKneeX = damp(pose.lKneeX, lKneeX, blend, dt);
    pose.rHipX = damp(pose.rHipX, rHipX, blend, dt);
    pose.rKneeX = damp(pose.rKneeX, rKneeX, blend, dt);
    pose.eyeSquint = damp(pose.eyeSquint, eyeSquint, 14, dt);

    // --- HULK ANIMATED 3D HERO DRIVE ---
    if (activeHeroId === 'hulk' && hulkAsset) {
      hulkAuraMesh.visible = suitPowerActive;
      if (suitPowerActive) {
        hulkAuraMesh.rotation.y = elapsed * 2.2;
        hulkAuraMat.opacity = 0.24 + Math.sin(elapsed * 9) * 0.12;
      }
      const special=player.hitReactTimer<=0&&!player.attackState.active?player.heavyPose:undefined;
      const heavyMotion=special?.motion??(player.heldCrateId&&player.hitReactTimer<=0&&!player.attackState.active?'grab':heavyHeroMotion(player.animState,false,!player.grounded,Math.hypot(player.velocity.x,player.velocity.z)));
      hulkDriver.step(hulkAsset,heavyMotion,dt,1,special?special.duration-special.remaining:player.animTime,special?1-special.remaining/special.duration:player.heldCrateId&&heavyMotion==='grab'?1:player.attackState.active&&player.hitReactTimer<=0?attackClipProgress(player.attackState):undefined);
      document.documentElement.dataset.hulkAnimation=hulkDriver.currentClip??'none';
      for (const m of hulkAsset.materials) {
        if (player.hitFlashTimer > 0) {
          m.emissive.setRGB(0.85, 0.25, 0.25);
          m.emissiveIntensity = 0.45;
        } else if (suitPowerActive) {
          m.emissive.setHex(0x16a34a);
          m.emissiveIntensity = 0.45 + Math.sin(elapsed * 10) * 0.2;
        } else {
          m.emissive.setRGB(0, 0, 0);
          m.emissiveIntensity = 0;
        }
      }
      bodyPivot.scale.set(player.squashScale.x, player.squashScale.y, player.squashScale.z);
      bodyPivot.rotation.set(
        player.grounded ? 0 : clamp(-player.velocity.y * 0.015, -0.35, 0.35),
        0,
        clamp(player.roll * 0.5, -0.25, 0.25)
      );
      return;
    }

    // --- HULKBUSTER MARK 44 PROCEDURAL FLIGHT & COMBAT RIG DRIVE ---
    if (activeHeroId === 'hulkbuster' && hulkbusterAsset) {
      hulkAuraMesh.visible = false;
      const horizSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      const flying = Boolean(player.isFlying) || !player.grounded;
      const special=player.hitReactTimer<=0&&!player.attackState.active?player.heavyPose:undefined;
      const free=!special&&!player.attackState.active&&player.hitReactTimer<=0;
      if(!free||flying||horizSpeed>.45||player.animState!=='idle')suitUp=0;
      if(flying&&!wasFlying&&player.velocity.y>0)launch=.48;
      if(!free||!flying)launch=0;
      wasFlying=flying;
      const nativeMotion=special?.motion??(suitUp>0?'transform':launch>0?'takeoff':heavyHeroMotion(player.animState,true,flying,horizSpeed));
      const phase=special?special.duration-special.remaining:suitUp>0?hulkbusterAsset.clips.transform.duration-suitUp:launch>0?.48-launch:player.animTime;
      const progress=special?1-special.remaining/special.duration:player.attackState.active&&player.hitReactTimer<=0?attackClipProgress(player.attackState):undefined;
      const nativePlaying=busterDriver.step(hulkbusterAsset,nativeMotion,dt,nativeMotion==='transform'?1.8:1,phase,progress);
      suitUp=Math.max(0,suitUp-dt*1.8);launch=Math.max(0,launch-dt);
      document.documentElement.dataset.hulkbusterAnimation=busterDriver.currentClip??'procedural';
      const thrustScale = flying ? 0.9 + Math.sin(elapsed * 32) * 0.25 + horizSpeed * 0.025 : 0.12;
      for (const m of hulkbusterAsset.materials) {
        if (player.hitFlashTimer > 0) {
          m.emissive.setRGB(0.85, 0.3, 0.2);
          m.emissiveIntensity = 0.85;
        } else if (suitPowerActive) {
          m.emissive.setHex(0x0284c7);
          m.emissiveIntensity = 0.65;
        } else {
          m.emissive.setRGB(0, 0, 0);
          m.emissiveIntensity = 0;
        }
      }

      // Expressive flight pitch, banking, heavy mechanical walk bob & hydraulic punch twist!
      const isMelee = player.animState.startsWith('melee_') || player.animState === 'heavy_attack' || player.animState === 'uppercut';
      const walkBob = !nativePlaying && player.grounded && horizSpeed > 1.2 ? Math.abs(Math.sin(elapsed * 8.5)) * 0.14 : 0;
      const hoverBob = flying && horizSpeed<3 ? Math.sin(elapsed * 4.5) * 0.12 : 0;
      hulkbusterAsset.model.position.y=walkBob+hoverBob;
      for(const {foot,jet} of bootJets){
        jet.visible=!!foot&&(flying||suitPowerActive);
        if(!foot||!jet.visible)continue;
        hulkbusterFxGroup.worldToLocal(foot.getWorldPosition(jet.position));
        jet.position.y-=mountedArmor==='buster'?.15:.10;
        jet.scale.set(1,Math.min(1.6,thrustScale),1);
      }

      const targetPitch = flying
        ? -clamp(horizSpeed * 0.046, 0.04, 1.15)
        : isMelee
        ? 0.24
        : 0;
      const targetYaw = isMelee
        ? nativePlaying ? 0 : Math.sin(elapsed * 24) * 0.45
        : player.grounded && horizSpeed > 1.2
        ? Math.sin(elapsed * 8.5) * 0.08
        : 0;
      const targetRoll = flying
        ? clamp(player.roll * 0.85, -0.42, 0.42)
        : player.grounded && horizSpeed > 1.2
        ? Math.cos(elapsed * 8.5) * 0.06
        : 0;

      bodyPivot.scale.set(player.squashScale.x, player.squashScale.y, player.squashScale.z);
      bodyPivot.rotation.set(
        damp(bodyPivot.rotation.x, targetPitch, 10, dt),
        damp(bodyPivot.rotation.y, targetYaw, 14, dt),
        damp(bodyPivot.rotation.z, targetRoll, 10, dt)
      );
      return;
    }

    hulkAuraMesh.visible = false;

    const activeSuitRig = getActiveSuitRig();
    if (activeHeroId === 'spiderman' && (activeSuitRig || (spiderMixer && spiderAsset)) && !customModelGroup) {
      // Combat runs after physics. Derive the visual attack state from the
      // current combat clock to avoid sampling a previous strike for one frame.
      const combatStates:Partial<Record<PlayerState['attackState']['type'],AnimationState>>={light_1:'melee_1',light_2:'melee_2',light_3:'melee_3',light_4:'melee_4',heavy:'heavy_attack',uppercut:'uppercut',air_combo:'air_attack',ground_slam:'ground_slam',web_strike:'web_zip',finisher:'finisher'};
      const visualState:AnimationState=player.hitReactTimer>0?'hit_react':player.attackState.active?(combatStates[player.attackState.type]??player.animState):player.animState;
      const target = selectClipForState(visualState);
      if(visualState==='swing_left'||visualState==='swing_right')lastSwingAt=elapsed;
      // The dedicated swing landing is chosen below only when it actually exists.
      if(visualState==='wall_climb')target.speed=Math.min(1.7,Math.hypot(player.velocity.x,player.velocity.y,player.velocity.z)*.35);
      const available=activeSuitRig?.actions??spiderActions;
      if(lastSpiderActions!==available){
        // Never fade from a pose left behind when this suit was last worn.
        const priorClock=lastSpiderActions&&gaitClock.get(lastSpiderActions);
        if(priorClock)gaitClock.set(available,{...priorClock});
        for(const [name,action] of Object.entries(available)){
          action.stop();attackClockOwned.delete(action);traversalClockOwned.delete(action);loadedPhase.delete(action);
          if(name.startsWith('outgoing:')){
            action.getMixer().uncacheAction(action.getClip());delete available[name];
          }
        }
        if(groundJumpRun&&available[FULL_GROUND_JUMP])groundJumpRun.actions=available;
        lastSpiderActions=available;
      }
      const speedXZ=Math.hypot(player.velocity.x,player.velocity.z);
      if(visualState==='dodge'){
        if(previousSpiderState!=='dodge'||player.animTime<previousSpiderTime)rollingDodge=!!available.runningRoll&&(speedXZ>6||!available.importedRoll||available.importedRoll.getClip().duration>1.8);
        if(rollingDodge&&available.runningRoll){
          target.key='runningRoll';
          target.speed=Math.min(1.65,available.runningRoll.getClip().duration/.34);
        }
      }
      if(visualState==='idle'&&player.grounded&&!player.attackState.active&&Math.hypot(player.velocity.x,player.velocity.z)<.12){
        const variants=['stand','nativeIdle02','nativeIdle03','nativeIdle04'].filter(key=>!!available[key]);
        if(variants.length>1)target.key=variants[Math.floor(player.animTime/6)%variants.length];
      }
      // Prefer the original Stark FBX traversal performance; leave all combat mappings intact.
      if(!player.attackState.active&&player.hitReactTimer<=0&&(visualState==='jump'||visualState==='double_jump'||visualState==='flip')){
        const takeoff=available.importedJump?'importedJump':'jumpUp';
        const action=available[takeoff];
        const duration=JUMP_TAKEOFF_SECONDS;
        if(player.animTime<duration&&action&&player.velocity.y>0){target.key=takeoff;target.speed=1;}
        else {target.key=available.importedAir?'importedAir':available.braceDrop?'braceDrop':takeoff;target.speed=1;}
      }
      if(!player.attackState.active&&visualState==='fall'){target.key=available.importedAir?'importedAir':'braceDrop';target.speed=1;}
      if(!player.attackState.active&&visualState==='land_hard'){
        target.key=elapsed-lastSwingAt<1.5&&available.importedSwingLand?'importedSwingLand':available.importedLand?'importedLand':'jumpDown';
      }
      if(visualState==='land_hard'){
        const land=available[target.key]??available.jumpDown;
        if(land)target.speed=1;
      }
      // Preserve the full standing jump from rest. Use the athletic takeoff,
      // air and landing set at running speed when all three are loaded.
      // Swings, wall launches, double jumps, attacks and tricks keep the
      // original state machine and interrupt this motion immediately.
      const fromGround=groundLocomotionStates.has(previousSpiderState)||previousSpiderState==='land_hard'||previousSpiderState==='slide';
      const movingJump=speedXZ>5&&available.importedJump&&available.importedAir&&available.importedLand;
      const startGroundJump=!movingJump&&visualState==='jump'&&!player.grounded&&player.velocity.y>0&&player.animTime<.25&&fromGround;
      if(startGroundJump&&available[FULL_GROUND_JUMP]){
        groundJumpRun={actions:available,launch:Math.max(1,player.velocity.y),sample:GROUND_JUMP_SOURCE.start};
      }
      // A stationary jump that clears a roof edge needs the long-drop
      // pose once it has exceeded its original ballistic arc.
      if(groundJumpRun&&visualState==='fall'&&available.braceDrop&&
         player.velocity.y < -groundJumpRun.launch&&player.position.y-player.groundY>4)groundJumpRun=null;
      const groundJumpContinues=visualState==='jump'||visualState==='fall'||visualState==='land_hard';
      if(groundJumpRun&&(groundJumpRun.actions!==available||!groundJumpContinues||player.attackState.active||player.swing.active||player.wall.active||player.hitReactTimer>0))groundJumpRun=null;
      if(groundJumpRun){
        const landing=player.grounded&&visualState==='land_hard'?player.animTime:null;
        const sample=groundJumpSample(groundJumpRun.launch,player.velocity.y,player.position.y-player.groundY,landing,landingSeconds(speedXZ));
        groundJumpRun.sample=Math.max(groundJumpRun.sample,sample);
        document.documentElement.dataset.heroGroundJumpTime=groundJumpRun.sample.toFixed(4);
        target.key=FULL_GROUND_JUMP;target.speed=1;
      }
      if(!player.attackState.active&&player.swing.active&&(visualState==='swing_left'||visualState==='swing_right')){
        const grip=player.swing.hand==='left'?'swingGripLeft':'swingGripRight';
        const start=available.swingStart;
        const intro=start?swingIntroSeconds(start.getClip().duration):0;
        if(available[grip]){target.key=grip;target.speed=1;}
        else if(start&&player.swing.swingTime<intro){target.key='swingStart';target.speed=1;}
        else{
          target.key=swingLoopKey(player.swing.hand,Object.keys(available));
          const goal=clamp(swingCadence(player.velocity.x,player.velocity.y,player.velocity.z,player.swing.ropeLength),.75,1.25);
          target.speed=damp(swingRate.get(available)??goal,goal,7,dt);swingRate.set(available,target.speed);
        }
      }
      releaseAge=updateSwingLaunch(visualState,player,dt);
      if(releaseAge>=0){
        // Use a separate action so diving never inherits a paused launch.
        const drop=available.braceDrop;
        if(drop&&!available.swingLaunch){
          const donor=drop.getClip();
          const launch=new THREE.AnimationClip('swingLaunch',donor.duration,donor.tracks,donor.blendMode);
          available.swingLaunch=drop.getMixer().clipAction(launch);
        }
        if(available.swingLaunch)target.key='swingLaunch';
        else if(available.importedAir)target.key='importedAir';
        else if(visualState==='swing_release'&&available.swingEnd)target.key='swingEnd';
        else target.key=available.hanging?'hanging':'stand';
        target.speed=1;
      }
      if(selectFall(available,visualState,player,dt)){
        target.key='controlledFall';target.speed=1;
      }
      if(visualState==='wall_climb'){if(available.dec13LowCrawl)target.key='dec13LowCrawl';else if(available.importedLowCrawl)target.key='importedLowCrawl';}
      // Use distinct authored transitions when the supplied pack is present.
      if(visualState==='slide'&&available.importedSlideStart&&player.animTime<available.importedSlideStart.getClip().duration*.85)target.key='importedSlideStart';
      if(previousSpiderState==='slide'&&visualState==='idle'&&available.importedSlideExit)slideExitUntil=elapsed+available.importedSlideExit.getClip().duration;
      if(visualState==='idle'&&elapsed<slideExitUntil&&available.importedSlideExit)target.key='importedSlideExit';
      // The three short authored skill02 segments form an optional native combo.
      // Use only when bound, and preserve the existing combat clock and hit windows.
      const comboKey=visualState==='melee_2'?'nativeComboA':visualState==='melee_3'?'nativeComboB':visualState==='melee_4'?'nativeComboC':null;
      if(comboKey&&available[comboKey])target.key=comboKey;
      if(visualState==='heavy_attack'&&available.nativeSkill04A&&available.nativeSkill04A.getClip().duration<=Math.max(.4,player.attackState.duration)*1.8)target.key='nativeSkill04A';
      // Long multi-action skill01-01 has a large body turn. Use a short
      // authored uppercut if the suit provides one; otherwise keep the basic strike.
      // skill07-02 is a 4.87-second authored cinematic, not a short aerial strike.
      // Do not compress that sequence into the ordinary attack clock.
      if(visualState==='air_attack'&&available.nativeAirAttack)target.key='nativeAirAttack';
      if(visualState==='finisher'&&available.nativeFinisher&&available.nativeFinisher.getClip().duration<=Math.max(.4,player.attackState.duration)*1.8)target.key='nativeFinisher';
      const useGesture=!player.cinematicPose&&!!webGesture&&!!available[webGesture.key]&&!player.attackState.active&&!player.swing.active&&!player.wall.active&&player.hitReactTimer<=0;
      if(useGesture&&webGesture){groundJumpRun=null;target.key=webGesture.key;target.speed=clamp(available[target.key].getClip().duration/(target.key==='nativeWebShot'?.85:.65),.8,2.5);}
      if(player.cinematicPose&&visualState==='idle'){
        const key=player.cinematicPose.speaking?'nativeDialogueSpeak':'nativeDialogueIdle';
        if(available[key]){target.key=key;target.speed=1;}
      }
      const stateRestarted=useGesture?webGestureRestart:previousSpiderState!==visualState||player.animTime+.035<previousSpiderTime;
      if(useGesture)webGestureRestart=false;
      previousSpiderState=visualState;previousSpiderTime=player.animTime;
      const actual=chooseClip(available,target.key,player.attackState.active);
      if(!useGesture&&player.grounded&&['walk','run','sprint'].includes(visualState)){
        const speed=Math.hypot(player.velocity.x,player.velocity.z),nominal=actual==='walk'?3.5:actual==='sprint'?12:8;
        target.speed=clamp(speed/nominal,.25,2.2);
      }
      if(document.documentElement.dataset.heroMotionState!==visualState)document.documentElement.dataset.heroMotionState=visualState;
      if(document.documentElement.dataset.heroAnimation!==actual)document.documentElement.dataset.heroAnimation=actual;
      const rate=target.speed.toFixed(2);if(document.documentElement.dataset.heroAnimationRate!==rate)document.documentElement.dataset.heroAnimationRate=rate;
      const clipNames=Object.keys(available).join(',');
      if(document.documentElement.dataset.heroAnimationClips!==clipNames)document.documentElement.dataset.heroAnimationClips=clipNames;
      if (activeSuitRig) {
        restoreContactPose(activeSuitRig.bundle.model);
        driveSpiderActions(activeSuitRig.actions,activeSuitRig.currentClip,actual,target.speed,player,dt,stateRestarted);
        activeSuitRig.currentClip=actual;
        activeSuitRig.mixer.update(dt);

        for (const m of activeSuitRig.bundle.materials) {
          if (player.hitFlashTimer > 0) {
            m.emissive.setRGB(0.85, 0.25, 0.25);
            m.emissiveIntensity = 0.42;
          } else if (suitPowerActive) {
            const pulse = 0.3 + Math.sin(elapsed * 12) * 0.14;
            m.emissive.setRGB(pulse * 0.3, pulse * 0.75, pulse);
            m.emissiveIntensity = 0.35;
          } else {
            m.emissive.setRGB(0, 0, 0);
            m.emissiveIntensity = 0;
          }
        }
      } else if (spiderMixer && spiderAsset) {
        restoreContactPose(spiderAsset.model);
        driveSpiderActions(spiderActions,currentClipKey,actual,target.speed,player,dt,stateRestarted);
        currentClipKey=actual;
        spiderMixer.update(dt);

        if (player.hitFlashTimer > 0) {
          for (const m of spiderAsset.materials) {
            m.emissive.setRGB(0.85, 0.25, 0.25);
            m.emissiveIntensity = 0.42;
          }
        } else if (player.hitFlashTimer <= 0 && activeSuitId === 'advanced_scarlet') {
          for (const m of spiderAsset.materials) {
            m.emissive.setRGB(0, 0, 0);
            m.emissiveIntensity = 0;
          }
        }
      }

      // Expressive body banking & combat twist for real FBX Spider-Man
      bodyPivot.scale.setScalar(1);
      // Authored clips already contain body motion; avoid doubling fallback flips.
      let rootPitch = 0;
      let rootRoll = player.attackState.active?0:clamp(player.roll * 0.25, -0.15, 0.15);
      const rootYaw = 0;
      if (visualState === 'swing_left' || visualState === 'swing_right') {
        const ropeDir=new THREE.Vector3(player.swing.anchor.x-player.position.x,player.swing.anchor.y-player.position.y,player.swing.anchor.z-player.position.z).normalize();
        const forward=-Math.sin(player.yaw)*ropeDir.x-Math.cos(player.yaw)*ropeDir.z;
        const side=Math.cos(player.yaw)*ropeDir.x-Math.sin(player.yaw)*ropeDir.z;
        // Retargeted swing clips already contain body lean; keep physics banking restrained.
        const authored=actual==='swingGripLeft'||actual==='swingGripRight'||actual==='importedSwingA'||actual==='importedSwingB';
        rootPitch=clamp(-forward*(authored?.18:.34)-player.velocity.y*.006,-.30,.30);
        rootRoll=clamp(side*(authored?.18:.28)+player.roll*.16,-.28,.28);
      } else if (actual==='controlledFall') {
        rootPitch=fallLean;rootRoll=fallBank;
      } else if (actual==='swingLaunch') {
        // Lean into the trajectory after the arms open. No extra root flip.
        rootPitch=THREE.MathUtils.smoothstep(releaseAge,.12,.68)*clamp(.17-player.velocity.y*.011,-.08,.46);
      } else if (visualState === 'dive') {
        rootPitch = actual === 'braceDrop' ? 0.35 : 0;
      } else if (visualState === 'wall_climb') {
        // The uploaded crawl is prone on flat ground. Rotate its support
        // plane onto the facade before solving the four surface contacts.
        rootPitch = actual==='wallCrawl'?-.14:Math.PI/2;
        rootRoll=0;
      } else if (visualState === 'wall_run_vertical') {
        rootPitch = -0.35;
      } else if (visualState === 'wall_run_left') {
        rootRoll = 0.45;
      } else if (visualState === 'wall_run_right') {
        rootRoll = -0.45;
      }
      const rootBlendRate=visualState==='swing_left'||visualState==='swing_right'||visualState==='swing_release'?10:16;
      bodyPivot.rotation.set(damp(bodyPivot.rotation.x,rootPitch,rootBlendRate,dt),rootYaw,damp(bodyPivot.rotation.z,rootRoll,rootBlendRate,dt));
      if(actual==='controlledFall'){
        // Rotate around the center of mass rather than swinging the feet
        // through the body. Ease down into the authored landing crouch.
        const pitch=bodyPivot.rotation.x,roll=bodyPivot.rotation.z;
        const compression=visualState==='land_hard'?.13*Math.sin(Math.PI*fallRecovery):0;
        bodyPivot.position.set(.94*Math.sin(roll),.94*(1-Math.cos(pitch)*Math.cos(roll))-compression,-.94*Math.sin(pitch)*Math.cos(roll));
      }
      const model=activeSuitRig?.bundle.model??spiderAsset?.model;
      const crawlAction=available[actual];
      crawlWeight=damp(crawlWeight,visualState==='wall_climb'&&actual!=='wallCrawl'?1:0,24,dt);
      if(crawlWeight>.001){
        const pivot=bodyPivot.rotation.x*crawlWeight;
        bodyPivot.position.set(0,.94*(1-Math.cos(pivot)),-.94*Math.sin(pivot));
      }
      if(model){
        if(!soleOffsets.has(model)&&visualState==='idle'&&actual==='stand'&&
           available.stand?.getEffectiveWeight()>.98&&player.grounded&&
           Math.abs(player.position.y-player.groundY)<.02&&!player.wall.active&&crawlWeight<.001){
          soleOffsets.set(model,measureSoles(model,player.groundY));
        }
        const grounded=player.grounded&&!player.wall.active&&crawlWeight<.001;
        soleOffset=damp(soleOffset,grounded?(soleOffsets.get(model)??0):0,19,dt);
        bodyPivot.position.y+=soleOffset;
        saveContactPose(model);
        if(!player.attackState.active&&player.wall.active&&visualState==='wall_climb'&&crawlAction&&(actual==='wallCrawl'||actual==='importedLowCrawl'||actual==='dec13LowCrawl')&&player.animTime>.12)applyCrawlContacts(model,player,crawlAction.time/Math.max(.01,crawlAction.getClip().duration));
        else resetCrawlContacts(model);
        applyGroundContacts(model,player,dt);
        if(actual==='nativeWebShot'||actual==='nativeWebPull')swingGrip.delete(model);
        if((actual==='nativeWebShot'||actual==='nativeWebPull')&&!player.attackState.active&&available.webArms){
          const action=available.webArms;
          const phase=action.time/Math.max(.01,action.getClip().duration);
          const weight=action.getEffectiveWeight()*clamp(phase*7,0,1)*clamp((1-phase)*4,0,1);
          for(const arm of contactRig(model).chains){
            if(arm.clearance>.08)continue;
            const right=importedBoneKey(arm.tip.name)==='righthand';
            if(!right&&actual==='nativeWebShot')continue;
            const shoulder=arm.upper.getWorldPosition(new THREE.Vector3());
            const elbow=arm.lower.getWorldPosition(new THREE.Vector3());
            const length=shoulder.distanceTo(elbow)+elbow.distanceTo(arm.tip.getWorldPosition(new THREE.Vector3()));
            const distance=actual==='nativeWebPull'?.96-.5*THREE.MathUtils.smoothstep(phase,.27,.8):.96;
            const goal=new THREE.Vector3(right?.08:-.08,.04,-distance).multiplyScalar(length).applyQuaternion(root.quaternion).add(shoulder);
            blendContact(arm,goal,new THREE.Vector3(0,-1,0),weight);
          }
        }else applySwingHandContact(model,player);
        document.documentElement.dataset.heroFootLocks=String([...(groundLocks.get(model)?.values()??[])].filter(l=>l.anchor&&l.weight>.1).length);
        document.documentElement.dataset.heroSwingHand=player.swing.active?player.swing.hand:'none';
      }
      return;
    }

    bodyPivot.scale.set(player.squashScale.x, player.squashScale.y, player.squashScale.z);
    bodyPivot.rotation.set(pose.bodyPitch, 0, pose.bodyRoll);
    hips.position.y = pose.hipsY;
    torso.rotation.set(pose.torsoPitch, pose.torsoYaw, 0);
    headGroup.rotation.set(pose.headPitch, 0, 0);
    leftEye.scale.y = pose.eyeSquint;
    rightEye.scale.y = pose.eyeSquint;

    leftArm.shoulder.rotation.set(pose.lShX, 0, pose.lShZ);
    leftArm.elbow.rotation.set(pose.lElX, 0, 0);
    rightArm.shoulder.rotation.set(pose.rShX, 0, pose.rShZ);
    rightArm.elbow.rotation.set(pose.rElX, 0, 0);

    leftLeg.hipJoint.rotation.set(pose.lHipX, 0, 0);
    leftLeg.knee.rotation.set(pose.lKneeX, 0, 0);
    rightLeg.hipJoint.rotation.set(pose.rHipX, 0, 0);
    rightLeg.knee.rotation.set(pose.rKneeX, 0, 0);
  };

  const getWristWorldPosition = (hand: 'left' | 'right', target: THREE.Vector3) => {
    // getWorldPosition/localToWorld update only the ancestor chain. Do not traverse
    // every loaded (including hidden) suit and hero twice per rendered frame.
    if (customModelGroup) {
      target.set(
        root.position.x + (hand === 'left' ? -0.35 : 0.35),
        root.position.y + 1.55,
        root.position.z
      );
      return target;
    }
    const heavyModel=activeHeroId==='hulk'?hulkAsset?.model:activeHeroId==='hulkbuster'?hulkbusterAsset?.model:undefined;
    if(heavyModel){
      let bone:THREE.Bone|undefined;
      heavyModel.traverse(o=>{if(!bone&&o instanceof THREE.Bone&&importedBoneKey(o.name)===hand+'hand')bone=o;});
      if(bone)return (bone as THREE.Bone).getWorldPosition(target);
      return bodyPivot.localToWorld(target.set(hand==='left'?-.75:.75,1.65,-.35));
    }
    const activeSuitRig = getActiveSuitRig();
    if (activeSuitRig) {
      const bone = hand === 'left' ? activeSuitRig.bundle.leftHandBone : activeSuitRig.bundle.rightHandBone;
      if (bone) return bone.getWorldPosition(target);
      target.set(hand === 'left' ? -0.34 : 0.34, 1.58, -0.22);
      bodyPivot.localToWorld(target);
      return target;
    }
    if (spiderAsset) {
      const bone = hand === 'left' ? spiderAsset.leftHandBone : spiderAsset.rightHandBone;
      if (bone) {
        return bone.getWorldPosition(target);
      }
      const offX = hand === 'left' ? -0.34 : 0.34;
      target.set(offX, 1.58, -0.22);
      bodyPivot.localToWorld(target);
      return target;
    }
    const marker = hand === 'left' ? leftArm.wristMarker : rightArm.wristMarker;
    return marker.getWorldPosition(target);
  };

  return {
    root,
    contactShadow,
    leftWristMarker: leftArm.wristMarker,
    rightWristMarker: rightArm.wristMarker,
    setHero,
    setArmor,
    setSuit,
    triggerWebGesture,
    loadCustomModel,
    clearCustomModel,
    getCustomModelName: () =>
      customModelName ??
      (activeHeroId === 'hulk'
        ? (hulkAsset?.model.name||'Hulk (loading)')
        : activeHeroId === 'hulkbuster'
        ? (hulkbusterAsset?.model.name||'Armor loading')
        : suitRigs[activeSuitId]
        ? `Spider-Man ${getSuitMeta(activeSuitId).name} (UV-textured Meshy model)`
        : spiderAsset
        ? 'Spider-Man Stark Enhanced (FBX + 17 Combat Clips)'
        : null),
    update,
    getWristWorldPosition,
    dispose: () => {
      disposed = true;
      spiderMixer?.stopAllAction();
      hulkAsset?.mixer?.stopAllAction();
      for (const rig of Object.values(suitRigs)) {
        rig?.mixer.stopAllAction();
        if(rig)releaseUploadedModel(rig.bundle.model);
      }
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      spiderAsset?.materials.forEach((m) => m.dispose());
      spiderAsset?.diffuseMap.dispose();
      if(hulkAsset)hulkDriver.reset(hulkAsset);
      if(hulkbusterAsset)busterDriver.reset(hulkbusterAsset);
      hulkAsset?.materials.forEach((m) => m.dispose());
      if(hulkbusterAsset)releaseUploadedModel(hulkbusterAsset.model);
    },
  };
}
