import type {
  AnimationState,
  BuildingAABB,
  CombatEvent,
  InputState,
  PlayerState,
  Vec3,
  ZipPoint,
} from './types';
import {
  addVec3,
  clamp,
  crossVec3,
  damp,
  dampAngle,
  distVec3,
  dotVec3,
  forwardFromYaw,
  horizLenVec3,
  lenVec3,
  normalizeVec3,
  rightFromYaw,
  scaleVec3,
  subVec3,
  vec3,
  yawFromDir,
} from './math';
import { CityLayout, getSupportHeightAt, raycastCity, RayHit, nearbyBuildings } from './cityData';
import { nearestFootprintEdge, footprintOverlaps } from './buildingFootprints';
import { SWING_RELEASE_SECONDS } from './spiderGait';

export const GRAVITY = -30;
export const WALK_SPEED = 7.5;
export const RUN_SPEED = 14.5;
export const SPRINT_SPEED = 22.0;
export const JUMP_VELOCITY = 14.8;
export const DOUBLE_JUMP_VELOCITY = 13.5;
export const WALL_RUN_SPEED = 19.5;
export const MAX_SWING_SPEED = 52.0; // ~116 mph peak dive-swing
export const MIN_WEB_ANCHOR_DIST = 9.0;
export const MAX_WEB_ANCHOR_DIST = 88.0;

export function createInitialPlayerState(spawnPos: Vec3, spawnYaw: number): PlayerState {
  return {
    activeHero: 'spiderman',
    position: { ...spawnPos },
    velocity: vec3(0, 0, 0),
    yaw: spawnYaw,
    pitch: 0,
    roll: 0,
    radius: 0.55,
    height: 1.85,
    grounded: true,
    isFlying: false,
    heroSpecialCooldown: 0,
    groundY: spawnPos.y,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    dodgeBufferTimer: 0,
    attackBufferTimer: 0,
    doubleJumpAvailable: true,
    hp: 100,
    maxHp: 100,
    focus: 35,
    webFluid: 100,
    maxWebFluid: 100,
    stamina: 100,
    swing: {
      active: false,
      hand: 'right',
      anchor: vec3(),
      anchorBuildingId: '',
      ropeLength: 20,
      minRopeLength: 7,
      maxRopeLength: 62,
      tension: 0,
      swingTime: 0,
      boostUsed: false,
      lastHand: 'left',
    },
    wall: {
      active: false,
      mode: 'vertical',
      normal: vec3(0, 0, 1),
      buildingId: '',
      stamina: 100,
      wallJumpCooldown: 0,
    },
    webZip: {
      active: false,
      target: vec3(),
      startPos: vec3(),
      progress: 0,
      duration: 0.35,
      isPointLaunchReady: false,
      pointLaunchWindow: 0,
    },
    diving: false,
    diveEnergy: 0,
    sliding: false,
    slideTimer: 0,
    dodging: false,
    dodgeTimer: 0,
    dodgeDir: vec3(0, 0, -1),
    perfectDodgeTimer: 0,
    invulnTimer: 0,
    vaultTimer: 0,
    trickTimer: 0,
    trickCount: 0,
    airTime: 0,
    blocksTraversedWithoutGround: 0,
    lastBlockKey: `${Math.floor(spawnPos.x / 70)}_${Math.floor(spawnPos.z / 70)}`,
    animState: 'idle',
    animTime: 0,
    attackState: {
      active: false,
      type: 'none',
      timer: 0,
      duration: 0,
      hitApplied: false,
      comboStep: 0,
      comboResetTimer: 0,
      targetId: null,
    },
    hitFlashTimer: 0,
    hitReactTimer: 0,
    distanceTraveled: 0,
    squashScale: vec3(1, 1, 1),
    candidateAnchor: null,
    candidateZipPoint: null,
    spiderSenseActive: false,
    spiderSenseIntensity: 0,
    spiderSenseSource: null,
  };
}

/**
 * Casts a structured fan of real rays against actual skyscrapers in the city to locate
 * the highest-quality physical web attachment anchor ahead and above the hero.
 * Never attaches to empty sky.
 */
export function findWebAnchor(
  player: PlayerState,
  cameraYaw: number,
  buildings: BuildingAABB[],
  preferredHand: 'left' | 'right'
): { point: Vec3; buildingId: string; hand: 'left' | 'right'; distance: number } | null {
  const origin: Vec3 = {
    x: player.position.x,
    y: player.position.y + 1.45,
    z: player.position.z,
  };

  const fwd = forwardFromYaw(cameraYaw);
  const right = rightFromYaw(cameraYaw);
  const handSign = preferredHand === 'right' ? 1 : -1;

  // Multi-angle ray fan covering forward-left, forward-right, high-overhead, and canyon walls
  const lateralAngles = [
    0.55 * handSign,
    0.85 * handSign,
    0.28 * handSign,
    1.15 * handSign,
    -0.55 * handSign,
    -0.85 * handSign,
    -0.28 * handSign,
    0.0,
  ];
  const elevationAngles = [0.58, 0.78, 0.42, 0.96];

  // Broad phase once for the entire fan, not once per individual ray.
  const nearby = nearbyBuildings(buildings,origin.x,origin.z,MAX_WEB_ANCHOR_DIST).filter(b=>{
    const dx=Math.max(b.minX-origin.x,0,origin.x-b.maxX);
    const dy=Math.max(b.minY-origin.y,0,origin.y-b.maxY);
    const dz=Math.max(b.minZ-origin.z,0,origin.z-b.maxZ);
    return dx*dx+dy*dy+dz*dz<=MAX_WEB_ANCHOR_DIST**2;
  });
  if(!nearby.length) return null;
  let bestHit: RayHit | null = null;
  let bestScore = -Infinity;
  let bestHand: 'left' | 'right' = preferredHand;

  for (let li = 0; li < lateralAngles.length; li++) {
    const lat = lateralAngles[li];
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    // Horizontal direction rotated by lateral angle
    const hx = fwd.x * cosLat + right.x * sinLat;
    const hz = fwd.z * cosLat + right.z * sinLat;

    for (let ei = 0; ei < elevationAngles.length; ei++) {
      const elev = elevationAngles[ei];
      const cosEl = Math.cos(elev);
      const sinEl = Math.sin(elev);

      const dir = normalizeVec3({
        x: hx * cosEl,
        y: sinEl,
        z: hz * cosEl,
      });

      const hit = raycastCity(origin, dir, nearby, MAX_WEB_ANCHOR_DIST);
      if (!hit || !hit.building.isSwingable) continue;
      if (hit.distance < MIN_WEB_ANCHOR_DIST) continue;

      const relY = hit.point.y - origin.y;
      if (relY < 4.5) continue; // Anchor must be above the hero for a real pendulum arc

      // Compute forward alignment of anchor relative to camera heading
      const toAnchor = subVec3(hit.point, origin);
      const fwdDot = toAnchor.x * fwd.x + toAnchor.z * fwd.z;
      if (fwdDot < -4) continue; // Never attach behind the player

      const sideDot = toAnchor.x * right.x + toAnchor.z * right.z;
      const chosenHand: 'left' | 'right' = sideDot >= 0 ? 'right' : 'left';

      // Ideal pendulum geometry scoring:
      // - Sweet spot rope length 20-48m
      // - Strong forward reach ahead of player (+10..+38m)
      // - Elevation 14-42m above hero
      // - Bonus for alternating hand
      const distPenalty = Math.abs(hit.distance - 32) * 0.65;
      const elevScore = clamp(relY, 5, 48) * 0.85;
      const fwdScore = clamp(fwdDot, 0, 42) * 1.25;
      const handBonus = chosenHand === preferredHand ? 8 : 0;
      const sidePenalty = Math.abs(Math.abs(sideDot) - 12) * 0.35;

      const score = fwdScore + elevScore + handBonus - distPenalty - sidePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestHit = hit;
        bestHand = chosenHand;
      }
    }
  }

  if (!bestHit) return null;

  return {
    point: bestHit.point,
    buildingId: bestHit.building.id,
    hand: bestHand,
    distance: bestHit.distance,
  };
}

/**
 * Finds the best forward rooftop ledge / crane / spire ZipPoint for Web Zip & Point Launch.
 */
export function findBestZipPoint(
  player: PlayerState,
  cameraYaw: number,
  zipPoints: ZipPoint[]
): ZipPoint | null {
  const fwd = forwardFromYaw(cameraYaw);
  let best: ZipPoint | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < zipPoints.length; i++) {
    const zp = zipPoints[i];
    const dx = zp.position.x - player.position.x;
    const dy = zp.position.y - (player.position.y + 1.2);
    const dz = zp.position.z - player.position.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 8 || d > 72) continue;

    const invD = 1 / d;
    const align = (dx * fwd.x + dz * fwd.z) * invD;
    if (align < 0.45) continue;

    const score = align * 55 - Math.abs(d - 30) * 0.6 + (dy > -5 ? 8 : -8);
    if (score > bestScore) {
      bestScore = score;
      best = zp;
    }
  }
  return best;
}

/**
 * Detects if the player is adjacent to a climbable building wall face.
 */
export function detectAdjacentWall(
  pos: Vec3,
  radius: number,
  buildings: BuildingAABB[]
): { building: BuildingAABB; normal: Vec3; topY: number } | null {
  const probe = radius + 0.48;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b.isClimbable) continue;
    if (pos.y + 0.4 > b.maxY || pos.y + 1.6 < b.minY) continue;

    if (
      pos.x >= b.minX - probe &&
      pos.x <= b.maxX + probe &&
      pos.z >= b.minZ - probe &&
      pos.z <= b.maxZ + probe
    ) {
      if(b.footprint){
        const edge=nearestFootprintEdge(pos.x,pos.z,b.footprint);
        if(edge.distance<=probe+.15)return {building:b,normal:edge.normal,topY:b.maxY};
        continue;
      }
      const distMinX = Math.abs(pos.x - b.minX);
      const distMaxX = Math.abs(pos.x - b.maxX);
      const distMinZ = Math.abs(pos.z - b.minZ);
      const distMaxZ = Math.abs(pos.z - b.maxZ);
      const minD = Math.min(distMinX, distMaxX, distMinZ, distMaxZ);
      if (minD > probe + 0.15) continue;

      let normal: Vec3;
      if (minD === distMinX) normal = { x: -1, y: 0, z: 0 };
      else if (minD === distMaxX) normal = { x: 1, y: 0, z: 0 };
      else if (minD === distMinZ) normal = { x: 0, y: 0, z: -1 };
      else normal = { x: 0, y: 0, z: 1 };

      return { building: b, normal, topY: b.maxY };
    }
  }
  return null;
}

/**
 * Resolves player capsule against city building AABBs & world boundary, returning wall collision normal if hit.
 */
export function resolveCityCollisions(
  player: PlayerState,
  city: CityLayout
): { hitWall: boolean; wallNormal: Vec3; landedHard: boolean; hitBuilding: BuildingAABB | null } {
  const r = player.radius;
  const h = player.height;
  let hitWall = false;
  let wallNormal = vec3(0, 0, 0);
  let hitBuilding: BuildingAABB | null = null;
  let landedHard = false;

  const prevVy = player.velocity.y;
  let supportY = 0;

  // Keep player inside playable waterfront + district bounds softly
  const maxBound = city.worldHalfSize - 4;
  const bounds=city.worldBounds??{minX:-maxBound,maxX:maxBound,minZ:-maxBound,maxZ:city.waterlineZ+26};
  if(player.position.x<bounds.minX+ (city.worldBounds?4:0)){player.position.x=bounds.minX+(city.worldBounds?4:0);player.velocity.x=Math.max(0,player.velocity.x);}
  if(player.position.x>bounds.maxX- (city.worldBounds?4:0)){player.position.x=bounds.maxX-(city.worldBounds?4:0);player.velocity.x=Math.min(0,player.velocity.x);}
  if(player.position.z<bounds.minZ+ (city.worldBounds?4:0)){player.position.z=bounds.minZ+(city.worldBounds?4:0);player.velocity.z=Math.max(0,player.velocity.z);}
  if(player.position.z>bounds.maxZ- (city.worldBounds?4:0)){player.position.z=bounds.maxZ-(city.worldBounds?4:0);player.velocity.z=Math.min(0,player.velocity.z);}

  supportY=city.groundHeightAt?.(player.position.x,player.position.z)??0;
  for (let i = 0; i < city.buildings.length; i++) {
    const b = city.buildings[i];
    if (
      player.position.x + r <= b.minX ||
      player.position.x - r >= b.maxX ||
      player.position.z + r <= b.minZ ||
      player.position.z - r >= b.maxZ
    ) {
      continue;
    }

    if(b.footprint && !footprintOverlaps(player.position.x,player.position.z,r,b.footprint)) continue;

    // Check if player is above or landing on rooftop
    if (player.position.y >= b.maxY - 1.35 && player.velocity.y <= 4) {
      if (b.maxY > supportY) supportY = b.maxY;
      continue;
    }

    if (player.position.y + h <= b.minY) continue;

    if(b.footprint){
      const edge=nearestFootprintEdge(player.position.x,player.position.z,b.footprint);
      if(!edge.inside&&edge.distance>=r)continue;
      let normal=edge.normal;
      if(!edge.inside&&edge.distance>1e-6)normal={x:(player.position.x-edge.x)/edge.distance,y:0,z:(player.position.z-edge.z)/edge.distance};
      player.position.x=edge.x+normal.x*(r+.001);
      player.position.z=edge.z+normal.z*(r+.001);
      const inward=player.velocity.x*normal.x+player.velocity.z*normal.z;
      if(inward<0){player.velocity.x-=inward*normal.x;player.velocity.z-=inward*normal.z;}
      hitWall=true;hitBuilding=b;wallNormal=normal;continue;
    }

    // Lateral push-out along minimum penetration axis
    const penLeft = player.position.x + r - b.minX;
    const penRight = b.maxX - (player.position.x - r);
    const penFront = player.position.z + r - b.minZ;
    const penBack = b.maxZ - (player.position.z - r);
    const minPen = Math.min(penLeft, penRight, penFront, penBack);

    hitWall = true;
    hitBuilding = b;

    if (minPen === penLeft) {
      player.position.x = b.minX - r;
      wallNormal = { x: -1, y: 0, z: 0 };
      if (player.velocity.x > 0) player.velocity.x = 0;
    } else if (minPen === penRight) {
      player.position.x = b.maxX + r;
      wallNormal = { x: 1, y: 0, z: 0 };
      if (player.velocity.x < 0) player.velocity.x = 0;
    } else if (minPen === penFront) {
      player.position.z = b.minZ - r;
      wallNormal = { x: 0, y: 0, z: -1 };
      if (player.velocity.z > 0) player.velocity.z = 0;
    } else {
      player.position.z = b.maxZ + r;
      wallNormal = { x: 0, y: 0, z: 1 };
      if (player.velocity.z < 0) player.velocity.z = 0;
    }
  }

  // Also check general rooftop support if slightly outside collision loop
  const extraSupport = getSupportHeightAt(
    player.position.x,
    player.position.z,
    player.position.y,
    r * 0.85,
    city.buildings
  );
  if (extraSupport > supportY) supportY = extraSupport;

  // Waterline safety bounce if player drops into harbor water south of seawall
  if (city.mapKind !== 'manhattan-preview' && player.position.z > city.waterlineZ + 2 && supportY === 0 && player.position.y <= 0.3) {
    player.position.y = 0.6;
    player.velocity.y = 14.5; // acrobatic water-skim bounce!
    player.velocity.z = Math.min(player.velocity.z, -10);
    player.grounded = false;
    player.doubleJumpAvailable = true;
    return { hitWall, wallNormal, landedHard: false, hitBuilding };
  }

  player.groundY = supportY;
  if (player.position.y <= supportY + 0.04 && player.velocity.y <= 0.5 && !player.wall.active) {
    const wasAirborne = !player.grounded && player.airTime > 0.28;
    player.position.y = supportY;
    player.velocity.y = 0;
    player.grounded = true;
    player.coyoteTimer = 0.12;
    player.doubleJumpAvailable = true;
    player.diving = false;
    player.airTime = 0;
    player.blocksTraversedWithoutGround = 0;
    const hardThreshold = player.activeHero === 'hulk' ? -13.5 : -18;
    if (wasAirborne && prevVy < hardThreshold) {
      landedHard = true;
      player.animState='land_hard';player.animTime=0;
      player.squashScale = { x: 1.24, y: 0.74, z: 1.24 };
    } else if (wasAirborne) {
      if (player.activeHero === 'spiderman') { player.animState='land_hard'; player.animTime=0; }
      player.squashScale = { x: 1.14, y: 0.86, z: 1.14 };
    }
  } else if (player.position.y > supportY + 0.15) {
    player.grounded = false;
  }

  return { hitWall, wallNormal, landedHard, hitBuilding };
}

/**
 * Initiates a genuine physics-based web swing attached to a real building surface.
 */
export function tryStartSwing(
  player: PlayerState,
  cameraYaw: number,
  city: CityLayout,
  events: CombatEvent[]
): boolean {
  const nextHand: 'left' | 'right' = player.swing.lastHand === 'right' ? 'left' : 'right';
  const found = findWebAnchor(player, cameraYaw, city.buildings, nextHand);
  if (!found) return false;

  // If grounded, give an athletic initial leap so the pendulum clears the pavement immediately
  if (player.grounded) {
    player.position.y += 0.35;
    player.velocity.y = Math.max(player.velocity.y, 10.5);
    const fwd = forwardFromYaw(cameraYaw);
    player.velocity.x += fwd.x * 6;
    player.velocity.z += fwd.z * 6;
    player.grounded = false;
  }

  // Exit wall run cleanly
  player.wall.active = false;
  player.webZip.active = false;
  player.sliding = false;

  // Convert stored aerial dive energy into explosive swing momentum!
  if (player.diveEnergy > 0.05) {
    const fwd = forwardFromYaw(cameraYaw);
    const boost = 14 * player.diveEnergy;
    player.velocity.x += fwd.x * boost;
    player.velocity.z += fwd.z * boost;
    player.diveEnergy = 0;
  }
  player.diving = false;

  const currentDist = distVec3(player.position, found.point);
  // Clamp rope length so player never scrapes ground mid-swing if anchored high
  const maxSafeRope = Math.max(10, found.point.y - player.groundY - 2.4);
  const ropeLen = clamp(currentDist * 0.94, 9.0, Math.min(54.0, maxSafeRope));

  player.swing.active = true;
  player.swing.hand = found.hand;
  player.swing.lastHand = found.hand;
  player.swing.anchor = { ...found.point };
  player.swing.anchorBuildingId = found.buildingId;
  player.swing.ropeLength = ropeLen;
  player.swing.minRopeLength = 8.0;
  player.swing.maxRopeLength = Math.min(58.0, maxSafeRope + 4);
  player.swing.tension = 0;
  player.swing.swingTime = 0;
  player.swing.boostUsed = false;
  player.doubleJumpAvailable = true;

  events.push({
    type: 'swing_attach',
    position: { ...found.point },
    intensity: 1,
  });

  return true;
}

/**
 * Releases the active web swing while preserving momentum and launching along the natural tangent arc.
 */
export function releaseSwing(
  player: PlayerState,
  withJumpBoost: boolean,
  events: CombatEvent[]
): void {
  if (!player.swing.active) return;

  const speed = horizLenVec3(player.velocity);
  // Natural arc release upward kick proportional to forward swing speed
  const arcBonusY = withJumpBoost
    ? clamp(10.5 + speed * 0.28, 11.5, 22.0)
    : clamp(4.2 + speed * 0.16, 4.5, 13.0);

  if (player.velocity.y < arcBonusY) {
    player.velocity.y = Math.max(player.velocity.y + 4.5, arcBonusY);
  } else if (withJumpBoost) {
    player.velocity.y += 5.5;
  }

  // Slight forward release pop to reward timing at the bottom/upswing of the arc
  if (speed > 6) {
    const boostMult = withJumpBoost ? 1.14 : 1.06;
    player.velocity.x *= boostMult;
    player.velocity.z *= boostMult;
  }

  player.swing.active = false;
  player.swing.tension = 0;
  if(player.activeHero==='spiderman'){player.animState='swing_release';player.animTime=0;}
  player.doubleJumpAvailable = true;
  player.squashScale = { x: 0.86, y: 1.18, z: 0.86 };

  events.push({
    type: 'swing_release',
    position: { ...player.position },
    intensity: clamp(speed / 30, 0.4, 1.5),
  });
}

/**
 * Steps the complete physics, web-swinging, wall-running, parkour, and animation state machine.
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: InputState,
  city: CityLayout,
  dt: number,
  events: CombatEvent[]
): void {
  const prevX = player.position.x;
  const prevZ = player.position.z;

  // Tick timers
  player.animTime += dt;
  if (player.coyoteTimer > 0) player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  if (player.jumpBufferTimer > 0) player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  if (player.dodgeBufferTimer > 0)
    player.dodgeBufferTimer = Math.max(0, player.dodgeBufferTimer - dt);
  if (player.attackBufferTimer > 0)
    player.attackBufferTimer = Math.max(0, player.attackBufferTimer - dt);
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.perfectDodgeTimer > 0)
    player.perfectDodgeTimer = Math.max(0, player.perfectDodgeTimer - dt);
  if (player.hitFlashTimer > 0) player.hitFlashTimer = Math.max(0, player.hitFlashTimer - dt);
  if (player.hitReactTimer > 0) player.hitReactTimer = Math.max(0, player.hitReactTimer - dt);
  if (player.vaultTimer > 0) player.vaultTimer = Math.max(0, player.vaultTimer - dt);
  if (player.trickTimer > 0) player.trickTimer = Math.max(0, player.trickTimer - dt);
  if (player.wall.wallJumpCooldown > 0)
    player.wall.wallJumpCooldown = Math.max(0, player.wall.wallJumpCooldown - dt);
  if (player.webZip.pointLaunchWindow > 0) {
    player.webZip.pointLaunchWindow = Math.max(0, player.webZip.pointLaunchWindow - dt);
    if (player.webZip.pointLaunchWindow === 0) player.webZip.isPointLaunchReady = false;
  }

  // Regenerate web fluid & stamina passively
  player.webFluid = clamp(player.webFluid + dt * 11, 0, player.maxWebFluid);
  player.stamina = clamp(player.stamina + dt * 20, 0, 100);

  // Exponentially relax squash-and-stretch back to (1,1,1)
  player.squashScale.x = damp(player.squashScale.x, 1, 12, dt);
  player.squashScale.y = damp(player.squashScale.y, 1, 12, dt);
  player.squashScale.z = damp(player.squashScale.z, 1, 12, dt);

  // Buffer inputs
  if (input.jumpPressed) player.jumpBufferTimer = 0.14;
  if (input.dodgePressed) player.dodgeBufferTimer = 0.14;
  if (input.attackPressed) player.attackBufferTimer = 0.14;

  if (player.heroSpecialCooldown && player.heroSpecialCooldown > 0) {
    player.heroSpecialCooldown = Math.max(0, player.heroSpecialCooldown - dt);
  }

  // Continuously update HUD candidate web anchor & zip point previews (Spider-Man only)
  if (player.activeHero === 'spiderman') {
    const nextHand: 'left' | 'right' = player.swing.lastHand === 'right' ? 'left' : 'right';
    const previewAnchor = findWebAnchor(player, input.cameraYaw, city.buildings, nextHand);
    player.candidateAnchor = previewAnchor ? previewAnchor.point : null;
    player.candidateZipPoint = findBestZipPoint(player, input.cameraYaw, city.zipPoints);
  } else {
    player.candidateAnchor = null;
    player.candidateZipPoint = null;
    player.swing.active = false;
    player.wall.active = false;
    player.webZip.active = false;
  }

  // Desired world movement direction from camera yaw + WASD
  const camFwd = forwardFromYaw(input.cameraYaw);
  const camRight = rightFromYaw(input.cameraYaw);
  const moveInputMag = Math.min(1, Math.hypot(input.moveX, input.moveZ));
  const desiredDir =
    moveInputMag > 0.05
      ? normalizeVec3({
          x: camFwd.x * input.moveZ + camRight.x * input.moveX,
          y: 0,
          z: camFwd.z * input.moveZ + camRight.z * input.moveX,
        })
      : vec3(0, 0, 0);

  // --- 0A. HULKBUSTER MARK 44: 3D JET-HOVER & SUPERSONIC THRUSTER FLIGHT ---
  if (player.activeHero === 'hulkbuster') {
    if (input.jumpHeld || input.swingHeld) {
      player.isFlying = true;
      player.grounded = false;
    } else if (player.grounded) {
      player.isFlying = false;
    }

    if (player.isFlying) {
      const flightSpeed = input.sprintHeld || input.swingHeld ? 36.0 : 21.0;
      const steerDir = moveInputMag > 0.08 ? desiredDir : input.swingHeld ? camFwd : vec3(0, 0, 0);
      const targetVx = steerDir.x * flightSpeed;
      const targetVz = steerDir.z * flightSpeed;
      let targetVy = 0;
      if (input.jumpHeld) targetVy = 15.0;
      else if (input.diveHeld) targetVy = -20.0;
      else if (input.swingHeld) targetVy = clamp(-input.cameraPitch * 18.0, -10, 14);
      else targetVy = -1.2; // Gentle repulsor hover settle

      player.velocity.x = damp(player.velocity.x, targetVx, 6.5, dt);
      player.velocity.y = damp(player.velocity.y, targetVy, 7.5, dt);
      player.velocity.z = damp(player.velocity.z, targetVz, 6.5, dt);

      if (moveInputMag > 0.08 || input.swingHeld) {
        const flyYaw = yawFromDir(steerDir.x, steerDir.z);
        player.yaw = dampAngle(player.yaw, flyYaw, 10, dt);
        const turnRoll = clamp(input.moveX * -0.55, -0.55, 0.55);
        player.roll = damp(player.roll, turnRoll, 8, dt);
      } else {
        player.roll = damp(player.roll, 0, 8, dt);
      }

      player.position.x += player.velocity.x * dt;
      player.position.y = clamp(player.position.y + player.velocity.y * dt, 0, 130);
      player.position.z += player.velocity.z * dt;
      player.distanceTraveled += Math.hypot(player.position.x - prevX, player.position.z - prevZ);

      const col = resolveCityCollisions(player, city);
      if (col.landedHard || (player.grounded && input.diveHeld)) {
        player.isFlying = false;
        events.push({ type: 'hulk_smash', position: { ...player.position }, intensity: 1.8 });
      }
      updateAnimationState(player, input, dt);
      return;
    }
  }

  // --- 0B. HULK: COLOSSAL SUPER-LEAP (RMB/C or Space from ground) ---
  if (player.activeHero === 'hulk' && (input.swingPressed || (player.jumpBufferTimer > 0 && player.grounded))) {
    if (player.grounded || player.doubleJumpAvailable) {
      const leapDir = moveInputMag > 0.1 ? desiredDir : camFwd;
      const isSuper = input.swingPressed || input.sprintHeld;
      player.jumpBufferTimer = 0;
      player.grounded = false;
      if (!player.grounded) player.doubleJumpAvailable = false;
      player.velocity.x = leapDir.x * (isSuper ? 29.0 : 18.0);
      player.velocity.z = leapDir.z * (isSuper ? 29.0 : 18.0);
      player.velocity.y = isSuper ? 26.5 : 19.5;
      player.yaw = yawFromDir(leapDir.x, leapDir.z);
      player.squashScale = { x: 0.85, y: 1.24, z: 0.85 };
      events.push({
        type: 'jump',
        position: { ...player.position },
        intensity: 1.5,
        label: isSuper ? 'GAMMA SUPER-LEAP' : undefined,
      });
    }
  }

  // --- 1. POINT LAUNCH (Space immediately after Web Zip arrival) ---
  if (player.activeHero === 'spiderman' && player.webZip.isPointLaunchReady && player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = 0;
    player.webZip.isPointLaunchReady = false;
    player.webZip.pointLaunchWindow = 0;
    const launchDir = moveInputMag > 0.1 ? desiredDir : camFwd;
    player.velocity.x = launchDir.x * 29;
    player.velocity.z = launchDir.z * 29;
    player.velocity.y = 22.5;
    player.grounded = false;
    player.doubleJumpAvailable = true;
    player.focus = clamp(player.focus + 10, 0, 100);
    player.squashScale = { x: 0.82, y: 1.24, z: 0.82 };
    events.push({
      type: 'point_launch',
      position: { ...player.position },
      intensity: 1.2,
      label: 'POINT LAUNCH',
    });
  }

  // --- 2. WEB ZIP (E key — Spider-Man only) ---
  if (player.activeHero === 'spiderman' && input.webZipPressed && !player.webZip.active) {
    let zipTarget: Vec3 | null = null;
    if (player.candidateZipPoint) {
      zipTarget = { ...player.candidateZipPoint.position };
    } else {
      // Zip forward along camera look direction (slingshot web zip!)
      const dir = normalizeVec3({ x: camFwd.x, y: 0.25, z: camFwd.z });
      const rayHit = raycastCity(
        { x: player.position.x, y: player.position.y + 1.4, z: player.position.z },
        dir,
        city.buildings,
        48
      );
      if (rayHit) {
        zipTarget = {
          x: rayHit.point.x + rayHit.normal.x * 0.9,
          y: Math.min(rayHit.building.maxY + 0.1, rayHit.point.y + 0.5),
          z: rayHit.point.z + rayHit.normal.z * 0.9,
        };
      } else {
        // Air web-zip dash forward
        player.swing.active = false;
        player.wall.active = false;
        player.velocity.x = camFwd.x * 30;
        player.velocity.z = camFwd.z * 30;
        player.velocity.y = Math.max(player.velocity.y, 10);
        player.grounded = false;
        events.push({ type: 'web_zip', position: { ...player.position }, intensity: 0.8 });
      }
    }

    if (zipTarget) {
      player.swing.active = false;
      player.wall.active = false;
      player.diving = false;
      player.webZip.active = true;
      player.webZip.startPos = { ...player.position };
      player.webZip.target = zipTarget;
      const d = distVec3(player.position, zipTarget);
      player.webZip.duration = clamp(d / 64, 0.2, 0.55);
      player.webZip.progress = 0;
      player.yaw = yawFromDir(zipTarget.x - player.position.x, zipTarget.z - player.position.z);
      events.push({ type: 'web_zip', position: { ...zipTarget }, intensity: 1 });
    }
  }

  if (player.webZip.active) {
    const previous={...player.position};
    player.webZip.progress += dt / player.webZip.duration;
    const t = clamp(player.webZip.progress, 0, 1);
    // Ease-out cubic with slight upward arc
    const ease = 1 - Math.pow(1 - t, 3);
    const arcY = Math.sin(t * Math.PI) * 2.2;
    player.position.x =
      player.webZip.startPos.x + (player.webZip.target.x - player.webZip.startPos.x) * ease;
    player.position.y =
      player.webZip.startPos.y +
      (player.webZip.target.y - player.webZip.startPos.y) * ease +
      arcY;
    player.position.z =
      player.webZip.startPos.z + (player.webZip.target.z - player.webZip.startPos.z) * ease;

    // Sweep the travelled segment, so a fast eased zip cannot pass through a facade.
    const delta=subVec3(player.position,previous), travel=lenVec3(delta);
    const origin={...previous,y:previous.y+player.height*.5};
    const obstacle=travel>.001?raycastCity(origin,scaleVec3(delta,1/travel),city.buildings,travel):null;
    if(obstacle){
      const safe=Math.max(0,obstacle.distance-player.radius-.05);
      player.position=addVec3(previous,scaleVec3(delta,safe/travel));
      player.webZip.active=false;player.webZip.isPointLaunchReady=false;
      player.webZip.pointLaunchWindow=0;player.velocity=vec3();
      resolveCityCollisions(player,city);
      updateAnimationState(player,input,dt);
      return;
    }
    player.distanceTraveled+=Math.hypot(player.position.x-previous.x,player.position.z-previous.z);
    if (t >= 1) {
      player.webZip.active = false;
      player.webZip.isPointLaunchReady = true;
      player.webZip.pointLaunchWindow = 0.5;
      const zipDir = normalizeVec3(subVec3(player.webZip.target, player.webZip.startPos));
      player.velocity.x = zipDir.x * 14;
      player.velocity.z = zipDir.z * 14;
      player.velocity.y = 4.5;
      player.doubleJumpAvailable = true;
    }
    resolveCityCollisions(player, city);
    updateAnimationState(player, input, dt);
    return;
  }

  // --- 3. DODGE ROLL / AERIAL EVADE (Alt) ---
  if (player.dodgeBufferTimer > 0 && !player.dodging && !player.swing.active && !(player.attackState.active&&player.attackState.type==='finisher'&&!player.attackState.hitApplied)) {
    player.dodgeBufferTimer = 0;
    player.dodging = true;
    player.dodgeTimer = 0.34;
    player.invulnTimer = Math.max(player.invulnTimer, 0.32);
    player.attackState.active = false; // responsive animation cancel!
    player.wall.active = false;

    const dir = moveInputMag > 0.1 ? desiredDir : forwardFromYaw(player.yaw);
    player.dodgeDir = dir;
    player.yaw = yawFromDir(dir.x, dir.z);
    player.velocity.x = dir.x * 23;
    player.velocity.z = dir.z * 23;
    if (!player.grounded) {
      player.velocity.y = Math.max(player.velocity.y, 4.5);
    }

    // Trigger Perfect Dodge if spider-sense danger is active!
    if (player.spiderSenseActive) {
      player.perfectDodgeTimer = 1.6;
      player.focus = clamp(player.focus + 18, 0, 100);
      events.push({
        type: 'perfect_dodge',
        position: { ...player.position },
        intensity: 1.4,
        label: 'PERFECT DODGE',
      });
    }
  }

  if (player.dodging) {
    player.dodgeTimer -= dt;
    player.velocity.x = damp(player.velocity.x, player.dodgeDir.x * 12, 5, dt);
    player.velocity.z = damp(player.velocity.z, player.dodgeDir.z * 12, 5, dt);
    if (!player.grounded) {
      player.velocity.y += GRAVITY * 0.65 * dt;
    }
    player.position.x += player.velocity.x * dt;
    player.position.y += player.velocity.y * dt;
    player.position.z += player.velocity.z * dt;
    if (player.dodgeTimer <= 0) {
      player.dodging = false;
    }
    resolveCityCollisions(player, city);
    updateAnimationState(player, input, dt);
    return;
  }

  // --- 4. WEB SWING INPUT HANDLING (Right Mouse / AltSwing — Spider-Man only) ---
  if (player.activeHero === 'spiderman') {
    // A held swing button used to reattach on the very next tick after
    // jumping. A deliberate new press can always start the next swing.
    const releasing=player.animState==='swing_release'&&player.animTime<SWING_RELEASE_SECONDS;
    if (input.swingHeld && !player.swing.active && (!releasing||input.swingPressed)) {
      tryStartSwing(player, input.cameraYaw, city, events);
    } else if (!input.swingHeld && player.swing.active) {
      // Releasing the web and jumping together is one launch, not a
      // release followed by a second jump in the same simulation step.
      const boosted=player.jumpBufferTimer>0;
      if(boosted)player.jumpBufferTimer=0;
      releaseSwing(player, boosted, events);
    }
  }

  // --- 5. ACTIVE PHYSICS-BASED WEB SWINGING ---
  if (player.swing.active) {
    player.swing.swingTime += dt;
    player.airTime += dt;

    // Jump while swinging -> Acrobatic Swing Release Launch!
    if (player.jumpBufferTimer > 0) {
      player.jumpBufferTimer = 0;
      releaseSwing(player, true, events);
    } else {
      // Apply gravity
      player.velocity.y += GRAVITY * dt;

      // Vector from anchor to player
      const toPlayer = subVec3(player.position, player.swing.anchor);
      const dist = lenVec3(toPlayer);
      const radial = dist > 0.01 ? scaleVec3(toPlayer, 1 / dist) : vec3(0, -1, 0);

      // Dynamic variable rope length:
      // - Slight reel-in on Shift boost or if player is dangerously close to street level
      if (input.sprintHeld && !player.swing.boostUsed && player.swing.swingTime > 0.12) {
        player.swing.boostUsed = true;
        const boostDir = moveInputMag > 0.1 ? desiredDir : camFwd;
        // Project boostDir onto tangent plane perpendicular to rope
        const radComp = dotVec3(boostDir, radial);
        const tangentBoost = normalizeVec3(subVec3(boostDir, scaleVec3(radial, radComp)));
        player.velocity.x += tangentBoost.x * 13.5;
        player.velocity.y += tangentBoost.y * 8.0 + 2.5;
        player.velocity.z += tangentBoost.z * 13.5;
        player.swing.ropeLength = Math.max(
          player.swing.minRopeLength,
          player.swing.ropeLength - 3.5
        );
        events.push({
          type: 'swing_boost',
          position: { ...player.position },
          intensity: 1.1,
        });
      }

      // Low-altitude ground skim cushion (prevents smacking asphalt during dramatic street swings)
      if (player.position.y < player.groundY + 4.2 && player.swing.anchor.y > player.groundY + 12) {
        player.swing.ropeLength = damp(
          player.swing.ropeLength,
          Math.max(player.swing.minRopeLength, player.swing.anchor.y - (player.groundY + 3.6)),
          9,
          dt
        );
        if (player.velocity.y < 0) {
          player.velocity.y = damp(player.velocity.y, 1.5, 10, dt);
        }
      }

      // Tangential swing pumping & player steering
      const steerDir = moveInputMag > 0.08 ? desiredDir : camFwd;
      const steerRad = dotVec3(steerDir, radial);
      const tangentSteer = normalizeVec3(subVec3(steerDir, scaleVec3(radial, steerRad)));

      // Stronger pumping near bottom of pendulum arc (radial.y near -1)
      const bottomFactor = clamp(-radial.y, 0.25, 1.0);
      const pumpAccel = (input.sprintHeld ? 34 : 24) * bottomFactor * (moveInputMag > 0.08 ? 1 : 0.45);
      player.velocity.x += tangentSteer.x * pumpAccel * dt;
      player.velocity.y += tangentSteer.y * pumpAccel * 0.55 * dt;
      player.velocity.z += tangentSteer.z * pumpAccel * dt;

      // Subtle lateral corner-swing carving when steering left/right
      if (Math.abs(input.moveX) > 0.1) {
        player.velocity.x += camRight.x * input.moveX * 14 * dt;
        player.velocity.z += camRight.z * input.moveX * 14 * dt;
      }

      // Mild aerodynamic drag
      const speed = lenVec3(player.velocity);
      if (speed > MAX_SWING_SPEED) {
        const s = MAX_SWING_SPEED / speed;
        player.velocity.x *= s;
        player.velocity.y *= s;
        player.velocity.z *= s;
      } else {
        const drag = Math.exp(-0.14 * dt);
        player.velocity.x *= drag;
        player.velocity.y *= drag;
        player.velocity.z *= drag;
      }

      // Integrate tentative position
      player.position.x += player.velocity.x * dt;
      player.position.y += player.velocity.y * dt;
      player.position.z += player.velocity.z * dt;

      // Enforce genuine pendulum rope constraint (distance <= ropeLength)
      const nextToPlayer = subVec3(player.position, player.swing.anchor);
      const nextDist = lenVec3(nextToPlayer);
      if (nextDist > player.swing.ropeLength && nextDist > 0.01) {
        const nRad = scaleVec3(nextToPlayer, 1 / nextDist);
        player.position.x = player.swing.anchor.x + nRad.x * player.swing.ropeLength;
        player.position.y = player.swing.anchor.y + nRad.y * player.swing.ropeLength;
        player.position.z = player.swing.anchor.z + nRad.z * player.swing.ropeLength;

        // Cancel outward radial velocity -> converts gravity drop cleanly into tangential swing speed!
        const vOut = dotVec3(player.velocity, nRad);
        if (vOut > 0) {
          player.velocity.x -= nRad.x * vOut;
          player.velocity.y -= nRad.y * vOut;
          player.velocity.z -= nRad.z * vOut;
        }
        const tanSpeedSq = lenVec3(player.velocity) ** 2;
        player.swing.tension = clamp(
          tanSpeedSq / Math.max(8, player.swing.ropeLength) / 25,
          0.15,
          1.5
        );
      } else {
        player.swing.tension = 0.08;
      }

      // Auto-release if swung way past the anchor (anchor now far behind + player rising high)
      const anchorBehind =
        (player.swing.anchor.x - player.position.x) * camFwd.x +
        (player.swing.anchor.z - player.position.z) * camFwd.z;
      if (player.swing.swingTime > 0.45 && anchorBehind < -18 && player.velocity.y > 10) {
        releaseSwing(player, false, events);
      }

      // Face along swing velocity vector with expressive banking roll
      const hSpeed = horizLenVec3(player.velocity);
      if (hSpeed > 2) {
        const targetYaw = yawFromDir(player.velocity.x, player.velocity.z);
        player.yaw = dampAngle(player.yaw, targetYaw, 10, dt);
      }
      const swingRoll = clamp(
        dotVec3(rightFromYaw(player.yaw), radial) * 0.85,
        -0.55,
        0.55
      );
      player.roll = damp(player.roll, swingRoll, 8, dt);
      player.pitch = damp(player.pitch, clamp(player.velocity.y * 0.025, -0.45, 0.55), 8, dt);

      const col = resolveCityCollisions(player, city);
      if(player.grounded||distVec3(player.position,player.swing.anchor)>player.swing.ropeLength+.25)player.swing.active=false;
      // Smooth transition from swinging directly into wall running when brushing a skyscraper!
      if (col.hitWall && col.hitBuilding?.isClimbable && input.sprintHeld && player.position.y > player.groundY+2.5) {
        player.swing.active = false;
        enterWallRun(player, col.hitBuilding, col.wallNormal, desiredDir, events);
      }

      trackAirBlocks(player);
      updateAnimationState(player, input, dt);
      return;
    }
  }

  // --- 6. ACTIVE WALL RUNNING & WALL CLIMBING ---
  if (player.wall.active) {
    const wallAdj = detectAdjacentWall(player.position, player.radius + 0.3, city.buildings);
    if (!wallAdj || player.wall.stamina <= 0) {
      // Reached top of building -> Ledge Vault onto rooftop!
      if (wallAdj === null && player.velocity.y > 2) {
        player.wall.active = false;
        player.vaultTimer = 0.34;
        const intoWall = scaleVec3(player.wall.normal, -1);
        player.velocity.x = intoWall.x * 11;
        player.velocity.z = intoWall.z * 11;
        player.velocity.y = 9.5;
        player.doubleJumpAvailable = true;
      } else {
        player.wall.active = false;
      }
    } else {
      player.wall.normal = wallAdj.normal;
      player.wall.buildingId = wallAdj.building.id;
      player.doubleJumpAvailable = true;

      // Wall Jump!
      if (player.jumpBufferTimer > 0) {
        player.jumpBufferTimer = 0;
        player.wall.active = false;
        player.wall.wallJumpCooldown = 0.26;
        const jumpDir = normalizeVec3({
          x: wallAdj.normal.x * 0.85 + camFwd.x * 0.55,
          y: 0,
          z: wallAdj.normal.z * 0.85 + camFwd.z * 0.55,
        });
        player.velocity.x = jumpDir.x * 19;
        player.velocity.z = jumpDir.z * 19;
        player.velocity.y = 16.5;
        player.yaw = yawFromDir(jumpDir.x, jumpDir.z);
        player.squashScale = { x: 0.85, y: 1.2, z: 0.85 };
        events.push({ type: 'jump', position: { ...player.position }, intensity: 0.9 });
      } else if (player.position.y + 1.4 >= wallAdj.topY && input.moveZ > 0) {
        // Automatic Rooftop Ledge Vault!
        player.wall.active = false;
        player.vaultTimer = 0.36;
        const intoRoof = scaleVec3(wallAdj.normal, -1);
        player.position.y = wallAdj.topY + 0.15;
        player.position.x += intoRoof.x * 1.1;
        player.position.z += intoRoof.z * 1.1;
        player.velocity.x = intoRoof.x * 14;
        player.velocity.z = intoRoof.z * 14;
        player.velocity.y = 8.5;
      } else {
        // Determine vertical vs horizontal wall run
        const wallTangent = crossVec3(vec3(0, 1, 0), wallAdj.normal);
        const sideDot = dotVec3(desiredDir, wallTangent);
        const intoDot = dotVec3(desiredDir, scaleVec3(wallAdj.normal, -1));

        if (moveInputMag < 0.08) {
          // Wall cling / slow climb hold
          player.wall.mode = 'climb';
          player.velocity.x = 0;
          player.velocity.y = 0;
          player.velocity.z = 0;
          player.yaw = yawFromDir(-wallAdj.normal.x, -wallAdj.normal.z);
        } else if (Math.abs(sideDot) > 0.65 && intoDot < 0.45 && input.sprintHeld) {
          // Horizontal wall run across skyscraper facade!
          const sign = sideDot >= 0 ? 1 : -1;
          player.wall.mode = sign > 0 ? 'horizontal_right' : 'horizontal_left';
          player.velocity.x = wallTangent.x * sign * WALL_RUN_SPEED;
          player.velocity.z = wallTangent.z * sign * WALL_RUN_SPEED;
          player.velocity.y = 2.6; // subtle upward arc while wall-running
          player.yaw = yawFromDir(player.velocity.x, player.velocity.z);
          player.roll = damp(player.roll, sign * 0.48, 10, dt);
        } else {
          // Vertical wall sprint / climb!
          const speed = input.sprintHeld ? WALL_RUN_SPEED : 3.6;
          player.wall.mode = input.sprintHeld ? 'vertical' : 'climb';
          const lateral=clamp(input.moveX,-1,1)*(input.sprintHeld?7:3);
          player.velocity.x=wallTangent.x*lateral;
          player.velocity.z=wallTangent.z*lateral;
          player.velocity.y=clamp(input.moveZ,-1,1)*speed;
          player.yaw = yawFromDir(-wallAdj.normal.x, -wallAdj.normal.z);
          player.roll = damp(player.roll, 0, 10, dt);
        }

        // Stick flush against wall surface
        player.position.x += player.velocity.x * dt - wallAdj.normal.x * 0.8 * dt;
        player.position.y += player.velocity.y * dt;
        player.position.z += player.velocity.z * dt - wallAdj.normal.z * 0.8 * dt;

        // Release onto ground if climbing down
        const ground=city.groundHeightAt?.(player.position.x,player.position.z)??0;
        if (player.position.y <= ground+0.15 && player.velocity.y < 0) {
          player.wall.active = false;
          player.position.y = ground;
          player.grounded = true;
        }
      }

      resolveCityCollisions(player, city);
      updateAnimationState(player, input, dt);
      return;
    }
  }

  // --- 7. GROUND & AERIAL MOVEMENT ---
  if (player.grounded) {
    player.diveEnergy = damp(player.diveEnergy, 0, 6, dt);
    player.roll = damp(player.roll, 0, 10, dt);
    player.pitch = damp(player.pitch, 0, 10, dt);

    // Slide (Ctrl while sprinting on ground)
    if (input.diveHeld && horizLenVec3(player.velocity) > 12 && !player.sliding) {
      player.sliding = true;
      player.slideTimer = 0.55;
      const slideDir = normalizeVec3({ x: player.velocity.x, y: 0, z: player.velocity.z });
      player.velocity.x = slideDir.x * 24;
      player.velocity.z = slideDir.z * 24;
    }

    if (player.sliding) {
      player.slideTimer -= dt;
      player.velocity.x = damp(player.velocity.x, 0, 3.2, dt);
      player.velocity.z = damp(player.velocity.z, 0, 3.2, dt);
      if (player.slideTimer <= 0 || !input.diveHeld) {
        player.sliding = false;
      }
    } else if (!player.attackState.active) {
      const targetSpeed =
        moveInputMag > 0.05
          ? input.sprintHeld
            ? SPRINT_SPEED
            : RUN_SPEED
          : 0;
      const targetVx = desiredDir.x * targetSpeed;
      const targetVz = desiredDir.z * targetSpeed;
      const accel = moveInputMag > 0.05 ? 14 : 16;
      player.velocity.x = damp(player.velocity.x, targetVx, accel, dt);
      player.velocity.z = damp(player.velocity.z, targetVz, accel, dt);

      if (moveInputMag > 0.08) {
        const targetYaw = yawFromDir(desiredDir.x, desiredDir.z);
        player.yaw = dampAngle(player.yaw, targetYaw, 14, dt);
      }
    } else {
      // Gap-closing web strike keeps its launch momentum until contact.
      const attackDrag=player.attackState.type==='web_strike'&&!player.attackState.hitApplied?1.2:9;
      player.velocity.x = damp(player.velocity.x, 0, attackDrag, dt);
      player.velocity.z = damp(player.velocity.z, 0, attackDrag, dt);
    }

    // Ground Jump (with Coyote Time & Input Buffer)
    if (player.jumpBufferTimer > 0 && (player.grounded || player.coyoteTimer > 0)) {
      player.jumpBufferTimer = 0;
      player.coyoteTimer = 0;
      player.grounded = false;
      player.sliding = false;
      player.velocity.y = input.sprintHeld ? JUMP_VELOCITY * 1.18 : JUMP_VELOCITY;
      if (player.activeHero === 'spiderman') { player.animState='jump'; player.animTime=0; }
      player.squashScale = { x: 0.84, y: 1.2, z: 0.84 };
      events.push({ type: 'jump', position: { ...player.position }, intensity: 0.7 });
    }
  } else {
    // Airborne Physics
    player.airTime += dt;
    player.sliding = false;

    // Fast Aerial Dive (Ctrl in air) -> builds diveEnergy for explosive swing boost!
    if (input.diveHeld && player.position.y > player.groundY + 5 && !player.attackState.active) {
      player.diving = true;
      player.velocity.y = Math.max(player.velocity.y + GRAVITY * 1.9 * dt, -46);
      player.diveEnergy = clamp(player.diveEnergy + dt * 0.95, 0, 1);
      player.pitch = damp(player.pitch, -1.15, 10, dt);
      player.roll = damp(player.roll, -input.moveX * 0.45, 8, dt);
    } else {
      player.diving = false;
      player.velocity.y += GRAVITY * dt;
      player.pitch = damp(player.pitch, clamp(player.velocity.y * 0.015, -0.35, 0.35), 7, dt);
      player.roll = damp(player.roll, -input.moveX * 0.25, 7, dt);
    }

    // Responsive air control
    if (moveInputMag > 0.05 && !player.attackState.active) {
      const airAccel = 22;
      const beforeH=horizLenVec3(player.velocity);
      player.velocity.x += desiredDir.x * airAccel * dt;
      player.velocity.z += desiredDir.z * airAccel * dt;
      const curH = horizLenVec3(player.velocity);
      const maxAirH = Math.max(SPRINT_SPEED, beforeH); // steer without unlimited acceleration
      if (curH > maxAirH) {
        const s = maxAirH / curH;
        player.velocity.x *= s;
        player.velocity.z *= s;
      }
      const targetYaw = yawFromDir(desiredDir.x, desiredDir.z);
      player.yaw = dampAngle(player.yaw, targetYaw, 6, dt);
    }

    // Air resistance
    const airDrag = Math.exp(-0.18 * dt);
    player.velocity.x *= airDrag;
    player.velocity.z *= airDrag;

    // Variable jump height cut if Space released early during regular jump (skip for Hulk super-leaps)
    if (player.activeHero !== 'hulk' && !player.attackState.active && !input.jumpHeld && player.velocity.y > 7 && player.airTime < 0.35) {
      player.velocity.y *= Math.pow(0.45, dt * 8);
    }

    // Double Jump / Acrobatic Aerial Flip
    if (player.jumpBufferTimer > 0) {
      if (player.coyoteTimer > 0) {
        player.jumpBufferTimer = 0;
        player.coyoteTimer = 0;
        player.velocity.y = JUMP_VELOCITY;
        if (player.activeHero === 'spiderman') { player.animState='jump'; player.animTime=0; }
        events.push({ type: 'jump', position: { ...player.position }, intensity: 0.7 });
      } else if (player.doubleJumpAvailable) {
        player.jumpBufferTimer = 0;
        player.doubleJumpAvailable = false;
        player.velocity.y = Math.max(player.velocity.y * 0.25 + DOUBLE_JUMP_VELOCITY, DOUBLE_JUMP_VELOCITY);
        if (moveInputMag > 0.1) {
          player.velocity.x += desiredDir.x * 5;
          player.velocity.z += desiredDir.z * 5;
        }
        player.trickTimer = 0.55;
        player.trickCount += 1;
        player.focus = clamp(player.focus + 6, 0, 100);
        player.squashScale = { x: 0.85, y: 1.18, z: 0.85 };
        events.push({
          type: 'trick',
          position: { ...player.position },
          intensity: 0.85,
          label: 'AIR FLIP +FOCUS',
        });
      }
    }

    // Optional Mid-Air Trick (Q/T while high in air and no nearby enemy)
    if (input.trickPressed && player.position.y > player.groundY + 12 && player.trickTimer <= 0) {
      player.trickTimer = 0.65;
      player.trickCount += 1;
      player.focus = clamp(player.focus + 10, 0, 100);
      events.push({
        type: 'trick',
        position: { ...player.position },
        intensity: 1,
        label: 'SKYLINE SPIN +150',
      });
    }
  }

  // Integrate position
  player.position.x += player.velocity.x * dt;
  player.position.y += player.velocity.y * dt;
  player.position.z += player.velocity.z * dt;

  // Distance traveled for gait-synced footsteps
  player.distanceTraveled += Math.hypot(player.position.x - prevX, player.position.z - prevZ);

  // Resolve city collisions + automatic Wall Run entry
  const col = resolveCityCollisions(player, city);
  if (col.landedHard) {
    events.push({
      type: player.activeHero === 'hulk' ? 'hulk_smash' : 'land_hard',
      position: { ...player.position },
      intensity: player.activeHero === 'hulk' ? 2.2 : 1,
    });
  }

  if (
    player.activeHero === 'spiderman' &&
    col.hitWall &&
    col.hitBuilding &&
    player.wall.wallJumpCooldown <= 0 &&
    (input.sprintHeld || (!player.grounded && moveInputMag > 0.2))
  ) {
    const pushingIntoWall = dotVec3(desiredDir, scaleVec3(col.wallNormal, -1)) > 0.25;
    if (pushingIntoWall || (!player.grounded && input.sprintHeld)) {
      enterWallRun(player, col.hitBuilding, col.wallNormal, desiredDir, events);
    }
  }

  if (!player.grounded) {
    trackAirBlocks(player);
  }

  updateAnimationState(player, input, dt);
}

function enterWallRun(
  player: PlayerState,
  building: BuildingAABB,
  normal: Vec3,
  desiredDir: Vec3,
  events: CombatEvent[]
): void {
  player.wall.active = true;
  player.wall.normal = { ...normal };
  player.wall.buildingId = building.id;
  player.wall.stamina = 100;
  player.yaw=yawFromDir(-normal.x,-normal.z);
  player.grounded = false;player.coyoteTimer=0;
  player.diving = false;
  player.doubleJumpAvailable = true;

  const wallTangent = crossVec3(vec3(0, 1, 0), normal);
  const sideDot = dotVec3(desiredDir, wallTangent);
  player.wall.mode =
    Math.abs(sideDot) > 0.65
      ? sideDot > 0
        ? 'horizontal_right'
        : 'horizontal_left'
      : 'vertical';

  events.push({
    type: 'wall_run_start',
    position: { ...player.position },
    intensity: 0.7,
  });
}

function trackAirBlocks(player: PlayerState): void {
  const key = `${Math.floor(player.position.x / 70)}_${Math.floor(player.position.z / 70)}`;
  if (key !== player.lastBlockKey) {
    player.lastBlockKey = key;
    player.blocksTraversedWithoutGround += 1;
  }
}

/**
 * Selects the exact AnimationState based on traversal, physics momentum, and combat priority.
 */
function updateAnimationState(player: PlayerState, input: InputState, _dt: number): void {
  let next: AnimationState = 'idle';

  if (player.hitReactTimer > 0) {
    next = 'hit_react';
  } else if (player.attackState.active) {
    switch (player.attackState.type) {
      case 'light_1':
        next = 'melee_1';
        break;
      case 'light_2':
        next = 'melee_2';
        break;
      case 'light_3':
        next = 'melee_3';
        break;
      case 'light_4':
        next = 'melee_4';
        break;
      case 'heavy':
        next = 'heavy_attack';
        break;
      case 'uppercut':
        next = 'uppercut';
        break;
      case 'air_combo':
        next = 'air_attack';
        break;
      case 'ground_slam':
        next = 'ground_slam';
        break;
      case 'web_strike':
        next = 'web_zip';
        break;
      case 'finisher':
        next = 'finisher';
        break;
      default:
        next = 'melee_1';
    }
  } else if (player.webZip.active) {
    next = 'web_zip';
  } else if (player.dodging) {
    next = 'dodge';
  } else if (player.vaultTimer > 0) {
    next = 'ledge_vault';
  } else if (player.swing.active) {
    next = player.swing.hand === 'left' ? 'swing_left' : 'swing_right';
  } else if (player.wall.active) {
    if (player.wall.mode === 'vertical') next = 'wall_run_vertical';
    else if (player.wall.mode === 'horizontal_left') next = 'wall_run_left';
    else if (player.wall.mode === 'horizontal_right') next = 'wall_run_right';
    else next = 'wall_climb';
  } else if (!player.grounded) {
    if (player.diving) {
      next = 'dive';
    } else if (player.trickTimer > 0) {
      next = 'flip';
    } else if (player.activeHero === 'spiderman' && player.animState === 'swing_release' && player.animTime < SWING_RELEASE_SECONDS) {
      next = 'swing_release';
    } else if (player.activeHero === 'spiderman' && player.animState === 'jump' && player.animTime < .24 && player.velocity.y > 0) {
      next = 'jump';
    } else if (player.velocity.y > 9 && horizLenVec3(player.velocity) > 16 && (player.activeHero !== 'spiderman' || player.animState === 'swing_left' || player.animState === 'swing_right' || (player.animState === 'swing_release' && player.animTime < SWING_RELEASE_SECONDS))) {
      next = 'swing_release';
    } else if (player.velocity.y > 2) {
      next = player.doubleJumpAvailable ? 'jump' : 'double_jump';
    } else {
      next = 'fall';
    }
  } else if(player.animState==='land_hard'&&player.animTime<(player.activeHero==='spiderman'?(horizLenVec3(player.velocity)>5?.22:.42):.28)&&!input.jumpPressed&&!input.sprintHeld){
    next='land_hard';
  } else if (player.sliding) {
    next = 'slide';
  } else {
    const hSpeed = horizLenVec3(player.velocity);
    if (hSpeed > 16.5 && input.sprintHeld) next = 'sprint';
    else if (hSpeed > 7.5) next = 'run';
    else if (hSpeed > 1.0) next = 'walk';
    else next = 'idle';
  }

  if (next !== player.animState) {
    player.animState = next;
    player.animTime = 0;
  }
}

export function getTraversalLabel(player: PlayerState): string {
  if (player.attackState.active) {
    if (player.attackState.type === 'finisher') return 'FINISHER';
    if (player.attackState.type === 'ground_slam') return 'GROUND SLAM';
    if (player.attackState.type === 'uppercut') return 'AIR LAUNCH';
    return 'COMBAT';
  }
  if (player.webZip.active) return 'WEB ZIP';
  if (player.webZip.isPointLaunchReady) return 'POINT LAUNCH READY';
  if (player.swing.active) return 'WEB SWINGING';
  if (player.diving) return 'AERIAL DIVE';
  if (player.wall.active) return player.wall.mode==='climb'?'WALL CRAWLING':'WALL RUNNING';
  if (player.trickTimer > 0) return 'AIR TRICK';
  if (player.dodging) return player.perfectDodgeTimer > 0 ? 'PERFECT DODGE' : 'DODGE';
  if (player.sliding) return 'SLIDE';
  if (!player.grounded) return 'AIRBORNE';
  const hSpeed = horizLenVec3(player.velocity);
  if (hSpeed > 16) return 'SPRINTING';
  if (hSpeed > 2) return 'RUNNING';
  return 'READY';
}
