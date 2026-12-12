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
    const posts:Transform[]=[],arms:Transform[]=[],heads:Transform[]=[],bases:Transform[]=[],vents:Transform[]=[],foliage:Transform[]=[],shade:Transform[]=[],cornices:Transform[]=[],hvac:Transform[]=[],streetFurniture:Transform[]=[];
    const occupied=new Set<string>();
    const planters:Transform[]=[],benches:Transform[]=[],benchLegs:Transform[]=[];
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
        if(high&&posts.length%4===0){
          const fx=x+s.dx*1.8,fz=z+s.dz*1.8;
          if(clear(fx,fz))streetFurniture.push({x:fx,y:ground(fx,fz)+.45,z:fz,sx:.48,sy:.9,sz:.48,yaw});
          // Pocket greenery and benches are kept behind the sidewalk, never in the road.
          const px=x-s.dz*1.6,pz=z+s.dx*1.6;
          if(clear(px,pz)&&clear(px+s.dx*.8,pz+s.dz*.8)&&clear(px-s.dx*.8,pz-s.dz*.8)){
            const gy=ground(px,pz);
            if(posts.length%8===0){
              benches.push({x:px,y:gy+.48,z:pz,sx:1.55,sy:.12,sz:.46,yaw:-yaw});
              for(const d of [-.54,.54])benchLegs.push({x:px+s.dx*d,y:gy+.24,z:pz+s.dz*d,sx:.12,sy:.48,sz:.38,yaw:-yaw});
            }else{
              planters.push({x:px,y:gy+.29,z:pz,sx:1.05,sy:.58,sz:1.05});
              foliage.push({x:px,y:gy+.78,z:pz,sx:.65,sy:.55,sz:.65,color:0x557344});
            }
          }
        }
      }
    }
    for(const b of buildings){
      if(vents.length>=65)break;
      if(b.width<9||b.depth<9||b.maxY-b.minY<10||!b.footprint||!footprintContains(b.x,b.z,b.footprint))continue;
      if(![[1,1],[-1,-1],[1,-1],[-1,1]].every(([dx,dz])=>footprintContains(b.x+dx,b.z+dz,b.footprint!)))continue;
      vents.push({x:b.x,y:b.maxY+.19,z:b.z,sx:1.65,sy:.38,sz:1.2});
      if(high&&b.width>16&&b.depth>16&&vents.length%3===0&&[[2,2],[-2,2],[2,-2],[-2,-2]].every(([dx,dz])=>footprintContains(b.x+dx,b.z+dz,b.footprint!))){
        hvac.push({x:b.x,y:b.maxY+.63,z:b.z,sx:2.8,sy:1.26,sz:2.2});
        hvac.push({x:b.x,y:b.maxY+1.29,z:b.z,sx:2.5,sy:.12,sz:1.9});
      }
      // Thin coping follows surveyed roof polygons; cap geometry by tile.
      if(high&&cornices.length<180&&b.maxY-b.minY>12){
        const ring=b.footprint[0];
        for(let i=0;i<ring.length&&cornices.length<180;i+=2){
          const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
          const len=Math.hypot(bx-ax,bz-az);if(len<1.2)continue;
          cornices.push({x:(ax+bx)/2,y:b.maxY-.13,z:(az+bz)/2,sx:len,sy:.26,sz:.32,yaw:-Math.atan2(bz-az,bx-ax)});
        }
      }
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
    instances(parent,pole,metal,posts);instances(parent,box,warmMetal,arms);instances(parent,box,lamp,heads);instances(parent,box,concrete,bases);instances(parent,vent,roof,vents);instances(parent,box,roof,hvac);instances(parent,box,concrete,cornices);instances(parent,box,metal,streetFurniture);instances(parent,box,concrete,planters);instances(parent,box,warmMetal,benches);instances(parent,box,metal,benchLegs);instances(parent,canopy,leaf,foliage);instances(parent,circle,shadow,shade,true);
    return {lamps:posts.length,roofDetails:vents.length+hvac.length+cornices.length,leafClusters:foliage.length};
  }
  return {attach,setWeather(night:boolean){lamp.emissiveIntensity=night?.65:0;},dispose(){[box,pole,canopy,vent,circle].forEach(g=>g.dispose());[metal,warmMetal,concrete,leaf,lamp,roof,shadow].forEach(m=>m.dispose());}};
}
