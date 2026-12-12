import type {BuildingAABB} from './types';
import {footprintContains} from './buildingFootprints';
export type DetailFit={x:number;z:number;yaw:number;w:number;d:number;h:number;kind:'brick'|'glass'};
/** Restrict full model replacement to near-rectangular, single-ring surveyed footprints and compatible dimensions. */
export function detailedBuildingFit(b:BuildingAABB):DetailFit|null{
 if(!b.footprint||b.footprint.length!==1)return null;
 const ring=b.footprint[0],h=b.maxY-b.minY;if(ring.length<8||h<19||h>80)return null;
 let dx=0,dz=0,len=0,area=0;
 for(let i=0;i<ring.length;i+=2){const j=(i+2)%ring.length,a=ring[j]-ring[i],z=ring[j+1]-ring[i+1];area+=ring[i]*ring[j+1]-ring[j]*ring[i+1];if(Math.hypot(a,z)>len){dx=a;dz=z;len=Math.hypot(a,z);}}
 if(len<8)return null;dx/=len;dz/=len;
 let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;
 for(let i=0;i<ring.length;i+=2){const u=ring[i]*dx+ring[i+1]*dz,v=-ring[i]*dz+ring[i+1]*dx;u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);}
 const w=u1-u0,d=v1-v0;if(w<12||d<10||Math.abs(area/2)/(w*d)<.955)return null;
 const u=(u0+u1)/2,v=(v0+v1)/2,x=u*dx-v*dz,z=u*dz+v*dx;
 for(const a of [-.48,0,.48])for(const k of [-.48,0,.48])if(!footprintContains(x+a*w*dx-k*d*dz,z+a*w*dz+k*d*dx,b.footprint))return null;
 const kind=b.style==='glass_tower'?'glass':'brick',target=kind==='glass'?[26,30,57.7]:[22.8,21,29.2];
 const ratio=(a:number,b:number)=>a/b>=.65&&a/b<=1.45;
 if(!ratio(w,target[0])||!ratio(d,target[1])||!ratio(h,target[2]))return null;
 return {x,z,w,d,h,yaw:-Math.atan2(dz,dx),kind};
}
