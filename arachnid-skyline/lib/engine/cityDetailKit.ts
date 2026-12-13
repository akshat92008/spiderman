import * as THREE from 'three';
import type { BuildingAABB } from '../game/types';
import type { StreetSegment } from '../game/streetSegments';
import {footprintOverlaps,footprintContains} from '../game/buildingFootprints';
import {streetFurniture,junctionSignals} from '../game/streetVisualLayout';
import {createUrbanCanopy} from './urbanCanopy';
import {buildStreetGraph,trafficGreen,type Junction} from '../game/streetGraph';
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
  const shadow=new THREE.MeshBasicMaterial({color:0x252725,transparent:true,opacity:.14,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const circle=new THREE.CircleGeometry(1,18);
  const poolCanvas=document.createElement('canvas');poolCanvas.width=64;poolCanvas.height=64;
  const ctx=poolCanvas.getContext('2d')!;const gradient=ctx.createRadialGradient(32,32,0,32,32,31);gradient.addColorStop(0,'rgba(255,226,166,.48)');gradient.addColorStop(.38,'rgba(255,211,140,.22)');gradient.addColorStop(1,'rgba(255,205,125,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const poolTexture=new THREE.CanvasTexture(poolCanvas);poolTexture.colorSpace=THREE.SRGBColorSpace;
  const poolMaterial=new THREE.MeshBasicMaterial({map:poolTexture,transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,blending:THREE.AdditiveBlending});poolMaterial.visible=false;
  const poolGeometry=new THREE.PlaneGeometry(2,2);
  const dummy=new THREE.Object3D();
  const signalBatches=new Map<THREE.Group,{mesh:THREE.InstancedMesh;heads:{j:Junction;s:StreetSegment}[]}>();let signalSecond=-1;const signalColor=new THREE.Color();
  function instances(parent:THREE.Group,g:THREE.BufferGeometry,m:THREE.Material,list:Transform[],flat=false){
    if(!list.length)return;
    const o=new THREE.InstancedMesh(g,m,list.length);
    for(const [i,v] of list.entries()){
      dummy.position.set(v.x,v.y,v.z);dummy.rotation.set(flat?-Math.PI/2:0,v.yaw??0,v.tilt??0,'YXZ');dummy.scale.set(v.sx,v.sy,v.sz);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix);
      if(v.color!==undefined)o.setColorAt(i,new THREE.Color(v.color));
    }
    o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();o.receiveShadow=!flat;o.castShadow=false;parent.add(o);return o;
  }
  function attach(parent:THREE.Group,streets:StreetSegment[],buildings:BuildingAABB[],ground:(x:number,z:number)=>number,land:(x:number,z:number)=>boolean,trees:{x:number;y:number;z:number;h:number}[],high:boolean,closeDetail:THREE.Group=parent,farDetail:THREE.Group=parent){
    const posts:Transform[]=[],arms:Transform[]=[],heads:Transform[]=[],bases:Transform[]=[],vents:Transform[]=[],foliage:Transform[]=[],farFoliage:Transform[]=[],shade:Transform[]=[],branches:Transform[]=[];
    const seats:Transform[]=[],frames:Transform[]=[],bins:Transform[]=[],signalPosts:Transform[]=[],signalBoxes:Transform[]=[],signalLenses:Transform[]=[],roofUnits:Transform[]=[],tanks:Transform[]=[],caps:Transform[]=[],supports:Transform[]=[];
    const occupied=new Set<string>(),lampPools:Transform[]=[];
    const clear=(x:number,z:number,r=.6)=>{
      if(!land(x,z))return false;
      const y=ground(x,z);
      if(![[r,0],[-r,0],[0,r],[0,-r]].every(([dx,dz])=>land(x+dx,z+dz)&&Math.abs(ground(x+dx,z+dz)-y)<.45))return false;
      return !buildings.some(b=>x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&b.maxY>y&&b.minY<y+4&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
    };
    for(const s of streets){
      if(posts.length>=42)break;
      if(s.length<22)continue;
      for(const [t,side] of [[.24,1],[.76,-1]]){
        if(posts.length>=42)break;
        const off=side*(s.width/2+1.05),x=s.ax+(s.bx-s.ax)*t-s.dz*off,z=s.az+(s.bz-s.az)*t+s.dx*off;
        const key=Math.round(x/14)+'_'+Math.round(z/14);
        if(occupied.has(key)||!clear(x,z))continue;occupied.add(key);
        const y=ground(x,z),yaw=-Math.atan2(s.dz,s.dx);
        posts.push({x,y:y+3.6,z,sx:1,sy:7.2,sz:1});
        bases.push({x,y:y+.12,z,sx:.36,sy:.24,sz:.36});
        const ax=x+s.dz*.6*side,az=z-s.dx*.6*side;
        arms.push({x:ax,y:y+7.06,z:az,sx:1.3,sy:.12,sz:.13,yaw:yaw+Math.PI/2});
        heads.push({x:x+s.dz*1.12*side,y:y+7.03,z:z-s.dx*1.12*side,sx:.42,sy:.17,sz:.25,yaw:yaw+Math.PI/2});
        const px=x+s.dz*2.4*side,pz=z-s.dx*2.4*side,py=ground(px,pz);
        // Only project soft pools onto flat, clear land, never across steep terrain or buildings.
        if(clear(px,pz,2.4)&&[[2.4,0],[-2.4,0],[0,2.4],[0,-2.4]].every(([dx,dz])=>Math.abs(ground(px+dx,pz+dz)-py)<.12))lampPools.push({x:px,y:py+.145,z:pz,sx:3.4,sy:4.5,sz:1,yaw:0});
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
    const graph=buildStreetGraph(streets),signalHeads:{j:Junction;s:StreetSegment}[]=[],signals:{x:number;z:number;yaw:number}[]=[];
    for(const j of new Set(graph.values())){if(!j.signal)continue;for(const a of j.approaches){if(signals.length>=(high?16:8))break;const s=a.segment,dir=a.end?1:-1,t=a.end?1-Math.min(.3,4/s.length):Math.min(.3,4/s.length),off=dir*(s.width/2+1.15),x=s.ax+(s.bx-s.ax)*t-s.dz*off,z=s.az+(s.bz-s.az)*t+s.dx*off;if(!clear(x,z,.4)||posts.some(p=>Math.hypot(p.x-x,p.z-z)<1.3)||furniture.some(p=>Math.hypot(p.x-x,p.z-z)<1.8)||signals.some(p=>Math.hypot(p.x-x,p.z-z)<2.5))continue;signals.push({x,z,yaw:Math.atan2(-s.dx*dir,-s.dz*dir)});signalHeads.push({j,s});}}
    
    for(const s of signals){
      const {x,z,yaw}=s,y=ground(x,z);
      signalPosts.push({x,y:y+2.2,z,sx:1,sy:4.4,sz:1});
      signalBoxes.push({x,y:y+4.24,z,sx:.34,sy:.94,sz:.28,yaw});
      for(let k=0;k<3;k++)signalLenses.push({x:x+Math.sin(yaw)*.153,y:y+4.51-k*.27,z:z+Math.cos(yaw)*.153,sx:.19,sy:.19,sz:.032,yaw,color:[0x7c2727,0x8c6827,0x315b3e][k]});
      bases.push({x,y:y+.075,z,sx:.29,sy:.15,sz:.29});
    }
    // Favor broad roofs a player can traverse. Keep equipment in the existing
    // instance batches and leave the central landing area clear.
    const rooftops=[...buildings].sort((a,b)=>Math.min(b.width,b.depth)-Math.min(a.width,a.depth));
    for(const b of rooftops){
      if(vents.length>=(high?150:90))break;
      if(b.width<9||b.depth<9||b.maxY-b.minY<10||!b.footprint||!footprintContains(b.x,b.z,b.footprint))continue;
      if(![[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(b.x+dx,b.z+dz,b.footprint!)))continue;
      const vx=b.x-Math.min(5,b.width*.23),vz=b.z+Math.min(4,b.depth*.21);
      if([[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(vx+dx,vz+dz,b.footprint!))){
        vents.push({x:vx,y:b.maxY+.22,z:vz,sx:1.65,sy:.44,sz:1.2});
        vents.push({x:vx,y:b.maxY+.49,z:vz,sx:1.83,sy:.10,sz:1.36,color:0x969f9e});
        shade.push({x:vx,y:b.maxY+.025,z:vz,sx:1.5,sy:1.12,sz:1});
      }
      // Traditional rooftop tanks on a subset of broad masonry buildings.
      if(b.style!=='glass_tower'&&b.width>=14&&b.depth>=14&&b.maxY-b.minY>22&&tanks.length<(high?14:8)&&b.id.split('').reduce((n,c)=>n+c.charCodeAt(0),0)%5===0){
        const x=b.x-3,z=b.z-2,y=b.maxY;
        if([[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(x+dx*1.65,z+dz*1.65,b.footprint!))){
          tanks.push({x,y:y+2.3,z,sx:1.4,sy:2.1,sz:1.4});
          caps.push({x,y:y+3.55,z,sx:1.48,sy:.48,sz:1.48});
          for(const dx of [-.8,.8])for(const dz of [-.8,.8])supports.push({x:x+dx,y:y+.65,z:z+dz,sx:.14,sy:1.3,sz:.14});
        }
      }
      if(b.width>=18&&b.depth>=18&&roofUnits.length<(high?180:95)){
        const x=b.x+Math.min(7,b.width*.26),z=b.z+1;
        if([[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(x+dx*1.6,z+dz*1.2,b.footprint!))){
          roofUnits.push({x,y:b.maxY+.65,z,sx:2.8,sy:1.3,sz:2});
          shade.push({x:x-.35,y:b.maxY+.024,z:z-.26,sx:2.6,sy:1.85,sz:1});
          roofUnits.push({x,y:b.maxY+1.32,z,sx:2.94,sy:.08,sz:2.12,color:0xd1d8d6});
          for(const side of [-1,1]){
            roofUnits.push({x:x+side*.7,y:b.maxY+1.38,z,sx:.94,sy:.06,sz:.94,color:0x363d44});
            for(let i=0;i<3;i++)roofUnits.push({x,y:b.maxY+.51+i*.21,z:z+side*1.015,sx:2.36,sy:.10,sz:.06,color:0x41494a});
          }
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
    instances(closeDetail,poolGeometry,poolMaterial,lampPools,true);instances(parent,pole,metal,posts);instances(parent,box,warmMetal,arms);instances(parent,box,lamp,heads);instances(parent,box,concrete,bases);instances(closeDetail,box,wood,seats);instances(closeDetail,box,metal,frames);instances(closeDetail,box,warmMetal,bins);instances(parent,pole,metal,signalPosts);instances(parent,box,signalHousing,signalBoxes);const lenses=instances(parent,box,signalLens,signalLenses);if(lenses){signalBatches.set(parent,{mesh:lenses,heads:signalHeads});signalSecond=-1;}instances(closeDetail,vent,roof,vents);instances(closeDetail,box,warmMetal,roofUnits);instances(parent,tankGeo,tankWood,tanks);instances(parent,tankCap,roof,caps);instances(parent,box,metal,supports);instances(closeDetail,canopy,leaf,foliage);if(farDetail!==closeDetail)instances(farDetail,farCanopy,leaf,farFoliage);instances(closeDetail,branchGeo,bark,branches);instances(closeDetail,circle,shadow,shade,true);
    return {lamps:posts.length,lampPools:lampPools.length,roofDetails:vents.length,leafClusters:foliage.length,streetFurniture:furniture.length,signals:signals.length,roofUnits:Math.floor(roofUnits.length/3),waterTowers:tanks.length};
  }
  return {attach,detach(parent:THREE.Group){signalBatches.delete(parent);},updateSignals(elapsed:number){if(Math.floor(elapsed)===signalSecond)return;signalSecond=Math.floor(elapsed);for(const {mesh,heads} of signalBatches.values()){for(let i=0;i<heads.length;i++){const {j,s}=heads[i],green=trafficGreen(j,s,elapsed);for(let k=0;k<3;k++)mesh.setColorAt(i*3+k,signalColor.setHex(k===0?(green?0x552121:0xff4238):k===2?(green?0x49df70:0x23472d):0x80692e));}if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}},setWeather(night:boolean){lamp.emissiveIntensity=night?1.25:0;poolMaterial.opacity=night?.72:0;poolMaterial.visible=night;},dispose(){signalBatches.clear();[box,pole,canopy,farCanopy,vent,circle,branchGeo,tankGeo,tankCap,poolGeometry].forEach(g=>g.dispose());[metal,warmMetal,concrete,leaf,bark,lamp,roof,wood,signalHousing,signalLens,shadow,tankWood,poolMaterial].forEach(m=>m.dispose());canopyTexture.dispose();poolTexture.dispose();}};
}
