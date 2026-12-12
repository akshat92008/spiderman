import test from 'node:test';
import assert from 'node:assert/strict';
import {urbanInfill,streetFacing} from './urbanInfill';
import type {BuildingAABB} from './types';
import type {TileJson} from './manhattanData';
import type {StreetSegment} from './streetSegments';
const road=(id:string,z:number):StreetSegment=>({id,ax:35,az:z,bx:110,bz:z,width:8,length:75,dx:1,dz:0});
const roads=[road('a',80),road('b',190)];
const tile:TileJson={v:3,x:0,z:0,roads:roads.map(r=>({c:'residential',w:80,p:[r.ax*10,r.az*10,r.bx*10,r.bz*10]}))};
const building=(i:number,x:number,z:number):BuildingAABB=>({id:'b'+i,x,z,minX:x-3,maxX:x+3,minZ:z-3,maxZ:z+3,minY:0,maxY:15,height:15,width:6,depth:6,style:'brick_midrise',colorIndex:0,isClimbable:true,isSwingable:true});
const existing=[building(1,40,110),building(2,65,120),building(3,90,116),building(4,115,112),building(5,140,110)];
const flat=()=>2,land=()=>true;
test('infill is deterministic, road-aligned and has real physics footprints',()=>{
 const a=urbanInfill(tile,roads,existing,flat,land,[]);
 assert.ok(a.length>0);assert.deepEqual(a,urbanInfill(tile,roads,existing,flat,land,[]));
 for(const b of a){assert.ok(b.footprint?.[0].length===8);assert.ok(b.minY<2&&b.maxY>2);assert.ok(b.isClimbable);assert.ok(Math.abs(b.z-80)>9);}
});
test('infill preserves land exclusion and mission zones',()=>{
 assert.equal(urbanInfill(tile,roads,existing,flat,()=>false,[]).length,0);
 assert.equal(urbanInfill(tile,roads,existing,flat,land,[{point:{x:80,y:0,z:100},radius:200}]).length,0);
});
test('sparse terrain remains undeveloped',()=>assert.equal(urbanInfill(tile,roads,existing.slice(0,1),flat,land,[]).length,0));
test('only street-facing normals qualify for storefronts',()=>{
 assert.equal(streetFacing(40,96,80,96,{x:0,z:-1},roads),false);
 assert.equal(streetFacing(40,90,80,90,{x:0,z:-1},roads),true);
 assert.equal(streetFacing(40,90,80,90,{x:0,z:1},roads),false);
});
