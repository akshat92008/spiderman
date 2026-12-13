import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CityLayout } from '../game/cityData';
import type { ProceduralTextureSet } from './textures';
import type { Vec3, WeatherMode } from '../game/types';
import { seededRandom } from '../game/math';
import { buildManhattanLandmarks } from './manhattanLandmarks';
import { reportAsset } from './assetStatus';
import {
  loadNpcTemplates,
  loadRealNycCity,
  loadEmpireStateModel,
  loadVehicleTemplates,
  loadWarehouseProp,
  type RealNycCityBundle,
} from './modelLoader';

export interface TrafficCar {
  x: number;
  z: number;
  dir: 'N' | 'S' | 'E' | 'W';
  speed: number;
  laneCoord: number;
  colorHex: number;
}

export interface PedestrianAgent {
  x: number;
  z: number;
  axis: 'X' | 'Z';
  dir: number;
  speed: number;
  phase: number;
}

export interface CitySceneHandle {
  prepareView?: (camera:THREE.Camera)=>void;
  root: THREE.Group;
  waterMesh: THREE.Mesh;
  readyAt?: (position: Vec3) => boolean;
  traversalReadyAt?: (position:Vec3)=>boolean;
  setWeatherMode: (mode: WeatherMode) => void;
  updateDynamicCity: (dt: number, elapsed: number, focusPos?: Vec3,velocity?:Vec3) => void;
  dispose: () => void;
}

/**
 * Builds the entire Midtown Harbor 3D district with:
 * - Multi-part skyscrapers (base plinth, textured facade, rooftop cornice parapet, water towers, AC vents, helipads, Central Spire crown)
 * - Roads, sidewalks, crosswalks, traffic lights, street lamps (InstancedMesh)
 * - Midtown Park (lush grass, curved plaza, fountain centerpiece, instanced multi-part trees)
 * - Construction site steel crane boom & trusses
 * - Southern Harbor Waterfront, animated shimmer water, suspension bridge with cables & towers
 * - Distant skyline silhouette ring extending into golden-hour horizon fog (no boxed-in void!)
 * - Moving street traffic (InstancedMesh composite cars) & walking pedestrians (InstancedMesh)
 */
export function buildCityScene(
  city: CityLayout,
  textures: ProceduralTextureSet,
  castShadows: boolean,
  preferOriginalCity = false
): CitySceneHandle {
  const outerRoot = new THREE.Group();
  const root = new THREE.Group();
  outerRoot.add(root);
  const realCityGroup = new THREE.Group();
  outerRoot.add(realCityGroup);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- 1. GROUND DECK & SIDEWALKS (Real PBR NYC Sidewalk + strict Y layering >= 0.03) ---
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6de,
      map: textures.nycSidewalkDiffuse,
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const groundPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(520, 440)), sidewalkMat);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set(0, 0, -70);
  groundPlane.receiveShadow = true;
  root.add(groundPlane);

  // Asphalt avenues & cross streets (Y = 0.04) with real PBR asphalt normal relief
  const roadMatNS = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphaltRoad,
      normalMap: textures.nycAsphaltNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.66,
      metalness: 0.08,
    })
  );
  const roadTexEW = textures.asphaltRoad.clone();
  roadTexEW.needsUpdate = true;
  roadTexEW.rotation = Math.PI / 2;
  roadTexEW.center.set(0.5, 0.5);
  const roadMatEW = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roadTexEW,
      normalMap: textures.nycAsphaltNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.66,
      metalness: 0.08,
    })
  );

  for (const ax of city.avenueXs) {
    const road = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(15.2, 330)), roadMatNS);
    road.rotation.x = -Math.PI / 2;
    road.position.set(ax, 0.04, -18);
    road.receiveShadow = true;
    root.add(road);
  }
  for (const sz of city.streetZs) {
    const road = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(330, 15.2)), roadMatEW);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.055, sz);
    road.receiveShadow = true;
    root.add(road);
  }

  // Harbor Seawall & Boss Arena Plaza Deck (Real PBR NYC Stone Plaza)
  const plazaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcfd6e0,
      map: textures.nycStoneDiffuse,
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  const bossPlaza = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(27, 28, 0.24, 32)),
    plazaMat
  );
  bossPlaza.position.set(city.bossArenaCenter.x, 0.12, city.bossArenaCenter.z);
  bossPlaza.receiveShadow = true;
  root.add(bossPlaza);

  // Decorative brass ring inlay on Boss Arena floor
  const plazaRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(19.5, 20.5, 48)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2954d,
        roughness: 0.32,
        metalness: 0.75,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    )
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.set(city.bossArenaCenter.x, 0.26, city.bossArenaCenter.z);
  root.add(plazaRing);

  // Seawall coping edge along waterlineZ
  const seawall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(520, 2.4, 3.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x676f7d, roughness: 0.85, metalness: 0.05 }))
  );
  seawall.position.set(0, -0.8, city.waterlineZ);
  root.add(seawall);

  // --- 2. HARBOR WATERFRONT (Animated PBR Shimmer Surface) ---
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x164a6e,
      roughness: 0.18,
      metalness: 0.62,
    })
  );
  const waterMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2400, 2400, 1, 1)), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, -2.5, 0);
  outerRoot.add(waterMesh);

  // --- 3. MODULAR SKYSCRAPERS & LANDMARKS ---
  const glassMats = [
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.glassFacade,
        emissive: 0xffffff,
        emissiveMap: textures.windowGlowMask,
        emissiveIntensity: 0.22,
        bumpMap: textures.bumpGrid,
        bumpScale: 0.15,
        roughness: 0.22,
        metalness: 0.65,
      })
    ),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        map: textures.glassFacade,
        emissive: 0xe0f2fe,
        emissiveMap: textures.windowGlowMask,
        emissiveIntensity: 0.24,
        bumpMap: textures.bumpGrid,
        bumpScale: 0.15,
        roughness: 0.18,
        metalness: 0.72,
      })
    ),
  ];

  const artDecoMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.artDecoFacade,
      emissive: 0xffe4b5,
      emissiveMap: textures.windowGlowMask,
      emissiveIntensity: 0.16,
      bumpMap: textures.bumpGrid,
      bumpScale: 0.22,
      roughness: 0.72,
      metalness: 0.12,
    })
  );

  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.brickFacade,
      emissive: 0xffd28a,
      emissiveMap: textures.windowGlowMask,
      emissiveIntensity: 0.14,
      normalMap: textures.nycBrickNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      metalness: 0.05,
    })
  );

  const spireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.spireFacade,
      emissive: 0x7dd3fc,
      emissiveMap: textures.windowGlowMask,
      emissiveIntensity: 0.35,
      roughness: 0.16,
      metalness: 0.82,
    })
  );

  const concreteTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb7c0cc,
      map: textures.nycConcreteDiffuse,
      normalMap: textures.nycConcreteNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.82,
      metalness: 0.12,
    })
  );
  const storefrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.storefrontFacade,
      roughness: 0.45,
      metalness: 0.25,
    })
  );
  const rooftopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6de,
      map: textures.nycConcreteDiffuse,
      normalMap: textures.nycConcreteNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f9aa8, roughness: 0.3, metalness: 0.85 })
  );
  const bridgeRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb93829, roughness: 0.42, metalness: 0.55 })
  );
  const craneYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6a61d, roughness: 0.4, metalness: 0.45 })
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6e4f37, roughness: 0.88, metalness: 0.05 })
  );
  const helipadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a313c, roughness: 0.78, metalness: 0.12 })
  );
  const helipadYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf5c02e, roughness: 0.5, metalness: 0.1 })
  );

  const sharedBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const sharedCylGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 12));
  const sharedConeGeo = trackGeo(new THREE.ConeGeometry(1, 1, 12));

  // Collect rooftop AC unit transforms for InstancedMesh batching
  const acMatrices: THREE.Matrix4[] = [];
  const tmpMat4 = new THREE.Matrix4();

  for (const b of city.buildings) {
    let wallMat: THREE.Material;
    if (b.style === 'spire_landmark') wallMat = spireMat;
    else if (b.style === 'bridge_pylon') wallMat = bridgeRedMat;
    else if (b.style === 'construction') wallMat = concreteTrimMat;
    else if (b.style === 'art_deco') wallMat = artDecoMat;
    else if (b.style === 'brick_midrise' || b.style === 'warehouse') wallMat = brickMat;
    else wallMat = glassMats[b.colorIndex % glassMats.length];

    // Primary tower volume
    const body = new THREE.Mesh(sharedBoxGeo, [
      wallMat,
      wallMat,
      rooftopMat,
      concreteTrimMat,
      wallMat,
      wallMat,
    ]);
    body.scale.set(b.width, b.height, b.depth);
    body.position.set(b.x, b.height * 0.5, b.z);
    body.castShadow = castShadows && b.height >= 26;
    body.receiveShadow = true;
    root.add(body);

    // Architectural street-level Manhattan storefront plinth
    if (b.style !== 'spire_landmark' || b.id === 'b_central_spire_base') {
      const plinthH = Math.min(3.8, b.height * 0.18);
      const plinth = new THREE.Mesh(sharedBoxGeo, [
        storefrontMat,
        storefrontMat,
        concreteTrimMat,
        concreteTrimMat,
        storefrontMat,
        storefrontMat,
      ]);
      plinth.scale.set(b.width + 0.35, plinthH, b.depth + 0.35);
      plinth.position.set(b.x, plinthH * 0.5, b.z);
      root.add(plinth);
    }

    // Hollow 4-wall rooftop perimeter parapet cornice (keeps rooftop surface & helipads 100% unobstructed!)
    const rimH = 0.85;
    const rimT = 0.55;
    const rimY = b.height + rimH * 0.5;
    const rimN = new THREE.Mesh(sharedBoxGeo, concreteTrimMat);
    rimN.scale.set(b.width + 0.4, rimH, rimT);
    rimN.position.set(b.x, rimY, b.minZ + rimT * 0.25);
    const rimS = rimN.clone();
    rimS.position.z = b.maxZ - rimT * 0.25;
    const rimW = new THREE.Mesh(sharedBoxGeo, concreteTrimMat);
    rimW.scale.set(rimT, rimH, b.depth + 0.4);
    rimW.position.set(b.minX + rimT * 0.25, rimY, b.z);
    const rimE = rimW.clone();
    rimE.position.x = b.maxX - rimT * 0.25;
    root.add(rimN, rimS, rimW, rimE);

    // Iconic Spire Crown
    if (b.hasSpire) {
      const crown = new THREE.Mesh(sharedCylGeo, steelMat);
      crown.scale.set(1.2, 26, 1.2);
      crown.position.set(b.x, b.height + 13, b.z);
      root.add(crown);

      // Crimson aviation beacon on top of Central Spire
      const beacon = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.95, 10, 10)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xff3b30,
            emissive: 0xff2211,
            emissiveIntensity: 2.2,
          })
        )
      );
      beacon.position.set(b.x, b.height + 26.5, b.z);
      root.add(beacon);
    }

    // Helipad marking on designated rooftops (including the Rooftop Raid tower!)
    if (b.hasHelipad) {
      const padR = Math.min(b.width, b.depth) * 0.34;
      const pad = new THREE.Mesh(sharedCylGeo, helipadMat);
      pad.scale.set(padR, 0.25, padR);
      pad.position.set(b.x, b.height + 0.14, b.z);
      root.add(pad);

      const padRing = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(padR * 0.78, padR * 0.92, 24)),
        helipadYellowMat
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(b.x, b.height + 0.3, b.z);
      root.add(padRing);

      // Yellow 'H' bars
      const bar1 = new THREE.Mesh(sharedBoxGeo, helipadYellowMat);
      bar1.scale.set(1.1, 0.08, padR * 0.9);
      bar1.position.set(b.x - padR * 0.25, b.height + 0.31, b.z);
      root.add(bar1);
      const bar2 = bar1.clone();
      bar2.position.x = b.x + padR * 0.25;
      root.add(bar2);
      const cross = new THREE.Mesh(sharedBoxGeo, helipadYellowMat);
      cross.scale.set(padR * 0.5, 0.08, 1.1);
      cross.position.set(b.x, b.height + 0.31, b.z);
      root.add(cross);
    }

    // Classic New York Wooden Rooftop Water Tower
    if (b.hasWaterTower) {
      const wx = b.x + b.width * 0.26;
      const wz = b.z - b.depth * 0.24;
      const legs = new THREE.Mesh(sharedCylGeo, steelMat);
      legs.scale.set(1.3, 2.4, 1.3);
      legs.position.set(wx, b.height + 1.2, wz);
      root.add(legs);

      const tank = new THREE.Mesh(sharedCylGeo, woodMat);
      tank.scale.set(2.1, 3.6, 2.1);
      tank.position.set(wx, b.height + 4.1, wz);
      root.add(tank);

      const cap = new THREE.Mesh(sharedConeGeo, woodMat);
      cap.scale.set(2.3, 1.8, 2.3);
      cap.position.set(wx, b.height + 6.7, wz);
      root.add(cap);
    }

    // Rooftop HVAC units (instanced)
    if (!b.hasHelipad && b.width >= 16) {
      tmpMat4.compose(
        new THREE.Vector3(b.x - b.width * 0.22, b.height + 1.1, b.z + b.depth * 0.18),
        new THREE.Quaternion(),
        new THREE.Vector3(3.4, 2.0, 2.8)
      );
      acMatrices.push(tmpMat4.clone());
    }
  }

  // Batch rooftop HVAC units into one InstancedMesh
  if (acMatrices.length > 0) {
    const acInst = new THREE.InstancedMesh(sharedBoxGeo, steelMat, acMatrices.length);
    acMatrices.forEach((m, idx) => acInst.setMatrixAt(idx, m));
    acInst.instanceMatrix.needsUpdate = true;
    acInst.computeBoundingSphere();
    root.add(acInst);
  }

  // --- 4. CONSTRUCTION SITE TOWER CRANE ---
  const craneBase = city.buildings.find((b) => b.id === 'b_construction_core');
  if (craneBase) {
    const mast = new THREE.Mesh(sharedBoxGeo, craneYellowMat);
    mast.scale.set(2.4, 16, 2.4);
    mast.position.set(craneBase.x, craneBase.height + 8, craneBase.z);
    root.add(mast);

    const boom = new THREE.Mesh(sharedBoxGeo, craneYellowMat);
    boom.scale.set(34, 2.1, 2.1);
    boom.position.set(craneBase.x + 11, craneBase.height + 14.5, craneBase.z - 2);
    boom.rotation.y = 0.2;
    root.add(boom);
  }

  // --- 5. HARBOR SUSPENSION BRIDGE (Spanning the Southern Waterfront) ---
  const bridgeDeck = new THREE.Mesh(sharedBoxGeo, concreteTrimMat);
  bridgeDeck.scale.set(260, 2.4, 14);
  bridgeDeck.position.set(0, 18, 166);
  root.add(bridgeDeck);

  // Suspension cables curving between pylons at x = -62 and x = +62
  const cablePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const cx = -62 + t * 124;
    const sag = Math.sin(t * Math.PI) * 34;
    cablePts.push(new THREE.Vector3(cx, 70 - sag, 160));
  }
  const cableCurve = new THREE.CatmullRomCurve3(cablePts);
  const cableGeo1 = trackGeo(new THREE.TubeGeometry(cableCurve, 32, 0.55, 6, false));
  const cable1 = new THREE.Mesh(cableGeo1, steelMat);
  root.add(cable1);
  const cable2 = cable1.clone();
  cable2.position.z = 12;
  root.add(cable2);

  // --- 6. MIDTOWN PARK (Grass, Fountain, Instanced Composite Trees) ---
  const pr = city.parkRect;
  const parkW = pr.maxX - pr.minX;
  const parkD = pr.maxZ - pr.minZ;
  const parkCX = (pr.minX + pr.maxX) * 0.5;
  const parkCZ = (pr.minZ + pr.maxZ) * 0.5;

  const parkLawn = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(parkW, parkD)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.parkGrass,
        roughness: 0.92,
        metalness: 0.0,
      })
    )
  );
  parkLawn.rotation.x = -Math.PI / 2;
  parkLawn.position.set(parkCX, 0.06, parkCZ);
  parkLawn.receiveShadow = true;
  root.add(parkLawn);

  // Open circular stone combat plaza around Park Fountain (unobstructed arena for Vulture, Rhino & Dr. Doom!)
  const parkPlaza = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(23, 23.5, 0.14, 32)),
    plazaMat
  );
  parkPlaza.position.set(parkCX, 0.08, parkCZ);
  parkPlaza.receiveShadow = true;
  root.add(parkPlaza);

  const fountainRim = new THREE.Mesh(sharedCylGeo, concreteTrimMat);
  fountainRim.scale.set(4.2, 0.85, 4.2);
  fountainRim.position.set(parkCX, 0.45, parkCZ);
  root.add(fountainRim);

  const fountainWater = new THREE.Mesh(sharedCylGeo, waterMat);
  fountainWater.scale.set(3.6, 0.72, 3.6);
  fountainWater.position.set(parkCX, 0.56, parkCZ);
  root.add(fountainWater);

  // Instanced Multi-Part Park & Street Trees — placed around the outer scenic perimeter so the boss arena & south sightline stay wide open
  const rand = seededRandom(99881);
  const treePositions: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    // Keep the south approach corridor (around +PI/2) clear of trees so camera sightline into the park arena is unobstructed
    if (Math.abs(Math.sin(angle) - 1) < 0.14 && Math.abs(Math.cos(angle)) < 0.5) continue;
    const rad = 26.5 + (i % 2) * 5.0;
    treePositions.push({
      x: parkCX + Math.cos(angle) * rad,
      z: parkCZ + Math.sin(angle) * rad,
      s: 0.8 + rand() * 0.3,
    });
  }
  // Waterfront promenade trees
  for (let x = -110; x <= 110; x += 26) {
    if (Math.abs(x - city.bossArenaCenter.x) < 28) continue;
    treePositions.push({ x, z: city.waterlineZ - 5.5, s: 0.9 + rand() * 0.25 });
  }

  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x563c2d, roughness: 0.92 }));
  const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }));
  const trunkInst = new THREE.InstancedMesh(sharedCylGeo, trunkMat, treePositions.length);
  // Multi-cluster organic NYC trees (3 overlapping foliage spheres per tree instead of single egg blobs!)
  const canopyInst = new THREE.InstancedMesh(
    trackGeo(new THREE.IcosahedronGeometry(1.75, 1)),
    leafMat,
    treePositions.length * 3
  );
  const leafTint = new THREE.Color();
  treePositions.forEach((tp, idx) => {
    tmpMat4.compose(
      new THREE.Vector3(tp.x, 2.0 * tp.s, tp.z),
      new THREE.Quaternion(),
      new THREE.Vector3(0.36 * tp.s, 4.0 * tp.s, 0.36 * tp.s)
    );
    trunkInst.setMatrixAt(idx, tmpMat4);

    const offsets: [number, number, number, number][] = [
      [0, 4.7 * tp.s, 0, 1.05 * tp.s],
      [0.85 * tp.s, 4.0 * tp.s, 0.55 * tp.s, 0.82 * tp.s],
      [-0.8 * tp.s, 4.15 * tp.s, -0.5 * tp.s, 0.84 * tp.s],
    ];
    offsets.forEach(([ox, oy, oz, sc], cIdx) => {
      tmpMat4.compose(
        new THREE.Vector3(tp.x + ox, oy, tp.z + oz),
        new THREE.Quaternion(),
        new THREE.Vector3(sc * 1.1, sc * 0.9, sc * 1.1)
      );
      const ci = idx * 3 + cIdx;
      canopyInst.setMatrixAt(ci, tmpMat4);
      const hue = 0.25 + (rand() - 0.5) * 0.09;
      leafTint.setHSL(hue, 0.52, 0.19 + cIdx * 0.03 + rand() * 0.06);
      canopyInst.setColorAt(ci, leafTint);
    });
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();
  outerRoot.add(trunkInst, canopyInst);

  // --- 7. INSTANCED STREET LAMPS & TRAFFIC LIGHTS ---
  const lampPositions: [number, number][] = [];
  for (const ax of [-70, 0, 70]) {
    for (let z = -130; z <= 130; z += 36) {
      lampPositions.push([ax - 8.6, z]);
      lampPositions.push([ax + 8.6, z]);
    }
  }
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.45, metalness: 0.75 }));
  const bulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffebb8,
      emissive: 0xffc66e,
      emissiveIntensity: 1.8,
    })
  );
  const poleInst = new THREE.InstancedMesh(sharedCylGeo, poleMat, lampPositions.length);
  const bulbInst = new THREE.InstancedMesh(
    trackGeo(new THREE.SphereGeometry(0.32, 8, 8)),
    bulbMat,
    lampPositions.length
  );
  lampPositions.forEach(([lx, lz], idx) => {
    tmpMat4.compose(
      new THREE.Vector3(lx, 3.6, lz),
      new THREE.Quaternion(),
      new THREE.Vector3(0.14, 7.2, 0.14)
    );
    poleInst.setMatrixAt(idx, tmpMat4);
    tmpMat4.compose(
      new THREE.Vector3(lx, 7.3, lz),
      new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1)
    );
    bulbInst.setMatrixAt(idx, tmpMat4);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  outerRoot.add(poleInst, bulbInst);

  // --- 8. ILLUMINATED DISTANT MANHATTAN SKYLINE SILHOUETTE RING ---
  const skylineCount = 62;
  const skylineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c718f,
      map: textures.glassFacade,
      emissive: 0xffe4b5,
      emissiveMap: textures.windowGlowMask,
      emissiveIntensity: 0.35,
      roughness: 0.65,
      metalness: 0.38,
    })
  );
  const skylineInst = new THREE.InstancedMesh(sharedBoxGeo, skylineMat, skylineCount);
  for (let i = 0; i < skylineCount; i++) {
    // Arc around North, West, and East horizon (keep South harbor open water!)
    const t = i / (skylineCount - 1);
    const angle = -Math.PI * 0.08 - t * Math.PI * 1.15;
    const dist = 245 + (i % 3) * 44;
    const sx = Math.cos(angle) * dist;
    const sz = Math.sin(angle) * dist - 20;
    const sh = 46 + ((i * 37) % 115);
    const sw = 18 + (i % 4) * 7;
    tmpMat4.compose(
      new THREE.Vector3(sx, sh * 0.5, sz),
      new THREE.Quaternion(),
      new THREE.Vector3(sw, sh, sw)
    );
    skylineInst.setMatrixAt(i, tmpMat4);
  }
  skylineInst.instanceMatrix.needsUpdate = true;
  skylineInst.computeBoundingSphere();
  outerRoot.add(skylineInst);

  // Build Iconic PlayStation Manhattan Landmarks (Avengers Tower, Oscorp Tower, Crosswalks, Subways, Steam Vents!)
  const landmarks = buildManhattanLandmarks(outerRoot, city);

  // --- 9. MOVING STREET TRAFFIC (Aligned to Real NYC Manhattan Avenues & Cross-Streets!) ---
  const cars: TrafficCar[] = [];
  const carColors = [0xd9a11e, 0xd9a11e, 0x2a394d, 0x9b2226, 0xe2e8f0, 0x334155, 0x1e4e79];
  for (const ax of [-86, 0, 90]) {
    const laneOff = ax === 0 ? 5.2 : 3.6;
    const countPerDir = ax === 0 ? 4 : 2;
    for (let k = 0; k < countPerDir; k++) {
      cars.push({
        x: ax + laneOff,
        z: -125 + k * (240 / countPerDir) + rand() * 10,
        dir: 'N',
        speed: 10 + rand() * 5,
        laneCoord: ax + laneOff,
        colorHex: carColors[Math.floor(rand() * carColors.length)],
      });
      cars.push({
        x: ax - laneOff,
        z: -110 + k * (240 / countPerDir) + rand() * 10,
        dir: 'S',
        speed: 9.5 + rand() * 5,
        laneCoord: ax - laneOff,
        colorHex: carColors[Math.floor(rand() * carColors.length)],
      });
    }
  }
  for (const sz of [-67, 0, 73, 138]) {
    const count = sz === 0 ? 4 : 2;
    for (let k = 0; k < count; k++) {
      cars.push({
        x: -140 + k * (280 / count) + rand() * 14,
        z: sz + 3.8,
        dir: 'E',
        speed: 10 + rand() * 5,
        laneCoord: sz + 3.8,
        colorHex: carColors[Math.floor(rand() * carColors.length)],
      });
    }
  }

  const carBodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.58 })
  );
  const carCabinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.82 })
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff5d6,
      emissiveIntensity: 2.2,
    })
  );
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1e1e,
      emissiveIntensity: 2.0,
    })
  );
  const carBodyInst = new THREE.InstancedMesh(sharedBoxGeo, carBodyMat, cars.length);
  const carCabinInst = new THREE.InstancedMesh(sharedBoxGeo, carCabinMat, cars.length);
  const carHeadInst = new THREE.InstancedMesh(sharedBoxGeo, headlightMat, cars.length);
  const carTailInst = new THREE.InstancedMesh(sharedBoxGeo, taillightMat, cars.length);
  carBodyInst.frustumCulled = false;
  carCabinInst.frustumCulled = false;
  carHeadInst.frustumCulled = false;
  carTailInst.frustumCulled = false;

  const carColor = new THREE.Color();
  cars.forEach((c, idx) => {
    carColor.setHex(c.colorHex);
    carBodyInst.setColorAt(idx, carColor);
  });
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
  outerRoot.add(carBodyInst, carCabinInst, carHeadInst, carTailInst);

  // --- 9B. MIDTOWN NEON SKYSCRAPER BILLBOARDS (Times-Square Style Visual Depth!) ---
  const billboardMatA = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.billboardA,
      emissive: 0xffffff,
      emissiveMap: textures.billboardA,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    })
  );
  const billboardMatB = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.billboardB,
      emissive: 0xffffff,
      emissiveMap: textures.billboardB,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    })
  );
  const billboardGeo = trackGeo(new THREE.PlaneGeometry(14, 7));
  const billboardSpots: { bIndex: number; side: 'E' | 'W' | 'S'; mat: THREE.MeshStandardMaterial; yFrac: number }[] = [];
  city.buildings.forEach((b, idx) => {
    if (Math.abs(b.x) < 42 && b.height >= 36 && b.width >= 16 && billboardSpots.length < 6) {
      billboardSpots.push({
        bIndex: idx,
        side: b.x > 0 ? 'W' : 'E',
        mat: billboardSpots.length % 2 === 0 ? billboardMatA : billboardMatB,
        yFrac: 0.42,
      });
    }
  });
  for (const spot of billboardSpots) {
    const b = city.buildings[spot.bIndex];
    const sign = new THREE.Mesh(billboardGeo, spot.mat);
    const yPos = Math.min(b.height - 6, Math.max(14, b.height * spot.yFrac));
    if (spot.side === 'W') {
      sign.position.set(b.minX - 0.35, yPos, b.z);
      sign.rotation.y = -Math.PI / 2;
    } else {
      sign.position.set(b.maxX + 0.35, yPos, b.z);
      sign.rotation.y = Math.PI / 2;
    }
    root.add(sign);
  }

  // --- 9C. PATROLLING 3D NYPD HELICOPTER CIRCLING MIDTOWN SPIRE ---
  const heliGroup = new THREE.Group();
  const heliBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.72 }));
  const heliAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.2 }));
  const heliFuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 1.45, 5.2)), heliBodyMat);
  const heliTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.5, 4.4)), heliBodyMat);
  heliTail.position.set(0, 0.25, 4.2);
  const heliRotor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.08, 0.32)), steelMat);
  heliRotor.position.set(0, 1.05, 0);
  const heliRotorCross = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.08, 8.6)), steelMat);
  heliRotorCross.position.set(0, 1.05, 0);
  const heliRotorPivot = new THREE.Group();
  heliRotorPivot.add(heliRotor, heliRotorCross);
  const heliBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 8, 8)), heliAccentMat);
  heliBeacon.position.set(0, -0.75, -1.8);
  const heliBeam = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(8.5, 46, 16, 1, true)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  heliBeam.position.set(0, -24, -4);
  heliBeam.rotation.x = -0.18;
  heliGroup.add(heliFuselage, heliTail, heliRotorPivot, heliBeacon, heliBeam);
  outerRoot.add(heliGroup);

  // --- 9D. LIVE 3D INSTANCED STORM RAIN STREAKS (Visible in Storm Rain Weather Mode!) ---
  const RAIN_COUNT = 220;
  const rainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  const rainInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.035, 1.65, 0.035)),
    rainMat,
    RAIN_COUNT
  );
  rainInst.frustumCulled = false;
  rainInst.visible = false;
  outerRoot.add(rainInst);
  const rainDrops = Array.from({ length: RAIN_COUNT }, () => ({
    ox: (rand() - 0.5) * 72,
    oy: rand() * 44,
    oz: (rand() - 0.5) * 72,
    spd: 34 + rand() * 14,
  }));

  let activeWeather: WeatherMode = 'sunset';
  let realNycBundle: RealNycCityBundle | null = null;

  const applyWeatherToRealNyc = (mode: WeatherMode) => {
    if (!realNycBundle) return;
    const isNight = mode === 'night';
    const isRain = mode === 'rain';
    for (const rm of realNycBundle.roadMaterials) {
      rm.roughness = isRain ? 0.16 : isNight ? 0.46 : 0.72;
      rm.metalness = isRain ? 0.45 : isNight ? 0.14 : 0.05;
      rm.needsUpdate = true;
    }
    for (const bm of realNycBundle.buildingMaterials) {
      if (isNight) {
        bm.emissive.setHex(0x1e293b);
        bm.emissiveIntensity = 0.25;
      } else if (isRain) {
        bm.emissive.setHex(0x0f172a);
        bm.emissiveIntensity = 0.15;
      } else {
        bm.emissive.setHex(0x000000);
        bm.emissiveIntensity = 0;
      }
      bm.needsUpdate = true;
    }
  };

  const setWeatherMode = (mode: WeatherMode) => {
    activeWeather = mode;
    const isNight = mode === 'night';
    const isRain = mode === 'rain';
    // Glowing skyscraper interior windows pop brilliantly at Night & Storm Rain!
    const winGlow = isNight ? 1.55 : isRain ? 1.05 : 0.22;
    glassMats.forEach((m) => (m.emissiveIntensity = winGlow));
    artDecoMat.emissiveIntensity = isNight ? 1.25 : isRain ? 0.85 : 0.16;
    brickMat.emissiveIntensity = isNight ? 1.15 : isRain ? 0.75 : 0.14;
    spireMat.emissiveIntensity = isNight ? 1.65 : isRain ? 1.15 : 0.35;
    skylineMat.emissiveIntensity = isNight ? 1.45 : isRain ? 0.95 : 0.25;
    billboardMatA.emissiveIntensity = isNight ? 1.5 : isRain ? 1.25 : 0.85;
    billboardMatB.emissiveIntensity = isNight ? 1.5 : isRain ? 1.25 : 0.85;
    bulbMat.emissiveIntensity = isNight ? 3.0 : isRain ? 2.4 : 1.6;
    // Wet glossy reflective asphalt during Storm Rain!
    const roadRough = isRain ? 0.14 : isNight ? 0.42 : 0.68;
    const roadMetal = isRain ? 0.48 : isNight ? 0.18 : 0.08;
    roadMatNS.roughness = roadRough;
    roadMatNS.metalness = roadMetal;
    roadMatEW.roughness = roadRough;
    roadMatEW.metalness = roadMetal;
    rainInst.visible = isRain;
    (heliBeam.material as THREE.MeshBasicMaterial).opacity = isNight ? 0.18 : isRain ? 0.15 : 0.06;
    landmarks.setWeatherMode(mode);
    applyWeatherToRealNyc(mode);
  };

  // --- 10. WALKING SIDEWALK PEDESTRIANS (Aligned to Real NYC Grand Ave & Midtown Cross Sidewalks!) ---
  const peds: PedestrianAgent[] = [];
  for (let i = 0; i < 24; i++) {
    const ax = i < 16 ? 0 : i < 20 ? -86 : 90;
    const side = ax === 0 ? (i % 2 === 0 ? 12.8 : -12.8) : (i % 2 === 0 ? 8.2 : -8.2);
    peds.push({
      x: ax + side,
      z: -110 + (i / 24) * 230,
      axis: 'Z',
      dir: i % 4 < 2 ? 1 : -1,
      speed: 1.55 + rand() * 0.8,
      phase: rand() * Math.PI * 2,
    });
  }
  const pedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
  const pedInst = new THREE.InstancedMesh(
    trackGeo(new THREE.CapsuleGeometry(0.24, 0.95, 4, 8)),
    pedMat,
    peds.length
  );
  pedInst.frustumCulled = false;
  const pedPalette = [0x3b4d63, 0x6b4c3b, 0x2f3b4a, 0x8f3a3a, 0x4b5e4f, 0x9ca3af];
  peds.forEach((_, idx) => {
    carColor.setHex(pedPalette[idx % pedPalette.length]);
    pedInst.setColorAt(idx, carColor);
  });
  if (pedInst.instanceColor) pedInst.instanceColor.needsUpdate = true;
  outerRoot.add(pedInst);

  // --- 11. REAL 3D NYC MANHATTAN CITY + 100% REAL 3D VEHICLES & RIGGED NYPD / CITIZEN NPCs ---
  const realCarMap = new Map<number, { mesh: THREE.Object3D; sirenRed?: THREE.Mesh; sirenBlue?: THREE.Mesh }>();
  const realPedMap = new Map<number, THREE.Object3D>();
  const walkMixers=new Map<number,THREE.AnimationMixer>();
  const realAssetsGroup = new THREE.Group();
  outerRoot.add(realAssetsGroup);
  let disposed = false;

  // Stream the user's real 81-skyscraper 3D New York City GLB (4.0 MB Meshopt) and swap out procedural boxes!
  loadRealNycCity(castShadows, preferOriginalCity)
    .then((bundle) => {
      if (disposed) return;
      realNycBundle = bundle;
      realCityGroup.add(bundle.scene);
      // Hide procedural fallback city boxes completely so 100% of Manhattan is the user's real 3D NYC model!
      root.visible = false;
      applyWeatherToRealNyc(activeWeather);
    })
    .catch((error) => {
      console.error('Both supplied NYC GLBs failed:', error);
      reportAsset('city', 'error', String(error));
    });

  // Put the exact landmark on an unoccupied north-west skyline lot; keep the
  // existing model-aligned street and mission collision layout intact.
  loadEmpireStateModel(castShadows).then(model => {
    if (disposed) return;
    model.position.set(-215, 0, -174);
    outerRoot.add(model);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const overlaps = city.buildings.some(b => bounds.min.x < b.maxX && bounds.max.x > b.minX && bounds.min.z < b.maxZ && bounds.max.z > b.minZ);
    if (!overlaps && size.x > 0 && size.z > 0) {
      city.buildings.push({
        id: 'supplied_empire_state', x: (bounds.min.x + bounds.max.x) / 2, z: (bounds.min.z + bounds.max.z) / 2,
        width: size.x, depth: size.z, height: bounds.max.y,
        minX: bounds.min.x, maxX: bounds.max.x, minY: 0, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z,
        style: 'spire_landmark', colorIndex: 0, hasSpire: true, hasHelipad: false, hasWaterTower: false,
        isClimbable: true, isSwingable: true,
      });
    }
    reportAsset('empire', 'ready', 'Original Empire State Building · north-west skyline');
  }).catch(error => {
    console.error('Empire State LFS asset unavailable:', error);
    reportAsset('empire', 'error', 'Empire State Building unavailable: ' + String(error));
  });

  // Replace 100% of street traffic with real 3D GLB vehicles (NYPD Crown Vic, NYC Yellow Taxi, Sport Sedan, Muscle Coupe, SUV, Retro Car!)
  loadVehicleTemplates(false).then((vehicleSet) => {
    const templates = vehicleSet.templates;
    if (disposed || templates.length === 0) return;
    const nypdRedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff1122,
        emissiveIntensity: 2.8,
      })
    );
    const nypdBlueMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 2.8,
      })
    );

    cars.forEach((_, carIdx) => {
      const isPolice = carIdx % 5 === 1 && vehicleSet.policeTemplate;
      const isTaxi = carIdx % 3 === 0 && vehicleSet.taxiTemplate;
      const tpl = isPolice
        ? vehicleSet.policeTemplate!
        : isTaxi
        ? vehicleSet.taxiTemplate!
        : templates[carIdx % templates.length];

      const holder = new THREE.Group();
      holder.visible = false;
      const clone = SkeletonUtils.clone(tpl);
      holder.add(clone);

      let sirenRed: THREE.Mesh | undefined;
      let sirenBlue: THREE.Mesh | undefined;
      if (isPolice) {
        sirenRed = new THREE.Mesh(sharedBoxGeo, nypdRedMat);
        sirenRed.scale.set(0.42, 0.14, 0.22);
        sirenRed.position.set(-0.26, 1.56, 0.08);
        sirenBlue = new THREE.Mesh(sharedBoxGeo, nypdBlueMat);
        sirenBlue.scale.set(0.42, 0.14, 0.22);
        sirenBlue.position.set(0.26, 1.56, 0.08);
        holder.add(sirenRed, sirenBlue);
      }

      realAssetsGroup.add(holder);
      realCarMap.set(carIdx, { mesh: holder, sirenRed, sirenBlue });
    });

    // Keep cheap instanced traffic for distant LOD; near instances are zero-scaled.
  });

  // Replace 100% of sidewalk pedestrians with real 3D NYPD Officers & NYC Citizens!
  loadNpcTemplates(false).then((npcTemplates) => {
    if (disposed || npcTemplates.length === 0) return;
    peds.forEach((_, pedIdx) => {
      const tpl = npcTemplates[pedIdx % npcTemplates.length];
      const holder = new THREE.Group();
      holder.visible = false;
      const clone = SkeletonUtils.clone(tpl.group);
      holder.add(clone);
      realAssetsGroup.add(holder);
      realPedMap.set(pedIdx, holder);
      if(tpl.walkClip){
        const mixer=new THREE.AnimationMixer(clone);
        const action=mixer.clipAction(tpl.walkClip);
        action.time=peds[pedIdx].phase/(Math.PI*2)*tpl.walkClip.duration;
        action.setEffectiveTimeScale(peds[pedIdx].speed/1.25).play();
        walkMixers.set(pedIdx,mixer);
      }
    });
    // Keep inexpensive distant pedestrian silhouettes.
  });

  // Reuse supplied CC0 industrial props on the waterfront, outside the main fight area.
  // The real city GLB hides the fallback root, so attach dressing to realAssetsGroup.
  const warehouseDressing = new THREE.Group();
  warehouseDressing.name = 'Warehouse Essentials · waterfront dressing';
  realAssetsGroup.add(warehouseDressing);
  const propSpecs = [
    ['Crate_Large',80,144,1.2],['Steel_Drum',100,146,.9],['Pallet',79,147,.18],
    ['Traffic_Cone',102,147,.65],['Safety_Barrier',85,148,1.0],
    ['Cable_Reel',95,148,1.15],['Tripod_Worklight',105,135,1.55]
  ] as const;
  function disposeProp(group: THREE.Object3D) {
    const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>();
    group.traverse(o=>{if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){
      ms.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);
    }}});
    gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());
  }
  Promise.allSettled(propSpecs.map(async ([name,x,z,height])=>{
    const prop=await loadWarehouseProp(name,height);
    if(disposed){disposeProp(prop);return;}
    prop.position.set(x,.04,z);warehouseDressing.add(prop);
  })).then(results=>{
    if(disposed)return;
    document.documentElement.setAttribute('data-asset-warehouse',results.every(r=>r.status==='fulfilled')?'ready':'error');
    document.documentElement.setAttribute('data-asset-warehouse-count',String(warehouseDressing.children.length));
  });

  // Pre-allocated scratch helpers for zero-GC animation loop
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _zeroScale = new THREE.Vector3(0, 0, 0);
  const _yAxis = new THREE.Vector3(0, 1, 0);

  const updateDynamicCity = (dt: number, elapsed: number, focusPos?: Vec3) => {
    // Update moving street traffic + real 3D vehicles + headlights & taillights
    const sirenFlash = Math.sin(elapsed * 16) > 0;
    const focusX = focusPos?.x ?? 0;
    const focusY = focusPos?.y ?? 0;
    const focusZ = focusPos?.z ?? 0;
    const distanceSq = (x: number, z: number) => (x - focusX) ** 2 + focusY ** 2 + (z - focusZ) ** 2;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let yaw = 0;
      let fx = 0;
      let fz = -1;
      if (c.dir === 'N') {
        c.z -= c.speed * dt;
        if (c.z < -138) c.z = 138;
        yaw = 0;
        fx = 0;
        fz = -1;
      } else if (c.dir === 'S') {
        c.z += c.speed * dt;
        if (c.z > 138) c.z = -138;
        yaw = Math.PI;
        fx = 0;
        fz = 1;
      } else if (c.dir === 'E') {
        c.x += c.speed * dt;
        if (c.x > 190) c.x = -190;
        yaw = -Math.PI / 2;
        fx = 1;
        fz = 0;
      } else {
        c.x -= c.speed * dt;
        if (c.x < -190) c.x = 190;
        yaw = Math.PI / 2;
        fx = -1;
        fz = 0;
      }

      const realCar = realCarMap.get(i);
      const nearCar = !!realCar && distanceSq(c.x, c.z) < (realCar.mesh.visible ? 85 : 70) ** 2;
      if (realCar) realCar.mesh.visible = nearCar;
      if (realCar && nearCar) {
        realCar.mesh.position.set(c.x, 0.08, c.z);
        realCar.mesh.rotation.y = yaw + Math.PI;
        if (realCar.sirenRed && realCar.sirenBlue) {
          realCar.sirenRed.visible = sirenFlash;
          realCar.sirenBlue.visible = !sirenFlash;
        }
        tmpMat4.makeScale(0, 0, 0);
        carBodyInst.setMatrixAt(i, tmpMat4);
        carCabinInst.setMatrixAt(i, tmpMat4);
        carHeadInst.setMatrixAt(i, tmpMat4);
        carTailInst.setMatrixAt(i, tmpMat4);
        continue;
      }

      _quat.setFromAxisAngle(_yAxis, yaw);
      _pos.set(c.x, 0.52, c.z);
      _scale.set(1.88, 0.68, 4.25);
      tmpMat4.compose(_pos, _quat, _scale);
      carBodyInst.setMatrixAt(i, tmpMat4);

      _pos.set(c.x, 1.06, c.z);
      _scale.set(1.56, 0.52, 2.05);
      tmpMat4.compose(_pos, _quat, _scale);
      carCabinInst.setMatrixAt(i, tmpMat4);

      _pos.set(c.x + fx * 2.15, 0.55, c.z + fz * 2.15);
      _scale.set(1.42, 0.16, 0.12);
      tmpMat4.compose(_pos, _quat, _scale);
      carHeadInst.setMatrixAt(i, tmpMat4);

      _pos.set(c.x - fx * 2.15, 0.58, c.z - fz * 2.15);
      _scale.set(1.42, 0.16, 0.12);
      tmpMat4.compose(_pos, _quat, _scale);
      carTailInst.setMatrixAt(i, tmpMat4);
    }
    carBodyInst.instanceMatrix.needsUpdate = true;
    carCabinInst.instanceMatrix.needsUpdate = true;
    carHeadInst.instanceMatrix.needsUpdate = true;
    carTailInst.instanceMatrix.needsUpdate = true;

    // Patrolling NYPD Helicopter orbiting Midtown Spire
    const heliAng = elapsed * 0.24;
    const hx = Math.cos(heliAng) * 78;
    const hz = -35 + Math.sin(heliAng) * 78;
    heliGroup.position.set(hx, 68 + Math.sin(elapsed * 0.9) * 2.5, hz);
    heliGroup.rotation.y = -heliAng;
    heliRotorPivot.rotation.y = elapsed * 24;

    // Live 3D Storm Rain streaks centered around hero
    if (activeWeather === 'rain') {
      const cx = focusPos?.x ?? 0;
      const cy = focusPos?.y ?? 10;
      const cz = focusPos?.z ?? 0;
      _quat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.12);
      _scale.set(1, 1, 1);
      for (let i = 0; i < RAIN_COUNT; i++) {
        const drop = rainDrops[i];
        drop.oy -= drop.spd * dt;
        if (drop.oy < -6) drop.oy += 44;
        _pos.set(cx + drop.ox, Math.max(0.5, cy - 6 + drop.oy), cz + drop.oz);
        tmpMat4.compose(_pos, _quat, _scale);
        rainInst.setMatrixAt(i, tmpMat4);
      }
      rainInst.instanceMatrix.needsUpdate = true;
    }

    // Update walking sidewalk pedestrians + real 3D NYPD Officers & NYC Citizens
    _quat.identity();
    _scale.set(1, 1, 1);
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      p.z += p.dir * p.speed * dt;
      if (p.z > 130) p.z = -130;
      if (p.z < -130) p.z = 130;
      const bob = Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.07;

      const realPed = realPedMap.get(i);
      const nearPed = !!realPed && distanceSq(p.x, p.z) < (realPed.visible ? 50 : 40) ** 2;
      if (realPed) realPed.visible = nearPed;
      if (realPed && nearPed) {
        realPed.position.set(p.x, 0.16, p.z);
        realPed.rotation.y = p.dir > 0 ? 0 : Math.PI;
        walkMixers.get(i)?.update(dt);
        tmpMat4.makeScale(0, 0, 0);
        pedInst.setMatrixAt(i, tmpMat4);
        continue;
      }

      _pos.set(p.x, 0.88 + bob, p.z);
      tmpMat4.compose(_pos, _quat, _scale);
      pedInst.setMatrixAt(i, tmpMat4);
    }
    if (pedInst.visible) pedInst.instanceMatrix.needsUpdate = true;

    // Gentle harbor water shimmer & Manhattan animated landmarks (steam vents, aviation beacons)
    waterMesh.position.y = -2.52 + Math.sin(elapsed * 1.1) * 0.08;
    landmarks.update(dt, elapsed);
  };

  // Initialize traffic/peds on frame 0
  updateDynamicCity(0.016, 0);

  return {
    root: outerRoot,
    waterMesh,
    setWeatherMode,
    updateDynamicCity,
    dispose: () => {
      disposed = true;
      landmarks.dispose();
      walkMixers.forEach(m=>m.stopAllAction());
      for(const ped of realPedMap.values())ped.traverse(o=>{if(o instanceof THREE.SkinnedMesh)o.skeleton.dispose();});
      walkMixers.clear();
      disposeProp(warehouseDressing);
      roadTexEW.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
