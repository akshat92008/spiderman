import test from 'node:test';
import assert from 'node:assert/strict';
import {createStreetGraph,lanePoint} from './streetGraph';
import type {StreetSegment} from './streetSegments';
function s(id:string,ax:number,az:number,bx:number,bz:number):StreetSegment{
 const length=Math.hypot(bx-ax,bz-az);
 return {id,ax,az,bx,bz,width:10,length,dx:(bx-ax)/length,dz:(bz-az)/length};
}
test('route follows connected streets and prefers straight continuation',()=>{
 const a=s('a',0,0,20,0),b=s('b',20,0,40,0),c=s('c',20,0,20,20),d=s('d',40,40,60,40);
 const g=createStreetGraph([a,b,c,d]);
 assert.deepEqual(g.successors({segment:a,direction:1}).map(r=>r.segment.id),['b','c']);
 assert.equal(g.successors({segment:b,direction:-1})[0].segment.id,'a');
});
test('opposite traffic uses different lanes; sidewalk lies outside road',()=>{
 const a=s('a',0,0,20,0);
 const one=lanePoint({segment:a,direction:1},.5,false),two=lanePoint({segment:a,direction:-1},.5,false);
 assert.equal(one.x,two.x);assert.equal(one.z,-two.z);
 assert.ok(Math.abs(lanePoint({segment:a,direction:1},.5,true).z)>a.width/2);
});
test('does not invent a connection at a disconnected road or reverse on same segment',()=>{
 const a=s('a',0,0,20,0),b=s('b',23,0,40,0);
 assert.equal(createStreetGraph([a,b]).successors({segment:a,direction:1}).length,0);
});
