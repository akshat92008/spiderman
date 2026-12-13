import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {distantCar,fleetPaint,streetView,type StreetVisual} from './streetView';

function actor(z:number,car=true):StreetVisual{
  const node=new T.Group(),model=new T.Group(),shadow=new T.Mesh();
  node.add(model,shadow);
  node.position.set(0,0,z);
  if(!car)return {node,model,shadow};
  const distant=new T.Mesh();
  distant.visible=false;
  node.add(distant);
  return {node,model,shadow,distant,lampSize:new T.Vector3(2,1.5,5)};
}

test('turning the camera restores actors without altering simulation visibility',()=>{
  const camera=new T.PerspectiveCamera(60,1,.1,200), view=streetView(false);
  const car=actor(-65),person=actor(12,false);
  assert.deepEqual(view(camera,[car],[person]),{detailed:0,distant:1,walkers:0,culled:1});
  assert.ok(!person.model.visible && person.node.visible && !person.shadow.visible);
  camera.rotation.y=Math.PI;
  assert.equal(view(camera,[car],[person]).walkers,1);
  assert.ok(car.node.visible && !car.distant!.visible && !car.model.visible);
  assert.ok(person.shadow.visible && person.model.visible);
});

test('switching distance has hysteresis and active interactions keep full models',()=>{
  const camera=new T.PerspectiveCamera(60,1,.1,200), view=streetView(false), car=actor(-12);
  for(const [z,full] of [[-12,1],[-26,1],[-32,0],[-26,0],[-20,1],[-60,0]]){
    car.node.position.z=z;
    assert.equal(view(camera,[car],[]).detailed,full);
    assert.notEqual(car.model.visible,car.distant!.visible);
  }
  car.disturbed={};
  assert.equal(view(camera,[car],[]).detailed,1);
  car.node.visible=false;
  assert.equal(view(camera,[car],[]).detailed,0);
});

test('far vehicles stay grounded, single batch, and within budget',()=>{
  for(const kind of ['ambulance','police','taxi','civilian'] as const){
    const geometry=distantCar(new T.Vector3(2,1.8,5),kind,0x994455);
    geometry.computeBoundingBox();
    assert.ok(Math.abs(geometry.boundingBox!.min.y)<.001);
    assert.ok(geometry.index!.count/3<600);
    assert.equal(geometry.groups.length,0);
    assert.equal(geometry.attributes.color.count,geometry.attributes.position.count);
    geometry.dispose();
  }
});

test('traffic retains supplied paint across distances',()=>{
  const group=new T.Group();
  const paint=new T.MeshStandardMaterial({color:0x528484});
  paint.name='Paint_Teal';
  group.add(new T.Mesh(new T.BoxGeometry(),paint),new T.Mesh(new T.SphereGeometry()));
  assert.equal(fleetPaint(group,0),0x528484);
});
