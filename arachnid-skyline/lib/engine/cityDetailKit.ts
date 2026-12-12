import * as THREE from 'three';
import type { BuildingAABB } from '../game/types';
import type { StreetSegment } from '../game/streetSegments';
import {footprintOverlaps,footprintContains} from '../game/buildingFootprints';
type Transform={x:number;y:number;z:number;sx:number;sy:number;sz:number;yaw?:number;color?:number};
export function createCityDetailKit(){
  const box=new THREE.BoxGeometry(1,1,1),pole=new THREE.CylinderGeometry(.065,.11,1,8),canopy=new THREE.IcosahedronGeometry(1,2),vent=new THREE.BoxGeometry(1,1,1);
  const metal=new THREE.MeshStandardMaterial({color:0x444a48,roughness:.75,metalness:.45});
  const warmMetal=new THREE.MeshStandardMaterial({color:0x8b8f86,roughness:.8,metalness:.25});
  const concrete=new THREE.MeshStandardMaterial({color:0xa6a299,roughness:1});
  const leaf=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1});
  const lamp=new THREE.MeshStandardMaterial({color:0xd6cfb6,roughness:.55,emissive:0xffe5b3,emissiveIntensity:0});
  const roof=new THREE.MeshStandardMaterial({color:0x727b7c,roughness:.9});
  const shadow=new THREE.MeshBasicMaterial({color:0x252725,transparent:true,opacity:.14,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const circle=new THREE.CircleGeometry(1,18);
  const cylinder=new THREE.CylinderGeometry(.5,.5,1,10);
  const hydrantMat=new THREE.MeshStandardMaterial({color:0xa92724,roughness:.65,metalness:.35});
  const benchMat=new THREE.MeshStandardMaterial({color:0x6e5943,roughness:.9});
  const binMat=new THREE.MeshStandardMaterial({color:0x3f5048,roughness:.8,metalness:.3});
  const awningMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88});
  const dummy=new THREE.Object3D();
  function instances(parent:THREE.Group,g:THREE.BufferGeometry,m:THREE.Material,list:Transform[],flat=false){
    if(!list.length)return;
    const o=new THREE.InstancedMesh(g,m,list.length);
    for(const [i,v] of list.entries()){
      dummy.position.set(v.x,v.y,v.z);dummy.rotation.set(flat?-Math.PI/2:0,v.yaw??0,0);dummy.scale.set(v.sx,v.sy,v.sz);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix);
      if(v.color!==undefined)o.setColorAt(i,new THREE.Color(v.color));
    }
    o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();o.receiveShadow=!flat;o.castShadow=false;parent.add(o);
  }
  function attach(parent:THREE.Group,streets:StreetSegment[],buildings:BuildingAABB[],ground:(x:number,z:number)=>number,land:(x:number,z:number)=>boolean,trees:{x:number;y:number;z:number;h:number}[],high:boolean){
    const posts:Transform[]=[],arms:Transform[]=[],heads:Transform[]=[],bases:Transform[]=[],vents:Transform[]=[],foliage:Transform[]=[],shade:Transform[]=[];
    const benches:Transform[]=[],benchLegs:Transform[]=[],bins:Transform[]=[],hydrants:Transform[]=[],hydrantCaps:Transform[]=[],awnings:Transform[]=[],shopSigns:Transform[]=[];
    const occupied=new Set<string>();
    const clear=(x:number,z:number)=>land(x,z)&&!buildings.some(b=>x+.6>b.minX&&x-.6<b.maxX&&z+.6>b.minZ&&z-.6<b.maxZ&&b.minY<ground(x,z)+4&&(!b.footprint||footprintOverlaps(x,z,.6,b.footprint)));
    for(const s of streets){
      if(posts.length>42)break;
      if(s.length<22)continue;
      for(const t of [.24,.76]){
        const off=s.width/2+1.05,x=s.ax+(s.bx-s.ax)*t-s.dz*off,z=s.az+(s.bz-s.az)*t+s.dx*off;
        const key=Math.round(x/14)+'_'+Math.round(z/14);
        if(occupied.has(key)||!clear(x,z))continue;occupied.add(key);
        const y=ground(x,z),yaw=Math.atan2(s.dz,s.dx);
        posts.push({x,y:y+3.6,z,sx:1,sy:7.2,sz:1});
        bases.push({x,y:y+.12,z,sx:.36,sy:.24,sz:.36});
        const ax=x+s.dz*.6,az=z-s.dx*.6;
        arms.push({x:ax,y:y+7.06,z:az,sx:1.3,sy:.12,sz:.13,yaw:yaw+Math.PI/2});
        heads.push({x:x+s.dz*1.12,y:y+7.03,z:z-s.dx*1.12,sx:.42,sy:.17,sz:.25,yaw:yaw+Math.PI/2});
        // Street furniture is placed along the curb with separate spacing from lamp bases.
        const px=x+s.dx*3.1,pz=z+s.dz*3.1,py=ground(px,pz);
        if(clear(px,pz)){
          const choice=(posts.length+Math.abs(Math.round(px/7))+Math.abs(Math.round(pz/7)))%4;
          if(choice===0){
            hydrants.push({x:px,y:py+.38,z:pz,sx:.36,sy:.76,sz:.36});
            hydrantCaps.push({x:px,y:py+.78,z:pz,sx:.46,sy:.15,sz:.46});
          }else if(choice===1){
            bins.push({x:px,y:py+.45,z:pz,sx:.48,sy:.9,sz:.48});
          }else if(choice===2){
            benches.push({x:px,y:py+.47,z:pz,sx:1.65,sy:.12,sz:.43,yaw:-yaw});
            benches.push({x:px+s.dz*.21,y:py+.83,z:pz-s.dx*.21,sx:1.65,sy:.42,sz:.08,yaw:-yaw});
            for(const k of [-.58,.58])benchLegs.push({x:px+s.dx*k,y:py+.23,z:pz+s.dz*k,sx:.12,sy:.46,sz:.38,yaw:-yaw});
          }
        }
      }
    }
    // Small storefront awnings and signs on usable building edges, not interiors.
    for(const b of buildings){
      if(awnings.length>=20)break;
      if(!b.footprint||b.maxY-b.minY<6||b.minY>ground(b.x,b.z)+1.5)continue;
      const ring=b.footprint[0];if(!ring||ring.length<6)continue;
      for(let i=0;i<ring.length;i+=2){
        const k=(i+2)%ring.length,dx=ring[k]-ring[i],dz=ring[k+1]-ring[i+1],len=Math.hypot(dx,dz);if(len<7)continue;
        const mx=(ring[i]+ring[k])/2,mz=(ring[i+1]+ring[k+1])/2;
        let nx=-dz/len,nz=dx/len;if(footprintContains(mx+nx*.5,mz+nz*.5,b.footprint)){nx=-nx;nz=-nz;}
        const x=mx+nx*.95,z=mz+nz*.95,y=ground(x,z);
        if(!land(x,z)||!clear(mx+nx*1.9,mz+nz*1.9))continue;
        const yaw=-Math.atan2(dz,dx),palette=[0x344e4d,0x823c35,0x263e57,0x8e744c];
        awnings.push({x,y:y+2.9,z,sx:Math.min(5,len*.65),sy:.15,sz:1.8,yaw,color:palette[awnings.length%4]});
        shopSigns.push({x:mx+nx*.18,y:y+3.35,z:mz+nz*.18,sx:Math.min(3,len*.4),sy:.45,sz:.12,yaw});break;
      }
    }
    for(const b of buildings){
      if(vents.length>=65)break;
      if(b.width<9||b.depth<9||b.maxY-b.minY<10||!b.footprint||!footprintContains(b.x,b.z,b.footprint))continue;
      if(![[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(b.x+dx,b.z+dz,b.footprint!)))continue;
      vents.push({x:b.x,y:b.maxY+.19,z:b.z,sx:1.65,sy:.38,sz:1.2});
    }
    for(const [i,t] of trees.entries()){
      const {x,y,z,h}=t;const count=high?7:4;
      for(let k=0;k<count;k++){
        const a=(k*2.399963+i*.72),r=h*(k===0?0:.22);
        const c=[0x557344,0x607d48,0x405f3d,0x75874e][(i+k)%4];
        foliage.push({x:x+Math.cos(a)*r,y:y+h*(.68+(k%3)*.085),z:z+Math.sin(a)*r,sx:h*(.23+(k%2)*.025),sy:h*.27,sz:h*.24,yaw:a,color:c});
      }
      shade.push({x,y:y+.045,z,sx:h*.4,sy:h*.4,sz:1});
    }
    instances(parent,pole,metal,posts);instances(parent,box,warmMetal,arms);instances(parent,box,lamp,heads);instances(parent,box,concrete,bases);instances(parent,vent,roof,vents);instances(parent,canopy,leaf,foliage);instances(parent,circle,shadow,shade,true);
    instances(parent,box,benchMat,benches);instances(parent,box,metal,benchLegs);instances(parent,cylinder,binMat,bins);instances(parent,cylinder,hydrantMat,hydrants);instances(parent,cylinder,hydrantMat,hydrantCaps);instances(parent,box,awningMat,awnings);instances(parent,box,warmMetal,shopSigns);
    return {lamps:posts.length,roofDetails:vents.length,leafClusters:foliage.length,streetFurniture:benches.length+bins.length+hydrants.length,storefronts:awnings.length};
  }
  return {attach,setWeather(night:boolean){lamp.emissiveIntensity=night?.65:0;},dispose(){[box,pole,canopy,vent,circle,cylinder].forEach(g=>g.dispose());[metal,warmMetal,concrete,leaf,lamp,roof,shadow,hydrantMat,benchMat,binMat,awningMat].forEach(m=>m.dispose());}};
}
