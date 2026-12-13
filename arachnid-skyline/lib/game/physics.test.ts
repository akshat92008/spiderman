import test from 'node:test';
import {actorWithinBudget,renderScaleStep} from './renderBudget';
import { safeCameraPosition,attackClipProgress,gameplayFov,cameraFraming } from './presentation';
import assert from 'node:assert/strict';
import { generateCityLayout, raycastCity } from './cityData';
import {
  createInitialPlayerState,
  findWebAnchor,
  stepPlayerPhysics,
  tryStartSwing,
  releaseSwing,
} from './physics';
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

test('web anchor raycast attaches only to real buildings and never to empty sky', () => {
  const city = generateCityLayout();
  const player = createInitialPlayerState(city.spawnPos, city.spawnYaw);

  // Along Grand Avenue surrounded by skyscrapers -> must find a real building anchor
  const anchor = findWebAnchor(player, 0, city.buildings, 'right');
  assert.ok(anchor !== null, 'Expected a real skyscraper web anchor on Grand Avenue');
  const b = city.buildings.find((item) => item.id === anchor.buildingId);
  assert.ok(b, 'Anchor must belong to an existing building');
  assert.ok(anchor.point.y >= player.position.y + 4.5, 'Anchor must be above player');
  assert.ok(
    anchor.point.x >= b.minX - 0.1 && anchor.point.x <= b.maxX + 0.1 &&
    anchor.point.z >= b.minZ - 0.1 && anchor.point.z <= b.maxZ + 0.1,
    'Anchor point must lie on real building geometry'
  );

  // Far out over empty sky above all buildings -> must NOT attach to empty sky!
  player.position = { x: 0, y: 220, z: 0 };
  const skyAnchor = findWebAnchor(player, 0, city.buildings, 'right');
  assert.equal(skyAnchor, null, 'Web must never attach to empty sky');

  // Verify direct raycast into sky returns null
  const skyRay = raycastCity({ x: 0, y: 150, z: 0 }, { x: 0, y: 1, z: 0 }, city.buildings, 90);
  assert.equal(skyRay, null);
});

test('pendulum web swinging builds momentum and preserves velocity on release', () => {
  const city = generateCityLayout();
  const player = createInitialPlayerState(city.spawnPos, city.spawnYaw);
  const events: CombatEvent[] = [];

  // Start high enough for a clean full pendulum drop along Grand Ave
  player.position = { x: 0, y: 24, z: 45 };
  player.grounded = false;
  player.velocity = { x: 0, y: 0, z: -12 };

  const attached = tryStartSwing(player, 0, city, events);
  assert.equal(attached, true);
  assert.equal(player.swing.active, true);

  const initialSpeed = Math.hypot(player.velocity.x, player.velocity.z);

  // Simulate 1.2 seconds of active swinging while steering forward + boosting
  for (let i = 0; i < 72; i++) {
    stepPlayerPhysics(
      player,
      makeInput({ moveZ: 1, swingHeld: true, sprintHeld: i > 15 }),
      city,
      1 / 60,
      events
    );
    if (player.swing.active) {
      const distToAnchor = Math.hypot(
        player.position.x - player.swing.anchor.x,
        player.position.y - player.swing.anchor.y,
        player.position.z - player.swing.anchor.z
      );
      assert.ok(
        distToAnchor <= player.swing.ropeLength + 0.25,
        `Rope constraint violated: dist=${distToAnchor} > len=${player.swing.ropeLength}`
      );
    }
  }

  const peakSpeed = Math.hypot(player.velocity.x, player.velocity.z);
  assert.ok(
    peakSpeed > initialSpeed + 8,
    `Expected swing acceleration: initial=${initialSpeed.toFixed(2)}, peak=${peakSpeed.toFixed(2)}`
  );

  // Release web and verify forward momentum is preserved and upward arc applied
  if (!player.swing.active) {
    tryStartSwing(player, 0, city, events);
  }
  const preReleaseZ = player.velocity.z;
  releaseSwing(player, true, events);
  assert.equal(player.swing.active, false);
  assert.ok(player.velocity.y > 6, 'Swing release with jump boost should launch upward');
  assert.ok(
    Math.abs(player.velocity.z) >= Math.abs(preReleaseZ) * 0.95,
    'Swing release must preserve forward momentum'
  );
});

test('continuous multi-block web swinging traversal without touching the ground', () => {
  const city = generateCityLayout();
  const player = createInitialPlayerState({ x: 0, y: 28, z: 120 }, 0);
  player.grounded = false;
  player.velocity = { x: 0, y: 2, z: -18 };
  const events: CombatEvent[] = [];

  let touchedGround = false;
  // Simulate alternating swings across Grand Avenue for 6 seconds
  for (let frame = 0; frame < 360; frame++) {
    const cycle = frame % 75;
    const holdSwing = cycle < 55;
    const jumpBoost = cycle === 55;
    stepPlayerPhysics(
      player,
      makeInput({
        moveZ: 1,
        swingHeld: holdSwing,
        sprintHeld: cycle > 18 && cycle < 45,
        jumpPressed: jumpBoost,
        jumpHeld: jumpBoost,
      }),
      city,
      1 / 60,
      events
    );
    if (player.grounded && player.position.y <= 0.1) {
      touchedGround = true;
    }
  }

  const distanceCovered = 120 - player.position.z;
  assert.equal(touchedGround, false, 'Hero should traverse without touching street ground');
  assert.ok(
    distanceCovered > 120,
    `Expected hero to traverse multiple city blocks (>120m), got ${distanceCovered.toFixed(1)}m`
  );
});

test('wall running activates against skyscraper facade and transitions to wall jump', () => {
  const city = generateCityLayout();
  // Pick a real tall building
  const targetBuilding = city.buildings.find((b) => b.height >= 40)!;
  const player = createInitialPlayerState(
    { x: targetBuilding.minX - 0.6, y: 5, z: targetBuilding.z },
    -Math.PI / 2 // facing +X into the building wall
  );
  player.grounded = false;
  player.velocity = { x: 14, y: 2, z: 0 };
  const events: CombatEvent[] = [];

  // Push into building while sprinting -> enter vertical wall run
  for (let i = 0; i < 20; i++) {
    stepPlayerPhysics(
      player,
      makeInput({ moveZ: 1, sprintHeld: true, cameraYaw: -Math.PI / 2 }),
      city,
      1 / 60,
      events
    );
  }

  assert.equal(player.wall.active, true, 'Player should attach to building wall');
  assert.ok(player.position.y > 6.5, 'Vertical wall run should climb upward');

  // Press jump -> wall jump cleanly off the facade
  stepPlayerPhysics(
    player,
    makeInput({ jumpPressed: true, jumpHeld: true, cameraYaw: -Math.PI / 2 }),
    city,
    1 / 60,
    events
  );
  assert.equal(player.wall.active, false, 'Wall jump should detach from wall');
  assert.ok(player.velocity.x < -5, 'Wall jump should push away along wall normal (-X)');
  assert.ok(player.velocity.y > 12, 'Wall jump should launch upward');
});

test('Hulk super-leap launches skyward and triggers seismic ground smash on landing', () => {
  const city = generateCityLayout();
  const player = createInitialPlayerState({ x: 0, y: 0, z: 40 }, 0);
  player.activeHero = 'hulk';
  const events: CombatEvent[] = [];

  // Super-leap from ground
  stepPlayerPhysics(
    player,
    makeInput({ jumpPressed: true, jumpHeld: true, sprintHeld: true, moveZ: 1 }),
    city,
    1 / 60,
    events
  );
  assert.equal(player.grounded, false, 'Hulk should leave ground on super-leap');
  assert.ok(player.velocity.y >= 24, `Expected Hulk super-leap velocity >= 24, got ${player.velocity.y}`);

  // Simulate flight arc until landing
  let guard = 0;
  while (!player.grounded && guard < 240) {
    guard++;
    stepPlayerPhysics(player, makeInput({ moveZ: 1 }), city, 1 / 60, events);
  }
  assert.equal(player.grounded, true, 'Hulk should land back on street/rooftop');
  assert.ok(
    events.some((e) => e.type === 'hulk_smash'),
    'High-speed Hulk landing must emit hulk_smash seismic shockwave event'
  );
});

test('Hulkbuster jet-flight ascends and hovers cleanly in 3D airspace', () => {
  const city = generateCityLayout();
  const player = createInitialPlayerState({ x: 0, y: 0, z: 40 }, 0);
  player.activeHero = 'hulkbuster';
  const events: CombatEvent[] = [];

  // Engage flight thrust via swingHeld (RMB) + forward move
  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(
      player,
      makeInput({ swingHeld: true, jumpHeld: true, moveZ: 1, sprintHeld: true }),
      city,
      1 / 60,
      events
    );
  }

  assert.equal(player.isFlying, true, 'Hulkbuster should enter jet flight mode');
  assert.equal(player.grounded, false, 'Hulkbuster should lift off ground');
  assert.ok(player.position.y > 8, `Hulkbuster should climb into skyline, got y=${player.position.y.toFixed(2)}`);
  assert.ok(player.position.z < 30, 'Hulkbuster should fly forward along Manhattan avenue');
});


import {isStreetFront,streetFurniture,streetDistance} from './streetVisualLayout';
import type {StreetSegment} from './streetSegments';
const visualStreet:StreetSegment={id:'test',ax:0,az:0,bx:60,bz:0,dx:1,dz:0,width:8,length:60};
test('NYC storefronts face nearby streets rather than courtyards or blank rear walls',()=>{
  assert.equal(isStreetFront(30,7,0,-1,[visualStreet]),true);
  assert.equal(isStreetFront(30,7,0,1,[visualStreet]),false);
  assert.equal(isStreetFront(30,25,0,-1,[visualStreet]),false);
  assert.equal(isStreetFront(30,7,1,0,[visualStreet]),false);
});
test('NYC street furniture is deterministic, bounded and outside lanes and blocked sites',()=>{
  const spots=streetFurniture([visualStreet],()=>true,2);
  assert.equal(spots.length,2);
  assert.deepEqual(spots,streetFurniture([visualStreet],()=>true,2));
  assert.ok(spots.every(p=>streetDistance(visualStreet,p.x,p.z)>visualStreet.width/2));
  assert.equal(streetFurniture([visualStreet],()=>false,10).length,0);
  assert.equal(streetFurniture([visualStreet],()=>true,1).length,1);
  const cross:StreetSegment={id:'cross',ax:39,az:-30,bx:39,bz:30,dx:0,dz:1,width:8,length:60};
  const atJunction=streetFurniture([visualStreet,cross],()=>true,10);
  assert.ok(atJunction.every(p=>[visualStreet,cross].every(s=>streetDistance(s,p.x,p.z)>s.width/2)));
});

import {createStreetObstacleIndex,pedestrianRoute,laneIsClear} from './streetPopulationLayout';
test('street obstacle index covers cell boundaries and large buildings',()=>{
  const b={minX:31,maxX:35,minZ:-3,maxZ:3} as import('./types').BuildingAABB;
  const large={minX:-1000,maxX:1000,minZ:-1000,maxZ:1000} as import('./types').BuildingAABB;
  const lookup=createStreetObstacleIndex([b,large]);
  assert.ok(lookup(30,0,2).has(b));
  assert.ok(lookup(35,0,1).has(b));
  assert.ok(!lookup(300,300,1).has(b));
  assert.ok(lookup(300,300,1).has(large));
});
test('pedestrian routes are bounded, maintain walking speed and reverse after a pause',()=>{
  const speed=1.2,a=pedestrianRoute(visualStreet,1,0,speed),b=pedestrianRoute(visualStreet,2,0,speed);
  assert.ok(Math.abs((b.t-a.t)*visualStreet.length-speed)<1e-8);
  assert.equal(pedestrianRoute(visualStreet,30.3,0,speed).moving,false);
  assert.equal(pedestrianRoute(visualStreet,31,0,speed).returning,true);
  for(let t=0;t<120;t+=.17){const p=pedestrianRoute(visualStreet,t,.7,speed);assert.ok(p.t>=.2-1e-8&&p.t<=.8+1e-8);}
});
test('lane validation rejects obstructions between original checkpoints',()=>{
  assert.equal(laneIsClear(visualStreet,2,.5,()=>true),true);
  assert.equal(laneIsClear(visualStreet,2,.5,(x)=>Math.abs(x-15)>1.1),false);
});

import {junctionSignals} from './streetVisualLayout';
test('junction signals require intersecting streets and stay outside traffic lanes',()=>{
  const cross:StreetSegment={id:'cross-signals',ax:30,az:-30,bx:30,bz:30,dx:0,dz:1,width:8,length:60};
  const roads=[visualStreet,cross];
  const signals=junctionSignals(roads,()=>true,4);
  assert.equal(signals.length,4);
  assert.ok(signals.every(p=>roads.every(s=>streetDistance(s,p.x,p.z)>s.width/2)));
  assert.equal(junctionSignals([visualStreet],()=>true,4).length,0);
  assert.equal(junctionSignals(roads,()=>false,4).length,0);
  assert.equal(junctionSignals(roads,()=>true,2).length,2);
});

import {distanceToCityTile,retainedCityTiles,cityDetailVisible,traversalRequiredTiles,traversalTilesReady,prioritizedCityTiles,streamingBuildBudget} from './cityStreamingBudget';
test('city tile distance uses real bounds and handles negative coordinates',()=>{
  assert.equal(distanceToCityTile('-1_0',-10,40),0);
  assert.equal(distanceToCityTile('0_0',-10,40),10);
  assert.ok(Math.abs(distanceToCityTile('0_0',-3,-4)-5)<1e-8);
});
test('city streaming retention is bounded and always keeps requested tiles',()=>{
  const wanted=['0_0','1_0'],resident=['0_0','1_0','-1_0','0_1','-2_0','99_99'];
  const keep=retainedCityTiles(wanted,resident,1,1,2);
  assert.equal(keep.size,4);
  assert.ok(wanted.every(k=>keep.has(k)));
  assert.ok(keep.has('-1_0'));
  assert.ok(!keep.has('99_99'));
  assert.deepEqual([...retainedCityTiles(wanted,resident,1,1,0)],wanted);
});
test('near city details use hysteresis to avoid flicker on a distance boundary',()=>{
  assert.equal(cityDetailVisible(240,false,false),false);
  assert.equal(cityDetailVisible(240,true,false),true);
  assert.equal(cityDetailVisible(270,true,false),false);
  assert.equal(cityDetailVisible(300,false,true),true);
});

import {facadeVariant,facadePhase,FACADE_SPANS} from './architectureLayout';
test('architecture variants preserve style families and atlas bounds',()=>{
  for(let i=0;i<80;i++){
    const id='building-'+i;
    for(const [style,base] of [['glass_tower',0],['art_deco',2],['brick_midrise',4]] as const){
      const variant=facadeVariant(style,id);
      assert.ok(variant===base||variant===base+1);
      assert.ok(FACADE_SPANS[variant].every(n=>n>0));
    }
    const phase=facadePhase(id,2),shop=facadePhase(id,2,true);
    assert.ok(phase.u>=0&&phase.u<1&&Number.isInteger(phase.u*8));
    assert.ok(phase.v>=0&&phase.v<1&&Number.isInteger(phase.v*8));
    assert.ok(Number.isInteger(shop.u*4)&&shop.v===0);
    assert.deepEqual(phase,facadePhase(id,2));
  }
  assert.ok(new Set(Array.from({length:80},(_,i)=>facadePhase('building-'+i,0).u)).size>1);
});

import {trafficRoute,sampleTrafficRoute,trafficRouteClear,trafficTargetSpeed} from './trafficRoutes';
test('traffic routes follow connected segments, avoid reversing and validate joins',()=>{
  const next:StreetSegment={id:'next',ax:60,az:0,bx:100,bz:0,dx:1,dz:0,width:8,length:40};
  const turn:StreetSegment={id:'turn',ax:100,az:0,bx:100,bz:40,dx:0,dz:1,width:8,length:40};
  const disconnected:StreetSegment={id:'elsewhere',ax:300,az:0,bx:340,bz:0,dx:1,dz:0,width:8,length:40};
  const route=trafficRoute(visualStreet,true,[visualStreet,next,turn,disconnected],()=>true)!;
  assert.deepEqual(route.segments,['test','next','turn']);
  assert.ok(route.length>100);
  assert.deepEqual(sampleTrafficRoute(route,0),sampleTrafficRoute(route,-10));
  assert.deepEqual(sampleTrafficRoute(route,route.length),sampleTrafficRoute(route,route.length+10));
  assert.equal(trafficRouteClear(route,(x)=>x<85),false);
  const blocked=trafficRoute(visualStreet,true,[visualStreet,next],(x)=>x<57)!;
  assert.equal(blocked.segments.length,1);
});
test('traffic slows for a vehicle directly ahead but ignores adjacent and trailing traffic',()=>{
  assert.equal(trafficTargetSpeed(0,0,0,7,[{x:0,z:4}]),0);
  assert.equal(trafficTargetSpeed(0,0,0,7,[{x:4,z:4},{x:0,z:-4}]),7);
  const reduced=trafficTargetSpeed(0,0,0,7,[{x:0,z:9}]);
  assert.ok(reduced>0&&reduced<7);
});

import {citySoundMix,pedestrianYield,mayRecycleTraffic} from './cityImmersion';
import {extendTrafficRoute} from './trafficRoutes';
test('traffic extension joins the same lane without teleporting or reversing',()=>{
  const next:StreetSegment={id:'ext-next',ax:60,az:0,bx:100,bz:0,dx:1,dz:0,width:8,length:40};
  const initial=trafficRoute(visualStreet,true,[visualStreet],()=>true)!;
  const extension=extendTrafficRoute(initial,[visualStreet,next],()=>true)!;
  assert.ok(extension);
  const before=sampleTrafficRoute(initial,initial.length),after=sampleTrafficRoute(extension,0);
  assert.ok(Math.hypot(before.x-after.x,before.z-after.z)<.01);
  assert.ok(extension.length>30);
  assert.equal(extendTrafficRoute(initial,[visualStreet],()=>true),null);
  assert.equal(extendTrafficRoute(initial,[visualStreet,next],x=>x<55),null);
});
test('ambient city mix falls away with altitude and rain is weather-dependent',()=>{
  assert.ok(citySoundMix(80,false,false).street<citySoundMix(0,false,false).street);
  assert.equal(citySoundMix(0,false,false).rain,0);
  assert.ok(citySoundMix(0,true,false).rain>0);
  assert.ok(citySoundMix(0,false,true).street<citySoundMix(0,false,false).street);
});
test('pedestrians yield only to a nearby fast moving ground-level hero',()=>{
  assert.equal(pedestrianYield(2,0,8),0);
  assert.equal(pedestrianYield(2,8,8),1);
  assert.equal(pedestrianYield(2,0,1),1);
  assert.ok(pedestrianYield(4,0,8)>0&&pedestrianYield(4,0,8)<1);
});
test('finished traffic is recycled only away from the nearby player',()=>{
  assert.equal(mayRecycleTraffic(.1,.1,110),true);
  assert.equal(mayRecycleTraffic(.1,.1,10),false);
  assert.equal(mayRecycleTraffic(2,.1,110),false);
});

import {surfaceProfile,insideCrossStreet} from './citySurfaceLayout';
test('surface profiles distinguish terrain and building density',()=>{
  assert.equal(surfaceProfile([],0,.4),'waterfront');
  assert.equal(surfaceProfile([], .4,0),'green');
  assert.equal(surfaceProfile(Array.from({length:10},()=>({minY:0,maxY:100})),0,0),'highrise');
  assert.equal(surfaceProfile([{minY:10,maxY:30}],0,0),'neighbourhood');
});
test('road markings avoid crossing roads but not parallel road segments',()=>{
  const cross:StreetSegment={id:'cross-surface',ax:30,az:-30,bx:30,bz:30,dx:0,dz:1,width:8,length:60};
  assert.equal(insideCrossStreet(30,2,1,0,[cross]),true);
  assert.equal(insideCrossStreet(10,2,1,0,[cross]),false);
  assert.equal(insideCrossStreet(30,2,0,1,[cross]),false);
});

import {indexShoreEdges} from './shorelineLayout';
test('shoreline edges split cleanly at tile boundaries and preserve total length',()=>{
  const indexed=indexShoreEdges({v:1,rings:[[250,10,270,10,270,30,250,30]]});
  assert.ok(indexed.has('0_0')&&indexed.has('1_0'));
  const all=[...indexed.values()].flat();
  assert.ok(all.every(e=>Math.hypot(e.bx-e.ax,e.bz-e.az)<=8.001));
  const total=all.reduce((n,e)=>n+Math.hypot(e.bx-e.ax,e.bz-e.az),0);
  assert.ok(Math.abs(total-80)<.001);
});

test('indexed land sampling matches polygon membership across row boundaries',()=>{
  const sampler=createLandSampler({v:1,rings:[[-100,-100,100,-100,100,100,-100,100],[200,-300,300,-300,300,300,200,300]]});
  for(let x=-140;x<=340;x+=13)for(let z=-340;z<=340;z+=17){
    const expected=(x>=-100&&x<100&&z>=-100&&z<100)||(x>=200&&x<300&&z>=-300&&z<300);
    assert.equal(sampler(x,z),expected);
  }
});

import {createLandSampler} from './manhattanTerrain';


test('phase 2: aerial steering cannot create unlimited speed',()=>{
  const city=generateCityLayout();city.buildings=[];city.worldHalfSize=10000;
  const player=createInitialPlayerState({x:0,y:200,z:0},0);
  player.grounded=false;player.velocity={x:0,y:0,z:-30};
  for(let i=0;i<60;i++)stepPlayerPhysics(player,makeInput({moveZ:1}),city,1/60,[]);
  assert.ok(Math.hypot(player.velocity.x,player.velocity.z)<=30.01);
});

test('phase 2: a zip crossing a solid facade aborts without granting point launch',()=>{
  const city=generateCityLayout();
  city.buildings=[{...city.buildings[0],footprint:undefined,minX:-4,maxX:4,minZ:-5,maxZ:-4,minY:0,maxY:30,x:0,z:-4.5,width:8,depth:1,height:30}];
  const player=createInitialPlayerState({x:0,y:2,z:0},0);
  player.grounded=false;player.webZip.active=true;
  player.webZip.startPos={...player.position};player.webZip.target={x:0,y:2,z:-20};player.webZip.duration=.25;
  for(let i=0;i<20&&player.webZip.active;i++)stepPlayerPhysics(player,makeInput(),city,1/60,[]);
  assert.equal(player.webZip.active,false);
  assert.equal(player.webZip.isPointLaunchReady,false);
  assert.ok(player.position.z>-4,'Zip must stop before the obstruction');
});


test('phase 2: a smoothed camera boom cannot cross a facade',()=>{
  const city=generateCityLayout();
  city.buildings=[{...city.buildings[0],footprint:undefined,minX:-2,maxX:2,minY:0,maxY:10,minZ:3,maxZ:4,x:0,z:3.5,width:4,depth:1,height:10}];
  const safe=safeCameraPosition({x:0,y:2,z:0},{x:0,y:2,z:10},city);
  assert.ok(safe.z<3&&safe.z>0);
  assert.equal(safe.y,2);
});

test('phase 2: impact animations use simulation time and wait for delayed contact',()=>{
  const p=createInitialPlayerState({x:0,y:0,z:0},0);
  p.attackState={active:true,type:'web_strike',timer:.3,duration:.4,hitApplied:false,comboStep:1,comboResetTimer:1,targetId:'target'};
  assert.equal(attackClipProgress(p.attackState),.36);
  p.attackState.hitApplied=true;
  assert.ok(Math.abs(attackClipProgress(p.attackState)-.75)<.001);
  p.attackState.timer=2;
  assert.ok(attackClipProgress(p.attackState)<1);
  assert.ok(gameplayFov(120,false,true)<gameplayFov(120,false,false));
});

test('release: actor streaming hysteresis prevents distance-edge thrashing',()=>{
 const p={x:0,y:0,z:0},edge={x:100,y:0,z:0};
 assert.equal(actorWithinBudget(edge,p,false,false),false);
 assert.equal(actorWithinBudget(edge,p,true,false),true);
 assert.equal(actorWithinBudget({x:160,y:0,z:0},p,true,false),false);
 assert.equal(actorWithinBudget(edge,p,false,true),true);
});
test('release: render budget reduces resolution under load without rapid oscillation',()=>{
 const slow=renderScaleStep(1,1,0,20,false);assert.equal(slow.scale,.85);
 const fast=renderScaleStep(.85,1,0,60,false);assert.equal(fast.scale,.85);
 const recovered=renderScaleStep(.85,1,2,60,false);assert.ok(recovered.scale>.85);
 assert.equal(renderScaleStep(.6,1,0,20,false).scale,.6);
 assert.equal(renderScaleStep(.5,1,0,20,true).scale,.5);
});

test('polish: grounded camera frames the hero closely and opens for traversal and large heroes',()=>{
 const ground=cameraFraming(false,false,false,false,false,0);
 const swing=cameraFraming(false,true,false,false,false,100);
 const large=cameraFraming(true,false,false,true,false,0);
 assert.ok(ground.distance<6);
 assert.ok(swing.distance>ground.distance+3);
 assert.ok(large.distance>ground.distance);
 assert.ok(ground.shoulder>0);
 assert.equal(gameplayFov(0,false,false),58);
 assert.ok(gameplayFov(100,false,false)>gameplayFov(0,false,false));
});


test('streaming: collision-ready traversal does not wait for distant decorative tiles',()=>{
 const known=new Set<string>();for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)known.add(x+'_'+z);
 assert.deepEqual(traversalRequiredTiles(128,128,known),['0_0']);
 assert.equal(traversalTilesReady(128,128,known,new Set(['0_0'])),true);
 assert.equal(traversalTilesReady(245,128,known,new Set(['0_0'])),false);
 assert.equal(traversalTilesReady(245,128,known,new Set(['0_0','1_0'])),true);
 assert.equal(traversalTilesReady(9000,9000,known,new Set()),false);
});
test('streaming: collision tiles outrank look-ahead, and movement prioritizes forward tiles',()=>{
 const keys=['-1_0','1_0','0_0','0_1','0_-1','2_0'];
 const order=prioritizedCityTiles(keys,128,128,52,0);
 assert.equal(order[0],'0_0');
 assert.ok(order.indexOf('1_0')<order.indexOf('-1_0'));
 const edge=prioritizedCityTiles(keys,12,128,52,0);
 assert.ok(edge.indexOf('-1_0')<edge.indexOf('1_0'));
 assert.equal(streamingBuildBudget(true,false),1);
 assert.equal(streamingBuildBudget(false,false),2);
});

import {refreshBuildingIndex,nearbyBuildings} from './cityData';
import {raycastCity as indexedRaycast,getSupportHeightAt as indexedSupport} from './cityData';
test('streaming collision index preserves closest hits and rooftop support after rebuild',()=>{
 const city=generateCityLayout(),list=city.buildings,copy=[...list];
 refreshBuildingIndex(list);
 for(const origin of [{x:0,y:30,z:0},{x:80,y:12,z:70},{x:-90,y:70,z:90}]){
  for(const dir of [{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:-1},{x:.6,y:0,z:.8}]){
   assert.deepEqual(indexedRaycast(origin,dir,list,120),indexedRaycast(origin,dir,copy,120));
  }
  assert.equal(indexedSupport(origin.x,origin.z,origin.y,1,list),indexedSupport(origin.x,origin.z,origin.y,1,copy));
 }
 assert.ok(nearbyBuildings(list,0,0,32).length<list.length);
 const replacement={...list[0],minX:5000,maxX:5010,minZ:5000,maxZ:5010};
 list.splice(0,list.length,replacement);refreshBuildingIndex(list);
 assert.deepEqual(nearbyBuildings(list,5005,5005,1),[replacement]);
 assert.equal(nearbyBuildings(list,0,0,1).length,0);
});

import {normalizeAudioSettings,audioChannelGain} from './audioSettings';
test('audio channels clamp invalid settings and preserve independent volume and mute',()=>{
 const s=normalizeAudioSettings({master:.5,music:.2,effects:2,ambience:-1,dialogue:NaN,localVoice:true});
 assert.deepEqual(s,{master:.5,music:.2,effects:1,ambience:0,dialogue:1,localVoice:true});
 assert.equal(audioChannelGain(s,'music'),.1);
 assert.equal(audioChannelGain(s,'effects'),.5);
 assert.equal(audioChannelGain(s,'effects',true),0);
});

import {BOSS_FX,combatFxStyle,projectileFx,combatFxBudget} from './combatVfx';
test('combat FX profiles distinguish all seven villains and use the actual damage radius',()=>{
 const colors=Object.values(BOSS_FX).map(s=>s.primary);assert.equal(colors.length,7);assert.equal(new Set(colors).size,7);
 for(const source of ['vulture','rhino','venom','hulk','doom','shocker','lizard'] as const){
  const fx=combatFxStyle({type:'boss_slam',source,position:{x:0,y:0,z:0},radius:11});
  assert.equal(fx?.primary,BOSS_FX[source].primary);assert.equal(fx?.ring,11);
 }
 assert.equal(combatFxStyle({type:'crime_clear',position:{x:0,y:0,z:0}}),null);
 assert.notEqual(projectileFx({type:'plasma',source:'venom'}).color,projectileFx({type:'plasma',source:'doom'}).color);
 assert.ok(combatFxBudget(false,true).sparks<combatFxBudget(false,false).sparks);
 assert.equal(combatFxBudget(false,true).dust,0);
});

import {FX_ARTWORK,artworkLayers,artworkFrameIndex} from './vfxArtwork';
test('authored VFX sequences use supplied artwork for each playable hero and boss',()=>{
 assert.equal(new Set(FX_ARTWORK).size,35);
 const pos={x:0,y:0,z:0};
 for(const source of ['vulture','rhino','venom','hulk','doom','spiderman','hulkbuster'] as const){
  const layers=artworkLayers({type:source==='spiderman'?'melee_hit':source==='hulkbuster'?'repulsor_blast':'boss_claw',source,position:pos});
  assert.ok(layers.length>=1);for(const l of layers){assert.ok(l.frames.length>=1);assert.ok(l.frames.every(n=>FX_ARTWORK.includes(n)));assert.ok(l.duration>0);}
 }
 assert.equal(artworkFrameIndex(1,4),3);assert.equal(artworkFrameIndex(-1,4),0);
 assert.equal(artworkLayers({type:'boss_slam',source:'rhino',radius:8,position:pos})[0].size,16);
});

test('Spider-Man generated effect layers stay visible and distinguish web contact from punches',()=>{const position={x:0,y:0,z:0};const hit=artworkLayers({type:'melee_hit',source:'spiderman',position});const web=artworkLayers({type:'melee_hit',source:'spiderman',position,label:'WEBBED!'});assert.equal(hit[0].frames[0],'generated_impact');assert.ok(hit[0].size>=1.4&&hit[0].duration>=.25);assert.equal(web[0].frames[0],'generated_web_splat');assert.equal(artworkLayers({type:'web_shot',position,source:'spiderman'})[0].frames[0],'generated_web_bolt');});

import {cityActivity,crowdReaction,crowdSpeed,type CrowdReaction} from './cityImmersion';
test('street citizens react to nearby danger, retain flight state, and ignore rooftop activity',()=>{
 const idle:CrowdReaction={mood:'walk',remaining:0,cooldown:0,direction:1};
 const input={dt:.05,phase:.2,police:false,heroDistance:50,heroHeight:0,heroSpeed:0,threatDistance:8,threatAlong:3,threatHeight:0,atEnd:false};
 const panic=crowdReaction(idle,input);assert.equal(panic.mood,'flee');assert.equal(panic.direction,-1);
 assert.equal(crowdReaction(panic,{...input,threatDistance:50}).mood,'flee');
 assert.equal(crowdReaction(idle,{...input,threatHeight:20}).mood,'walk');
 assert.equal(crowdReaction(idle,{...input,police:true}).mood,'police');
 assert.equal(crowdReaction(idle,{...input,threatDistance:50,heroDistance:5}).mood,'observe');
 assert.equal(crowdReaction(idle,{...input,threatDistance:50,heroDistance:2,heroSpeed:8}).mood,'yield');
 assert.equal(crowdReaction(idle,{...input,threatDistance:50,atEnd:true}).direction,-1);
 assert.ok(crowdSpeed('flee',1.2,'sunset')>crowdSpeed('walk',1.2,'sunset'));
 assert.ok(cityActivity('rain',true).driveSpeed<cityActivity('sunset',true).driveSpeed);
 assert.ok(cityActivity('night',true).pedestrians<cityActivity('sunset',true).pedestrians);
});

import {chooseStreetTarget,moveStreetObject} from './streetInteraction';
test('ambient web interaction selects visible forward targets and never crosses solid obstacles',()=>{const o={x:0,y:0,z:0},f={x:0,y:0,z:-1};const targets=[{kind:'civilian' as const,position:{x:0,y:0,z:4}},{kind:'vehicle' as const,position:{x:0,y:0,z:-10}},{kind:'civilian' as const,position:{x:0,y:8,z:-2}}];assert.equal(chooseStreetTarget(targets,o,f,24,()=>true)?.kind,'vehicle');assert.equal(chooseStreetTarget(targets,o,f,24,()=>false),undefined);const moved=moveStreetObject(o,{x:8,y:0,z:0},8,.3,(x)=>x<2);assert.ok(moved.x>0&&moved.x<2);assert.deepEqual(moveStreetObject(o,{x:8,y:0,z:0},1,.3,()=>true),{x:1,y:0,z:0});});

import {safeTrafficAdvance,trafficLampState} from './trafficRoutes';
test('traffic cannot advance into a queued car and braking lights reflect actual deceleration',()=>{
 assert.ok(Math.abs(safeTrafficAdvance(12,.1,4.9)-.1)<1e-8);
 assert.equal(safeTrafficAdvance(12,.1,3),0);
 assert.ok(Math.abs(safeTrafficAdvance(12,.1,20)-1.2)<1e-8);
 assert.equal(trafficLampState(6,2,'sunset',false,0).brake,true);
 assert.equal(trafficLampState(6,6,'rain',false,0).head,true);
 assert.equal(trafficLampState(6,6,'sunset',false,0).tail,false);
});

import {socialPauseEligible,roadsideIncidentEligible,responseCruise} from './cityImmersion';
test('ambient street pauses and breakdown response stay bounded and avoid active combat',()=>{
 assert.equal(socialPauseEligible(1.8,30,'sunset',0),true);
 assert.equal(socialPauseEligible(1.8,30,'rain',0),false);
 assert.equal(socialPauseEligible(1.8,15,'sunset',0),false);
 assert.equal(roadsideIncidentEligible(50,5,30,false),true);
 assert.equal(roadsideIncidentEligible(5,5,30,false),false);
 assert.equal(roadsideIncidentEligible(50,5,30,true),false);
 assert.equal(responseCruise(8,6),0);
 assert.ok(responseCruise(20,6)>0&&responseCruise(20,6)<=7.2);
});
