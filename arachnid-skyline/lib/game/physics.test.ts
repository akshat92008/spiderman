import test from 'node:test';
import { safeCameraPosition,attackClipProgress,gameplayFov } from './presentation';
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
