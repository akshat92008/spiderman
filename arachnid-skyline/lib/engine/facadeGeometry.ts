import * as THREE from 'three';
import type {BuildingAABB} from '../game/types';
import type {StreetSegment} from '../game/streetSegments';
import {edgeNormal} from '../game/buildingFootprints';
import {streetFacing} from '../game/urbanInfill';

type Part={x:number;y:number;z:number;w:number;h:number;d:number;yaw:number;color:number};
export function createFacadeGeometry(){
  const box=new THREE.BoxGeometry(1,1,1);
  const stone=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.84});
  const metal=new THREE.MeshStandardMaterial({color:0xffffff,metalness:.42,roughness:.53});
  const fabric=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92});
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  const attachBatch=(parent:THREE.Group,parts:Part[],material:THREE.Material)=>{
    if(!parts.length)return;
    const mesh=new THREE.InstancedMesh(box,material,parts.length);
    for(const [i,p] of parts.entries()){
      dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.set(p.w,p.h,p.d);dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(p.color));
    }
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();mesh.receiveShadow=true;mesh.castShadow=false;parent.add(mesh);
  };
  function attach(parent:THREE.Group,buildings:BuildingAABB[],streets:StreetSegment[],ground:(x:number,z:number)=>number,high:boolean){
    const masonry:Part[]=[],frames:Part[]=[],awnings:Part[]=[];
    const limit=high?360:120;
    for(const b of buildings){
      if(masonry.length+frames.length+awnings.length>=limit)break;
      if(!b.footprint||b.maxY-b.minY<7)continue;
      const ring=b.footprint[0],brick=b.style==='brick_midrise',glass=b.style==='glass_tower';
      const trim=brick?0x9e8876:glass?0x849399:0xb3a89b;
      for(let i=0;i<ring.length;i+=2){
        if(masonry.length+frames.length+awnings.length>=limit)break;
        const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<5)continue;
        const n=edgeNormal(ax,az,bx,bz,b.footprint);
        if(!streetFacing(ax,az,bx,bz,n,streets))continue;
        const x=(ax+bx)/2,z=(az+bz)/2,yaw=-Math.atan2(dz,dx);
        const g=ground(x,z),base=Math.max(g,b.minY);
        const isGround=b.minY-g<1.4;
        const add=(list:Part[],at:number,y:number,w:number,h:number,d:number,c:number,offset=d*.35)=>{
          if(masonry.length+frames.length+awnings.length>=limit)return;
          list.push({x:ax+dx*at+n.x*offset,y,z:az+dz*at+n.z*offset,w,h,d,yaw,color:c});
        };
        // Ground floor plinth, horizontal cornice and actual projecting window sill bands.
        if(isGround){
          add(masonry,.5,base+.23,len,.32,.16,trim);
          add(masonry,.5,base+3.75,len,.22,.28,trim);
          if(len>=9&&!glass&&high){
            const awningColor=[0x344b46,0x703d35,0x3c4e65,0x5f5544][b.colorIndex%4];
            add(awnings,.5,base+2.9,Math.min(4.2,len*.45),.16,.85,awningColor,.43);
            add(frames,.5,base+2.78,Math.min(4.2,len*.45),.11,.11,0x353d40,.82);
          }
        }
        // Accent pilasters create a three-dimensional silhouette at street level.
        if(!glass){
          const h=Math.min(12,b.maxY-base-1);
          if(h>3)for(const at of [.08,.92])add(masonry,at,base+h/2,.24,h,.19,trim,.05);
          if(high)for(let y=base+7.1;y<Math.min(b.maxY-1,base+24);y+=3.2)add(masonry,.5,y,len,.10,.16,trim);
        }else{
          const h=Math.min(18,b.maxY-base-1);
          if(h>3)for(let d=3;d<len-2;d+=4.5)add(frames,d/len,base+h/2,.10,h,.10,trim,.035);
        }
      }
    }
    attachBatch(parent,masonry,stone);attachBatch(parent,frames,metal);attachBatch(parent,awnings,fabric);
    return masonry.length+frames.length+awnings.length;
  }
  return {attach,dispose(){box.dispose();stone.dispose();metal.dispose();fabric.dispose();}};
}
