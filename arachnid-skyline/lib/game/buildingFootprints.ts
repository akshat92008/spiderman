import type { BuildingAABB, Vec3 } from './types';

function insideRing(x:number,z:number,r:number[]):boolean {
  let inside=false;
  for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
    const ax=r[i],az=r[i+1],bx=r[j],bz=r[j+1];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}
export function footprintContains(x:number,z:number,rings:number[][]):boolean {
  return !!rings.length&&insideRing(x,z,rings[0])&&!rings.slice(1).some(r=>insideRing(x,z,r));
}
export function edgeNormal(ax:number,az:number,bx:number,bz:number,rings:number[][]):Vec3{
  const dx=bx-ax,dz=bz-az,d=Math.hypot(dx,dz);
  if(d<1e-8)return {x:0,y:0,z:0};
  let x=-dz/d,z=dx/d;
  if(footprintContains((ax+bx)/2+x*.02,(az+bz)/2+z*.02,rings)){x=-x;z=-z;}
  return {x,y:0,z};
}
export function nearestFootprintEdge(x:number,z:number,rings:number[][]){
  let distance=Infinity,px=0,pz=0,normal:Vec3={x:0,y:0,z:0};
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
    const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz;if(l2<1e-8)continue;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2));
    const qx=ax+t*dx,qz=az+t*dz,d=Math.hypot(x-qx,z-qz);
    if(d<distance){distance=d;px=qx;pz=qz;normal=edgeNormal(ax,az,bx,bz,rings);}
  }
  return {distance,x:px,z:pz,normal,inside:footprintContains(x,z,rings)};
}
export function footprintOverlaps(x:number,z:number,r:number,rings:number[][]):boolean{
  if(footprintContains(x,z,rings))return true;
  return r>0&&nearestFootprintEdge(x,z,rings).distance<r;
}
export function rayFootprint(origin:Vec3,dir:Vec3,b:BuildingAABB,maxDist:number): {point:Vec3;normal:Vec3;distance:number;building:BuildingAABB}|null {
  const rings=b.footprint!;
  let best=maxDist,normal:Vec3|null=null;
  function take(t:number,n:Vec3){if(t>.001&&t<best){best=t;normal=n;}}
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],dx=ring[j]-ax,dz=ring[j+1]-az;
    const det=dir.x*dz-dir.z*dx;
    if(Math.abs(det)<1e-9)continue;
    const qx=ax-origin.x,qz=az-origin.z,t=(qx*dz-qz*dx)/det,u=(qx*dir.z-qz*dir.x)/det;
    const y=origin.y+t*dir.y;
    if(u>=0&&u<=1&&y>=b.minY&&y<=b.maxY)take(t,edgeNormal(ax,az,ax+dx,az+dz,rings));
  }
  if(Math.abs(dir.y)>1e-8)for(const [y,ny] of [[b.minY,-1],[b.maxY,1]]){
    const t=(y-origin.y)/dir.y;
    if(footprintContains(origin.x+t*dir.x,origin.z+t*dir.z,rings))take(t,{x:0,y:ny,z:0});
  }
  const hitNormal=normal as Vec3|null;
  if(!hitNormal)return null;
  return {point:{x:origin.x+best*dir.x,y:origin.y+best*dir.y,z:origin.z+best*dir.z},normal:hitNormal,distance:best,building:b};
}
