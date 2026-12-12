import * as THREE from 'three';
import type {CombatEvent,Vec3} from '../game/types';
export function createCombatDecals(high:boolean,reduced:boolean){
 const root=new THREE.Group(),geo=new THREE.PlaneGeometry(1,1);
 let disposed=false,ready=false,cursor=0;
 const loader=new THREE.TextureLoader();
 const textures=['scorch_01','scorch_03'].map(name=>loader.load('/vfx/kenney/'+name+'.png',()=>{if(!disposed){loaded++;ready=loaded===2;}}));
 let loaded=0;for(const tex of textures){tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=2;}
 const pool=Array.from({length:reduced?0:high?18:10},()=>{
  const material=new THREE.MeshBasicMaterial({map:textures[0],color:0x57534c,transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3});
  const mesh=new THREE.Mesh(geo,material);mesh.visible=false;root.add(mesh);return {mesh,material,life:0};
 });
 const up=new THREE.Vector3(0,0,1),normal=new THREE.Vector3();
 function emit(ev:CombatEvent,ground:Vec3|null){
  if(!ready||!pool.length)return;
  const groundHit=ground&&(ev.type==='boss_slam'||ev.type==='hulk_smash'||ev.type==='hulk_clap'||ev.label==='GROUND SLAM'||ev.type==='crate_break'&&ev.surface==='ground');
  const wallHit=ev.type==='projectile_impact'&&ev.surface==='wall'&&ev.direction&&(ev.projectileKind==='bullet'||ev.projectileKind==='plasma'||ev.projectileKind==='volt_bolt');
  if(!groundHit&&!wallHit)return;
  const d=pool[cursor];cursor=(cursor+1)%pool.length;d.life=wallHit?8:12;
  d.material.map=textures[wallHit?0:1];d.material.opacity=wallHit?.5:.34;d.material.color.setHex(wallHit?0x57534e:0x79746c);
  if(wallHit&&ev.direction){normal.set(ev.direction.x,ev.direction.y,ev.direction.z).normalize();d.mesh.position.set(ev.position.x,ev.position.y,ev.position.z).addScaledVector(normal,.027);d.mesh.quaternion.setFromUnitVectors(up,normal);d.mesh.scale.setScalar(ev.projectileKind==='bullet'?.36:.95);}
  else if(ground){d.mesh.position.set(ground.x,ground.y+.035,ground.z);d.mesh.rotation.set(-Math.PI/2,0,Math.random()*Math.PI*2);d.mesh.scale.setScalar(ev.type==='crate_break'?1.5:Math.min(4,(ev.radius??4)*.52));}
  d.mesh.visible=true;
 }
 function step(dt:number,viewer?:Vec3){for(const d of pool){if(d.life<=0)continue;d.life=Math.max(0,d.life-dt);d.material.opacity=Math.min(d.material.opacity,d.life*.16);d.mesh.visible=d.life>0&&(!viewer||Math.hypot(d.mesh.position.x-viewer.x,d.mesh.position.z-viewer.z)<75);}}
 function clear(){for(const d of pool){d.life=0;d.mesh.visible=false;}}
 return {root,emit,step,clear,dispose(){disposed=true;clear();geo.dispose();for(const d of pool)d.material.dispose();textures.forEach(t=>t.dispose());}};
}
