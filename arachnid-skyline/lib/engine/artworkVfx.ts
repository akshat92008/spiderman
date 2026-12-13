import * as THREE from 'three';
import {FX_ARTWORK,artworkLayers,type FxLayer,type FxArtwork} from '../game/vfxArtwork';
import type {CombatEvent} from '../game/types';
const COLS=8,ROWS=5,CELL=128,PAD=4;
const index=new Map(FX_ARTWORK.map((name,i)=>[name,i]));
const cellRect=(name:FxArtwork)=>{
 const i=index.get(name)!,x=i%COLS,y=Math.floor(i/COLS);
 return new THREE.Vector4((x*CELL+PAD)/(COLS*CELL),1-((y+1)*CELL-PAD)/(ROWS*CELL),(CELL-PAD*2)/(COLS*CELL),(CELL-PAD*2)/(ROWS*CELL));
};
const rects=new Map(FX_ARTWORK.map(n=>[n,cellRect(n)]));
const vertexShader=`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
`;
const fragmentShader=`
uniform sampler2D atlas;
uniform vec4 frameA,frameB;
uniform float frameMix,opacity;
uniform vec3 tint;
varying vec2 vUv;
void main(){
 vec4 a=texture2D(atlas,frameA.xy+vUv*frameA.zw);
 vec4 b=texture2D(atlas,frameB.xy+vUv*frameB.zw);
 float alpha=mix(a.a,b.a,frameMix);
 vec3 rgb=mix(a.rgb*a.a,b.rgb*b.a,frameMix)/max(alpha,.0001);
 if(alpha*opacity<.008)discard;
 gl_FragColor=vec4(rgb*tint,alpha*opacity);
 #include <colorspace_fragment>
}
`;
export function createArtworkVfx(high:boolean,reduced:boolean){
 const root=new THREE.Group(),geometry=new THREE.PlaneGeometry(1,1);
 const canvas=document.createElement('canvas');canvas.width=COLS*CELL;canvas.height=ROWS*CELL;
 const ctx=canvas.getContext('2d')!;
 const atlas=new THREE.CanvasTexture(canvas);atlas.colorSpace=THREE.SRGBColorSpace;atlas.generateMipmaps=false;
 atlas.minFilter=THREE.LinearFilter;atlas.magFilter=THREE.LinearFilter;
 let ready=false,disposed=false,emitted=0,clock=0,cursor=0;
 const loaded=new Set<FxArtwork>(),fallbacks:FxArtwork[]=[];
 const pool=Array.from({length:reduced?3:high?14:8},()=>{
  const material=new THREE.ShaderMaterial({uniforms:{atlas:{value:atlas},frameA:{value:new THREE.Vector4()},frameB:{value:new THREE.Vector4()},frameMix:{value:0},opacity:{value:0},tint:{value:new THREE.Color(0xffffff)}},vertexShader,fragmentShader,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  material.toneMapped=false;
  const mesh=new THREE.Mesh(geometry,material);mesh.visible=false;mesh.renderOrder=12;root.add(mesh);
  return {mesh,material,layer:null as FxLayer|null,born:0,roll:0};
 });
 const status=document.documentElement.dataset;status.vfxArtwork='loading';status.vfxArtworkFrames='0';
 const load=(name:FxArtwork)=>new Promise<void>((resolve,reject)=>{
  const img=new Image();img.onload=()=>{
   if(!disposed){const i=index.get(name)!,x=i%COLS*CELL+PAD,y=Math.floor(i/COLS)*CELL+PAD;
    const size=CELL-2*PAD,scale=Math.min(size/img.naturalWidth,size/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.drawImage(img,x+(size-w)/2,y+(size-h)/2,w,h);
    loaded.add(name);
   }resolve();
  };img.onerror=()=>reject(new Error('Missing authored sprite '+name));img.src=name.startsWith('generated_')?'/vfx/generated/'+name+'.webp':'/vfx/kenney/'+name+'.png';
 });
 // Load the core art first. One broken optional image must not blank every combat effect.
 const fallbackNames:Partial<Record<FxArtwork,FxArtwork>>={generated_web_splat:'magic_03',generated_web_bolt:'trace_03',generated_impact:'spark_03'};
 const coords=(name:FxArtwork)=>{const i=index.get(name)!;return [i%COLS*CELL,Math.floor(i/COLS)*CELL] as const;};
 function fillMissing(name:FxArtwork){
  const [x,y]=coords(name),donor=fallbackNames[name]??'spark_01';
  if(loaded.has(donor)){const [dx,dy]=coords(donor);ctx.drawImage(canvas,dx,dy,CELL,CELL,x,y,CELL,CELL);}
  else{
   const cx=x+CELL/2,cy=y+CELL/2,gradient=ctx.createRadialGradient(cx,cy,0,cx,cy,CELL*.43);
   gradient.addColorStop(0,'rgba(255,255,255,1)');gradient.addColorStop(.35,'rgba(240,220,185,.65)');gradient.addColorStop(1,'rgba(255,255,255,0)');
   ctx.fillStyle=gradient;ctx.fillRect(x+PAD,y+PAD,CELL-PAD*2,CELL-PAD*2);
  }
  fallbacks.push(name);
 }
 (async()=>{
  for(let i=0;i<FX_ARTWORK.length;i+=8){await Promise.allSettled(FX_ARTWORK.slice(i,i+8).map(load));if(disposed)return;}
  if(disposed)return;
  for(const name of FX_ARTWORK)if(!loaded.has(name))fillMissing(name);
  atlas.needsUpdate=true;ready=true;
  status.vfxArtwork=fallbacks.length?'degraded':'ready';
  status.vfxArtworkFrames=String(FX_ARTWORK.length);
  status.vfxArtworkGenerated=String([...loaded].filter(n=>n.startsWith('generated_')).length);
  status.vfxArtworkFallbacks=fallbacks.join(',');
 })().catch(e=>{if(!disposed){status.vfxArtwork='fallback';console.warn('Authored VFX atlas unavailable',e);}});
 const euler=new THREE.Euler();
 function emit(ev:CombatEvent):boolean{
  if(!ready)return false;
  const layers=artworkLayers(ev);if(!layers.length)return false;
  const direction=ev.direction??{x:0,y:0,z:-1},yaw=Math.atan2(direction.x,-direction.z);
  for(const layer of layers.slice(0,reduced?1:layers.length)){
   const slot=pool[cursor];cursor=(cursor+1)%pool.length;slot.layer=layer;slot.born=clock+(layer.delay??0);
   slot.roll=layer.placement==='camera'?(Math.random()-.5)*.6:0;
   const p=ev.position,ground=layer.placement==='ground';
   const groundAttack=ev.type==='boss_slam'||ev.type==='hulk_smash'||ev.type==='hulk_clap'||ev.type==='land_hard'||ev.label==='GROUND SLAM';
   const lift=ground?.14:groundAttack?.55:ev.type==='swing_attach'||ev.type==='web_shot'||ev.type==='web_zip'?0:ev.type==='boss_beam'||ev.type==='doom_blast'||ev.type==='repulsor_blast'||ev.type==='bullet_muzzle'||ev.type==='crate_break'||ev.type==='projectile_impact'?0:1.05;
   slot.mesh.position.set(p.x,p.y+lift,p.z);
   if(layer.placement==='attack'){
    slot.mesh.rotation.set(-Math.PI*.28,-yaw,Math.PI*.15);
   }else if(ground)slot.mesh.rotation.set(-Math.PI/2,0,0);
   slot.material.blending=layer.blend==='add'?THREE.AdditiveBlending:THREE.NormalBlending;
   slot.material.uniforms.tint.value.setHex(layer.color);slot.material.uniforms.opacity.value=0;
   slot.mesh.visible=false;
  }
  status.vfxArtworkEvents=String(++emitted);status.vfxArtworkLastFrames=layers.flatMap(l=>l.frames).join(',');status.vfxArtworkLastEvent=ev.type;status.vfxArtworkLastSource=ev.source??'generic';
  if(ev.source&&(/^(boss_|hulk_|doom_)/.test(ev.type)))status.vfxArtworkLastBossEvent=ev.type+':'+ev.source;
  return true;
 }
 function step(dt:number,camera?:THREE.Quaternion){
  clock+=Math.max(0,dt);
  for(const slot of pool){
   const l=slot.layer;if(!l)continue;
   const t=(clock-slot.born)/l.duration;
   if(t<0)continue;
   if(t>=1){slot.mesh.visible=false;slot.layer=null;continue;}
   const frame=t*(l.frames.length-1),a=Math.floor(frame),b=Math.min(l.frames.length-1,a+1);
   slot.material.uniforms.frameA.value.copy(rects.get(l.frames[a])!);
   slot.material.uniforms.frameB.value.copy(rects.get(l.frames[b])!);
   slot.material.uniforms.frameMix.value=frame-a;
   const fade=Math.min(1,t*20+.65)*(1-t)**.65;
   slot.material.uniforms.opacity.value=l.opacity*fade*(reduced?.65:1);
   const size=l.placement==='ground'?l.size*(.12+.88*(1-(1-t)**2)):l.size*(.8+(l.grow??1.15)*t*.45);
   slot.mesh.scale.setScalar(size);
   if(camera&&l.placement==='camera'){slot.mesh.quaternion.copy(camera);slot.mesh.rotateZ(slot.roll+t*.24);}
   slot.mesh.visible=true;
  }
 }
 function applyTrailUV(geo:THREE.BufferGeometry,name:FxArtwork='trace_03',rotate=false){const r=rects.get(name)!,uv=geo.attributes.uv;for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=uv.getY(i);uv.setXY(i,r.x+(rotate?v:u)*r.z,r.y+(rotate?1-u:v)*r.w);}uv.needsUpdate=true;}
 return {root,atlas,applyTrailUV,isReady:()=>ready,emit,step,dispose:()=>{disposed=true;geometry.dispose();atlas.dispose();pool.forEach(s=>s.material.dispose());}};
}
