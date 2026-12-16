import { readFileSync } from 'node:fs';
import {createInteriorLayout} from './interiorLayout';
import { streetSegments,streetPoint } from './streetSegments';
import { planStreetPatrol,advanceStreetProgress,PATROL_VARIANT_COUNT } from './streetPatrol';
import { createTerrainSampler,createLandSampler,type TerrainGrid,type LandOutline } from './manhattanTerrain';
import { footprintContains, nearestFootprintEdge, rayFootprint } from './buildingFootprints';
import { getSupportHeightAt, raycastCity,refreshBuildingIndex } from './cityData';
import { buildingsForTile, zipPointsForBuildings, tilesAround, MANHATTAN_SPAWN, createManhattanPreviewLayout, type TileIndex } from './manhattanData';
import { decodeTileBinary } from './vendor/nycroam/tileBinary';
import test from 'node:test';
import {bossPattern,bossAttackCrossed,bossRecoveryDamage} from './bossPatterns';
import { CAMPAIGN_OPERATIONS,createCampaignProgress,chooseCampaignSite,chooseEvacuationExit,advanceEscort,SIGNAL_LIMIT,stepCampaignOperations,campaignGroundPoint,operationCompletion,campaignPuzzleOrder,beginFinaleRelay,PUZZLE_ORDER,guardSeesPlayer,canSilentTakedown,planPursuit,advancePursuit } from './campaignOperations';
import { normalizeCampaignCheckpoint } from './storage';
import {SIDE_ACTIVITIES,NARRATIVE_SIDE_MISSIONS,CITY_ACTIVITIES,canStartSideActivity,resolveInteriorActivity,startSideActivity,tickSideActivity,sideSafePoint,sideMedal,recordSideResult,normalizeSideRecords,sideDistrict} from './sideActivities';
import {appendRadioLine,bossPhaseLine,chapterBridgeLine,isBossEncounterLine,radioLineDuration,EPILOGUE_DURATION,epilogueLineAt} from './storyRadio';
import {chooseMusicCue,musicVolume,combatMusicUntil,moveVolume,stabilizeMusicCue,type MusicContext} from './musicDirector';
import assert from 'node:assert/strict';
import { generateCityLayout } from './cityData';
import { createInitialPlayerState, stepPlayerPhysics } from './physics';
import {
  applyProgressionToWorld,
  createInitialCombatWorld,
  createBossState,
  createEnemy,
  grantXp,
  jumpToStoryChapter,
  stepCombatAndAI,
  sweptHitTime,
} from './combat';
import type { CombatEvent, InputState } from './types';

function makeInput(overrides: Partial<InputState> = {}): InputState {
  return {
    moveX: 0,
    moveZ: 0,
    cameraYaw: 0,
    cameraPitch: 0,
    jumpHeld: false,
    jumpPressed: false,
    sprintHeld: false,
    swingHeld: false,
    swingPressed: false,
    attackPressed: false,
    attackHeld: false,
    webZipPressed: false,
    webAttackPressed: false,
    finisherPressed: false,
    diveHeld: false,
    dodgePressed: false,
    trickPressed: false,
    ...overrides,
  };
}

test('melee combos, web immobilization, and enemy KO work reliably', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const firstEnemy = world.enemies[0];
  const player = createInitialPlayerState(
    { x: firstEnemy.position.x, y: firstEnemy.position.y, z: firstEnemy.position.z + 2.0 },
    0
  );
  const events: CombatEvent[] = [];

  // Fire web shot at enemy
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  for (let i = 0; i < 15; i++) {
    stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
  }
  assert.equal(firstEnemy.aiState, 'webbed', 'Web shot should immobilize standard thug');

  // Execute melee attacks until KO
  for (let swing = 0; swing < 6; swing++) {
    player.attackBufferTimer = 0.14;
    for (let f = 0; f < 22; f++) {
      stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
    }
  }

  assert.equal(firstEnemy.aiState, 'ko', 'Enemy should reach KO state after melee combo');
  assert.ok(world.maxCombo > 0, 'Combo counter should increment on hits');
  assert.ok(world.score > 0, 'Score should increase on combat hits and KO');
});

test('all 5 enemy archetypes exist and obey attack token concurrency cap', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const archetypes = new Set(world.enemies.map((e) => e.archetype));
  assert.equal(archetypes.has('thug'), true);
  assert.equal(archetypes.has('marksman'), true);
  assert.equal(archetypes.has('brute'), true);
  assert.equal(archetypes.has('acrobat'), true);
  assert.equal(archetypes.has('enforcer'), true);

  // Place player in the middle of Crime 1 and simulate 2 seconds
  const c1 = world.crimes[0].location;
  const player = createInitialPlayerState({ x: c1.x, y: 0, z: c1.z }, 0);
  const events: CombatEvent[] = [];
  for (let i = 0; i < 120; i++) {
    stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
    const activeTokens = world.enemies.filter((e) => e.hasAttackToken).length;
    assert.ok(activeTokens <= 3, `Attack token cap exceeded: ${activeTokens}`);
  }
});

test('perfect dodge triggers during spider-sense danger window', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState({ x: 0, y: 0, z: 0 }, 0);
  const events: CombatEvent[] = [];

  player.spiderSenseActive = true;
  player.spiderSenseIntensity = 0.8;

  stepPlayerPhysics(player, makeInput({ dodgePressed: true, moveZ: 1 }), city, 1 / 60, events);
  assert.ok(player.perfectDodgeTimer > 1.0, 'Perfect dodge window should activate');
  assert.ok(
    events.some((ev) => ev.type === 'perfect_dodge'),
    'Should emit perfect_dodge event'
  );
});

test('all 6 Spider-Gadgets, Suit Powers, and Skill Tree work as expected', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const c1 = world.crimes[0].location;
  const player = createInitialPlayerState({ x: c1.x, y: 0, z: c1.z + 5 }, 0);
  const events: CombatEvent[] = [];

  // Apply Skill Tree upgrades (Titanium Weave + Expanded Cells)
  applyProgressionToWorld(world, player, {
    xp: 500,
    skillPoints: 1,
    unlockedSkills: ['titanium_weave', 'expanded_cells'],
    activeSuit: 'advanced_scarlet',
  });
  assert.equal(player.maxHp, 140, 'Titanium Weave should raise max HP to 140');
  assert.equal(world.gadgets.web_bomb.maxAmmo, 5, 'Expanded Cells should add +2 gadget ammo');

  // 1) Web Bomb AoE snare
  world.activeGadget = 'web_bomb';
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  for (let i = 0; i < 35; i++) {
    stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
  }
  assert.ok(
    events.some((e) => e.type === 'web_bomb_detonate'),
    'Web Bomb should detonate on impact or flight completion'
  );

  // 2) Electric Web shatters Enforcer shield
  const enforcer = world.enemies.find((e) => e.archetype === 'enforcer');
  assert.ok(enforcer, 'Campaign must include a Shield Enforcer');
  player.position = { x: enforcer.position.x, y: enforcer.position.y, z: enforcer.position.z + 3 };
  world.activeGadget = 'electric_web';
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  for (let i = 0; i < 20; i++) {
    stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
  }
  assert.equal(enforcer.shieldActive, false, 'Electric Web must shatter Enforcer energy shield');

  // 3) Concussive Blast kinetic knockback
  world.activeGadget = 'concussive_blast';
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  assert.ok(
    events.some((e) => e.type === 'concussive_blast'),
    'Concussive Blast should trigger shockwave event'
  );

  // 4) Spider-Drone deployment & firing
  world.activeGadget = 'spider_drone';
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  assert.equal(world.drones.length, 1, 'Spider-Drone gadget should spawn an autonomous drone');
  for (let i = 0; i < 40; i++) {
    stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
  }
  assert.ok(
    events.some((e) => e.type === 'drone_deploy'),
    'Should emit drone_deploy event'
  );

  // 5) Suit Power [V] Web Blossom
  world.suitPowerCharge = 100;
  stepCombatAndAI(player, world, makeInput({ suitPowerPressed: true }), city, 1 / 60, events);
  assert.equal(world.suitPowerCharge, 0, 'Suit Power should consume 100% charge');
  assert.ok(
    events.some((e) => e.type === 'suit_power'),
    'Suit Power should emit suit_power event'
  );
});

test('Chapter 3 Boss Rhino runs 2 phases and unlocks Chapter 4 on defeat', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState(city.spawnPos, 0);
  const events: CombatEvent[] = [];

  jumpToStoryChapter(world, player, city, 3);
  assert.equal(world.boss.active, true);
  assert.equal(world.boss.kind, 'rhino');
  assert.equal(world.boss.armorShield, 100, 'Rhino must start with 100 Mech Armor Shield');
  assert.equal(world.mission.chapter, 3);

  const phasesSeen = new Set<number>([world.boss.phase]);
  let armorBroken = false;
  let guard = 0;
  while (!world.voltDefeated && guard < 1500) {
    guard++;
    player.hp = player.maxHp;
    player.position.x = world.boss.position.x;
    player.position.z = world.boss.position.z + 2.1;
    player.position.y = 0;
    player.attackBufferTimer = 0.14;
    stepCombatAndAI(
      player,
      world,
      makeInput({ finisherPressed: world.boss.finisherReady }),
      city,
      1 / 30,
      events
    );
    if (world.boss.kind === 'rhino') {
      phasesSeen.add(world.boss.phase);
      if (Number(world.boss.armorShield) === 0) armorBroken = true;
    }
  }

  assert.equal(armorBroken, true, 'Rhino armor shield must shatter under combat attacks');
  assert.equal(phasesSeen.has(1), true, 'Rhino must run Phase 1');
  assert.equal(phasesSeen.has(2), true, 'Rhino must transition to Phase 2');
  assert.equal(world.voltDefeated, true, 'Defeating Rhino must mark sub-boss defeated');
  assert.equal(world.mission.chapter, 4, 'Defeating Rhino must advance to Chapter 4');
});

test('3-phase Venom fight progresses through all phases and unlocks Hulk', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState(
    { x: city.bossArenaCenter.x, y: 0, z: city.bossArenaCenter.z + 4 },
    0
  );
  const events: CombatEvent[] = [];

  // Reaching Harbor Plaza after the preceding chapters activates Venom Phase 1.
  world.mission.chapter = 5;
  world.mission.stage = 'boss_approach';
  stepCombatAndAI(player, world, makeInput(), city, 1 / 60, events);
  assert.equal(world.boss.active, true, 'Venom should activate at Harbor Plaza');
  assert.equal(world.boss.kind, 'venom');
  assert.equal(world.boss.phase, 1);
  assert.equal(world.boss.armorShield, 120, 'Venom must start with 120 Symbiote Shield');

  const phasesSeen = new Set<number>([world.boss.phase]);
  let swarmSpawned = false;
  let guard = 0;
  while (world.boss.kind === 'venom' && world.boss.hp > 0 && guard < 1800) {
    guard++;
    player.hp = 100;
    player.position.x = world.boss.position.x;
    player.position.z = world.boss.position.z + 2.2;
    player.position.y = 0;
    player.attackBufferTimer = 0.14;
    const useFinisher = world.boss.finisherReady;
    stepCombatAndAI(
      player,
      world,
      makeInput({ finisherPressed: useFinisher }),
      city,
      1 / 30,
      events
    );
    phasesSeen.add(world.boss.phase);
    if (world.enemies.some((e) => e.crimeId === 'venom_swarm')) {
      swarmSpawned = true;
    }
  }

  assert.equal(swarmSpawned, true, 'Venom Phase 2 must summon Symbiote Swarm minions');
  assert.equal(phasesSeen.has(1), true, 'Venom must run Phase 1');
  assert.equal(phasesSeen.has(2), true, 'Venom must transition to Phase 2');
  assert.equal(phasesSeen.has(3), true, 'Venom must transition to Phase 3');
  assert.equal(world.boss.kind, 'hulk', 'Venom defeat unlocks Hulk');
  assert.equal(world.outcome, 'none', 'Campaign continues to chapter six');
  assert.equal(world.mission.chapter, 6);
});

test('Playable Hulk and Hulkbuster combat abilities trigger unique hero events and damage', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const firstEnemy = world.enemies[0];
  const player = createInitialPlayerState(
    { x: firstEnemy.position.x, y: 0, z: firstEnemy.position.z + 3.0 },
    0
  );
  const events: CombatEvent[] = [];

  // 1) Hulk Thunderclap [Q] & Gamma Rage Roar [V]
  player.activeHero = 'hulk';
  const hpBeforeClap = firstEnemy.hp;
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  assert.ok(events.some((e) => e.type === 'hulk_clap'), 'Hulk [Q] should trigger Thunderclap');
  assert.ok(firstEnemy.hp < hpBeforeClap, 'Thunderclap should damage nearby enemies');

  world.suitPowerCharge = 100;
  stepCombatAndAI(player, world, makeInput({ suitPowerPressed: true }), city, 1 / 60, events);
  assert.ok(events.some((e) => e.type === 'hulk_roar'), 'Hulk [V] should trigger Gamma Rage Roar');
  assert.equal(world.suitPowerCharge, 0, 'Gamma Rage Roar should spend 100% power charge');

  // 2) Hulkbuster Palm Repulsor Blast [Q] & Chest Unibeam Overdrive [V]
  player.activeHero = 'hulkbuster';
  player.heroSpecialCooldown = 0;
  stepCombatAndAI(player, world, makeInput({ webAttackPressed: true }), city, 1 / 60, events);
  assert.ok(
    events.some((e) => e.type === 'repulsor_blast'),
    'Hulkbuster [Q] should fire Palm Repulsor Blast'
  );

  const repulsorCountBefore = events.filter((e) => e.type === 'repulsor_blast').length;
  world.suitPowerCharge = 100;
  stepCombatAndAI(player, world, makeInput({ suitPowerPressed: true }), city, 1 / 60, events);
  const repulsorCountAfter = events.filter((e) => e.type === 'repulsor_blast').length;
  assert.ok(
    repulsorCountAfter > repulsorCountBefore,
    'Hulkbuster [V] should fire Chest Unibeam Overdrive'
  );
  assert.equal(world.suitPowerCharge, 0, 'Unibeam Overdrive should spend 100% power charge');
});

test('Chapter 6 Hulk unlocks Dr. Doom, who runs 3 phases with Latverian Arcane Shield and Doombot Legion', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState(city.spawnPos, 0);
  player.activeHero = 'hulkbuster';
  const events: CombatEvent[] = [];

  jumpToStoryChapter(world, player, city, 6);
  assert.equal(world.boss.active, true, 'Hulk opens Chapter 6');
  assert.equal(world.boss.kind, 'hulk');
  assert.equal(world.boss.maxPhases, 2);
  assert.equal(world.boss.armorShield, 0);
  const gammaPhases = new Set<number>([world.boss.phase]);
  let gammaGuard = 0;
  while (String(world.boss.kind) === 'hulk' && gammaGuard++ < 2200) {
    player.hp = player.maxHp;
    player.position.x = world.boss.position.x;
    player.position.z = world.boss.position.z + 2.4;
    player.position.y = world.boss.position.y;
    player.attackBufferTimer = 0.14;
    stepCombatAndAI(player, world, makeInput({ finisherPressed: world.boss.finisherReady }), city, 1 / 30, events);
    if (String(world.boss.kind) === 'hulk') gammaPhases.add(world.boss.phase);
  }
  assert.ok(gammaPhases.has(2), 'Hulk must enter Gamma Fury');
  assert.equal(world.outcome, 'none', 'Hulk defeat is not the campaign ending');
  assert.equal(world.boss.active, true, 'Dr. Doom should activate after Hulk');
  assert.equal(world.boss.kind, 'doom');
  assert.equal(world.boss.armorShield, 140, 'Dr. Doom must start with 140 Latverian Arcane Shield');
  assert.equal(world.mission.chapter, 6);

  const phasesSeen = new Set<number>([world.boss.phase]);
  let shieldBroken = false;
  let doombotsSpawned = false;
  let guard = 0;
  while (world.boss.hp > 0 && guard < 2200) {
    guard++;
    player.hp = player.maxHp;
    player.position.x = world.boss.position.x;
    player.position.z = world.boss.position.z + 2.4;
    player.position.y = world.boss.position.y;
    player.attackBufferTimer = 0.14;
    stepCombatAndAI(
      player,
      world,
      makeInput({ finisherPressed: world.boss.finisherReady }),
      city,
      1 / 30,
      events
    );
    phasesSeen.add(world.boss.phase);
    if (Number(world.boss.armorShield) === 0) shieldBroken = true;
    if (world.enemies.some((e) => e.crimeId === 'doom_legion')) {
      doombotsSpawned = true;
    }
  }

  assert.equal(shieldBroken, true, 'Latverian Arcane Shield must shatter under combat');
  assert.equal(doombotsSpawned, true, 'Dr. Doom Phase 2 must summon Doombot Legion');
  assert.equal(phasesSeen.has(1), true, 'Dr. Doom must run Phase 1');
  assert.equal(phasesSeen.has(2), true, 'Dr. Doom must transition to Phase 2');
  assert.equal(phasesSeen.has(3), true, 'Dr. Doom must transition to Phase 3');
  assert.equal(world.boss.action, 'defeated', 'Dr. Doom should be defeatable');
  assert.equal(world.outcome, 'victory', 'Defeating Dr. Doom must trigger victory');
});



test('Harbor Plaza cannot skip the earlier campaign chapters', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState(city.bossArenaCenter, 0);
  stepCombatAndAI(player, world, makeInput(), city, 1 / 60, []);
  assert.equal(world.boss.active, false);
  assert.equal(world.mission.chapter, 1);
});

test('Free Swing has repeatable crimes with bounded actor counts and no bosses', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'freeswing');
  const player = createInitialPlayerState({ x: 100000, y: 0, z: 100000 }, 0);
  const count = world.enemies.length;
  assert.ok(count > 0);
  const oldIds = new Set(world.enemies.map(e => e.id));
  for (const e of world.enemies) { e.hp = 0; e.aiState = 'ko'; }
  stepCombatAndAI(player, world, makeInput(), city, 1 / 60, []);
  assert.equal(world.patrolCycle, 1);
  assert.equal(world.mission.crimesCleared, 3);
  assert.equal(world.enemies.length, count);
  assert.ok(world.enemies.every(e => !oldIds.has(e.id) && e.hp > 0));
  assert.equal(world.boss.active, false);
  assert.ok(world.mission.waypoint);
});

test('Chapter redeploy resets completed encounters without losing XP', () => {
  const city = generateCityLayout();
  const world = createInitialCombatWorld(city, 'campaign');
  const player = createInitialPlayerState(city.spawnPos, 0);
  world.xp = 1234;
  world.crimes[0].completed = true;
  world.enemies[0].hp = 0;
  world.enemies[0].aiState = 'ko';
  world.voltDefeated = true;
  jumpToStoryChapter(world, player, city, 1);
  assert.equal(world.crimes[0].completed, false);
  assert.ok(world.enemies[0].hp > 0);
  assert.equal(world.voltDefeated, false);
  assert.equal(world.xp, 1234);
});


test('Imported Midtown region binaries contain all 64 indexed tiles and valid colliders', () => {
  const dir=new URL('../../public/manhattan/',import.meta.url);
  const index=JSON.parse(readFileSync(new URL('index.json',dir),'utf8')) as TileIndex;
  assert.equal(index.tileSize,256);
  assert.equal(index.tiles.length,64);
  const seen=new Set<string>();
  let buildings=0,roads=0,anchors=0;
  for(const region of Object.values(index.regions)){
    const buffer=readFileSync(new URL(region.f,dir));
    for(const [key,[offset,length]] of Object.entries(region.t)){
      assert.ok(offset>=0&&offset+length<=buffer.length);
      const tile=decodeTileBinary(Uint8Array.from(buffer.subarray(offset,offset+length)).buffer);
      assert.equal(key,`${tile.x}_${tile.z}`);
      assert.ok(!seen.has(key));seen.add(key);
      const colliders=buildingsForTile(tile);
      buildings+=colliders.length;roads+=tile.roads?.length??0;
      const zips=zipPointsForBuildings(colliders);anchors+=zips.length;
      for(const b of colliders){
        assert.ok(b.maxY>b.minY&&b.maxX>b.minX&&b.maxZ>b.minZ);
        if(b.minY<2)assert.ok(!(MANHATTAN_SPAWN.x>b.minX-1&&MANHATTAN_SPAWN.x<b.maxX+1&&MANHATTAN_SPAWN.z>b.minZ-1&&MANHATTAN_SPAWN.z<b.maxZ+1),'Midtown spawn must not intersect a building');
      }
      for(const p of zips)assert.ok(Number.isFinite(p.position.y));
    }
  }
  assert.equal(seen.size,64);assert.ok(buildings>1000);assert.ok(roads>500);assert.ok(anchors>1000);
  assert.equal(tilesAround(0,0,2).length,25);
  assert.equal(tilesAround(-1020,-1020,2).length,9);
  assert.equal(createManhattanPreviewLayout().buildings.length,0);
});


test('Polygon footprints preserve courtyard voids and real wall and roof ray hits', () => {
  const b=buildingsForTile({v:3,x:0,z:0,buildings:[{h:30,p:[[0,0,100,0,100,100,0,100],[30,30,70,30,70,70,30,70]]}]})[0];
  assert.ok(b.footprint);
  assert.equal(footprintContains(1,1,b.footprint),true);
  assert.equal(footprintContains(5,5,b.footprint),false);
  assert.equal(getSupportHeightAt(5,5,30,.1,[b]),0);
  assert.equal(getSupportHeightAt(1,1,30,.1,[b]),30);
  assert.equal(raycastCity({x:5,y:40,z:5},{x:0,y:-1,z:0},[b],50),null);
  const hit=rayFootprint({x:5,y:5,z:5},{x:1,y:0,z:0},b,20);
  assert.ok(hit);assert.ok(Math.abs(hit.distance-2)<.001);
  assert.ok(hit.normal.x<-.9);
  assert.ok(nearestFootprintEdge(2,5,b.footprint).inside);
  assert.ok(zipPointsForBuildings([b]).every(p=>footprintContains(p.position.x,p.position.z,b.footprint!)));
});

test('Pinned full city manifest covers all 3237 indexed source tiles',()=>{
  const idx=JSON.parse(readFileSync(new URL('../../manhattan-full-index.json',import.meta.url),'utf8')) as TileIndex;
  const manifest=JSON.parse(readFileSync(new URL('../../manhattan-source-manifest.json',import.meta.url),'utf8'));
  assert.equal(idx.tiles.length,3237);assert.equal(Object.keys(idx.regions).length,259);
  assert.equal(manifest.regions.length,259);
  const files=new Set(manifest.regions.map((r:{file:string})=>r.file));
  const keys=new Set<string>();
  for(const region of Object.values(idx.regions)){
    assert.ok(files.has(region.f));
    for(const key of Object.keys(region.t)){assert.ok(!keys.has(key));keys.add(key);}
  }
  assert.equal(keys.size,3237);
});


test('Source DEM and shoreline match real Midtown spawn and building elevation datum',()=>{
  const dir=new URL('../../public/manhattan/',import.meta.url);
  const grid=JSON.parse(readFileSync(new URL('terrain.json',dir),'utf8')) as TerrainGrid;
  const ground=createTerrainSampler(grid);
  const land=createLandSampler(JSON.parse(readFileSync(new URL('outline.json',dir),'utf8')) as LandOutline);
  assert.equal(grid.nx*grid.nz,149031);
  assert.ok(land(MANHATTAN_SPAWN.x,MANHATTAN_SPAWN.z));
  assert.ok(ground(MANHATTAN_SPAWN.x,MANHATTAN_SPAWN.z)>0);
  assert.ok(!land(-500,6000));
  const b=buildingsForTile({v:3,x:0,z:0,buildings:[{p:[[0,0,100,0,100,100,0,100]],h:30,b:18,m:3}]})[0];
  assert.equal(b.minY,21);assert.equal(b.maxY,48);
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>12;
  const player=createInitialPlayerState({x:233,y:0,z:140},0);
  stepPlayerPhysics(player,makeInput(),city,1/60,[]);
  assert.equal(player.groundY,12);assert.equal(player.position.y,12);
});


test('NYC campaign uses surveyed sites and DEM-adjusted ground encounters',()=>{
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>12;
  const world=createInitialCombatWorld(city,'campaign');
  assert.equal(world.crimes.length,3);
  assert.equal(world.enemies.filter(e=>e.crimeId!=='crime_rooftop').every(e=>e.position.y===12),true);
  assert.equal(world.enemies.filter(e=>e.crimeId==='crime_rooftop').every(e=>e.position.y===city.crimeLocations.rooftopRaid.y),true);
  const player=createInitialPlayerState(city.spawnPos,0);
  const dest=jumpToStoryChapter(world,player,city,6);
  assert.equal(dest.y,12.4);assert.equal(world.boss.kind,'hulk');assert.equal(world.boss.position.y,12);
});


test('Geographic patrols reuse surveyed encounter sites and never activate story bosses',()=>{
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>12;
  const world=createInitialCombatWorld(city,'freeswing');
  const player=createInitialPlayerState(city.spawnPos,0);
  assert.equal(world.crimes.length,3);assert.equal(world.enemies.length,14);
  stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(world.boss.active,false);assert.ok(world.mission.waypoint);
});


test('Street population uses actual tile road coordinates, excludes bridges and splits long lanes',()=>{
 const segs=streetSegments({v:3,x:1,z:-1,roads:[{c:'primary',p:[0,0,2000,0],w:120},{c:'footway',p:[0,0,400,0]},{c:'primary',b:1,p:[0,0,400,0]}]});
 assert.equal(segs.length,3);assert.equal(segs[0].ax,256);assert.equal(segs[0].az,-256);assert.equal(segs[0].width,12);
 const p=streetPoint(segs[0],.5,3);assert.ok(p.x>256);assert.equal(p.z,-253);
 assert.ok(segs.every(s=>s.length<=80));
});


test('phase 5: 40 authored objectives across eight chapters with seven gameplay types',()=>{
  const all=Object.values(CAMPAIGN_OPERATIONS).flat();
  assert.equal(all.length,40);
  assert.equal(new Set(all.map(o=>o.title)).size,40);
  assert.ok(Object.values(CAMPAIGN_OPERATIONS).every(ops=>ops.length===5));
  assert.equal(new Set(all.map(o=>o.kind)).size,7);
  assert.ok(all.filter(o=>o.kind==='combat').every(o=>o.waves!.length>=2));
});

test('phase 5: investigation advances only when player reaches the safe site and completes scan',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
  world.enemies=[];world.campaignProgress=createCampaignProgress();
  const events:CombatEvent[]=[];
  stepCombatAndAI(player,world,makeInput(),city,1/60,events);
  const p=world.campaignProgress;assert.ok(p.site);assert.equal(p.index,0);
  player.position={...p.site};
  for(let i=0;i<190;i++)stepCombatAndAI(player,world,makeInput(),city,1/60,events);
  assert.equal(p.index,0,'standing near evidence alone does not scan');
  for(let i=0;i<190;i++)stepCombatAndAI(player,world,makeInput({scanHeld:true}),city,1/60,events);
  assert.equal(p.index,1);assert.equal(p.completed,1);assert.ok(world.xp>=120);
  assert.equal(world.mission.chapter,1);
});

test('phase 5: operation points reject water and invalid placement',()=>{
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>10;city.landAt=()=>false;
  assert.equal(chooseCampaignSite(city,{x:0,y:10,z:0},1,[]),null);
  city.landAt=()=>true;const p=chooseCampaignSite(city,{x:0,y:10,z:0},1,[]);
  assert.ok(p);assert.equal(p.y,10);
});


test('phase 5: checkpoint validation protects old and malformed saves',()=>{
 assert.equal(normalizeCampaignCheckpoint({chapter:9,index:0}),null);
 assert.equal(normalizeCampaignCheckpoint({chapter:3,index:6}),null);
 assert.equal(normalizeCampaignCheckpoint({chapter:1,index:1.2}),null);
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:4,index:2}),{chapter:4,index:2});
 assert.equal(createCampaignProgress(4,2).completed,17);
 assert.equal(createCampaignProgress(6,5).finished,true);
});

test('phase 5: wave objectives cannot complete until every reinforcement wave is defeated',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 w.enemies=[];w.campaignProgress=createCampaignProgress(1,1);
 const events:CombatEvent[]=[];
 stepCombatAndAI(p,w,makeInput(),city,1/60,events);
 const progress=w.campaignProgress;assert.ok(progress.site);p.position={...progress.site};
 stepCombatAndAI(p,w,makeInput(),city,1/60,events);
 const alive=()=>w.enemies.filter(e=>e.crimeId.startsWith('operation_')&&e.hp>0);
 assert.equal(alive().length,3);
 for(const e of alive()){e.hp=0;e.aiState='ko';}
 stepCombatAndAI(p,w,makeInput(),city,1/60,events);
 assert.equal(progress.wave,1);assert.equal(progress.index,1);assert.equal(alive().length,3);
 for(const e of alive()){e.hp=0;e.aiState='ko';}
 stepCombatAndAI(p,w,makeInput(),city,1/60,events);
 assert.equal(progress.index,2);
});


test('phase 5: an active boss is held during preparatory operations and cannot start from a distant district',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,6);w.enemies=[];w.campaignProgress=createCampaignProgress(6,4);
 const boss=w.boss;
 stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
 const cp=w.campaignProgress;assert.equal(w.boss.active,false);assert.equal(cp.heldBoss,boss);
 assert.ok(cp.site);p.position={...cp.site};
 stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
 for(const e of w.enemies){e.hp=0;e.aiState='ko';}
 for(let i=0;i<900&&!cp.finished;i++){p.position={...simulationOperationTarget(w,cp,cp.site??p.position)};p.velocity={x:0,y:0,z:0};stepCombatAndAI(p,w,makeInput({scanHeld:true}),city,1/60,[]);}
 assert.equal(cp.finished,true);
 p.position={x:boss.position.x+100,y:boss.position.y,z:boss.position.z};
 stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
 assert.equal(w.boss.active,false);
 p.position={x:boss.position.x+12,y:boss.position.y,z:boss.position.z};
 const events:CombatEvent[]=[];stepCombatAndAI(p,w,makeInput(),city,1/60,events);
 assert.equal(w.boss.active,true);assert.ok(events.some(e=>e.type==='boss_intro'));
});


test('phase 4: every boss has deterministic phase-specific attacks and readable recovery',()=>{
  assert.equal(bossPattern('hulk',2,0).label,'GAMMA THUNDERCLAP');
  assert.equal(bossPattern('rhino',1,0).action,'overdrive_charge');
  assert.equal(bossPattern('vulture',2,0).action,'volt_storm');
  assert.notEqual(bossPattern('doom',1,0).label,bossPattern('doom',3,0).label);
  assert.equal(bossPattern('venom',3,0).label,'SYMBIOTE LUNGE');
  assert.ok(bossRecoveryDamage('hulk',true,true)>bossRecoveryDamage('hulk',false,true));
  assert.equal(bossAttackCrossed(.61,.63,.62),true);
  assert.equal(bossAttackCrossed(.63,.7,.62),false);
});

test('phase 4: Hulk thunderclap impacts exactly once and opens a counter window',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign');
  const player=createInitialPlayerState({x:0,y:0,z:0},0);world.enemies=[];
  jumpToStoryChapter(world,player,city,6);world.enemies=[];
  const b=world.boss; b.position={x:0,y:0,z:0};b.arenaCenter={...b.position};
  player.position={x:0,y:0,z:5};
  Object.assign(b,{action:'hover_barrage',phase:2,actionTimer:0,actionDuration:1.4,telegraphType:'ring',telegraphRadius:15,attackDamage:25,attackRecovery:1.7});
  const events:CombatEvent[]=[];
  for(let i=0;i<90;i++){player.invulnTimer=0;stepCombatAndAI(player,world,makeInput(),city,1/60,events);}
  assert.equal(events.filter(e=>e.type==='hulk_clap').length,1);assert.equal(events.find(e=>e.type==='hulk_clap')?.radius,15);assert.equal(events.filter(e=>e.type==='hulk_smash').length,0);
  assert.equal(b.action,'staggered');assert.equal(b.telegraphType,'none');
  assert.ok(player.hp<player.maxHp);
});

test('phase 4: Rhino collides with architecture and loses armor instead of crossing the wall',()=>{
  const city=generateCityLayout();
  city.buildings=[{...city.buildings[0],footprint:undefined,minX:-3,maxX:3,minY:0,maxY:15,minZ:-5,maxZ:-4,x:0,z:-4.5,width:6,depth:1,height:15}];
  const world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState({x:0,y:0,z:-10},0);
  jumpToStoryChapter(world,player,city,3);world.enemies=[];player.position={x:0,y:0,z:-10};
  const b=world.boss;b.position={x:0,y:0,z:0};b.arenaCenter={...b.position};b.yaw=0;
  Object.assign(b,{action:'overdrive_charge',actionTimer:.7,actionDuration:1.65,telegraphType:'charge',attackRecovery:1.5});
  for(let i=0;i<30&&b.action==='overdrive_charge';i++)stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(b.action,'staggered');assert.ok(b.position.z>-4);assert.equal(b.armorShield,45);
});


test('phase 4: suit powers cannot interrupt a boss phase transition',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState({x:0,y:0,z:0},0);
  jumpToStoryChapter(world,player,city,6);world.enemies=[];
  const b=world.boss;b.position={x:0,y:0,z:0};player.position={x:0,y:0,z:4};
  Object.assign(b,{action:'phase_transition',actionTimer:0,actionDuration:1.4,phase:2});
  world.suitPowerCharge=100;
  player.activeHero='hulk';
  const hp=b.hp;
  stepCombatAndAI(player,world,makeInput({suitPowerPressed:true}),city,1/60,[]);
  assert.equal(b.hp,hp);assert.equal(b.action,'phase_transition');
});

test('phase 4: airborne Hulkbuster avoids ground shockwaves',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState({x:0,y:0,z:0},0);
  jumpToStoryChapter(world,player,city,6);world.enemies=[];
  const b=world.boss;b.position={x:0,y:0,z:0};b.arenaCenter={...b.position};player.position={x:0,y:8,z:4};player.activeHero='hulkbuster';
  Object.assign(b,{action:'hover_barrage',phase:2,actionTimer:.85,actionDuration:1.4,telegraphType:'ring',telegraphRadius:15,attackDamage:25});
  const hp=player.hp;
  stepCombatAndAI(player,world,makeInput(),city,.05,[]);
  assert.equal(player.hp,hp);
});


test('phase 3: street encounter planner uses safe, elevated and distinct road sites',()=>{
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>14;city.landAt=()=>true;
  city.activeStreets=[{id:'a',ax:80,az:-20,bx:80,bz:20,width:10,length:40,dx:0,dz:1},{id:'b',ax:-80,az:-20,bx:-80,bz:20,width:10,length:40,dx:0,dz:1}];
  const origin={x:0,y:14,z:0};
  const first=planStreetPatrol(city,origin,0,[]);assert.ok(first);
  const second=planStreetPatrol(city,origin,1,[first.crime.location]);assert.ok(second);
  assert.notEqual(first.crime.location.x,second.crime.location.x);
  assert.equal(first.spawns.length,first.crime.totalEnemies);
  assert.ok(first.spawns.every(e=>e.position.y===14));
  assert.equal(PATROL_VARIANT_COUNT,12);
  city.landAt=()=>false;assert.equal(planStreetPatrol(city,origin,0,[]),null);
});

test('phase 3: ambient routes move at bounded speed and reverse at endpoints',()=>{
  let t=.5,dir=1;
  for(let i=0;i<500;i++){const next=advanceStreetProgress(t,dir,5,30,1/60);assert.ok(Math.abs(next.t-t)<=5/30/60+.00001);t=next.t;dir=next.direction;assert.ok(t>=.15&&t<=.85);}
  assert.notEqual(t,.5);
});

test('phase 3: free patrol generates local alerts and preserves campaign isolation',()=>{
  const city=createManhattanPreviewLayout();city.groundHeightAt=()=>0;city.landAt=()=>true;
  city.activeStreets=Array.from({length:6},(_,i)=>{const a=i*Math.PI/3,x=Math.cos(a)*120,z=Math.sin(a)*120;return{id:String(i),ax:x-20,az:z,bx:x+20,bz:z,width:12,length:40,dx:1,dz:0};});
  const p=createInitialPlayerState({x:0,y:0,z:0},0),w=createInitialCombatWorld(city,'freeswing');
  stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
  assert.ok(w.streetPatrol);assert.equal(w.crimes.length,3);assert.ok(w.enemies.length<=15);
  const cleared=w.crimes[0];for(const e of w.enemies)if(e.crimeId===cleared.id){e.hp=0;e.aiState='ko';}
  stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
  assert.equal(w.mission.crimesCleared,1);assert.equal(w.boss.active,false);
  w.elapsedSec+=3;stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
  assert.ok(!w.crimes.some(c=>c.id===cleared.id));assert.equal(w.crimes.length,3);
  assert.equal(w.mission.crimesCleared,1);
  assert.ok(w.enemies.length<=15);
  const campaign=createInitialCombatWorld(city,'campaign');
  stepCombatAndAI(p,campaign,makeInput(),city,1/60,[]);
  assert.equal(campaign.streetPatrol,undefined);
  assert.equal(campaign.crimes[0].id,'crime_heist');
});


test('phase 2: swept collisions catch fast shots and miss parallel paths',()=>{
  assert.equal(sweptHitTime({x:0,y:0,z:0},{x:10,y:0,z:0},{x:5,y:0,z:0},1),0.4);
  assert.equal(sweptHitTime({x:0,y:2,z:0},{x:10,y:2,z:0},{x:5,y:0,z:0},1),null);
  assert.equal(sweptHitTime({x:5,y:0,z:0},{x:5,y:0,z:0},{x:5,y:0,z:0},1),0);
});

test('phase 2: interrupted and distant enemies release attack tokens',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign');
  const player=createInitialPlayerState({x:0,y:0,z:0},0);
  const blocked=createEnemy('blocked','brute',{x:0,y:0,z:1},'crime_heist');
  blocked.aiState='webbed';blocked.webbedTimer=5;blocked.hasAttackToken=true;
  const distant=createEnemy('distant','marksman',{x:1000,y:0,z:1000},'crime_heist');
  distant.aiState='windup';distant.hasAttackToken=true;
  const dead=createEnemy('dead','thug',{x:0,y:0,z:2},'crime_heist');
  dead.hp=0;dead.aiState='launched';dead.hasAttackToken=true;
  const attacker=createEnemy('attacker','thug',{x:0,y:0,z:-2},'crime_heist');
  attacker.attackCooldown=0;
  world.enemies=[blocked,distant,dead,attacker];
  stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(blocked.hasAttackToken,false);
  assert.equal(distant.hasAttackToken,false);
  assert.equal(dead.aiState,'ko');
  assert.equal(attacker.hasAttackToken,true);
});

test('phase 2: a fast gadget hits the nearest enemy regardless of array order',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign');
  const player=createInitialPlayerState({x:0,y:0,z:0},0);
  const near=createEnemy('near','thug',{x:0,y:0,z:-3},'crime_heist');
  const far=createEnemy('far','thug',{x:0,y:0,z:-7},'crime_heist');
  world.enemies=[far,near];
  world.projectiles=[{id:'fast',fromEnemy:false,type:'drone_bolt',position:{x:0,y:1,z:0},velocity:{x:0,y:0,z:-600},radius:.2,damage:10,life:1}];
  stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(near.hp,near.maxHp-10);
  assert.equal(far.hp,far.maxHp);
  assert.equal(world.projectiles.length,0);
});

test('phase 2: lethal ground slam cannot resurrect a defeated enemy',()=>{
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'campaign');
  const player=createInitialPlayerState({x:0,y:0,z:0},0);
  const enemy=createEnemy('slam','thug',{x:0,y:0,z:-1},'crime_heist');enemy.hp=1;
  const survivor=createEnemy('survivor','thug',{x:0,y:0,z:-30},'crime_heist');
  world.enemies=[enemy,survivor];
  player.grounded=true;
  player.attackState={active:true,type:'ground_slam',timer:0,duration:.52,hitApplied:false,comboStep:0,comboResetTimer:1,targetId:null};
  stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(enemy.hp,0);
  assert.equal(enemy.aiState,'ko');
  assert.equal(world.mission.enemiesDefeated,1);
});

test('phase 2: solid buildings block enemy fire',()=>{
  const city=generateCityLayout();
  city.buildings=[{...city.buildings[0],footprint:undefined,minX:-2,maxX:2,minZ:-3,maxZ:-2,minY:0,maxY:6,x:0,z:-2.5,width:4,depth:1,height:6}];
  const world=createInitialCombatWorld(city,'campaign');
  const player=createInitialPlayerState({x:0,y:0,z:0},0);
  world.projectiles=[{id:'blocked',fromEnemy:true,type:'bullet',position:{x:0,y:1,z:-5},velocity:{x:0,y:0,z:400},radius:.2,damage:25,life:1}];
  const hp=player.hp;
  stepCombatAndAI(player,world,makeInput(),city,1/60,[]);
  assert.equal(player.hp,hp);
  assert.equal(world.projectiles.length,0);
});


test('phase 6: adaptive score chooses authored boss, weather and mission cues',()=>{
 const c:MusicContext={playing:true,boss:null,bossPhase:0,bossMaxPhases:2,cinematic:false,threat:false,weather:'sunset',swinging:true};
 assert.equal(chooseMusicCue(c),'traversal');
 assert.equal(chooseMusicCue({...c,weather:'rain'}),'rain');
 assert.equal(chooseMusicCue({...c,objective:'rescue'}),'rescue');
 assert.equal(chooseMusicCue({...c,threat:true,objective:'recon'}),'combat');
 assert.equal(chooseMusicCue({...c,boss:'hulk',bossPhase:1}),'hulk');
 assert.equal(chooseMusicCue({...c,boss:'hulk',bossPhase:2}),'final');
 assert.equal(chooseMusicCue({...c,boss:'hulk',bossPhase:2,cinematic:true}),'hulk');
 assert.equal(chooseMusicCue({...c,playing:false}),'none');
});

test('phase 6: score ducking and crossfade are bounded and combat has hysteresis',()=>{
 assert.ok(musicVolume('combat',true,false)<musicVolume('combat',false,false));
 assert.equal(combatMusicUntil(10,0,true),16);
 assert.equal(combatMusicUntil(11,16,false),16);
 let v=0;for(let i=0;i<120;i++)v=moveVolume(v,.23,1/60);assert.equal(v,.23);
 for(let i=0;i<120;i++)v=moveVolume(v,0,1/60);assert.equal(v,0);
});

test('phase 6: combat and boss music enter immediately, calm cues do not thrash',()=>{
 assert.equal(stabilizeMusicCue('traversal','sunset',.2),'traversal');
 assert.equal(stabilizeMusicCue('traversal','sunset',3),'sunset');
 assert.equal(stabilizeMusicCue('traversal','hulk',.1),'hulk');
 assert.equal(stabilizeMusicCue('hulk','none',0),'none');
});
test('phase 6: story radio cues are unique and bounded',()=>{
 const seen=new Set<string>(),queue=[chapterBridgeLine(1)];
 const line=bossPhaseLine('hulk',2);
 assert.equal(appendRadioLine(queue,null,line,seen),true);
 assert.equal(appendRadioLine(queue,null,line,seen),false);
 for(let i=1;i<=6;i++)appendRadioLine(queue,null,chapterBridgeLine(i as 1|2|3|4|5|6),seen);
 assert.ok(queue.length<=8);
 assert.equal(line.portrait,'hulkbuster');
});

test('phase 7: twenty-two authored side activities across five gameplay categories',()=>{
 assert.equal(SIDE_ACTIVITIES.length,22);
 assert.equal(new Set(SIDE_ACTIVITIES.map(a=>a.id)).size,22);
 assert.equal(new Set(SIDE_ACTIVITIES.map(a=>a.kind)).size,5);
});
test('phase 7: reward improvement only and persistence validation',()=>{
 const a=SIDE_ACTIVITIES.find(a=>a.kind==='traversal')!;
 const first=recordSideResult({},a,a.silver);assert.equal(first.medal,'silver');assert.ok(first.xp>0);
 const repeat=recordSideResult(first.records,a,a.silver+1);assert.equal(repeat.xp,0);assert.equal(repeat.records[a.id].medal,'silver');
 const better=recordSideResult(repeat.records,a,a.gold);assert.equal(better.medal,'gold');assert.ok(better.xp>0);
 assert.deepEqual(normalizeSideRecords(better.records),better.records);
 assert.deepEqual(normalizeSideRecords({bad:{runs:100,bestSeconds:1,medal:'gold'}}),{});
});
test('phase 7: collectible route requires reaching every cache',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 const run=startSideActivity(SIDE_ACTIVITIES[0]);
 tickSideActivity(world,run,p,city,1/60,createEnemy);assert.ok(run.site);
 p.position={...run.site};tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'active');assert.equal(run.route.length,4);
 for(const point of run.route){p.position={...point};tickSideActivity(world,run,p,city,1/60,createEnemy);}
 assert.equal(run.stage,'completed');
});
test('phase 7: combat challenge wave completion and timeout cleanup',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 const a=SIDE_ACTIVITIES.find(a=>a.id==='arena_midtown')!,run=startSideActivity(a);
 tickSideActivity(world,run,p,city,1/60,createEnemy);assert.ok(run.site);
 p.position={...run.site};tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'active');assert.equal(world.enemies.filter(e=>e.crimeId==='side_'+a.id).length,3);
 run.elapsed=a.limit;tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'failed');assert.equal(world.enemies.filter(e=>e.crimeId==='side_'+a.id).length,0);
});
test('phase 7: water and invalid saved records are rejected',()=>{
 const city=createManhattanPreviewLayout();city.landAt=()=>false;
 assert.equal(sideSafePoint(city,city.spawnPos,1,[],32),null);
 assert.deepEqual(normalizeSideRecords(null),{});
});

test('phase 7: traversal records cannot be earned without passing checkpoints',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 const a=SIDE_ACTIVITIES.find(a=>a.id==='race_midtown')!,run=startSideActivity(a);
 tickSideActivity(world,run,p,city,1/60,createEnemy);assert.ok(run.site);
 p.position={...run.site};tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'active');assert.equal(run.route.length,5);
 for(const point of run.route){p.position={...point};tickSideActivity(world,run,p,city,1/60,createEnemy);}
 assert.equal(run.stage,'completed');assert.equal(run.index,5);
});
test('phase 7: rescue requires enemies defeated and three seconds in the evacuation zone',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 const a=SIDE_ACTIVITIES.find(a=>a.id==='rescue_midtown')!,run=startSideActivity(a);
 tickSideActivity(world,run,p,city,1/60,createEnemy);assert.ok(run.site);
 p.position={...run.site};tickSideActivity(world,run,p,city,1/60,createEnemy);
 for(let i=0;i<200;i++)tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'active');assert.equal(run.hold,0);
 for(const e of world.enemies.filter(e=>e.crimeId==='side_'+a.id)){e.hp=0;e.aiState='ko';}
 for(let i=0;i<200;i++)tickSideActivity(world,run,p,city,1/60,createEnemy);
 assert.equal(run.stage,'completed');
});


test('release: Doom checkpoint resumes the final encounter without replaying Hulk',()=>{
 const city=generateCityLayout(),w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:6,index:4,encounter:'doom'}),{chapter:6,index:5,encounter:'doom'});
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:5,index:4,encounter:'doom'}),{chapter:5,index:4});
 jumpToStoryChapter(w,p,city,6,'doom');
 assert.equal(w.boss.kind,'doom');assert.equal(w.boss.active,true);
 assert.equal(w.mission.chapter,6);assert.equal(w.mission.stage,'boss_fight');
 w.campaignProgress=createCampaignProgress(6,5);stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
 assert.equal(w.boss.kind,'doom');assert.equal(w.campaignProgress.finished,true);
});

function simulationOperationTarget(w:ReturnType<typeof createInitialCombatWorld>,cp:ReturnType<typeof createCampaignProgress>,fallback:import('./types').Vec3){
 const kind=CAMPAIGN_OPERATIONS[cp.chapter][cp.index]?.kind;
 if(cp.stage==='active'&&kind==='puzzle')return cp.route[campaignPuzzleOrder(cp.chapter)[cp.routeIndex]]??cp.site??fallback;
 if(cp.stage==='active'&&kind==='pursuit'&&cp.pursuit)return cp.pursuit.position;
 if(cp.stage==='active'&&kind==='stealth'){
  const g=w.enemies.find(e=>e.stealthGuard&&e.hp>0);
  if(g)return {x:g.position.x+Math.sin(g.yaw)*2.2,y:g.position.y,z:g.position.z+Math.cos(g.yaw)*2.2};
 }
 return cp.escort??cp.route[cp.routeIndex]??cp.site??fallback;
}
test('release: all 40 campaign operations can complete in a controlled progression simulation',()=>{
 const city=generateCityLayout();city.buildings=[];
 for(const chapter of [1,2,3,4,5,6,7,8] as const){
  const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
  jumpToStoryChapter(w,p,city,chapter);w.enemies=[];
  w.campaignProgress=createCampaignProgress(chapter);const progress=w.campaignProgress;
  for(let i=0;i<1200&&!progress.finished;i++){
   const site=progress.site??(progress.heldBoss?.position??w.mission.waypoint??p.position);
   p.position={...simulationOperationTarget(w,progress,site)};p.hp=p.maxHp;p.invulnTimer=1;p.velocity={x:0,y:0,z:0};
   for(const enemy of w.enemies){if(enemy.crimeId.startsWith('operation_')&&!enemy.stealthGuard){enemy.hp=0;enemy.aiState='ko';}}
   stepCombatAndAI(p,w,makeInput({scanHeld:true,finisherPressed:CAMPAIGN_OPERATIONS[chapter][progress.index]?.kind==='stealth',webAttackPressed:CAMPAIGN_OPERATIONS[chapter][progress.index]?.kind==='pursuit'}),city,.1,[]);
  }
  assert.equal(progress.completed,chapter*5,'chapter '+chapter+' operation count');
  assert.equal(progress.finished,true,'chapter '+chapter+' completion');
 }
});

test('polish: escort waits when the player leaves and moves only on a safe corridor',()=>{
 const city=generateCityLayout();city.buildings=[];
 const start={x:0,y:0,z:0},exit=chooseEvacuationExit(city,start,0);assert.ok(exit);
 assert.deepEqual(advanceEscort(city,start,exit,{x:50,y:0,z:0},1),start);
 const moved=advanceEscort(city,start,exit,start,1);
 assert.ok(Math.hypot(moved.x,moved.z)>2);
 city.landAt=()=>false;
 assert.deepEqual(advanceEscort(city,start,exit,start,1),start);
});
test('polish: signal expires and requires returning to the relay without skipping checkpoints',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 w.enemies=[];w.campaignProgress=createCampaignProgress(1,2);
 const cp=w.campaignProgress;
 stepCombatAndAI(p,w,makeInput(),city,.1,[]);assert.ok(cp.site);p.position={...cp.site};
 stepCombatAndAI(p,w,makeInput(),city,.1,[]);assert.equal(cp.stage,'active');assert.equal(cp.route.length,3);
 cp.routeIndex=1;cp.signalTime=.01;stepCombatAndAI(p,w,makeInput(),city,.1,[]);
 assert.equal(cp.stage,'travel');assert.equal(cp.routeIndex,0);assert.equal(cp.index,2);assert.equal(cp.signalTime,SIGNAL_LIMIT);
});


/** Load the bundled real geographic geometry, rather than using an empty artificial map. */
function bundledOperationCity(){
 const city=createManhattanPreviewLayout(),dir=new URL('../../public/manhattan/',import.meta.url);city.activeStreets=[];
 city.groundHeightAt=createTerrainSampler(JSON.parse(readFileSync(new URL('terrain.json',dir),'utf8')) as TerrainGrid);
 city.landAt=createLandSampler(JSON.parse(readFileSync(new URL('outline.json',dir),'utf8')) as LandOutline);
 const index=JSON.parse(readFileSync(new URL('index.json',dir),'utf8')) as TileIndex;
 for(const region of Object.values(index.regions)){
  const bytes=readFileSync(new URL(region.f,dir));
  for(const [offset,length] of Object.values(region.t)){
   const tile=decodeTileBinary(Uint8Array.from(bytes.subarray(offset,offset+length)).buffer);
   city.buildings.push(...buildingsForTile(tile));city.activeStreets!.push(...streetSegments(tile));
  }
 }
 refreshBuildingIndex(city.buildings);
 for(const site of [city.spawnPos,city.bossArenaCenter,city.crimeLocations.armoredHeist,city.crimeLocations.waterfrontHostage])site.y=city.groundHeightAt(site.x,site.z);
 return city;
}
test('polish: every campaign operation can find reachable ground objectives on bundled Manhattan geometry',()=>{
 const city=bundledOperationCity();
 for(const chapter of [1,2,3,4,5,6,7,8] as const){
  const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
  jumpToStoryChapter(w,p,city,chapter);w.enemies=[];
  const cp=w.campaignProgress=createCampaignProgress(chapter);
  for(let i=0;i<2000&&!cp.finished;i++){
   const target=cp.stage==='active'?simulationOperationTarget(w,cp,cp.site??p.position):cp.site;
   p.position={...(target??cp.heldBoss?.position??w.mission.waypoint??p.position)};
   p.velocity={x:0,y:0,z:0};
   for(const e of w.enemies){if(e.crimeId.startsWith('operation_')&&!e.stealthGuard){e.hp=0;e.aiState='ko';}}
   w.elapsedSec+=.1;
   if(CAMPAIGN_OPERATIONS[chapter][cp.index]?.kind==='stealth')p.attackState.active=false;
   stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true,finisherPressed:CAMPAIGN_OPERATIONS[chapter][cp.index]?.kind==='stealth',webAttackPressed:CAMPAIGN_OPERATIONS[chapter][cp.index]?.kind==='pursuit'}));
   if(cp.site)assert.ok(campaignGroundPoint(city,cp.site.x,cp.site.z,1),'Unsafe operation site');
  }
  assert.equal(cp.completed,chapter*5,'chapter '+chapter+' stuck at operation '+cp.index);
 }
});
test('polish: all replayable challenges place and complete their objectives on bundled Manhattan geometry',()=>{
 const city=bundledOperationCity();
 for(const activity of SIDE_ACTIVITIES){
  const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,activity.region),0);
  w.enemies=[];const run=startSideActivity(activity);
  for(let i=0;i<2400&&run.stage!=='completed'&&run.stage!=='failed';i++){
   p.position={...(run.stage==='active'?run.route[run.index]??run.site:run.site??sideDistrict(city,activity.region))!};
   for(const e of w.enemies){e.hp=0;e.aiState='ko';}
   if(run.boss){run.boss.hp=0;run.boss.action='defeated';run.boss.active=false;}
   w.elapsedSec+=.1;
   tickSideActivity(w,run,p,city,.1,createEnemy);
  }
  assert.equal(run.stage,'completed',activity.id+' blocked at '+run.stage);
 }
});

test('polish: radio line lengths account for spoken dialogue and encounter messages are identified correctly',()=>{
 assert.equal(isBossEncounterLine({id:'c2_1',speaker:'VULTURE',role:'',portrait:'vulture',text:'Look up',duration:4},'vulture'),true);
 assert.equal(isBossEncounterLine({id:'c2_1',speaker:'VULTURE',role:'',portrait:'vulture',text:'Look up',duration:4},'doom'),false);
 assert.ok(radioLineDuration('The convoy records connect the attack to stolen Oscorp technology. We need the source of the rooftop signal.')>6);
});
test('polish: mission briefings are queued once and boss dialogue waits until the encounter',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,2);w.enemies=[];w.campaignProgress=createCampaignProgress(2);
 const cp=w.campaignProgress;
 for(let i=0;i<12;i++)stepCombatAndAI(p,w,makeInput(),city,.1,[]);
 assert.ok(cp.deferredComms.some(q=>q.id==='c2_1'));
 assert.ok(!w.commsQueue.some(q=>isBossEncounterLine(q,'vulture')));
 assert.ok(!w.activeComms||!isBossEncounterLine(w.activeComms,'vulture'));
 const brief='operation_2_0_brief';
 assert.equal(w.commsQueue.filter(q=>q.id===brief).length+Number(w.activeComms?.id===brief),1);
});

test('release: ending dialogue plays in order and leaves a final quiet beat',()=>{
 assert.equal(epilogueLineAt(0)?.id,'ending_yuri');
 assert.equal(epilogueLineAt(8)?.id,'ending_peter');
 assert.equal(epilogueLineAt(EPILOGUE_DURATION-.25),null);
});

test('campaign polish: authored completion dialogue is distinct for all 40 operations',()=>{
 const lines=([1,2,3,4,5,6,7,8] as const).flatMap(chapter=>CAMPAIGN_OPERATIONS[chapter].map((_,i)=>operationCompletion(chapter,i)));
 assert.equal(new Set(lines).size,40);
});
test('campaign polish: multi-site investigation requires scanning both separated evidence points',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,2);w.enemies=[];w.campaignProgress=createCampaignProgress(2);
 const cp=w.campaignProgress;
 for(let i=0;i<120&&!cp.site;i++){p.position={...(cp.heldBoss?.position??w.mission.waypoint??p.position)};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.ok(cp.site);p.position={...cp.site};p.velocity={x:0,y:0,z:0};
 for(let i=0;i<40;i++)stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.index,0);assert.equal(cp.routeIndex,1);assert.equal(cp.route.length,2);
 for(let i=0;i<40;i++)stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.index,0);
 p.position={...cp.route[1]};
 for(let i=0;i<40;i++)stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.index,1);
});

test('campaign defense: dockyard uplink requires the player to secure every synchronization interval',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.crimeLocations.waterfrontHostage,0);
 jumpToStoryChapter(w,p,city,4);w.enemies=[];w.campaignProgress=createCampaignProgress(4,1);
 const cp=w.campaignProgress;
 for(let i=0;i<120&&!cp.site;i++){p.position={...(w.mission.waypoint??p.position)};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.ok(cp.site);p.position={...cp.site};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());
 assert.equal(cp.stage,'active');assert.equal(cp.wave,0);
 for(const e of w.enemies){e.hp=0;e.aiState='ko';}
 p.position={x:cp.site.x+25,y:cp.site.y,z:cp.site.z};
 for(let i=0;i<80;i++){w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.equal(cp.wave,0);assert.equal(cp.defenseCharge,0);
 p.position={...cp.site};
 for(let i=0;i<70&&cp.wave===0;i++){w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.equal(cp.wave,1);assert.equal(cp.defenseCharge,0);
 assert.equal(cp.index,1);assert.ok(w.enemies.some(e=>e.hp>0&&e.crimeId==='operation_4_1'));
});


test('final scope: story missions are separate from replayable challenges and unlock in order',()=>{
 assert.equal(NARRATIVE_SIDE_MISSIONS.length,18);
 assert.equal(CITY_ACTIVITIES.length,40);
 assert.equal(new Set(CITY_ACTIVITIES.map(a=>a.id)).size,40);
 const [first,next,last]=NARRATIVE_SIDE_MISSIONS;
 assert.ok(canStartSideActivity(first,{}));assert.equal(canStartSideActivity(next,{}),false);
 const reward=recordSideResult({},first,60);assert.equal(reward.xp,350);
 assert.equal(canStartSideActivity(first,reward.records),false);
 assert.ok(canStartSideActivity(next,reward.records));assert.equal(canStartSideActivity(last,reward.records),false);
 assert.equal(recordSideResult(reward.records,first,30).xp,0);
 assert.deepEqual(normalizeSideRecords(reward.records),reward.records);
});
test('final scope: all narrative missions use reachable objective placement and complete in order',()=>{
 for(const a of NARRATIVE_SIDE_MISSIONS){
  const city=a.story?.interior?createInteriorLayout(a.story.interior):generateCityLayout();if(!a.story?.interior)city.buildings=[];
  const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,a.region),0),run=startSideActivity(a);
  for(let i=0;i<900&&run.stage!=='completed';i++){
   p.position={...(run.rescueBeat==='escort'?run.escort!:run.rescueBeat==='extract'?run.exit!:run.route[run.index]??run.site??sideDistrict(city,a.region))};
   for(const enemy of w.enemies){if(enemy.crimeId==='side_'+a.id){enemy.hp=0;enemy.aiState='ko';}}
   if(run.boss){run.boss.hp=0;run.boss.action='defeated';run.boss.active=false;}
   w.elapsedSec+=.1;tickSideActivity(w,run,p,city,.1,createEnemy,[],{scanHeld:true});
  }
  assert.equal(run.stage,'completed',a.id);
 }
});

test('side bosses use distinct phases and cannot trigger campaign victory',()=>{
 const city=generateCityLayout();city.buildings=[];
 for(const kind of ['shocker','lizard'] as const){
  const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState({x:0,y:0,z:0},0);
  w.enemies=[];w.boss=createBossState(kind,{x:0,y:0,z:0});
  const b=w.boss;b.position={x:0,y:0,z:3};Object.assign(b,{active:true,phase:1,action:'staggered',staggerTimer:4,hp:1,armorShield:0,finisherReady:true});
  p.focus=100;const chapter=w.mission.chapter;
  stepCombatAndAI(p,w,makeInput({finisherPressed:true}),city,1/60,[]);
  for(let frame=0;frame<75&&b.hp>0;frame++)stepCombatAndAI(p,w,makeInput(),city,1/60,[]);
  assert.equal(b.hp,0);assert.equal(b.active,false);assert.equal(b.action,'defeated');assert.equal(w.outcome,'none');assert.equal(w.mission.chapter,chapter);
 }
 assert.equal(bossPattern('shocker',1,0).label,'VIBRO SHOCKWAVE');
 assert.equal(bossPattern('lizard',3,0).label,'LAST STAND POUNCE');
});
test('side boss mission requires an actual defeat and retries if abandoned',()=>{
 const city=generateCityLayout();city.buildings=[];
 const a=NARRATIVE_SIDE_MISSIONS.find(x=>x.story?.boss==='shocker')!;
 const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,a.region),0),run=startSideActivity(a),events:CombatEvent[]=[];
 tickSideActivity(w,run,p,city,.1,createEnemy,events);assert.ok(run.site);p.position={...run.site};
 tickSideActivity(w,run,p,city,.1,createEnemy,events);assert.ok(run.boss?.active);assert.equal(run.stage,'active');
 assert.equal(events.filter(e=>e.type==='boss_intro').length,1);
 tickSideActivity(w,run,p,city,.1,createEnemy,events);assert.equal(run.stage,'active');
 p.position={x:run.boss!.position.x+150,y:0,z:run.boss!.position.z};tickSideActivity(w,run,p,city,.1,createEnemy);
 assert.equal(run.stage,'failed');assert.equal(w.boss.active,false);
});

test('stealth: sentries see front-facing intruders, not rear approaches',()=>{
 const city=generateCityLayout();city.buildings=[];
 const e=createEnemy('sentry','thug',{x:0,y:0,z:0},'operation_1_4');
 e.yaw=0;e.stealthGuard={origin:{...e.position},end:{x:0,y:0,z:-4},travel:0,direction:1};
 assert.ok(guardSeesPlayer(e,{x:0,y:0,z:-6},city));
 assert.equal(guardSeesPlayer(e,{x:0,y:0,z:3},city),false);
 assert.ok(canSilentTakedown(e,{x:0,y:0,z:2.2},city));
 assert.equal(canSilentTakedown(e,{x:0,y:0,z:-2.2},city),false);
 assert.equal(canSilentTakedown(e,{x:0,y:6,z:2.2},city),false);
});
test('stealth: loud attacks trigger a restart without completing the operation',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.crimeLocations.armoredHeist,0);
 w.enemies=[];const cp=w.campaignProgress=createCampaignProgress(1,4);
 stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());assert.ok(cp.site);p.position={...cp.site};
 stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());assert.equal(cp.stage,'active');
 assert.equal(w.enemies.filter(e=>e.stealthGuard).length,3);
 stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({attackPressed:true}));
 assert.equal(cp.stage,'travel');assert.equal(cp.index,4);assert.equal(w.enemies.filter(e=>e.stealthGuard).length,0);
});
test('environmental puzzle: incorrect circuit order resets and correct order advances',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,3);w.enemies=[];const cp=w.campaignProgress=createCampaignProgress(3,4);
 for(let i=0;i<30&&!cp.site;i++){p.position={...(cp.heldBoss?.position??w.mission.waypoint??p.position)};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.ok(cp.site);p.position={...cp.site};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());assert.equal(cp.route.length,3);
 const activate=(node:number)=>{p.position={...cp.route[node]};for(let i=0;i<14;i++)stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));};
 activate(0);assert.equal(cp.routeIndex,0);assert.equal(w.banner?.title,'CIRCUIT RESET');
 activate(1);assert.equal(cp.routeIndex,1);activate(0);assert.equal(cp.routeIndex,2);activate(2);assert.equal(cp.finished,true);
});

test('moving pursuit uses a road route and moves independently of the player',()=>{
 const city=generateCityLayout();city.buildings=[];
 const route=planPursuit(city,city.crimeLocations.armoredHeist,0);assert.ok(route);
 const start={...route.position};for(let i=0;i<20;i++)advancePursuit(route,city,.1);
 assert.ok(Math.hypot(route.position.x-start.x,route.position.z-start.z)>8);
 assert.ok(route.speed>8);route.webs=3;for(let i=0;i<30;i++)advancePursuit(route,city,.1);
 assert.equal(route.stopped,true);assert.equal(route.speed,0);
});
test('moving pursuit requires three ranged restraints and securing the stopped target',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,2);w.enemies=[];const cp=w.campaignProgress=createCampaignProgress(2,4);
 for(let i=0;i<40&&!cp.site;i++){p.position={...(cp.heldBoss?.position??w.mission.waypoint??p.position)};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.ok(cp.site);p.position={...cp.site};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());
 assert.equal(cp.stage,'active');assert.ok(cp.pursuit);
 p.position={x:cp.pursuit.position.x+40,y:cp.pursuit.position.y,z:cp.pursuit.position.z};
 stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({webAttackPressed:true}));assert.equal(cp.pursuit.webs,0);
 for(let i=0;i<120&&!cp.finished;i++){p.position={...cp.pursuit!.position};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({webAttackPressed:true}));}
 assert.equal(cp.finished,true);
});

test('interior story entry validates the location and prerequisites',()=>{
 const a=NARRATIVE_SIDE_MISSIONS.find(x=>x.id==='story_lizard_1')!;
 const b=NARRATIVE_SIDE_MISSIONS.find(x=>x.id==='story_lizard_2')!;
 assert.equal(resolveInteriorActivity(a.id,'laboratory',{}),a);
 assert.equal(resolveInteriorActivity(a.id,'sewer',{}),null);
 assert.equal(resolveInteriorActivity(b.id,'sewer',{}),null);
 const done=recordSideResult({},a,60).records;
 assert.equal(resolveInteriorActivity(b.id,'sewer',done),b);
 assert.equal(resolveInteriorActivity(a.id,'laboratory',done),null);
});
test('laboratory evidence requires held scans and all four stations',()=>{
 const city=createInteriorLayout('laboratory'),a=NARRATIVE_SIDE_MISSIONS.find(x=>x.id==='story_lizard_1')!;
 const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,a.region),0),r=startSideActivity(a);
 tickSideActivity(w,r,p,city,.1,createEnemy);assert.equal(r.stage,'active');assert.equal(r.route.length,4);
 for(const point of r.route)assert.ok(campaignGroundPoint(city,point.x,point.z,1));
 p.position={...r.route[0]};for(let i=0;i<40;i++)tickSideActivity(w,r,p,city,.1,createEnemy);
 assert.equal(r.index,0);
 for(let j=0;j<4;j++){p.position={...r.route[j]};for(let i=0;i<31;i++)tickSideActivity(w,r,p,city,.1,createEnemy,[],{scanHeld:true});}
 assert.equal(r.stage,'completed');
});
test('sewer rescue requires escorting a real witness and staying for extraction',()=>{
 const city=createInteriorLayout('sewer'),a=NARRATIVE_SIDE_MISSIONS.find(x=>x.id==='story_lizard_2')!;
 const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,a.region),0),r=startSideActivity(a);
 w.enemies=[];tickSideActivity(w,r,p,city,.1,createEnemy);assert.equal(r.stage,'active');assert.equal(r.rescueBeat,'combat');
 for(const e of w.enemies){e.hp=0;e.aiState='ko';}
 tickSideActivity(w,r,p,city,.1,createEnemy);assert.equal(r.rescueBeat,'escort');
 const before={...r.escort!};p.position={x:0,y:0,z:23};tickSideActivity(w,r,p,city,1,createEnemy);assert.deepEqual(r.escort,before);
 for(let i=0;i<300&&r.rescueBeat==='escort';i++){p.position={...r.escort!};tickSideActivity(w,r,p,city,.1,createEnemy);}
 assert.equal(r.rescueBeat,'extract');assert.equal(r.stage,'active');
 p.position={...r.exit!};for(let i=0;i<31;i++)tickSideActivity(w,r,p,city,.1,createEnemy);
 assert.equal(r.stage,'completed');assert.equal(w.mission.civiliansSaved,1);
});

test('post-campaign rematches require both victory and the corresponding completed story arc',()=>{
 for(const a of SIDE_ACTIVITIES.filter(a=>a.rematch)){
  const prerequisite=NARRATIVE_SIDE_MISSIONS.find(n=>n.id===a.rematch!.requires)!;
  const records=recordSideResult({},prerequisite,90).records;
  assert.equal(canStartSideActivity(a,records,false),false);
  assert.equal(canStartSideActivity(a,{},true),false);
  assert.equal(canStartSideActivity(a,records,true),true);
  const first=recordSideResult(records,a,a.silver);assert.equal(first.medal,'silver');
  assert.equal(canStartSideActivity(a,first.records,true),true);
  assert.equal(recordSideResult(first.records,a,a.silver+1).xp,0);
 }
});
test('post-campaign boss challenge times out and cleans the encounter without awarding completion',()=>{
 const city=generateCityLayout();city.buildings=[];
 const a=SIDE_ACTIVITIES.find(a=>a.id==='rematch_shocker')!;
 const w=createInitialCombatWorld(city,'freeswing'),p=createInitialPlayerState(sideDistrict(city,a.region),0),r=startSideActivity(a);
 tickSideActivity(w,r,p,city,.1,createEnemy);p.position={...r.site!};tickSideActivity(w,r,p,city,.1,createEnemy);
 assert.ok(r.boss?.active);assert.ok(r.boss!.maxHp>createBossState('shocker',p.position).maxHp);
 r.elapsed=a.limit;tickSideActivity(w,r,p,city,.1,createEnemy);
 assert.equal(r.stage,'failed');assert.equal(w.boss.active,false);assert.equal(w.outcome,'none');assert.equal(r.rewarded,false);
});

test('Hulk can grab and carry a nearby crate, release it with Q, and retain ordinary thunderclap',()=>{
 const city=generateCityLayout(),world=createInitialCombatWorld(city,'campaign');
 const player=createInitialPlayerState({x:0,y:0,z:0},0);
 player.activeHero='hulk';player.grounded=true;world.enemies=[];world.boss.active=false;
 const crate={id:'test-heavy-crate',position:{x:0,y:0,z:-2},velocity:{x:0,y:0,z:0},pulled:false,thrown:false,active:true,respawnTimer:0};
 world.crates=[crate];const events:CombatEvent[]=[];
 stepCombatAndAI(player,world,makeInput({sprintHeld:true,webAttackPressed:true}),city,1/60,events);
 assert.equal(player.heldCrateId,crate.id);assert.equal(player.heavyPose?.motion,'grab');assert.equal(crate.thrown,false);
 player.position.x=5;player.heroSpecialCooldown=0;
 stepCombatAndAI(player,world,makeInput(),city,1/60,events);
 assert.ok(Math.abs(crate.position.x-5)<1.3);assert.ok(crate.position.y>1);
 stepCombatAndAI(player,world,makeInput({webAttackPressed:true}),city,1/60,events);
 assert.equal(player.heldCrateId,undefined);assert.equal(player.heavyPose?.motion,'throw');assert.equal(crate.thrown,true);
 assert.ok(Math.hypot(crate.velocity.x,crate.velocity.z)>20);
 player.heroSpecialCooldown=0;
 stepCombatAndAI(player,world,makeInput({webAttackPressed:true}),city,1/60,events);
 assert.equal(player.heavyPose?.motion,'clap');assert.ok(events.some(e=>e.type==='hulk_clap'));
});
test('Hulkbuster repulsor action requests a bounded cast pose',()=>{
 const city=generateCityLayout(),world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState(city.spawnPos,0);
 player.activeHero='hulkbuster';const events:CombatEvent[]=[];
 stepCombatAndAI(player,world,makeInput({webAttackPressed:true}),city,1/60,events);
 assert.equal(player.heavyPose?.motion,'cast');assert.ok(events.some(e=>e.type==='repulsor_blast'));
 for(let i=0;i<30;i++)stepCombatAndAI(player,world,makeInput(),city,1/60,events);
 assert.equal(player.heavyPose,undefined);
});

import {attackContactFraction,shieldFacesAttacker,squadAttackAllowed,finisherView} from './combatPolish';
test('level 4: finisher waits for contact, applies one KO and spends focus once',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'freeswing');world.boss.active=false;
 const e=createEnemy('finish-target','thug',{x:0,y:0,z:-2},'test');world.enemies=[e];
 const p=createInitialPlayerState({x:0,y:0,z:0},0);p.focus=100;
 const events:CombatEvent[]=[];
 stepCombatAndAI(p,world,makeInput({finisherPressed:true}),city,.016,events);
 assert.equal(p.attackState.type,'finisher');assert.equal(e.hp,e.maxHp);assert.equal(p.focus,50);
 for(let i=0;i<55;i++)stepCombatAndAI(p,world,makeInput(),city,.016,events);
 assert.equal(e.hp,0);assert.equal(events.filter(e=>e.type==='finisher').length,1);
});
test('level 4: shield direction, squad role caps and attack contact timings',()=>{
 const e=createEnemy('shield','enforcer',{x:0,y:0,z:0},'test');e.yaw=0;
 assert.equal(shieldFacesAttacker(e,{x:0,y:0,z:-3}),true);
 assert.equal(shieldFacesAttacker(e,{x:0,y:0,z:3}),false);
 const m=createEnemy('m','marksman',{x:0,y:0,z:0},'test');m.hasAttackToken=true;m.aiState='windup';
 const other=createEnemy('other','marksman',{x:1,y:0,z:0},'test');
 assert.equal(squadAttackAllowed(other,[m],false),false);
 assert.ok(attackContactFraction('finisher')>attackContactFraction('light_1'));
 assert.equal(finisherView(0),0);assert.ok(finisherView(.5)>.99);
});

test('level 4: thrown crate strikes only nearest actor, breaks once, and returns to its original spawn',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'freeswing');w.boss.active=false;
 const p=createInitialPlayerState({x:0,y:0,z:20},0);
 const a=createEnemy('nearest','thug',{x:0,y:0,z:0},'test'),b=createEnemy('farther','thug',{x:0,y:0,z:-3},'test');w.enemies=[a,b];
 const home={x:0,y:1,z:3};w.crates=[{id:'test-crate',position:{...home},home,velocity:{x:0,y:0,z:-120},active:true,thrown:true,pulled:true,respawnTimer:0}];
 const events:CombatEvent[]=[];stepCombatAndAI(p,w,makeInput(),city,.05,events);
 assert.ok(a.hp<a.maxHp);assert.equal(b.hp,b.maxHp);assert.equal(w.crates[0].active,false);
 assert.equal(events.filter(e=>e.type==='crate_break').length,1);
 w.crates[0].respawnTimer=.01;stepCombatAndAI(p,w,makeInput(),city,.05,events);
 assert.deepEqual(w.crates[0].position,home);assert.equal(w.crates[0].active,true);
});

test('level 4: a web pin requires a real vertical wall behind the struck enemy',()=>{
 const city=generateCityLayout(),template=city.buildings[0];
 city.buildings=[{...template,id:'pin-wall',footprint:undefined,minX:-3,maxX:3,minZ:-3.5,maxZ:-2.5,minY:0,maxY:6,x:0,z:-3,width:6,depth:1,height:6}];
 const w=createInitialCombatWorld(city,'freeswing');w.boss.active=false;w.crates=[];
 const e=createEnemy('pin','thug',{x:0,y:0,z:-1.3},'test');w.enemies=[e];
 const p=createInitialPlayerState({x:0,y:0,z:5},0),events:CombatEvent[]=[];
 w.projectiles=[{id:'pin-web',fromEnemy:false,type:'web',position:{x:0,y:1,z:0},velocity:{x:0,y:0,z:-30},radius:.2,damage:0,life:1}];
 stepCombatAndAI(p,w,makeInput(),city,.05,events);
 assert.equal(e.walledToBuildingId,'pin-wall');assert.equal(e.hp,0);assert.ok(e.koTimer>7);
});


test('Dec 14 optional encounters spawn the supplied named opponent models',()=>{
 for(const id of ['magneto','darkseid'] as const){
  const city=generateCityLayout();city.buildings=[];
  const world=createInitialCombatWorld(city,'freeswing');
  const a=SIDE_ACTIVITIES.find(a=>a.id==='encounter_'+id)!;
  assert.ok(a);assert.equal(canStartSideActivity(a,{},false),true);
  const p=createInitialPlayerState(sideDistrict(city,a.region),0),run=startSideActivity(a);
  tickSideActivity(world,run,p,city,1/60,createEnemy);assert.ok(run.site);
  p.position={...run.site};tickSideActivity(world,run,p,city,1/60,createEnemy);
  assert.equal(run.stage,'active');
  const enemies=world.enemies.filter(e=>e.crimeId==='side_'+a.id);
  assert.equal(enemies.length,1);assert.equal(enemies[0].visualModel,id);
  enemies[0].hp=0;enemies[0].aiState='ko';
  tickSideActivity(world,run,p,city,1/60,createEnemy);
  assert.equal(run.stage,'completed');
 }
});


test('quarantine pursuit requires guarded relay recovery after stopping the vehicle',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,5);w.enemies=[];const cp=w.campaignProgress=createCampaignProgress(5,4);
 for(let i=0;i<40&&!cp.site;i++){p.position={...(cp.heldBoss?.position??w.mission.waypoint??p.position)};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());}
 assert.ok(cp.site);p.position={...cp.site};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput());assert.ok(cp.pursuit);
 for(let i=0;i<150&&cp.wave===0;i++){p.position={...cp.pursuit!.position};w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({webAttackPressed:true}));}
 assert.equal(cp.pursuit?.stopped,true);assert.equal(cp.wave,1);assert.equal(cp.finished,false);
 assert.ok(w.enemies.some(e=>e.crimeId==='operation_5_4'&&e.hp>0));
 for(let i=0;i<40;i++){p.position={...cp.pursuit!.position};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));}
 assert.equal(cp.finished,false);
 for(const e of w.enemies)if(e.crimeId==='operation_5_4'){e.hp=0;e.aiState='ko';}
 for(let i=0;i<40&&!cp.finished;i++){p.position={...cp.pursuit!.position};stepCampaignOperations(w,p,city,.1,[],createEnemy,grantXp,makeInput({scanHeld:true}));}
 assert.equal(cp.finished,true);
});


test('finale relays require three interactions and defeating the support squad before Doom enters',()=>{
 const city=generateCityLayout();city.buildings=[];
 const w=createInitialCombatWorld(city,'campaign'),p=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(w,p,city,6,'doom');w.enemies=[];
 const cp=w.campaignProgress=createCampaignProgress(6,5);
 assert.equal(beginFinaleRelay(w),true);assert.equal(w.boss.active,false);
 p.position={...(w.boss.arenaCenter??w.boss.position)};
 const events:CombatEvent[]=[];
 for(let i=0;i<30&&!cp.finale!.nodes.length;i++){w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,events,createEnemy,grantXp,makeInput());}
 assert.equal(cp.finale?.nodes.length,3);
 p.position={...cp.finale!.nodes[0]};
 for(let i=0;i<30;i++)stepCampaignOperations(w,p,city,.1,events,createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.finale?.index,1);assert.equal(w.boss.active,false);
 p.position={...cp.finale!.nodes[1]};
 for(let i=0;i<40;i++){w.elapsedSec+=.1;stepCampaignOperations(w,p,city,.1,events,createEnemy,grantXp,makeInput({scanHeld:true}));}
 assert.equal(cp.finale?.index,1);assert.ok(w.enemies.some(e=>e.crimeId==='finale_relay_guard'&&e.hp>0));
 for(const e of w.enemies){e.hp=0;e.aiState='ko';}
 for(let i=0;i<30;i++)stepCampaignOperations(w,p,city,.1,events,createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.finale?.index,2);
 p.position={...cp.finale!.nodes[2]};
 for(let i=0;i<30&&cp.finale;i++)stepCampaignOperations(w,p,city,.1,events,createEnemy,grantXp,makeInput({scanHeld:true}));
 assert.equal(cp.finale,undefined);assert.equal(w.boss.active,true);assert.equal(w.boss.kind,'doom');
 assert.equal(events.filter(e=>e.type==='boss_intro').length,1);assert.equal(cp.completed,30);
});
test('gamma finale checkpoint resumes without replaying Hulk or skipping the relays',()=>{
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:6,index:5,encounter:'doom_relay'}),{chapter:6,index:5,encounter:'doom_relay'});
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:6,index:3,encounter:'doom_relay'}),{chapter:6,index:3});
});


test('chapter seven Darkseid transitions into chapter eight three-phase Abomination finale',()=>{
 const city=generateCityLayout();city.buildings=[];
 const world=createInitialCombatWorld(city,'campaign'),player=createInitialPlayerState(city.spawnPos,0);
 jumpToStoryChapter(world,player,city,7);
 assert.equal(world.mission.chapter,7);assert.equal(world.boss.kind,'darkseid');assert.equal(world.boss.maxPhases,3);
 assert.equal(world.campaignProgress?.chapter,7);assert.equal(world.campaignProgress?.completed,30);
 assert.equal(CAMPAIGN_OPERATIONS[7].length,5);
 assert.equal(CAMPAIGN_OPERATIONS[8].length,5);
 assert.equal(bossPattern('darkseid',1,0).label,'OMEGA BEAMS');
 assert.equal(bossPattern('darkseid',2,1).label,'APOKOLIPS SHOCKWAVE');
 assert.equal(bossPattern('abomination',1,0).label,'GAMMA METEOR');
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:7,index:5}),{chapter:7,index:5});
 assert.deepEqual(normalizeCampaignCheckpoint({chapter:8,index:5}),{chapter:8,index:5});
 // Clear preparation objectives only in this isolated combat regression.
 world.campaignProgress=createCampaignProgress(7,5);world.enemies=[];
 const phases7=new Set<number>();const events:CombatEvent[]=[];
 for(let i=0;i<4200&&world.boss.kind==='darkseid';i++){
  player.hp=player.maxHp;player.invulnTimer=1;player.position={x:world.boss.position.x,y:world.boss.position.y,z:world.boss.position.z+2.4};
  player.attackBufferTimer=.14;phases7.add(world.boss.phase);
  stepCombatAndAI(player,world,makeInput({finisherPressed:world.boss.finisherReady}),city,1/30,events);
 }
 assert.ok(phases7.has(2)&&phases7.has(3));
 assert.equal(world.mission.chapter,8);assert.equal(world.boss.kind,'abomination');assert.equal(world.outcome,'none');
 if(world.campaignProgress?.heldBoss){world.boss=world.campaignProgress.heldBoss;}
 world.boss.active=true;
 world.campaignProgress=createCampaignProgress(8,5);
 player.attackState.active=false;
 const phases8=new Set<number>();
 for(let i=0;i<6000&&world.outcome==='none';i++){
  player.hp=player.maxHp;player.invulnTimer=1;player.position={x:world.boss.position.x,y:0,z:world.boss.position.z+2.4};player.grounded=true;player.velocity={x:0,y:0,z:0};
  player.attackBufferTimer=.14;phases8.add(world.boss.phase);
  stepCombatAndAI(player,world,makeInput({finisherPressed:world.boss.finisherReady}),city,1/30,events);
 }
 assert.ok(phases8.has(2)&&phases8.has(3),`phases8=${[...phases8].join(',')} hp=${world.boss.hp} act=${world.boss.action} active=${world.boss.active} bPos=${JSON.stringify(world.boss.position)} pAtk=${JSON.stringify(player.attackState)} outcome=${world.outcome}`);assert.equal(world.boss.action,'defeated');assert.equal(world.outcome,'victory');
});
