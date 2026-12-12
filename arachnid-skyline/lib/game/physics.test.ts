import test from 'node:test';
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



test('wall crawl can move sideways without forced ascent and stop in a cling', () => {
  const city = generateCityLayout();
  const b = city.buildings.find(b => b.isClimbable && b.height >= 40)!;
  const player = createInitialPlayerState({x:b.minX-.551,y:b.minY+5,z:b.z},-Math.PI/2);
  player.wall.active=true;
  player.wall.buildingId=b.id;
  player.wall.normal={x:-1,y:0,z:0};
  player.wall.mode='climb';
  player.wall.stamina=100;
  player.grounded=false;
  const before={...player.position};
  stepPlayerPhysics(player,makeInput({moveX:1,cameraYaw:-Math.PI/2}),city,1/60,[]);
  assert.equal(player.wall.active,true);
  assert.equal(player.wall.mode,'climb');
  assert.ok(Math.abs(player.position.y-before.y)<.01);
  assert.ok(Math.abs(player.position.z-before.z)>.01);
  stepPlayerPhysics(player,makeInput(),city,1/60,[]);
  assert.equal(player.wall.active,true);
  assert.equal(player.velocity.y,0);
});

test('hard landing retains a dedicated animation briefly',()=>{
  const city=generateCityLayout();
  const player=createInitialPlayerState({x:0,y:.05,z:40},0);
  player.grounded=false;
  player.airTime=.8;
  player.velocity.y=-24;
  stepPlayerPhysics(player,makeInput(),city,1/60,[]);
  assert.equal(player.grounded,true);
  assert.equal(player.animState,'land_hard');
  stepPlayerPhysics(player,makeInput(),city,1/60,[]);
  assert.equal(player.animState,'land_hard');
});
