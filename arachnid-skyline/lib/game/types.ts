export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type GameMode = 'campaign' | 'freeswing';
export type WeatherMode = 'sunset' | 'night' | 'rain';

export type GadgetId =
  | 'web_shooter'
  | 'impact_web'
  | 'web_bomb'
  | 'electric_web'
  | 'concussive_blast'
  | 'spider_drone';

export type SuitId =
  | 'advanced_scarlet'
  | 'stealth_noir'
  | 'iron_arachnid'
  | 'velocity_mk2'
  | 'advanced_suit'
  | 'brand_new_day'
  | 'official_spider'
  | 'friendly_neighborhood'
  | 'brand_new_day_mff'
  | 'spider_man_mcu'
  | 'ps4_advanced';

export type SkillId =
  | 'velocity_webs'
  | 'impact_mastery'
  | 'expanded_cells'
  | 'titanium_weave'
  | 'arc_capacitor'
  | 'focus_surge';

export type PlayableHeroId = 'spiderman' | 'hulk' | 'hulkbuster';

export type StoryChapterId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface CommsMessage {
  id: string;
  speaker: string;
  role: string;
  portrait: 'hero' | 'hulk' | 'hulkbuster' | 'maya' | 'captain' | 'vulture' | 'rhino' | 'venom' | 'doom' | 'shocker' | 'lizard' | 'darkseid' | 'abomination' | 'tony';
  text: string;
  duration: number;
}

export interface GadgetSlotState {
  id: GadgetId;
  ammo: number;
  maxAmmo: number;
  rechargeTimer: number;
  rechargeDuration: number;
}

export interface SpiderDroneState {
  id: string;
  position: Vec3;
  angle: number;
  life: number;
  fireCooldown: number;
}

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'double_jump'
  | 'fall'
  | 'swing_left'
  | 'swing_right'
  | 'swing_release'
  | 'flip'
  | 'dive'
  | 'wall_run_vertical'
  | 'wall_run_left'
  | 'wall_run_right'
  | 'wall_climb'
  | 'ledge_vault'
  | 'slide'
  | 'dodge'
  | 'land_hard'
  | 'melee_1'
  | 'melee_2'
  | 'melee_3'
  | 'melee_4'
  | 'heavy_attack'
  | 'uppercut'
  | 'air_attack'
  | 'ground_slam'
  | 'web_shot'
  | 'web_zip'
  | 'web_pull'
  | 'finisher'
  | 'hit_react';

export interface KeyBindings {
  forward: string;
  backward: string;
  left: string;
  right: string;
  jump: string;
  sprint: string;
  webZip: string;
  webAttack: string;
  finisher: string;
  dive: string;
  dodge: string;
  pause: string;
  altSwing: string;
  suitPower?: string;
  gadgetWheel?: string;
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  webZip: 'KeyE',
  webAttack: 'KeyQ',
  finisher: 'KeyF',
  dive: 'ControlLeft',
  dodge: 'AltLeft',
  pause: 'Escape',
  altSwing: 'KeyC',
  suitPower: 'KeyV',
  gadgetWheel: 'Tab',
};

export interface InputState {
  moveX: number; // -1..1
  moveZ: number; // -1..1 (forward is +1)
  cameraYaw: number;
  cameraPitch: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  sprintHeld: boolean;
  swingHeld: boolean;
  swingPressed: boolean;
  attackPressed: boolean;
  attackHeld: boolean;
  webZipPressed: boolean;
  webAttackPressed: boolean;
  finisherPressed: boolean;
  diveHeld: boolean;
  dodgePressed: boolean;
  trickPressed: boolean;
  suitPowerPressed?: boolean;
  scanHeld?:boolean;
}

export type BuildingStyle =
  | 'glass_tower'
  | 'art_deco'
  | 'brick_midrise'
  | 'spire_landmark'
  | 'construction'
  | 'bridge_pylon'
  | 'warehouse';

export interface BuildingAABB {
  id: string;
  /** Optional world-space footprint rings, flat x/z pairs: outer followed by holes. */
  footprint?: number[][];
  x: number; // center X
  z: number; // center Z
  width: number; // full X extent
  depth: number; // full Z extent
  height: number; // top Y (base is 0)
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  style: BuildingStyle;
  colorIndex: number;
  hasHelipad?: boolean;
  hasSpire?: boolean;
  hasWaterTower?: boolean;
  isClimbable: boolean;
  isSwingable: boolean;
}

export interface ZipPoint {
  id: string;
  position: Vec3;
  buildingId: string;
  type: 'ledge' | 'crane' | 'spire' | 'bridge';
}

export interface SwingState {
  active: boolean;
  hand: 'left' | 'right';
  anchor: Vec3;
  anchorBuildingId: string;
  ropeLength: number;
  minRopeLength: number;
  maxRopeLength: number;
  tension: number;
  swingTime: number;
  boostUsed: boolean;
  lastHand: 'left' | 'right';
}

export interface WallState {
  active: boolean;
  mode: 'vertical' | 'horizontal_left' | 'horizontal_right' | 'climb';
  normal: Vec3;
  buildingId: string;
  stamina: number;
  wallJumpCooldown: number;
}

export interface WebZipState {
  active: boolean;
  target: Vec3;
  startPos: Vec3;
  progress: number;
  duration: number;
  isPointLaunchReady: boolean;
  pointLaunchWindow: number;
}

export interface PlayerState {
  activeHero: PlayableHeroId;
  position: Vec3;
  velocity: Vec3;
  yaw: number; // facing direction in radians (0 = -Z)
  pitch: number; // body tilt
  roll: number; // banking tilt
  radius: number;
  height: number;
  grounded: boolean;
  isFlying: boolean;
  heroSpecialCooldown: number;
  cinematicPose?: {speaking:boolean;progress:number};
  heavyPose?: {motion:'grab'|'throw'|'clap'|'cast'|'roar';remaining:number;duration:number};
  heldCrateId?: string;
  groundY: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  dodgeBufferTimer: number;
  attackBufferTimer: number;
  doubleJumpAvailable: boolean;
  hp: number;
  maxHp: number;
  focus: number; // 0..100 for Finisher & Heal
  webFluid: number; // 0..100 for Web Shots
  maxWebFluid: number;
  stamina: number;
  swing: SwingState;
  wall: WallState;
  webZip: WebZipState;
  diving: boolean;
  diveEnergy: number; // stored energy from diving into a swing
  sliding: boolean;
  slideTimer: number;
  dodging: boolean;
  dodgeTimer: number;
  dodgeDir: Vec3;
  perfectDodgeTimer: number; // slow-mo counter window
  invulnTimer: number;
  vaultTimer: number;
  trickTimer: number;
  trickCount: number;
  airTime: number;
  blocksTraversedWithoutGround: number;
  lastBlockKey: string;
  animState: AnimationState;
  animTime: number;
  attackState: {
    active: boolean;
    type:
      | 'none'
      | 'light_1'
      | 'light_2'
      | 'light_3'
      | 'light_4'
      | 'heavy'
      | 'uppercut'
      | 'air_combo'
      | 'ground_slam'
      | 'web_strike'
      | 'finisher';
    timer: number;
    duration: number;
    hitApplied: boolean;
    comboStep: number;
    comboResetTimer: number;
    targetId: string | null;
  };
  hitFlashTimer: number;
  hitReactTimer: number;
  distanceTraveled: number;
  squashScale: Vec3;
  candidateAnchor: Vec3 | null;
  candidateZipPoint: ZipPoint | null;
  spiderSenseActive: boolean;
  spiderSenseIntensity: number;
  spiderSenseSource: Vec3 | null;
}

export type EnemyArchetype = 'thug' | 'marksman' | 'brute' | 'acrobat' | 'enforcer';

export type EnemyAIState =
  | 'patrol'
  | 'pursue'
  | 'strafe'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'webbed'
  | 'launched'
  | 'ko';

export interface EnemyState {
  id: string;
  visualModel?: 'punisher'|'abomination'|'magneto'|'darkseid';
  archetype: EnemyArchetype;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  aiState: EnemyAIState;
  stateTimer: number;
  attackCooldown: number;
  hasAttackToken: boolean;
  webbedTimer: number;
  webStacks: number; // 2 web shots = fully immobilized
  walledToBuildingId: string | null;
  staggerTimer: number;
  hitFlashTimer: number;
  koTimer: number;
  shieldActive: boolean;
  crimeId: string;
  telegraphProgress: number; // 0..1 during windup
  aimTarget: Vec3 | null;
  animTime: number;
  stealthGuard?:{origin:Vec3;end:Vec3;travel:number;direction:1|-1;disturbed?:boolean};
}

export interface Projectile {
  id: string;
  fromEnemy: boolean;
  type:
    | 'web'
    | 'impact_web'
    | 'web_bomb'
    | 'electric_web'
    | 'bullet'
    | 'plasma'
    | 'volt_bolt'
    | 'drone_bolt'
    | 'crate';
  position: Vec3;
  velocity: Vec3;
  radius: number;
  damage: number;
  life: number;
  targetId?: string;
  source?:BossKind|PlayableHeroId;
}

export interface ThrowCrate {
  id: string;
  position: Vec3;
  velocity: Vec3;
  pulled: boolean;
  thrown: boolean;
  active: boolean;
  respawnTimer: number;
  home?:Vec3;
}

export type CrimeType = 'armored_heist' | 'rooftop_raid' | 'waterfront_hostage';

export interface CrimeEvent {
  id: string;
  type: CrimeType;
  title: string;
  subtitle: string;
  location: Vec3;
  radius: number;
  active: boolean;
  completed: boolean;
  enemiesRemaining: number;
  totalEnemies: number;
  civiliansTotal: number;
  civiliansSaved: number;
  civilianPositions: Vec3[];
}

export type BossKind = 'vulture' | 'rhino' | 'venom' | 'doom' | 'hulk' | 'shocker' | 'lizard' | 'darkseid' | 'abomination';
export type BossPhase = 0 | 1 | 2 | 3; // 0 = inactive, 1..3 = active phases
export type BossAction =
  | 'intro'
  | 'idle'
  | 'stalk'
  | 'leap_slam'
  | 'claw_combo'
  | 'plasma_sweep'
  | 'hover_barrage'
  | 'overdrive_charge'
  | 'volt_blink'
  | 'volt_storm'
  | 'staggered'
  | 'phase_transition'
  | 'defeated';

export interface BossState {
  active: boolean;
  kind: BossKind;
  introPlayed: boolean;
  name: string;
  title: string;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  armorShield: number; // Rhino armor / Venom symbiote shield (0 = broken)
  maxArmorShield: number;
  phase: BossPhase;
  maxPhases: number;
  action: BossAction;
  actionTimer: number;
  actionDuration: number;
  telegraphProgress: number;
  telegraphType: 'none' | 'ring' | 'beam' | 'charge';
  telegraphRadius: number;
  targetPos: Vec3;
  webbedAmount: number; // 0..100, fills up to expose stagger window
  staggerTimer: number;
  hitFlashTimer: number;
  finisherReady: boolean;
  attackCooldown: number;
  animTime: number;
  arenaCenter?: Vec3;
  attackIndex?: number;
  attackOrigin?: Vec3;
  attackLabel?: string;
  attackDamage?: number;
  attackRecovery?: number;
  attackHits?: number;
  telegraphGroundY?: number;
  recoveryExposed?: boolean;
  regenerationRemaining?: number;
}

export interface CinematicIntroState {
  active: boolean;
  kind: BossKind;
  title: string;
  alias: string;
  subtitle: string;
  quote: string;
  dialogue?: CommsMessage | null;
  progress: number; // 0..1
  accent: 'emerald' | 'amber' | 'violet' | 'doom' | 'lime';
}

export type MissionStage =
  | 'swing_patrol'
  | 'stop_crimes'
  | 'volt_approach'
  | 'volt_fight'
  | 'harbor_siege'
  | 'boss_approach'
  | 'boss_fight'
  | 'victory';

export interface MissionState {
  stage: MissionStage;
  chapter: StoryChapterId;
  chapterCode: string;
  title: string;
  objective: string;
  waypoint: Vec3 | null;
  crimesCleared: number;
  crimesRequired: number;
  civiliansSaved: number;
  enemiesDefeated: number;
  operation?: {index:number;total:number;completed:number;totalCampaign:number;kind:'recon'|'combat'|'intercept'|'rescue'|'stealth'|'puzzle'|'pursuit';progress:number;detail?:string;remaining?:number;alert?:number};
}

export interface CombatEvent {
  type:
    | 'swing_attach'
    | 'swing_boost'
    | 'swing_release'
    | 'web_zip'
    | 'point_launch'
    | 'wall_run_start'
    | 'jump'
    | 'land_hard'
    | 'trick'
    | 'melee_hit'
    | 'heavy_hit'
    | 'web_shot'
    | 'web_pull'
    | 'web_bomb_detonate'
    | 'electric_arc'
    | 'concussive_blast'
    | 'drone_deploy'
    | 'suit_power'
    | 'perfect_dodge'
    | 'finisher'
    | 'player_hit'
    | 'enemy_ko'
    | 'crime_clear'
    | 'boss_intro'
    | 'boss_phase'
    | 'boss_slam'
    | 'boss_beam'
    | 'boss_stagger'
    | 'crate_break'
    | 'bullet_muzzle'
    | 'projectile_impact'
    | 'boss_claw'
    | 'boss_charge'
    | 'hulk_smash'
    | 'hulk_clap'
    | 'hulk_roar'
    | 'repulsor_blast'
    | 'doom_blast'
    | 'doom_shield'
    | 'victory'
    | 'defeat';
  position: Vec3;
  intensity?: number;
  label?: string;
  source?:BossKind|PlayableHeroId;
  direction?:Vec3;
  radius?:number;
  surface?:'ground'|'wall'|'actor';
  projectileKind?:Projectile['type'];
}

export interface HudSnapshot {
  screen: GameScreenState;
  sideActivity?:import('./sideActivities').SideHud;
  mode: GameMode;
  activeHero: PlayableHeroId;
  hp: number;
  maxHp: number;
  focus: number;
  webFluid: number;
  speedMph: number;
  altitudeM: number;
  traversalLabel: string;
  isSwinging: boolean;
  isWallRunning: boolean;
  isDiving: boolean;
  isFlying: boolean;
  canWebAnchor: boolean;
  canWebZip: boolean;
  canPointLaunch: boolean;
  canFinisher: boolean;
  spiderSense: boolean;
  perfectDodgeActive: boolean;
  combo: number;
  maxCombo: number;
  score: number;
  bestScore: number;
  elapsedSec: number;
  mission: MissionState;
  activeCrime: {
    title: string;
    enemiesRemaining: number;
    totalEnemies: number;
    civiliansSaved: number;
    civiliansTotal: number;
    distanceM: number;
  } | null;
  boss: {
    active: boolean;
    kind: BossKind;
    name: string;
    title: string;
    hp: number;
    maxHp: number;
    armorShield: number;
    maxArmorShield: number;
    phase: BossPhase;
    maxPhases: number;
    staggered: boolean;
    finisherReady: boolean;
    webbedPercent: number;
    attackLabel?: string;
    telegraphProgress?: number;
    recoverySeconds?: number;
  } | null;
  cinematicIntro: CinematicIntroState | null;
  banner: {
    title: string;
    subtitle: string;
    accent: 'crimson' | 'gold' | 'cyan';
  } | null;
  comms: CommsMessage | null;
  activeGadget: GadgetId;
  gadgets: Record<GadgetId, GadgetSlotState>;
  gadgetWheelOpen: boolean;
  activeSuit: SuitId;
  suitPowerCharge: number; // 0..100
  suitPowerActiveTimer: number;
  xp: number;
  level: number;
  levelXpCurrent: number;
  levelXpNext: number;
  skillPoints: number;
  unlockedSkills: SkillId[];
  weatherMode: WeatherMode;
  activeDrones: number;
  customModelName: string | null;
  playerPos: Vec3;
  playerYaw: number;
  radarCrimes: { x: number; z: number; active: boolean }[];
  radarEnemies: { x: number; z: number; isBoss: boolean }[];
  radarWaypoint: { x: number; z: number } | null;
  muted: boolean;
  pointerLocked: boolean;
  outcome: 'none' | 'victory' | 'defeat';
  topSpeedMph: number;
  blocksSwung: number;
}

export interface RunSummary {
  outcome: 'victory' | 'defeat';
  score: number;
  bestScore: number;
  clearTimeSec: number;
  crimesCleared: number;
  civiliansSaved: number;
  enemiesDefeated: number;
  maxCombo: number;
  topSpeedMph: number;
  bossHpPercentRemaining: number;
  xpEarned?: number;
  chapterReached?: StoryChapterId;
}

export interface CampaignCheckpoint {chapter:StoryChapterId;index:number;encounter?:'doom'|'doom_relay'}

export interface SaveData {
  bestScore: number;
  highestMissionStage: MissionStage;
  crimesClearedTotal: number;
  bossDefeatedCount: number;
  topSpeedMph: number;
  savedAt: number;
  xp: number;
  skillPoints: number;
  unlockedSkills: SkillId[];
  activeSuit: SuitId;
  activeHero?: PlayableHeroId;
  weatherMode: WeatherMode;
  highestChapter: StoryChapterId;
  campaignCompleted?:boolean;
  campaignCheckpoint?:CampaignCheckpoint|null;
  campaignPlaySeconds?:number;
  sideRecords?:import('./sideActivities').SideRecords;
}
