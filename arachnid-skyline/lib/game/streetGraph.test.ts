import test from 'node:test';
import assert from 'node:assert/strict';
import {approachKey,buildStreetGraph,trafficGreen,crossingWindow,onwardApproaches} from './streetGraph';
import type {StreetSegment} from './streetSegments';

function segment(id:string,ax:number,az:number,bx:number,bz:number):StreetSegment{
  const length=Math.hypot(bx-ax,bz-az);
  return {id,ax,az,bx,bz,length,width:10,dx:(bx-ax)/length,dz:(bz-az)/length};
}

test('four connected approaches share a signal and favor straight travel',()=>{
  const west=segment('west',-30,0,0,0),east=segment('east',0,0,30,0);
  const north=segment('north',0,-30,0,0),south=segment('south',0,0,0,30);
  const graph=buildStreetGraph([west,east,north,south]);
  const j=graph.get(approachKey(west,1))!;
  assert.equal(j,graph.get(approachKey(east,0)));
  assert.equal(j.approaches.length,4);
  assert.equal(j.signal,true);
  assert.equal(onwardApproaches(j,west,1)[0].segment.id,'east');
  for(let t=0;t<56;t+=.25){
    assert.ok(!(trafficGreen(j,west,t)&&trafficGreen(j,north,t)));
    if(crossingWindow(j,west,t)>0)assert.equal(trafficGreen(j,west,t),false);
  }
  assert.ok(!trafficGreen(j,west,12)&&!trafficGreen(j,north,12));
});

test('small tile-boundary gaps connect but geometric crossings without endpoints do not',()=>{
  const a=segment('a',0,0,30,0),b=segment('b',30.8,0,60,0);
  const c=segment('c',15,-15,15,15);
  const graph=buildStreetGraph([a,b,c]);
  assert.equal(graph.get(approachKey(a,1)),graph.get(approachKey(b,0)));
  assert.equal(graph.get(approachKey(a,1))?.signal,false);
  assert.notEqual(graph.get(approachKey(a,1)),graph.get(approachKey(c,0)));
});
