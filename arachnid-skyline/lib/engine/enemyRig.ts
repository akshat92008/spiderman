import * as THREE from 'three';
import { HeavyMotionDriver } from './heavyHeroPlayback';
import { villainMotion, resolveHeavyClip, isHeavyLoop, VULTURE_LANDING_PHASE, cinematicBossMotion } from '../game/heavyHeroMotion';
import {bossIntroDialogue,BOSS_INTRO_SPECS} from './cinematicCutscene';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BossKind,
  BossState,
  EnemyArchetype,
  EnemyState,
  SpiderDroneState,
  ThrowCrate,
  Vec3,
} from '../game/types';
import type { ProceduralTextureSet } from './textures';
import { reportAsset } from './assetStatus';
import { dampAngle, clamp } from '../game/math';
import {actorWithinBudget} from '../game/renderBudget';
import {importedBoneKey} from './uploadedTraversal';
import {
  loadBruteTemplate,
  loadMissionCivilian,
  type NpcTemplateItem,
  loadDrDoomModel,
  loadGangsterTemplate,
  loadMeshyEnemyTemplate,
  loadSideBossModel,
  loadDec13OpponentBundle,
  loadAbominationBossModel,
  loadHulkHeroModel,
  loadRhinoModel,
  loadVenomModel,
  loadVultureModel,
  type BossModelBundle,
  type EnemyTemplateAsset,
} from './modelLoader';

export interface EnemyMeshEntry {
  id: string;
  archetype: EnemyArchetype;
  visualModel?:EnemyState['visualModel'];
  group: THREE.Group;
  proceduralGroup: THREE.Group;
  modelRoot: THREE.Group;
  modelAttached: boolean;
  mixer?: THREE.AnimationMixer;
  clips?: Record<string, THREE.AnimationClip>;
  currentClip?: string;
  lastAiState?: EnemyState['aiState'];
  lastAnimTime?: number;
  lastPosition?: THREE.Vector3;
  rifle?: THREE.Group;
  rifleHands?: [THREE.Object3D, THREE.Object3D?];
  modelMaterials: THREE.MeshStandardMaterial[];
  bodyMat: THREE.MeshStandardMaterial;
  webCocoon: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  shieldMesh: THREE.Mesh | null;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  hpBarFill: THREE.Mesh;
}

export interface ActorsVisualManager {
  root: THREE.Group;
  syncEnemies: (enemies: EnemyState[], elapsed: number, simDt?: number,viewer?:Vec3) => void;
  syncBoss: (boss: BossState, elapsed: number, dt?: number) => void;
  preloadBoss: (kind:BossKind)=>void;
  isBossModelReady: (kind: BossKind) => boolean;
  syncCrates: (crates: ThrowCrate[], elapsed: number, held?:{id:string;position:Vec3}) => void;
  syncCivilians: (positions: Vec3[], savedFlags: boolean[], elapsed: number,viewer?:Vec3) => void;
  syncDrones: (drones: SpiderDroneState[], elapsed: number) => void;
  dispose: () => void;
}

const ARCHETYPE_COLORS: Record<
  EnemyArchetype,
  { primary: number; accent: number; tint: number; scale: number }
> = {
  thug: { primary: 0x3b4252, accent: 0xd97706, tint: 0xffffff, scale: 1.0 },
  marksman: { primary: 0x1e3a4c, accent: 0xef4444, tint: 0xdbeafe, scale: 0.96 },
  brute: { primary: 0x452424, accent: 0xf59e0b, tint: 0xffffff, scale: 1.38 },
  acrobat: { primary: 0x312e59, accent: 0x38bdf8, tint: 0xe0e7ff, scale: 0.95 },
  enforcer: { primary: 0x1f2937, accent: 0x60a5fa, tint: 0xcbd5e1, scale: 1.08 },
};

/**
 * Manages real 3D character models for all enemies (Gangster 2255 + Containment Suit Brutes)
 * and all 3 Iconic Supervillain Bosses (Vulture, Rhino, Venom) with skeletal animations,
 * seamless async streaming, hit flashes, web cocoons, shields, energy crates, and Spider-Drones.
 */
export function createActorsVisualManager(
  textures: ProceduralTextureSet,
  castShadows: boolean
): ActorsVisualManager {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  let disposed = false;

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Shared geometries for UI rings, cocoons, fallback silhouettes, crates, and drones
  const torsoGeo = tg(new THREE.BoxGeometry(0.46, 0.56, 0.28));
  const headGeo = tg(new THREE.SphereGeometry(0.16, 10, 10));
  const armGeo = tg(new THREE.CapsuleGeometry(0.07, 0.36, 4, 6));
  const legGeo = tg(new THREE.CapsuleGeometry(0.08, 0.44, 4, 6));
  // Open, overlapping strands preserve the original character silhouette instead
  // of replacing it with an opaque glowing capsule. Shared buffers for all enemies.
  function webWrapGeometry(){
    const segments:THREE.BufferGeometry[]=[];
    for(let strand=0;strand<10;strand++){
      const points:THREE.Vector3[]=[];
      for(let i=0;i<=24;i++){
        const f=i/24,theta=f*Math.PI*2*(strand%2===0?1.2:-1.2)+strand*.79;
        const y=-.61+1.22*f+.08*Math.sin(theta*2+strand);
        points.push(new THREE.Vector3(Math.cos(theta)*.47,y,Math.sin(theta)*.29));
      }
      segments.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.014+(strand%3)*.003,4,false));
    }
    const mesh=mergeGeometries(segments);segments.forEach(g=>g.dispose());
    if(!mesh)throw Error('Web wrap geometry merge failed');return mesh;
  }
  const cocoonGeo=tg(webWrapGeometry());
  const shieldGeo = tg(new THREE.BoxGeometry(0.75, 1.25, 0.08));
  const ringGeo = tg(new THREE.RingGeometry(0.85, 1.05, 24));
  const hpBgGeo = tg(new THREE.PlaneGeometry(1.05, 0.11));
  const hpFillGeo = tg(new THREE.PlaneGeometry(1.0, 0.08));
  const crateGeo = tg(new THREE.BoxGeometry(1.3, 1.3, 1.3));
  const crateBandGeo = tg(new THREE.BoxGeometry(1.36, 0.24, 1.36));

  const webMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xdfe3dc,
      roughness: 0.83,
      metalness:0.0,
      transparent:false,
    })
  );
  const shieldMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.65,
      roughness: 0.15,
    })
  );
  const telegraphMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const hpBgMat = tm(new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
  const hpFillMat = tm(new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }));
  const darkLimbMat = tm(new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.7 }));

  // --- Async Real 3D Enemy Templates (Gangster 2255 + Containment Suit Brute) ---
  let gangsterTemplate: EnemyTemplateAsset | null = null;
  let bruteTemplate: EnemyTemplateAsset | null = null;
  const newTemplates: Partial<Record<'tactical'|'quilted'|'brawler'|'punisher'|'abomination'|'magneto'|'darkseid',EnemyTemplateAsset>>={};
  const newState:Record<'tactical'|'quilted'|'brawler'|'punisher'|'abomination'|'magneto'|'darkseid','idle'|'loading'|'ready'|'error'>={tactical:'idle',quilted:'idle',brawler:'idle',punisher:'idle',abomination:'idle',magneto:'idle',darkseid:'idle'};

  const enemyMap = new Map<string, EnemyMeshEntry>();

  // The supplied rifle pack contains skeletal animation clips, not a rifle mesh.
  // Use a distinct fictional weapon prop attached to the actual animated hands.
  const rifleMaterial = tm(new THREE.MeshStandardMaterial({ color: 0x242a30, metalness: 0.7, roughness: 0.32 }));
  const rifleAccent = tm(new THREE.MeshStandardMaterial({ color: 0x4c5962, metalness: 0.5, roughness: 0.48 }));
  const rifleBody = tg(new THREE.BoxGeometry(0.10, 0.12, 0.48));
  const rifleFront = tg(new THREE.BoxGeometry(0.065, 0.075, 0.30));
  const rifleStock = tg(new THREE.BoxGeometry(0.07, 0.10, 0.22));
  const rifleGrip = tg(new THREE.BoxGeometry(0.055, 0.12, 0.09));
  const rifleMagazine=tg(new THREE.BoxGeometry(.075,.19,.14));
  const rifleSight=tg(new THREE.BoxGeometry(.065,.065,.14));
  function createRifle(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'Fictional gangster weapon visual';
    for (const [geometry, material, y, z] of [
      [rifleBody, rifleMaterial, 0, 0.05],
      [rifleFront, rifleAccent, 0.01, 0.40],
      [rifleStock, rifleAccent, -0.01, -0.29],
      [rifleGrip, rifleMaterial, -0.05, 0.02],
      [rifleMagazine, rifleAccent, -.14,.20],
      [rifleSight, rifleMaterial,.09,.12],
    ] as [THREE.BufferGeometry, THREE.Material, number, number][]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(0, y, z);
      mesh.castShadow = castShadows;
      group.add(mesh);
    }
    return group;
  }
  const handA = new THREE.Vector3(), handB = new THREE.Vector3(), rifleDir = new THREE.Vector3();
  const rifleForward = new THREE.Vector3(0, 0, 1);

  const attachRealMeshToEnemy = (entry: EnemyMeshEntry) => {
    if (entry.modelAttached) return;
    const variant=entry.visualModel??(entry.archetype==='marksman'?'tactical':entry.archetype==='enforcer'?'quilted':entry.archetype==='brute'?'brawler':null);
    // Load expensive Meshy UV transfers only when this archetype first appears.
    if(variant&&newState[variant]==='idle'){
      newState[variant]='loading';
      document.documentElement.setAttribute('data-asset-'+variant,'loading');
      loadMeshyEnemyTemplate(variant,castShadows).then(t=>{
        if(disposed)return;
        newTemplates[variant]=t;newState[variant]='ready';
        document.documentElement.setAttribute('data-asset-'+variant,'ready');
        enemyMap.forEach(e=>attachRealMeshToEnemy(e));
      }).catch(error=>{
        if(disposed)return;
        newState[variant]='error';
        document.documentElement.setAttribute('data-asset-'+variant,'error');
        console.warn('Supplied '+variant+' rig failed, retaining original enemy:',error);
        enemyMap.forEach(e=>attachRealMeshToEnemy(e));
      });
    }
    if(variant&&newState[variant]==='loading')return;
    const tpl = (variant&&newTemplates[variant])||(entry.archetype==='brute'?bruteTemplate:gangsterTemplate);
    if (!tpl) return;
    const spec = ARCHETYPE_COLORS[entry.archetype];
    const inst = tpl.cloneInstance(spec.tint);
    entry.modelRoot.add(inst.group);
    entry.modelMaterials = inst.materials;
    entry.modelAttached = true;
    if(variant&&newTemplates[variant])document.documentElement.setAttribute('data-asset-'+variant+'-mounted','true');
    if (entry.archetype === 'marksman') {
      let right: THREE.Object3D | undefined, left: THREE.Object3D | undefined;
      const identify=(o:THREE.Object3D)=>{
        if(!(o as THREE.Bone).isBone)return;
        const n=importedBoneKey(o.name),raw=o.name.toLowerCase().replace(/[^a-z0-9]/g,'');
        if(n==='righthand'||raw.endsWith('rhand')||raw.endsWith('handr')||raw.endsWith('rightwrist'))right??=o;
        if(n==='lefthand'||raw.endsWith('lhand')||raw.endsWith('handl')||raw.endsWith('leftwrist'))left??=o;
      };
      inst.group.traverse(o=>{identify(o);if(o instanceof THREE.SkinnedMesh)o.skeleton.bones.forEach(identify);});
      if (right) {
        if(!entry.rifle)entry.rifle=createRifle();
        entry.rifleHands = [right, left];
        entry.modelRoot.add(entry.rifle);
        if (typeof document !== 'undefined') document.documentElement.setAttribute('data-asset-armed-enemy', 'ready');
      }else{
        // Keep a visible carried prop when a donor skeleton exposes no hand socket.
        if(!entry.rifle)entry.rifle=createRifle();entry.modelRoot.add(entry.rifle);
        entry.rifleHands=undefined;entry.rifle.position.set(.28,1.16,-.28);entry.rifle.rotation.set(.1,Math.PI,0);
        document.documentElement.dataset.assetArmedEnemyFallback='missing hand socket';
      }
    }
    if (tpl.clips && Object.keys(tpl.clips).length) {
      entry.mixer = new THREE.AnimationMixer(inst.group);
      entry.clips = tpl.clips;
    }
    entry.proceduralGroup.visible = false;
  };

  loadGangsterTemplate(castShadows)
    .then((tpl) => {
      if (disposed) return;
      gangsterTemplate = tpl;
      enemyMap.forEach((entry) => attachRealMeshToEnemy(entry));
    })
    .catch(error => { console.error('Gangster rig failed:', error); reportAsset('gangster', 'error', String(error)); });

  loadBruteTemplate(castShadows)
    .then((tpl) => {
      if (disposed) return;
      bruteTemplate = tpl;
      enemyMap.forEach((entry) => attachRealMeshToEnemy(entry));
    })
    .catch(() => {});

  const buildEnemyEntry = (e: EnemyState): EnemyMeshEntry => {
    const spec = ARCHETYPE_COLORS[e.archetype];
    const group = new THREE.Group();

    // Real 3D FBX container
    const modelRoot = new THREE.Group();
    group.add(modelRoot);

    // Fallback procedural body (hidden the instant Gangster / Brute FBX finishes loading!)
    const proceduralGroup = new THREE.Group();
    proceduralGroup.scale.setScalar(spec.scale);
    group.add(proceduralGroup);

    const bodyMat = tm(
      new THREE.MeshStandardMaterial({
        color: spec.primary,
        roughness: 0.6,
        metalness: e.archetype === 'enforcer' ? 0.55 : 0.2,
      })
    );
    const accentMat = tm(
      new THREE.MeshStandardMaterial({
        color: spec.accent,
        emissive: spec.accent,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );

    const torso = new THREE.Mesh(torsoGeo, bodyMat);
    torso.position.y = 1.1;
    torso.castShadow = castShadows;
    proceduralGroup.add(torso);

    const visor = new THREE.Mesh(tg(new THREE.BoxGeometry(0.24, 0.08, 0.14)), accentMat);
    visor.position.set(0, 1.56, -0.11);
    proceduralGroup.add(visor);

    const head = new THREE.Mesh(headGeo, bodyMat);
    head.position.y = 1.56;
    head.castShadow = castShadows;
    proceduralGroup.add(head);

    const leftArm = new THREE.Mesh(armGeo, darkLimbMat);
    leftArm.position.set(-0.32, 1.08, 0);
    const rightArm = new THREE.Mesh(armGeo, darkLimbMat);
    rightArm.position.set(0.32, 1.08, 0);
    proceduralGroup.add(leftArm, rightArm);

    const leftLeg = new THREE.Mesh(legGeo, darkLimbMat);
    leftLeg.position.set(-0.14, 0.46, 0);
    const rightLeg = new THREE.Mesh(legGeo, darkLimbMat);
    rightLeg.position.set(0.14, 0.46, 0);
    proceduralGroup.add(leftLeg, rightLeg);

    let shieldMesh: THREE.Mesh | null = null;
    if (e.archetype === 'enforcer') {
      shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
      shieldMesh.position.set(0, 1.08, -0.52);
      group.add(shieldMesh);
    }

    const webCocoon = new THREE.Mesh(cocoonGeo, webMat);
    webCocoon.position.y = 1.02;
    webCocoon.scale.setScalar(e.archetype === 'brute' ? 1.28 : 1.0);
    webCocoon.visible = false;
    group.add(webCocoon);

    const telegraphRing = new THREE.Mesh(ringGeo, telegraphMat);
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.08;
    telegraphRing.visible = false;
    group.add(telegraphRing);

    const hpBg = new THREE.Mesh(hpBgGeo, hpBgMat);
    hpBg.position.set(0, e.archetype === 'brute' ? 2.65 : 2.15, 0);
    const hpBarFill = new THREE.Mesh(hpFillGeo, hpFillMat);
    hpBarFill.position.z = 0.01;
    hpBg.add(hpBarFill);
    group.add(hpBg);

    root.add(group);

    const entry: EnemyMeshEntry = {
      id: e.id,
      archetype: e.archetype,
      visualModel:e.visualModel,
      group,
      proceduralGroup,
      modelRoot,
      modelAttached: false,
      modelMaterials: [],
      bodyMat,
      webCocoon,
      telegraphRing,
      shieldMesh,
      leftArm,
      rightArm,
      hpBarFill,
    };
    if(e.archetype==='marksman'){entry.rifle=createRifle();entry.modelRoot.add(entry.rifle);entry.rifle.position.set(.28,1.12,-.22);entry.rifle.rotation.y=Math.PI;}
    attachRealMeshToEnemy(entry);
    return entry;
  };

  // --- TRIPLE ICONIC SUPERVILLAIN BOSS RIG (VULTURE, RHINO, VENOM) ---
  const bossGroup = new THREE.Group();
  bossGroup.visible = false;
  root.add(bossGroup);

  const bossModelSlots: Record<BossKind, BossModelBundle | null> = {
    vulture: null,
    rhino: null,
    venom: null,
    doom: null,
    hulk: null,
    shocker:null,lizard:null,darkseid:null,abomination:null,
  };
  const bossLoadingState: Record<BossKind, boolean> = {
    vulture: false,
    rhino: false,
    venom: false,
    doom: false,
    hulk: false,
    shocker:false,lizard:false,darkseid:false,abomination:false,
  };
  const bossCurrentClips: Partial<Record<BossKind, string>> = {};
  const bossBaseEmissive=new WeakMap<THREE.MeshStandardMaterial,{color:THREE.Color;intensity:number}>();
  const bossDrivers:Record<BossKind,HeavyMotionDriver>={hulk:new HeavyMotionDriver(),doom:new HeavyMotionDriver(),rhino:new HeavyMotionDriver(),vulture:new HeavyMotionDriver(),venom:new HeavyMotionDriver(),shocker:new HeavyMotionDriver(),lizard:new HeavyMotionDriver(),darkseid:new HeavyMotionDriver(),abomination:new HeavyMotionDriver()};

  // Explicit prototype geometry until dedicated textured, rigged boss meshes are supplied.
  // Distinct silhouettes keep combat telegraphs readable; these are not final production assets.
  const makeSideBossPrototype=(kind:'shocker'|'lizard'):BossModelBundle=>{
    const shocker=kind==='shocker',model=new THREE.Group();
    const body=tm(new THREE.MeshStandardMaterial({color:shocker?0xb98d35:0x4e7442,roughness:.78,metalness:shocker?.32:0}));
    const dark=tm(new THREE.MeshStandardMaterial({color:shocker?0x4a3028:0x283d27,roughness:.83}));
    const trim=tm(new THREE.MeshStandardMaterial({color:shocker?0x969ca0:0x9aaf6b,roughness:.5,metalness:shocker?.75:0}));
    const sphere=tg(new THREE.SphereGeometry(1,16,12));
    const add=(parent:THREE.Group,mat:THREE.MeshStandardMaterial,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{
      const m=new THREE.Mesh(sphere,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=castShadows;m.receiveShadow=true;parent.add(m);return m;
    };
    const scale=shocker?1:1.23;model.scale.setScalar(scale);
    add(model,body,0,1.36,0,.54,.65,.32);
    add(model,dark,0,.85,0,.43,.31,.29);
    add(model,body,0,2.06,-.02,.32,.38,.30);
    if(!shocker){add(model,trim,0,1.96,-.26,.30,.18,.41);add(model,dark,0,1.84,-.32,.29,.10,.33);}
    for(const sign of [-1,1]){
      add(model,shocker?dark:trim,sign*.14,2.12,-.25,.065,.055,.045);
      const arm=new THREE.Group();arm.name=sign<0?'sideBossLeftArm':'sideBossRightArm';arm.position.set(sign*.53,1.68,0);model.add(arm);
      add(arm,body,sign*.12,-.21,0,.23,.36,.24);add(arm,shocker?trim:body,sign*.15,-.65,-.06,shocker?.32:.23,.37,.28);
      add(arm,dark,sign*.15,-.96,-.06,.18,.20,.18);
      const leg=new THREE.Group();leg.name=sign<0?'sideBossLeftLeg':'sideBossRightLeg';leg.position.set(sign*.25,.85,0);model.add(leg);
      add(leg,body,0,-.24,0,.22,.33,.24);add(leg,dark,0,-.62,-.06,.20,.28,.25);add(leg,trim,0,-.78,-.14,.20,.11,.34);
    }
    return {model,mixer:null,clips:{},materials:[body,dark,trim]};
  };
  const sideBossAssetReady=new Set<BossKind>();
  const bossLoadStarted=new Map<BossKind,number>(),bossRetryAt=new Map<BossKind,number>();
  const ensureBossModelLoaded = (kind: BossKind) => {
    const now=performance.now();
    if (bossModelSlots[kind] || bossLoadingState[kind] || now<(bossRetryAt.get(kind)??0)) return;
    if(!bossLoadStarted.has(kind))bossLoadStarted.set(kind,now);
    bossLoadingState[kind] = true;
    document.documentElement.dataset[kind+'ModelState']='loading';
    const loaderPromise =
      kind==='abomination'?loadAbominationBossModel(castShadows):kind==='darkseid'?loadDec13OpponentBundle('darkseid',castShadows):kind==='shocker'||kind==='lizard'?loadSideBossModel(kind,castShadows):
      kind === 'vulture'
        ? loadVultureModel(castShadows)
        : kind === 'rhino'
        ? loadRhinoModel(castShadows)
        : kind === 'doom'
        ? loadDrDoomModel(castShadows)
        : kind === 'hulk'
        ? loadHulkHeroModel(castShadows)
        : loadVenomModel(castShadows);

    loaderPromise
      .then((bundle) => {
        if (disposed) return;
        bossModelSlots[kind] = bundle;
        for(const m of bundle.materials)bossBaseEmissive.set(m,{color:m.emissive.clone(),intensity:m.emissiveIntensity});
        const bounds=new THREE.Box3().setFromObject(bundle.model),size=bounds.getSize(new THREE.Vector3());
        let meshes=0;bundle.model.traverse(o=>{if((o as THREE.Mesh).isMesh&&(o as THREE.Mesh).geometry?.attributes.position?.count)meshes++;});
        document.documentElement.dataset[kind+'ModelMeshes']=String(meshes);
        document.documentElement.dataset[kind+'ModelHeight']=size.y.toFixed(3);
        document.documentElement.dataset[kind+'ModelState']='ready';
        if(kind==='shocker'||kind==='lizard'){sideBossAssetReady.add(kind);document.documentElement.dataset[kind+'Asset']='supplied-model';document.documentElement.dataset[kind+'Clips']=String(Object.keys(bundle.clips).length);}
        bundle.model.visible = false;
        bossGroup.add(bundle.model);
        if(kind==='shocker'||kind==='lizard'){
        if (bundle.mixer && bundle.clips.Idle_C) {
          bundle.mixer.clipAction(bundle.clips.Idle_C).play();
          bossCurrentClips[kind] = 'Idle_C';
        } else if (bundle.mixer && bundle.clips.idle) {
          bundle.mixer.clipAction(bundle.clips.idle).play();bossCurrentClips[kind]='idle';
        }
        }else{bossDrivers[kind].step(bundle,'idle',0);}
      })
      .catch(error => {
        if(disposed)return;
        if(kind==='shocker'||kind==='lizard'){
          console.error('Supplied side boss asset failed',kind,error);document.documentElement.dataset[kind+'Asset']='fallback-error';
          const bundle=makeSideBossPrototype(kind);bossModelSlots[kind]=bundle;bossGroup.add(bundle.model);bundle.model.visible=false;
        }else{
          bossLoadingState[kind]=false;bossRetryAt.set(kind,performance.now()+5000);
          document.documentElement.dataset[kind+'ModelState']='error';
          console.error('Boss model failed to load',kind,error);
        }
      });
  };

  // Load each iconic boss (Vulture, Rhino, Venom) on demand in syncBoss so active chapters get 100% bandwidth!

  // Procedural Boss Fallback silhouette (only visible for the brief fraction of a second while a boss model loads)
  const fallbackBossGroup = new THREE.Group();
  bossGroup.add(fallbackBossGroup);
  const fbArmorMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      bumpMap: textures.bumpGrid,
      bumpScale: 0.04,
      roughness: 0.34,
      metalness: 0.78,
    })
  );
  const fbCoreMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
    })
  );
  const fbBody = new THREE.Mesh(tg(new THREE.BoxGeometry(1.3, 1.5, 0.9)), fbArmorMat);
  fbBody.position.y = 1.6;
  const fbHead = new THREE.Mesh(tg(new THREE.SphereGeometry(0.4, 12, 12)), fbCoreMat);
  fbHead.position.y = 2.6;
  fallbackBossGroup.add(fbBody, fbHead);

  // Boss Telegraph Ring & Web Restraint Overlay
  const bossTelegraphRing = new THREE.Mesh(
    tg(new THREE.RingGeometry(0.88, 1.0, 32)),
    tm(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  bossTelegraphRing.rotation.x = -Math.PI / 2;
  bossTelegraphRing.position.y = 0.25;
  bossTelegraphRing.visible = false;
  root.add(bossTelegraphRing);
  const bossWarningLane=new THREE.Mesh(tg(new THREE.PlaneGeometry(1,1)),tm(new THREE.MeshBasicMaterial({color:0xf6b65a,side:THREE.DoubleSide,transparent:true,opacity:.25,depthWrite:false})));
  bossWarningLane.rotation.x=-Math.PI/2;bossWarningLane.visible=false;root.add(bossWarningLane);
  const bossWarningEdge=new THREE.Mesh(tg(new THREE.RingGeometry(.97,1,48)),tm(new THREE.MeshBasicMaterial({color:0xffb86c,transparent:true,opacity:.58,side:THREE.DoubleSide,depthWrite:false})));
  bossWarningEdge.rotation.x=-Math.PI/2;bossWarningEdge.visible=false;root.add(bossWarningEdge);

  const bossWebMesh = new THREE.Mesh(cocoonGeo, webMat);
  bossWebMesh.position.y = 1.55;
  bossWebMesh.visible = false;
  bossGroup.add(bossWebMesh);

  // --- SIGNATURE 3D PLAYSTATION VILLAIN FX ---
  // 1. Venom Erupting Obsidian-Violet Symbiote Ground Spikes (8 jagged spikes erupting on intro/slam/phase!)
  const symbioteSpikesGroup = new THREE.Group();
  const symSpikeMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x0f071c,
      emissive: 0x9333ea,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.45,
    })
  );
  const symSpikeGeo = tg(new THREE.ConeGeometry(0.42, 3.4, 5));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const rad = 2.6 + (i % 2) * 1.35;
    const sp = new THREE.Mesh(symSpikeGeo, symSpikeMat);
    sp.position.set(Math.cos(ang) * rad, 1.3, Math.sin(ang) * rad);
    sp.rotation.z = -Math.cos(ang) * 0.42;
    sp.rotation.x = Math.sin(ang) * 0.42;
    symbioteSpikesGroup.add(sp);
  }
  symbioteSpikesGroup.visible = false;
  bossGroup.add(symbioteSpikesGroup);

  // 2. Vulture Emerald Chitauri Wing-Jet Glow Thrusters
  const vultureJetsGroup = new THREE.Group();
  const vultureJetMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  const jetConeGeo = tg(new THREE.ConeGeometry(0.32, 1.85, 8));
  for (const side of [-1, 1]) {
    const jet = new THREE.Mesh(jetConeGeo, vultureJetMat);
    jet.position.set(side * 1.15, 1.45, 0.75);
    jet.rotation.x = Math.PI * 0.58;
    jet.rotation.z = -side * 0.25;
    vultureJetsGroup.add(jet);
  }
  vultureJetsGroup.visible = false;
  bossGroup.add(vultureJetsGroup);

  // 3. Boss Armor / Symbiote Shield Energy Shell (subtle translucent sphere without wireframe clutter)
  const bossShieldMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    })
  );
  const bossShieldMesh = new THREE.Mesh(tg(new THREE.SphereGeometry(1.75, 20, 16)), bossShieldMat);
  bossShieldMesh.position.y = 1.65;
  bossShieldMesh.visible = false;
  bossGroup.add(bossShieldMesh);

  // 4. Dr. Doom subtle low arcane ground sigil (avoids large floating rings cutting across the silhouette)
  const doomRingsGroup = new THREE.Group();
  const doomRingMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const doomGoldRingMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const doomOuterRing = new THREE.Mesh(tg(new THREE.RingGeometry(1.45, 1.56, 40)), doomRingMat);
  doomOuterRing.rotation.x = -Math.PI / 2;
  doomOuterRing.position.y = 0.08;
  const doomInnerRing = new THREE.Mesh(tg(new THREE.RingGeometry(0.95, 1.03, 32)), doomGoldRingMat);
  doomInnerRing.rotation.x = -Math.PI / 2;
  doomInnerRing.position.y = 0.09;
  doomRingsGroup.add(doomOuterRing, doomInnerRing);
  doomRingsGroup.visible = false;
  bossGroup.add(doomRingsGroup);

  const selectVenomClip = (action: BossState['action']): string => {
    switch (action) {
      case 'intro':
      case 'phase_transition':
        return 'Fight_Start';
      case 'stalk':
      case 'overdrive_charge':
        return 'Run_Fwd_C';
      case 'leap_slam':
      case 'volt_storm':
        return 'Smashing';
      case 'claw_combo':
      case 'volt_blink':
        return '103511_Attack01';
      case 'plasma_sweep':
      case 'hover_barrage':
        return '103521_Tentacles_01';
      case 'staggered':
        return 'Giddiness';
      case 'defeated':
        return 'Knockout';
      default:
        return 'Idle_C';
    }
  };

  const syncBoss = (boss: BossState, elapsed: number, dt = 0.016) => {
    if (!boss.active) {
      bossGroup.visible = false;
      bossTelegraphRing.visible=false;bossWarningLane.visible=false;bossWarningEdge.visible=false;
      return;
    }

    ensureBossModelLoaded(boss.kind);

    bossGroup.visible = true;
    const hoverY =
      boss.kind === 'vulture' && boss.action !== 'staggered' && boss.action !== 'defeated'
        ? 1.15 + Math.sin(elapsed * 4.5) * 0.35
        : 0;
    bossGroup.position.set(boss.position.x, boss.position.y + hoverY, boss.position.z);
    bossGroup.rotation.y = boss.yaw;

    const activeBundle = bossModelSlots[boss.kind];
    (['vulture', 'rhino', 'venom', 'doom', 'hulk','shocker','lizard','darkseid','abomination'] as BossKind[]).forEach((k) => {
      const b = bossModelSlots[k];
      if (b) b.model.visible = k === boss.kind;
    });
    // Do not leave an invisible opponent if the real model has failed or timed out.
    const loadAge=performance.now()-(bossLoadStarted.get(boss.kind)??performance.now());
    fallbackBossGroup.visible = !activeBundle && (boss.action!=='intro'||loadAge>=4000||bossRetryAt.has(boss.kind));

    // Drive Venom's skeletal animations (and any clips on Vulture/Rhino)
    if (activeBundle) {
      const introPose=boss.action==='intro'?cinematicBossMotion(boss.kind,boss.actionTimer,boss.actionDuration,bossIntroDialogue(boss.kind)[0].duration,BOSS_INTRO_SPECS[boss.kind].impactProgress):null;
      if (activeBundle.mixer) {
        if(boss.kind==='shocker'||boss.kind==='lizard'){
          const clips=activeBundle.clips;
          const desired=introPose?(introPose.motion==='fall'||introPose.motion==='land'?'leap':introPose.motion==='cast'?'aim':introPose.motion==='roar'?'claw':introPose.motion==='run'?'run':'idle'):boss.action==='stalk'||boss.action==='overdrive_charge'||boss.action==='volt_blink'?'run':
            boss.action==='leap_slam'?'leap':boss.action==='claw_combo'?'claw':boss.action==='volt_storm'?'volley':
            boss.action==='hover_barrage'?'burst':boss.action==='staggered'?'hit':boss.action==='defeated'?'ko':'idle';
          const clipName=clips[desired]?desired:clips.aim&&['volley','burst','claw'].includes(desired)?'aim':clips.idle?'idle':Object.keys(clips)[0];
          if(clipName&&clipName!==bossCurrentClips[boss.kind]){
            const old=clips[bossCurrentClips[boss.kind]??''];if(old)activeBundle.mixer.clipAction(old).fadeOut(.15);
            const next=activeBundle.mixer.clipAction(clips[clipName]);next.reset().fadeIn(.15).play();bossCurrentClips[boss.kind]=clipName;
          }
          activeBundle.mixer.update(dt);
        }else{
        const progress=boss.actionDuration>0?boss.actionTimer/boss.actionDuration:0;
        const motion=introPose?.motion??villainMotion(boss.kind,boss.action,progress);
        const motionProgress=introPose?introPose.phase:boss.kind==='vulture'&&boss.action==='leap_slam'
          ? (progress<VULTURE_LANDING_PHASE?progress/VULTURE_LANDING_PHASE:(progress-VULTURE_LANDING_PHASE)/(1-VULTURE_LANDING_PHASE))
          : progress;
        const driver=bossDrivers[boss.kind];
        driver.step(activeBundle,motion,dt,1,motionProgress,isHeavyLoop(motion)?undefined:motionProgress);
        document.documentElement.dataset.bossAnimation=driver.currentClip??'none';
        document.documentElement.dataset.bossMotion=motion;
        if(boss.kind==='hulk')document.documentElement.dataset.hulkBossAnimation=driver.currentClip??'none';
        }
      }

      if(boss.kind==='shocker'||boss.kind==='lizard'){
        const left=activeBundle.model.getObjectByName('sideBossLeftArm'),right=activeBundle.model.getObjectByName('sideBossRightArm');
        const ll=activeBundle.model.getObjectByName('sideBossLeftLeg'),rl=activeBundle.model.getObjectByName('sideBossRightLeg');
        const t=boss.actionTimer/Math.max(.01,boss.actionDuration),moving=boss.action==='stalk'||boss.action==='overdrive_charge'||boss.action==='volt_blink';
        const stride=moving?Math.sin(boss.animTime*10)*.45:0,cast=boss.action==='volt_storm'||boss.action==='hover_barrage';
        const attack=boss.action==='claw_combo'||boss.action==='leap_slam';
        if(left)left.rotation.x=cast?-1.1-Math.sin(t*Math.PI)*.45:attack?-.8+Math.sin(t*9)*.7:stride;
        if(right)right.rotation.x=cast?-1.1-Math.sin(t*Math.PI)*.45:attack?-.8-Math.sin(t*9)*.7:-stride;
        if(ll)ll.rotation.x=-stride;if(rl)rl.rotation.x=stride;
      }
      // Expressive procedural combat tilt & hit flash on real 3D boss model
      if(bossDrivers[boss.kind].currentClip&&bossDrivers[boss.kind].currentClip!==resolveHeavyClip(Object.keys(activeBundle.clips),'idle')){
        activeBundle.model.rotation.x=0;activeBundle.model.rotation.z=0;
      }else if (boss.action === 'staggered') {
        activeBundle.model.rotation.x = 0.24;
        activeBundle.model.rotation.z = Math.sin(elapsed * 18) * 0.06;
      } else if (boss.action === 'defeated') {
        activeBundle.model.rotation.x = Math.min(Math.PI * 0.48, activeBundle.model.rotation.x + dt * 3);
      } else if (boss.action === 'overdrive_charge' || boss.action === 'volt_blink') {
        activeBundle.model.rotation.x = 0.28;
        activeBundle.model.rotation.z = 0;
      } else if (boss.action === 'claw_combo' || boss.action === 'leap_slam') {
        activeBundle.model.rotation.x = Math.sin(elapsed * 14) * 0.22;
        activeBundle.model.rotation.z = Math.cos(elapsed * 12) * 0.14;
      } else {
        activeBundle.model.rotation.x = 0;
        activeBundle.model.rotation.z =
          boss.kind === 'vulture' ? Math.sin(elapsed * 3.5) * 0.12 : 0;
      }

      const flash = boss.hitFlashTimer > 0 ? 0.45 : 0;
      for (const m of activeBundle.materials) {
        if (flash > 0) {
          m.emissive.setRGB(flash, flash * 0.45, flash * 0.45);
          m.emissiveIntensity = 0.5;
        } else if (boss.kind === 'rhino') {
          m.emissive.setHex(0xf97316);
          m.emissiveIntensity = 0.5;
        } else {
          const base=bossBaseEmissive.get(m);
          if(base){m.emissive.copy(base.color);m.emissiveIntensity=base.intensity;}
          else {m.emissive.setRGB(0,0,0);m.emissiveIntensity=0;}
        }
      }
    }

    // Telegraph shockwave ring color matched to villain
    const ringMat = bossTelegraphRing.material as THREE.MeshBasicMaterial;
    ringMat.color.setHex(
      boss.kind === 'abomination'
        ? 0x84cc16
        : boss.kind === 'vulture'
        ? 0x22c55e
        : boss.kind === 'rhino'
        ? 0xf59e0b
        : boss.kind === 'doom' || boss.kind === 'hulk'
        ? 0x10b981
        : 0xa855f7
    );
    const warning=boss.telegraphType!=='none'&&boss.telegraphProgress>0.02;
    const line=warning&&(boss.telegraphType==='charge'||boss.telegraphType==='beam');
    bossWarningLane.visible=line;bossTelegraphRing.visible=warning&&!line;bossWarningEdge.visible=warning&&!line;
    const floor=(boss.telegraphGroundY??boss.position.y)+.10;
    if(line){
      const length=boss.telegraphType==='charge'?boss.actionDuration*.46*(boss.action==='volt_blink'?33:29):24;
      bossWarningLane.position.set(boss.position.x-Math.sin(boss.yaw)*length/2,floor,boss.position.z-Math.cos(boss.yaw)*length/2);
      bossWarningLane.rotation.set(-Math.PI/2,0,boss.yaw);
      bossWarningLane.scale.set(boss.telegraphRadius*1.4,length,1);
      const mat=bossWarningLane.material as THREE.MeshBasicMaterial;mat.opacity=.13+boss.telegraphProgress*.20;mat.color.copy(ringMat.color);
    }else if(warning){
      const target=boss.action==='leap_slam'?boss.targetPos:boss.position;
      bossWarningEdge.position.set(target.x,floor,target.z);bossWarningEdge.scale.setScalar(boss.telegraphRadius);
      (bossWarningEdge.material as THREE.MeshBasicMaterial).color.copy(ringMat.color);
      bossTelegraphRing.position.copy(bossWarningEdge.position);
      bossTelegraphRing.scale.setScalar(boss.telegraphRadius*(.35+.65*boss.telegraphProgress));
      ringMat.opacity=.35+boss.telegraphProgress*.35;
    }

    bossWebMesh.visible = boss.webbedAmount > 20;
    if (bossWebMesh.visible) {
      const s = 0.58 + (boss.webbedAmount / 100) * 0.65;
      bossWebMesh.scale.set(2.9*s,1.7*s,3.2*s);
    }

    // Animate signature 3D villain FX (Venom Symbiote Spikes, Vulture Wing Jets, Dr. Doom Arcane Rings, Shield)
    const showSymSpikes =
      boss.kind === 'venom' &&
      (boss.action === 'intro' ||
        boss.action === 'phase_transition' ||
        boss.action === 'leap_slam' ||
        boss.action === 'plasma_sweep');
    symbioteSpikesGroup.visible = showSymSpikes;
    if (showSymSpikes) {
      const pulse = boss.action==='leap_slam'?Math.max(.1,boss.telegraphProgress):.7+Math.abs(Math.sin(elapsed*3.8))*.18;
      symbioteSpikesGroup.scale.set(1.0 + pulse * 0.2, pulse, 1.0 + pulse * 0.2);
      symbioteSpikesGroup.rotation.y = elapsed * 0.85;
      symbioteSpikesGroup.position.y = (boss.telegraphGroundY??boss.position.y)-boss.position.y;
    }

    vultureJetsGroup.visible = boss.kind === 'vulture' && boss.action !== 'defeated';
    if (vultureJetsGroup.visible) {
      const thrust = 0.85 + Math.sin(elapsed * 26) * 0.22;
      vultureJetsGroup.scale.set(1, thrust, 1);
    }

    doomRingsGroup.visible = (boss.kind === 'doom' || boss.kind === 'abomination') && boss.action !== 'defeated' && (boss.telegraphType!=='none'||boss.action==='phase_transition'||boss.action==='intro');
    if (doomRingsGroup.visible) {
      const abom = boss.kind === 'abomination';
      doomRingMat.color.setHex(abom ? 0x84cc16 : 0x10b981);
      doomGoldRingMat.color.setHex(abom ? 0xd9f99d : 0xd97706);
      doomOuterRing.rotation.z = elapsed * 1.1;
      doomInnerRing.rotation.z = -elapsed * 1.6;
    }

    const hasShield =
      Boolean(activeBundle) &&
      boss.armorShield > 0 && boss.kind!=='rhino' &&
      boss.action !== 'staggered' &&
      boss.action !== 'defeated';
    bossShieldMesh.visible = hasShield;
    if (hasShield) {
      bossShieldMat.color.setHex(
        boss.kind === 'abomination' ? 0x84cc16 : boss.kind === 'rhino' ? 0xf59e0b : boss.kind === 'doom' ? 0x10b981 : 0xa855f7
      );
      bossShieldMat.opacity = 0.085 + Math.sin(elapsed * 3.4) * 0.025;
      bossShieldMesh.rotation.y = elapsed * 0.9;
      bossShieldMesh.rotation.x = Math.sin(elapsed * 1.4) * 0.2;
    }
  };

  // --- INTERACTIVE ENERGY CRATES (Web Pull / Throw Props) ---
  const crateMat = tm(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 })
  );
  const crateGlowMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    })
  );
  const crateMeshes = new Map<string, THREE.Group>();

  // --- CIVILIAN HOSTAGES / BYSTANDERS ---
  const civMat=tm(new THREE.MeshStandardMaterial({color:0x53636a,roughness:.86}));
  const civHeadMat=tm(new THREE.MeshStandardMaterial({color:0xb59477,roughness:1}));
  const civMarkerMat=tm(new THREE.MeshBasicMaterial({color:0xe5bc75,opacity:.67,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
  const civSafeMat=tm(new THREE.MeshBasicMaterial({color:0x84c7a4,opacity:.60,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
  const civShadowMat=tm(new THREE.MeshBasicMaterial({map:textures.contactShadow,opacity:.58,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  const civBodyGeo=tg(new THREE.CapsuleGeometry(.24,.9,4,8)),civMarkerGeo=tg(new THREE.RingGeometry(.53,.60,24)),civShadowGeo=tg(new THREE.PlaneGeometry(1.4,1.4));
  type CivilianEntry={group:THREE.Group;fallback:THREE.Group;marker:THREE.Mesh;model?:THREE.Object3D;mixer?:THREE.AnimationMixer;walk?:THREE.AnimationAction;run?:THREE.AnimationAction;idle?:THREE.AnimationAction;playing?:THREE.AnimationAction;last?:Vec3};
  const civGroups:CivilianEntry[]=[];
  let citizenTemplate:NpcTemplateItem|null=null,citizenLoading=false,lastCivFrame=0,citizenRetryAt=0;
  function disposeCitizenAsset(node:THREE.Object3D){
   const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>(),sk=new Set<THREE.Skeleton>();
   node.traverse(o=>{if(o instanceof THREE.SkinnedMesh)sk.add(o.skeleton);if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);}}});
   sk.forEach(s=>s.dispose());gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  function loadCitizen(elapsed:number){
   if(citizenLoading||citizenTemplate||elapsed<citizenRetryAt)return;
   citizenLoading=true;
   loadMissionCivilian(castShadows).then(asset=>{
    if(disposed){disposeCitizenAsset(asset.group);return;}
    citizenTemplate=asset;
    document.documentElement.dataset.missionCivilian='ready';
   }).catch(err=>{if(!disposed){citizenRetryAt=elapsed+10;document.documentElement.dataset.missionCivilian='fallback';console.warn('Mission civilian source model unavailable',err);}}).finally(()=>{citizenLoading=false;});
  }
  let lastEnemyFrame = 0;
  const syncEnemies = (enemies: EnemyState[], elapsed: number, simDt?:number,viewer?:Vec3) => {
    const dt = Math.max(0, Math.min(0.1,simDt??(elapsed-lastEnemyFrame)));
    lastEnemyFrame = elapsed;
    const aliveIds = new Set<string>();

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      let entry = enemyMap.get(e.id);
      if(viewer&&!actorWithinBudget(e.position,viewer,Boolean(entry),castShadows))continue;
      aliveIds.add(e.id);
      if (!entry) {
        entry = buildEnemyEntry(e);
        enemyMap.set(e.id, entry);
      } else if (!entry.modelAttached) {
        attachRealMeshToEnemy(entry);
      }

      if (e.aiState === 'ko' && e.koTimer <= 0.01) {
        entry.group.visible = false;
        continue;
      }
      entry.group.visible = true;
      entry.group.position.set(e.position.x, e.position.y, e.position.z);
      entry.group.rotation.y = entry.lastPosition?dampAngle(entry.group.rotation.y,e.yaw,18,dt):e.yaw;
      const moving = entry.lastPosition && dt>.001 ? Math.hypot(e.position.x - entry.lastPosition.x, e.position.z - entry.lastPosition.z) / Math.max(dt, 0.001) : 0;
      if (!entry.lastPosition) entry.lastPosition = new THREE.Vector3();
      entry.lastPosition.set(e.position.x, e.position.y, e.position.z);
      const animated = Boolean(entry.mixer && entry.clips);
      if (entry.mixer && entry.clips) {
        const armed=e.archetype==='marksman';
        const desired = e.aiState==='ko'&&e.walledToBuildingId?'idle':e.aiState==='ko'?'ko'
          :e.aiState==='stagger'||e.aiState==='launched'?'hit'
          :e.aiState==='webbed'?'idle'
          :e.aiState==='attack'?(armed?'aim':'melee')
          :e.aiState==='windup'?(armed?'aim':'melee')
          :armed&&e.aiState==='recover'?'cover'
          :moving>3?'run':moving>.5?(e.aiState==='strafe'?'strafe':'walk'):'idle';
        const fallbacks:Record<string,string[]>={hit:['idle'],melee:['aim'],cover:['aim','idle'],strafe:['walk'],run:['walk'],ko:['idle']};
        const key=[desired,...(fallbacks[desired]??[]),'idle'].find(k=>entry.clips?.[k]);
        const clip=key?entry.clips[key]:undefined;
        if(clip&&key){
          const once=key==='ko'||key==='hit'||key==='melee';
          const continuingStrike=key==='melee'&&entry.lastAiState==='windup'&&e.aiState==='attack';
          const restart=once&&!continuingStrike&&(entry.lastAiState!==e.aiState||e.animTime+.03<(entry.lastAnimTime??0));
          if(entry.currentClip!==key||restart){
            const previous=entry.currentClip&&entry.clips[entry.currentClip];
            if(previous&&entry.currentClip!==key)entry.mixer.clipAction(previous).fadeOut(.13);
            const next=entry.mixer.clipAction(clip).reset().setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,once?1:Infinity);
            next.clampWhenFinished=once;next.setEffectiveWeight(1);if(entry.currentClip&&entry.currentClip!==key)next.fadeIn(.13);next.play();entry.currentClip=key;
          }
          const action=entry.mixer.clipAction(clip);
          if(key==='melee'&&(e.aiState==='windup'||e.aiState==='attack')){
            action.enabled=true;action.paused=true;action.time=clip.duration*(e.aiState==='windup'?.55*clamp(e.telegraphProgress,0,1):.55+.45*clamp(e.stateTimer/.28,0,1));
          }else action.setEffectiveTimeScale(key==='run'?clamp(moving/6,.65,1.6):key==='walk'||key==='strafe'?clamp(moving/2,.5,1.65):1);
        }
        entry.lastAiState=e.aiState;entry.lastAnimTime=e.animTime;
        entry.mixer.update(dt);
      }

      if (e.aiState === 'ko') {
        const koProgress = clamp(1-e.koTimer/.55,0,1);
        entry.group.rotation.x = e.walledToBuildingId||entry.clips?.ko ? 0 : -koProgress * (Math.PI * 0.48);
        entry.telegraphRing.visible = false;
      } else {
        entry.group.rotation.x = 0;
        const speed = Math.hypot(e.velocity.x, e.velocity.z);
        const bob = speed > 0.6 ? Math.abs(Math.sin(elapsed * 9 + i)) * 0.08 : 0;
        entry.modelRoot.position.y = animated ? 0 : bob;
        entry.modelRoot.rotation.z = animated ? 0 :
          e.aiState === 'windup'
            ? Math.sin(elapsed * 20) * 0.14
            : speed > 0.6
            ? Math.sin(elapsed * 9 + i) * 0.06
            : 0;
        const recoil=e.aiState==='stagger'&&e.hitFlashTimer>0?Math.min(.19,e.hitFlashTimer*2.1):0;
        entry.modelRoot.rotation.x=animated?-recoil:e.aiState==='attack'?.28:-recoil;
        if(animated&&e.aiState==='launched')entry.modelRoot.rotation.x=-clamp(e.velocity.y*.022,-.16,.18);

        const moveBob = Math.sin(elapsed * 8 + i) * 0.25;
        entry.leftArm.rotation.x = e.aiState === 'windup' ? -1.8 : moveBob;
        entry.rightArm.rotation.x = e.aiState === 'windup' ? -2.1 : -moveBob;
      }

      if(entry.rifle)entry.rifle.visible=e.aiState!=='ko'&&e.aiState!=='webbed';
      if (entry.rifle && entry.rifleHands && entry.rifle.visible) {
        entry.modelRoot.updateWorldMatrix(true, false);
        entry.rifleHands[0].getWorldPosition(handA);
        const support=entry.rifleHands[1];
        if(support)support.getWorldPosition(handB);
        entry.modelRoot.worldToLocal(handA);
        if(support)entry.modelRoot.worldToLocal(handB);
        const aiming=e.aiState==='attack'||e.aiState==='windup'||e.aiState==='recover';
        rifleDir.set(0,-.12,-1);
        if(support&&aiming&&handB.distanceToSquared(handA)>.025){rifleDir.subVectors(handB,handA).normalize();if(rifleDir.z>.15)rifleDir.set(0,-.12,-1);}
        entry.rifle.position.copy(handA).addScaledVector(rifleDir,.02);
        entry.rifle.quaternion.setFromUnitVectors(rifleForward, rifleDir.normalize());
      }

      // Hit flash on both real 3D FBX materials & fallback
      const flash = Math.min(.32,e.hitFlashTimer*2.4);
      entry.bodyMat.emissive.setRGB(flash, flash * 0.8, flash * 0.8);
      for (const mm of entry.modelMaterials) {
        mm.emissive.setRGB(flash, flash * 0.45, flash * 0.45);
      }

      entry.webCocoon.visible=e.aiState==='webbed'||(e.aiState==='ko'&&!!e.walledToBuildingId&&e.koTimer>0);
      if (entry.shieldMesh) entry.shieldMesh.visible = e.shieldActive;

      if (e.aiState === 'windup' && e.telegraphProgress > 0.02) {
        entry.telegraphRing.visible = true;
        const s = 0.8 + e.telegraphProgress * 1.1;
        entry.telegraphRing.scale.setScalar(s);
      } else {
        entry.telegraphRing.visible = false;
      }

      const hpRatio = Math.max(0.001, e.hp / e.maxHp);
      entry.hpBarFill.scale.x = hpRatio;
      entry.hpBarFill.position.x = -(1 - hpRatio) * 0.5;
    }

    enemyMap.forEach((entry, id) => {
      if (!aliveIds.has(id)) {
        entry.mixer?.stopAllAction();
        if(entry.mixer)entry.mixer.uncacheRoot(entry.mixer.getRoot());
        entry.modelMaterials.forEach(m => m.dispose());
        const skeletons=new Set<THREE.Skeleton>();entry.modelRoot.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skeletons.add(o.skeleton);});skeletons.forEach(s=>s.dispose());
        root.remove(entry.group);
        enemyMap.delete(id);
      }
    });
  };

  const syncCrates = (crates: ThrowCrate[], elapsed: number, held?:{id:string;position:Vec3}) => {
    for (const cr of crates) {
      let mesh = crateMeshes.get(cr.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const box = new THREE.Mesh(crateGeo, crateMat);
        const band = new THREE.Mesh(crateBandGeo, crateGlowMat);
        mesh.add(box, band);
        root.add(mesh);
        crateMeshes.set(cr.id, mesh);
      }
      mesh.visible = cr.active;
      const pos=held?.id===cr.id?held.position:cr.position;
      mesh.position.set(pos.x,pos.y,pos.z);
      if (cr.thrown) {
        mesh.rotation.x += 0.22;
        mesh.rotation.y += 0.18;
      } else {
        mesh.rotation.set(0, Math.sin(elapsed + cr.position.x) * 0.05, 0);
      }
    }
  };

  const syncCivilians=(positions:Vec3[],savedFlags:boolean[],elapsed:number,viewer?:Vec3)=>{
   const dt=Math.max(0,Math.min(.1,elapsed-lastCivFrame));lastCivFrame=elapsed;
   const near=(p:Vec3)=>!viewer||Math.hypot(viewer.x-p.x,viewer.z-p.z)<95&&Math.abs(viewer.y-p.y)<65;
   if(positions.some(near))loadCitizen(elapsed);
   while(civGroups.length<positions.length){
    const g=new THREE.Group(),fallback=new THREE.Group(),body=new THREE.Mesh(civBodyGeo,civMat),head=new THREE.Mesh(headGeo,civHeadMat);
    body.position.y=.82;head.position.y=1.52;fallback.add(body,head);g.add(fallback);
    const ring=new THREE.Mesh(civMarkerGeo,civMarkerMat);ring.rotation.x=-Math.PI/2;ring.position.y=.065;g.add(ring);
    const shadow=new THREE.Mesh(civShadowGeo,civShadowMat);shadow.rotation.x=-Math.PI/2;shadow.position.y=.04;g.add(shadow);
    root.add(g);civGroups.push({group:g,fallback,marker:ring});
   }
   let mounted=0;
   for(let i=0;i<civGroups.length;i++){
    const entry=civGroups[i],g=entry.group,p=positions[i];
    if(!p||!near(p)){g.visible=false;entry.last=undefined;continue;}
    g.visible=true;
    if(citizenTemplate&&!entry.model){
     const model=SkeletonUtils.clone(citizenTemplate.group);g.add(model);entry.model=model;entry.fallback.visible=false;
     if(citizenTemplate.walkClip||citizenTemplate.idleClip||citizenTemplate.runClip){
      entry.mixer=new THREE.AnimationMixer(model);
      if(citizenTemplate.walkClip)entry.walk=entry.mixer.clipAction(citizenTemplate.walkClip);
      if(citizenTemplate.runClip)entry.run=entry.mixer.clipAction(citizenTemplate.runClip);
      if(citizenTemplate.idleClip)entry.idle=entry.mixer.clipAction(citizenTemplate.idleClip);
     }
    }
    const dx=entry.last?p.x-entry.last.x:0,dz=entry.last?p.z-entry.last.z:0;
    const speed=dt>.001?Math.hypot(dx,dz)/dt:0,moving=speed>.18&&speed<12;
    if(moving)g.rotation.y=dampAngle(g.rotation.y,Math.atan2(dx,dz),12,dt);
    g.position.set(p.x,p.y,p.z);entry.last={...p};entry.marker.material=savedFlags[i]?civSafeMat:civMarkerMat;
    const action=moving?(speed>2.6?entry.run??entry.walk:entry.walk)??entry.idle:entry.idle??entry.walk;
    if(action!==entry.playing){action?.reset();if(entry.playing){entry.playing.fadeOut(.16);action?.fadeIn(.16);}action?.play();entry.playing=action;}
    if(entry.walk)entry.walk.setEffectiveTimeScale(clamp(speed/1.25,.65,1.7));
    if(entry.run)entry.run.setEffectiveTimeScale(clamp(speed/3.2,.65,1.5));
    entry.mixer?.update(dt);
    if(entry.model){
     mounted++;
     // If the source contains no walk animation, retain the actual mesh with a restrained movement bob.
     entry.model.position.y=moving&&!entry.walk?Math.abs(Math.sin(elapsed*8))*.04:0;
    }
   }
   document.documentElement.dataset.missionCivilianModels=String(mounted);
  };

  // --- AUTONOMOUS 3D HOVERING SPIDER-DRONES ---
  const droneBodyMat = tm(
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.22, metalness: 0.85 })
  );
  const droneEyeMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.0,
    })
  );
  const droneCoreGeo = tg(new THREE.OctahedronGeometry(0.26, 0));
  const droneRingGeo = tg(new THREE.TorusGeometry(0.36, 0.04, 6, 16));
  const droneGroups: THREE.Group[] = [];

  const syncDrones = (drones: SpiderDroneState[], elapsed: number) => {
    while (droneGroups.length < drones.length) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(droneCoreGeo, droneBodyMat);
      core.scale.set(1.1, 0.65, 1.3);
      const eye = new THREE.Mesh(tg(new THREE.SphereGeometry(0.11, 8, 8)), droneEyeMat);
      eye.position.z = -0.22;
      const ring = new THREE.Mesh(droneRingGeo, droneEyeMat);
      ring.rotation.x = Math.PI / 2;
      g.add(core, eye, ring);
      root.add(g);
      droneGroups.push(g);
    }
    for (let i = 0; i < droneGroups.length; i++) {
      const g = droneGroups[i];
      if (i >= drones.length) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const d = drones[i];
      g.position.set(d.position.x, d.position.y, d.position.z);
      g.rotation.y = elapsed * 4 + i;
    }
  };

  return {
    root,
    syncEnemies,
    syncBoss,
    preloadBoss:ensureBossModelLoaded,
    isBossModelReady: (kind: BossKind) => kind==='shocker'||kind==='lizard'?sideBossAssetReady.has(kind):Boolean(bossModelSlots[kind]),
    syncCrates,
    syncCivilians,
    syncDrones,
    dispose: () => {
      disposed = true;
      for(const entry of civGroups){entry.mixer?.stopAllAction();if(entry.mixer)entry.mixer.uncacheRoot(entry.mixer.getRoot());entry.model?.traverse(o=>{if(o instanceof THREE.SkinnedMesh)o.skeleton.dispose();});}
      if(citizenTemplate)disposeCitizenAsset(citizenTemplate.group);
      enemyMap.forEach(entry => { entry.mixer?.stopAllAction(); entry.modelMaterials.forEach(m => m.dispose()); });
      (['vulture', 'rhino', 'venom', 'doom', 'hulk','shocker','lizard','darkseid','abomination'] as BossKind[]).forEach((k) => {
        bossModelSlots[k]?.mixer?.stopAllAction();
        bossModelSlots[k]?.materials.forEach((m) => m.dispose());
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
