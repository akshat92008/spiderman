import * as THREE from 'three';
import type { CombatEvent, PlayerState, Projectile, Vec3 } from '../game/types';
import type {PursuitRun} from '../game/campaignOperations';
import {loadPursuitVehicle} from './modelLoader';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
}

export interface VfxSystem {
  root: THREE.Group;
  updateWebLines: (
    player: PlayerState,
    wristWorldPos: THREE.Vector3,
    leftWristPos: THREE.Vector3,
    rightWristPos: THREE.Vector3,
    elapsed: number
  ) => void;
  updateProjectiles: (projectiles: Projectile[]) => void;
  updateBeaconAndMarkers: (
    waypoint: Vec3 | null,
    candidateAnchor: Vec3 | null,
    zipPoint: Vec3 | null,
    player: PlayerState,
    elapsed: number
  ) => void;
  updatePuzzleMarkers:(points:Vec3[],progress:number)=>void;
  updatePursuitTarget:(run:PursuitRun|null,wrist:THREE.Vector3)=>void;
  spawnFromEvent: (ev: CombatEvent) => void;
  stepParticles: (dt: number) => void;
  dispose: () => void;
}

const POOL_SIZE = 180;

/**
 * Zero-GC pooled particle system (THREE.InstancedMesh), dynamic taut/curved web strands
 * connected directly from the hero's wrist to real skyscraper anchors, web projectiles,
 * spider-sense halo, zip-point target ring, and mission sky-beacon.
 */
export function createVfxSystem(): VfxSystem {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // --- 1. VISIBLE DYNAMIC WEB-LINE STRANDS (Primary Swing Rope + Dual Web-Zip Strands) ---
  const webStrandGeo = tg(new THREE.CylinderGeometry(0.036, 0.026, 1, 6, 1, true));
  const webStrandMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.1,
    })
  );
  const swingWebMesh = new THREE.Mesh(webStrandGeo, webStrandMat);
  swingWebMesh.visible = false;
  swingWebMesh.frustumCulled = false;

  const zipWebLeft = new THREE.Mesh(webStrandGeo, webStrandMat);
  zipWebLeft.visible = false;
  zipWebLeft.frustumCulled = false;
  const zipWebRight = new THREE.Mesh(webStrandGeo, webStrandMat);
  zipWebRight.visible = false;
  zipWebRight.frustumCulled = false;

  // Web attachment impact splat at building anchor
  const anchorSplat = new THREE.Mesh(
    tg(new THREE.SphereGeometry(0.28, 8, 8)),
    webStrandMat
  );
  anchorSplat.visible = false;

  root.add(swingWebMesh, zipWebLeft, zipWebRight, anchorSplat);

  // --- 2. CANDIDATE ZIP POINT & MISSION SKY BEACON ---
  const zipMarker = new THREE.Mesh(
    tg(new THREE.RingGeometry(0.6, 0.92, 20)),
    tm(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    )
  );
  zipMarker.rotation.x = -Math.PI / 2;
  zipMarker.visible = false;
  root.add(zipMarker);

  // Subtle vertical translucent mission objective light pillar
  const beaconMesh = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.15, 0.35, 30, 12, 1, true)),
    tm(
      new THREE.MeshBasicMaterial({
        color: 0xe63946,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  beaconMesh.visible = false;
  root.add(beaconMesh);
  const objectiveRing=new THREE.Mesh(tg(new THREE.RingGeometry(1.15,1.28,40)),tm(new THREE.MeshBasicMaterial({color:0xe6c1a5,transparent:true,opacity:.68,side:THREE.DoubleSide,depthWrite:false})));
  objectiveRing.rotation.x=-Math.PI/2;objectiveRing.visible=false;root.add(objectiveRing);

  // Three labeled physical terminal props, allocated once and hidden outside the puzzle.
  const puzzleTextures:THREE.CanvasTexture[]=[];
  const puzzleTerminals=['A · POWER','B · SIGNAL','C · LOCKOUT'].map((label,i)=>{
    const group=new THREE.Group();group.visible=false;root.add(group);
    const housing=new THREE.Mesh(tg(new THREE.BoxGeometry(.8,1.05,.5)),tm(new THREE.MeshStandardMaterial({color:0x303e4a,roughness:.65,metalness:.35})));
    housing.position.y=.55;housing.castShadow=true;housing.receiveShadow=true;group.add(housing);
    const screen=new THREE.Mesh(tg(new THREE.BoxGeometry(.59,.30,.04)),tm(new THREE.MeshBasicMaterial({color:0x38bdf8})));
    screen.position.set(0,.83,.27);group.add(screen);
    const ring=new THREE.Mesh(tg(new THREE.RingGeometry(.75,.85,32)),tm(new THREE.MeshBasicMaterial({color:0x38bdf8,side:THREE.DoubleSide,transparent:true,opacity:.65,depthWrite:false})));
    ring.rotation.x=-Math.PI/2;ring.position.y=.06;group.add(ring);
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;const ctx=canvas.getContext('2d');
    if(ctx){ctx.fillStyle='#0c1721';ctx.fillRect(0,0,256,64);ctx.strokeStyle='#58bde4';ctx.strokeRect(2,2,252,60);ctx.font='bold 25px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f3f7fb';ctx.fillText(label,128,32);}
    const tex=new THREE.CanvasTexture(canvas);puzzleTextures.push(tex);const sprite=new THREE.Sprite(tm(new THREE.SpriteMaterial({map:tex,depthTest:true,depthWrite:false})));
    sprite.position.y=1.55;sprite.scale.set(2.8,.7,1);group.add(sprite);
    return {group,screen,ring};
  });
  const pursuitGroup=new THREE.Group();pursuitGroup.visible=false;root.add(pursuitGroup);
  let pursuitModel:THREE.Group|null=null,pursuitLoading=false,pursuitDisposed=false;
  const pursuitRing=new THREE.Mesh(tg(new THREE.RingGeometry(2.8,3.0,48)),tm(new THREE.MeshBasicMaterial({color:0xf6b45d,side:THREE.DoubleSide,transparent:true,opacity:.7,depthWrite:false})));
  pursuitRing.rotation.x=-Math.PI/2;pursuitRing.position.y=.12;pursuitGroup.add(pursuitRing);
  const pursuitTether=new THREE.Mesh(tg(new THREE.CylinderGeometry(.018,.018,1,5)),tm(new THREE.MeshBasicMaterial({color:0xe8f4ff})));pursuitTether.visible=false;root.add(pursuitTether);
  const disposePursuit=(model:THREE.Group)=>model.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});
  const updatePursuitTarget=(run:PursuitRun|null,wrist:THREE.Vector3)=>{
    pursuitGroup.visible=Boolean(run);pursuitTether.visible=false;
    if(!run)return;
    if(!pursuitModel&&!pursuitLoading){
      pursuitLoading=true;loadPursuitVehicle().then(model=>{
        if(pursuitDisposed){disposePursuit(model);return;}
        pursuitModel=model;pursuitGroup.add(model);
      }).catch(()=>{pursuitLoading=false;});
    }
    pursuitGroup.position.set(run.position.x,run.position.y+.035,run.position.z);pursuitGroup.rotation.y=run.yaw;
    pursuitRing.material.color.setHex(run.stopped?0x4ade80:0xf6b45d);
    if(run.flash>0){_a.set(run.position.x,run.position.y+1.1,run.position.z);orientCylinder(pursuitTether,wrist,_a);}
  };
  const updatePuzzleMarkers=(points:Vec3[],progress:number)=>{
    const linked=[1,0,2].slice(0,progress);
    for(const [i,terminal] of puzzleTerminals.entries()){
     const pos=points[i];terminal.group.visible=Boolean(pos);
     if(!pos)continue;terminal.group.position.set(pos.x,pos.y,pos.z);
     const color=linked.includes(i)?0x4ade80:0x38bdf8;
     terminal.screen.material.color.setHex(color);terminal.ring.material.color.setHex(color);
    }
  };

  // Spider-Sense Danger Halo above Hero's Head
  const senseHalo = new THREE.Mesh(
    tg(new THREE.RingGeometry(0.45, 0.62, 16)),
    tm(
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    )
  );
  senseHalo.visible = false;
  root.add(senseHalo);

  // --- 3. PROJECTILES INSTANCED POOL ---
  const MAX_PROJ = 48;
  const projInst = new THREE.InstancedMesh(
    tg(new THREE.SphereGeometry(0.32, 8, 8)),
    tm(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    MAX_PROJ
  );
  projInst.frustumCulled = false;
  projInst.count = 0;
  root.add(projInst);

  // --- 4. ZERO-GC POOLED PARTICLE RING BUFFER (THREE.InstancedMesh) ---
  const partInst = new THREE.InstancedMesh(
    tg(new THREE.OctahedronGeometry(0.24, 0)),
    tm(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })),
    POOL_SIZE
  );
  partInst.frustumCulled = false;
  root.add(partInst);

  const pool: ParticleSlot[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    pool.push({
      active: false,
      life: 0,
      maxLife: 0.4,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      scale: 1,
      color: new THREE.Color(0xffffff),
    });
  }
  let poolCursor = 0;
  // A fixed-size pool for short-lived shock rings; no allocations on combat hits.
  const impactGeo=tg(new THREE.RingGeometry(.84,1,32));
  const impactRings=Array.from({length:8},()=>{
    const material=tm(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));
    const mesh=new THREE.Mesh(impactGeo,material);
    mesh.rotation.x=-Math.PI/2;mesh.visible=false;
    root.add(mesh);
    return {mesh,material,life:0,duration:.35,radius:1};
  });
  let ringCursor=0;
  const emitRing=(pos:Vec3,color:number,radius:number,duration:number)=>{
    const r=impactRings[ringCursor];ringCursor=(ringCursor+1)%impactRings.length;
    r.life=duration;r.duration=duration;r.radius=radius;
    r.material.color.setHex(color);r.material.opacity=.6;
    r.mesh.position.set(pos.x,pos.y+.12,pos.z);
    r.mesh.scale.setScalar(.15);r.mesh.visible=true;
  };

  // Pre-allocated scratch math objects (zero GC per frame)
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  const _color = new THREE.Color();

  const orientCylinder = (mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, radiusScale = 1) => {
    _dir.subVectors(to, from);
    const len = _dir.length();
    if (len < 0.05) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    _mid.addVectors(from, to).multiplyScalar(0.5);
    mesh.position.copy(_mid);
    _dir.divideScalar(len);
    _quat.setFromUnitVectors(_up, _dir);
    mesh.quaternion.copy(_quat);
    mesh.scale.set(radiusScale, len, radiusScale);
  };

  const emitBurst = (
    origin: Vec3,
    count: number,
    speed: number,
    hexColor: number,
    maxLife: number,
    baseScale: number
  ) => {
    for (let i = 0; i < count; i++) {
      const slot = pool[poolCursor];
      poolCursor = (poolCursor + 1) % POOL_SIZE;
      slot.active = true;
      slot.life = maxLife * (0.7 + Math.random() * 0.5);
      slot.maxLife = slot.life;
      slot.pos.set(origin.x, origin.y, origin.z);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI;
      const spd = speed * (0.45 + Math.random() * 0.85);
      slot.vel.set(
        Math.cos(theta) * Math.cos(phi) * spd,
        Math.sin(phi) * spd + speed * 0.25,
        Math.sin(theta) * Math.cos(phi) * spd
      );
      slot.scale = baseScale * (0.65 + Math.random() * 0.75);
      slot.color.setHex(hexColor);
    }
  };

  const spawnFromEvent = (ev: CombatEvent) => {
    const pos = ev.position;
    switch (ev.type) {
      case 'swing_attach':
      case 'web_shot':
        emitBurst(pos, 6, 6, 0xe2e8f0, 0.35, 0.75);
        break;
      case 'swing_boost':
      case 'point_launch':
        emitBurst(pos, 14, 11, 0x38bdf8, 0.45, 0.95);
        break;
      case 'melee_hit':
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 10, 9, 0xfbbf24, 0.32, 0.95);
        break;
      case 'heavy_hit':
      case 'finisher':
      case 'boss_slam':
        emitBurst({ x: pos.x, y: pos.y + 1.0, z: pos.z }, 14, 12, 0xffc077, 0.25, 0.7);
        emitBurst({ x: pos.x, y: pos.y + 0.6, z: pos.z }, 6, 7, 0xd6d3d1, 0.35, 0.65);
        if(ev.label==='GROUND SLAM'||ev.type==='boss_slam')emitRing(pos,0xe7d7bd,ev.type==='boss_slam'?7:8.5,.42);
        break;
      case 'perfect_dodge':
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 16, 10, 0x38bdf8, 0.45, 1.15);
        break;
      case 'enemy_ko':
      case 'crime_clear':
      case 'victory':
        emitBurst({ x: pos.x, y: pos.y + 1.2, z: pos.z }, 22, 12, 0xfde047, 0.65, 1.3);
        break;
      case 'player_hit':
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 14, 9, 0xef4444, 0.4, 1.15);
        break;
      case 'web_bomb_detonate':
        emitRing(pos,0xe2e8f0,7,.4);
        emitBurst({ x: pos.x, y: pos.y + 0.9, z: pos.z }, 28, 16, 0xe2e8f0, 0.55, 1.4);
        emitBurst({ x: pos.x, y: pos.y + 1.0, z: pos.z }, 14, 12, 0xa78bfa, 0.45, 1.15);
        break;
      case 'electric_arc':
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 18, 14, 0x38bdf8, 0.38, 1.15);
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 10, 11, 0xfacc15, 0.32, 0.95);
        break;
      case 'concussive_blast':
        emitRing(pos,0xf5d0a9,8,.38);
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 26, 20, 0xfb923c, 0.42, 1.35);
        emitBurst({ x: pos.x, y: pos.y + 1.1, z: pos.z }, 12, 14, 0xfef08a, 0.35, 1.0);
        break;
      case 'drone_deploy':
        emitBurst({ x: pos.x, y: pos.y + 0.2, z: pos.z }, 14, 9, 0xf43f5e, 0.45, 0.95);
        break;
      case 'suit_power':
        emitBurst({ x: pos.x, y: pos.y + 1.2, z: pos.z }, 32, 18, 0x38bdf8, 0.65, 1.5);
        emitBurst({ x: pos.x, y: pos.y + 1.2, z: pos.z }, 18, 15, 0xf8fafc, 0.55, 1.2);
        break;
      case 'hulk_smash':
        emitRing(pos,0x9cb58c,9,.45);
        emitBurst({ x: pos.x, y: pos.y + 0.4, z: pos.z }, 30, 18, 0x22c55e, 0.6, 1.65);
        emitBurst({ x: pos.x, y: pos.y + 0.4, z: pos.z }, 18, 14, 0xf59e0b, 0.5, 1.25);
        break;
      case 'hulk_clap':
        emitBurst({ x: pos.x, y: pos.y + 1.5, z: pos.z }, 32, 22, 0x86efac, 0.55, 1.55);
        emitBurst({ x: pos.x, y: pos.y + 1.5, z: pos.z }, 16, 16, 0xf8fafc, 0.45, 1.2);
        break;
      case 'hulk_roar':
        emitBurst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, 36, 20, 0x16a34a, 0.7, 1.7);
        emitBurst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, 20, 16, 0xa3e635, 0.55, 1.3);
        break;
      case 'repulsor_blast':
        emitBurst({ x: pos.x, y: pos.y + 1.2, z: pos.z }, 24, 17, 0x38bdf8, 0.48, 1.35);
        emitBurst({ x: pos.x, y: pos.y + 1.2, z: pos.z }, 14, 13, 0xe0f2fe, 0.36, 1.05);
        break;
      case 'doom_blast':
        emitBurst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, 24, 16, 0x10b981, 0.5, 1.4);
        emitBurst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, 12, 12, 0xfacc15, 0.4, 1.05);
        break;
      case 'doom_shield':
        emitBurst({ x: pos.x, y: pos.y + 1.5, z: pos.z }, 30, 15, 0x34d399, 0.65, 1.5);
        emitBurst({ x: pos.x, y: pos.y + 1.5, z: pos.z }, 16, 12, 0xfde047, 0.5, 1.15);
        break;
      case 'land_hard':
        emitBurst({ x: pos.x, y: pos.y + 0.2, z: pos.z }, 12, 8, 0xcbd5e1, 0.4, 1.0);
        break;
      default:
        emitBurst(pos, 5, 5, 0xe2e8f0, 0.3, 0.7);
    }
  };

  const stepParticles = (dt: number) => {
    for(const r of impactRings){
      if(r.life<=0)continue;
      r.life=Math.max(0,r.life-dt);
      const t=1-r.life/r.duration;
      r.mesh.scale.setScalar(.15+r.radius*(1-(1-t)**2));
      r.material.opacity=.6*(1-t)**2;
      r.mesh.visible=r.life>0;
    }
    let activeCount = 0;
    _quat.identity();
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vel.y -= 14 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      const s = p.scale * t;
      _scale.set(s, s, s);
      _mat4.compose(p.pos, _quat, _scale);
      partInst.setMatrixAt(activeCount, _mat4);
      partInst.setColorAt(activeCount, p.color);
      activeCount++;
    }
    partInst.count = activeCount;
    partInst.instanceMatrix.needsUpdate = true;
    if (partInst.instanceColor) partInst.instanceColor.needsUpdate = true;
  };

  const updateWebLines = (
    player: PlayerState,
    wristWorldPos: THREE.Vector3,
    leftWristPos: THREE.Vector3,
    rightWristPos: THREE.Vector3,
    _elapsed: number
  ) => {
    if (player.swing.active) {
      _b.set(player.swing.anchor.x, player.swing.anchor.y, player.swing.anchor.z);
      const thickness = 0.9 + player.swing.tension * 0.5;
      orientCylinder(swingWebMesh, wristWorldPos, _b, thickness);
      anchorSplat.visible = true;
      anchorSplat.position.copy(_b);
    } else {
      swingWebMesh.visible = false;
      anchorSplat.visible = false;
    }

    if (player.webZip.active) {
      _a.set(player.webZip.target.x, player.webZip.target.y, player.webZip.target.z);
      orientCylinder(zipWebLeft, leftWristPos, _a, 1.0);
      orientCylinder(zipWebRight, rightWristPos, _a, 1.0);
    } else {
      zipWebLeft.visible = false;
      zipWebRight.visible = false;
    }
  };

  const updateProjectiles = (projectiles: Projectile[]) => {
    const count = Math.min(projectiles.length, MAX_PROJ);
    _quat.identity();
    for (let i = 0; i < count; i++) {
      const p = projectiles[i];
      _a.set(p.position.x, p.position.y, p.position.z);
      const sc =
        p.type === 'plasma' || p.type === 'web_bomb'
          ? 1.85
          : p.type === 'impact_web' || p.type === 'volt_bolt'
          ? 1.55
          : p.type === 'electric_web'
          ? 1.35
          : 1.05;
      _scale.set(sc, sc, sc);
      _mat4.compose(_a, _quat, _scale);
      projInst.setMatrixAt(i, _mat4);
      if (p.type === 'web') _color.setHex(0xf8fafc);
      else if (p.type === 'impact_web') _color.setHex(0x38bdf8);
      else if (p.type === 'web_bomb') _color.setHex(0xc4b5fd);
      else if (p.type === 'electric_web' || p.type === 'volt_bolt') _color.setHex(0xfacc15);
      else if (p.type === 'drone_bolt') _color.setHex(0xf43f5e);
      else if (p.type === 'plasma') _color.setHex(0x84cc16);
      else _color.setHex(0xff5252);
      projInst.setColorAt(i, _color);
    }
    projInst.count = count;
    projInst.instanceMatrix.needsUpdate = true;
    if (projInst.instanceColor) projInst.instanceColor.needsUpdate = true;
  };

  const updateBeaconAndMarkers = (
    waypoint: Vec3 | null,
    _candidateAnchor: Vec3 | null,
    zipPoint: Vec3 | null,
    player: PlayerState,
    elapsed: number
  ) => {
    if (zipPoint && !player.webZip.active) {
      zipMarker.visible = true;
      zipMarker.position.set(zipPoint.x, zipPoint.y + 0.18, zipPoint.z);
      const pulse = 1 + Math.sin(elapsed * 7) * 0.14;
      zipMarker.scale.setScalar(pulse);
    } else {
      zipMarker.visible = false;
    }

    if (waypoint) {
      const dist=Math.hypot(player.position.x-waypoint.x,player.position.z-waypoint.z);
      beaconMesh.visible = dist>65;
      beaconMesh.position.set(waypoint.x, waypoint.y + 15, waypoint.z);
      objectiveRing.visible=true;objectiveRing.position.set(waypoint.x,waypoint.y+.12,waypoint.z);
      objectiveRing.scale.setScalar(1+Math.sin(elapsed*2)*.08);
    } else {
      beaconMesh.visible = false;objectiveRing.visible=false;
    }

    if (player.spiderSenseActive) {
      senseHalo.visible = true;
      senseHalo.position.set(player.position.x, player.position.y + 2.05, player.position.z);
      senseHalo.rotation.y = elapsed * 6;
      const sc = 1 + Math.sin(elapsed * 20) * 0.2;
      senseHalo.scale.setScalar(sc);
    } else {
      senseHalo.visible = false;
    }
  };

  return {
    root,
    updateWebLines,
    updateProjectiles,
    updateBeaconAndMarkers,
    updatePuzzleMarkers,
    updatePursuitTarget,
    spawnFromEvent,
    stepParticles,
    dispose: () => {
      pursuitDisposed=true;if(pursuitModel)disposePursuit(pursuitModel);
      puzzleTextures.forEach(t=>t.dispose());
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
