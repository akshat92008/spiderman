import type {BuildingAABB,Vec3} from './types';
import type {TileJson} from './manhattanData';
import type {StreetSegment} from './streetSegments';
type P={x:number;z:number};
type Rect={minX:number;maxX:number;minZ:number;maxZ:number};
const widths:Record<string,number>={primary:14,secondary:11,tertiary:9,residential:7,unclassified:7,service:4,pedestrian:5,footway:2.5,path:2,cycleway:2.5};
function box(points:P[]):Rect{return {minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),minZ:Math.min(...points.map(p=>p.z)),maxZ:Math.max(...points.map(p=>p.z))};}
function overlaps(a:Rect,b:Rect,gap=0){return a.minX-gap<b.maxX&&a.maxX+gap>b.minX&&a.minZ-gap<b.maxZ&&a.maxZ+gap>b.minZ;}
function segmentHitsLot(a:P,b:P,c:P,dx:number,dz:number,w:number,dep:number,margin:number){
  // Transform into lot coordinates, then intersect a segment against an expanded rectangle.
  const project=(p:P)=>({x:(p.x-c.x)*dx+(p.z-c.z)*dz,z:-(p.x-c.x)*dz+(p.z-c.z)*dx});
  const p=project(a),q=project(b);let lo=0,hi=1;
  for(const [v,delta,limit] of [[p.x,q.x-p.x,w/2+margin],[p.z,q.z-p.z,dep/2+margin]]){
    if(Math.abs(delta)<1e-8){if(Math.abs(v)>limit)return false;continue;}
    const t1=(-limit-v)/delta,t2=(limit-v)/delta;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));if(lo>hi)return false;
  }
  return true;
}
function polygonHitsLot(ring:number[],c:P,dx:number,dz:number,w:number,dep:number){
  let inside=false;
  for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
    const a={x:ring[j],z:ring[j+1]},b={x:ring[i],z:ring[i+1]};
    if(segmentHitsLot(a,b,c,dx,dz,w,dep,.85))return true;
    if((a.z>c.z)!==(b.z>c.z)&&c.x<(b.x-a.x)*(c.z-a.z)/(b.z-a.z)+a.x)inside=!inside;
  }
  return inside;
}
function hash(id:string){let n=2166136261;for(const c of id)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;}
export function urbanInfill(tile:TileJson,streets:StreetSegment[],existing:BuildingAABB[],ground:(x:number,z:number)=>number,land:(x:number,z:number)=>boolean,protectedPoints:readonly {point:Vec3;radius:number}[],neighbors:readonly TileJson[]=[]):BuildingAABB[]{
  if(existing.length<5||streets.length<2)return [];
  const ox=tile.x*256,oz=tile.z*256,out:BuildingAABB[]=[];
  // Treat all mapped areas as protected, including plazas, gardens and parking.
  // Area data is a triangle list; conservative triangle AABBs avoid false infill.
  const areaBoxes:Rect[]=[], roads:{a:P;b:P;half:number}[]=[],trees:P[]=[];
  for(const t of [tile,...neighbors]){
    const tx=t.x*256,tz=t.z*256,stride=t.v>=2?3:2;
    for(const r of t.roads??[]){
      const half=Math.max(.7,Math.min(20,(r.w?r.w/10:(widths[r.c]??3))/2));
      for(let i=0;i+3<r.p.length;i+=2)roads.push({a:{x:tx+r.p[i]/10,z:tz+r.p[i+1]/10},b:{x:tx+r.p[i+2]/10,z:tz+r.p[i+3]/10},half});
    }
    for(const verts of Object.values(t.areas??{}))for(let i=0;i+3*stride-1<verts.length;i+=3*stride){
      const pts=[0,stride,2*stride].map(j=>({x:tx+verts[i+j]/10,z:tz+verts[i+j+1]/10}));areaBoxes.push(box(pts));
    }
    for(let i=0;i+stride-1<(t.trees?.length??0);i+=stride)trees.push({x:tx+t.trees![i]/10,z:tz+t.trees![i+1]/10});
  }
  const occupied:(Rect&{footprint?:number[][]})[]=[...existing];
  // Include surveyed footprints from adjacent tiles to prevent boundary overlap.
  for(const t of neighbors)for(const b of t.buildings??[]){
    const ring=b.p?.[0];if(!ring||ring.length<6)continue;
    const pts:P[]=[];for(let i=0;i+1<ring.length;i+=2)pts.push({x:t.x*256+ring[i]/10,z:t.z*256+ring[i+1]/10});occupied.push({...box(pts),footprint:[pts.flatMap(p=>[p.x,p.z])]});
  }
  for(const s of streets){
    if(out.length>=20)break;if(s.length<20||s.width<7)continue;
    for(const side of [-1,1])for(let d=8;d<=s.length-8&&out.length<20;d+=10){
      const id='infill_'+s.id+'_'+side+'_'+d,h=hash(id),w=7+h%4,dep=8+(h>>>5)%4;
      const nx=-s.dz*side,nz=s.dx*side,front=s.width/2+2.8,cx=s.ax+s.dx*d+nx*(front+dep/2),cz=s.az+s.dz*d+nz*(front+dep/2);
      const center={x:cx,z:cz},corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>({x:cx+s.dx*u*w/2+nx*v*dep/2,z:cz+s.dz*u*w/2+nz*v*dep/2}));
      const rect=box(corners),radius=Math.hypot(w,dep)/2;
      if(rect.minX<ox+24||rect.maxX>ox+232||rect.minZ<oz+24||rect.maxZ>oz+232)continue;
      if(occupied.some(b=>overlaps(rect,b,1.2)&&(!b.footprint||polygonHitsLot(b.footprint[0],center,s.dx,s.dz,w,dep)))||areaBoxes.some(a=>overlaps(rect,a,1.5)))continue;
      if(protectedPoints.some(({point,radius:r})=>Math.hypot(cx-point.x,cz-point.z)<r+radius))continue;
      if(trees.some(t=>t.x>rect.minX-2&&t.x<rect.maxX+2&&t.z>rect.minZ-2&&t.z<rect.maxZ+2))continue;
      // Oriented lot/road intersection preserves lanes while allowing diagonal Manhattan blocks.
      if(roads.some(r=>segmentHitsLot(r.a,r.b,center,s.dx,s.dz,w,dep,r.half+.8)))continue;
      const samples=[center,...corners,...corners.map((p,i)=>({x:(p.x+corners[(i+1)%4].x)/2,z:(p.z+corners[(i+1)%4].z)/2}))];
      if(!samples.every(p=>land(p.x,p.z)))continue;
      const heights=samples.map(p=>ground(p.x,p.z));if(heights.some(y=>!Number.isFinite(y))||Math.max(...heights)-Math.min(...heights)>2.5)continue;
      const nearby=existing.filter(b=>b.maxY-b.minY>=5&&Math.hypot(cx-b.x,cz-b.z)<45&&(b.x-cx)*nx+(b.z-cz)*nz>-8);
      // Never populate empty undeveloped land: require an established urban block.
      if(nearby.length<2)continue;
      const sorted=nearby.map(b=>b.maxY-b.minY).sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];
      const minY=Math.min(...heights)-.15,maxY=minY+Math.max(9,Math.min(30,median*.65+(h%4)*3));
      const footprint=[corners.flatMap(p=>[p.x,p.z])];
      out.push({...rect,id,x:cx,z:cz,width:rect.maxX-rect.minX,depth:rect.maxZ-rect.minZ,footprint,minY,maxY,height:maxY,style:h%4===0?'art_deco':'brick_midrise',colorIndex:h%4,isClimbable:true,isSwingable:true});
      occupied.push({...rect,footprint});
    }
  }
  return out;
}
export function streetFacing(ax:number,az:number,bx:number,bz:number,n:P,streets:StreetSegment[]){
  const mid={x:(ax+bx)/2,z:(az+bz)/2};
  return streets.some(s=>{
    const dx=s.bx-s.ax,dz=s.bz-s.az,l=dx*dx+dz*dz;
    const t=l?Math.max(0,Math.min(1,((mid.x-s.ax)*dx+(mid.z-s.az)*dz)/l)):0;
    const x=s.ax+t*dx-mid.x,z=s.az+t*dz-mid.z,d=Math.hypot(x,z);
    return d>1&&d<s.width/2+12&&(x*n.x+z*n.z)/d>.55;
  });
}
