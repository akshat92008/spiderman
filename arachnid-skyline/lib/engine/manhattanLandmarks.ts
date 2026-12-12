import * as THREE from 'three';
import type { CityLayout } from '../game/cityData';
import type { WeatherMode } from '../game/types';

export interface ManhattanLandmarksHandle {
  update: (dt: number, elapsed: number) => void;
  setWeatherMode: (mode: WeatherMode) => void;
  dispose: () => void;
}

/**
 * Adds iconic PlayStation Marvel's Spider-Man Manhattan landmarks & NYC urban atmosphere:
 * - Avengers Tower cantilevered Quinjet deck + glowing 3D geometric 'A' crest on Central Spire
 * - Oscorp Tower emerald-lit diagrid crown & twin spires
 * - Times Square LED vertical accent strips along Grand Ave
 * - NYC Zebra Crosswalks at every Midtown intersection (InstancedMesh)
 * - Classic green NYC Subway Entrance kiosks with glowing globes
 * - Animated rising Manhattan street steam vents
 * - Rooftop skylights, radio masts & blinking red aviation beacons
 */
export function buildManhattanLandmarks(
  root: THREE.Group,
  city: CityLayout
): ManhattanLandmarksHandle {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const sharedBox = tg(new THREE.BoxGeometry(1, 1, 1));
  const sharedCyl = tg(new THREE.CylinderGeometry(1, 1, 1, 12));
  const sharedSphere = tg(new THREE.SphereGeometry(1, 10, 10));

  const darkSteelMat = tm(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.88 })
  );
  const silverSteelMat = tm(
    new THREE.MeshStandardMaterial({ color: 0xbcd0e6, roughness: 0.2, metalness: 0.9 })
  );
  const avengersGlowMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.4,
    })
  );
  const oscorpGlowMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x86efac,
      emissive: 0x10b981,
      emissiveIntensity: 1.9,
      roughness: 0.16,
      metalness: 0.5,
    })
  );
  const neonRedMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      emissive: 0xef4444,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    })
  );
  const neonAmberMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );

  // --- 1. AVENGERS TOWER CROWN (Central Spire at x=35, z=-105) ---
  const spireTop = city.buildings.find((b) => b.id === 'b_central_spire_top');
  const spireMid = city.buildings.find((b) => b.id === 'b_central_spire_mid');
  if (spireTop && spireMid) {
    const avGroup = new THREE.Group();
    avGroup.position.set(spireTop.x, spireTop.height, spireTop.z);

    // Cantilevered Quinjet Landing Deck jutting south toward Grand Avenue
    const deck = new THREE.Mesh(tg(new THREE.BoxGeometry(20, 2.2, 16)), darkSteelMat);
    deck.position.set(0, -18, 12.5);
    avGroup.add(deck);

    // Illuminated cyan runway border around Quinjet deck
    const deckGlow = new THREE.Mesh(tg(new THREE.BoxGeometry(20.6, 0.5, 16.6)), avengersGlowMat);
    deckGlow.position.set(0, -17.1, 12.5);
    avGroup.add(deckGlow);

    // Sleek angled Stark architectural fin rising behind the deck
    const slantRoof = new THREE.Mesh(tg(new THREE.BoxGeometry(18.5, 16, 12)), silverSteelMat);
    slantRoof.position.set(0, 6, -2);
    slantRoof.rotation.x = -0.22;
    avGroup.add(slantRoof);

    // Giant Illuminated 3D Geometric 'A' Crest facing south (+Z) over Midtown!
    const aCrest = new THREE.Group();
    aCrest.position.set(0, -7, 9.6);
    const leftLeg = new THREE.Mesh(tg(new THREE.BoxGeometry(1.8, 13.5, 1.2)), avengersGlowMat);
    leftLeg.position.set(-2.6, 0, 0);
    leftLeg.rotation.z = -0.26;
    const rightLeg = new THREE.Mesh(tg(new THREE.BoxGeometry(1.8, 13.5, 1.2)), avengersGlowMat);
    rightLeg.position.set(2.6, 0, 0);
    rightLeg.rotation.z = 0.26;
    const crossBar = new THREE.Mesh(tg(new THREE.BoxGeometry(7.2, 1.5, 1.3)), avengersGlowMat);
    crossBar.position.set(0.4, -1.8, 0.15);
    const arrowRing = new THREE.Mesh(tg(new THREE.TorusGeometry(6.8, 0.55, 8, 24)), avengersGlowMat);
    arrowRing.position.set(0, -0.5, -0.2);
    aCrest.add(leftLeg, rightLeg, crossBar, arrowRing);
    avGroup.add(aCrest);

    // Twin vertical cyan energy ribs down the upper tower edges
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(tg(new THREE.BoxGeometry(0.9, 68, 0.9)), avengersGlowMat);
      rib.position.set(side * 9.3, -34, 9.2);
      avGroup.add(rib);
    }

    root.add(avGroup);
  }

  // --- 2. OSCORP TOWER CROWN (Tallest tower in NW Midtown block x ~ -35, z ~ -105) ---
  const oscorpTower = city.buildings
    .filter((b) => b.x < -5 && b.x > -68 && b.z < -72 && b.height >= 48)
    .sort((a, b) => b.height - a.height)[0];
  if (oscorpTower) {
    const osGroup = new THREE.Group();
    osGroup.position.set(oscorpTower.x, oscorpTower.height, oscorpTower.z);

    // Obsidian diagonal glass crown pyramid
    const crownBase = new THREE.Mesh(
      tg(new THREE.CylinderGeometry(oscorpTower.width * 0.22, oscorpTower.width * 0.48, 18, 4)),
      darkSteelMat
    );
    crownBase.rotation.y = Math.PI * 0.25;
    crownBase.position.y = 9;
    osGroup.add(crownBase);

    // Glowing emerald Oscorp halo ring + needle spire
    const halo = new THREE.Mesh(
      tg(new THREE.TorusGeometry(oscorpTower.width * 0.36, 0.55, 8, 24)),
      oscorpGlowMat
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 14;
    osGroup.add(halo);

    const needle = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.25, 0.75, 22, 8)), oscorpGlowMat);
    needle.position.y = 26;
    osGroup.add(needle);

    // Vertical emerald trim ribs along Oscorp Tower corners
    const hw = oscorpTower.width * 0.5 + 0.25;
    const hd = oscorpTower.depth * 0.5 + 0.25;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fin = new THREE.Mesh(
          tg(new THREE.BoxGeometry(0.7, oscorpTower.height * 0.78, 0.7)),
          oscorpGlowMat
        );
        fin.position.set(sx * hw, -oscorpTower.height * 0.39, sz * hd);
        osGroup.add(fin);
      }
    }
    root.add(osGroup);
  }

  // --- 3. TIMES SQUARE / GRAND AVE ARCHITECTURAL NEON LED TRIM STRIPS ---
  const neonStrips: THREE.MeshStandardMaterial[] = [avengersGlowMat, oscorpGlowMat, neonRedMat, neonAmberMat];
  let stripIdx = 0;
  for (const b of city.buildings) {
    if (
      Math.abs(b.x) < 58 &&
      b.height >= 44 &&
      b.style !== 'spire_landmark' &&
      b.style !== 'bridge_pylon' &&
      b.style !== 'construction' &&
      stripIdx < 10
    ) {
      const mat = neonStrips[stripIdx % neonStrips.length];
      const strip = new THREE.Mesh(tg(new THREE.BoxGeometry(b.width + 0.65, 0.65, b.depth + 0.65)), mat);
      strip.position.set(b.x, b.height - 1.4, b.z);
      root.add(strip);
      stripIdx++;
    }
  }

  // --- 4. NYC ZEBRA CROSSWALKS AT EVERY INTERSECTION (InstancedMesh) ---
  const zebraMats: THREE.Matrix4[] = [];
  const tmpM = new THREE.Matrix4();
  const qIdentity = new THREE.Quaternion();
  const qRot90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

  for (const ax of [-70, 0, 70]) {
    for (const sz of [-70, 0, 70]) {
      // North & South crosswalks across the Avenue
      for (const side of [-1, 1]) {
        for (let s = -5; s <= 5; s += 2.0) {
          tmpM.compose(
            new THREE.Vector3(ax + s, 0.068, sz + side * 9.2),
            qIdentity,
            new THREE.Vector3(0.95, 0.02, 2.8)
          );
          zebraMats.push(tmpM.clone());
        }
      }
      // East & West crosswalks across the Street
      for (const side of [-1, 1]) {
        for (let s = -5; s <= 5; s += 2.0) {
          tmpM.compose(
            new THREE.Vector3(ax + side * 9.2, 0.068, sz + s),
            qRot90,
            new THREE.Vector3(0.95, 0.02, 2.8)
          );
          zebraMats.push(tmpM.clone());
        }
      }
    }
  }
  const zebraMat = tm(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78, metalness: 0.04 })
  );
  const zebraInst = new THREE.InstancedMesh(sharedBox, zebraMat, zebraMats.length);
  zebraMats.forEach((m, i) => zebraInst.setMatrixAt(i, m));
  zebraInst.instanceMatrix.needsUpdate = true;
  zebraInst.computeBoundingSphere();
  root.add(zebraInst);

  // --- 5. CLASSIC GREEN NYC SUBWAY ENTRANCE KIOSKS & GLOWING GLOBES ---
  const subwayGreenMat = tm(
    new THREE.MeshStandardMaterial({ color: 0x165b3d, roughness: 0.45, metalness: 0.65 })
  );
  const subwayGlobeMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
    })
  );
  const subwaySpots: [number, number][] = [
    [10.2, -55],
    [-10.2, -55],
    [10.2, 16],
    [-10.2, 16],
    [10.2, 82],
    [-60.2, 14],
  ];
  for (const [sx, sz] of subwaySpots) {
    const k = new THREE.Group();
    k.position.set(sx, 0, sz);
    const rail = new THREE.Mesh(tg(new THREE.BoxGeometry(2.2, 1.25, 4.4)), subwayGreenMat);
    rail.position.y = 0.65;
    const stairPit = new THREE.Mesh(tg(new THREE.BoxGeometry(1.8, 0.12, 3.8)), darkSteelMat);
    stairPit.position.y = 0.1;
    const post = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.08, 0.09, 3.1, 8)), subwayGreenMat);
    post.position.set(0, 1.55, 2.1);
    const globe = new THREE.Mesh(tg(new THREE.SphereGeometry(0.28, 10, 10)), subwayGlobeMat);
    globe.position.set(0, 3.25, 2.1);
    k.add(rail, stairPit, post, globe);
    root.add(k);
  }

  // --- 6. ROOFTOP SKYLIGHTS, SATELLITE DISHES & BLINKING AVIATION BEACONS ---
  const skylightMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.8,
    })
  );
  const beaconPositions: THREE.Vector3[] = [];
  for (const b of city.buildings) {
    if (b.style === 'bridge_pylon' || b.style === 'construction') continue;
    // Add glass skylight atrium box on non-helipad towers
    if (!b.hasHelipad && b.width >= 18 && b.depth >= 18) {
      const sk = new THREE.Mesh(tg(new THREE.BoxGeometry(5.2, 1.2, 4.2)), skylightMat);
      sk.position.set(b.x + b.width * 0.16, b.height + 0.6, b.z + b.depth * 0.16);
      root.add(sk);
    }
    // Add tall blinking aviation antenna on tall skyscrapers (> 70m)
    if (b.height >= 70 && !b.hasSpire) {
      const mast = new THREE.Mesh(sharedCyl, silverSteelMat);
      mast.scale.set(0.18, 9.5, 0.18);
      mast.position.set(b.x - b.width * 0.25, b.height + 4.75, b.z - b.depth * 0.25);
      root.add(mast);
      beaconPositions.push(new THREE.Vector3(b.x - b.width * 0.25, b.height + 9.7, b.z - b.depth * 0.25));
    }
  }
  const beaconInst =
    beaconPositions.length > 0
      ? new THREE.InstancedMesh(sharedSphere, neonRedMat, beaconPositions.length)
      : null;
  if (beaconInst) {
    beaconPositions.forEach((p, i) => {
      tmpM.compose(p, qIdentity, new THREE.Vector3(0.45, 0.45, 0.45));
      beaconInst.setMatrixAt(i, tmpM);
    });
    beaconInst.instanceMatrix.needsUpdate = true;
    beaconInst.computeBoundingSphere();
    root.add(beaconInst);
  }

  // --- 7. ANIMATED RISING MANHATTAN STREET STEAM VENTS ---
  const steamVents: { x: number; z: number; phase: number }[] = [
    { x: -4.2, z: -42, phase: 0.0 },
    { x: 4.4, z: -18, phase: 1.4 },
    { x: -3.8, z: 24, phase: 2.7 },
    { x: 4.1, z: 54, phase: 3.9 },
    { x: -66.5, z: -26, phase: 0.8 },
    { x: 66.5, z: -12, phase: 2.1 },
    { x: -16, z: 73.5, phase: 4.5 },
    { x: 24, z: -66.5, phase: 5.2 },
  ];
  const PUFFS_PER_VENT = 4;
  const steamMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  const steamInst = new THREE.InstancedMesh(
    sharedSphere,
    steamMat,
    steamVents.length * PUFFS_PER_VENT
  );
  steamInst.frustumCulled = false;
  root.add(steamInst);

  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  const update = (_dt: number, elapsed: number) => {
    // Pulse red rooftop aviation beacons like real NYC skyscrapers!
    neonRedMat.emissiveIntensity = 1.4 + Math.max(0, Math.sin(elapsed * 3.8)) * 1.8;

    // Drift translucent NYC manhole steam plumes upward
    let idx = 0;
    for (const v of steamVents) {
      for (let k = 0; k < PUFFS_PER_VENT; k++) {
        const cycle = (elapsed * 0.45 + v.phase + k / PUFFS_PER_VENT) % 1;
        const h = 0.4 + cycle * 6.8;
        const driftX = Math.sin(elapsed * 1.1 + v.phase + k) * (0.25 + cycle * 1.1);
        const driftZ = Math.cos(elapsed * 0.9 + v.phase) * (0.2 + cycle * 0.8);
        const radius = (0.38 + cycle * 1.35) * (1 - Math.max(0, cycle - 0.72) * 3.2);
        _p.set(v.x + driftX, h, v.z + driftZ);
        _s.set(Math.max(0.01, radius), Math.max(0.01, radius * 0.85), Math.max(0.01, radius));
        tmpM.compose(_p, qIdentity, _s);
        steamInst.setMatrixAt(idx++, tmpM);
      }
    }
    steamInst.instanceMatrix.needsUpdate = true;
  };

  const setWeatherMode = (mode: WeatherMode) => {
    const isNight = mode === 'night';
    const isRain = mode === 'rain';
    avengersGlowMat.emissiveIntensity = isNight ? 3.1 : isRain ? 2.6 : 1.9;
    oscorpGlowMat.emissiveIntensity = isNight ? 2.8 : isRain ? 2.4 : 1.7;
    neonAmberMat.emissiveIntensity = isNight ? 2.6 : isRain ? 2.1 : 1.4;
    skylightMat.emissiveIntensity = isNight ? 1.4 : isRain ? 1.0 : 0.35;
    steamMat.opacity = isRain ? 0.32 : isNight ? 0.26 : 0.18;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { update, setWeatherMode, dispose };
}
