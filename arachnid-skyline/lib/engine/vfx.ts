import * as THREE from 'three';
import type { CombatEvent, PlayerState, Projectile, Vec3 } from '../game/types';
import type {PursuitRun} from '../game/campaignOperations';
import {loadPursuitVehicle} from './modelLoader';
import {combatFxStyle,projectileFx,combatFxBudget} from '../game/combatVfx';
import {createArtworkVfx} from './artworkVfx';
import {createCombatDecals} from './combatDecals';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  debris:boolean;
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
  updatePuzzleMarkers:(points:Vec3[],progress:number,order?:readonly number[])=>void;
  updatePursuitTarget:(run:PursuitRun|null,wrist:THREE.Vector3)=>void;
  spawnFromEvent: (ev: CombatEvent,ground?:Vec3|null) => void;
  clearDecals:()=>void;
  stepParticles: (dt: number,cameraRotation?:THREE.Quaternion) => void;
  dispose: () => void;
}


/**
 * Zero-GC pooled particle system (THREE.InstancedMesh), dynamic taut/curved web strands
 * connected directly from the hero's wrist to real skyscraper anchors, web projectiles,
 * spider-sense halo, zip-point target ring, and mission sky-beacon.
 */
export function createVfxSystem(highQuality=false,reducedMotion=false): VfxSystem {
  const budget=combatFxBudget(highQuality,reducedMotion),POOL_SIZE=budget.sparks;
  const root = new THREE.Group();
  const artwork=createArtworkVfx(highQuality,reducedMotion),decals=createCombatDecals(highQuality,reducedMotion);root.add(artwork.root,decals.root);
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
  const webStrandGeo = tg(new THREE.CylinderGeometry(0.017, 0.013, 1, 5, 1, true));
  const webStrandMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.13,
      roughness: 0.7,
      metalness: 0,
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
  const anchorTexture=new THREE.TextureLoader().load('/vfx/generated/generated_web_splat.webp',undefined,undefined,()=>{new THREE.TextureLoader().load('/vfx/kenney/magic_03.png',t=>{anchorTexture.image=t.image;anchorTexture.needsUpdate=true;t.dispose();});});
  anchorTexture.colorSpace=THREE.SRGBColorSpace;
  const anchorSplat=new THREE.Sprite(tm(new THREE.SpriteMaterial({map:anchorTexture,transparent:true,depthWrite:false,opacity:.9})));
  anchorSplat.scale.set(.65,.65,1);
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
  const updatePuzzleMarkers=(points:Vec3[],progress:number,order:readonly number[]=[1,0,2])=>{
    const linked=order.slice(0,progress);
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
    tg(new THREE.SphereGeometry(0.5, 8, 6)),
    tm(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    MAX_PROJ
  );
  projInst.frustumCulled = false;
  projInst.count = 0;
  projInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const trailGeo=tg(new THREE.PlaneGeometry(1,1));artwork.applyTrailUV(trailGeo);
  const trailInst=new THREE.InstancedMesh(trailGeo,tm(new THREE.MeshBasicMaterial({map:artwork.atlas,color:0xffffff,transparent:true,opacity:.72,depthWrite:false,side:THREE.DoubleSide})),MAX_PROJ);
  trailInst.frustumCulled=false;trailInst.count=0;trailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const webGeo=tg(new THREE.PlaneGeometry(1,1));artwork.applyTrailUV(webGeo,'generated_web_bolt',true);
  const webInst=new THREE.InstancedMesh(webGeo,tm(new THREE.MeshBasicMaterial({map:artwork.atlas,transparent:true,opacity:.96,depthWrite:false,side:THREE.DoubleSide,toneMapped:false})),MAX_PROJ);
  webInst.frustumCulled=false;webInst.count=0;webInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(projInst,trailInst,webInst);

  // --- 4. ZERO-GC POOLED PARTICLE RING BUFFER (THREE.InstancedMesh) ---
  const partInst = new THREE.InstancedMesh(
    tg(new THREE.OctahedronGeometry(0.18, 0)),
    tm(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    POOL_SIZE
  );
  partInst.frustumCulled = false;
  partInst.count=0;partInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
      color: new THREE.Color(0xffffff),debris:false,
    });
  }
  let poolCursor = 0;
  // A fixed-size pool for short-lived shock rings; no allocations on combat hits.
  const impactGeo=tg(new THREE.RingGeometry(.92,1,48));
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
    r.material.color.setHex(color);r.material.opacity=.55;
    r.mesh.position.set(pos.x,pos.y+.12,pos.z);
    r.mesh.scale.setScalar(.15);r.mesh.visible=true;
  };

  // Fixed pools: a tapered crescent for attack sweeps, plus soft dust cards.
  // No bloom, dynamic combat lights, full-screen flashes, or per-hit geometry.
  const arcGeo=tg(new THREE.RingGeometry(.74,1,24,1,-.92,1.84));
  const arcs=Array.from({length:budget.arcs},()=>{
    const material=tm(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));
    const mesh=new THREE.Mesh(arcGeo,material);mesh.visible=false;root.add(mesh);
    return {mesh,material,life:0,duration:.25,size:1,yaw:0};
  });
  let arcCursor=0;
  const emitArc=(pos:Vec3,color:number,yaw:number,size:number,life:number,lift:number)=>{
    const a=arcs[arcCursor];arcCursor=(arcCursor+1)%arcs.length;
    a.life=life;a.duration=life;a.size=size;a.yaw=yaw;
    a.mesh.position.set(pos.x,pos.y+lift,pos.z);a.mesh.rotation.set(-Math.PI*.44,0,yaw-Math.PI/2);
    a.material.color.setHex(color);a.material.opacity=.58;a.mesh.scale.setScalar(size*.65);a.mesh.visible=true;
  };
  const dustCanvas=document.createElement('canvas');dustCanvas.width=dustCanvas.height=64;
  const dustCtx=dustCanvas.getContext('2d')!;
  const gradient=dustCtx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'rgba(255,255,255,.7)');gradient.addColorStop(.42,'rgba(255,255,255,.48)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  dustCtx.fillStyle=gradient;dustCtx.fillRect(0,0,64,64);
  const dustTexture=new THREE.CanvasTexture(dustCanvas),dustGeo=tg(new THREE.PlaneGeometry(1,1));
  const dust=Array.from({length:budget.dust},()=>{
    const material=tm(new THREE.MeshBasicMaterial({map:dustTexture,color:0xaaa199,transparent:true,opacity:0,depthWrite:false}));
    const mesh=new THREE.Mesh(dustGeo,material);mesh.visible=false;root.add(mesh);
    return {mesh,material,life:0,duration:.6,size:1,vx:0,vz:0};
  });
  let dustCursor=0,fxEventCount=0;
  const emitDust=(pos:Vec3,color:number,count:number,size:number)=>{
    if(!dust.length)return;
    for(let i=0;i<Math.min(count,dust.length);i++){
      const d=dust[dustCursor];dustCursor=(dustCursor+1)%dust.length;
      const theta=Math.random()*Math.PI*2;d.vx=Math.cos(theta)*(1+Math.random()*2);d.vz=Math.sin(theta)*(1+Math.random()*2);
      d.duration=d.life=.55+Math.random()*.35;d.size=size*(.7+Math.random()*.45);
      d.mesh.position.set(pos.x+d.vx*.2,pos.y+.35,pos.z+d.vz*.2);d.mesh.scale.setScalar(d.size*.35);
      d.material.color.setHex(color);d.material.opacity=.17;d.mesh.visible=true;
    }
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
  const _cameraForward=new THREE.Vector3(0,0,1),_trailRight=new THREE.Vector3(),_trailNormal=new THREE.Vector3(),_trailBasis=new THREE.Matrix4();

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
    baseScale: number,
    direction?:Vec3,
    debris=false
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
      if(direction&&!debris){slot.vel.x+=direction.x*speed*.55;slot.vel.y+=direction.y*speed*.55;slot.vel.z+=direction.z*speed*.55;}
      slot.debris=debris;
      slot.scale = baseScale * (0.65 + Math.random() * 0.75);
      slot.color.setHex(hexColor);
    }
  };

  const spawnFromEvent=(ev:CombatEvent,ground:Vec3|null=null)=>{
    decals.emit(ev,ground);
    const fx=combatFxStyle(ev);if(!fx)return;
    const authored=artwork.emit(ev);
    const p=ev.position,origin={x:p.x,y:p.y+fx.lift,z:p.z};
    const n=Math.max(2,Math.round(fx.sparks*budget.emission*(authored?.42:1))),intensity=Math.max(.55,Math.min(1.5,ev.intensity??1));
    emitBurst(origin,n,fx.speed*intensity,fx.primary,fx.life,.62,ev.direction);
    emitBurst(origin,Math.max(2,Math.round(n*.35)),fx.speed*.72,fx.secondary,fx.life*.72,.38,ev.direction);
    if(fx.dust>0){
      emitBurst({x:p.x,y:p.y+.2,z:p.z},Math.round(fx.dust*2*budget.emission),fx.speed*.45,fx.debris,fx.life*1.35,1.0,undefined,true);
      if(!authored)emitDust(p,fx.debris,Math.max(1,Math.round(fx.dust*budget.emission)),fx.ring?Math.min(3.8,fx.ring*.45):1.7);
    }
    if(!authored&&fx.ring>0)emitRing(p,fx.secondary,fx.ring,Math.max(.32,fx.life));
    if(!authored&&fx.arc){
      const dir=ev.direction??{x:0,y:0,z:-1},yaw=Math.atan2(dir.x,-dir.z);
      const size=ev.type==='boss_claw'?Math.min(4.8,ev.radius??3):ev.type==='boss_charge'?2.5:ev.type==='boss_beam'||ev.type==='doom_blast'||ev.type==='repulsor_blast'?1.25:ev.type==='heavy_hit'||ev.type==='finisher'?1.9:1.25;
      emitArc(p,fx.primary,yaw,size,Math.min(.32,fx.life),fx.lift);
    }
    if(typeof document!=='undefined'){
      const d=document.documentElement.dataset;d.combatFxLastEvent=ev.type;d.combatFxLastSource=ev.source??'generic';d.combatFxEventCount=String(++fxEventCount);
      if(ev.source&&ev.type.startsWith('boss_')||ev.type==='hulk_smash'||ev.type==='hulk_clap'||ev.type==='doom_blast')d.combatFxLastBossAttack=ev.type+':'+(ev.source??'generic');
    }
  };

  const stepParticles = (dt: number,cameraRotation?:THREE.Quaternion) => {
    artwork.step(dt,cameraRotation);decals.step(dt);
    if(cameraRotation)_cameraForward.set(0,0,1).applyQuaternion(cameraRotation);
    for(const a of arcs){if(a.life<=0)continue;a.life=Math.max(0,a.life-dt);const t=1-a.life/a.duration;a.mesh.scale.setScalar(a.size*(.65+.5*t));a.mesh.rotation.z=a.yaw-Math.PI/2+t*.5;a.material.opacity=.58*(1-t)**1.6;a.mesh.visible=a.life>0;}
    for(const d of dust){if(d.life<=0)continue;d.life=Math.max(0,d.life-dt);const t=1-d.life/d.duration;d.mesh.position.x+=d.vx*dt;d.mesh.position.z+=d.vz*dt;d.mesh.position.y+=dt*.45;if(cameraRotation)d.mesh.quaternion.copy(cameraRotation);d.mesh.scale.setScalar(d.size*(.35+t*1.45));d.material.opacity=.22*Math.sin(Math.PI*Math.min(1,t));d.mesh.visible=d.life>0;}
    for(const r of impactRings){
      if(r.life<=0)continue;
      r.life=Math.max(0,r.life-dt);
      const t=1-r.life/r.duration;
      r.mesh.scale.setScalar(.15+(r.radius-.15)*(1-(1-t)**2));
      r.material.opacity=.55*(1-t)**1.6;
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
      p.vel.y -= (p.debris?17:7)*dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      const s = p.scale * t;
      _dir.copy(p.vel);if(_dir.lengthSq()>.001)_quat.setFromUnitVectors(_up,_dir.normalize());else _quat.identity();
      _scale.set(s,p.debris?s*1.1:s*(2.4+Math.min(3,p.vel.length()*.12)),s);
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
      const thickness = 0.9 + Math.min(1,Math.max(0,player.swing.tension)) * 0.3;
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
    let physicalCount=0,webCount=0;
    for (let i = 0; i < count; i++) {
      const p = projectiles[i];
      _a.set(p.position.x, p.position.y, p.position.z);
      const fx=projectileFx(p),speed=Math.hypot(p.velocity.x,p.velocity.y,p.velocity.z);
      _dir.set(p.velocity.x,p.velocity.y,p.velocity.z);if(speed>.001)_quat.setFromUnitVectors(_up,_dir.normalize());else{_dir.set(0,1,0);_quat.identity();}
      _scale.set(fx.width*2,Math.min(fx.length,.35+speed*.016),fx.width*2);
      const isWeb=!p.fromEnemy&&['web','impact_web','electric_web','web_bomb'].includes(p.type)&&artwork.isReady();
      if(!isWeb){_mat4.compose(_a,_quat,_scale);projInst.setMatrixAt(physicalCount,_mat4);_color.setHex(fx.color);projInst.setColorAt(physicalCount,_color);}
      if(!isWeb)_a.addScaledVector(_dir,-fx.length*.65);
      _trailRight.crossVectors(_dir,_cameraForward);
      if(_trailRight.lengthSq()>.0001){_trailRight.normalize();_trailNormal.crossVectors(_trailRight,_dir).normalize();_trailBasis.makeBasis(_trailRight,_dir,_trailNormal);_quat.setFromRotationMatrix(_trailBasis);}
      if(isWeb){
        _scale.set(p.type==='web_bomb'?.7:.48,p.type==='impact_web'?1.8:1.2,1);_mat4.compose(_a,_quat,_scale);webInst.setMatrixAt(webCount++,_mat4);
      }else{_scale.set(fx.width*3.6,fx.length*1.7,1);_mat4.compose(_a,_quat,_scale);trailInst.setMatrixAt(physicalCount,_mat4);trailInst.setColorAt(physicalCount,_color);physicalCount++;}
    }
    projInst.count=physicalCount;trailInst.count=artwork.isReady()?physicalCount:0;webInst.count=webCount;
    if(webCount>0)webInst.instanceMatrix.needsUpdate=true;
    const webCountStr=String(webCount);
    if(document.documentElement.dataset.webProjectileVisuals!==webCountStr)document.documentElement.dataset.webProjectileVisuals=webCountStr;
    trailInst.instanceMatrix.needsUpdate=true;if(trailInst.instanceColor)trailInst.instanceColor.needsUpdate=true;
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
    spawnFromEvent,clearDecals:decals.clear,
    stepParticles,
    dispose: () => {
      pursuitDisposed=true;if(pursuitModel)disposePursuit(pursuitModel);
      puzzleTextures.forEach(t=>t.dispose());anchorTexture.dispose();
      decals.dispose();artwork.dispose();dustTexture.dispose();partInst.dispose();projInst.dispose();trailInst.dispose();webInst.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
