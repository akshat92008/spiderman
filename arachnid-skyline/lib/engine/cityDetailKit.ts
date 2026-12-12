import * as THREE from 'three';
import type { BuildingAABB } from '../game/types';
import type { StreetSegment } from '../game/streetSegments';
import {footprintOverlaps,footprintContains} from '../game/buildingFootprints';
import {streetFurniture,junctionSignals,isStreetFront} from '../game/streetVisualLayout';
import {edgeNormal} from '../game/buildingFootprints';
import {createUrbanCanopy} from './urbanCanopy';
import {createStreetObstacleIndex} from '../game/streetPopulationLayout';
type Transform={x:number;y:number;z:number;sx:number;sy:number;sz:number;yaw?:number;tilt?:number;color?:number};
export function createCityDetailKit(){
  const {geometry:canopy,farGeometry:farCanopy,material:leaf,texture:canopyTexture}=createUrbanCanopy();
  const box=new THREE.BoxGeometry(1,1,1),pole=new THREE.CylinderGeometry(.065,.11,1,8),vent=new THREE.BoxGeometry(1,1,1);
  const branchGeo=new THREE.CylinderGeometry(.035,.08,1,5);
  const tankGeo=new THREE.CylinderGeometry(1,1,1,12),tankCap=new THREE.ConeGeometry(1,1,12);
  const metal=new THREE.MeshStandardMaterial({color:0x444a48,roughness:.75,metalness:.45});
  const warmMetal=new THREE.MeshStandardMaterial({color:0x8b8f86,roughness:.8,metalness:.25});
  const concrete=new THREE.MeshStandardMaterial({color:0xa6a299,roughness:1});
  const bark=new THREE.MeshStandardMaterial({color:0x66523d,roughness:1});
  const lamp=new THREE.MeshStandardMaterial({color:0xd6cfb6,roughness:.55,emissive:0xffe5b3,emissiveIntensity:0});
  const roof=new THREE.MeshStandardMaterial({color:0x727b7c,roughness:.9});
  const signalHousing=new THREE.MeshStandardMaterial({color:0x403e32,roughness:.83});
  const signalLens=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.48});
  const wood=new THREE.MeshStandardMaterial({color:0x795b40,roughness:.91});
  const tankWood=new THREE.MeshStandardMaterial({color:0x756453,roughness:.94});
  const doorGlass=new THREE.MeshStandardMaterial({color:0x35454c,roughness:.35,metalness:.15});
  const awningMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94});
  const facadeTrim=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.83,metalness:.02});
  const shadow=new THREE.MeshBasicMaterial({color:0x252725,transparent:true,opacity:.14,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const circle=new THREE.CircleGeometry(1,18);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!;const gradient=ctx.createRadialGradient(32,32,1,32,32,32);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.35,'rgba(255,255,255,.45)');gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const lightTexture=new THREE.CanvasTexture(canvas);
  const lightPool=new THREE.MeshBasicMaterial({map:lightTexture,color:0xffd3a1,transparent:true,opacity:.21,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-1,visible:false});
  const dummy=new THREE.Object3D();
  function instances(parent:THREE.Group,g:THREE.BufferGeometry,m:THREE.Material,list:Transform[],flat=false){
    if(!list.length)return;
    const o=new THREE.InstancedMesh(g,m,list.length);
    for(const [i,v] of list.entries()){
      dummy.position.set(v.x,v.y,v.z);dummy.rotation.set(flat?-Math.PI/2:0,v.yaw??0,v.tilt??0,'YXZ');dummy.scale.set(v.sx,v.sy,v.sz);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix);
      if(v.color!==undefined)o.setColorAt(i,new THREE.Color(v.color));
    }
    o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();o.receiveShadow=!flat;o.castShadow=false;parent.add(o);
  }
  function attach(parent:THREE.Group,streets:StreetSegment[],buildings:BuildingAABB[],ground:(x:number,z:number)=>number,land:(x:number,z:number)=>boolean,trees:{x:number;y:number;z:number;h:number}[],high:boolean,closeDetail:THREE.Group=parent,farDetail:THREE.Group=parent){
    const posts:Transform[]=[],arms:Transform[]=[],heads:Transform[]=[],bases:Transform[]=[],vents:Transform[]=[],foliage:Transform[]=[],farFoliage:Transform[]=[],shade:Transform[]=[],branches:Transform[]=[],pools:Transform[]=[];
    const seats:Transform[]=[],frames:Transform[]=[],bins:Transform[]=[],signalPosts:Transform[]=[],signalBoxes:Transform[]=[],signalLenses:Transform[]=[],roofUnits:Transform[]=[],tanks:Transform[]=[],caps:Transform[]=[],supports:Transform[]=[],doors:Transform[]=[],doorFrames:Transform[]=[],awnings:Transform[]=[],cornices:Transform[]=[],pilasters:Transform[]=[],bands:Transform[]=[];
    const occupied=new Set<string>();
    const nearbyBuildings=createStreetObstacleIndex(buildings);
    const clear=(x:number,z:number,r=.6)=>{
      if(!land(x,z))return false;
      const y=ground(x,z);
      if(![[r,0],[-r,0],[0,r],[0,-r]].every(([dx,dz])=>land(x+dx,z+dz)&&Math.abs(ground(x+dx,z+dz)-y)<.45))return false;
      for(const b of nearbyBuildings(x,z,r))if(x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&b.maxY>y&&b.minY<y+4&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)))return false;
      return true;
    };
    for(const s of streets){
      if(posts.length>=42)break;
      if(s.length<22)continue;
      for(const t of [.24,.76]){
        if(posts.length>=42)break;
        const off=s.width/2+1.05,x=s.ax+(s.bx-s.ax)*t-s.dz*off,z=s.az+(s.bz-s.az)*t+s.dx*off;
        const key=Math.round(x/14)+'_'+Math.round(z/14);
        if(occupied.has(key)||!clear(x,z))continue;occupied.add(key);
        const y=ground(x,z),yaw=-Math.atan2(s.dz,s.dx);
        posts.push({x,y:y+3.6,z,sx:1,sy:7.2,sz:1});
        bases.push({x,y:y+.12,z,sx:.36,sy:.24,sz:.36});
        const ax=x+s.dz*.6,az=z-s.dx*.6;
        arms.push({x:ax,y:y+7.06,z:az,sx:1.3,sy:.12,sz:.13,yaw:yaw+Math.PI/2});
        heads.push({x:x+s.dz*1.12,y:y+7.03,z:z-s.dx*1.12,sx:.42,sy:.17,sz:.25,yaw:yaw+Math.PI/2});
        const px=x+s.dz*2.6,pz=z-s.dx*2.6;if(land(px,pz))pools.push({x:px,y:ground(px,pz)+.14,z:pz,sx:4.7,sy:4.7,sz:1});
      }
    }
    const furniture=streetFurniture(streets,(x,z,r)=>clear(x,z,r)&&!posts.some(p=>Math.hypot(p.x-x,p.z-z)<r+.5),high?28:14);
    for(const f of furniture){
      const {x,z,yaw}=f,y=ground(x,z);
      // Small reusable primitives; decorative, with no changes to traversal colliders.
      const piece=(list:Transform[],u:number,v:number,h:number,sx:number,sy:number,sz:number)=>{
        list.push({x:x+Math.cos(yaw)*u+Math.sin(yaw)*v,y:y+h,z:z-Math.sin(yaw)*u+Math.cos(yaw)*v,sx,sy,sz,yaw});
      };
      if(f.kind==='bench'){
        for(const u of [-.65,.65]){
          piece(frames,u,0,.22,.075,.44,.36);
          piece(frames,u,.19,.68,.06,.52,.06);
        }
        for(const v of [-.13,0,.13])piece(seats,0,v,.47,1.72,.075,.115);
        for(const h of [.66,.82])piece(seats,0,.19,h,1.72,.12,.065);
      }else if(f.kind==='bin'){
        piece(bins,0,0,.39,.42,.78,.42);
        piece(frames,0,0,.8,.47,.09,.47);
      }else{
        piece(frames,0,0,.4,.14,.8,.14);
        piece(bases,0,0,.065,.28,.13,.28);
      }
    }
    let entrances=0;
    for(const b of buildings){
      if(entrances>=(high?34:18))break;
      if(!b.footprint||b.maxY-b.minY<8||b.style==='glass_tower')continue;
      const ring=b.footprint[0];
      for(let i=0;i<ring.length;i+=2){
        const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1],len=Math.hypot(bx-ax,bz-az);
        if(len<7)continue;
        const n=edgeNormal(ax,az,bx,bz,b.footprint),wx=(ax+bx)/2,wz=(az+bz)/2,x=wx+n.x*.65,z=wz+n.z*.65,y=ground(x,z);
        if(Math.abs(y-b.minY)>1||!isStreetFront(wx,wz,n.x,n.z,streets)||!clear(x+n.x*.8,z+n.z*.8,.45))continue;
        const width=Math.min(3.4,len*.38),yaw=Math.atan2(n.x,n.z),tx=n.z,tz=-n.x;
        const piece=(list:Transform[],u:number,h:number,depth:number,sx:number,sy:number,sz:number,color?:number)=>{
          list.push({x:x+tx*u+n.x*depth,y:y+h,z:z+tz*u+n.z*depth,sx,sy,sz,yaw,color});
        };
        piece(doors,0,1.25,-.52,width*.68,2.35,.08);
        for(const u of [-width*.36,0,width*.36])piece(doorFrames,u,1.26,-.47,.065,2.55,.09);
        piece(doorFrames,0,2.52,-.47,width*.75,.12,.1);
        if(entrances%3!==0){const palette=[0x526553,0x665249,0x4c5d6b];piece(awnings,0,2.85,.05,width,.16,1.35,palette[entrances%3]);}
        entrances++;break;
      }
    }
    const signals=junctionSignals(streets,(x,z,r)=>clear(x,z,r)&&!posts.some(p=>Math.hypot(p.x-x,p.z-z)<1.3)&&!furniture.some(p=>Math.hypot(p.x-x,p.z-z)<1.8),high?16:8);
    for(const s of signals){
      const {x,z,yaw}=s,y=ground(x,z);
      signalPosts.push({x,y:y+2.2,z,sx:1,sy:4.4,sz:1});
      signalBoxes.push({x,y:y+4.24,z,sx:.34,sy:.94,sz:.28,yaw});
      for(let k=0;k<3;k++)signalLenses.push({x:x+Math.sin(yaw)*.153,y:y+4.51-k*.27,z:z+Math.cos(yaw)*.153,sx:.19,sy:.19,sz:.032,yaw,color:[0x7c2727,0x8c6827,0x315b3e][k]});
      bases.push({x,y:y+.075,z,sx:.29,sy:.15,sz:.29});
    }
    // Physical profiles follow surveyed wall edges; no new collision or tower massing.
    for(const b of buildings){
      if(cornices.length>=(high?360:220))break;
      if(!b.footprint||b.id.startsWith('lm_')||b.maxY-b.minY<9)continue;
      const ring=b.footprint[0],height=b.maxY-b.minY,glass=b.style==='glass_tower';
      const color=glass?0x697e88:b.style==='art_deco'?0xb2a698:0x8c7564;
      for(let i=0;i<ring.length;i+=2){
        if(cornices.length>=(high?360:220))break;
        const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1],len=Math.hypot(bx-ax,bz-az);
        if(len<3)continue;
        const n=edgeNormal(ax,az,bx,bz,b.footprint),x=(ax+bx)/2,z=(az+bz)/2,yaw=-Math.atan2(bz-az,bx-ax);
        const strip=(arr:Transform[],y:number,h:number,depth:number,c:number)=>arr.push({x:x+n.x*depth*.18,y,z:z+n.z*depth*.18,sx:len,sy:h,sz:depth,yaw,color:c});
        strip(cornices,b.maxY-.20,glass?.23:.40,glass?.25:.55,color);
        if(!glass&&len>=7&&bands.length<(high?440:240)){
          strip(bands,b.minY+3.65,.32,.43,color);
          if(height>18)strip(bands,b.maxY-3.1,.23,.33,color);
          if(height>38)strip(bands,b.minY+height*.49,.22,.25,color);
        }
        if(len>=8&&pilasters.length<(high?500:280)&&isStreetFront(x,z,n.x,n.z,streets)){
          const count=Math.min(5,Math.floor(len/4));
          for(let k=1;k<count;k++){
            const u=k/count,px=ax+(bx-ax)*u+n.x*.07,pz=az+(bz-az)*u+n.z*.07;
            pilasters.push({x:px,y:b.minY+height*.5,z:pz,sx:glass?.10:.28,sy:height-.55,sz:glass?.13:.24,yaw,color});
          }
        }
      }
    }
    for(const b of buildings){
      if(vents.length>=65)break;
      if(b.width<9||b.depth<9||b.maxY-b.minY<10||!b.footprint||!footprintContains(b.x,b.z,b.footprint))continue;
      if(![[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(b.x+dx,b.z+dz,b.footprint!)))continue;
      vents.push({x:b.x,y:b.maxY+.19,z:b.z,sx:1.65,sy:.38,sz:1.2});
      // Traditional rooftop tanks on a subset of broad masonry buildings.
      if(b.style!=='glass_tower'&&b.width>=14&&b.depth>=14&&b.maxY-b.minY>22&&tanks.length<(high?14:8)&&b.id.split('').reduce((n,c)=>n+c.charCodeAt(0),0)%5===0){
        const x=b.x-3,z=b.z-2,y=b.maxY;
        if([[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(x+dx*1.65,z+dz*1.65,b.footprint!))){
          tanks.push({x,y:y+2.3,z,sx:1.4,sy:2.1,sz:1.4});
          caps.push({x,y:y+3.55,z,sx:1.48,sy:.48,sz:1.48});
          for(const dx of [-.8,.8])for(const dz of [-.8,.8])supports.push({x:x+dx,y:y+.65,z:z+dz,sx:.14,sy:1.3,sz:.14});
        }
      }
      if(b.width>=18&&b.depth>=18&&roofUnits.length<(high?40:20)){
        const x=b.x+3,z=b.z+2;
        if([[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(x+dx*1.6,z+dz*1.2,b.footprint!))){
          roofUnits.push({x,y:b.maxY+.65,z,sx:2.8,sy:1.3,sz:2});
          for(const side of [-1,1])roofUnits.push({x:x+side*.7,y:b.maxY+1.34,z,sx:.8,sy:.08,sz:.8,color:0x3e4242});
        }
      }
    }
    for(const [i,t] of trees.entries()){
      const {x,y,z,h}=t;const count=high?9:6;
      const spread=.85+((i*29)%13)/40;
      for(let k=0;k<count;k++){
        const a=k*2.399963+i*.72,r=h*(k===0?0:.18+(k%3)*.025)*spread;
        const c=[0xb7c4a1,0xc4cba1,0x9fb69d,0xd1d6ad][(i+k)%4];
        foliage.push({x:x+Math.cos(a)*r,y:y+h*(.67+(k%3)*.10),z:z+Math.sin(a)*r,sx:h*(.19+(k%2)*.035)*spread,sy:h*(.17+(k%3)*.025),sz:h*.20*spread,yaw:a,color:c});
        if(k>0&&k<4)branches.push({x:x+Math.cos(a)*r*.45,y:y+h*.49,z:z+Math.sin(a)*r*.45,sx:1,sy:h*.39,sz:1,yaw:-a,tilt:-.55});
      }
      for(let k=0;k<3;k++){const a=k*2.399963+i*.72,r=h*.15;farFoliage.push({x:x+Math.cos(a)*r,y:y+h*(.72+k*.05),z:z+Math.sin(a)*r,sx:h*.30*spread,sy:h*.25,sz:h*.29*spread,yaw:a,color:[0xb7c4a1,0xc4cba1,0x9fb69d][k]});}
      shade.push({x,y:y+.045,z,sx:h*.4,sy:h*.4,sz:1});
    }
    instances(parent,pole,metal,posts);instances(parent,box,warmMetal,arms);instances(parent,box,lamp,heads);instances(parent,box,concrete,bases);instances(parent,box,facadeTrim,cornices);instances(closeDetail,box,facadeTrim,bands);instances(closeDetail,box,facadeTrim,pilasters);instances(closeDetail,box,doorGlass,doors);instances(closeDetail,box,metal,doorFrames);instances(closeDetail,box,awningMat,awnings);instances(closeDetail,box,wood,seats);instances(closeDetail,box,metal,frames);instances(closeDetail,box,warmMetal,bins);instances(parent,pole,metal,signalPosts);instances(parent,box,signalHousing,signalBoxes);instances(parent,box,signalLens,signalLenses);instances(closeDetail,vent,roof,vents);instances(closeDetail,box,warmMetal,roofUnits);instances(parent,tankGeo,tankWood,tanks);instances(parent,tankCap,roof,caps);instances(parent,box,metal,supports);instances(closeDetail,canopy,leaf,foliage);if(farDetail!==closeDetail)instances(farDetail,farCanopy,leaf,farFoliage);instances(closeDetail,branchGeo,bark,branches);instances(closeDetail,circle,shadow,shade,true);instances(closeDetail,circle,lightPool,pools,true);
    return {lamps:posts.length,roofDetails:vents.length,leafClusters:foliage.length,streetFurniture:furniture.length,signals:signals.length,roofUnits:Math.floor(roofUnits.length/3),waterTowers:tanks.length,facadeProfiles:cornices.length+bands.length+pilasters.length};
  }
  return {attach,setWeather(night:boolean){lamp.emissiveIntensity=night?.85:0;lightPool.visible=night;},dispose(){[box,pole,canopy,farCanopy,vent,circle,branchGeo,tankGeo,tankCap].forEach(g=>g.dispose());[metal,warmMetal,concrete,leaf,bark,lamp,roof,wood,signalHousing,signalLens,shadow,tankWood,lightPool,doorGlass,awningMat,facadeTrim].forEach(m=>m.dispose());canopyTexture.dispose();lightTexture.dispose();}};
}
