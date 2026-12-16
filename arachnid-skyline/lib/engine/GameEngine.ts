import {MobileInput,shouldShowTouchControls,subscribeTouchControls,type TouchAction} from '../game/mobileInput';
import {summarizeFrameTimes} from '../game/frameMetrics';
import * as THREE from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {createOutdoorReflections} from './outdoorReflections';
import {createCityRain} from './cityRain';
import {buildInteriorScene} from './interiorScene';
import {createInteriorLayout,INTERIOR_NAMES,INTERIOR_OBJECTIVES,interiorScanProgress,CAMPAIGN_INTERIOR_BEATS,advanceInteriorBeat,interiorDeadline,interiorBossComplete,parseInterior,ROOM_CEILING,atInteriorExit,type InteriorKind} from '../game/interiorLayout';
import type {
  CombatEvent,
  CampaignCheckpoint,
  GadgetId,
  GameMode,
  GameScreenState,
  HudSnapshot,
  InputState,
  KeyBindings,
  PlayableHeroId,
  PlayerState,
  RunSummary,
  SkillId,
  StoryChapterId,
  SuitId,
  Vec3,
  WeatherMode,
} from '../game/types';
import {footprintContains} from '../game/buildingFootprints';
import { generateCityLayout, nearbyBuildings, raycastCity, type CityLayout } from '../game/cityData';
import { safeCameraPosition, gameplayFov,cameraFraming } from '../game/presentation';
import {renderScaleStep,shadowCadence} from '../game/renderBudget';
import {finisherView} from '../game/combatPolish';
import {
  createInitialPlayerState,
  getTraversalLabel,
  stepPlayerPhysics,
} from '../game/physics';
import {
  applyProgressionToWorld,
  createInitialCombatWorld,
  createBossState,
  hasSkill,
  jumpToStoryChapter,
  stepCombatAndAI,
  createEnemy,grantXp,
  type WorldCombatState,
} from '../game/combat';
import {
  GADGET_CATALOG,
  getHeroMeta,
  getLevelFromXp,
  getSuitMeta,
  HERO_CATALOG,
  SKILL_CATALOG,
} from '../game/gadgetsAndStory';
import { clamp, damp, dampAngle, horizDistVec3, normalizeVec3, subVec3 } from '../game/math';
import { loadKeyBindings, loadSaveData, saveProgress } from '../game/storage';
import { createCampaignProgress,beginFinaleRelay,campaignInteriorFor,campaignPuzzleOrder,TOTAL_CAMPAIGN_OPERATIONS,CAMPAIGN_OPERATIONS,finish as finishCampaignOperation } from '../game/campaignOperations';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { buildCityScene, type CitySceneHandle } from './cityBuilder';
import { buildManhattanPreviewScene } from './manhattanPreview';
import { createManhattanPreviewLayout } from '../game/manhattanData';
import { createHeroRig, type HeroRig } from './characterRig';
import { createActorsVisualManager, type ActorsVisualManager } from './enemyRig';
import { createVfxSystem, type VfxSystem } from './vfx';
import { ProceduralAudio } from './audio';
import type {AudioSettings} from '../game/audioSettings';
import { chooseMusicCue,combatMusicUntil,stabilizeMusicCue,type MusicCue } from '../game/musicDirector';
import {appendRadioLine,bossPhaseLine,chapterBridgeLine,EPILOGUE_DURATION,epilogueLineAt} from '../game/storyRadio';
import {CITY_ACTIVITIES,canStartSideActivity,resolveInteriorActivity,queueSideStory,clearSideStoryRadio,startSideActivity,tickSideActivity,recordSideResult,sideWaypoint,sideHud,clearSideEnemies,type SideRun,type SideRecords} from '../game/sideActivities';
import { BossCinematicDirector } from './cinematicCutscene';

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onScreenChange: (screen: GameScreenState, summary?: RunSummary) => void;
  onOpenArmory?: () => void;
  onOpenMap?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface WeatherPreset {
  bg: number;
  fogColor: number;
  fogDensity: number;
  topColor: number;
  midColor: number;
  horizonColor: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  bloomStrength: number;
}

const WEATHER_PRESETS: Record<WeatherMode, WeatherPreset> = {
  sunset: {
    bg: 0xc9a384,
    fogColor: 0xb8b2ad,
    fogDensity: 0.00072,
    topColor: 0x3b78b3,
    midColor: 0x92bddb,
    horizonColor: 0xf0cfa8,
    sunDir: [0.55, 0.39, 0.35],
    hemiSky: 0xbcd6eb,
    hemiGround: 0x6f675e,
    hemiIntensity: 0.72,
    sunColor: 0xffd7a8,
    sunIntensity: 2.55,
    rimColor: 0xaad0f5,
    rimIntensity: 0.42,
    exposure: 0.98,
    bloomStrength: 0.18,
  },
  night: {
    bg: 0x0b1224,
    fogColor: 0x0d1730,
    fogDensity: 0.0023,
    topColor: 0x030611,
    midColor: 0x0e1d3b,
    horizonColor: 0x29416b,
    sunDir: [-0.4, 0.65, -0.35],
    hemiSky: 0x5281d4,
    hemiGround: 0x394359,
    hemiIntensity: 0.72,
    sunColor: 0xa6c5ef,
    sunIntensity: 0.56,
    rimColor: 0x7cb3f2,
    rimIntensity: 0.48,
    exposure: 1.16,
    bloomStrength: 0.24,
  },
  rain: {
    bg: 0x1b2434,
    fogColor: 0x202b3d,
    fogDensity: 0.0030,
    topColor: 0x0c1320,
    midColor: 0x1e2c42,
    horizonColor: 0x3d4e68,
    sunDir: [-0.2, 0.75, 0.25],
    hemiSky: 0x84a0c4,
    hemiGround: 0x1d2432,
    hemiIntensity: 0.56,
    sunColor: 0xd5e0ec,
    sunIntensity: 0.85,
    rimColor: 0x8fb5d6,
    rimIntensity: 0.34,
    exposure: 1.03,
    bloomStrength: 0.22,
  },
};

export class GameEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private readonly highQuality: boolean;
  private readonly reducedMotion: boolean;
  private shadowHz=24;
  private renderScale = 1;
  private maxRenderScale = 1;
  private lastShadowSnapX = NaN;
  private lastShadowSnapY = NaN;
  private lastShadowSnapZ = NaN;
  private lastTelemetryAt = -1;
  private telemetryCache: Record<string, string> = {};
  private _crateWrist = new THREE.Vector3();
  private perfSeconds = 0;
  private perfFrames = 0;
  private fastWindows = 0;
  private perfWorst=0;
  private perfLongFrames=0;
  private perfFrameTimes:number[]=[];
  private perfSampleId=0;
  private scene: THREE.Scene;
  private interior:InteriorKind|null=null;
  private interiorEncounter=false;
  private interiorScan=0;
  private interiorBeat=0;
  private interiorBeatTime=0;
  private interiorCleared=false;
  private interiorReentryAt=0;
  private campaignExterior:{city:CityLayout;scene:CitySceneHandle;world:WorldCombatState;returnAt:Vec3;hero:PlayableHeroId;hp:number}|null=null;
  private outdoorReflections:ReturnType<typeof createOutdoorReflections>;
  private photographicEnvironment:THREE.WebGLRenderTarget|null=null;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private skyDome: THREE.Mesh;
  private cityRain:ReturnType<typeof createCityRain>;
  private weatherBlendRemaining=0;
  private weatherStart:WeatherPreset|null=null;

  private textures: ProceduralTextureSet;
  private city: CityLayout;
  private cityScene: CitySceneHandle;
  private heroRig: HeroRig;
  private actorsMgr: ActorsVisualManager;
  private vfx: VfxSystem;
  private audio: ProceduralAudio;

  private screen: GameScreenState = 'title';
  private mode: GameMode = 'campaign';
  private mapWorldInitialized=false;
  private streamHoldFrames=0;
  private streamHoldSeconds=0;
  private mapRenderedFrames=0;
  private queuedChapter:{id:StoryChapterId;skipIntro:boolean}|null=null;
  private resumeCheckpoint:CampaignCheckpoint|null=null;
  private lastCheckpointKey='';
  private weatherMode: WeatherMode = 'sunset';
  private gadgetWheelOpen = false;
  private customModelObjectUrl: string | null = null;
  private lightningFlash = 0;
  private nextLightningTimer = 7.5;

  private player: PlayerState;
  private combatWorld: WorldCombatState;
  private bindings: KeyBindings;
  private bestScore: number;

  // Input tracking (held vs single-frame justPressed edges)
  private touchInput=new MobileInput();
  private mobileControls=false;
  private unsubTouchControls: (() => void) | null = null;
  private keysDown = new Set<string>();
  private justPressedKeys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private mouseLeftPressed = false;
  private mouseRightPressed = false;
  private gamepadButtons = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Camera rig state
  private camYaw = 0;
  private camPitch = 0.22;
  private camPos = new THREE.Vector3(0, 6, 58);
  private camLook = new THREE.Vector3(0, 2, 42);
  private camFov = 64;
  private camRoll = 0;
  private lastTouchLookAt = -Infinity;

  // Loop & timing state
  private disposed = false;
  private contextLost = false;
  private frameId = 0;
  private lastTimestamp = 0;
  private elapsed = 0;
  private runActiveSeconds=0;
  private lastClockSave=0;
  private hudEmitAccum = 0;

  // Pre-allocated scratch math objects (zero GC per frame)
  private readonly _wristPos = new THREE.Vector3();
  private readonly _leftWrist = new THREE.Vector3();
  private readonly _rightWrist = new THREE.Vector3();
  private readonly _desiredCamPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _events: CombatEvent[] = [];

  private resizeObserver: ResizeObserver | null = null;
  private readonly cinematic = new BossCinematicDirector();
  private combatMusicHold=0;
  private musicCue:MusicCue='none';
  private musicCueSince=0;
  private radioSeen=new Set<string>();
  private radioChapter:StoryChapterId=1;
  private epilogueElapsed=-1;
  private sideRun:SideRun|null=null;
  private sideSelected=0;
  private sideRecords:SideRecords={};
  private campaignCompleted=false;

  constructor(container: HTMLElement, callbacks: GameEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    const quality=new URLSearchParams(window.location.search).get('quality');
    this.highQuality = !this.isSoftwareGl && quality!=='low'&&(quality==='high'||window.matchMedia('(pointer:fine)').matches);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.bindings = loadKeyBindings();
    const initialSave = loadSaveData();
    this.bestScore = initialSave.bestScore;
    this.weatherMode = initialSave.weatherMode;
    this.audio = new ProceduralAudio();

    // --- Renderer Setup (Three.js r160+ PBR + Software-WebGL Guard) ---
    const dpr = window.devicePixelRatio || 1;
    const mobile=window.matchMedia('(pointer:coarse)').matches;this.mobileControls=shouldShowTouchControls();
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.highQuality && !mobile && !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const initRect = container.getBoundingClientRect();
    const initW = Math.max(1, initRect.width || window.innerWidth);
    const initH = Math.max(1, initRect.height || window.innerHeight);
    const desktop4kCap = Math.min(2.0, Math.sqrt((3840 * 2160) / Math.max(1, initW * initH)));
    this.maxRenderScale = quality === 'low'
      ? (mobile ? 0.72 : 0.85)
      : this.highQuality
        ? Math.min(Math.max(dpr, quality === 'high' ? 2.0 : 1.75), Math.max(1.25, desktop4kCap))
        : (mobile ? Math.min(dpr, 0.85) : Math.min(dpr, 1.0));
    document.documentElement.dataset.mobileProfile=mobile?'touch-performance':'desktop';
    this.renderScale = this.isSoftwareGl ? 0.75 : this.maxRenderScale;
    this.renderer.setPixelRatio(this.renderScale);
    document.documentElement.dataset.nycRenderQuality=this.highQuality?'hardware-shadows':'performance';
    this.renderer.shadowMap.enabled = this.highQuality;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate=false;
    this.renderer.shadowMap.needsUpdate=true;

    const rect = container.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    // --- Scene, Atmospheric Fog & Studio RoomEnvironment Reflections ---
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc9a384);
    this.scene.fog = new THREE.FogExp2(0xcba789, 0.0021);

    this.outdoorReflections=createOutdoorReflections(this.renderer);
    this.scene.environment=this.outdoorReflections.get(this.weatherMode);

    this.camera = new THREE.PerspectiveCamera(64, w / h, 0.2, this.highQuality?1150:850);

    // Procedural Sky Dome (dynamically tinted by WeatherMode)
    this.skyDome = this.createSkyDome();
    this.scene.add(this.skyDome);
    this.cityRain=createCityRain(this.highQuality);this.scene.add(this.cityRain.root);

    // --- 3-Point Warm/Cool Lighting Rig ---
    this.hemiLight = new THREE.HemisphereLight(0x88bae8, 0x45352d, 0.92);
    this.hemiLight.position.set(0, 120, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe0b2, 2.15);
    this.sunLight.position.set(110, 135, 75);
    this.sunLight.castShadow = this.highQuality;
    const shadowSize = this.highQuality && !mobile ? 2048 : this.highQuality ? 1024 : 512;
    this.sunLight.shadow.mapSize.width = shadowSize;
    this.sunLight.shadow.mapSize.height = shadowSize;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 340;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    this.rimLight.position.set(-90, 70, -110);
    this.scene.add(this.rimLight);

    // Render directly: no full-screen bloom or extra render targets.

    // --- Build Midtown Harbor District, Hero, Enemies, Dual Bosses & VFX ---
    this.textures = createProceduralTextures(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    const mapParams=new URLSearchParams(window.location.search);
    this.interior=parseInterior(mapParams.get('interior'));
    this.interiorEncounter=Boolean(this.interior&&mapParams.get('encounter')==='1'&&!mapParams.get('mission'));
    const manhattan=mapParams.get('map')!=='legacy';
    this.city = this.interior?createInteriorLayout(this.interior):manhattan ? createManhattanPreviewLayout() : generateCityLayout();
    if (manhattan){
      this.mode='freeswing';
      // Explicit free-roam landmark tour entry, on a surveyed open street location.
      if(!this.interior&&mapParams.get('landmark')==='empire'&&mapParams.get('mode')==='freeswing')this.city.spawnPos={x:-480,y:0,z:900};
    }
    this.cityScene = this.interior?buildInteriorScene(this.interior,this.highQuality):manhattan
      ? buildManhattanPreviewScene(this.city, this.textures, this.highQuality)
      : buildCityScene(this.city, this.textures, this.highQuality, this.highQuality);
    this.scene.add(this.cityScene.root);

    // World construction clears transient decals, so VFX must exist before the first world.
    this.vfx = createVfxSystem(this.highQuality,this.reducedMotion);
    this.scene.add(this.vfx.root);

    this.player = createInitialPlayerState(this.city.spawnPos, this.city.spawnYaw);
    this.combatWorld = this.createWorld(this.mode);
    applyProgressionToWorld(this.combatWorld, this.player, {
      xp: initialSave.xp,
      skillPoints: initialSave.skillPoints,
      unlockedSkills: initialSave.unlockedSkills,
      activeSuit: initialSave.activeSuit,
    });

    this.heroRig = createHeroRig(this.textures, this.highQuality);
    this.heroRig.setSuit(initialSave.activeSuit);
    this.scene.add(this.heroRig.root, this.heroRig.contactShadow);

    this.actorsMgr = createActorsVisualManager(this.textures, this.highQuality);
    this.scene.add(this.actorsMgr.root);

    // Apply persisted weather/time-of-day preset
    this.applyWeatherPreset(this.weatherMode, false);
    void this.loadPhotographicEnvironment();

    // Position Scarlet Weaver heroically on Midtown Helipad Tower for the Title Screen Vista
    this.stageHeroForTitle();
    this.syncVisuals(0.016);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(790, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1f4978) },
        midColor: { value: new THREE.Color(0x6e9bc5) },
        horizonColor: { value: new THREE.Color(0xe6b486) },
        sunDir: { value: new THREE.Vector3(0.55, 0.42, 0.35).normalize() },
        sunStrength: {value:1},
        cloudCover: {value:.34},
        cloudTime: {value:0},
        cloudTint: {value:new THREE.Color(0xe4d6c5)},
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
          gl_Position.z = gl_Position.w * 0.99999;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform float sunStrength;
        uniform float cloudCover;
        uniform float cloudTime;
        uniform vec3 cloudTint;
        varying vec3 vWorldPos;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.32, h));
          col = mix(col, topColor, smoothstep(0.28, 0.85, h));
          vec2 q=dir.xz/max(.16,dir.y+.18)*2.3+vec2(cloudTime*.008,cloudTime*.003);
          float clouds=noise(q)*.57+noise(q*2.03+7.)*.28+noise(q*4.1-3.)*.15;
          float cover=smoothstep(1.-cloudCover,1.-cloudCover+.16,clouds)*smoothstep(.025,.16,h);
          col=mix(col,cloudTint*(.76+.24*clouds),cover*.68);
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.88, 0.72) * pow(sunDot, 160.0) * 0.62 * sunStrength;
          col += vec3(1.0, 0.78, 0.56) * pow(sunDot, 10.0) * 0.14 * sunStrength;
          col += horizonColor * (1.0 - smoothstep(0.0, 0.14, h)) * 0.12;
          float stars = smoothstep(0.9965, 0.9998, hash(floor(dir.xz / max(0.18, h + 0.25) * 420.0))) * smoothstep(0.15, 0.55, h);
          col += vec3(0.85, 0.92, 1.0) * stars * (1.0 - sunStrength) * 0.75;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  private async loadPhotographicEnvironment(){
    try{const r=await fetch('/models/city/detail/manifest.json');if(!r.ok)return;const records=await r.json() as {name:string;ready:boolean;file?:string}[];const record=records.find(a=>a.name==='sunsetHDR'&&a.ready);if(!record?.file||this.disposed)return;
      const t=await new RGBELoader().loadAsync('/models/city/detail/'+record.file);if(this.disposed){t.dispose();return;}
      const pmrem=new THREE.PMREMGenerator(this.renderer);this.photographicEnvironment=pmrem.fromEquirectangular(t);t.dispose();pmrem.dispose();document.documentElement.dataset.nycHDRI='ready';
      if(!this.interior&&this.weatherMode==='sunset'){this.scene.environment=this.photographicEnvironment.texture;this.scene.environmentIntensity=.94;}
    }catch(e){console.warn('Photographic lighting fallback',e);}
  }
  private applyWeatherPreset(mode: WeatherMode, persist: boolean): void {
    const previous=this.weatherMode;
    this.weatherMode = mode;
    document.documentElement.dataset.nycWeather=mode;
    this.weatherStart=persist&&!this.interior&&previous!==mode?WEATHER_PRESETS[previous]:null;
    this.weatherBlendRemaining=this.weatherStart?2.4:0;
    this.lightningFlash=0;
    document.documentElement.dataset.nycWeatherSettled=this.weatherStart?'false':'true';
    const p = WEATHER_PRESETS[mode];
    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);

    const skyMat = this.skyDome.material as THREE.ShaderMaterial;
    skyMat.uniforms.topColor.value.setHex(p.topColor);
    skyMat.uniforms.midColor.value.setHex(p.midColor);
    skyMat.uniforms.horizonColor.value.setHex(p.horizonColor);
    skyMat.uniforms.sunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();

    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.rimLight.color.setHex(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    this.renderer.toneMappingExposure = p.exposure;
    this.renderer.shadowMap.needsUpdate=this.highQuality;
    this.scene.environment=!this.interior&&mode==='sunset'&&this.photographicEnvironment?this.photographicEnvironment.texture:this.outdoorReflections.get(mode);
    this.scene.environmentIntensity=mode==='night'?.48:mode==='rain'?.9:.92;
    skyMat.uniforms.sunStrength.value=mode==='sunset'?1:mode==='rain'?.08:0;
    skyMat.uniforms.cloudCover.value=mode==='rain'?.76:mode==='night'?.24:.36;
    skyMat.uniforms.cloudTint.value.setHex(mode==='rain'?0x647586:mode==='night'?0x142039:0xe9d7c3);

    if(this.interior){this.skyDome.visible=false;this.scene.background=new THREE.Color(0x161e24);this.scene.fog=new THREE.FogExp2(0x161e24,.009);this.hemiLight.color.setHex(0xc4d0d9);this.hemiLight.groundColor.setHex(0x6d695e);this.hemiLight.intensity=.54;this.sunLight.intensity=.22;this.sunLight.castShadow=false;this.rimLight.intensity=.24;this.scene.environmentIntensity=.48;this.renderer.toneMappingExposure=1.06;}
    this.cityScene.setWeatherMode(mode);
    if(this.weatherStart)this.updateWeatherBlend(0);

    if (persist) {
      saveProgress({ weatherMode: mode });
      this.emitHud();
    }
  }

  private updateWeatherBlend(dt:number):void{
    if(!this.weatherStart||this.interior)return;
    const a=this.weatherStart,b=WEATHER_PRESETS[this.weatherMode];this.weatherBlendRemaining=Math.max(0,this.weatherBlendRemaining-dt);
    const t=1-this.weatherBlendRemaining/2.4,k=t*t*(3-2*t),mix=(x:number,y:number)=>x+(y-x)*k;
    const color=(out:THREE.Color,x:number,y:number)=>out.setHex(x).lerp(new THREE.Color(y),k);
    const sky=(this.skyDome.material as THREE.ShaderMaterial).uniforms;
    color(sky.topColor.value,a.topColor,b.topColor);color(sky.midColor.value,a.midColor,b.midColor);color(sky.horizonColor.value,a.horizonColor,b.horizonColor);
    if(this.scene.fog instanceof THREE.FogExp2){color(this.scene.fog.color,a.fogColor,b.fogColor);this.scene.fog.density=mix(a.fogDensity,b.fogDensity);}
    color(this.hemiLight.color,a.hemiSky,b.hemiSky);color(this.hemiLight.groundColor,a.hemiGround,b.hemiGround);this.hemiLight.intensity=mix(a.hemiIntensity,b.hemiIntensity);
    color(this.sunLight.color,a.sunColor,b.sunColor);this.sunLight.intensity=mix(a.sunIntensity,b.sunIntensity);color(this.rimLight.color,a.rimColor,b.rimColor);this.rimLight.intensity=mix(a.rimIntensity,b.rimIntensity);this.renderer.toneMappingExposure=mix(a.exposure,b.exposure);
    if(this.weatherBlendRemaining<=0){this.weatherStart=null;document.documentElement.dataset.nycWeatherSettled='true';}
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.applyWeatherPreset(mode, true);
  }

  public selectGadget(id: GadgetId): void {
    this.combatWorld.activeGadget = id;
    this.gadgetWheelOpen = false;
    this.emitHud();
  }

  public setGadgetWheelOpen(open: boolean): void {
    if (this.screen !== 'playing') {
      this.gadgetWheelOpen = false;
      return;
    }
    this.gadgetWheelOpen = open;
    if (open && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public equipArmor(choice:'mark7'|'buster'):void {
    if(this.interior)return;
    this.heroRig.setArmor(choice);
    this.setPlayableHero('hulkbuster',false);
    this.emitHud();
  }

  public equipSuit(suitId: SuitId): void {
    if(this.player.activeHero!=='spiderman')this.setPlayableHero('spiderman',false);
    if(this.player.activeHero!=='spiderman')return;
    if(suitId==='velocity_mk2')suitId='advanced_scarlet'; // migrate legacy saved/caller IDs
    this.combatWorld.activeSuit = suitId;
    this.heroRig.setSuit(suitId);
    const meta = getSuitMeta(suitId);
    this.combatWorld.banner = {
      title: `SUIT EQUIPPED · ${meta.name.toUpperCase()}`,
      subtitle: `Suit Power [V]: ${meta.powerName}`,
      accent: 'cyan',
      timer: 3.0,
    };
    saveProgress({ activeSuit: suitId });
    this.emitHud();
  }

  public setPlayableHero(heroId: PlayableHeroId, announce = true): void {
    if(this.interior&&heroId!=='spiderman')return;
    if ((this.combatWorld.boss.active && this.combatWorld.boss.kind === 'hulk'||this.combatWorld.campaignProgress?.finale) && heroId !== 'hulkbuster') return;
    if (this.player.activeHero === heroId) return;
    const prevRatio = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    const held=this.combatWorld.crates.find(c=>c.id===this.player.heldCrateId);
    if(held)held.pulled=false;
    this.player.heldCrateId=undefined;this.player.heavyPose=undefined;
    this.player.activeHero = heroId;
    this.player.swing.active = false;
    this.player.wall.active = false;
    this.player.webZip.active = false;
    this.player.isFlying = false;
    this.player.heroSpecialCooldown = 0;

    const meta = getHeroMeta(heroId);
    const titaniumBonus = hasSkill(this.combatWorld, 'titanium_weave') ? 40 : 0;
    this.player.maxHp = meta.baseMaxHp + titaniumBonus;
    this.player.hp = Math.max(
      Math.round(this.player.maxHp * 0.35),
      Math.min(this.player.maxHp, Math.round(prevRatio * this.player.maxHp))
    );

    this.heroRig.setHero(heroId);

    if (announce) {
      this.combatWorld.cameraTrauma = Math.min(1, this.combatWorld.cameraTrauma + 0.35);
      this.vfx.spawnFromEvent({
        type:
          heroId === 'hulk'
            ? 'hulk_roar'
            : heroId === 'hulkbuster'
            ? 'repulsor_blast'
            : 'suit_power',
        position: { ...this.player.position },
        intensity: 1.5,
      });
      if (heroId === 'hulk') this.audio.playHulkRoar();
      else if (heroId === 'hulkbuster') this.audio.playRepulsor(1.2);
      else this.audio.playWebThwip(1.1);

      this.combatWorld.banner = {
        title: `HERO ACTIVE · ${meta.name.toUpperCase()}`,
        subtitle: `${meta.alias} · [Q] ${meta.specialName} · [V] ${meta.ultimateName}`,
        accent: heroId === 'hulk' ? 'gold' : heroId === 'hulkbuster' ? 'cyan' : 'crimson',
        timer: 3.4,
      };
    }

    saveProgress({ activeHero: heroId });
    this.emitHud();
  }

  public cyclePlayableHero(): void {
    const idx = HERO_CATALOG.findIndex((h) => h.id === this.player.activeHero);
    if (this.combatWorld.boss.active && this.combatWorld.boss.kind === 'hulk') return;
    const next = HERO_CATALOG[(idx + 1) % HERO_CATALOG.length];
    this.setPlayableHero(next.id, true);
  }

  private syncMusicForState():void{
    if(this.epilogueElapsed>=0&&this.screen==='playing'){this.audio.setMusicTrack('sunset');document.documentElement.dataset.musicCue='sunset';return;}
    const w=this.combatWorld,p=this.player;
    const threat=w.enemies.some(e=>e.hp>0&&e.aiState!=='ko'&&Math.abs(e.position.y-p.position.y)<9&&horizDistVec3(e.position,p.position)<22&&e.aiState!=='patrol');
    this.combatMusicHold=combatMusicUntil(w.elapsedSec,this.combatMusicHold,threat);
    const boss=w.boss.active&&w.boss.action!=='defeated'?w.boss:null;
    // Operation context remains optional so this patch also works with the classic campaign.
    // Exterior travel should not be scored as stealth for the entire city.
    const nearObjective=!!w.mission.waypoint&&horizDistVec3(p.position,w.mission.waypoint)<65;
    const objective=this.interior||nearObjective?w.mission.operation?.kind:undefined;
    const cue=chooseMusicCue({playing:this.screen==='playing',boss:boss?.kind??null,bossPhase:boss?.phase??0,bossMaxPhases:boss?.maxPhases??1,cinematic:this.cinematic.isActive(),threat:threat||w.elapsedSec<this.combatMusicHold,weather:this.weatherMode,swinging:p.swing.active,objective});
    const next=stabilizeMusicCue(this.musicCue,cue,this.elapsed-this.musicCueSince);
    if(next!==this.musicCue){this.musicCue=next;this.musicCueSince=this.elapsed;}
    this.audio.setMusicTrack(next);
    document.documentElement.dataset.musicCue=next;
  }

  public unlockSkill(skillId: SkillId): boolean {
    if (this.combatWorld.unlockedSkills.includes(skillId)) return false;
    const meta = SKILL_CATALOG.find((s) => s.id === skillId);
    if (!meta || this.combatWorld.skillPoints < meta.cost) return false;

    const nextSkills = [...this.combatWorld.unlockedSkills, skillId];
    const nextPoints = this.combatWorld.skillPoints - meta.cost;
    applyProgressionToWorld(this.combatWorld, this.player, {
      xp: this.combatWorld.xp,
      skillPoints: nextPoints,
      unlockedSkills: nextSkills,
      activeSuit: this.combatWorld.activeSuit,
    });
    saveProgress({
      xp: this.combatWorld.xp,
      skillPoints: this.combatWorld.skillPoints,
      unlockedSkills: this.combatWorld.unlockedSkills,
    });
    this.emitHud();
    return true;
  }

  public async loadCustomHeroModel(file: File): Promise<string> {
    if (this.customModelObjectUrl) {
      URL.revokeObjectURL(this.customModelObjectUrl);
    }
    const url = URL.createObjectURL(file);
    this.customModelObjectUrl = url;
    await this.heroRig.loadCustomModel(url, file.name);
    this.emitHud();
    return file.name;
  }

  public clearCustomHeroModel(): void {
    if (this.customModelObjectUrl) {
      URL.revokeObjectURL(this.customModelObjectUrl);
      this.customModelObjectUrl = null;
    }
    this.heroRig.clearCustomModel();
    this.emitHud();
  }

  public jumpToChapter(chapterId: StoryChapterId, skipIntro = false,encounter?:'doom'): void {
    if(this.campaignExterior)this.leaveCampaignInterior(false);
    if(this.interior)return;
    if(this.city.mapKind==='manhattan-preview'&&!this.mapWorldInitialized){this.queuedChapter={id:chapterId,skipIntro};return;}
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.mode = 'campaign';
    this.combatWorld.mode = 'campaign';
    this.sideRun=null;
    this.cinematic.reset();this.radioSeen.clear();this.radioChapter=chapterId;this.combatMusicHold=0;
    const dest = jumpToStoryChapter(this.combatWorld, this.player, this.city, chapterId,encounter);
    if(chapterId===7)this.setPlayableHero('spiderman',false);
    if ((this.combatWorld.boss.kind === 'hulk'||encounter==='doom') && this.combatWorld.boss.active) this.setPlayableHero('hulkbuster', false);
    this.camYaw = 0;
    this.camPitch = 0.22;
    this.camPos.set(dest.x, dest.y + 3.6, dest.z + 8.5);
    this.camLook.set(dest.x, dest.y + 2.0, dest.z - 8);

    // Launch PlayStation-style real-time 3D Villain Entrance Cutscene for Vulture, Rhino, Venom & Dr. Doom!
    if (
      (chapterId === 2 || chapterId === 3 || chapterId === 5 || chapterId === 6 || chapterId === 7) &&
      this.combatWorld.boss.active &&
      !skipIntro && chapterId!==7
    ) {
      this.prepareCinematicGround();
      this.cinematic.start(this.combatWorld.boss.kind, this.combatWorld.boss,this.city.groundHeightAt?.(this.combatWorld.boss.position.x,this.combatWorld.boss.position.z)??0,Boolean(this.interior));
      this.actorsMgr.preloadBoss(this.combatWorld.boss.kind);
      const firstFrame = this.cinematic.update(0.016, this.combatWorld.boss, this.player,this.actorsMgr.isBossModelReady(this.combatWorld.boss.kind));
      this.camPos.copy(firstFrame.cameraPos);
      this.camLook.copy(firstFrame.cameraLook);
      this.camera.fov = firstFrame.fov;
      this.camera.updateProjectionMatrix();
      this.audio.playCutsceneSting();
    } else {
      this.cinematic.skip(this.combatWorld.boss);
    }

    this.syncMusicForState();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.syncVisuals(0.016);
    this.emitHud();
  }

  private prepareCinematicGround():void{
    const p=this.player,pos=p.position;
    let support=this.city.groundHeightAt?.(pos.x,pos.z)??0;
    for(const b of nearbyBuildings(this.city.buildings,pos.x,pos.z,2)){
      if(pos.x<b.minX||pos.x>b.maxX||pos.z<b.minZ||pos.z>b.maxZ||b.maxY>pos.y+.05)continue;
      if(!b.footprint||footprintContains(pos.x,pos.z,b.footprint))support=Math.max(support,b.maxY);
    }
    p.groundY=Math.min(pos.y,support);
  }
  public skipCinematicIntro(): void {
    if (!this.cinematic.isActive()) return;
    this.cinematic.skip(this.combatWorld.boss);
    this.player.cinematicPose=undefined;
    this.clearInputs();this.syncMusicForState();
    this.camFov = 63;
    this.camera.fov = 63;
    this.camera.updateProjectionMatrix();
    const p = this.player.position,b=this.combatWorld.boss.position;
    this.camYaw=Math.atan2(p.x-b.x,p.z-b.z);
    this.camPitch=.22;
    const sin=Math.sin(this.camYaw),cos=Math.cos(this.camYaw);
    const anchor={x:p.x,y:p.y+1.8,z:p.z};
    const safe=safeCameraPosition(anchor,{x:p.x+sin*8.6,y:p.y+3.4,z:p.z+cos*8.6},this.city);
    this.camPos.set(safe.x,safe.y,safe.z);
    this.camLook.set(p.x-sin*2,p.y+1.8,p.z-cos*2);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.emitHud();
  }

  private stageHeroForTitle(): void {
    if(this.city.mapKind==='manhattan-preview'){
      this.player.position={...this.city.spawnPos};this.player.groundY=this.city.spawnPos.y;this.player.grounded=true;
      this.camPos.set(this.player.position.x-4,this.player.position.y+5,this.player.position.z+8);
      this.camLook.set(this.player.position.x,this.player.position.y+2,this.player.position.z);
      this.camera.position.copy(this.camPos);this.camera.lookAt(this.camLook);return;
    }
    // Perched heroically on the southwest corner of Midtown Helipad Tower overlooking Grand Ave & Central Spire
    this.player.position = { x: 18.8, y: 44.0, z: -19.5 };
    this.player.groundY = 44.0;
    this.player.grounded = true;
    this.player.yaw = 0.65;
    this.player.animState = 'idle';

    // Immediately snap camera to unobstructed vista framing Scarlet Weaver on right third
    this.camPos.set(14.8, 45.7, -14.6);
    this.camLook.set(17.4, 45.1, -20.5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private navigationTarget: {x:number;z:number;label:string}|null=null;
  public setNavigationTarget(target:{x:number;z:number;label:string}|null):void{
    if(!target){this.navigationTarget=null;return;}
    if(this.interior||!Number.isFinite(target.x)||!Number.isFinite(target.z))return;
    const b=this.city.worldBounds??{minX:-this.city.worldHalfSize,maxX:this.city.worldHalfSize,minZ:-this.city.worldHalfSize,maxZ:this.city.worldHalfSize};
    if(target.x<b.minX||target.x>=b.maxX||target.z<b.minZ||target.z>=b.maxZ||this.city.landAt&&!this.city.landAt(target.x,target.z))return;
    this.navigationTarget={...target};
  }
  public getCityLayout(): CityLayout {
    return this.city;
  }

  public getKeyBindings(): KeyBindings {
    return { ...this.bindings };
  }

  public updateKeyBindings(next: KeyBindings): void {
    this.bindings = { ...next };
  }

  private createWorld(mode: GameMode): WorldCombatState {
    this.vfx.clearDecals();
    const world = createInitialCombatWorld(this.city, mode);
    if(this.interior){world.enemies=[];world.crimes=[];world.crates=[];world.mission.title=INTERIOR_NAMES[this.interior].toUpperCase();world.mission.objective=this.sideRun?'Complete the story objective. Use the exit link after extraction.':'Explore the interior. Press O or hold X at the exit to return.';world.mission.waypoint=null;world.mission.crimesRequired=0;this.interiorScan=0;this.interiorBeat=0;this.interiorBeatTime=0;this.interiorCleared=false;if(this.interiorEncounter){const op=INTERIOR_OBJECTIVES[this.interior];world.enemies=op.spawns.map((s,i)=>createEnemy('interior_'+i,s.archetype,{x:s.x,y:s.y,z:s.z},'interior_encounter'));world.mission.title=op.title.toUpperCase();world.mission.objective='Clear the guards, then scan the evidence. O: exit / retry.';world.mission.waypoint={...op.target};}return world;}
    if(this.city.mapKind==='manhattan-preview'&&mode==='campaign')world.campaignProgress=createCampaignProgress();
    if(this.city.mapKind==='manhattan-preview'&&mode==='freeswing'){
      world.mission.title='MANHATTAN · FREE PATROL';
    }
    return world;
  }

  public startGame(mode: GameMode,resume=false): void {
    if(this.campaignExterior)this.leaveCampaignInterior(false);
    if(this.interior){mode='freeswing';resume=false;}
    this.resumeCheckpoint=resume&&mode==='campaign'&&this.city.mapKind==='manhattan-preview'?loadSaveData().campaignCheckpoint??null:null;
    this.lastCheckpointKey='';
    this.runActiveSeconds=this.resumeCheckpoint?loadSaveData().campaignPlaySeconds??0:0;this.lastClockSave=this.runActiveSeconds;
    if(mode==='campaign'&&!resume&&this.city.mapKind==='manhattan-preview')saveProgress({campaignCheckpoint:{chapter:1,index:0},campaignPlaySeconds:0});
    this.mapWorldInitialized=this.city.mapKind!=='manhattan-preview';
    this.interiorReentryAt=0;
    this.streamHoldFrames=0;this.streamHoldSeconds=0;this.epilogueElapsed=-1;
    this.sideRun=null;this.sideSelected=0;this.sideRecords=loadSaveData().sideRecords??{};this.campaignCompleted=loadSaveData().campaignCompleted===true;
    if(this.interior){const a=resolveInteriorActivity(new URLSearchParams(window.location.search).get('mission'),this.interior,this.sideRecords);if(a){this.sideSelected=CITY_ACTIVITIES.indexOf(a);this.sideRun=startSideActivity(a);}}
    this.combatMusicHold=0;this.musicCue='none';this.radioSeen.clear();this.radioChapter=1;this.cinematic.reset();this.audio.stopSpeech();
    this.mapRenderedFrames=0;
    this.queuedChapter=null;
    this.audio.unlock();
    this.mode = mode;
    this.screen = 'playing';
    this.gadgetWheelOpen = false;
    document.body.dataset.state = 'playing';

    const saved = loadSaveData();
    this.player = createInitialPlayerState(this.city.spawnPos, this.city.spawnYaw);
    this.combatWorld = this.createWorld(mode);
    applyProgressionToWorld(this.combatWorld, this.player, {
      xp: saved.xp,
      skillPoints: saved.skillPoints,
      unlockedSkills: saved.unlockedSkills,
      activeSuit: saved.activeSuit,
    });
    this.heroRig.setSuit(saved.activeSuit);
    this.heroRig.setHero('spiderman');
    this.clearInputs();

    // Reset gameplay camera smoothly behind hero looking straight down Grand Avenue toward Central Spire
    this.camYaw = this.city.spawnYaw;
    this.camPitch = 0.2;
    this.camFov = 64;
    this.camRoll = 0;
    this.camPos.set(
      this.player.position.x,
      this.player.position.y + 3.2,
      this.player.position.z + 7.5
    );
    this.camLook.set(
      this.player.position.x,
      this.player.position.y + 1.8,
      this.player.position.z - 8
    );

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    this.syncMusicForState();
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.screen !== 'paused') return;
    this.screen = 'playing';
    this.gadgetWheelOpen = false;
    document.body.dataset.state = 'playing';
    this.clearInputs();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.syncMusicForState();
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.gadgetWheelOpen = false;
    document.body.dataset.state = 'paused';
    this.clearInputs();
    this.audio.setWindSpeed(0, false);
    this.audio.setMusicTrack('none');
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.callbacks.onScreenChange('paused');
    this.emitHud();
  }

  public returnToTitle(): void {
    if(this.campaignExterior)this.leaveCampaignInterior(false);
    this.screen = 'title';
    this.epilogueElapsed=-1;
    this.cinematic.reset();this.audio.stopSpeech();
    this.gadgetWheelOpen = false;
    document.body.dataset.state = 'title';
    this.clearInputs();
    this.audio.setWindSpeed(0, false);
    this.audio.setMusicTrack('none');
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.player = createInitialPlayerState(this.city.spawnPos, this.city.spawnYaw);
    this.heroRig.setHero('spiderman');
    this.stageHeroForTitle();
    this.callbacks.onScreenChange('title');
    this.emitHud();
  }

  public setAudioSettings(settings:AudioSettings):void{this.audio.setAudioSettings(settings);}

  public toggleMute(): boolean {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.emitHud();
    return next;
  }

  public saveGameNow(): void {
    if(this.mode==='campaign')saveProgress({campaignPlaySeconds:this.runActiveSeconds});
    const saved = saveProgress({
      bestScore: Math.max(this.bestScore, this.combatWorld.score),
      highestMissionStage: this.combatWorld.mission.stage,
      crimesClearedTotal: this.combatWorld.mission.crimesCleared,
      topSpeedMph: this.combatWorld.topSpeedMph,
      xp: this.combatWorld.xp,
      skillPoints: this.combatWorld.skillPoints,
      unlockedSkills: this.combatWorld.unlockedSkills,
      activeSuit: this.combatWorld.activeSuit,
      weatherMode: this.weatherMode,
      highestChapter: this.combatWorld.mission.chapter,
    });
    this.bestScore = saved.bestScore;
    this.combatWorld.banner = {
      title: 'PROGRESS SAVED',
      subtitle: `Best Score: ${saved.bestScore.toLocaleString()} · Level ${getLevelFromXp(saved.xp).level}`,
      accent: 'cyan',
      timer: 2.5,
    };
    this.emitHud();
  }

  public jumpToBossArena(): void {
    this.jumpToChapter(5);
  }

  public setTouchMove(x:number,z:number):void{if(this.screen==='playing'&&!this.cinematic.isActive()&&!this.gadgetWheelOpen)this.touchInput.setMove(x,z);else this.touchInput.setMove(0,0);}
  public setTouchAction(action:TouchAction,down:boolean):void{if(!down){this.touchInput.set(action,false);return;}if(this.screen==='playing'&&!this.cinematic.isActive()&&!this.gadgetWheelOpen){this.audio.unlock();this.touchInput.set(action,true);}}
  public touchLook(dx:number,dy:number):void{if(this.screen==='playing'&&!this.cinematic.isActive()&&!this.gadgetWheelOpen){if(Math.abs(dx)+Math.abs(dy)>0.2)this.lastTouchLookAt=this.elapsed;this.camYaw-=clamp(dx,-100,100)*.005;this.camPitch=clamp(this.camPitch+clamp(dy,-100,100)*.004,-.58,1.05);}}
  public resetTouchInput():void{this.touchInput.reset();}
  private clearInputs(): void {
    this.touchInput.reset();
    this.keysDown.clear();
    this.justPressedKeys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.mouseLeftPressed = false;
    this.mouseRightPressed = false;
    this.draggingLook = false;
    this.gamepadButtons = 0;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    this.unsubTouchControls = subscribeTouchControls(() => {
      this.mobileControls = shouldShowTouchControls();
    });
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.unsubTouchControls?.();
    this.unsubTouchControls = null;
  }

  private renderScene(): void {
    if (this.contextLost) return;
    this.cityScene?.prepareView?.(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    if (this.highQuality && !this.isSoftwareGl) {
      const desktop4kCap = Math.min(2.0, Math.sqrt((3840 * 2160) / Math.max(1, w * h)));
      const q = new URLSearchParams(window.location.search).get('quality');
      if (q !== 'low') {
        this.maxRenderScale = Math.min(Math.max(dpr, q === 'high' ? 2.0 : 1.75), Math.max(1.25, desktop4kCap));
        this.renderScale = Math.min(this.renderScale, this.maxRenderScale);
        this.renderer.setPixelRatio(this.renderScale);
      }
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderScene();
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.clearInputs();
    this.pauseGame();
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.lastTimestamp = performance.now();
    this.handleResize();
  };

  private onWindowBlur = () => {
    this.clearInputs();
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if(!this.pointerLocked)this.clearInputs();
    this.emitHud();
  };

  public controlSideActivity(action:'next'|'accept'|'select',id?:string):void{
    if((this.screen!=='playing'&&this.screen!=='paused')||this.mode!=='freeswing'||this.cinematic.isActive()||!this.mapWorldInitialized)return;
    if(this.interior){if(action==='accept'&&this.sideRun?.stage==='failed'&&canStartSideActivity(this.sideRun.activity,this.sideRecords,this.campaignCompleted))this.sideRun=startSideActivity(this.sideRun.activity);this.emitHud();return;}
    const running=this.sideRun&&(this.sideRun.stage==='active'||this.sideRun.stage==='travel');
    if(action==='select'){const i=CITY_ACTIVITIES.findIndex(a=>a.id===id);if(i<0||running)return;this.sideSelected=i;this.sideRun=null;clearSideStoryRadio(this.combatWorld);}
    else if(action==='next'){
      clearSideStoryRadio(this.combatWorld);
      if(running&&this.sideRun)clearSideEnemies(this.combatWorld,this.sideRun);
      this.sideRun=null;this.sideSelected=(this.sideSelected+1)%CITY_ACTIVITIES.length;
    }else if(!running){const a=CITY_ACTIVITIES[this.sideSelected];if(canStartSideActivity(a,this.sideRecords,this.campaignCompleted)){
      if(a.story?.interior){saveProgress({xp:this.combatWorld.xp,skillPoints:this.combatWorld.skillPoints,unlockedSkills:this.combatWorld.unlockedSkills,sideRecords:this.sideRecords});this.clearInputs();window.location.assign('/?autostart=1&mode=freeswing&interior='+a.story.interior+'&mission='+encodeURIComponent(a.id));return;}
      this.sideRun=startSideActivity(a);queueSideStory(this.combatWorld,a,'brief');
    }}
    else if(this.sideRun){clearSideEnemies(this.combatWorld,this.sideRun);clearSideStoryRadio(this.combatWorld);this.sideRun=null;}
    this.emitHud();
  }
  public exitInterior():void{
    if(!this.interior||(this.screen!=='playing'&&this.screen!=='paused'))return;
    this.clearInputs();
    if(this.campaignExterior){this.leaveCampaignInterior(false,true);if(this.screen==='paused')this.resumeGame();}
    else {this.saveGameNow();window.location.assign('/?autostart=1&mode=freeswing&map=manhattan');}
  }
  private onKeyDown = (e: KeyboardEvent) => {
    if (this.contextLost || (e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable=true],[data-rebind=true]')) return;

    const code = e.code;
    if(this.interior&&code==='KeyO'&&(this.screen==='playing'||this.screen==='paused')){e.preventDefault();if(!e.repeat)this.exitInterior();return;}
    if(this.screen==='playing'&&!e.repeat)this.audio.unlock();
    // Menu controls retain native keyboard accessibility; Escape still closes the pause menu.
    if(code!=='Escape'&&((e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable=true]')||this.screen!=='playing'&&(e.target as HTMLElement)?.closest?.('button')))return;
    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'AltLeft' ||
      code === 'AltRight'
    ) {
      e.preventDefault();
    }

    if(e.repeat){if(this.screen==='playing')this.keysDown.add(code);return;}
    if (code === 'Escape' || code === 'KeyP' || code === this.bindings.pause) {
      if (this.gadgetWheelOpen) {
        this.setGadgetWheelOpen(false);
        return;
      }
      if (this.screen === 'playing') {
        this.pauseGame();
        return;
      } else if (this.screen === 'paused') {
        this.resumeGame();
        return;
      }
    }

    if (this.screen === 'playing') {
      if(this.epilogueElapsed>=0){if(code==='Space'||code==='Enter'){this.finishRun('victory');}return;}
      // Allow instant skipping of PlayStation Boss Entrance Cutscene with Space or Enter!
      if (this.cinematic.isActive() && (code === 'Space' || code === 'Enter')) {
        this.skipCinematicIntro();
        return;
      }
      const wheelKey = this.bindings.gadgetWheel || 'Tab';
      if (code === wheelKey && !this.keysDown.has(code)) {
        this.setGadgetWheelOpen(!this.gadgetWheelOpen);
        return;
      }
      // Instant 1–6 Gadget Hotkeys
      if (code.startsWith('Digit')) {
        const num = Number(code.slice(5));
        const match = GADGET_CATALOG.find((g) => g.keyNum === num);
        if (match) {
          this.selectGadget(match.id);
          return;
        }
      }
      if (code === 'KeyH' && !this.keysDown.has(code) && !this.cinematic.isActive()) {
        this.cyclePlayableHero();
        return;
      }
      if(code==='KeyN'&&!this.cinematic.isActive()&&!this.gadgetWheelOpen&&!this.interior){
        e.preventDefault();this.pauseGame();this.callbacks.onOpenMap?.();return;
      }
      if (code === 'KeyU' && !this.keysDown.has(code)) {
        this.pauseGame();
        this.callbacks.onOpenArmory?.();
        return;
      }
      if(this.mode==='freeswing'&&!e.repeat&&(code==='BracketRight'||code==='KeyK')){this.controlSideActivity(code==='BracketRight'?'next':'accept');return;}
      if(code==='KeyB'&&!e.repeat){
        const enabled=this.audio.toggleSpokenComms();
        this.combatWorld.banner={title:enabled?'SPOKEN COMMS ENABLED':'SPOKEN COMMS DISABLED',subtitle:'Local device voices · subtitles remain enabled',accent:'cyan',timer:2.5};
        this.emitHud();return;
      }
      if (code === 'KeyM' && !this.keysDown.has(code)) {
        this.toggleMute();
        return;
      }
      if (code === 'KeyR' && !this.keysDown.has(code)) {
        this.startGame(this.mode,this.mode==='campaign');
        return;
      }
    }

    if (!this.keysDown.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.keysDown.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.gadgetWheelOpen) return;
    this.audio.unlock();

    if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as
          | Promise<void>
          | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // fallback to drag-look seamlessly
      }
    }

    if (e.button === 0) {
      if (!this.mouseLeftDown) this.mouseLeftPressed = true;
      this.mouseLeftDown = true;
      this.draggingLook = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      if (!this.mouseRightDown) this.mouseRightPressed = true;
      this.mouseRightDown = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseLeftDown = false;
      this.draggingLook = false;
    } else if (e.button === 2) {
      this.mouseRightDown = false;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.gadgetWheelOpen) return;
    if (this.pointerLocked) {
      this.camYaw -= e.movementX * 0.0028;
      this.camPitch = clamp(this.camPitch + e.movementY * 0.0024, -0.58, 1.05);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw -= dx * 0.0045;
      this.camPitch = clamp(this.camPitch + dy * 0.0038, -0.58, 1.05);
    }
  };

  private pollInput(dt: number): InputState {
    const b = this.bindings;
    const isDown = (code: string) => this.keysDown.has(code);
    const isJust = (code: string) => this.justPressedKeys.has(code);

    let moveZ = 0;
    let moveX = 0;
    if (isDown(b.forward) || isDown('ArrowUp')) moveZ += 1;
    if (isDown(b.backward) || isDown('ArrowDown')) moveZ -= 1;
    if (isDown(b.right)) moveX += 1;
    if (isDown(b.left)) moveX -= 1;

    if (isDown('ArrowLeft')) this.camYaw += 1.9 * dt;
    if (isDown('ArrowRight')) this.camYaw -= 1.9 * dt;

    let jumpHeld = isDown(b.jump);
    let jumpPressed = isJust(b.jump);
    let sprintHeld = isDown(b.sprint) || isDown('ShiftRight');
    let swingHeld = this.mouseRightDown || isDown(b.altSwing);
    let swingPressed = this.mouseRightPressed || isJust(b.altSwing);
    let attackPressed = this.mouseLeftPressed || isJust('KeyJ');
    let attackHeld = this.mouseLeftDown || isDown('KeyJ');
    let webZipPressed = isJust(b.webZip);
    let webAttackPressed = isJust(b.webAttack);
    let finisherPressed = isJust(b.finisher);
    let diveHeld = isDown(b.dive) || isDown('ControlRight');
    let dodgePressed = isJust(b.dodge) || isJust('AltRight');
    const trickPressed = isJust('KeyT')||this.touchInput.pressed('trick');
    const suitPowerPressed = isJust(b.suitPower || 'KeyV')||this.touchInput.pressed('power');
    let scanHeld=isDown('KeyX');

    const touch=this.touchInput;
    moveX=clamp(moveX+touch.moveX,-1,1);moveZ=clamp(moveZ+touch.moveZ,-1,1);
    jumpHeld||=touch.down('jump');jumpPressed||=touch.pressed('jump');sprintHeld||=touch.down('sprint');
    swingHeld||=touch.down('swing');swingPressed||=touch.pressed('swing');attackHeld||=touch.down('attack');attackPressed||=touch.pressed('attack');
    webZipPressed||=touch.pressed('zip');webAttackPressed||=touch.pressed('web');finisherPressed||=touch.pressed('finisher');diveHeld||=touch.down('dive');dodgePressed||=touch.pressed('dodge');scanHeld||=touch.down('scan');
    if(this.mobileControls)document.documentElement.dataset.touchInput=JSON.stringify({moveX:touch.moveX,moveZ:touch.moveZ,swing:touch.down('swing'),attack:touch.down('attack'),scan:touch.down('scan')});
    touch.consume();
    // Optional Gamepad Controller Support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.18) moveX = clamp(moveX + pad.axes[0], -1, 1);
      if (Math.abs(pad.axes[1]) > 0.18) moveZ = clamp(moveZ - pad.axes[1], -1, 1);
      if (Math.abs(pad.axes[2]) > 0.18) this.camYaw -= pad.axes[2] * 2.5 * dt;
      if (Math.abs(pad.axes[3]) > 0.18)
        this.camPitch = clamp(this.camPitch + pad.axes[3] * 1.8 * dt, -0.55, 1.0);
      const pressed=(i:number)=>Boolean(pad.buttons[i]?.pressed);
      const edge=(i:number)=>pressed(i)&&!(this.gamepadButtons&(1<<i));
      swingHeld ||= pressed(7); swingPressed ||= edge(7);
      jumpHeld ||= pressed(0); jumpPressed ||= edge(0);
      attackHeld ||= pressed(2); attackPressed ||= edge(2);
      dodgePressed ||= edge(1); webZipPressed ||= edge(3); webAttackPressed ||= edge(5);
      sprintHeld ||= pressed(4); diveHeld ||= pressed(6);
      finisherPressed ||= edge(10)||edge(11);
      scanHeld ||= pressed(8);
      this.gamepadButtons=0;
      for(let i=0;i<Math.min(16,pad.buttons.length);i++)if(pressed(i))this.gamepadButtons|=1<<i;
    }else this.gamepadButtons=0;

    this.justPressedKeys.clear();
    this.mouseLeftPressed = false;
    this.mouseRightPressed = false;

    return {
      moveX,
      moveZ,
      cameraYaw: this.camYaw,
      cameraPitch: this.camPitch,
      jumpHeld,
      jumpPressed,
      sprintHeld,
      swingHeld,
      swingPressed,
      attackPressed,
      attackHeld,
      webZipPressed,
      webAttackPressed,
      finisherPressed,
      diveHeld,
      dodgePressed,
      trickPressed,
      suitPowerPressed,
      scanHeld,
    };
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    this.tick();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = requestAnimationFrame(cb);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = requestAnimationFrame(cb);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  // Hysteresis prevents resolution oscillation; never change the simulation rate.
  private adaptResolution(rawDt: number): void {
    if (this.screen !== 'playing' || !this.mapWorldInitialized || document.hidden || rawDt > 30) {
      this.perfSeconds = 0;
      this.perfFrames = 0;
      this.fastWindows = 0;this.perfWorst=0;this.perfLongFrames=0;this.perfFrameTimes.length=0;
      return;
    }
    this.perfSeconds += rawDt;
    this.perfWorst=Math.max(this.perfWorst,rawDt*1000);if(rawDt>.05)this.perfLongFrames++;
    this.perfFrameTimes.push(rawDt*1000);
    this.perfFrames++;
    if (this.perfSeconds < 2 || this.perfFrames<3) return;
    const fps = this.perfFrames / this.perfSeconds;
    const frameSummary=summarizeFrameTimes(this.perfFrameTimes),p95=frameSummary.p95Ms;
    document.documentElement.dataset.skylinePerformance=JSON.stringify({sampleId:++this.perfSampleId,windowSeconds:this.perfSeconds,p95FrameMs:Number(p95.toFixed(2)),fps:Number(fps.toFixed(2)),frameMs:Number((1000/fps).toFixed(2)),worstFrameMs:Number(this.perfWorst.toFixed(1)),longFrames:this.perfLongFrames,stallFrames:frameSummary.stalls,frameCount:this.perfFrames,softwareRenderer:this.isSoftwareGl,streamHoldFrames:this.streamHoldFrames,streamHoldSimulationSeconds:Number(this.streamHoldSeconds.toFixed(2)),renderScale:this.renderScale,drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures});
    this.perfSeconds = 0;
    this.perfFrames = 0;this.perfWorst=0;this.perfLongFrames=0;this.perfFrameTimes.length=0;
    this.shadowHz=shadowCadence(fps,p95);
    const budget=renderScaleStep(this.renderScale,this.maxRenderScale,this.fastWindows,fps,this.isSoftwareGl);
    this.fastWindows=budget.fastWindows;
    const next=budget.scale;
    if (Math.abs(next - this.renderScale) > 0.001) {
      this.renderScale = next;
      this.renderer.setPixelRatio(next);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    if(this.contextLost || document.hidden){this.frameId=requestAnimationFrame(this.tick);return;}
    // Paused menus are React overlays. Don't submit the same world every frame.
    if(this.screen==='paused'){
      this.audio.updateMix(Math.min(rawDt,.05),false,false);
      this.frameId=requestAnimationFrame(this.tick);
      return;
    }
    this.adaptResolution(rawDt);
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;
    if(this.screen==='playing')this.runActiveSeconds+=Math.min(Math.max(0,rawDt),1);
    const effectiveShadowHz = Math.min(10, this.shadowHz);
    if(this.highQuality&&this.screen==='playing'&&!this.interior&&Math.floor(this.elapsed*effectiveShadowHz)!==Math.floor((this.elapsed-dt)*effectiveShadowHz))this.renderer.shadowMap.needsUpdate=true;
    const intro=this.cinematic.getHudState();
    const dialogue=this.screen==='playing'?(intro?intro.dialogue??null:this.combatWorld.activeComms):null;
    this.audio.syncDialogue(dialogue);
    this.audio.updateMix(dt,Boolean(dialogue),this.cinematic.isActive());

    this.updateWeatherBlend(Math.min(rawDt,1));
    // Dramatic Storm Rain occasional distant lightning flash
    if (!this.interior&&!this.weatherStart&&this.weatherMode === 'rain') {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.nextLightningTimer = 7.5 + Math.random() * 9.0;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
        this.sunLight.intensity = WEATHER_PRESETS.rain.sunIntensity + this.lightningFlash * 3.8;
      }
    }

    if (this.screen === 'title') {
      this.cityScene.updateDynamicCity(dt, this.elapsed, this.player.position);
      this.updateTitleCamera(dt);
      this.heroRig.update(this.player, dt, this.elapsed, false);
    } else if (this.screen === 'playing') {
      this.stepPlayingFrame(dt);
    } else if (this.screen === 'gameover') {
      this.cityScene.updateDynamicCity(dt * 0.35, this.elapsed, this.player.position);
      this.vfx.stepParticles(dt,this.camera.quaternion);
    }

    this.cityRain.update(dt,this.camera.position,!this.interior&&this.weatherMode==='rain'&&this.screen==='playing');
    if(this.screen!=='title')this.renderScene();
    if(this.city.mapKind==='manhattan-preview'&&this.screen==='playing'&&this.mapWorldInitialized&&this.city.groundHeightAt){
      const ds = document.documentElement.dataset;
      ds.nycRenderedFrames = String(++this.mapRenderedFrames);
      const heroStr = this.player.activeHero;
      const bossStr = this.combatWorld.boss.active ? this.combatWorld.boss.kind : 'none';
      const chStr = String(this.combatWorld.mission.chapter);
      const bossModelStr = this.combatWorld.boss.active && this.actorsMgr.isBossModelReady(this.combatWorld.boss.kind) ? 'ready' : 'waiting';
      if (this.telemetryCache.hero !== heroStr) ds.nycHero = this.telemetryCache.hero = heroStr;
      if (this.telemetryCache.boss !== bossStr) ds.nycBoss = this.telemetryCache.boss = bossStr;
      if (this.telemetryCache.chapter !== chStr) ds.nycChapter = this.telemetryCache.chapter = chStr;
      if (this.telemetryCache.bossModel !== bossModelStr) ds.nycBossModel = this.telemetryCache.bossModel = bossModelStr;
      if (this.lastTelemetryAt < 0 || this.elapsed - this.lastTelemetryAt >= 0.09) {
        this.lastTelemetryAt = this.elapsed;
        const p = this.player.position, c = this.camera.position, ground = this.city.groundHeightAt;
        ds.nycCameraClearance = (c.y - ground(c.x, c.z)).toFixed(3);
        ds.nycPlayerClearance = (p.y - ground(p.x, p.z)).toFixed(3);
        ds.nycPosition = JSON.stringify(p);
        const wpStr = JSON.stringify(this.combatWorld.mission.waypoint);
        if (this.telemetryCache.wp !== wpStr) ds.nycMissionWaypoint = this.telemetryCache.wp = wpStr;
        const alerts = String(this.combatWorld.streetPatrol ? this.combatWorld.crimes.filter(cr => !cr.completed).length : 0);
        if (this.telemetryCache.alerts !== alerts) ds.nycPatrolAlerts = this.telemetryCache.alerts = alerts;
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private enterCampaignInterior(kind:InteriorKind,site:Vec3):void{
    const w=this.combatWorld,player=this.player;
    if(this.campaignExterior||this.interior||w.mode!=='campaign'||!w.campaignProgress||w.campaignProgress.finished)return;
    // Keep the streamed exterior cached but hidden; no duplicate renderer or map fetch.
    this.campaignExterior={city:this.city,scene:this.cityScene,world:w,returnAt:{...site},hero:player.activeHero,hp:player.hp};
    this.persistCampaignCheckpoint();
    this.cityScene.root.visible=false;
    this.interior=kind;this.interiorEncounter=true;
    this.mapWorldInitialized=true;
    this.city=createInteriorLayout(kind);this.cityScene=buildInteriorScene(kind,this.highQuality);this.scene.add(this.cityScene.root);
    this.player=createInitialPlayerState(this.city.spawnPos,this.city.spawnYaw);
    this.combatWorld=this.createWorld('freeswing');
    const indoor=this.combatWorld;applyProgressionToWorld(indoor,this.player,{xp:w.xp,skillPoints:w.skillPoints,unlockedSkills:w.unlockedSkills,activeSuit:w.activeSuit});
    this.player.hp=Math.min(this.player.maxHp,player.hp);this.heroRig.setHero('spiderman');
    indoor.mission.chapter=w.mission.chapter;indoor.mission.chapterCode=w.mission.chapterCode;indoor.mission.operation={index:w.campaignProgress.index+1,total:CAMPAIGN_OPERATIONS[w.campaignProgress.chapter].length,completed:w.campaignProgress.completed,totalCampaign:TOTAL_CAMPAIGN_OPERATIONS,kind:'recon',progress:0};
    const beats=CAMPAIGN_INTERIOR_BEATS[kind],first=beats[0];indoor.mission.waypoint={...first.target};indoor.mission.objective=first.label;
    const pending=beats.find(beat=>beat.boss)?.boss;if(pending)this.actorsMgr.preloadBoss(pending);
    this.applyWeatherPreset(this.weatherMode,false);this.clearInputs();this.camYaw=0;this.camPitch=.2;this.camPos.set(0,3.4,29);this.camLook.set(0,1.8,20);this.camera.position.copy(this.camPos);this.camera.lookAt(this.camLook);
    document.documentElement.dataset.campaignInterior=kind;document.documentElement.dataset.interiorObjective='active';this.syncVisuals(0);this.emitHud();
  }
  private leaveCampaignInterior(complete:boolean,retreat=false):void{
    const saved=this.campaignExterior;if(!saved)return;
    const hp=this.player.hp,inside=this.combatWorld;
    this.scene.remove(this.cityScene.root);this.cityScene.dispose();
    this.city=saved.city;this.cityScene=saved.scene;this.cityScene.root.visible=true;this.combatWorld=saved.world;this.campaignExterior=null;this.interior=null;this.interiorEncounter=false;
    this.player=createInitialPlayerState(saved.returnAt,this.city.spawnYaw);
    this.player.activeHero=saved.hero;this.heroRig.setHero(saved.hero);this.heroRig.setSuit(saved.world.activeSuit);
    applyProgressionToWorld(saved.world,this.player,{xp:saved.world.xp,skillPoints:saved.world.skillPoints,unlockedSkills:saved.world.unlockedSkills,activeSuit:saved.world.activeSuit});
    this.player.hp=Math.min(this.player.maxHp,complete?Math.max(1,hp):saved.hp);
    if(complete&&saved.world.campaignProgress&&!saved.world.campaignProgress.finished){
      saved.world.score+=Math.max(0,inside.score);
      finishCampaignOperation(saved.world,saved.world.campaignProgress,this.player,this._events,grantXp);
      this.persistCampaignCheckpoint();
    }
    if(retreat){this.interiorReentryAt=Infinity;this.combatWorld.banner={title:'RETURNED TO MANHATTAN',subtitle:'Move away from the objective, then return to retry',accent:'cyan',timer:4};}
    this.skyDome.visible=true;this.sunLight.castShadow=this.highQuality;this.applyWeatherPreset(this.weatherMode,false);
    this.clearInputs();const pos=this.player.position;this.camYaw=this.city.spawnYaw;this.camPitch=.2;this.camPos.set(pos.x,pos.y+3.4,pos.z+8);this.camLook.set(pos.x,pos.y+1.8,pos.z-4);this.camera.position.copy(this.camPos);this.camera.lookAt(this.camLook);
    document.documentElement.dataset.campaignInterior=complete?'complete':'exterior';this.syncVisuals(0);this.emitHud();
  }
  /** Real campaign sequences require completion of every beat and physical extraction. */
  private stepCampaignInterior(input:InputState,dt:number):boolean{
    if(!this.interior||!this.campaignExterior)return false;
    const w=this.combatWorld,beats=CAMPAIGN_INTERIOR_BEATS[this.interior],beat=beats[this.interiorBeat];
    if(!beat||w.outcome!=='none')return false;
    const remaining=w.enemies.filter(e=>e.hp>0&&e.aiState!=='ko').length;
    const distance=Math.hypot(this.player.position.x-beat.target.x,this.player.position.y-beat.target.y,this.player.position.z-beat.target.z);
    this.interiorBeatTime+=Math.max(0,dt);
    const timeLeft=interiorDeadline(beat,this.interiorBeatTime);
    if(timeLeft!==undefined&&timeLeft<=0){
      this.interiorBeat=Math.max(0,this.interiorBeat-1);this.interiorBeatTime=0;this.interiorScan=0;
      w.mission.waypoint={...beats[this.interiorBeat].target};
      w.banner={title:'SURGE BLOCKED THE EXIT',subtitle:'Reacquire the relay signal to open the next escape window',accent:'crimson',timer:4};
      return false;
    }
    const webAim={x:beat.target.x-this.player.position.x,y:beat.target.y-this.player.position.y,z:beat.target.z-this.player.position.z};
    const planar=Math.hypot(webAim.x,webAim.z);
    const facing=planar<.75||(-Math.sin(input.cameraYaw)*webAim.x-Math.cos(input.cameraYaw)*webAim.z)/planar>.45;
    const clearSight=distance<.1||!raycastCity({...this.player.position,y:this.player.position.y+1.2},normalizeVec3(webAim),this.city.buildings,distance);
    const next=beat.kind==='boss'?{progress:Math.max(0,1-w.boss.hp/Math.max(1,w.boss.maxHp)),complete:interiorBossComplete(beat,w.boss)}:advanceInteriorBeat(beat,this.interiorScan,dt,distance,remaining,Boolean(input.scanHeld),Boolean(input.webAttackPressed)&&facing&&clearSight);
    this.interiorScan=next.progress;
    const blocked=beat.requiresClear&&remaining>0;
    const prompt=beat.kind==='boss'?'Read the attack warning, evade and counter during recovery':beat.kind==='web'?'Aim toward the marked relay and use web attack within 6 m':beat.kind==='defend'?'Stay within 7 m and defend the upload':beat.kind==='extract'?'Reach the exit and hold scan':'Hold scan within 3 m';
    w.mission.waypoint=beat.kind==='boss'?{...w.boss.position}:{...beat.target};
    w.mission.objective=beat.label+' · '+(blocked&&beat.kind==='scan'?'Clear guards: '+remaining:prompt)+(beat.seconds?' · '+Math.floor(next.progress/beat.seconds*100)+'%':'')+(beat.kind==='defend'?' · '+remaining+' attackers':'')+' · O: retreat';
    if(w.mission.operation){w.mission.operation.progress=(this.interiorBeat+(beat.kind==='boss'?next.progress:beat.seconds?next.progress/beat.seconds:0))/beats.length;w.mission.operation.detail='Sequence '+(this.interiorBeat+1)+'/'+beats.length+' · '+beat.kind;w.mission.operation.remaining=timeLeft;}
    document.documentElement.dataset.interiorEnemies=String(remaining);
    document.documentElement.dataset.interiorScan=String(this.interiorScan);
    document.documentElement.dataset.interiorBeat=String(this.interiorBeat+1)+'/'+beats.length;
    if(!next.complete)return false;
    this.interiorBeat++;this.interiorScan=0;this.interiorBeatTime=0;
    if(this.interiorBeat>=beats.length){
      this.interiorCleared=true;document.documentElement.dataset.interiorObjective='complete';
      this.leaveCampaignInterior(true);return true;
    }
    const upcoming=beats[this.interiorBeat];
    w.mission.waypoint={...upcoming.target};
    w.banner={title:'OBJECTIVE UPDATED',subtitle:upcoming.label,accent:'cyan',timer:3};
    if(upcoming.boss){
      const boss=createBossState(upcoming.boss,upcoming.target);
      Object.assign(boss,{position:{...upcoming.target},active:true,introPlayed:true,phase:1,action:'intro',actionTimer:0,actionDuration:1.6});
      w.boss=boss;this._events.push({type:'boss_intro',position:{...boss.position},intensity:1.3});
    }
    if(upcoming.reinforcements){
      w.enemies=w.enemies.filter(e=>e.hp>0&&e.aiState!=='ko');
      w.enemies=w.enemies.filter(e=>!e.id.startsWith('interior_beat_'+this.interiorBeat+'_'));
      w.enemies.push(...upcoming.reinforcements.map((s,i)=>createEnemy('interior_beat_'+this.interiorBeat+'_'+i,s.archetype,{x:s.x,y:s.y,z:s.z},'interior_encounter')));
    }
    return false;
  }
  private stepPlayingFrame(dt: number): void {
    this._events.length = 0;
    if (this.cityScene.readyAt) {
      this.cityScene.updateDynamicCity(dt, this.elapsed, this.player.position,this.player.velocity);
      const ready=this.mapWorldInitialized?(this.cityScene.traversalReadyAt??this.cityScene.readyAt):this.cityScene.readyAt;
      if (!ready(this.player.position)) {
        if(this.mapWorldInitialized){this.streamHoldFrames++;this.streamHoldSeconds+=dt;}
        if(!this.mapWorldInitialized&&this.city.groundHeightAt){this.player.position.y=this.city.spawnPos.y;this.player.groundY=this.city.spawnPos.y;}
        this.player.velocity.x = this.player.velocity.y = this.player.velocity.z = 0;
        this.syncVisuals(dt);
        this.updateGameplayCamera(dt, 0);
        this.emitHud();
        return;
      }
    }

    if(this.city.mapKind==='manhattan-preview'&&!this.mapWorldInitialized){
      this.player.position.y=this.city.spawnPos.y;this.player.groundY=this.city.spawnPos.y;
      this.player.grounded=true;this.player.velocity.x=this.player.velocity.y=this.player.velocity.z=0;
      // Explicit free-roam rooftop tour. It never changes campaign starts or normal gameplay.
      if(!this.interior&&this.mode==='freeswing'&&new URLSearchParams(window.location.search).get('view')==='roof'){
        const origin=this.city.spawnPos;
        const candidates=this.city.buildings.filter(b=>b.footprint&&b.maxY-b.minY>=24&&b.maxY-b.minY<=110&&b.width>=12&&b.depth>=12&&Math.hypot(b.x-origin.x,b.z-origin.z)<105)
          .sort((a,b)=>Math.abs(a.maxY-origin.y-55)-Math.abs(b.maxY-origin.y-55));
        for(const b of candidates){
          const point=[[4,4],[-4,4],[4,-4],[-4,-4],[0,0]].map(([dx,dz])=>({x:b.x+dx,z:b.z+dz})).find(q=>
            [[-1.5,-1.5],[1.5,-1.5],[-1.5,1.5],[1.5,1.5],[0,0]].every(([dx,dz])=>footprintContains(q.x+dx,q.z+dz,b.footprint!))&&
            !this.city.buildings.some(o=>o!==b&&o.maxY>b.maxY+.1&&q.x+1>o.minX&&q.x-1<o.maxX&&q.z+1>o.minZ&&q.z-1<o.maxZ&&(!o.footprint||footprintContains(q.x,q.z,o.footprint))));
          if(!point)continue;
          this.player.position={...point,y:b.maxY+.02};this.player.groundY=b.maxY;this.player.grounded=true;
          this.camYaw=Math.atan2(point.x-origin.x,point.z-origin.z);this.camPitch=.26;
          this.camPos.set(point.x+Math.sin(this.camYaw)*7,b.maxY+5,point.z+Math.cos(this.camYaw)*7);
          this.camLook.set(point.x,b.maxY+1.6,point.z);
          document.documentElement.dataset.nycRoofView=b.id;break;
        }
      }
      this.updateGameplayCamera(1,0);
      this.syncVisuals(0);
      const saved=loadSaveData();this.combatWorld=this.createWorld(this.mode);
      if(this.sideRun?.activity.story)queueSideStory(this.combatWorld,this.sideRun.activity,'brief');
      applyProgressionToWorld(this.combatWorld,this.player,{xp:saved.xp,skillPoints:saved.skillPoints,unlockedSkills:saved.unlockedSkills,activeSuit:saved.activeSuit});
      this.mapWorldInitialized=true;
      document.documentElement.dataset.manhattanCampaign=this.mode==='campaign'?'ready':'explore';
      if(this.queuedChapter){const q=this.queuedChapter;this.queuedChapter=null;this.resumeCheckpoint=null;this.jumpToChapter(q.id,q.skipIntro);return;}
      if(this.resumeCheckpoint){const cp=this.resumeCheckpoint;this.resumeCheckpoint=null;this.jumpToChapter(cp.chapter,true,cp.encounter?'doom':undefined);this.combatWorld.campaignProgress=createCampaignProgress(cp.chapter,cp.index);if(cp.encounter==='doom_relay')beginFinaleRelay(this.combatWorld);this.lastCheckpointKey=cp.chapter+':'+cp.index+':'+(cp.encounter??'');return;}
    }

    if(this.combatWorld.outcome==='victory'&&this.mode==='campaign'){this.stepEpilogue(dt);return;}

    // Never leave a stale cinematic holding the HUD after an encounter disappears.
    if(this.cinematic.isActive()&&!this.combatWorld.boss.active){this.cinematic.reset();this.player.cinematicPose=undefined;this.clearInputs();this.syncMusicForState();}
    if (this.cinematic.isActive() && this.combatWorld.boss.active) {
      const bossReady = this.actorsMgr.isBossModelReady(this.combatWorld.boss.kind);
      const cut = this.cinematic.update(dt, this.combatWorld.boss, this.player, bossReady);
      this.cityScene.updateDynamicCity(dt * 0.5, this.elapsed, this.combatWorld.boss.position);
      if (cut.impactJustTriggered) {
        this.combatWorld.cameraTrauma = 0.95;
        this.vfx.spawnFromEvent({
          type: 'boss_slam',
          position: { ...this.combatWorld.boss.position },
          intensity: 2.0,
        });
        this.audio.playImpact(true);
      }
      this.combatWorld.cameraTrauma = Math.max(0, this.combatWorld.cameraTrauma - dt * 1.7);
      this.vfx.stepParticles(dt,this.camera.quaternion);
      this.syncVisuals(dt);

      if (Math.abs(this.camera.fov - cut.fov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov,cut.fov,1-Math.exp(-10*Math.max(0,dt)));
        this.camera.updateProjectionMatrix();
      }
      // Ease from the current gameplay camera rather than teleporting into the first shot.
      const cinematicBlend=1-Math.exp(-10*Math.max(0,dt));
      this.camPos.lerp(cut.cameraPos,cinematicBlend);
      this.camLook.lerp(cut.cameraLook,cinematicBlend);
      const floor=this.city.groundHeightAt?.(this.camPos.x,this.camPos.z)??0;
      this.camPos.y=Math.max(floor+.85,this.camPos.y);
      const delta=this.camPos.clone().sub(this.camLook),dist=delta.length();
      if(dist>.01){
        const ray=delta.multiplyScalar(1/dist);
        const obstruction=raycastCity(this.camLook,ray,this.city.buildings,dist);
        if(obstruction)this.camPos.copy(this.camLook).addScaledVector(ray,Math.max(.5,obstruction.distance-.5));
      }
      this.camPos.y=Math.max(this.camPos.y,(this.city.groundHeightAt?.(this.camPos.x,this.camPos.z)??0)+.85);
      if(this.interior){this.camPos.x=clamp(this.camPos.x,-17.5,17.5);this.camPos.z=clamp(this.camPos.z,-29.5,29.5);this.camPos.y=clamp(this.camPos.y,.85,ROOM_CEILING-.5);}
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      const shake = this.combatWorld.cameraTrauma * this.combatWorld.cameraTrauma;
      this.camera.rotation.z += Math.sin(this.elapsed * 38) * 0.018 * shake;
      this.camera.rotation.x += Math.cos(this.elapsed * 42) * 0.016 * shake;
      if(cut.finishedJustNow){
        const p=this.player.position,b=this.combatWorld.boss.position;
        this.camYaw=Math.atan2(p.x-b.x,p.z-b.z);this.camPitch=.22;this.camFov=this.camera.fov;
        this.clearInputs();this.syncMusicForState();
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05 || cut.finishedJustNow) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    let visualDt=0;
    if (this.combatWorld.hitstopTimer > 0) {
      this.combatWorld.hitstopTimer = Math.max(0, this.combatWorld.hitstopTimer - dt);
    } else {
      // Tactical slow-motion when Gadget Wheel is open (0.16x) or during Perfect Dodge (0.45x)
      const timeScale = this.gadgetWheelOpen
        ? 0.16
        : this.player.perfectDodgeTimer > 0.9
        ? 0.45
        : 1.0;
      const simDt = dt * timeScale;
      visualDt=simDt;
      const input = this.pollInput(dt);

      // Don't fire attacks/webs while hovering the Gadget Wheel
      if (this.gadgetWheelOpen) {
        input.attackPressed = false;
        input.attackHeld = false;
        input.webAttackPressed = false;
        input.swingPressed = false;
      }

      const previousPosition = this.cityScene.readyAt ? { ...this.player.position } : null;
      const finishing=this.player.attackState.active&&this.player.attackState.type==='finisher';
      if(finishing){input.moveX=0;input.moveZ=0;input.jumpPressed=false;input.jumpHeld=false;input.swingPressed=false;input.swingHeld=false;input.webZipPressed=false;input.dodgePressed=false;this.player.velocity.x=0;this.player.velocity.z=0;}
      stepPlayerPhysics(this.player, input, this.city, simDt, this._events);
      if(this.interior&&this.player.position.y>ROOM_CEILING-2.4){this.player.position.y=ROOM_CEILING-2.4;this.player.velocity.y=Math.min(0,this.player.velocity.y);}
      if (previousPosition && (!(this.cityScene.traversalReadyAt??this.cityScene.readyAt)?.(this.player.position) || (this.city.landAt && !this.city.landAt(this.player.position.x,this.player.position.z) && this.player.position.y<1.5))) {
        if(!(this.cityScene.traversalReadyAt??this.cityScene.readyAt)?.(this.player.position)){this.streamHoldFrames++;this.streamHoldSeconds+=dt;}
        this.player.position = previousPosition;
        this.player.velocity.x = this.player.velocity.y = this.player.velocity.z = 0;
      }

      this.audio.updateFootsteps(simDt, Math.hypot(this.player.velocity.x, this.player.velocity.z), this.player.grounded && !this.player.swing.active && !this.gadgetWheelOpen);

      // Apply Velocity Webs skill (+18% swing momentum) & Velocity MK-II Bio-Surge (+25% speed)
      if (this.player.swing.active && input.sprintHeld) {
        let speedBonus = 0;
        if (hasSkill(this.combatWorld, 'velocity_webs')) speedBonus += 0.18;
        if (
          this.combatWorld.activeSuit === 'velocity_mk2' &&
          this.combatWorld.suitPowerActiveTimer > 0
        ) {
          speedBonus += 0.25;
        }
        if (speedBonus > 0) {
          const factor = 1 + speedBonus * simDt * 1.4;
          this.player.velocity.x *= factor;
          this.player.velocity.z *= factor;
        }
      }

      stepCombatAndAI(this.player, this.combatWorld, input, this.city, simDt, this._events);
      const progress=this.combatWorld.campaignProgress;
      if(!this.interior&&this.interiorReentryAt===Infinity&&(!progress?.site||horizDistVec3(this.player.position,progress.site)>12))this.interiorReentryAt=0;
      if(!this.interior&&this.elapsed>=this.interiorReentryAt&&this.mode==='campaign'&&this.combatWorld.outcome==='none'&&progress&&!progress.finished&&progress.stage==='active'&&progress.site){const kind=campaignInteriorFor(progress.chapter,progress.index);if(kind&&Math.hypot(this.player.position.x-progress.site.x,this.player.position.z-progress.site.z)<8){this.enterCampaignInterior(kind,progress.site);return;}}
      if(this.interior&&!this.campaignExterior&&input.scanHeld&&atInteriorExit(this.player.position)){
        this.exitInterior();return;
      }
      if(this.campaignExterior){if(this.stepCampaignInterior(input,simDt))return;}
      else if(this.interior&&this.interiorEncounter&&!this.interiorCleared&&this.combatWorld.outcome==='none'){
        const w=this.combatWorld,op=INTERIOR_OBJECTIVES[this.interior],remaining=w.enemies.filter(e=>e.hp>0&&e.aiState!=='ko').length;
        const distance=Math.hypot(this.player.position.x-op.target.x,this.player.position.y-op.target.y,this.player.position.z-op.target.z);
        this.interiorScan=interiorScanProgress(this.interiorScan,simDt,Boolean(input.scanHeld),remaining,distance);
        w.mission.objective=(remaining?'Clear the guards · '+remaining+' remaining':distance>3?op.scan+' · reach the marker':op.scan+' · hold X ('+Math.floor(this.interiorScan/2.5*100)+'%)')+' · O: exit / retry';
        document.documentElement.dataset.interiorEnemies=String(remaining);document.documentElement.dataset.interiorScan=String(this.interiorScan);if(w.mission.operation)w.mission.operation.progress=remaining?(3-remaining)/6:.5+.5*this.interiorScan/2.5;
        if(this.interiorScan>=2.5){this.interiorCleared=true;if(this.campaignExterior){this.leaveCampaignInterior(true);return;}w.mission.waypoint=null;w.mission.objective='Evidence recovered. Return to Manhattan using the exit link.';w.mission.crimesCleared=1;w.mission.crimesRequired=1;w.banner={title:'INTERIOR OBJECTIVE COMPLETE',subtitle:op.title,accent:'gold',timer:4};this._events.push({type:'crime_clear',position:{...this.player.position},intensity:.7});document.documentElement.dataset.interiorObjective='complete';}
      }
      this.persistCampaignCheckpoint();
      if(this.mode==='freeswing'&&this.sideRun){
        const r=this.sideRun;tickSideActivity(this.combatWorld,r,this.player,this.city,simDt,createEnemy,this._events,input);
        if(r.stage==='completed'&&!r.rewarded){
          queueSideStory(this.combatWorld,r.activity,'complete');
          const reward=recordSideResult(this.sideRecords,r.activity,r.elapsed);this.sideRecords=reward.records;r.medal=reward.medal;r.xp=reward.xp;r.rewarded=true;
          grantXp(this.combatWorld,reward.xp);this.combatWorld.score+=reward.xp*2;
          saveProgress({sideRecords:this.sideRecords,xp:this.combatWorld.xp,skillPoints:this.combatWorld.skillPoints,unlockedSkills:this.combatWorld.unlockedSkills});
          this.combatWorld.banner={title:r.activity.story?'STORY MISSION COMPLETE':'CHALLENGE COMPLETE · '+reward.medal.toUpperCase(),subtitle:r.activity.title+' · '+reward.xp+' XP',accent:'gold',timer:4};
          this._events.push({type:'crime_clear',position:{...this.player.position},intensity:.7});
        }
      }
      // Geographic tiles were already streamed before this simulation step.
      if(!this.cityScene.readyAt)this.cityScene.updateDynamicCity(simDt, this.elapsed, this.player.position);
    }

    // Handle audio & VFX for emitted gameplay events (and trigger Villain Entrance Cutscene on boss_intro!)
    for (let i = 0; i < this._events.length; i++) {
      const ev = this._events[i];
      if (ev.type === 'boss_intro' && this.combatWorld.boss.active && !this.cinematic.isActive()) {
        if (this.combatWorld.boss.kind === 'hulk' && this.combatWorld.boss.active) this.setPlayableHero('hulkbuster', false);
        this.prepareCinematicGround();
        this.cinematic.start(this.combatWorld.boss.kind, this.combatWorld.boss,this.city.groundHeightAt?.(this.combatWorld.boss.position.x,this.combatWorld.boss.position.z)??0,Boolean(this.interior));
        this.syncMusicForState();
      }
      if(ev.type==='boss_phase'&&this.combatWorld.boss.active){const b=this.combatWorld.boss;appendRadioLine(this.combatWorld.commsQueue,this.combatWorld.activeComms,bossPhaseLine(b.kind,b.phase),this.radioSeen);}
      const bossFx=ev.type.startsWith('boss_')||ev.type.startsWith('doom_');
      const source=ev.source??(bossFx?this.combatWorld.boss.kind:this.player.activeHero);
      const groundY=this.city.groundHeightAt?.(ev.position.x,ev.position.z)??0;
      // Avoid projecting horizontal marks across rooftops or steep terrain.
      const ground=Math.abs(ev.position.y-groundY)<.75?{x:ev.position.x,y:groundY,z:ev.position.z}:null;
      if(this.player.activeHero==='spiderman'&&source==='spiderman'){if(ev.type==='web_shot'&&ev.projectileKind)this.heroRig.triggerWebGesture('shot');else if(ev.type==='web_pull')this.heroRig.triggerWebGesture('pull');}
      const fxPosition=ev.type==='web_shot'&&ev.projectileKind&&source==='spiderman'?this.heroRig.getWristWorldPosition('right',this._rightWrist):ev.position;
      this.vfx.spawnFromEvent({...ev,position:{x:fxPosition.x,y:fxPosition.y,z:fxPosition.z},source,direction:ev.direction??{x:Math.sin(this.player.yaw)*-1,y:0,z:Math.cos(this.player.yaw)*-1}},ground);
      this.handleAudioEvent(ev);
    }
    if(this.mode==='campaign'&&this.combatWorld.mission.chapter!==this.radioChapter){
      if(this.combatWorld.mission.chapter===7||this.combatWorld.mission.chapter===8)this.setPlayableHero('spiderman',false);
      appendRadioLine(this.combatWorld.commsQueue,this.combatWorld.activeComms,chapterBridgeLine(this.radioChapter),this.radioSeen);
      this.radioChapter=this.combatWorld.mission.chapter;
    }
    this.syncMusicForState();

    const speedMph =
      Math.hypot(this.player.velocity.x, this.player.velocity.y, this.player.velocity.z) * 2.237;
    this.audio.setWindSpeed(speedMph, !this.gadgetWheelOpen);
    const height=this.player.position.y-(this.city.groundHeightAt?.(this.player.position.x,this.player.position.z)??0);
    this.audio.setCityEnvironment(height,!this.interior&&this.weatherMode==='rain',this.weatherMode==='night',!this.interior,Number(document.documentElement.dataset.nycVehicles)||0,Number(document.documentElement.dataset.nycPedestrians)||0);

    this.combatWorld.cameraTrauma = Math.max(0, this.combatWorld.cameraTrauma - dt * 1.8);
    this.vfx.stepParticles(dt,this.camera.quaternion);

    this.syncVisuals(visualDt);
    this.updateGameplayCamera(dt, speedMph);

    if (this.combatWorld.outcome !== 'none') {
      if(this.combatWorld.outcome==='victory'&&this.mode==='campaign'){this.stepEpilogue(dt);return;}
      this.combatWorld.outcomeDelayTimer -= dt;
      if (this.combatWorld.outcomeDelayTimer <= 0) {
        this.finishRun(this.combatWorld.outcome);
        return;
      }
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.10) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private stepEpilogue(dt:number):void{
    const p=this.player,w=this.combatWorld;
    if(this.epilogueElapsed<0){
      this.epilogueElapsed=0;this.clearInputs();this.gadgetWheelOpen=false;
      p.velocity={x:0,y:0,z:0};p.swing.active=false;p.webZip.active=false;p.wall.active=false;p.animState='idle';p.attackState.active=false;
      w.projectiles=[];w.commsQueue=[];w.activeComms=null;w.activeCommsTimer=0;w.cameraTrauma=0;
      // Persist victory before playing the optional scene, so a reload cannot resurrect the boss.
      this.campaignCompleted=true;
      saveProgress({campaignCompleted:true,highestMissionStage:'victory',campaignCheckpoint:null,xp:w.xp,skillPoints:w.skillPoints,unlockedSkills:w.unlockedSkills,highestChapter:w.mission.chapter,activeSuit:w.activeSuit});
      this.audio.setWindSpeed(0,false);this.audio.setMusicTrack('sunset');this.musicCue='sunset';
    }
    this.epilogueElapsed+=dt;
    w.activeComms=epilogueLineAt(this.epilogueElapsed);
    w.mission.title='EPILOGUE · ONE MORE NIGHT';
    w.mission.objective='The city is safe. Space or Enter to continue.';
    w.mission.waypoint=null;
    this.camYaw+=dt*.075;
    this.vfx.stepParticles(dt,this.camera.quaternion);this.syncVisuals(dt);this.updateGameplayCamera(dt,0);
    this.hudEmitAccum+=dt;
    if(this.hudEmitAccum>=.1){this.hudEmitAccum=0;this.emitHud();}
    if(this.epilogueElapsed>=EPILOGUE_DURATION)this.finishRun('victory');
  }

  private persistCampaignCheckpoint():void{
    const w=this.campaignExterior?.world??this.combatWorld,p=w.campaignProgress;
    if(!p||w.mode!=='campaign')return;
    const encounter=p.chapter===6&&p.finished&&w.boss.kind==='doom'?(p.finale?'doom_relay' as const:'doom' as const):undefined;
    const key=p.chapter+':'+p.index+':'+(encounter??'');
    if(key===this.lastCheckpointKey&&this.runActiveSeconds-this.lastClockSave<15)return;
    this.lastCheckpointKey=key;this.lastClockSave=this.runActiveSeconds;
    saveProgress({campaignPlaySeconds:this.runActiveSeconds,campaignCheckpoint:{chapter:p.chapter,index:p.index,...(encounter?{encounter}:{})},highestChapter:p.chapter,xp:w.xp,skillPoints:w.skillPoints,unlockedSkills:w.unlockedSkills,activeSuit:w.activeSuit});
  }

  private finishRun(outcome: 'victory' | 'defeat'): void {
    this.epilogueElapsed=-1;
    this.screen = 'gameover';
    this.gadgetWheelOpen = false;
    document.body.dataset.state = 'gameover';
    this.clearInputs();
    this.audio.setWindSpeed(0, false);
    this.audio.setMusicTrack('none');this.audio.stopSpeech();
    this.audio.playFanfare(outcome === 'victory');
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }

    const saved = saveProgress({
      bestScore: Math.max(this.bestScore, this.combatWorld.score),
      highestMissionStage: this.combatWorld.mission.stage,
      crimesClearedTotal: this.combatWorld.mission.crimesCleared,
      bossDefeatedCount: outcome === 'victory' ? 1 : 0,
      ...(this.mode==='campaign'?{campaignPlaySeconds:this.runActiveSeconds}:{}),
      ...(outcome==='victory'&&this.mode==='campaign'&&this.combatWorld.mission.chapter>=6?{campaignCompleted:true,campaignCheckpoint:null}:{}),
      topSpeedMph: this.combatWorld.topSpeedMph,
      xp: this.combatWorld.xp,
      skillPoints: this.combatWorld.skillPoints,
      unlockedSkills: this.combatWorld.unlockedSkills,
      activeSuit: this.combatWorld.activeSuit,
      weatherMode: this.weatherMode,
      highestChapter: this.combatWorld.mission.chapter,
    });
    this.bestScore = saved.bestScore;

    const summary: RunSummary = {
      outcome,
      score: this.combatWorld.score,
      bestScore: this.bestScore,
      clearTimeSec: Math.round(this.runActiveSeconds),
      crimesCleared: this.combatWorld.mission.crimesCleared,
      civiliansSaved: this.combatWorld.mission.civiliansSaved,
      enemiesDefeated: this.combatWorld.mission.enemiesDefeated,
      maxCombo: this.combatWorld.maxCombo,
      topSpeedMph: this.combatWorld.topSpeedMph,
      bossHpPercentRemaining: Math.round(
        (this.combatWorld.boss.hp / this.combatWorld.boss.maxHp) * 100
      ),
      xpEarned: this.combatWorld.xpEarnedThisRun,
      chapterReached: this.combatWorld.mission.chapter,
    };

    this.callbacks.onScreenChange('gameover', summary);
    this.emitHud();
  }

  private handleAudioEvent(ev: CombatEvent): void {
    switch (ev.type) {
      case 'swing_attach':
      case 'web_shot':
      case 'web_zip':
      case 'web_pull':
      case 'drone_deploy':
        this.audio.playWebThwip(ev.type === 'web_zip' ? 1.25 : 1.0);
        break;
      case 'swing_boost':
      case 'point_launch':
        this.audio.playSwingBoost();
        break;
      case 'jump':
      case 'trick':
        this.audio.playJump();
        break;
      case 'melee_hit':
      case 'electric_arc':
        this.audio.playImpact(false);
        break;
      case 'crate_break':
      case 'boss_claw':
      case 'boss_charge':
      case 'heavy_hit':
      case 'finisher':
      case 'boss_slam':
      case 'player_hit':
      case 'land_hard':
      case 'web_bomb_detonate':
      case 'concussive_blast':
        this.audio.playImpact(true);
        break;
      case 'perfect_dodge':
      case 'suit_power':
        this.audio.playPerfectDodge();
        break;
      case 'crime_clear':
      case 'boss_phase':
        this.audio.playFanfare(true);
        break;
      case 'boss_intro':
        this.audio.playCutsceneSting();
        break;
      case 'hulk_smash':
        this.audio.playHulkSmash();
        break;
      case 'hulk_clap':
        this.audio.playHulkClap();
        break;
      case 'hulk_roar':
        this.audio.playHulkRoar();
        break;
      case 'repulsor_blast':
        this.audio.playRepulsor(ev.intensity ?? 1.0);
        break;
      case 'boss_beam':
        if(ev.source==='venom')this.audio.playImpact(true);else this.audio.playWebThwip(.7);
        break;
      case 'doom_blast':
        this.audio.playDoomBlast();
        break;
      case 'doom_shield':
        this.audio.playDoomShield();
        break;
      default:
        break;
    }
  }

  private syncVisuals(dt: number): void {
    this.heroRig.update(
      this.player,
      dt,
      this.elapsed,
      this.combatWorld.suitPowerActiveTimer > 0
    );

    this.heroRig.getWristWorldPosition('left', this._leftWrist);
    this.heroRig.getWristWorldPosition('right', this._rightWrist);
    if(this.city.streetInteraction){this.city.streetWrist={x:this._rightWrist.x,y:this._rightWrist.y,z:this._rightWrist.z};this.city.streetPlayerHeight=this.player.position.y; if(this.player.activeHero!=='spiderman'||this.player.swing.active)this.city.streetInteraction.release();}
    this._wristPos.copy(
      this.player.swing.hand === 'left' ? this._leftWrist : this._rightWrist
    );
    this.vfx.updateWebLines(
      this.player,
      this._wristPos,
      this._leftWrist,
      this._rightWrist,
      this.elapsed
    );

    this.vfx.updateProjectiles(this.combatWorld.projectiles);
    const hideBeaconForBoss =
      this.cinematic.isActive() ||
      (this.combatWorld.boss.active &&
        horizDistVec3(this.player.position, this.combatWorld.boss.position) < 48);
    const nav=!this.interior?this.navigationTarget:null;
    const customBeacon=nav?{x:nav.x,y:this.city.groundHeightAt?.(nav.x,nav.z)??0,z:nav.z}:null;
    this.vfx.updateBeaconAndMarkers(
      hideBeaconForBoss ? null : (customBeacon??(this.sideRun&&this.mode==='freeswing'?sideWaypoint(this.city,this.sideRun,this.combatWorld,this.player.position)??this.combatWorld.mission.waypoint:this.combatWorld.mission.waypoint)),
      this.cinematic.isActive() ? null : this.player.candidateAnchor,
      this.cinematic.isActive()
        ? null
        : this.player.candidateZipPoint
        ? this.player.candidateZipPoint.position
        : null,
      this.player,
      this.elapsed
    );

    this.actorsMgr.syncEnemies(this.combatWorld.enemies, this.elapsed, dt,this.city.mapKind==='manhattan-preview'?this.player.position:undefined);
    const pendingBoss=(this.campaignExterior?.world??this.combatWorld).campaignProgress?.heldBoss;
    if(pendingBoss)this.actorsMgr.preloadBoss(pendingBoss.kind);
    if(this.combatWorld.campaignProgress?.finale)this.actorsMgr.preloadBoss('doom');
    if(this.combatWorld.boss.active&&this.combatWorld.boss.kind==='hulk'&&this.actorsMgr.isBossModelReady('hulk'))this.actorsMgr.preloadBoss('doom');
    this.actorsMgr.syncBoss(this.combatWorld.boss, this.elapsed, dt);
    const heldId=this.player.activeHero==='hulk'?this.player.heldCrateId:undefined;
    this.actorsMgr.syncCrates(this.combatWorld.crates,this.elapsed,heldId?{id:heldId,position:this.heroRig.getWristWorldPosition('right',this._crateWrist)}:undefined);
    this.actorsMgr.syncDrones(this.combatWorld.drones, this.elapsed);

    const civPositions: Vec3[] = [];
    const civSaved: boolean[] = [];
    for (const c of this.combatWorld.crimes) {
      for (const cp of c.civilianPositions) {
        civPositions.push(cp);
        civSaved.push(c.completed);
      }
    }
    if(this.sideRun?.stage==='active'&&this.sideRun.activity.kind==='rescue'&&this.sideRun.site){civPositions.push(this.sideRun.escort??this.sideRun.site);civSaved.push(false);}
    const operation=this.combatWorld.campaignProgress;
    this.vfx.updatePuzzleMarkers(operation?.finale?operation.finale.nodes:operation?.stage==='active'&&this.combatWorld.mission.operation?.kind==='puzzle'?operation.route:[],operation?.finale?.index??operation?.routeIndex??0,operation?.finale?[0,1,2]:operation?campaignPuzzleOrder(operation.chapter):undefined);
    this.vfx.updatePursuitTarget(operation?.stage==='active'&&this.combatWorld.mission.operation?.kind==='pursuit'?operation.pursuit:null,this._wristPos);
    if(operation?.site&&!operation.finished&&this.combatWorld.mission.operation?.kind==='rescue'){civPositions.push(operation.escort??operation.site);civSaved.push(false);}
    this.actorsMgr.syncCivilians(civPositions, civSaved, this.elapsed,this.player.position);

    // Move the light in shadow texel increments to reduce crawling edges.
    const step=2*this.sunLight.shadow.camera.right/this.sunLight.shadow.mapSize.width;
    const snapX=Math.round(this.player.position.x/step)*step;
    const snapY=Math.round(this.player.position.y/step)*step;
    const snapZ=Math.round(this.player.position.z/step)*step;
    if(snapX!==this.lastShadowSnapX||snapY!==this.lastShadowSnapY||snapZ!==this.lastShadowSnapZ){
      this.lastShadowSnapX=snapX;this.lastShadowSnapY=snapY;this.lastShadowSnapZ=snapZ;
      this.sunLight.target.position.set(snapX,snapY,snapZ);
      this.sunLight.position.set(
        snapX + WEATHER_PRESETS[this.weatherMode].sunDir[0]*190,
        snapY + WEATHER_PRESETS[this.weatherMode].sunDir[1]*190,
        snapZ + WEATHER_PRESETS[this.weatherMode].sunDir[2]*190
      );
      if(this.highQuality)this.renderer.shadowMap.needsUpdate=true;
    }
    this.skyDome.position.copy(this.camera.position);
    (this.skyDome.material as THREE.ShaderMaterial).uniforms.cloudTime.value=performance.now()*.001;
  }

  private updateTitleCamera(dt: number): void {
    if(this.city.mapKind==='manhattan-preview'){
      const p=this.player.position;const ground=this.city.groundHeightAt;
      if(ground){p.y=ground(p.x,p.z);this.player.groundY=p.y;}
      this.camPos.set(p.x-4,p.y+5,p.z+8);this.camLook.set(p.x,p.y+2,p.z);
      this.camera.position.copy(this.camPos);this.camera.lookAt(this.camLook);return;
    }
    const sway = Math.sin(this.elapsed * 0.28);
    const tx = 14.8 + sway * 1.1;
    const ty = 45.7 + Math.sin(this.elapsed * 0.45) * 0.2;
    const tz = -14.6 + Math.cos(this.elapsed * 0.22) * 0.9;

    this.camPos.x = damp(this.camPos.x, tx, 3.0, dt);
    this.camPos.y = damp(this.camPos.y, ty, 3.0, dt);
    this.camPos.z = damp(this.camPos.z, tz, 3.0, dt);

    this.camLook.set(17.4, 45.1, -20.5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateGameplayCamera(dt: number, speedMph: number): void {
    const isBoss = this.combatWorld.boss.active && this.combatWorld.boss.action !== 'defeated' && horizDistVec3(this.player.position,this.combatWorld.boss.position)<45;
    const isSwinging = this.player.swing.active;
    const isDiving = this.player.diving;
    const inCombat=isBoss||this.player.attackState.active||this.combatWorld.comboTimer>0;
    if (
      this.mobileControls &&
      !this.draggingLook &&
      this.elapsed - this.lastTouchLookAt > 1.2 &&
      (isSwinging || this.player.isFlying || (speedMph > 12 && !inCombat))
    ) {
      const followRate = isSwinging || this.player.isFlying ? 2.4 : 1.7;
      this.camYaw = dampAngle(this.camYaw, this.player.yaw, followRate, dt);
    }

    const isLargeHero = this.player.activeHero !== 'spiderman';
    const framing=cameraFraming(isLargeHero,isSwinging||this.player.isFlying,isDiving,isBoss,this.player.wall.active,speedMph);
    const finisher=this.player.attackState.active&&this.player.attackState.type==='finisher'&&!this.reducedMotion?finisherView(this.player.attackState.timer/this.player.attackState.duration):0;
    const dist=framing.distance*(1-.18*finisher),heightOffset=framing.height;

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);

    const anchor: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + (isLargeHero ? 2.15 : 1.55),
      z: this.player.position.z,
    };

    const rawOffset: Vec3 = {
      x: sinY * cosP * dist+cosY*framing.shoulder,
      y: sinP * dist + heightOffset * 0.45,
      z: cosY * cosP * dist-sinY*framing.shoulder,
    };

    const target=safeCameraPosition(anchor,{x:anchor.x+rawOffset.x,y:anchor.y+rawOffset.y,z:anchor.z+rawOffset.z},this.city);
    this._desiredCamPos.set(target.x,target.y,target.z);

    this._desiredLook.set(
      anchor.x - sinY * framing.lead+cosY*framing.shoulder*.5,
      anchor.y + 0.25 - sinP * 1.4,
      anchor.z - cosY * framing.lead-sinY*framing.shoulder*.5
    );
    if (isBoss && horizDistVec3(this.player.position, this.combatWorld.boss.position) < 36) {
      const toBoss = subVec3(this.combatWorld.boss.position, this.player.position);
      const influence=Math.min(.2,3.5/Math.max(1,Math.hypot(toBoss.x,toBoss.z)));
      this._desiredLook.x += toBoss.x * influence;
      this._desiredLook.y += 0.45;
      this._desiredLook.z += toBoss.z * influence;
    }

    const distanceNow=Math.hypot(this.camPos.x-anchor.x,this.camPos.y-anchor.y,this.camPos.z-anchor.z);
    const distanceTarget=Math.hypot(target.x-anchor.x,target.y-anchor.y,target.z-anchor.z);
    // Retract rapidly at obstacles and extend slowly to avoid popping.
    const posDamp=distanceTarget<distanceNow-.6?22:isSwinging?10:12;
    this.camPos.x=damp(this.camPos.x,target.x,posDamp,dt);
    this.camPos.y=damp(this.camPos.y,target.y,posDamp,dt);
    this.camPos.z=damp(this.camPos.z,target.z,posDamp,dt);
    const safe=safeCameraPosition(anchor,this.camPos,this.city);
    this.camPos.set(safe.x,safe.y,safe.z);
    if(this.city.groundHeightAt)this.camPos.y=Math.max(this.camPos.y,this.city.groundHeightAt(this.camPos.x,this.camPos.z)+.85);
    if(this.interior)this.camPos.y=Math.min(ROOM_CEILING-.6,this.camPos.y);

    this.camLook.x = damp(this.camLook.x, this._desiredLook.x, 16, dt);
    this.camLook.y = damp(this.camLook.y, this._desiredLook.y, 16, dt);
    this.camLook.z = damp(this.camLook.z, this._desiredLook.z, 16, dt);

    const targetFov = gameplayFov(speedMph,isDiving,inCombat)-5*finisher;
    this.camFov = damp(this.camFov, targetFov, 7, dt);
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    const targetRoll = isSwinging ? clamp(this.player.roll * 0.14, -0.09, 0.09) : 0;
    this.camRoll = damp(this.camRoll, targetRoll, 6, dt);
    const shake = this.reducedMotion?0:this.combatWorld.cameraTrauma * this.combatWorld.cameraTrauma;
    const shakeX = Math.sin(this.elapsed * 38) * 0.022 * shake;
    const shakeY = Math.cos(this.elapsed * 43) * 0.018 * shake;
    this.camera.rotation.z += this.camRoll + shakeX;
    this.camera.rotation.x += shakeY;
  }

  private emitHud(): void {
    const p = this.player;
    const cw = this.combatWorld;
    const speedMph = Math.round(
      Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z) * 2.237
    );

    let nearestCrime: HudSnapshot['activeCrime'] = null;
    let minCrimeDist = Infinity;
    for (const c of cw.crimes) {
      if (c.completed) continue;
      const d = horizDistVec3(p.position, c.location);
      if (d < minCrimeDist) {
        minCrimeDist = d;
        nearestCrime = {
          title: c.title,
          enemiesRemaining: c.enemiesRemaining,
          totalEnemies: c.totalEnemies,
          civiliansSaved: c.civiliansSaved,
          civiliansTotal: c.civiliansTotal,
          distanceM: Math.round(d),
        };
      }
    }

    const radarEnemies: { x: number; z: number; isBoss: boolean }[] = [];
    for (const e of cw.enemies) {
      if (e.aiState !== 'ko' && e.hp > 0) {
        radarEnemies.push({ x: e.position.x, z: e.position.z, isBoss: false });
      }
    }
    if (cw.boss.active && cw.boss.hp > 0) {
      radarEnemies.push({ x: cw.boss.position.x, z: cw.boss.position.z, isBoss: true });
    }

    const lvl = getLevelFromXp(cw.xp);
    const gadgetsCopy = {} as Record<GadgetId, (typeof cw.gadgets)[GadgetId]>;
    for (const key of Object.keys(cw.gadgets) as GadgetId[]) {
      gadgetsCopy[key] = { ...cw.gadgets[key] };
    }

    const sideTarget=this.sideRun&&this.mode==='freeswing'?sideWaypoint(this.city,this.sideRun,cw,p.position):null;
    const waypoint=sideTarget??cw.mission.waypoint;
    const snapshot: HudSnapshot = {
      sideActivity:this.mode==='freeswing'&&(!this.interior||this.sideRun)?sideHud(this.sideSelected,this.sideRun,this.sideRecords,cw,this.campaignCompleted):undefined,
      screen: this.screen,
      mode: this.mode,
      activeHero: p.activeHero,
      isFlying: Boolean(p.isFlying),
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      focus: Math.round(p.focus),
      webFluid: Math.round(p.webFluid),
      speedMph,
      altitudeM: Math.max(0, Math.round(p.position.y)),
      traversalLabel: getTraversalLabel(p),
      isSwinging: p.swing.active,
      isWallRunning: p.wall.active,
      isDiving: p.diving,
      canWebAnchor: p.candidateAnchor !== null,
      canWebZip: p.candidateZipPoint !== null,
      canPointLaunch: p.webZip.isPointLaunchReady,
      canFinisher: p.focus >= 50 || cw.boss.finisherReady,
      spiderSense: p.spiderSenseActive,
      perfectDodgeActive: p.perfectDodgeTimer > 0,
      combo: cw.combo,
      maxCombo: cw.maxCombo,
      score: cw.score,
      bestScore: Math.max(this.bestScore, cw.score),
      elapsedSec: Math.round(cw.elapsedSec),
      mission: { ...cw.mission },
      activeCrime: nearestCrime,
      boss: cw.boss.active
        ? {
            active: cw.boss.active,
            kind: cw.boss.kind,
            name: cw.boss.name,
            title: cw.boss.title,
            hp: Math.round(cw.boss.hp),
            maxHp: cw.boss.maxHp,
            armorShield: Math.round(cw.boss.armorShield),
            maxArmorShield: cw.boss.maxArmorShield,
            phase: cw.boss.phase,
            maxPhases: cw.boss.maxPhases,
            staggered: cw.boss.action === 'staggered',
            finisherReady: cw.boss.finisherReady,
            webbedPercent: Math.round(cw.boss.webbedAmount),
            attackLabel: cw.boss.action==='staggered'?'COUNTER WINDOW':cw.boss.action==='phase_transition'?'PHASE SHIFT':cw.boss.attackLabel,
            telegraphProgress:cw.boss.telegraphType==='none'?0:cw.boss.telegraphProgress,
            recoverySeconds:cw.boss.action==='staggered'?Math.max(0,cw.boss.staggerTimer):0,
          }
        : null,
      cinematicIntro: this.cinematic.getHudState(),
      banner: cw.banner
        ? { title: cw.banner.title, subtitle: cw.banner.subtitle, accent: cw.banner.accent }
        : null,
      comms: cw.activeComms ? { ...cw.activeComms } : null,
      activeGadget: cw.activeGadget,
      gadgets: gadgetsCopy,
      gadgetWheelOpen: this.gadgetWheelOpen,
      activeSuit: cw.activeSuit,
      suitPowerCharge: Math.round(cw.suitPowerCharge),
      suitPowerActiveTimer: Number(cw.suitPowerActiveTimer.toFixed(1)),
      xp: cw.xp,
      level: lvl.level,
      levelXpCurrent: lvl.currentXp,
      levelXpNext: lvl.nextLevelXp,
      skillPoints: cw.skillPoints,
      unlockedSkills: [...cw.unlockedSkills],
      weatherMode: this.weatherMode,
      activeDrones: cw.drones.length,
      customModelName: this.heroRig.getCustomModelName(),
      playerPos: { ...p.position },
      playerYaw: p.yaw,
      radarCrimes: cw.crimes
        .filter((c) => !c.completed)
        .map((c) => ({ x: c.location.x, z: c.location.z, active: true })),
      radarEnemies,
      radarWaypoint: waypoint
        ? { x: waypoint.x, z: waypoint.z }
        : null,
      muted: this.audio.isMuted(),
      pointerLocked: this.pointerLocked,
      outcome: cw.outcome,
      topSpeedMph: cw.topSpeedMph,
      blocksSwung: cw.maxBlocksSwung,
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();
    if (this.customModelObjectUrl) {
      URL.revokeObjectURL(this.customModelObjectUrl);
      this.customModelObjectUrl = null;
    }
    this.audio.dispose();
    this.vfx.dispose();
    this.actorsMgr.dispose();
    this.heroRig.dispose();
    this.cityScene.dispose();
    this.campaignExterior?.scene.dispose();
    this.textures.dispose();
    this.cityRain.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.photographicEnvironment?.dispose();this.outdoorReflections.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
