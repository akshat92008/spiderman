import * as THREE from 'three';
import type {BuildingAABB} from '../game/types';
import type {StreetSegment} from '../game/streetSegments';
import {edgeNormal} from '../game/buildingFootprints';
import {architectureHash} from '../game/architectureLayout';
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
    const masonry:Part[]=[],frames:Part[]=[],awnings:Part[]=[],roofTrim:Part[]=[],fireEscape:Part[]=[];
    const roofLimit=high?480:256,escapeLimit=high?150:48;
    const limit=high?360:120;
    // Spread the bounded detail budget throughout the tile instead of exhausting it on the first building group.
    const ordered=[...buildings].sort((a,b)=>architectureHash(a.id)-architectureHash(b.id));
    const coverage=new Map<string,number>();
    for(const b of ordered){
      if(masonry.length+frames.length+awnings.length>=limit&&roofTrim.length>=roofLimit&&fireEscape.length>=escapeLimit)break;
      if(!b.footprint||b.maxY-b.minY<7)continue;
      const ring=b.footprint[0],brick=b.style==='brick_midrise',glass=b.style==='glass_tower';
      const trim=brick?0x9e8876:glass?0x849399:0xb3a89b;
      const seed=architectureHash(b.id);
      for(let i=0;i<ring.length;i+=2){
        const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<5)continue;
        const n=edgeNormal(ax,az,bx,bz,b.footprint);
        const x=(ax+bx)/2,z=(az+bz)/2,yaw=-Math.atan2(dz,dx);
        if(roofTrim.length<roofLimit&&len>=5&&b.maxY-b.minY>10){
          roofTrim.push({x:x+n.x*.035,y:b.maxY-.07,z:z+n.z*.035,w:len,h:.54,d:glass?.23:.34,yaw,color:trim});
          if(len>8&&roofTrim.length<roofLimit){
            roofTrim.push({x:x+n.x*.035,y:b.maxY+.22,z:z+n.z*.035,w:len+.08,h:.055,d:glass?.29:.42,yaw,color:glass?0x475765:0x726961});
          }
          if(!glass&&roofTrim.length<roofLimit)roofTrim.push({x:x+n.x*.08,y:b.maxY-.65,z:z+n.z*.08,w:len,h:.18,d:.24,yaw,color:brick?0x74665c:0xaaa093});
        }
        if(!streetFacing(ax,az,bx,bz,n,streets))continue;
        const g=ground(x,z),base=Math.max(g,b.minY);
        const isGround=b.minY-g<1.4;
        const add=(list:Part[],at:number,y:number,w:number,h:number,d:number,c:number,offset=d*.35)=>{
          if(masonry.length+frames.length+awnings.length>=limit||(coverage.get(b.id)??0)>=(high?22:12))return;
          if(y+h*.5>b.maxY+.01||y-h*.5<b.minY-.05)return;
          coverage.set(b.id,(coverage.get(b.id)??0)+1);
          list.push({x:ax+dx*at+n.x*offset,y,z:az+dz*at+n.z*offset,w,h,d,yaw,color:c});
        };
        // Ground floor plinth, horizontal cornice and actual projecting window sill bands.
        if(isGround){
          add(masonry,.5,base+.23,len,.32,.16,trim);
          add(masonry,.5,base+3.75,len,.22,.28,trim);
          if(len>=9&&!glass&&(high||seed%3===0)){
            const awningColor=[0x344b46,0x703d35,0x3c4e65,0x5f5544][b.colorIndex%4];
            add(awnings,.5,base+2.9,Math.min(4.2,len*.45),.16,.85,awningColor,.43);
            add(frames,.5,base+2.78,Math.min(4.2,len*.45),.11,.11,0x353d40,.82);
          }
        }
        if(isGround&&len>=7){
          // Actual door surround and canopy header, flush against surveyed street frontage.
          if(seed%3!==0){const at=.5,doorWidth=Math.min(1.65,len*.19);for(const side of [-1,1])add(masonry,at+side*(doorWidth*.5+.12)/len,base+1.36,.18,2.72,.18,trim,.08);add(masonry,at,base+2.79,doorWidth+.42,.22,.25,trim,.09);}

          if(high)for(const at of [.25,.5,.75])add(frames,at,base+1.8,.07,2.65,.12,0x414b4d,.08);
          add(masonry,.5,base+3.35,len,.12,.18,trim,.06);
        }
        // Decorative iron fire escapes; original collision stays authoritative.
        if(brick&&len>=10&&seed%4===0&&isGround&&fireEscape.length<escapeLimit){
          const push=(at:number,y:number,w:number,h:number,d:number,offset:number)=>{if(fireEscape.length<escapeLimit)fireEscape.push({x:ax+dx*at+n.x*offset,y,z:az+dz*at+n.z*offset,w,h,d,yaw,color:0x414448});};
          const at=.25+((seed>>>4)%3)*.17;
          for(let y=base+5.5;y<Math.min(b.maxY-1.3,base+(high?22:12));y+=3.2){
            push(at,y,2.15,.10,.55,.31);push(at,y+.85,2.15,.07,.07,.60);
            for(const u of [-.9,0,.9])push(at+u/len,y+.42,.055,.84,.055,.60);
            for(const u of [-.68,.68])push(at+u/len,y+1.65,.045,3.2,.05,.15);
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
    attachBatch(parent,masonry.concat(roofTrim),stone);attachBatch(parent,frames.concat(fireEscape),metal);attachBatch(parent,awnings,fabric);
    return masonry.length+frames.length+awnings.length+roofTrim.length+fireEscape.length;
  }
  return {attach,dispose(){box.dispose();stone.dispose();metal.dispose();fabric.dispose();}};
}
