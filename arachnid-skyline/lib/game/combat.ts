import type {
  BossKind,
  BossState,
  CombatEvent,
  CommsMessage,
  CrimeEvent,
  EnemyArchetype,
  EnemyState,
  GadgetId,
  GadgetSlotState,
  GameMode,
  InputState,
  MissionState,
  PlayerState,
  Projectile,
  SkillId,
  SpiderDroneState,
  StoryChapterId,
  SuitId,
  ThrowCrate,
  Vec3,
} from './types';
import {
  addVec3,
  clamp,
  damp,
  distVec3,
  forwardFromYaw,
  horizDistVec3,
  lenVec3,
  normalizeVec3,
  scaleVec3,
  subVec3,
  vec3,
  yawFromDir,
} from './math';
import { CityLayout, getSupportHeightAt, raycastCity, nearbyBuildings } from './cityData';
import {footprintOverlaps} from './buildingFootprints';
import { GRAVITY } from './physics';
import { bossPattern,bossAttackCrossed,bossRecoveryDamage,bossPhaseHealthFloor } from './bossPatterns';
import {attackContactFraction,shieldFacesAttacker,squadAttackAllowed,squadOrbit,sameElevation} from './combatPolish';
import { planStreetPatrol, distanceXZ } from './streetPatrol';
import { stepCampaignOperations,beginFinaleRelay,createCampaignProgress,type CampaignProgress } from './campaignOperations';
import {
  createInitialGadgetSlots,
  getHeroMeta,
  getLevelFromXp,
  getSuitMeta,
  STORY_CHAPTERS,
  STORY_COMMS,
} from './gadgetsAndStory';

export interface WorldCombatState {
  mode: GameMode;
  enemies: EnemyState[];
  crimes: CrimeEvent[];
  projectiles: Projectile[];
  crates: ThrowCrate[];
  drones: SpiderDroneState[];
  boss: BossState;
  voltDefeated: boolean;
  mission: MissionState;
  activeGadget: GadgetId;
  gadgets: Record<GadgetId, GadgetSlotState>;
  activeSuit: SuitId;
  suitPowerCharge: number; // 0..100
  suitPowerActiveTimer: number;
  xp: number;
  xpEarnedThisRun: number;
  skillPoints: number;
  unlockedSkills: SkillId[];
  commsQueue: CommsMessage[];
  activeComms: CommsMessage | null;
  activeCommsTimer: number;
  combo: number;
  comboTimer: number;
  maxCombo: number;
  score: number;
  hitstopTimer: number;
  cameraTrauma: number;
  banner: {
    title: string;
    subtitle: string;
    accent: 'crimson' | 'gold' | 'cyan';
    timer: number;
  } | null;
  outcome: 'none' | 'victory' | 'defeat';
  outcomeDelayTimer: number;
  elapsedSec: number;
  patrolCycle: number;
  campaignProgress?: CampaignProgress;
  streetPatrol?: {sequence:number;completed:number;retryAt:number};
  streetPatrolAttemptAt?: number;
  topSpeedMph: number;
  maxBlocksSwung: number;
}

const ARCHETYPE_SPECS: Record<
  EnemyArchetype,
  { hp: number; radius: number; height: number; speed: number; damage: number }
> = {
  thug: { hp: 55, radius: 0.55, height: 1.8, speed: 6.8, damage: 9 },
  marksman: { hp: 45, radius: 0.52, height: 1.78, speed: 5.8, damage: 11 },
  brute: { hp: 125, radius: 0.85, height: 2.3, speed: 5.4, damage: 18 },
  acrobat: { hp: 65, radius: 0.5, height: 1.75, speed: 9.8, damage: 12 },
  enforcer: { hp: 90, radius: 0.62, height: 1.9, speed: 6.2, damage: 14 },
};

export function createEnemy(
  id: string,
  archetype: EnemyArchetype,
  pos: Vec3,
  crimeId: string,
  visualModel?:EnemyState['visualModel']
): EnemyState {
  const spec = ARCHETYPE_SPECS[archetype];
  return {
    id,
    archetype,
    visualModel,
    position: { ...pos },
    velocity: vec3(),
    yaw: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    radius: spec.radius,
    height: spec.height,
    aiState: 'patrol',
    stateTimer: 0,
    attackCooldown: 0.6 + Math.random() * 0.9,
    hasAttackToken: false,
    webbedTimer: 0,
    webStacks: 0,
    walledToBuildingId: null,
    staggerTimer: 0,
    hitFlashTimer: 0,
    koTimer: 0,
    shieldActive: archetype === 'enforcer',
    crimeId,
    telegraphProgress: 0,
    aimTarget: null,
    animTime: Math.random() * 6,
  };
}

export function createBossState(kind: BossKind, arenaCenter: Vec3): BossState {
  if(kind==='abomination'){
    return {
      active: false,
      arenaCenter:{...arenaCenter},
      kind: 'abomination',
      introPlayed: false,
      name: 'ABOMINATION',
      title: 'EMIL BLONSKY · GAMMA RECKONING',
      position: { x: arenaCenter.x, y: arenaCenter.y, z: arenaCenter.z + 6 },
      velocity: vec3(),
      yaw: Math.PI,
      hp: 780,
      maxHp: 780,
      armorShield: 110,
      maxArmorShield: 110,
      phase: 0,
      maxPhases: 3,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 1.1,
      telegraphProgress: 0,
      telegraphType: 'none',
      telegraphRadius: 9.0,
      targetPos: { ...arenaCenter },
      webbedAmount: 0,
      staggerTimer: 0,
      hitFlashTimer: 0,
      finisherReady: false,
      attackCooldown: 1.05,
      animTime: 0,
    };
  }
 if(kind==='darkseid'){const base=createBossState('doom',arenaCenter);return {...base,kind,name:'DARKSEID',title:'LORD OF APOKOLIPS · OMEGA EFFECT',position:{...arenaCenter},hp:850,maxHp:850,armorShield:100,maxArmorShield:100};}
  if(kind==='shocker'||kind==='lizard'){
    const base=createBossState('rhino',arenaCenter),shocker=kind==='shocker';
    return {...base,kind,name:shocker?'SHOCKER':'LIZARD',title:shocker?'HERMAN SCHULTZ · VIBRO GAUNTLETS':'CURT CONNORS · UNSTABLE SERUM',
      hp:shocker?420:540,maxHp:shocker?420:540,armorShield:shocker?80:0,maxArmorShield:shocker?80:0,
      maxPhases:shocker?2:3,regenerationRemaining:shocker?0:45};
  }
  if (kind === 'vulture') {
    return {
      active: false,
      arenaCenter:{...arenaCenter},
      kind: 'vulture',
      introPlayed: false,
      name: 'VULTURE',
      title: 'ADRIAN TOOMES · CHITAURI WING-RIG',
      position: { x: arenaCenter.x, y: arenaCenter.y, z: arenaCenter.z + 6 },
      velocity: vec3(),
      yaw: Math.PI,
      hp: 340,
      maxHp: 340,
      armorShield: 0,
      maxArmorShield: 0,
      phase: 0,
      maxPhases: 2,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 1,
      telegraphProgress: 0,
      telegraphType: 'none',
      telegraphRadius: 6.5,
      targetPos: { ...arenaCenter },
      webbedAmount: 0,
      staggerTimer: 0,
      hitFlashTimer: 0,
      finisherReady: false,
      attackCooldown: 1.0,
      animTime: 0,
    };
  }
  if (kind === 'rhino') {
    return {
      active: false,
      arenaCenter:{...arenaCenter},
      kind: 'rhino',
      introPlayed: false,
      name: 'RHINO',
      title: 'ALEKSEI SYTSEVICH · ARMORED JUGGERNAUT',
      position: { x: arenaCenter.x, y: arenaCenter.y, z: arenaCenter.z + 6 },
      velocity: vec3(),
      yaw: Math.PI,
      hp: 440,
      maxHp: 440,
      armorShield: 100,
      maxArmorShield: 100,
      phase: 0,
      maxPhases: 2,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 1,
      telegraphProgress: 0,
      telegraphType: 'none',
      telegraphRadius: 7.5,
      targetPos: { ...arenaCenter },
      webbedAmount: 0,
      staggerTimer: 0,
      hitFlashTimer: 0,
      finisherReady: false,
      attackCooldown: 1.15,
      animTime: 0,
    };
  }
  if (kind === 'hulk') {
    const base = createBossState('rhino', arenaCenter);
    return { ...base, kind: 'hulk', name: 'HULK', title: 'BRUCE BANNER · GAMMA RAMPAGE',
      hp: 580, maxHp: 580, armorShield: 0, maxArmorShield: 0, maxPhases: 2 };
  }
  if (kind === 'doom') {
    return {
      active: false,
      arenaCenter:{...arenaCenter},
      kind: 'doom',
      introPlayed: false,
      name: 'DR. DOOM',
      title: 'VICTOR VON DOOM · SOVEREIGN OF LATVERIA',
      position: { x: arenaCenter.x, y: arenaCenter.y+2.2, z: arenaCenter.z + 5 },
      velocity: vec3(),
      yaw: Math.PI,
      hp: 760,
      maxHp: 760,
      armorShield: 140,
      maxArmorShield: 140,
      phase: 0,
      maxPhases: 3,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 1.2,
      telegraphProgress: 0,
      telegraphType: 'none',
      telegraphRadius: 7.5,
      targetPos: { ...arenaCenter },
      webbedAmount: 0,
      staggerTimer: 0,
      hitFlashTimer: 0,
      finisherReady: false,
      attackCooldown: 1.1,
      animTime: 0,
    };
  }
  return {
    active: false,
    arenaCenter:{...arenaCenter},
    kind: 'venom',
    introPlayed: false,
    name: 'VENOM',
    title: 'EDDIE BROCK · SYMBIOTE OVERLORD',
    position: { x: arenaCenter.x, y: arenaCenter.y, z: arenaCenter.z + 4 },
    velocity: vec3(),
    yaw: Math.PI,
    hp: 620,
    maxHp: 620,
    armorShield: 120,
    maxArmorShield: 120,
    phase: 0,
    maxPhases: 3,
    action: 'idle',
    actionTimer: 0,
    actionDuration: 1,
    telegraphProgress: 0,
    telegraphType: 'none',
    telegraphRadius: 6.5,
    targetPos: { ...arenaCenter },
    webbedAmount: 0,
    staggerTimer: 0,
    hitFlashTimer: 0,
    finisherReady: false,
    attackCooldown: 1.3,
    animTime: 0,
  };
}

export function createInitialBossState(arenaCenter: Vec3): BossState {
  return createBossState('venom', arenaCenter);
}

export function queueStoryComms(world: WorldCombatState, key: string): void {
  const msgs = STORY_COMMS[key];
  if (!msgs || msgs.length === 0) return;
  for (const m of msgs) {
    if (!world.commsQueue.some((q) => q.id === m.id) && world.activeComms?.id !== m.id) {
      world.commsQueue.push({ ...m });
    }
  }
}

export function grantXp(world: WorldCombatState, amount: number): void {
  const prevLevel = getLevelFromXp(world.xp).level;
  world.xp += amount;
  world.xpEarnedThisRun += amount;
  const nextLevel = getLevelFromXp(world.xp).level;
  if (nextLevel > prevLevel) {
    world.skillPoints += nextLevel - prevLevel;
    world.banner = {
      title: `LEVEL UP · LVL ${nextLevel}`,
      subtitle: `+${nextLevel - prevLevel} Skill Point Unlocked · Press [U] for Suits & Skills`,
      accent: 'gold',
      timer: 4.2,
    };
  }
}

export function hasSkill(world: WorldCombatState, skill: SkillId): boolean {
  return world.unlockedSkills.includes(skill);
}

export function createInitialCombatWorld(
  city: CityLayout,
  mode: GameMode
): WorldCombatState {
  const crimes: CrimeEvent[] = [
    {
      id: 'crime_heist',
      type: 'armored_heist',
      title: 'ARMORED CONVOY HEIST',
      subtitle: 'Grand Ave & Central St — Stop the Syndicate crew',
      location: { ...city.crimeLocations.armoredHeist },
      radius: 36,
      active: true,
      completed: false,
      enemiesRemaining: 5,
      totalEnemies: 5,
      civiliansTotal: 2,
      civiliansSaved: 0,
      civilianPositions: [
        { x: city.crimeLocations.armoredHeist.x - 10, y: 0, z: city.crimeLocations.armoredHeist.z + 7 },
        { x: city.crimeLocations.armoredHeist.x + 11, y: 0, z: city.crimeLocations.armoredHeist.z - 6 },
      ],
    },
    {
      id: 'crime_rooftop',
      type: 'rooftop_raid',
      title: 'HELIPAD RELAY RAID',
      subtitle: 'Midtown Helipad Tower — Clear airborne ambush',
      location: { ...city.crimeLocations.rooftopRaid },
      radius: 30,
      active: true,
      completed: false,
      enemiesRemaining: 4,
      totalEnemies: 4,
      civiliansTotal: 1,
      civiliansSaved: 0,
      civilianPositions: [
        {
          x: city.crimeLocations.rooftopRaid.x - 8,
          y: city.crimeLocations.rooftopRaid.y,
          z: city.crimeLocations.rooftopRaid.z - 8,
        },
      ],
    },
    {
      id: 'crime_waterfront',
      type: 'waterfront_hostage',
      title: 'HARBOR HOSTAGE STANDOFF',
      subtitle: 'South Waterfront Promenade — Rescue civilians',
      location: { ...city.crimeLocations.waterfrontHostage },
      radius: 36,
      active: true,
      completed: false,
      enemiesRemaining: 5,
      totalEnemies: 5,
      civiliansTotal: 3,
      civiliansSaved: 0,
      civilianPositions: [
        { x: city.crimeLocations.waterfrontHostage.x - 6, y: 0, z: city.crimeLocations.waterfrontHostage.z + 5 },
        { x: city.crimeLocations.waterfrontHostage.x + 1, y: 0, z: city.crimeLocations.waterfrontHostage.z + 7 },
        { x: city.crimeLocations.waterfrontHostage.x + 7, y: 0, z: city.crimeLocations.waterfrontHostage.z + 4 },
      ],
    },
  ];

  const enemies: EnemyState[] = [];
  {
    // Crime 1: Armored Convoy Heist (all 5 archetypes represented across crimes!)
    const c1 = crimes[0].location;
    enemies.push(
      createEnemy('e_c1_1', 'thug', { x: c1.x - 4, y: 0, z: c1.z - 2 }, 'crime_heist'),
      createEnemy('e_c1_2', 'thug', { x: c1.x + 4, y: 0, z: c1.z + 3 }, 'crime_heist'),
      createEnemy('e_c1_3', 'marksman', { x: c1.x - 6, y: 0, z: c1.z - 8 }, 'crime_heist'),
      createEnemy('e_c1_4', 'acrobat', { x: c1.x + 6, y: 0, z: c1.z - 5 }, 'crime_heist'),
      createEnemy('e_c1_5', 'brute', { x: c1.x, y: 0, z: c1.z - 6 }, 'crime_heist')
    );

    // Crime 2: Midtown Helipad Raid (rooftop combat!)
    const c2 = crimes[1].location;
    enemies.push(
      createEnemy('e_c2_1', 'marksman', { x: c2.x - 6, y: c2.y, z: c2.z + 4 }, 'crime_rooftop'),
      createEnemy('e_c2_2', 'acrobat', { x: c2.x + 6, y: c2.y, z: c2.z - 4 }, 'crime_rooftop'),
      createEnemy('e_c2_3', 'enforcer', { x: c2.x, y: c2.y, z: c2.z + 2 }, 'crime_rooftop'),
      createEnemy('e_c2_4', 'thug', { x: c2.x + 4, y: c2.y, z: c2.z + 5 }, 'crime_rooftop')
    );

    // Crime 3: Waterfront Hostage Standoff
    const c3 = crimes[2].location;
    enemies.push(
      createEnemy('e_c3_1', 'enforcer', { x: c3.x - 5, y: 0, z: c3.z - 4 }, 'crime_waterfront'),
      createEnemy('e_c3_2', 'brute', { x: c3.x + 4, y: 0, z: c3.z - 5 }, 'crime_waterfront'),
      createEnemy('e_c3_3', 'marksman', { x: c3.x + 9, y: 0, z: c3.z - 2 }, 'crime_waterfront'),
      createEnemy('e_c3_4', 'acrobat', { x: c3.x - 8, y: 0, z: c3.z + 1 }, 'crime_waterfront'),
      createEnemy('e_c3_5', 'thug', { x: c3.x, y: 0, z: c3.z - 2 }, 'crime_waterfront')
    );
  }

  // Initialize street actors at DEM elevation; rooftop actors retain surveyed roof height.
  if(city.groundHeightAt){
    for(const crime of crimes)if(crime.type!=='rooftop_raid')for(const pos of crime.civilianPositions)pos.y=city.groundHeightAt(pos.x,pos.z);
    for(const e of enemies)if(e.crimeId!=='crime_rooftop')e.position.y=city.groundHeightAt(e.position.x,e.position.z);
  }

  // Interactive environmental objects (Energy Crates around crime sites & Boss Arena for Web Pull throws!)
  const crates: ThrowCrate[] = [
    { id: 'cr_1', position: { x: 8, y: 0.7, z: 4 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
    { id: 'cr_2', position: { x: -8, y: 0.7, z: -5 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
    // Boss arena interactive energy barrels/crates
    { id: 'cr_b1', position: { x: city.bossArenaCenter.x - 14, y: 0.7, z: city.bossArenaCenter.z - 10 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
    { id: 'cr_b2', position: { x: city.bossArenaCenter.x + 14, y: 0.7, z: city.bossArenaCenter.z - 10 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
    { id: 'cr_b3', position: { x: city.bossArenaCenter.x - 12, y: 0.7, z: city.bossArenaCenter.z + 12 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
    { id: 'cr_b4', position: { x: city.bossArenaCenter.x + 12, y: 0.7, z: city.bossArenaCenter.z + 12 }, velocity: vec3(), pulled: false, thrown: false, active: true, respawnTimer: 0 },
  ];

  if(city.groundHeightAt){
    for(const [i,cr] of crates.entries()){
      if(i<2){cr.position.x+=city.crimeLocations.armoredHeist.x;cr.position.z+=city.crimeLocations.armoredHeist.z;}
      cr.position.y=city.groundHeightAt(cr.position.x,cr.position.z)+.7;
    }
  }
  for(const cr of crates)cr.home={...cr.position};
  const mission: MissionState =
    mode === 'freeswing'
      ? {
          stage: 'swing_patrol',
          chapter: 1,
          chapterCode: 'FREE SWING',
          title: 'FRIENDLY NEIGHBORHOOD PATROL',
          objective: 'Respond to the marked crime or explore the city freely.',
          waypoint: { ...crimes[0].location },
          crimesCleared: 0,
          crimesRequired: 3,
          civiliansSaved: 0,
          enemiesDefeated: 0,
        }
      : {
          stage: 'stop_crimes',
          chapter: 1,
          chapterCode: STORY_CHAPTERS[0].code,
          title: STORY_CHAPTERS[0].title.toUpperCase(),
          objective: 'Swing north on Grand Ave to stop Kestrel’s Armored Convoy Heist',
          waypoint: { ...crimes[0].location },
          crimesCleared: 0,
          crimesRequired: 3,
          civiliansSaved: 0,
          enemiesDefeated: 0,
        };

  const initialWorld: WorldCombatState = {
    mode,
    enemies,
    crimes,
    projectiles: [],
    crates,
    drones: [],
    boss: createInitialBossState(city.bossArenaCenter),
    voltDefeated: false,
    mission,
    activeGadget: 'web_shooter',
    gadgets: createInitialGadgetSlots(false),
    activeSuit: 'advanced_scarlet',
    suitPowerCharge: 100, // Start charged so players can test Suit Power immediately!
    suitPowerActiveTimer: 0,
    xp: 0,
    xpEarnedThisRun: 0,
    skillPoints: 2,
    unlockedSkills: [],
    commsQueue: [],
    activeComms: null,
    activeCommsTimer: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    score: 0,
    hitstopTimer: 0,
    cameraTrauma: 0,
    banner: null,
    outcome: 'none',
    outcomeDelayTimer: 0,
    elapsedSec: 0,
    patrolCycle: 0,
    topSpeedMph: 0,
    maxBlocksSwung: 0,
  };

  if (mode === 'campaign') {
    queueStoryComms(initialWorld, 'chapter1_start');
  }

  return initialWorld;
}

export function applyProgressionToWorld(
  world: WorldCombatState,
  player: PlayerState,
  opts: { xp: number; skillPoints: number; unlockedSkills: SkillId[]; activeSuit: SuitId }
): void {
  world.xp = opts.xp;
  world.skillPoints = opts.skillPoints;
  world.unlockedSkills = [...opts.unlockedSkills];
  world.activeSuit = opts.activeSuit;
  const expanded = world.unlockedSkills.includes('expanded_cells');
  const nextSlots = createInitialGadgetSlots(expanded);
  for (const k of Object.keys(nextSlots) as GadgetId[]) {
    nextSlots[k].ammo = Math.min(nextSlots[k].maxAmmo, Math.max(world.gadgets[k]?.ammo ?? nextSlots[k].maxAmmo, nextSlots[k].maxAmmo));
  }
  world.gadgets = nextSlots;
  const heroBaseHp = getHeroMeta(player.activeHero).baseMaxHp;
  const targetMaxHp = heroBaseHp + (world.unlockedSkills.includes('titanium_weave') ? 40 : 0);
  if (player.maxHp !== targetMaxHp) {
    const diff = targetMaxHp - player.maxHp;
    player.maxHp = targetMaxHp;
    if (diff > 0) player.hp = Math.min(player.maxHp, player.hp + diff);
  }
}

export function jumpToStoryChapter(
  world: WorldCombatState,
  player: PlayerState,
  city: CityLayout,
  chapterId: StoryChapterId,
  encounter?:'doom'
): Vec3 {
  // Redeploy from a clean encounter snapshot, preserving the player's upgrades and XP.
  const fresh = createInitialCombatWorld(city, 'campaign');
  world.mode = 'campaign';
  world.campaignProgress=undefined;
  world.enemies = fresh.enemies;
  world.crimes = fresh.crimes;
  world.crates = fresh.crates;
  world.projectiles = [];
  world.drones = [];
  world.mission = fresh.mission;
  world.boss = fresh.boss;
  world.voltDefeated = false;
  world.outcome = 'none';
  world.outcomeDelayTimer = 0;
  world.banner = null;
  world.commsQueue = [];
  world.activeComms = null;
  world.activeCommsTimer = 0;

  const parkCenter: Vec3 = {
    x: (city.parkRect.minX + city.parkRect.maxX) * 0.5,
    y: city.groundHeightAt?.((city.parkRect.minX+city.parkRect.maxX)*.5,(city.parkRect.minZ+city.parkRect.maxZ)*.5)??0,
    z: (city.parkRect.minZ + city.parkRect.maxZ) * 0.5,
  };

  let dest: Vec3 = { ...city.spawnPos };
  if (chapterId === 1) {
    world.mission.stage = 'stop_crimes';
    world.mission.chapter = 1;
    world.mission.chapterCode = STORY_CHAPTERS[0].code;
    world.mission.title = STORY_CHAPTERS[0].title.toUpperCase();
    world.mission.objective = 'Intercept the Armored Convoy Heist on Grand Ave';
    world.mission.waypoint = { ...world.crimes[0].location };
    dest = { x: world.crimes[0].location.x, y: 0.4, z: world.crimes[0].location.z + 24 };
    queueStoryComms(world, 'chapter1_start');
  } else if (chapterId === 2) {
    // Chapter 2: Boss 1 — VULTURE soaring over Midtown Park / Helipad Plaza!
    world.boss = createBossState('vulture', parkCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.4;
    world.mission.stage = 'volt_fight';
    world.mission.chapter = 2;
    world.mission.chapterCode = STORY_CHAPTERS[1].code;
    world.mission.title = 'BOSS: VULTURE';
    world.mission.objective = 'Ground Adrian Toomes with Electric Webs [4] & aerial combos!';
    world.mission.waypoint = { ...parkCenter };
    world.banner = {
      title: 'CHAPTER 02 · VULTURE',
      subtitle: 'Adrian Toomes swoops over Midtown — Dodge wing barrages & web-bind him!',
      accent: 'cyan',
      timer: 4.5,
    };
    dest = { x: parkCenter.x, y: 0.4, z: parkCenter.z + 18 };
    queueStoryComms(world, 'chapter2_start');
  } else if (chapterId === 3) {
    // Chapter 3: Boss 2 — RHINO rampaging in Midtown Park Plaza!
    world.voltDefeated = false;
    world.boss = createBossState('rhino', parkCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.4;
    world.mission.stage = 'volt_fight';
    world.mission.chapter = 3;
    world.mission.chapterCode = STORY_CHAPTERS[2].code;
    world.mission.title = 'BOSS: RHINO';
    world.mission.objective = 'Dodge Rhino’s armored charges & stagger him with Gadgets [Q]!';
    world.mission.waypoint = { ...parkCenter };
    world.banner = {
      title: 'CHAPTER 03 · RHINO',
      subtitle: 'Aleksei Sytsevich is tearing up Midtown Park — Use Crates & Electric Webs!',
      accent: 'gold',
      timer: 4.5,
    };
    dest = { x: parkCenter.x, y: 0.4, z: parkCenter.z + 18 };
    queueStoryComms(world, 'chapter3_intro');
  } else if (chapterId === 4) {
    world.voltDefeated = true;
    world.mission.stage = 'harbor_siege';
    world.mission.chapter = 4;
    world.mission.chapterCode = STORY_CHAPTERS[3].code;
    world.mission.title = STORY_CHAPTERS[3].title.toUpperCase();
    world.mission.objective = 'Breach the Waterfront Stronghold and rescue all 3 hostages';
    world.mission.waypoint = { ...world.crimes[2].location };
    dest = { x: world.crimes[2].location.x, y: 0.4, z: world.crimes[2].location.z + 22 };
    queueStoryComms(world, 'chapter4_start');
  } else if (chapterId === 5) {
    // Chapter 5: Boss — VENOM at Harbor Monument Plaza!
    world.voltDefeated = true;
    world.boss = createBossState('venom', city.bossArenaCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.6;
    world.mission.stage = 'boss_fight';
    world.mission.chapter = 5;
    world.mission.chapterCode = STORY_CHAPTERS[4].code;
    world.mission.title = 'BOSS: VENOM';
    world.mission.objective = 'Defeat Venom in Harbor Plaza & save Manhattan!';
    world.mission.waypoint = { ...city.bossArenaCenter };
    world.banner = {
      title: 'CHAPTER 05 · VENOM',
      subtitle: 'Eddie Brock · Symbiote Overlord — Use Sonic Blasts, Electric Webs & Suit Power!',
      accent: 'crimson',
      timer: 4.5,
    };
    dest = { x: city.bossArenaCenter.x, y: 0.4, z: city.bossArenaCenter.z + 18 };
    queueStoryComms(world, 'chapter5_intro');
  } else if(chapterId===8){
    world.enemies=[];world.crimes=[];world.voltDefeated=true;
    world.boss=createBossState('abomination',parkCenter);Object.assign(world.boss,{active:true,introPlayed:true,phase:1,action:'intro',actionTimer:0,actionDuration:1.6});
    world.mission.stage='boss_fight';world.mission.chapter=8;world.mission.chapterCode=STORY_CHAPTERS[7].code;world.mission.title='FINAL BOSS: ABOMINATION';world.mission.objective='Evade Abomination’s seismic leaps & shatter his gamma armor!';world.mission.waypoint={...parkCenter};
    world.banner={title:'CHAPTER 08 · GAMMA RECKONING',subtitle:'Emil Blonsky broke free beneath Midtown — Contain Abomination!',accent:'crimson',timer:5};
    dest={x:parkCenter.x,y:parkCenter.y+.4,z:parkCenter.z+19};queueStoryComms(world,'chapter8_intro');
    world.campaignProgress=createCampaignProgress(8);
  } else if(chapterId===7){
    world.enemies=[];world.crimes=[];world.voltDefeated=true;
    world.boss=createBossState('darkseid',parkCenter);Object.assign(world.boss,{active:true,introPlayed:true,phase:1,action:'intro',actionTimer:0,actionDuration:1.6});
    world.mission.stage='boss_fight';world.mission.chapter=7;world.mission.chapterCode=STORY_CHAPTERS[6].code;world.mission.title='DARKSEID · THE OMEGA WAR';world.mission.objective='Close the dimensional breach and defeat Darkseid';world.mission.waypoint={...parkCenter};
    world.banner={title:'CHAPTER 07 · THE OMEGA WAR',subtitle:'Doom’s reactor opened a dimensional breach',accent:'crimson',timer:5};
    dest={x:parkCenter.x,y:parkCenter.y+.4,z:parkCenter.z+19};queueStoryComms(world,'chapter7_intro');
    world.campaignProgress=createCampaignProgress(7);
  } else {
    // Chapter 6: Avengers Endgame Final Boss — DR. DOOM at Midtown Park Plaza!
    world.voltDefeated = true;
    world.boss = createBossState('hulk', parkCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.6;
    world.mission.stage = 'boss_fight';
    world.mission.chapter = 6;
    world.mission.chapterCode = STORY_CHAPTERS[5].code;
    world.mission.title = 'HULKBUSTER VS HULK';
    world.mission.objective = 'Pilot Hulkbuster. Evade Hulk’s slams and counter with heavy strikes and repulsors.';
    world.mission.waypoint = { ...parkCenter };
    world.banner = {
      title: 'CHAPTER 06 · GAMMA RAMPAGE',
      subtitle: 'Doom has corrupted Hulk — dodge his ground slams and counter during recovery!',
      accent: 'gold',
      timer: 5.0,
    };
    dest = { x: parkCenter.x, y: 0.4, z: parkCenter.z + 19 };
    queueStoryComms(world, 'chapter6_hulk');
    if(encounter==='doom'){
      world.boss=createBossState('doom',parkCenter);
      Object.assign(world.boss,{active:true,introPlayed:true,phase:1,action:'intro',actionTimer:0,actionDuration:1.6});
      world.mission.title='FINAL BOSS: DR. DOOM';world.mission.objective='Hulk is free. Defeat the architect of the gamma rampage!';
      world.banner={title:'FINAL ENCOUNTER · DR. DOOM',subtitle:'Resume the fight against Doom',accent:'gold',timer:4};
      world.commsQueue=[];queueStoryComms(world,'chapter6_intro');
    }
  }

  if(city.groundHeightAt){dest.y=city.groundHeightAt(dest.x,dest.z)+.4;player.groundY=dest.y-.4;}
  player.position = { ...dest };
  player.velocity = vec3();
  player.swing.active = false;
  player.wall.active = false;
  player.webZip.active = false;
  return dest;
}

function addComboHit(world: WorldCombatState, player: PlayerState, points: number): void {
  world.combo += 1;
  world.comboTimer = 4.2;
  if (world.combo > world.maxCombo) world.maxCombo = world.combo;
  world.score += Math.round(points * (1 + Math.min(world.combo, 25) * 0.1));
  const surgeMult = hasSkill(world, 'focus_surge') ? 1.35 : 1.0;
  player.focus = clamp(player.focus + 7.5 * surgeMult, 0, 100);
  if (world.suitPowerActiveTimer <= 0) {
    world.suitPowerCharge = clamp(world.suitPowerCharge + 5.5 * surgeMult, 0, 100);
  }
}

/**
 * Intelligent target acquisition: picks the best nearby living enemy or active Boss in range.
 */
// Segment/sphere entry time, rather than endpoint distance, prevents fast shots tunnelling.
export function sweptHitTime(from: Vec3, to: Vec3, center: Vec3, radius: number): number | null {
  const dx=to.x-from.x, dy=to.y-from.y, dz=to.z-from.z;
  const x=from.x-center.x, y=from.y-center.y, z=from.z-center.z;
  const c=x*x+y*y+z*z-radius*radius;
  if(c<=0) return 0;
  const a=dx*dx+dy*dy+dz*dz;
  if(a<1e-12) return null;
  const b=x*dx+y*dy+z*dz, disc=b*b-a*c;
  if(disc<0) return null;
  const t=(-b-Math.sqrt(disc))/a;
  return t>=0&&t<=1?t:null;
}

function unobstructed(from: Vec3, to: Vec3, city: CityLayout): boolean {
  const delta=subVec3(to,from), length=lenVec3(delta);
  return length<0.02 || !raycastCity(from,scaleVec3(delta,1/length),city.buildings,length);
}

function chest(p: Vec3, height=1): Vec3 { return {x:p.x,y:p.y+height,z:p.z}; }

export function acquireCombatTarget(
  player: PlayerState,
  world: WorldCombatState,
  cameraYaw: number,
  maxRange: number,
  city?: CityLayout
): { kind: 'enemy'; enemy: EnemyState } | { kind: 'boss'; boss: BossState } | null {
  const fwd = forwardFromYaw(cameraYaw);
  let bestEnemy: EnemyState | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.aiState === 'ko' || e.hp <= 0) continue;
    const d = distVec3(player.position, e.position);
    if (d > maxRange || (city && !unobstructed(chest(player.position),chest(e.position),city))) continue;
    const dir = normalizeVec3(subVec3(e.position, player.position));
    const align = dir.x * fwd.x + dir.z * fwd.z;
    const score = align * 14 - d * 1.15 + (e.aiState === 'webbed' ? 6 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestEnemy = e;
    }
  }

  if (world.boss.active && world.boss.action !== 'defeated' && world.boss.hp > 0) {
    const d = distVec3(player.position, world.boss.position);
    if (d <= maxRange + 3 && (!city || unobstructed(chest(player.position),chest(world.boss.position,1.5),city))) {
      const dir = normalizeVec3(subVec3(world.boss.position, player.position));
      const align = dir.x * fwd.x + dir.z * fwd.z;
      const bossScore = align * 15 - d * 1.0 + 4;
      if (bossScore > bestScore) {
        return { kind: 'boss', boss: world.boss };
      }
    }
  }

  if (bestEnemy) return { kind: 'enemy', enemy: bestEnemy };
  return null;
}

/**
 * Steps player melee combat, web attacks, finisher, crates, enemy AI (5 policies + token pool),
 * crime events, and the 3-phase Iron Mantis boss encounter.
 */
export function stepCombatAndAI(
  player: PlayerState,
  world: WorldCombatState,
  input: InputState,
  city: CityLayout,
  dt: number,
  events: CombatEvent[]
): void {
  if(world.outcome!=='none')return;
  world.elapsedSec += dt;
  if(player.heavyPose){player.heavyPose.remaining=Math.max(0,player.heavyPose.remaining-dt);if(player.heavyPose.remaining<=0)player.heavyPose=undefined;}
  if (world.banner) {
    world.banner.timer -= dt;
    if (world.banner.timer <= 0) world.banner = null;
  }
  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) world.combo = 0;
  }
  if (player.heroSpecialCooldown > 0) {
    player.heroSpecialCooldown = Math.max(0, player.heroSpecialCooldown - dt);
  }
  if (player.attackState.comboResetTimer > 0) {
    player.attackState.comboResetTimer -= dt;
    if (player.attackState.comboResetTimer <= 0) player.attackState.comboStep = 0;
  }

  // Tick Story Comms Radio Dialogue Queue
  if (world.activeComms) {
    world.activeCommsTimer -= dt;
    if (world.activeCommsTimer <= 0) {
      world.activeComms = null;
    }
  }
  if (!world.activeComms && world.commsQueue.length > 0) {
    const next = world.commsQueue.shift()!;
    world.activeComms = next;
    world.activeCommsTimer = next.duration;
  }

  // Recharge all 6 Spider-Gadget ammo cells smoothly
  for (const key of Object.keys(world.gadgets) as GadgetId[]) {
    const slot = world.gadgets[key];
    if (slot.ammo < slot.maxAmmo) {
      slot.rechargeTimer += dt;
      if (slot.rechargeTimer >= slot.rechargeDuration) {
        slot.rechargeTimer = 0;
        slot.ammo += 1;
      }
    } else {
      slot.rechargeTimer = 0;
    }
  }

  // Passive Suit Power trickle while swinging/moving fast
  if (world.suitPowerActiveTimer > 0) {
    world.suitPowerActiveTimer = Math.max(0, world.suitPowerActiveTimer - dt);
  } else {
    const passiveGain = player.swing.active ? 2.4 : 0.7;
    world.suitPowerCharge = clamp(
      world.suitPowerCharge + passiveGain * (hasSkill(world, 'focus_surge') ? 1.35 : 1) * dt,
      0,
      100
    );
  }

  // Track top speed & continuous swing blocks
  const speedMph = Math.round(Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z) * 2.237);
  if (speedMph > world.topSpeedMph) world.topSpeedMph = speedMph;
  if (player.blocksTraversedWithoutGround > world.maxBlocksSwung) {
    world.maxBlocksSwung = player.blocksTraversedWithoutGround;
  }

  // Check defeat condition (with brief 0.55s dramatic beat)
  if (player.hp <= 0 && world.outcome === 'none') {
    player.hp = 0;
    world.outcome = 'defeat';
    world.outcomeDelayTimer = 0.55;
    events.push({ type: 'defeat', position: { ...player.position }, intensity: 1.5 });
    return;
  }

  // --- 0. SUIT POWER ACTIVATION (V key when 100% charged) ---
  if (input.suitPowerPressed && world.suitPowerCharge >= 100) {
    triggerActiveSuitPower(player, world, events);
  }

  // --- 1. PLAYER FINISHER (F key when Focus >= 60 or Boss Finisher Ready) ---
  if (input.finisherPressed && !player.attackState.active && world.mission.operation?.kind!=='stealth') {
    const target = acquireCombatTarget(player, world, input.cameraYaw, 14, city);
    if (target) {
      if (target.kind === 'boss' && bossVulnerable(target.boss) && (target.boss.finisherReady || player.focus >= 60)) {
        triggerFinisherOnBoss(player, target.boss, world, city, events);
      } else if (target.kind === 'enemy' && player.focus >= 50) {
        triggerFinisherOnEnemy(player, target.enemy, world, city, events);
      }
    }
  }

  // --- 2. PLAYER 6-GADGET ARSENAL / WEB PULL / CRATE THROW (Q key) ---
  if (input.webAttackPressed && !(world.mission.operation?.kind==='pursuit'&&world.campaignProgress?.stage==='active') && !(player.attackState.active&&player.attackState.type==='finisher')) {
    handleWebAttackOrPull(player, world, input, city,events);
  }

  // --- 3. PLAYER MELEE COMBAT (Left Click — Contextual Light/Heavy/Uppercut/Air/Slam/Web-Strike) ---
  if (player.attackBufferTimer > 0 && (!player.attackState.active || (player.attackState.type!=='finisher'&&player.attackState.timer > player.attackState.duration * 0.62))) {
    player.attackBufferTimer = 0;
    startPlayerMeleeAttack(player, world, input, city, events);
  }

  if (player.attackState.active) {
    stepPlayerActiveAttack(player, world, city, dt, events);
  }

  // --- 4. STEP AUTONOMOUS SPIDER-DRONES, PROJECTILES & THROWN CRATES ---
  stepSpiderDrones(player, world, dt, events);
  stepProjectiles(player, world, city, dt, events);
  stepThrowCrates(player, world, city, dt, events);

  // Advance only the full campaign; classic encounter previews keep their original victory.
  if((world.outcome as WorldCombatState['outcome'])==='victory'&&world.mission.chapter===6&&world.campaignProgress){
    jumpToStoryChapter(world,player,city,7);
    events.splice(0,events.length,...events.filter(e=>e.type!=='victory'));
    return;
  }
  if(world.outcome!=='none')return;

  // --- 5. STEP ENEMIES (5 Distinct Archetype Policies + Attack Token Pool) ---
  stepEnemiesAI(player, world, city, dt, events);

  // --- 6. STEP CRIME EVENTS & 5-CHAPTER STORY PROGRESSION ---
  if(!stepCampaignOperations(world,player,city,dt,events,createEnemy,grantXp,input)){
    stepCrimesAndMission(player, world, city, events);
    if(world.campaignProgress&&world.campaignProgress.chapter!==world.mission.chapter)stepCampaignOperations(world,player,city,dt,events,createEnemy,grantXp,input);
  }
  city.pursuitVehicle=world.campaignProgress?.stage==='active'?world.campaignProgress.pursuit?.position:undefined;
  if(city.mapKind==='manhattan-preview')city.streetThreats=world.enemies.filter(e=>e.hp>0&&e.aiState!=='ko'&&distanceXZ(e.position,player.position)<100).map(e=>e.position).concat(world.boss.active&&world.boss.hp>0?[world.boss.position]:[]);

  // --- 7. STEP ACTIVE SUPERVILLAIN BOSS (VOLT STRIKER / IRON MANTIS) ---
  if (world.boss.active && world.boss.action !== 'defeated') {
    stepBossAI(player, world, city, dt, events);
  }

  // --- 8. UPDATE SPIDER-SENSE DANGER RING ---
  updateSpiderSense(player, world);
}

function triggerActiveSuitPower(
  player: PlayerState,
  world: WorldCombatState,
  events: CombatEvent[]
): void {
  world.suitPowerCharge = 0;
  world.suitPowerActiveTimer = 8.0;
  world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.65);

  if (player.activeHero === 'hulk') {
    player.heavyPose={motion:'roar',remaining:1.15,duration:1.15};
    player.hp = Math.min(player.maxHp, player.hp + 70);
    player.invulnTimer = 2.8;
    world.banner = {
      title: 'HULK ULTIMATE · GAMMA RAGE ROAR',
      subtitle: 'Seismic sonic roar launches enemies, shatters boss shields & heals +70 HP!',
      accent: 'gold',
      timer: 3.4,
    };
    events.push({
      type: 'hulk_roar',
      position: { ...player.position },
      intensity: 2.0,
      label: 'HULK SMASH!',
    });
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      const d = distVec3(player.position, e.position);
      if (d < 18) {
        const push = normalizeVec3(subVec3(e.position, player.position));
        e.shieldActive = false;
        e.velocity.x = push.x * 26;
        e.velocity.z = push.z * 26;
        e.velocity.y = 14;
        e.aiState = 'launched';
        applyDamageToEnemy(e, 68, player, world, true, events);
      }
    }
    if (bossVulnerable(world.boss) && distVec3(player.position, world.boss.position) < 20) {
      world.boss.action = 'staggered';
      world.boss.staggerTimer = 3.6;
      applyDamageToBoss(world.boss, 95, player, world, true, events);
    }
    return;
  }

  if (player.activeHero === 'hulkbuster') {
    player.hp = Math.min(player.maxHp, player.hp + 85);
    player.invulnTimer = 3.2;
    world.banner = {
      title: 'MARK 44 · CHEST UNIBEAM OVERDRIVE',
      subtitle: 'Veronica Arc Reactor beam shreds armor shields & restores +85 Armor!',
      accent: 'cyan',
      timer: 3.4,
    };
    events.push({
      type: 'repulsor_blast',
      position: { x: player.position.x, y: player.position.y + 1.9, z: player.position.z },
      intensity: 2.2,
      label: 'UNIBEAM OVERDRIVE!',
    });
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      if (distVec3(player.position, e.position) < 20) {
        e.shieldActive = false;
        e.velocity.y = 10;
        e.aiState = 'launched';
        applyDamageToEnemy(e, 105, player, world, true, events);
      }
    }
    if (world.boss.active && distVec3(player.position, world.boss.position) < 24) {
      applyDamageToBoss(world.boss, 115, player, world, true, events);
    }
    return;
  }

  const suit = getSuitMeta(world.activeSuit);
  world.banner = {
    title: `SUIT POWER · ${suit.powerName.toUpperCase()}`,
    subtitle: suit.powerDesc,
    accent: 'cyan',
    timer: 3.2,
  };
  events.push({
    type: 'suit_power',
    position: { ...player.position },
    intensity: 1.8,
    label: suit.powerName.toUpperCase(),
  });

  if (['advanced_scarlet','advanced_suit','brand_new_day','official_spider','friendly_neighborhood','brand_new_day_mff','spider_man_mcu','ps4_advanced'].includes(world.activeSuit)) {
    // Web Blossom: 360° web hurricane immobilizing all nearby enemies & staggering Boss
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      if (distVec3(player.position, e.position) < 16) {
        e.shieldActive = false;
        e.aiState = 'webbed';
        e.webbedTimer = 6.5;
        e.hasAttackToken = false;
        e.telegraphProgress = 0;
        applyDamageToEnemy(e, 26, player, world, true, events);
      }
    }
    if (bossVulnerable(world.boss) && distVec3(player.position, world.boss.position) < 18) {
      world.boss.webbedAmount = 100;
      world.boss.action = 'staggered';
      world.boss.staggerTimer = 3.8;
      applyDamageToBoss(world.boss, 55, player, world, true, events);
    }
  } else if (world.activeSuit === 'stealth_noir') {
    // Phantom Overclock: instant perfect-dodge critical boost + brief invulnerability
    player.perfectDodgeTimer = 7.0;
    player.invulnTimer = 2.5;
  } else if (world.activeSuit === 'iron_arachnid') {
    // Iron Arms Fury: radial golden plasma shockwave + armored state
    player.invulnTimer = 3.0;
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      if (distVec3(player.position, e.position) < 13) {
        e.shieldActive = false;
        e.velocity.y = 12;
        e.aiState = 'launched';
        applyDamageToEnemy(e, 48, player, world, true, events);
      }
    }
    if (world.boss.active && distVec3(player.position, world.boss.position) < 15) {
      applyDamageToBoss(world.boss, 72, player, world, true, events);
    }
  } else if (world.activeSuit === 'velocity_mk2') {
    // Bio-Surge: refill all gadgets, heal 35 Vitality, top up Focus & Web Fluid
    player.hp = Math.min(player.maxHp, player.hp + 35);
    player.focus = 100;
    player.webFluid = player.maxWebFluid;
    for (const key of Object.keys(world.gadgets) as GadgetId[]) {
      world.gadgets[key].ammo = world.gadgets[key].maxAmmo;
      world.gadgets[key].rechargeTimer = 0;
    }
  }
}

function stepSpiderDrones(
  player: PlayerState,
  world: WorldCombatState,
  dt: number,
  events: CombatEvent[]
): void {
  for (let i = world.drones.length - 1; i >= 0; i--) {
    const d = world.drones[i];
    d.life -= dt;
    if (d.life <= 0) {
      world.drones.splice(i, 1);
      continue;
    }
    d.angle += dt * 2.6;
    d.position.x = player.position.x + Math.cos(d.angle) * 2.4;
    d.position.y = player.position.y + 2.3 + Math.sin(d.angle * 2) * 0.25;
    d.position.z = player.position.z + Math.sin(d.angle) * 2.4;

    d.fireCooldown -= dt;
    if (d.fireCooldown <= 0) {
      // Find nearest living enemy or boss within 24m
      let targetPos: Vec3 | null = null;
      let bestDist = 24;
      for (const e of world.enemies) {
        if (e.aiState === 'ko' || e.hp <= 0) continue;
        const dist = distVec3(d.position, e.position);
        if (dist < bestDist) {
          bestDist = dist;
          targetPos = { x: e.position.x, y: e.position.y + 1.1, z: e.position.z };
        }
      }
      if (world.boss.active && world.boss.action !== 'defeated') {
        const bDist = distVec3(d.position, world.boss.position);
        if (bDist < bestDist + 4) {
          targetPos = { x: world.boss.position.x, y: world.boss.position.y + 1.6, z: world.boss.position.z };
        }
      }
      if (targetPos) {
        d.fireCooldown = 0.52;
        const dir = normalizeVec3(subVec3(targetPos, d.position));
        world.projectiles.push({
          id: `drone_${Date.now()}_${Math.random()}`,
          fromEnemy: false,
          type: 'drone_bolt',
          position: { ...d.position },
          velocity: scaleVec3(dir, 48),
          radius: 0.45,
          damage: 14,
          life: 1.0,
        });
        events.push({ type: 'web_shot', position: { ...d.position }, intensity: 0.45 });
      }
    }
  }
}

function startPlayerMeleeAttack(
  player: PlayerState,
  world: WorldCombatState,
  input: InputState,
  city: CityLayout,
  events: CombatEvent[]
): void {
  // Cancel swing cleanly into aerial strike or web strike!
  if (player.swing.active) {
    player.swing.active = false;
  }
  player.wall.active = false;

  const target = acquireCombatTarget(player, world, input.cameraYaw, 15, city);
  const targetPos =
    target?.kind === 'enemy'
      ? target.enemy.position
      : target?.kind === 'boss'
      ? target.boss.position
      : null;

  // Contextual attack selection!
  if (!player.grounded && input.diveHeld && player.position.y > player.groundY + 2.5) {
    // Ground Slam from air!
    player.attackState = {
      active: true,
      type: 'ground_slam',
      timer: 0,
      duration: 0.52,
      hitApplied: false,
      comboStep: 0,
      comboResetTimer: 1.5,
      targetId: null,
    };
    player.velocity.x *= 0.25;
    player.velocity.z *= 0.25;
    player.velocity.y = -34;
    return;
  }

  if (targetPos) {
    const d = distVec3(player.position, targetPos);
    const dir = normalizeVec3(subVec3(targetPos, player.position));
    player.yaw = yawFromDir(dir.x, dir.z);

    // Gap-closing Web Strike when 5.5m - 15m away!
    if (d > 5.2) {
      player.attackState = {
        active: true,
        type: 'web_strike',
        timer: 0,
        duration: 0.34,
        hitApplied: false,
        comboStep: 1,
        comboResetTimer: 1.6,
        targetId: target?.kind === 'enemy' ? target.enemy.id : 'boss',
      };
      player.velocity.x = dir.x * 32;
      player.velocity.z = dir.z * 32;
      player.velocity.y = clamp((targetPos.y - player.position.y) * 3.5 + 3, -6, 12);
      events.push({ type: 'web_zip', position: { ...targetPos }, intensity: 0.9 });
      return;
    }

    // Lunge smoothly into melee range
    if (d > 2.2) {
      player.velocity.x = dir.x * 13;
      player.velocity.z = dir.z * 13;
    }
  }

  if (!player.grounded) {
    // Aerial Combo Strike!
    player.attackState = {
      active: true,
      type: 'air_combo',
      timer: 0,
      duration: player.activeHero==='spiderman'?.44:.32,
      hitApplied: false,
      comboStep: (player.attackState.comboStep % 3) + 1,
      comboResetTimer: 1.5,
      targetId: target?.kind === 'enemy' ? target.enemy.id : target?.kind === 'boss' ? 'boss' : null,
    };
    player.velocity.y = Math.max(player.velocity.y, 6.2); // air-juggle hang time!
    return;
  }

  // Heavy Uppercut Air Launch when holding Shift + Attack
  if (input.sprintHeld) {
    player.attackState = {
      active: true,
      type: 'uppercut',
      timer: 0,
      duration: player.activeHero==='spiderman'?.58:.4,
      hitApplied: false,
      comboStep: 0,
      comboResetTimer: 1.5,
      targetId: target?.kind === 'enemy' ? target.enemy.id : target?.kind === 'boss' ? 'boss' : null,
    };
    player.velocity.y = 12.2; // rises with launched enemy for aerial combo!
    player.grounded = false;
    return;
  }

  // 4-Hit Fluid Ground Combo (Light 1 -> Light 2 -> Light 3 -> Heavy Finisher Kick)
  const step = (player.attackState.comboStep % 4) + 1;
  const types = ['light_1', 'light_2', 'light_3', 'light_4'] as const;
  const durations = player.activeHero==='spiderman'?[0.43,0.43,0.46,0.72]:[0.26,0.27,0.3,0.42];
  player.attackState = {
    active: true,
    type: types[step - 1],
    timer: 0,
    duration: durations[step - 1],
    hitApplied: false,
    comboStep: step,
    comboResetTimer: 1.65,
    targetId: target?.kind === 'enemy' ? target.enemy.id : target?.kind === 'boss' ? 'boss' : null,
  };
}

function stepPlayerActiveAttack(
  player: PlayerState,
  world: WorldCombatState,
  city: CityLayout,
  dt: number,
  events: CombatEvent[]
): void {
  const atk = player.attackState;
  atk.timer += dt;

  if(atk.type==='finisher'){
    if(!atk.hitApplied&&atk.timer>=atk.duration*attackContactFraction('finisher')){
      atk.hitApplied=true;
      const target=atk.targetId==='boss'?world.boss:world.enemies.find(e=>e.id===atk.targetId);
      const valid=target&&target.hp>0&&distVec3(player.position,target.position)<(atk.targetId==='boss'?5.5:3.8)&&unobstructed(chest(player.position),chest(target.position),city);
      if(valid&&target){
        const impact={...target.position};
        if(atk.targetId==='boss'){
          const b=world.boss;if(bossVulnerable(b)){const final=b.finisherReady;applyDamageToBoss(b,final?b.hp+100:120,player,world,true,events);player.hp=Math.min(player.maxHp,player.hp+20);events.push({type:'finisher',position:impact,intensity:2,label:final?'FINAL TAKEDOWN!':'EXO-BREAKER FINISHER!'});}
        }else{const e=target as EnemyState;e.shieldActive=false;applyDamageToEnemy(e,e.maxHp+50,player,world,true,events);player.hp=Math.min(player.maxHp,player.hp+15);events.push({type:'finisher',position:impact,intensity:1.6,label:'ARACHNID FINISHER!'});}
        world.hitstopTimer=.085;world.cameraTrauma=Math.min(1,world.cameraTrauma+.52);
      }
    }
    if(atk.timer>=atk.duration)atk.active=false;
    return;
  }
  // Ground slam waits until landing
  if (atk.type === 'ground_slam') {
    if (!atk.hitApplied && player.grounded) {
      atk.hitApplied = true;
      world.hitstopTimer = 0.065;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.72);
      events.push({
        type: 'heavy_hit',
        position: { ...player.position },
        intensity: 1.6,
        label: 'GROUND SLAM', radius:8.5,
      });

      // AoE shockwave damage + knock-up to all nearby enemies & boss
      for (let i = 0; i < world.enemies.length; i++) {
        const e = world.enemies[i];
        if (e.aiState === 'ko') continue;
        const d = distVec3(player.position, e.position);
        if (d < 8.5 && unobstructed(chest(player.position),chest(e.position),city)) {
          applyDamageToEnemy(e, 34, player, world, true, events);
          if (e.hp <= 0) continue;
          e.velocity.y = 11.5;
          e.aiState = 'launched';
          e.shieldActive = false;
        }
      }
      if (world.boss.active && distVec3(player.position, world.boss.position) < 9.5 && unobstructed(chest(player.position),chest(world.boss.position),city)) {
        applyDamageToBoss(world.boss, 42, player, world, true, events);
      }
    }
    if (atk.timer >= atk.duration && player.grounded) {
      atk.active = false;
    }
    return;
  }

  // A web strike may spend most of its animation closing the distance.
  // Do not consume its only damage window before the hero has arrived.
  if (atk.type === 'web_strike' && !atk.hitApplied && atk.timer < atk.duration * 0.92) {
    const target = atk.targetId === 'boss' ? world.boss : world.enemies.find(e=>e.id===atk.targetId);
    if (target && target.hp>0 && distVec3(player.position,target.position)>4.4) return;
  }
  // Active hit window at ~38% of animation
  if (!atk.hitApplied && atk.timer >= atk.duration * attackContactFraction(atk.type)) {
    atk.hitApplied = true;
    const isHeavy =
      atk.type === 'light_4' ||
      atk.type === 'heavy' ||
      atk.type === 'uppercut' ||
      atk.type === 'web_strike';

    const counterBonus = player.perfectDodgeTimer > 0 ? 1.55 : 1.0;
    const skillBonus = hasSkill(world, 'impact_mastery') ? 1.25 : 1.0;
    const suitBonus =
      world.suitPowerActiveTimer > 0 && world.activeSuit === 'stealth_noir'
        ? 1.75
        : world.suitPowerActiveTimer > 0 && world.activeSuit === 'iron_arachnid'
        ? 1.35
        : 1.0;
    const baseDmg =
      atk.type === 'light_4'
        ? 28
        : atk.type === 'uppercut'
        ? 22
        : atk.type === 'web_strike'
        ? 20
        : atk.type === 'air_combo'
        ? 18
        : 15;
    const heroBonus =
      player.activeHero === 'hulk'
        ? world.suitPowerActiveTimer > 0
          ? 2.1
          : 1.65
        : player.activeHero === 'hulkbuster'
        ? 1.5
        : 1.0;
    const dmg = Math.round(baseDmg * counterBonus * skillBonus * suitBonus * heroBonus);
    const reach =
      atk.type === 'web_strike'
        ? 4.4
        : player.activeHero === 'hulk'
        ? 5.0
        : player.activeHero === 'hulkbuster'
        ? 4.6
        : 3.7;
    const fwd = forwardFromYaw(player.yaw);

    let hitSomething = false;

    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (e.aiState === 'ko') continue;
      const d = distVec3(player.position, e.position);
      if (d > reach || !unobstructed(chest(player.position),chest(e.position),city)) continue;

      const toE = normalizeVec3(subVec3(e.position, player.position));
      if (d > 1.6 && toE.x * fwd.x + toE.z * fwd.z < -0.15) continue;

      hitSomething = true;
      // Shielded Enforcer blocks light front attacks unless webbed, launched, or hit with heavy/uppercut/perfect dodge
      if (e.shieldActive && !isHeavy && e.aiState !== 'webbed' && player.perfectDodgeTimer <= 0 && shieldFacesAttacker(e,player.position)) {
        e.hitFlashTimer = 0.08;
        e.staggerTimer = 0.15;
        player.velocity.x = -fwd.x * 5;
        player.velocity.z = -fwd.z * 5;
        events.push({ type: 'melee_hit', position: { ...e.position }, intensity: 0.4, label: 'SHIELDED — WEB OR LAUNCH!' });
        continue;
      }

      if (isHeavy) e.shieldActive = false;
      applyDamageToEnemy(e, dmg, player, world, isHeavy, events);
      if (e.hp <= 0) continue;

      if (atk.type === 'uppercut') {
        e.velocity.y = 12.8;
        e.aiState = 'launched';
      } else if (atk.type === 'air_combo') {
        e.velocity.y = Math.max(e.velocity.y, 6.2);
        e.aiState = 'launched';
      } else if (atk.type === 'light_4') {
        e.velocity.x = fwd.x * 14;
        e.velocity.z = fwd.z * 14;
        e.velocity.y = 5.0;
      } else {
        e.velocity.x = fwd.x * 5.5;
        e.velocity.z = fwd.z * 5.5;
      }
    }

    // Check Boss hit
    if (world.boss.active && world.boss.action !== 'defeated') {
      const d = distVec3(player.position, world.boss.position);
      if (d <= reach + 1.4 && unobstructed(chest(player.position),chest(world.boss.position,1.5),city)) {
        hitSomething = true;
        applyDamageToBoss(world.boss, dmg, player, world, isHeavy, events);
      }
    }

    // Ambient pedestrians are separate from mission enemies and never award combat XP.
    if(!hitSomething&&city.streetInteraction&&player.activeHero==='spiderman'){
      const hit=city.streetInteraction.act('hit',player.position,fwd,Math.min(reach,3.7));
      if(hit){hitSomething=true;events.push({type:isHeavy?'heavy_hit':'melee_hit',position:hit.position,source:'spiderman',intensity:.75,label:'CIVILIAN STAGGER'});}
    }
    if (hitSomething) {
      player.perfectDodgeTimer = 0;
      world.hitstopTimer = isHeavy ? 0.055 : 0.028;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + (isHeavy ? 0.45 : 0.18));
      if (player.activeHero === 'hulk' && isHeavy) {
        events.push({
          type: 'hulk_smash',
          position: { ...player.position },
          intensity: 1.5,
          label: 'GAMMA SMASH!',
        });
      } else if (player.activeHero === 'hulkbuster' && isHeavy) {
        events.push({
          type: 'repulsor_blast',
          position: { ...player.position },
          intensity: 1.1,
        });
      }
    }
  }

  if (atk.timer >= atk.duration) {
    atk.active = false;
  }
}

function handleWebAttackOrPull(
  player: PlayerState,
  world: WorldCombatState,
  input: InputState,
  city:CityLayout,
  events: CombatEvent[]
): void {
  const fwd = forwardFromYaw(input.cameraYaw);
  const directTarget = acquireCombatTarget(player, world, input.cameraYaw, 34,city);

  // --- HULK SIGNATURE SPECIAL [Q]: SONIC THUNDERCLAP ---
  if (player.activeHero === 'hulk') {
    // Shift+Q picks up a nearby environmental crate; the next Q throws it.
    // Regular Q remains thunderclap. Never attach defeated or already thrown objects.
    const held=world.crates.find(cr=>cr.id===player.heldCrateId&&cr.active&&!cr.thrown);
    if(held){
      if(player.heroSpecialCooldown>0)return;
      player.heldCrateId=undefined;
      player.heavyPose={motion:'throw',remaining:1.0,duration:1.0};
      player.heroSpecialCooldown=.55;
      const target=directTarget?.kind==='enemy'?directTarget.enemy.position:directTarget?.kind==='boss'?directTarget.boss.position:null;
      const direction=target?normalizeVec3(subVec3({x:target.x,y:target.y+1.2,z:target.z},held.position)):normalizeVec3({x:fwd.x,y:.18,z:fwd.z});
      held.thrown=true;held.pulled=true;held.velocity=scaleVec3(direction,38);
      events.push({type:'web_pull',position:{...held.position},intensity:1.2,label:'HULK THROW!'});
      return;
    }
    player.heldCrateId=undefined;
    if (player.heroSpecialCooldown > 0) return;
    if(input.sprintHeld&&player.grounded){
      const candidate=world.crates.filter(cr=>cr.active&&!cr.thrown&&distVec3(player.position,cr.position)<4.2)
        .sort((a,b)=>distVec3(player.position,a.position)-distVec3(player.position,b.position))[0];
      if(candidate){
        player.heldCrateId=candidate.id;candidate.velocity=vec3();candidate.pulled=true;
        player.heavyPose={motion:'grab',remaining:.55,duration:.55};player.heroSpecialCooldown=.45;
        events.push({type:'web_pull',position:{...candidate.position},intensity:.8,label:'HULK GRAB · Q TO THROW!'});
        return;
      }
    }
    player.heavyPose={motion:'clap',remaining:1.05,duration:1.05};
    player.heroSpecialCooldown = 1.65;
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.65);
    world.hitstopTimer = 0.05;
    events.push({
      type: 'hulk_clap',
      position: { x: player.position.x, y: player.position.y + 1.6, z: player.position.z },
      intensity: 1.7,
      label: 'THUNDERCLAP!',
    });
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      if (distVec3(player.position, e.position) < 16) {
        const push = normalizeVec3(subVec3(e.position, player.position));
        e.velocity.x = push.x * 28;
        e.velocity.z = push.z * 28;
        e.velocity.y = 9.5;
        e.shieldActive = false;
        e.aiState = 'launched';
        applyDamageToEnemy(e, 48, player, world, true, events);
      }
    }
    if (world.boss.active && distVec3(player.position, world.boss.position) < 18) {
      const targetBoss=world.boss;
      applyDamageToBoss(targetBoss, 58, player, world, true, events);
      if(world.boss!==targetBoss||!bossVulnerable(targetBoss))return;
      targetBoss.webbedAmount = clamp(targetBoss.webbedAmount + 38, 0, 100);
      if (targetBoss.webbedAmount >= 100 && targetBoss.action !== 'staggered') {
        world.boss.webbedAmount = 0;
        world.boss.action = 'staggered';
        world.boss.staggerTimer = 3.8;
        world.boss.telegraphType = 'none';
        events.push({ type: 'boss_stagger', position: { ...world.boss.position }, intensity: 1.5, label: 'BOSS STAGGERED!' });
      }
    }
    return;
  }

  // --- HULKBUSTER SIGNATURE SPECIAL [Q]: TWIN PALM REPULSOR PLASMA BLAST ---
  if (player.activeHero === 'hulkbuster') {
    if (player.heroSpecialCooldown > 0) return;
    player.heroSpecialCooldown = 0.36;
    player.heavyPose={motion:'cast',remaining:.36,duration:.36};
    let shootDir = normalizeVec3({ x: fwd.x, y: 0.03, z: fwd.z });
    if (directTarget) {
      const tPos =
        directTarget.kind === 'enemy'
          ? { x: directTarget.enemy.position.x, y: directTarget.enemy.position.y + 1.1, z: directTarget.enemy.position.z }
          : { x: world.boss.position.x, y: world.boss.position.y + 1.8, z: world.boss.position.z };
      shootDir = normalizeVec3(subVec3(tPos, { x: player.position.x, y: player.position.y + 1.9, z: player.position.z }));
      player.yaw = yawFromDir(shootDir.x, shootDir.z);
    }
    world.projectiles.push({
      id: `repulsor_${Date.now()}_${Math.random()}`,
      fromEnemy: false,
      type: 'electric_web',
      position: { x: player.position.x, y: player.position.y + 1.9, z: player.position.z },
      velocity: scaleVec3(shootDir, 68),
      radius: 0.72,
      damage: 38,
      life: 1.35,
    });
    events.push({
      type: 'repulsor_blast',
      position: { x: player.position.x, y: player.position.y + 1.9, z: player.position.z },
      intensity: 1.25,
      label: 'REPULSOR BLAST!',
    });
    return;
  }

  if(world.activeGadget==='web_shooter'&&input.sprintHeld&&city.streetInteraction?.hasTether()){city.streetInteraction.release();return;}
  // 1. Check if an interactive environmental crate is aimed directly at (or Shift+Q near crate) -> Web Pull & Throw!
  const directEnemyVeryClose =
    directTarget !== null &&
    distVec3(
      player.position,
      directTarget.kind === 'enemy' ? directTarget.enemy.position : directTarget.boss.position
    ) < 9.5;

  if (world.activeGadget === 'web_shooter' && player.webFluid >= 14) {
    for (let i = 0; i < world.crates.length; i++) {
      const cr = world.crates[i];
      if (!cr.active || cr.thrown) continue;
      const d = distVec3(player.position, cr.position);
      if (d < 16) {
        const toCrate = normalizeVec3(subVec3(cr.position, player.position));
        const crateAlign = toCrate.x * fwd.x + toCrate.z * fwd.z;
        const minAlign = directEnemyVeryClose && !input.sprintHeld ? 0.92 : 0.6;
        if (crateAlign > minAlign && directTarget && unobstructed(chest(player.position),cr.position,city)) {
          player.webFluid = Math.max(0, player.webFluid - 14);
          const tPos =
            directTarget.kind === 'enemy'
              ? directTarget.enemy.position
              : directTarget.boss.position;
          const throwDir = normalizeVec3(
            subVec3({ x: tPos.x, y: tPos.y + 1.2, z: tPos.z }, cr.position)
          );
          cr.home??={...cr.position};
          cr.thrown = true;
          cr.pulled = true;
          cr.velocity = scaleVec3(throwDir, 38);
          cr.position.y += 0.9;
          events.push({
            type: 'web_pull',
            position: { ...cr.position },
            intensity: 1.2,
            label: 'WEB THROW!',
          });
          return;
        }
      }
    }
  }

  // 2. Check active gadget slot ammo
  const gadgetId = world.activeGadget;
  const slot = world.gadgets[gadgetId];
  if (!slot || slot.ammo <= 0) {
    return;
  }

  // Holding Shift + Q with Web Shooters = Web Pull enemy closer / disarm shield!
  if (gadgetId === 'web_shooter' && input.sprintHeld && directTarget?.kind === 'enemy') {
    slot.ammo = Math.max(0, slot.ammo - 1);
    player.webFluid = Math.max(0, player.webFluid - 12);
    const e = directTarget.enemy;
    const pullDir = normalizeVec3(subVec3(player.position, e.position));
    e.velocity.x = pullDir.x * 20;
    e.velocity.z = pullDir.z * 20;
    e.velocity.y = 5.5;
    e.shieldActive = false;
    e.staggerTimer = 1.0;
    e.aiState = 'stagger';
    events.push({
      type: 'web_pull',
      position: { ...e.position },
      intensity: 1.0,
      label: 'WEB PULL!',
    });
    return;
  }

  // Aimed ambient web tether, separate from mission targets. Press Shift+Q again to release.
  if(gadgetId==='web_shooter'&&input.sprintHeld&&city.streetInteraction&&!directTarget){
    const pulled=city.streetInteraction.act('pull',player.position,fwd,24);
    if(pulled){if(!pulled.released){slot.ammo=Math.max(0,slot.ammo-1);player.webFluid=Math.max(0,player.webFluid-12);events.push({type:'web_pull',position:pulled.position,source:'spiderman',intensity:1,label:pulled.kind==='vehicle'?'VEHICLE WEB TETHER':'CIVILIAN WEB TETHER'});}return;}
  }
  // Consume 1 ammo cell
  slot.ammo -= 1;
  if (gadgetId === 'web_shooter') {
    player.webFluid = Math.max(0, player.webFluid - 12);
  }

  // --- GADGET 5: CONCUSSIVE BLAST (instant wide kinetic cone shockwave!) ---
  if (gadgetId === 'concussive_blast') {
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.55);
    world.hitstopTimer = 0.04;
    events.push({
      type: 'concussive_blast',
      position: { ...player.position },
      intensity: 1.5,
      label: 'CONCUSSIVE BLAST!',
    });
    for (const e of world.enemies) {
      if (e.aiState === 'ko') continue;
      const d = distVec3(player.position, e.position);
      if (d < 13.5) {
        const push = normalizeVec3(subVec3(e.position, player.position));
        e.velocity.x = push.x * 26;
        e.velocity.z = push.z * 26;
        e.velocity.y = 8.5;
        e.shieldActive = false;
        e.aiState = 'launched';
        applyDamageToEnemy(e, 36, player, world, true, events);
      }
    }
    if (world.boss.active && distVec3(player.position, world.boss.position) < 14.5) {
      const targetBoss=world.boss;
      applyDamageToBoss(targetBoss, 46, player, world, true, events);
      if(world.boss===targetBoss&&bossVulnerable(targetBoss))targetBoss.webbedAmount=clamp(targetBoss.webbedAmount+32,0,100);
    }
    return;
  }

  // --- GADGET 6: SPIDER-DRONE (deploys hovering autonomous turret!) ---
  if (gadgetId === 'spider_drone') {
    world.drones.push({
      id: `drone_${Date.now()}_${Math.random()}`,
      position: { x: player.position.x + 1.8, y: player.position.y + 2.3, z: player.position.z },
      angle: world.drones.length * Math.PI,
      life: 11.5,
      fireCooldown: 0.25,
    });
    events.push({
      type: 'drone_deploy',
      position: { x: player.position.x, y: player.position.y + 2.1, z: player.position.z },
      intensity: 1.1,
      label: 'SPIDER-DRONE DEPLOYED!',
    });
    return;
  }

  // Aim projectile toward target or camera forward
  let shootDir = normalizeVec3({ x: fwd.x, y: gadgetId === 'web_bomb' ? 0.14 : 0.04, z: fwd.z });
  if (directTarget) {
    const tPos =
      directTarget.kind === 'enemy'
        ? { x: directTarget.enemy.position.x, y: directTarget.enemy.position.y + 1.1, z: directTarget.enemy.position.z }
        : { x: world.boss.position.x, y: world.boss.position.y + 1.6, z: world.boss.position.z };
    shootDir = normalizeVec3(subVec3(tPos, { x: player.position.x, y: player.position.y + 1.3, z: player.position.z }));
    player.yaw = yawFromDir(shootDir.x, shootDir.z);
  }

  const projType =
    gadgetId === 'impact_web'
      ? 'impact_web'
      : gadgetId === 'web_bomb'
      ? 'web_bomb'
      : gadgetId === 'electric_web'
      ? 'electric_web'
      : 'web';

  const projSpeed = projType === 'impact_web' ? 62 : projType === 'web_bomb' ? 38 : 54;
  const projDmg = projType === 'impact_web' ? 32 : projType === 'electric_web' ? 24 : 10;

  world.projectiles.push({
    id: `${projType}_${Date.now()}_${Math.random()}`,
    fromEnemy: false,
    type: projType,
    position: { x: player.position.x, y: player.position.y + 1.35, z: player.position.z },
    velocity: scaleVec3(shootDir, projSpeed),
    radius: projType === 'web_bomb' ? 0.75 : 0.58,
    damage: projDmg,
    life: projType === 'web_bomb' ? 1.4 : 1.15,
  });

  events.push({
    type: projType === 'electric_web' ? 'electric_arc' : 'web_shot',
    position: { x:player.position.x+shootDir.x*.6, y:player.position.y+1.35, z:player.position.z+shootDir.z*.6 },
    direction:shootDir,projectileKind:projType,
    intensity: projType === 'web' ? 0.7 : 1.1,
  });
}

function beginFinisher(player:PlayerState,target:EnemyState|BossState,world:WorldCombatState,city:CityLayout,cost:number,boss:boolean):boolean{
 const p=player.position,t=target.position;
 if(!sameElevation(p,t,2.5)||(!boss&&distVec3(p,t)>6.5)||(boss&&distVec3(p,t)>8))return false;
 const dir=normalizeVec3({x:t.x-p.x,y:0,z:t.z-p.z});const gap=boss?2.6:1.7;
 const candidate={x:t.x-dir.x*gap,y:p.y,z:t.z-dir.z*gap};
 const ground=Math.max(city.groundHeightAt?.(candidate.x,candidate.z)??0,getSupportHeightAt(candidate.x,candidate.z,p.y,player.radius,city.buildings));
 if(Math.abs(ground-p.y)>1.2||!unobstructed(chest(p),chest(candidate),city)||!unobstructed(chest(candidate),chest(t),city))return false;
 // Avoid a snap through geometry; only move when already in a clear close-range corridor.
 player.position={...candidate,y:ground};player.velocity=vec3();player.swing.active=false;player.webZip.active=false;player.wall.active=false;player.dodging=false;
 player.yaw=yawFromDir(dir.x,dir.z);player.focus=Math.max(0,player.focus-cost);
 player.invulnTimer=Math.max(player.invulnTimer,boss?1.12:.92);
 player.attackState={active:true,type:'finisher',timer:0,duration:boss?.96:.78,hitApplied:false,comboStep:0,comboResetTimer:2,targetId:boss?'boss':(target as EnemyState).id};
 return true;
}
function triggerFinisherOnEnemy(player:PlayerState,enemy:EnemyState,world:WorldCombatState,city:CityLayout,events:CombatEvent[]):void{
 if(!beginFinisher(player,enemy,world,city,50,false))return;
 enemy.hasAttackToken=false;enemy.aimTarget=null;enemy.telegraphProgress=0;enemy.aiState='stagger';enemy.staggerTimer=.85;enemy.velocity=vec3();
}
function triggerFinisherOnBoss(player:PlayerState,boss:BossState,world:WorldCombatState,city:CityLayout,events:CombatEvent[]):void{
 if(!beginFinisher(player,boss,world,city,60,true))return;
 boss.action='staggered';boss.staggerTimer=Math.max(boss.staggerTimer,.9);boss.telegraphType='none';boss.telegraphProgress=0;
}

function applyDamageToEnemy(
  enemy: EnemyState,
  damage: number,
  player: PlayerState,
  world: WorldCombatState,
  heavy: boolean,
  events: CombatEvent[]
): void {
  if (enemy.aiState === 'ko' || enemy.hp <= 0) return;
  if(enemy.stealthGuard){enemy.stealthGuard.disturbed=true;return;}
  enemy.hp -= damage;
  enemy.hitFlashTimer = 0.08;
  enemy.hasAttackToken = false;
  enemy.aimTarget = null;
  enemy.telegraphProgress = 0;

  addComboHit(world, player, heavy ? 120 : 65);

  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.aiState = 'ko';
    enemy.koTimer = 0.55;
    world.mission.enemiesDefeated += 1;
    world.score += 250;
    grantXp(world, 65);
    events.push({
      type: 'enemy_ko',
      position: { ...enemy.position },
      intensity: 1.2,
    });
  } else {
    enemy.staggerTimer = heavy ? 0.75 : 0.35;
    if (enemy.aiState !== 'webbed') {
      enemy.aiState = 'stagger';
    }
    events.push({
      type: heavy ? 'heavy_hit' : 'melee_hit',
      position: { ...enemy.position },
      intensity: heavy ? 1.15 : 0.7,
    });
  }
}

function bossVulnerable(b:BossState):boolean{return b.active&&b.hp>0&&b.action!=='intro'&&b.action!=='phase_transition'&&b.action!=='defeated';}

function applyDamageToBoss(
  boss: BossState,
  damage: number,
  player: PlayerState,
  world: WorldCombatState,
  heavy: boolean,
  events: CombatEvent[]
): void {
  if (!bossVulnerable(boss)) return;
  // PlayStation Spider-Man Armor / Symbiote Shield mechanic!
  // Heavy hits, gadgets, crates, and suit powers shatter shields rapidly; staggered bosses take 1.45x damage.
  let mult = bossRecoveryDamage(boss.kind,boss.action==='staggered',heavy);
  if (boss.armorShield > 0 && boss.action !== 'staggered') {
    const shieldDmg = Math.round(damage * (heavy ? 1.6 : 0.9));
    boss.armorShield = Math.max(0, boss.armorShield - shieldDmg);
    if (boss.armorShield === 0) {
      boss.action = 'staggered';
      boss.staggerTimer = 3.2;
      boss.telegraphType = 'none';
      events.push({
        type: boss.kind === 'doom' ? 'doom_shield' : 'boss_stagger',
        position: { ...boss.position },
        intensity: 1.6,
        label:
          boss.kind === 'doom'
            ? 'LATVERIAN SHIELD SHATTERED!'
            : boss.kind === 'venom'
            ? 'SYMBIOTE SHIELD BROKEN!'
            : boss.kind === 'abomination'
            ? 'GAMMA CARAPACE SHATTERED!'
            : boss.kind === 'darkseid'
            ? 'OMEGA SHIELD SHATTERED!'
            : boss.kind==='shocker'?'GAUNTLET SHIELD DISABLED!':'RHINO ARMOR SHATTERED!',
      });
    } else {
      mult = heavy ? 0.85 : 0.65;
    }
  }
  boss.hp = Math.max(bossPhaseHealthFloor(boss), boss.hp - Math.round(damage * mult));
  boss.hitFlashTimer = 0.09;
  addComboHit(world, player, heavy ? 180 : 95);

  events.push({
    type: heavy ? 'heavy_hit' : 'melee_hit',
    position: { ...boss.position },
    intensity: heavy ? 1.3 : 0.85,
  });

  const hpRatio = boss.hp / boss.maxHp;

  // Side bosses never advance the main chapter or trigger the campaign victory screen.
  if(boss.kind==='shocker'||boss.kind==='lizard'){
    const shocker=boss.kind==='shocker';
    if(boss.hp<=0){
      boss.action='defeated';boss.active=false;boss.telegraphType='none';boss.finisherReady=false;
      world.projectiles=world.projectiles.filter(p=>!p.id.startsWith('boss_'+boss.kind+'_'));
      player.hp=Math.min(player.maxHp,player.hp+25);
      events.push({type:'crime_clear',position:{...boss.position},intensity:1.6});
      return;
    }
    if(hpRatio<=.14&&!boss.finisherReady){
      boss.finisherReady=true;boss.action='staggered';boss.staggerTimer=4.5;boss.telegraphType='none';
      world.banner={title:shocker?'GAUNTLETS OVERLOADED':'SERUM INSTABILITY',subtitle:'Final takedown available',accent:'gold',timer:4};
      return;
    }
    const next=boss.phase===1&&hpRatio<=(shocker?.5:.66)?2:boss.phase===2&&!shocker&&hpRatio<=.33?3:0;
    if(next){
      boss.phase=next;boss.action='phase_transition';boss.actionTimer=0;boss.actionDuration=1.4;
      boss.telegraphType='ring';boss.telegraphRadius=shocker?13:9;
      if(shocker)boss.armorShield=50;
      world.banner={title:shocker?'PHASE II · RESONANCE OVERLOAD':next===2?'PHASE II · REGENERATION':'PHASE III · SERUM COLLAPSE',
        subtitle:shocker?'Jump the shockwave, counter after the volley':next===2?'Keep Connors webbed to suppress regeneration':'Evade the pounce and strike during recovery',accent:'gold',timer:4};
      events.push({type:'boss_phase',position:{...boss.position},intensity:1.5});
    }
    return;
  }

  // --- VULTURE (CHAPTER 2) & RHINO (CHAPTER 3) 2-PHASE SUB-BOSSES ---
  if (boss.kind === 'vulture' || boss.kind === 'rhino') {
    const isVulture = boss.kind === 'vulture';
    if (boss.hp <= 0) {
      boss.action = 'defeated';
      boss.active = false;
      boss.telegraphType = 'none';
      boss.finisherReady = false;
      world.score += isVulture ? 2000 : 2400;
      grantXp(world, isVulture ? STORY_CHAPTERS[1].xpReward : STORY_CHAPTERS[2].xpReward);
      player.hp = Math.min(player.maxHp, player.hp + 40);

      if (isVulture) {
        // Vulture defeated -> Advance directly to Chapter 3: Rhino!
        world.mission.stage = 'volt_approach';
        world.mission.chapter = 3;
        world.mission.chapterCode = STORY_CHAPTERS[2].code;
        world.mission.title = STORY_CHAPTERS[2].title.toUpperCase();
        world.mission.objective = 'Rhino just smashed into Midtown Park — Intercept Aleksei Sytsevich!';
        world.banner = {
          title: 'VULTURE DEFEATED · +700 XP',
          subtitle: 'Chapter 03 Unlocked: Unstoppable Force — Rhino sighted in Midtown Park!',
          accent: 'gold',
          timer: 4.8,
        };
      } else {
        // Rhino defeated -> Advance into Chapter 4: Harbor Siege!
        world.voltDefeated = true;
        const c3 = world.crimes[2];
        world.mission.stage = 'harbor_siege';
        world.mission.chapter = 4;
        world.mission.chapterCode = STORY_CHAPTERS[3].code;
        world.mission.title = STORY_CHAPTERS[3].title.toUpperCase();
        world.mission.objective = 'Swing south to the Waterfront Promenade and rescue all 3 hostages!';
        world.mission.waypoint = { ...c3.location };
        world.banner = {
          title: 'RHINO DEFEATED · +900 XP',
          subtitle: 'Chapter 04 Unlocked: Harbor Siege — Head to the South Waterfront!',
          accent: 'cyan',
          timer: 4.8,
        };
        queueStoryComms(world, 'chapter4_start');
      }
      events.push({ type: 'crime_clear', position: { ...boss.position }, intensity: 1.9 });
      return;
    }

    if (hpRatio <= 0.16 && !boss.finisherReady) {
      boss.finisherReady = true;
      boss.action = 'staggered';
      boss.staggerTimer = 4.5;
      world.banner = {
        title: isVulture ? 'WING TURBINES STALLED' : 'RHINO ARMOR BREACHED',
        subtitle: `Press [F] for Final Takedown on ${boss.name}!`,
        accent: 'gold',
        timer: 3.8,
      };
    } else if (boss.phase === 1 && hpRatio <= 0.5) {
      boss.phase = 2;
      if (!isVulture) {
        boss.armorShield = 75;
      }
      boss.action = 'phase_transition';
      boss.actionTimer = 0;
      boss.actionDuration = 1.4;
      boss.telegraphType = 'ring';
      boss.telegraphRadius = 11;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.7);
      world.banner = {
        title: isVulture ? 'PHASE II — SKY PREDATOR OVERDRIVE' : 'PHASE II — UNSTOPPABLE STAMPEDE',
        subtitle: isVulture
          ? 'Dodge aerial wing barrages & stun Vulture with Electric Webs!'
          : 'Rhino re-plated! Dodge his seismic charge & throw Energy Crates [Q]!',
        accent: isVulture ? 'cyan' : 'gold',
        timer: 4.0,
      };
      events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.6 });
    }
    return;
  }

  // Hulk is a dedicated two-phase gamma-rampage encounter preceding Doom.
  if (boss.kind === 'hulk') {
    if (boss.hp <= 0) {
      boss.action = 'defeated';
      boss.active = false;
      world.score += 2800;
      grantXp(world, 1000);
      player.hp = Math.min(player.maxHp, player.hp + 40);
      world.projectiles=world.projectiles.filter(p=>!p.fromEnemy||p.source!==boss.kind);
      const next = createBossState('doom', boss.position);
      Object.assign(next, { active: true, introPlayed: true, phase: 1, action: 'intro', actionTimer: 0, actionDuration: 1.6 });
      world.boss = next;
      world.mission.title = 'FINAL BOSS: DR. DOOM';
      world.mission.objective = 'Hulk is free. Defeat the architect of the gamma rampage!';
      world.banner = { title: 'HULK FREED · DOOM ARRIVES', subtitle: 'Final encounter · Hulk is available as an ally again', accent: 'gold', timer: 5 };
      if(!beginFinaleRelay(world)){
        queueStoryComms(world, 'chapter6_intro');
        events.push({ type: 'boss_intro', position: { ...next.position }, intensity: 1.9 });
      }
    } else if (hpRatio <= 0.15 && !boss.finisherReady) {
      boss.finisherReady = true;
      boss.action = 'staggered';
      boss.staggerTimer = 5;
      boss.telegraphType = 'none';
    } else if (boss.phase === 1 && hpRatio <= 0.5) {
      boss.phase = 2;
      boss.action = 'phase_transition';
      boss.actionTimer = 0;
      boss.actionDuration = 1.4;
      boss.telegraphType = 'ring';
      boss.telegraphRadius = 13;
      world.banner = { title: 'PHASE II · GAMMA FURY', subtitle: 'Evade the shockwave and punish the recovery!', accent: 'gold', timer: 4 };
      events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.8 });
    }
    return;
  }

  if(boss.kind==='abomination'){
    if(boss.hp<=0){
      boss.active=false;boss.action='defeated';boss.telegraphType='none';boss.finisherReady=false;
      world.mission.stage='victory';world.mission.chapter=8;world.mission.chapterCode='GAMMA RECKONING COMPLETE';
      world.mission.title='ABOMINATION CONTAINED';world.mission.objective='Emil Blonsky is down and Manhattan is secure.';
      world.score+=7500;grantXp(world,STORY_CHAPTERS[7].xpReward);world.outcome='victory';world.outcomeDelayTimer=1.2;
      world.banner={title:'MANHATTAN SAVED · CHAPTER 08 COMPLETE',subtitle:'Abomination contained · Full Campaign Victory!',accent:'gold',timer:5};
      queueStoryComms(world,'victory_epilogue');events.push({type:'victory',position:{...boss.position},intensity:2});return;
    }
    const phase=boss.phase===1&&hpRatio<=.66?2:boss.phase===2&&hpRatio<=.33?3:0;
    if(phase){
      boss.phase=phase;boss.armorShield=phase===2?95:70;boss.action='phase_transition';boss.actionTimer=0;boss.actionDuration=1.5;boss.telegraphType='ring';boss.telegraphRadius=phase===2?12:14.5;
      world.cameraTrauma=Math.min(1,world.cameraTrauma+(phase===3?.9:.75));world.hitstopTimer=0.04;
      world.banner={title:phase===2?'PHASE II · GAMMA MUTATION':'PHASE III · FINAL RECKONING',subtitle:'Abomination is surging with mutagenic fury — Dodge & counter!',accent:'crimson',timer:4.4};
      events.push({type:'boss_phase',source:'abomination',position:{...boss.position},intensity:1.9});
    } else if(hpRatio<=.14&&!boss.finisherReady){
      boss.finisherReady=true;boss.action='staggered';boss.staggerTimer=5;boss.telegraphType='none';
      world.banner={title:'MUTAGENIC CORE CRITICAL',subtitle:'Press [F] for Final Takedown on ABOMINATION!',accent:'gold',timer:4.0};
    }
    return;
  }

  if(boss.kind==='darkseid'){
   if(boss.hp<=0){
    boss.active=false;boss.action='defeated';boss.telegraphType='none';boss.finisherReady=false;
    world.score+=5000;grantXp(world,STORY_CHAPTERS[6].xpReward);player.hp=Math.min(player.maxHp,player.hp+50);
    world.projectiles=world.projectiles.filter(p=>!p.fromEnemy||p.source!==boss.kind);
    const next=createBossState('abomination',boss.arenaCenter??{...boss.position,y:0});
    Object.assign(next,{active:true,introPlayed:true,phase:1,action:'intro',actionTimer:0,actionDuration:1.6});
    world.boss=next;world.mission.stage='boss_fight';world.mission.chapter=8;world.mission.chapterCode=STORY_CHAPTERS[7].code;
    world.mission.title='FINAL BOSS: ABOMINATION';world.mission.objective='The Boom Tube quake freed Emil Blonsky — defeat Abomination!';world.mission.waypoint={...next.position};
    world.campaignProgress=createCampaignProgress(8);
    world.banner={title:'OMEGA WAR COMPLETE · GAMMA BREACH!',subtitle:'Chapter 08 Unlocked: Emil Blonsky (Abomination) escaped below Midtown!',accent:'crimson',timer:5};
    queueStoryComms(world,'chapter8_intro');events.push({type:'boss_intro',position:{...next.position},intensity:2.0});return;
   }
   const phase=boss.phase===1&&hpRatio<=.66?2:boss.phase===2&&hpRatio<=.33?3:0;
   if(phase){boss.phase=phase;boss.armorShield=phase===2?90:65;boss.action='phase_transition';boss.actionTimer=0;boss.actionDuration=1.6;boss.telegraphType='ring';boss.telegraphRadius=phase===2?11:14;world.banner={title:phase===2?'PHASE II · OMEGA WRATH':'PHASE III · LAST JUDGMENT',subtitle:'Evade the Omega beams and counter during recovery',accent:'crimson',timer:4};events.push({type:'boss_phase',source:'darkseid',position:{...boss.position},intensity:1.8});}
   else if(hpRatio<=.14&&!boss.finisherReady){boss.finisherReady=true;boss.action='staggered';boss.staggerTimer=5;boss.telegraphType='none';}
   return;
  }
  // --- DR. DOOM (CHAPTER 6 AVENGERS ENDGAME FINAL BOSS) 3-PHASE TRANSITIONS ---
  if (boss.kind === 'doom') {
    if (boss.hp <= 0) {
      boss.action = 'defeated';
      boss.actionTimer = 0;
      boss.telegraphType = 'none';
      boss.finisherReady = false;
      world.mission.stage = 'victory';
      world.mission.chapter = 6;
      world.mission.chapterCode = 'ENDGAME COMPLETE';
      world.mission.title = 'DR. DOOM VANQUISHED';
      world.mission.objective = 'Victor Von Doom defeated — Manhattan & Avengers Tower saved!';
      world.score += 5000;
      grantXp(world, STORY_CHAPTERS[5].xpReward);
      world.outcome = 'victory';
      world.outcomeDelayTimer = 1.1;
      world.banner = {
        title: 'DR. DOOM DEFEATED · MANHATTAN SAVED',
        subtitle: 'Latverian siege broken · Avengers Victory!',
        accent: 'gold',
        timer: 5.0,
      };
      queueStoryComms(world, 'victory_epilogue');
      events.push({ type: 'victory', position: { ...boss.position }, intensity: 2.0 });
      return;
    }

    if (hpRatio <= 0.14 && !boss.finisherReady) {
      boss.finisherReady = true;
      boss.action = 'staggered';
      boss.staggerTimer = 5.0;
      world.banner = {
        title: 'ARCANE ARMOR CRITICAL',
        subtitle: 'Press [F] for Final Avengers Takedown on DR. DOOM!',
        accent: 'gold',
        timer: 4.0,
      };
    } else if (boss.phase === 1 && hpRatio <= 0.66) {
      boss.phase = 2;
      boss.armorShield = 110;
      boss.action = 'phase_transition';
      boss.actionTimer = 0;
      boss.actionDuration = 1.6;
      boss.telegraphType = 'ring';
      boss.telegraphRadius = 12.5;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.8);
      const existingBots = world.enemies.filter((e) => e.crimeId === 'doom_legion' && e.aiState !== 'ko').length;
      if (existingBots === 0) {
        world.enemies.push(
          createEnemy(
            `doombot_${Date.now()}_a`,
            'enforcer',
            { x: boss.position.x - 8, y: boss.position.y, z: boss.position.z + 5 },
            'doom_legion'
          ),
          createEnemy(
            `doombot_${Date.now()}_b`,
            'enforcer',
            { x: boss.position.x + 8, y: boss.position.y, z: boss.position.z + 5 },
            'doom_legion'
          )
        );
      }
      world.banner = {
        title: 'PHASE II — DOOMBOT LEGION',
        subtitle: 'Destroy the Doombots to stop shield regeneration, then counter Doom.',
        accent: 'gold',
        timer: 4.5,
      };
      events.push({ type: 'doom_shield', position: { ...boss.position }, intensity: 1.8 });
      events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.7 });
    } else if (boss.phase === 2 && hpRatio <= 0.33) {
      boss.phase = 3;
      boss.armorShield = 100;
      boss.action = 'phase_transition';
      boss.actionTimer = 0;
      boss.actionDuration = 1.6;
      boss.telegraphType = 'ring';
      boss.telegraphRadius = 14.0;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.95);
      world.banner = {
        title: 'PHASE III — WRATH OF LATVERIA',
        subtitle: 'Maximum Arcane Overdrive! Dodge mystic beams & unleash Hero Ultimate [V]!',
        accent: 'crimson',
        timer: 4.5,
      };
      events.push({ type: 'doom_shield', position: { ...boss.position }, intensity: 2.0 });
      events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.9 });
    }
    return;
  }

  // Defeating Venom unlocks chapter six instead of ending the campaign early.
  if (boss.hp <= 0) {
    boss.action = 'defeated';
    boss.active = false;
    world.score += 3500;
    grantXp(world, STORY_CHAPTERS[4].xpReward);
    player.hp = Math.min(player.maxHp, player.hp + 40);
    world.projectiles=world.projectiles.filter(p=>!p.fromEnemy||p.source!==boss.kind);
    const next = createBossState('hulk', boss.position);
    Object.assign(next, { active: true, introPlayed: true, phase: 1, action: 'intro', actionTimer: 0, actionDuration: 1.6 });
    world.boss = next;
    world.mission.stage = 'boss_fight';
    world.mission.chapter = 6;
    world.mission.chapterCode = STORY_CHAPTERS[5].code;
    world.mission.title = 'HULKBUSTER VS HULK';
    world.mission.objective = 'Pilot Hulkbuster. Evade Hulk’s slams and counter with heavy strikes and repulsors.';
    world.mission.waypoint = { ...next.position };
    world.banner = { title: 'VENOM DEFEATED · GAMMA RAMPAGE', subtitle: 'Chapter 06 unlocked — Hulk is under Doom’s control!', accent: 'gold', timer: 5 };
    queueStoryComms(world, 'chapter6_hulk');
    events.push({ type: 'boss_intro', position: { ...next.position }, intensity: 1.9 });
    return;
  }

  if (hpRatio <= 0.14 && !boss.finisherReady) {
    boss.finisherReady = true;
    boss.action = 'staggered';
    boss.staggerTimer = 5.0;
    world.banner = {
      title: 'SYMBIOTE CRITICAL',
      subtitle: 'Press [F] for Final Symbiote Takedown or deliver the finishing blow!',
      accent: 'gold',
      timer: 4.0,
    };
  } else if (boss.phase === 1 && hpRatio <= 0.66) {
    boss.phase = 2;
    boss.armorShield = 95;
    boss.action = 'phase_transition';
    boss.actionTimer = 0;
    boss.actionDuration = 1.6;
    boss.telegraphType = 'ring';
    boss.telegraphRadius = 11.5;
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.75);
    // PS5 Spider-Man 2 Stadium mechanic: Venom summons 2 symbiote-corrupted enforcers in Phase 2!
    const existingSwarm = world.enemies.filter((e) => e.crimeId === 'venom_swarm' && e.aiState !== 'ko').length;
    if (existingSwarm === 0) {
      world.enemies.push(
        createEnemy(
          `venom_minion_${Date.now()}_a`,
          'acrobat',
          { x: boss.position.x - 8, y: boss.position.y, z: boss.position.z + 5 },
          'venom_swarm'
        ),
        createEnemy(
          `venom_minion_${Date.now()}_b`,
          'brute',
          { x: boss.position.x + 8, y: boss.position.y, z: boss.position.z + 5 },
          'venom_swarm'
        )
      );
    }
    world.banner = {
      title: 'PHASE II — SYMBIOTE SWARM',
      subtitle: 'Venom summoned minions & Symbiote Shield — Use Sonic Blast [5] & Electric Webs [4]!',
      accent: 'crimson',
      timer: 4.4,
    };
    events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.6 });
  } else if (boss.phase === 2 && hpRatio <= 0.33) {
    boss.phase = 3;
    boss.armorShield = 85;
    boss.action = 'phase_transition';
    boss.actionTimer = 0;
    boss.actionDuration = 1.6;
    boss.telegraphType = 'ring';
    boss.telegraphRadius = 13.5;
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.9);
    world.banner = {
      title: 'PHASE III — WE ARE VENOM',
      subtitle: 'Symbiote Overdrive! Dodge tentacle slams & unleash Suit Power [V]!',
      accent: 'crimson',
      timer: 4.4,
    };
    events.push({ type: 'boss_phase', position: { ...boss.position }, intensity: 1.8 });
  }
}

function detonateWebBomb(
  origin: Vec3,
  player: PlayerState,
  world: WorldCombatState,
  events: CombatEvent[]
): void {
  world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.42);
  events.push({
    type: 'web_bomb_detonate',
    position: { ...origin },
    intensity: 1.6,
    label: 'WEB BOMB!',
  });

  for (const e of world.enemies) {
    if (e.aiState === 'ko') continue;
    if (distVec3(origin, e.position) < 9.5) {
      e.shieldActive = false;
      e.aiState = 'webbed';
      e.webbedTimer = 6.0;
      e.hasAttackToken = false;
      e.telegraphProgress = 0;
      applyDamageToEnemy(e, 22, player, world, true, events);
    }
  }
  if (world.boss.active && distVec3(origin, world.boss.position) < 10.5) {
    const targetBoss=world.boss;
    applyDamageToBoss(targetBoss, 24, player, world, false, events);
    if(world.boss!==targetBoss||!bossVulnerable(targetBoss))return;
    targetBoss.webbedAmount=clamp(targetBoss.webbedAmount+48,0,100);
    if (targetBoss.webbedAmount >= 100 && targetBoss.action !== 'staggered') {
      world.boss.webbedAmount = 0;
      world.boss.action = 'staggered';
      world.boss.staggerTimer = 3.8;
      world.boss.telegraphType = 'none';
      events.push({ type: 'boss_stagger', position: { ...world.boss.position }, intensity: 1.4 });
    }
  }
}

function stepProjectiles(
  player: PlayerState,
  world: WorldCombatState,
  city: CityLayout,
  dt: number,
  events: CombatEvent[]
): void {
  // Boss defeat can remove projectiles during collision callbacks. Iterate stable identities.
  const remove=(p:Projectile)=>{const index=world.projectiles.indexOf(p);if(index>=0)world.projectiles.splice(index,1);};
  for (const p of [...world.projectiles].reverse()) {
    if(!world.projectiles.includes(p))continue;
    p.life -= dt;
    if (p.type === 'web_bomb') {
      p.velocity.y += GRAVITY * 0.42 * dt;
    }
    const previous = {...p.position};
    p.position.x += p.velocity.x * dt;
    p.position.y += p.velocity.y * dt;
    p.position.z += p.velocity.z * dt;

    if (p.life <= 0 || p.position.y < (city.groundHeightAt?.(p.position.x,p.position.z)??0)+0.12) {
      if (p.type === 'web_bomb') {
        detonateWebBomb({ x: p.position.x, y: Math.max(0.2, p.position.y), z: p.position.z }, player, world, events);
      }
      remove(p);
      continue;
    }

    const delta=subVec3(p.position,previous), length=lenVec3(delta);
    const wall=length>0.001?raycastCity(previous,scaleVec3(delta,1/length),city.buildings,length):null;
    const wallTime=wall?wall.distance/length:Infinity;
    let closestTime=wallTime;
    let closestEnemy: EnemyState | null=null;
    let bossHit=false;
    if (!p.fromEnemy) {
      for (const e of world.enemies) {
        if(e.hp<=0||e.aiState==='ko') continue;
        const t=sweptHitTime(previous,p.position,chest(e.position),e.radius+0.9);
        if(t!==null&&t<closestTime){closestTime=t;closestEnemy=e;}
      }
      if(world.boss.active&&world.boss.hp>0&&world.boss.action!=='defeated'){
        const t=sweptHitTime(previous,p.position,chest(world.boss.position,1.5),2.2);
        if(t!==null&&t<closestTime){closestTime=t;closestEnemy=null;bossHit=true;}
      }
      let hit = false;
      for (let j = 0; j < world.enemies.length; j++) {
        const e = world.enemies[j];
        if (e === closestEnemy) {
          hit = true;
          if (p.type === 'web_bomb') {
            detonateWebBomb(e.position, player, world, events);
            break;
          } else if (p.type === 'impact_web') {
            // High-velocity impact web slams target backward & wall-pins on building proximity!
            const push = normalizeVec3({ x: p.velocity.x, y: 0, z: p.velocity.z });
            e.velocity.x = push.x * 32;
            e.velocity.z = push.z * 32;
            e.velocity.y = 4.5;
            e.shieldActive = false;
            e.aiState = 'webbed';
            e.webbedTimer = 6.0;
            applyDamageToEnemy(e, p.damage, player, world, true, events);
            events.push({ type: 'heavy_hit', position: { ...e.position }, intensity: 1.25, label: 'IMPACT WEB!' });
            break;
          } else if (p.type === 'electric_web') {
            // High-voltage chain lightning + shield breaker!
            e.shieldActive = false;
            e.staggerTimer = 2.4;
            e.aiState = 'stagger';
            applyDamageToEnemy(e, p.damage, player, world, true, events);
            events.push({ type: 'electric_arc', position: { ...e.position }, intensity: 1.35, label: 'TASER CHAIN!' });
            const maxChains = hasSkill(world, 'arc_capacitor') ? 4 : 2;
            let chained = 0;
            for (const other of world.enemies) {
              if (other.id === e.id || other.aiState === 'ko') continue;
              if (chained < maxChains && distVec3(e.position, other.position) < 9.5) {
                chained++;
                other.shieldActive = false;
                other.staggerTimer = 2.0;
                other.aiState = 'stagger';
                applyDamageToEnemy(other, Math.round(p.damage * 0.8), player, world, false, events);
                events.push({ type: 'electric_arc', position: { ...other.position }, intensity: 1.0 });
              }
            }
            break;
          } else if (p.type === 'drone_bolt') {
            applyDamageToEnemy(e, p.damage, player, world, false, events);
            break;
          } else {
            // Standard Web Shooter
            e.webStacks += 1;
            e.hitFlashTimer = 0.08;
            e.shieldActive = false;
            if (e.webStacks >= 2 || e.archetype !== 'brute') {
              e.aiState = 'webbed';
              e.webbedTimer = 4.5;
              e.velocity.x=0;e.velocity.z=0;e.aimTarget=null;
              e.hasAttackToken = false;
              e.telegraphProgress = 0;
              const direction=normalizeVec3({x:p.velocity.x,y:0,z:p.velocity.z});
              const pin=Math.hypot(direction.x,direction.z)>.1?raycastCity(chest(e.position),direction,city.buildings,1.8):null;
              if(pin&&Math.abs(pin.normal.y)<.2){
                e.walledToBuildingId=pin.building.id;
                e.webbedTimer=8;e.velocity=vec3();
                applyDamageToEnemy(e,e.hp+10,player,world,true,events);
                e.koTimer=8;
                events.push({type:'projectile_impact',position:pin.point,direction:pin.normal,projectileKind:p.type,surface:'wall',intensity:1.15,label:'WALL PIN!'});
              }
            } else {
              e.staggerTimer = 0.55;
              e.aiState = 'stagger';
            }
            addComboHit(world, player, 45);
            events.push({ type: 'melee_hit', position: { ...e.position }, intensity: 0.65, label: 'WEBBED!' });
            break;
          }
        }
      }

      // Check player gadget hit against active Boss!
      if (!hit && world.boss.active && world.boss.action !== 'defeated') {
        if (bossHit) {
          hit = true;
          if (p.type === 'web_bomb') {
            detonateWebBomb(world.boss.position, player, world, events);
          } else {
            const arcBoost =
              p.type === 'electric_web' ? (hasSkill(world, 'arc_capacitor') ? 45 : 34) : p.type === 'impact_web' ? 35 : 26;
            const targetBoss=world.boss;
            if (p.type === 'drone_bolt' || p.type === 'electric_web' || p.type === 'impact_web') {
              applyDamageToBoss(targetBoss, p.damage, player, world, p.type !== 'drone_bolt', events);
            }
            if (p.type !== 'drone_bolt' && world.boss===targetBoss && bossVulnerable(targetBoss)) {
              world.boss.webbedAmount = clamp(world.boss.webbedAmount + arcBoost, 0, 100);
              world.boss.hitFlashTimer = 0.07;
              if (world.boss.webbedAmount >= 100 && bossVulnerable(world.boss) && world.boss.action !== 'staggered') {
                world.boss.webbedAmount = 0;
                world.boss.action = 'staggered';
                world.boss.staggerTimer = 3.8;
                world.boss.telegraphType = 'none';
                events.push({
                  type: 'boss_stagger',
                  position: { ...world.boss.position },
                  intensity: 1.4,
                  label: 'BOSS STAGGERED — STRIKE NOW!',
                });
              }
            }
          }
        }
      }

      if (hit || wall) {
        if (!hit && wall && p.type==='web_bomb') detonateWebBomb(wall.point,player,world,events);
        else if(!hit&&wall)events.push({type:'projectile_impact',position:wall.point,direction:wall.normal,projectileKind:p.type,source:p.source,surface:'wall',intensity:.5});
        remove(p);
      }
    } else if (p.fromEnemy) {
      // Resolve the first swept contact; architecture blocks enemy fire too.
      const t=sweptHitTime(previous,p.position,chest(player.position),player.radius+p.radius+0.35);
      if (t !== null && t < wallTime) {
        if (player.invulnTimer <= 0) {
          damagePlayer(player, p.damage, world, events);
        }
        remove(p);
      } else if(wall) {
        events.push({type:'projectile_impact',position:wall.point,direction:wall.normal,projectileKind:p.type,source:p.source,surface:'wall',intensity:.5});
        remove(p);
      }
    }
  }
}

function stepThrowCrates(player:PlayerState,world:WorldCombatState,city:CityLayout,dt:number,events:CombatEvent[]):void{
 for(const cr of world.crates){
    if(player.heldCrateId===cr.id){
      if(player.activeHero!=='hulk'||player.hp<=0||!cr.active){player.heldCrateId=undefined;cr.pulled=false;}
      else {const forward=forwardFromYaw(player.yaw);cr.position={x:player.position.x+forward.x*1.15,y:player.position.y+1.65,z:player.position.z+forward.z*1.15};cr.velocity=vec3();continue;}
    }
  if(!cr.active){
   cr.respawnTimer-=dt;
   if(cr.respawnTimer<=0){cr.active=true;cr.thrown=false;cr.pulled=false;cr.velocity=vec3();if(cr.home)cr.position={...cr.home};}
   continue;
  }
  if(!cr.thrown)continue;
  const previous={...cr.position};cr.velocity.y+=GRAVITY*.35*dt;
  const next=addVec3(previous,scaleVec3(cr.velocity,dt)),delta=subVec3(next,previous),length=lenVec3(delta);
  const wall=length>.001?raycastCity(previous,scaleVec3(delta,1/length),city.buildings,length):null;
  let first=wall?wall.distance/length:Infinity,enemy:EnemyState|null=null,boss=false,surface:CombatEvent['surface']=wall?'wall':undefined;
  const ground=Math.max(city.groundHeightAt?.(next.x,next.z)??0,getSupportHeightAt(next.x,next.z,previous.y,.4,city.buildings))+.4;
  if(next.y<=ground){const groundTime=previous.y<=ground?0:Math.max(0,Math.min(1,(previous.y-ground)/Math.max(.0001,previous.y-next.y)));if(groundTime<first){first=groundTime;surface='ground';}}
  for(const e of world.enemies){
   if(e.hp<=0||e.aiState==='ko')continue;const t=sweptHitTime(previous,next,chest(e.position),e.radius+.65);
   if(t!==null&&t<first){first=t;enemy=e;boss=false;surface='actor';}
  }
  if(bossVulnerable(world.boss)){
   const t=sweptHitTime(previous,next,chest(world.boss.position,1.5),2.5);
   if(t!==null&&t<first){first=t;enemy=null;boss=true;surface='actor';}
  }
  if(first>1){cr.position=next;continue;}
  cr.position=addVec3(previous,scaleVec3(delta,first));
  if(enemy)applyDamageToEnemy(enemy,60,player,world,true,events);
  else if(boss){const hit=world.boss;applyDamageToBoss(hit,65,player,world,true,events);
   if(world.boss===hit&&bossVulnerable(hit)){hit.action='staggered';hit.staggerTimer=3.5;hit.telegraphType='none';events.push({type:'boss_stagger',source:hit.kind,position:{...hit.position},intensity:1.5,label:'CRATE IMPACT — STAGGERED!'});}
  }
  events.push({type:'crate_break',position:{...cr.position},intensity:1.4,surface,direction:normalizeVec3(cr.velocity)});
  world.cameraTrauma=Math.min(1,world.cameraTrauma+.35);cr.active=false;cr.thrown=false;cr.respawnTimer=14;cr.velocity=vec3();
 }
}

function damagePlayer(
  player: PlayerState,
  amount: number,
  world: WorldCombatState,
  events: CombatEvent[]
): void {
  if (player.invulnTimer > 0) return;
  let mitigation = hasSkill(world, 'titanium_weave') ? 0.8 : 1.0;
  if (player.activeHero === 'hulk') mitigation *= 0.72;
  else if (player.activeHero === 'hulkbuster') mitigation *= 0.65;
  if (world.suitPowerActiveTimer > 0 && world.activeSuit === 'iron_arachnid') {
    mitigation *= 0.5;
  }
  const finalDmg = Math.max(1, Math.round(amount * mitigation));
  player.hp = Math.max(0, player.hp - finalDmg);
  player.invulnTimer = 0.55;
  player.hitFlashTimer = 0.14;
  player.hitReactTimer = 0.24;
  world.combo = 0;
  world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.55);
  events.push({
    type: 'player_hit',
    position: { ...player.position },
    intensity: 1.1,
  });
}

/**
 * 5 genuinely distinct enemy AI movement & attack policies + shared attack token pool (max 3 simultaneous).
 */
function stepEnemiesAI(
  player: PlayerState,
  world: WorldCombatState,
  city: CityLayout,
  dt: number,
  events: CombatEvent[]
): void {
  let activeTokens = 0;
  const MAX_TOKENS = 3;
  // Interrupted, defeated or unloaded enemies must never reserve attack slots.
  for (const e of world.enemies) {
    const eligible=e.hp>0&&(e.aiState==='windup'||e.aiState==='attack')&&
      distVec3(e.position,player.position)<=44&&Math.abs(e.position.y-player.position.y)<=16;
    if(!eligible || !e.hasAttackToken || activeTokens>=MAX_TOKENS){
      if(e.aiState==='windup'||e.aiState==='attack'){
        e.aiState='recover';e.stateTimer=0;e.velocity.x=0;e.velocity.z=0;
      }
      e.hasAttackToken=false;e.telegraphProgress=0;e.aimTarget=null;
    }else activeTokens++;
  }

  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    e.animTime += dt;
    if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

    if (e.hp <= 0 || e.aiState === 'ko') {
      e.aiState='ko';
      e.koTimer = Math.max(0, e.koTimer - dt);
      e.velocity.x = damp(e.velocity.x, 0, 6, dt);
      e.velocity.z = damp(e.velocity.z, 0, 6, dt);
      continue;
    }
    if(e.stealthGuard)continue; // The infiltration director owns their patrol movement and detection.

    // Gravity & support height for enemies (works on both streets and rooftops!)
    if(city.mapKind==='manhattan-preview'&&Math.hypot(e.position.x-player.position.x,e.position.z-player.position.z)>120)continue;
    const supportY = Math.max(city.groundHeightAt?.(e.position.x,e.position.z)??0,getSupportHeightAt(e.position.x, e.position.z, e.position.y, e.radius, city.buildings));
    if(e.position.y<supportY&&e.velocity.y<=0){e.position.y=supportY;e.velocity.y=0;}
    if (e.position.y > supportY + 0.05 || e.velocity.y > 0) {
      e.velocity.y += GRAVITY * 0.85 * dt;
      e.position.y += e.velocity.y * dt;
      if (e.position.y <= supportY) {
        e.position.y = supportY;
        e.velocity.y = 0;
        if (e.aiState === 'launched') e.aiState = 'stagger';
      }
    }

    if (e.aiState === 'webbed') {
      e.webbedTimer -= dt;
      e.velocity.x = damp(e.velocity.x, 0, 12, dt);
      e.velocity.z = damp(e.velocity.z, 0, 12, dt);
      if (e.webbedTimer <= 0) {
        e.aiState = 'pursue';
        e.webStacks = 0;
      }
      continue;
    }

    if (e.aiState === 'stagger' || e.aiState === 'launched') {
      e.staggerTimer -= dt;
      const displaced={...e.position,x:e.position.x+e.velocity.x*dt,z:e.position.z+e.velocity.z*dt};
      if(unobstructed(chest(e.position),chest(displaced),city)){e.position.x=displaced.x;e.position.z=displaced.z;}else{e.velocity.x=0;e.velocity.z=0;}
      e.velocity.x = damp(e.velocity.x, 0, 6, dt);
      e.velocity.z = damp(e.velocity.z, 0, 6, dt);
      if (e.staggerTimer <= 0 && e.aiState === 'stagger') {
        e.aiState = 'pursue';
      }
      continue;
    }

    const toPlayer = subVec3(player.position, e.position);
    const dist = lenVec3(toPlayer);
    const hDist = horizDistVec3(player.position, e.position);
    const dy = Math.abs(toPlayer.y);

    // Activate when player enters engagement range on comparable elevation
    if (dist > 44 || dy > 16) {
      e.aiState = 'patrol';
      if (e.hasAttackToken) {
        e.hasAttackToken = false;
        activeTokens--;
      }
      continue;
    }

    const dirToPlayer = normalizeVec3({ x: toPlayer.x, y: 0, z: toPlayer.z });
    e.yaw = yawFromDir(dirToPlayer.x, dirToPlayer.z);
    const spec = ARCHETYPE_SPECS[e.archetype];

    // Windup telegraph -> Active Attack -> Recovery
    if (e.aiState === 'windup') {
      const windupDuration =
        e.archetype === 'brute' ? 0.72 : e.archetype === 'marksman' ? 0.65 : 0.44;
      e.stateTimer += dt;
      e.telegraphProgress = clamp(e.stateTimer / windupDuration, 0, 1);
      if(e.telegraphProgress<0.55) e.aimTarget={...player.position};
      if (e.stateTimer >= windupDuration) {
        e.aiState = 'attack';
        e.stateTimer = 0;
        e.telegraphProgress = 0;

        if (e.archetype === 'marksman') {
          const aimDir = normalizeVec3(
            subVec3(
              chest(e.aimTarget??player.position),
              { x: e.position.x, y: e.position.y + 1.35, z: e.position.z }
            )
          );
          world.projectiles.push({
            id: `ebullet_${Date.now()}_${i}`,
            fromEnemy: true,
            type: 'bullet',
            position: { x: e.position.x, y: e.position.y + 1.35, z: e.position.z },
            velocity: scaleVec3(aimDir, 30),
            radius: 0.35,
            damage: spec.damage,
            life: 2.0,
          });
          events.push({type:'bullet_muzzle',position:{x:e.position.x+aimDir.x*.75,y:e.position.y+1.35+aimDir.y*.75,z:e.position.z+aimDir.z*.75},direction:aimDir,intensity:.65});
        } else {
          // Melee / Charge / Dash lunge
          const lungeSpeed = e.archetype === 'brute' ? 16 : e.archetype === 'acrobat' ? 19 : 11;
          const aim=e.aimTarget??player.position;
          const dir=normalizeVec3({x:aim.x-e.position.x,y:0,z:aim.z-e.position.z});
          e.velocity.x = dir.x * lungeSpeed;
          e.velocity.z = dir.z * lungeSpeed;
          e.yaw=yawFromDir(dir.x,dir.z);
        }
      }
      continue;
    }

    if (e.aiState === 'attack') {
      e.stateTimer += dt;
      const next={x:e.position.x+e.velocity.x*dt,y:e.position.y,z:e.position.z+e.velocity.z*dt};
      if(unobstructed(chest(e.position),chest(next),city)){
        e.position.x=next.x;e.position.z=next.z;
      }
      if(e.archetype!=='marksman'&&e.aimTarget){
        const range=e.archetype==='brute'?3.8:2.7;
        if(distVec3(e.position,player.position)<range&&unobstructed(chest(e.position),chest(player.position),city)){
          e.aimTarget=null; // one impact per committed attack, including if dodged
          damagePlayer(player,spec.damage,world,events);
        }
      }
      e.velocity.x = damp(e.velocity.x, 0, 9, dt);
      e.velocity.z = damp(e.velocity.z, 0, 9, dt);
      if (e.stateTimer >= 0.28) {
        e.aiState = 'recover';
        e.stateTimer = 0;
        e.aimTarget=null;
        if (e.hasAttackToken) {
          e.hasAttackToken = false;
          activeTokens--;
        }
      }
      continue;
    }

    if (e.aiState === 'recover') {
      e.stateTimer += dt;
      if (e.stateTimer >= 0.45) {
        e.aiState = 'pursue';
        e.attackCooldown = e.archetype === 'acrobat' ? 0.9 : 1.45;
      }
      continue;
    }

    // Distinct archetype movement policies!
    let moveVec = vec3();
    let wantsAttack = false;

    if (e.archetype === 'marksman') {
      // Kiter / Ranged: keeps 11-18m distance and strafes
      if (hDist < 9.5) {
        moveVec = scaleVec3(dirToPlayer, -spec.speed * 0.85);
      } else if (hDist > 20) {
        moveVec = scaleVec3(dirToPlayer, spec.speed);
      } else {
        const strafeDir = i % 2 === 0 ? 1 : -1;
        moveVec = { x: -dirToPlayer.z * strafeDir * 3.8, y: 0, z: dirToPlayer.x * strafeDir * 3.8 };
        wantsAttack = true;
      }
    } else if (e.archetype === 'acrobat') {
      // Agile Orbiter / Flanker: circles fast at mid-range then darts in
      const orbitSign = i % 2 === 0 ? 1 : -1;
      if (hDist > 7.5) {
        moveVec = addVec3(
          scaleVec3(dirToPlayer, spec.speed * 0.8),
          { x: -dirToPlayer.z * orbitSign * 4.5, y: 0, z: dirToPlayer.x * orbitSign * 4.5 }
        );
      } else if (hDist > 3.2) {
        moveVec = { x: -dirToPlayer.z * orbitSign * spec.speed * 0.75, y: 0, z: dirToPlayer.x * orbitSign * spec.speed * 0.75 };
        wantsAttack = true;
      } else {
        wantsAttack = true;
      }
    } else if (e.archetype === 'brute') {
      // Heavy Charger: marches steadily and launches high-impact charge slams at 5.5m
      if (hDist > 4.6) {
        moveVec = scaleVec3(dirToPlayer, spec.speed);
      } else {
        wantsAttack = true;
      }
    } else if (e.archetype === 'enforcer') {
      // Shielded Front: advances steadily facing hero with barrier raised
      if (hDist > 2.8) {
        moveVec = scaleVec3(dirToPlayer, spec.speed * 0.9);
      } else {
        wantsAttack = true;
      }
    } else {
      // Thug: aggressive flanker/chaser
      const flank = i % 2 === 0 ? 1 : -1;
      if (hDist > 2.6) {
        moveVec = addVec3(
          scaleVec3(dirToPlayer, spec.speed),
          { x: -dirToPlayer.z * flank * 1.8, y: 0, z: dirToPlayer.x * flank * 1.8 }
        );
      } else {
        wantsAttack = true;
      }
    }

    const bossPressure=world.boss.active&&horizDistVec3(world.boss.position,player.position)<16&&world.boss.action!=='staggered'&&world.boss.action!=='defeated';
    const canAttack=squadAttackAllowed(e,world.enemies,bossPressure);
    // Enemies without an attack slot reposition instead of crowding the hero.
    if(wantsAttack&&!canAttack&&e.archetype!=='marksman'){moveVec=squadOrbit(e,player.position,i);wantsAttack=false;}
    // Ranged enemies with blocked line of sight search laterally for a clear angle.
    if(e.archetype==='marksman'&&hDist<24&&!unobstructed(chest(e.position),chest(player.position),city)){
      const sign=i%2===0?1:-1;moveVec={x:-dirToPlayer.z*sign*spec.speed,y:0,z:dirToPlayer.x*sign*spec.speed};wantsAttack=false;
    }
    // Soft enemy-enemy separation so crowds never stack into one blob
    for (let j = 0; j < world.enemies.length; j++) {
      if (i === j) continue;
      const other = world.enemies[j];
      if (other.aiState === 'ko') continue;
      const sep = subVec3(e.position, other.position);
      const sd = Math.hypot(sep.x, sep.z);
      if (sd > 0.01 && sd < 2.2) {
        const push = (2.2 - sd) * 3.5;
        moveVec.x += (sep.x / sd) * push;
        moveVec.z += (sep.z / sd) * push;
      }
    }

    const actorClear=(p:Vec3)=>!(city.landAt&&!city.landAt(p.x,p.z)&&p.y<(city.groundHeightAt?.(p.x,p.z)??0)+2)&&!nearbyBuildings(city.buildings,p.x,p.z,e.radius).some(b=>p.y+e.height>b.minY+.05&&p.y<b.maxY-.1&&p.x+e.radius>b.minX&&p.x-e.radius<b.maxX&&p.z+e.radius>b.minZ&&p.z-e.radius<b.maxZ&&(!b.footprint||footprintOverlaps(p.x,p.z,e.radius,b.footprint)));
    // Slide around building edges rather than crossing solid geometry.
    const nextX={...e.position,x:e.position.x+moveVec.x*dt};
    if(actorClear(nextX)&&unobstructed(chest(e.position),chest(nextX),city)) e.position.x=nextX.x;
    const nextZ={...e.position,z:e.position.z+moveVec.z*dt};
    if(actorClear(nextZ)&&unobstructed(chest(e.position),chest(nextZ),city)) e.position.z=nextZ.z;

    // Request an attack token before entering windup telegraph
    if (wantsAttack && e.attackCooldown <= 0 && activeTokens < MAX_TOKENS && canAttack && unobstructed(chest(e.position),chest(player.position),city)) {
      e.hasAttackToken = true;
      activeTokens++;
      e.aiState = 'windup';
      e.stateTimer = 0;
      e.telegraphProgress = 0;
      e.aimTarget = { ...player.position };
    }
  }
}

function stepCrimesAndMission(
  player: PlayerState,
  world: WorldCombatState,
  city: CityLayout,
  events: CombatEvent[]
): void {
    if (world.mode === 'freeswing' && city.mapKind === 'manhattan-preview' && !world.crimes.length && !city.activeStreets?.length) return;
  if(world.mode==='freeswing'&&city.mapKind==='manhattan-preview'&&city.activeStreets?.length&&!world.streetPatrol&&world.mission.crimesCleared===0&&world.elapsedSec>=(world.streetPatrolAttemptAt??0)){
    world.streetPatrolAttemptAt=world.elapsedSec+3;
    const plans=[];
    for(let i=0;i<3;i++){const plan=planStreetPatrol(city,player.position,i,plans.map(p=>p.crime.location));if(plan)plans.push(plan);else break;}
    if(plans.length>0){
      world.streetPatrol={sequence:plans.length,completed:0,retryAt:0};
      world.crimes=plans.map(p=>p.crime);
      world.projectiles=[];
      world.enemies=[...world.enemies.filter(e=>e.crimeId.startsWith('side_')),...plans.flatMap(p=>p.spawns.map((s,i)=>createEnemy(p.crime.id+'_'+i,s.archetype,s.position,p.crime.id,s.visualModel)))];
    }
  }
  let clearedCount = 0;
  for (let i = 0; i < world.crimes.length; i++) {
    const c = world.crimes[i];
    let alive = 0;
    for (let j = 0; j < world.enemies.length; j++) {
      const e = world.enemies[j];
      if (e.crimeId === c.id && e.aiState !== 'ko' && e.hp > 0) alive++;
    }
    c.enemiesRemaining = alive;

    if (!c.completed && alive === 0) {
      c.completed = true;
      c.active = false;
      if(world.streetPatrol&&world.mode==='freeswing')world.streetPatrol.completed++;
      c.civiliansSaved = c.civiliansTotal;
      world.mission.civiliansSaved += c.civiliansTotal;
      world.score += 1000;
      const chapReward = i === 0 ? STORY_CHAPTERS[0].xpReward : i === 1 ? STORY_CHAPTERS[1].xpReward : STORY_CHAPTERS[3].xpReward;
      grantXp(world, chapReward);
      player.hp = Math.min(player.maxHp, player.hp + 25);
      world.banner = {
        title: `${c.title} CLEARED · +${chapReward} XP`,
        subtitle: `${c.civiliansTotal} Civilian${c.civiliansTotal > 1 ? 's' : ''} Saved · +1000 PTS`,
        accent: 'cyan',
        timer: 3.8,
      };
      events.push({ type: 'crime_clear', position: { ...c.location }, intensity: 1.3 });
    }
    if (c.completed) clearedCount++;
  }

  world.mission.crimesCleared = clearedCount;

  if (world.mode === 'freeswing') {
    if(world.boss.active&&(world.boss.kind==='shocker'||world.boss.kind==='lizard'))return;
    if(world.streetPatrol){
      const patrol=world.streetPatrol;
      if(world.elapsedSec>=patrol.retryAt){
        patrol.retryAt=world.elapsedSec+2;
        // Replace individual cleared or abandoned distant alerts; keep the actor budget bounded.
        const slot=world.crimes.length<3?world.crimes.length:world.crimes.findIndex(c=>c.completed?distanceXZ(c.location,player.position)>c.radius+15:distanceXZ(c.location,player.position)>260);
        if(slot>=0){
          const old=world.crimes[slot];
          const plan=planStreetPatrol(city,player.position,patrol.sequence,world.crimes.map(c=>c.location));
          if(plan){
            patrol.sequence++;
            if(old)world.enemies=world.enemies.filter(e=>e.crimeId!==old.id);
            world.crimes[slot]=plan.crime;
            world.enemies.push(...plan.spawns.map((s,i)=>createEnemy(plan.crime.id+'_'+i,s.archetype,s.position,plan.crime.id,s.visualModel)));
            world.banner={title:'NEW STREET ALERT',subtitle:plan.crime.title,accent:'cyan',timer:3.5};
          }
        }
      }
      const remaining=world.crimes.filter(c=>!c.completed);
      const closest=remaining.reduce<CrimeEvent|null>((best,c)=>!best||distanceXZ(player.position,c.location)<distanceXZ(player.position,best.location)?c:best,null);
      world.mission.crimesCleared=patrol.completed;
      world.mission.crimesRequired=patrol.completed+remaining.length;
      world.mission.waypoint=closest?{...closest.location}:null;
      world.mission.objective=closest?'Respond: '+closest.title+' · '+closest.enemiesRemaining+' enemies remaining':'Leave cleared locations for new patrol alerts.';
      return;
    }
    // Keep the city replayable without loading additional maps or endlessly accumulating actors.
    if (clearedCount === world.crimes.length && world.crimes.every(c =>
      horizDistVec3(player.position, c.location) > c.radius + 15
    )) {
      const next = createInitialCombatWorld(city, 'freeswing');
      world.patrolCycle += 1;
      const variants: EnemyArchetype[] = ['thug', 'marksman', 'acrobat', 'brute', 'enforcer'];
      world.crimes = next.crimes;
      const sideEnemies=world.enemies.filter(e=>e.crimeId.startsWith('side_'));
      world.enemies = next.enemies.map((e, i) => createEnemy(
        `patrol_${world.patrolCycle}_${i}`,
        variants[(variants.indexOf(e.archetype) + world.patrolCycle) % variants.length],
        e.position,
        e.crimeId
      ));
      world.enemies.push(...sideEnemies);
      world.projectiles = [];
      clearedCount = 0;
      world.banner = { title: 'NEW PATROL ALERTS', subtitle: 'New enemy formations reported across the city.', accent: 'cyan', timer: 4 };
    }
    const remaining = world.crimes.filter(c => !c.completed);
    const closest = remaining.reduce<CrimeEvent | null>((best, c) =>
      !best || distVec3(player.position, c.location) < distVec3(player.position, best.location) ? c : best, null);
    world.mission.crimesCleared = world.patrolCycle * world.crimes.length + clearedCount;
    world.mission.crimesRequired = (world.patrolCycle + 1) * world.crimes.length;
    world.mission.waypoint = closest ? { ...closest.location } : null;
    world.mission.objective = closest
      ? `Respond: ${closest.title} · ${closest.enemiesRemaining} enemies remaining`
      : 'Patrol cleared. Leave the crime areas to receive new alerts.';
    return; // Patrol mode never triggers campaign bosses.
  }

  const parkCenter: Vec3 = {
    x: (city.parkRect.minX + city.parkRect.maxX) * 0.5,
    y: city.groundHeightAt?.((city.parkRect.minX+city.parkRect.maxX)*.5,(city.parkRect.minZ+city.parkRect.maxZ)*.5)??0,
    z: (city.parkRect.minZ + city.parkRect.maxZ) * 0.5,
  };
  const distToPark = horizDistVec3(player.position, parkCenter);
  const distToBossArena = horizDistVec3(player.position, city.bossArenaCenter);

  // Full 5-Chapter PlayStation-Style Spider-Man Campaign:
  // Ch.1 (Grand Ave Heist) -> Ch.2 (Vulture) -> Ch.3 (Rhino @ Midtown Park) -> Ch.4 (Waterfront Hostages) -> Ch.5 (Venom @ Harbor Plaza)
  if (world.mission.stage === 'stop_crimes') {
    if (world.mission.chapter === 1 && world.crimes[0].completed && !world.crimes[1].completed) {
      world.mission.objective = 'Clear the rooftop relay raid before pursuing Vulture.';
      world.mission.waypoint = { ...world.crimes[1].location };
    }
    if (world.crimes[0].completed && world.crimes[1].completed && world.mission.chapter === 1) {
      world.mission.stage = 'volt_approach';
      world.mission.chapter = 2;
      world.mission.chapterCode = STORY_CHAPTERS[1].code;
      world.mission.title = STORY_CHAPTERS[1].title.toUpperCase();
      world.mission.objective = 'Swing west to Midtown Park to intercept Vulture!';
      world.mission.waypoint = { ...parkCenter };
      world.banner = {
        title: 'CHAPTER 02 · SKY PREDATOR',
        subtitle: 'Vulture sighted over Midtown Park — Swing west!',
        accent: 'cyan',
        timer: 4.5,
      };
    }
  } else if (world.mission.stage === 'harbor_siege' && world.crimes[2].completed) {
    world.mission.stage = 'boss_approach';
    world.mission.chapter = 5;
    world.mission.chapterCode = STORY_CHAPTERS[4].code;
    world.mission.title = STORY_CHAPTERS[4].title.toUpperCase();
    world.mission.objective = 'Swing to South-East Harbor Plaza for the final showdown against Venom!';
    world.mission.waypoint = { ...city.bossArenaCenter };
    world.banner = {
      title: 'CHAPTER 05 · SYMBIOTE OVERLORD',
      subtitle: 'Venom spotted at Harbor Plaza — Swing south-east!',
      accent: 'crimson',
      timer: 4.8,
    };
  }

  // Activate Chapter 2 (VULTURE) or Chapter 3 (RHINO) at Midtown Park
  if (
    !world.boss.active &&
    !world.voltDefeated &&
    world.mission.stage === 'volt_approach' &&
    distToPark < 34
  ) {
    const isVulture = world.mission.chapter === 2;
    world.boss = createBossState(isVulture ? 'vulture' : 'rhino', parkCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.5;
    world.mission.stage = 'volt_fight';
    world.mission.title = isVulture ? 'BOSS: VULTURE' : 'BOSS: RHINO';
    world.mission.objective = isVulture
      ? 'Ground Adrian Toomes with Electric Webs [4] & aerial strikes!'
      : 'Dodge Rhino’s armored charges & stagger him with Gadgets [Q]!';
    world.mission.waypoint = { ...world.boss.position };
    queueStoryComms(world, isVulture ? 'chapter2_start' : 'chapter3_intro');
    events.push({ type: 'boss_intro', position: { ...world.boss.position }, intensity: 1.7 });
  }

  // Activate Chapter 5 Final Boss: VENOM when reaching Harbor Plaza
  if (
    !world.boss.active &&
    world.mission.chapter === 5 &&
    world.mission.stage === 'boss_approach' && distToBossArena < 36
  ) {
    world.boss = createBossState('venom', city.bossArenaCenter);
    world.boss.active = true;
    world.boss.introPlayed = true;
    world.boss.phase = 1;
    world.boss.action = 'intro';
    world.boss.actionTimer = 0;
    world.boss.actionDuration = 1.8;
    world.mission.stage = 'boss_fight';
    world.mission.chapter = 5;
    world.mission.chapterCode = STORY_CHAPTERS[4].code;
    world.mission.title = 'FINAL BOSS: VENOM';
    world.mission.objective = 'Dodge symbiote slams, use Sonic Blasts [5] & Crates [Q], and finish Venom!';
    world.mission.waypoint = { ...world.boss.position };
    world.banner = {
      title: 'VENOM — SYMBIOTE OVERLORD',
      subtitle: 'Phase I · Dodge tendril slams & stagger Venom with Gadgets!',
      accent: 'crimson',
      timer: 4.2,
    };
    queueStoryComms(world, 'chapter5_intro');
    events.push({ type: 'boss_intro', position: { ...world.boss.position }, intensity: 1.8 });
  }
}

/**
 * Multi-Phase Cinematic Boss AI:
 * - VOLT STRIKER (Chapter 3, 2 Phases): High-speed kinetic blink dashes + Arc Lightning Storm rings
 * - IRON MANTIS (Chapter 5, 3 Phases): Leap Shockwave Slam + Exo-Claw Combo + Sweeping Plasma Beam + Crimson Overdrive Charge
 */
function stepBossAI(player:PlayerState,world:WorldCombatState,city:CityLayout,dt:number,events:CombatEvent[]):void{
 const b=world.boss;
 const ground=(x:number,z:number)=>city.groundHeightAt?.(x,z)??0;
 const baseY=ground(b.position.x,b.position.z);
 const arena=b.arenaCenter??(b.arenaCenter={...b.position,y:baseY});
 const hDist=horizDistVec3(player.position,b.position);
 const toPlayer=subVec3(player.position,b.position),dir=normalizeVec3({x:toPlayer.x,y:0,z:toPlayer.z});
 const hit=(amount:number)=>damagePlayer(player,amount,world,events);
 const safeTarget=(p:Vec3)=>{
   const dx=p.x-arena.x,dz=p.z-arena.z,d=Math.hypot(dx,dz),f=d>33?33/d:1;
   const x=arena.x+dx*f,z=arena.z+dz*f;
   // Landing warnings and impacts must refer to a traversable ground point.
   for(let i=0;i<=12;i++){
     const u=1-i/12,tx=b.position.x+(x-b.position.x)*u,tz=b.position.z+(z-b.position.z)*u,y=ground(tx,tz);
     if(city.landAt&&!city.landAt(tx,tz))continue;
     if(city.buildings.some(w=>tx+1.5>w.minX&&tx-1.5<w.maxX&&tz+1.5>w.minZ&&tz-1.5<w.maxZ&&w.minY<y+2&&w.maxY>y+.2))continue;
     return {x:tx,y,z:tz};
   }
   return {...b.position,y:ground(b.position.x,b.position.z)};
 };
 const move=(x:number,z:number):boolean=>{
   const delta={x:x-b.position.x,y:0,z:z-b.position.z},length=lenVec3(delta);
   if(length<.0001)return true;
   const wall=raycastCity({x:b.position.x,y:b.position.y+1.4,z:b.position.z},scaleVec3(delta,1/length),city.buildings,length+1.0);
   if(wall||city.landAt&&!city.landAt(x,z)||horizDistVec3({x,y:0,z},arena)>40)return false;
   b.position.x=x;b.position.z=z;return true;
 };
 const clearTelegraph=()=>{b.telegraphType='none';b.telegraphProgress=0;};
 const recover=(exposed=false,seconds=b.attackRecovery??1.3)=>{
   clearTelegraph();b.recoveryExposed=exposed;b.attackLabel=exposed?'COUNTER NOW':'RECOVERING';
   if(exposed){b.action='staggered';b.staggerTimer=seconds;events.push({type:'boss_stagger',position:{...b.position},intensity:.85,label:'COUNTER WINDOW'});}
   else {b.action='stalk';b.attackCooldown=seconds;}
 };
 if(b.kind==='lizard'&&b.phase===2&&b.action==='stalk'&&b.webbedAmount<20&&!b.finisherReady){
   const heal=Math.min(b.regenerationRemaining??0,Math.max(0,b.maxHp*.66-b.hp),dt*9);
   b.hp+=heal;b.regenerationRemaining=Math.max(0,(b.regenerationRemaining??0)-heal);
 }
 b.animTime+=dt;b.hitFlashTimer=Math.max(0,b.hitFlashTimer-dt);b.attackCooldown=Math.max(0,b.attackCooldown-dt);
 b.telegraphGroundY=baseY;
 // Doom's second phase is a linked shield encounter. Defeating the support
 // bots disables regeneration; an exposed boss never regains armor mid-counter.
 if(b.kind==='doom'&&b.phase===2&&b.action!=='staggered'&&b.action!=='intro'&&b.action!=='phase_transition'){
   const support=world.enemies.filter(e=>e.crimeId==='doom_legion'&&e.hp>0&&e.aiState!=='ko').length;
   if(support>0&&b.armorShield>0)b.armorShield=Math.min(110,b.armorShield+dt*Math.min(10,support*5));
 }
 if(b.action==='intro'||b.action==='phase_transition'){
   b.actionTimer+=dt;b.telegraphProgress=clamp(b.actionTimer/b.actionDuration,0,1);
   b.yaw=yawFromDir(dir.x,dir.z);
   if(b.actionTimer>=b.actionDuration){
     if(b.action==='phase_transition'&&hDist<b.telegraphRadius&&player.position.y-ground(player.position.x,player.position.z)<2.8)hit(14);
     recover(false,.9);b.attackIndex=0;
   }return;
 }
 if(b.action==='staggered'){
   b.staggerTimer-=dt;b.position.y=damp(b.position.y,baseY,8,dt);clearTelegraph();
   if(b.staggerTimer<=0)recover(false,.8);
   return;
 }
 const before=b.actionTimer/Math.max(.001,b.actionDuration);
 const damage=b.attackDamage??20;
 const impact=(pos:Vec3,radius:number,amount:number,altitude=2.8)=>{
   events.push({type:b.kind==='hulk'||b.kind==='abomination'?(b.action==='hover_barrage'?'hulk_clap':'hulk_smash'):'boss_slam',source:b.kind,position:{...pos},radius,intensity:1.5,label:b.attackLabel});
   world.cameraTrauma=Math.min(1,world.cameraTrauma+.6);
   world.hitstopTimer=Math.max(world.hitstopTimer,.032);
   if(horizDistVec3(player.position,pos)<radius&&player.position.y-ground(player.position.x,player.position.z)<altitude)hit(amount);
 };
 if(b.action==='leap_slam'){
   b.actionTimer+=dt;const t=clamp(b.actionTimer/b.actionDuration,0,1);
   b.telegraphProgress=t<.72?t/.72:0;
   b.telegraphGroundY=ground(b.targetPos.x,b.targetPos.z);
   if(t<.3){b.position.y=damp(b.position.y,baseY,10,dt);}
   else if(t<.72){
     const origin=b.attackOrigin??b.position,u=clamp((t-.3)/.42,0,1);
     const x=origin.x+(b.targetPos.x-origin.x)*u,z=origin.z+(b.targetPos.z-origin.z)*u;
     b.position.y=ground(x,z)+Math.sin(u*Math.PI)*(city.interiorKind?3.5:b.kind==='rhino'?4:12);
     move(x,z);
   }else if(bossAttackCrossed(before,t,.72)){
     move(b.targetPos.x,b.targetPos.z);b.position.y=ground(b.position.x,b.position.z);
     impact(b.position,b.telegraphRadius,damage);
   }
   if(t>=1)recover(true);return;
 }
 if(b.action==='hover_barrage'){
   b.actionTimer+=dt;const t=clamp(b.actionTimer/b.actionDuration,0,1);
   b.telegraphProgress=t<.62?t/.62:0;
   if(bossAttackCrossed(before,t,.62))impact({...b.position,y:baseY},b.telegraphRadius,damage, b.kind==='hulk'?4:3);
   if(t>=1)recover(true);return;
 }
 if(b.action==='claw_combo'){
   b.actionTimer+=dt;const t=clamp(b.actionTimer/b.actionDuration,0,1);
   b.telegraphProgress=t<.43?t/.43:0;
   if(t<.28)b.yaw=yawFromDir(dir.x,dir.z);
   if(bossAttackCrossed(before,t,.43))events.push({type:'boss_claw',source:b.kind,position:{...b.position},direction:forwardFromYaw(b.yaw),radius:b.telegraphRadius,intensity:1,label:b.attackLabel});
   if(t>=.43&&t<.77){
     const f=forwardFromYaw(b.yaw);move(b.position.x+f.x*10*dt,b.position.z+f.z*10*dt);
     const to=normalizeVec3(subVec3(player.position,b.position));
     const inArc=dotVec3Compat(f,to)>.05||hDist<1.8;
     const mask=b.attackHits??0;
     if((mask&1)===0&&horizDistVec3(player.position,b.position)<b.telegraphRadius&&Math.abs(toPlayer.y)<3.5&&inArc){b.attackHits=mask|1;hit(damage);}
   }
   if(t>=1)recover(b.kind==='hulk');return;
 }
 if(b.action==='overdrive_charge'||b.action==='volt_blink'){
   b.actionTimer+=dt;const t=clamp(b.actionTimer/b.actionDuration,0,1);
   if(t<.38){b.telegraphProgress=t/.38;b.yaw=yawFromDir(dir.x,dir.z);b.targetPos=safeTarget(player.position);}
   else if(t<.84){
     if(bossAttackCrossed(before,t,.38))events.push({type:'boss_charge',source:b.kind,position:{...b.position},direction:forwardFromYaw(b.yaw),intensity:1.2,label:b.attackLabel});
     if(b.kind==='vulture')b.position.y=damp(b.position.y,baseY+.6,18,dt);
     b.telegraphProgress=0;const f=forwardFromYaw(b.yaw),speed=b.action==='volt_blink'?33:b.kind==='abomination'?28:b.kind==='hulk'?26:29;
     if(!move(b.position.x+f.x*speed*dt,b.position.z+f.z*speed*dt)){
       if(b.kind==='rhino')b.armorShield=Math.max(0,b.armorShield-55);
       events.push({type:'boss_slam',source:b.kind,position:{...b.position,y:ground(b.position.x,b.position.z)},radius:3.2,intensity:1.5,label:'COLLISION — COUNTER!'});recover(true,2.8);return;
     }
     if(!(b.attackHits??0)&&horizDistVec3(player.position,b.position)<b.telegraphRadius&&Math.abs(player.position.y-b.position.y)<3.3){b.attackHits=1;hit(damage);}
   }
   if(t>=1)recover(b.action==='overdrive_charge'||b.kind==='vulture');return;
 }
 if(b.action==='plasma_sweep'||b.action==='volt_storm'){
   b.actionTimer+=dt;const t=clamp(b.actionTimer/b.actionDuration,0,1);
   b.telegraphProgress=t<.38?t/.38:0;
   if(t<.28){b.yaw=yawFromDir(dir.x,dir.z);b.targetPos={...player.position};}
   b.position.y=damp(b.position.y,baseY+(b.kind==='shocker'?0:b.kind==='vulture'?5:2.5),5,dt);
   const shots=b.phase>=3?5:4;
   for(let i=0;i<shots;i++){
     const at=.42+i*.36/Math.max(1,shots-1);
     if(!bossAttackCrossed(before,t,at))continue;
     const origin={...b.position,y:b.position.y+1.8};
     const aim=normalizeVec3(subVec3({...b.targetPos,y:b.targetPos.y+1},origin));
     const spread=(i-(shots-1)/2)*.15,cs=Math.cos(spread),sn=Math.sin(spread);
     const v={x:aim.x*cs-aim.z*sn,y:aim.y,z:aim.x*sn+aim.z*cs};
     world.projectiles.push({id:'boss_'+b.kind+'_'+(b.attackIndex??0)+'_'+i,fromEnemy:true,type:b.action==='volt_storm'?'volt_bolt':'plasma',source:b.kind,position:origin,velocity:scaleVec3(v,32),radius:.6,damage,life:2});
     events.push({type:b.kind==='doom'?'doom_blast':'boss_beam',source:b.kind,position:origin,direction:v,intensity:.85,label:b.attackLabel});
   }
   if(t>=1)recover(true);return;
 }
 // Keep the encounter in its authored arena and give the player recovery windows.
 b.yaw=yawFromDir(dir.x,dir.z);
 const fly=b.kind==='vulture'?5.2+Math.sin(b.animTime*2.4):b.kind==='doom'?2.4:0;
 b.position.y=damp(b.position.y,baseY+fly,6,dt);
 if(horizDistVec3(player.position,arena)>43){
   const home=normalizeVec3(subVec3(arena,b.position));move(b.position.x+home.x*8*dt,b.position.z+home.z*8*dt);return;
 }
 const orbit=b.kind==='vulture'?6:b.kind==='shocker'?3.5:b.kind==='doom'?3:0;
 const pull=hDist>(orbit?12:5.5)?8:hDist<5&&orbit?-3:0;
 move(b.position.x+(dir.x*pull-dir.z*orbit)*dt,b.position.z+(dir.z*pull+dir.x*orbit)*dt);
 if(b.attackCooldown>0)return;
 const index=b.attackIndex??0,pattern=bossPattern(b.kind,b.phase,index);
 b.attackIndex=index+1;b.action=pattern.action;b.actionTimer=0;b.actionDuration=pattern.duration;
 b.telegraphType=pattern.telegraph;b.telegraphProgress=.03;b.telegraphRadius=pattern.radius;
 if(pattern.action==='leap_slam')b.telegraphGroundY=ground(player.position.x,player.position.z);
 b.targetPos=pattern.action==='leap_slam'?safeTarget(player.position):{...player.position};
 b.attackOrigin={...b.position};b.attackLabel=pattern.label;b.attackDamage=pattern.damage;b.attackRecovery=pattern.recovery;b.attackHits=0;b.recoveryExposed=false;
}
function dotVec3Compat(a:Vec3,b:Vec3){return a.x*b.x+a.y*b.y+a.z*b.z;}

function updateSpiderSense(player: PlayerState, world: WorldCombatState): void {
  let active = false;
  let maxIntensity = 0;
  let source: Vec3 | null = null;

  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.hp > 0 && e.hasAttackToken && e.aiState === 'windup' && e.telegraphProgress > 0.1 && distVec3(e.position,player.position)<44) {
      active = true;
      if (e.telegraphProgress > maxIntensity) {
        maxIntensity = e.telegraphProgress;
        source = e.position;
      }
    }
  }

  if (world.boss.active && world.boss.telegraphType !== 'none' && world.boss.telegraphProgress > 0.1) {
    active = true;
    maxIntensity = Math.max(maxIntensity, world.boss.telegraphProgress);
    source = world.boss.position;
  }

  for (let i = 0; i < world.projectiles.length; i++) {
    const p = world.projectiles[i];
    if (p.fromEnemy && distVec3(p.position, player.position) < 12) {
      active = true;
      maxIntensity = Math.max(maxIntensity, 0.9);
      source = p.position;
    }
  }

  player.spiderSenseActive = active;
  player.spiderSenseIntensity = maxIntensity;
  player.spiderSenseSource = source;
}
