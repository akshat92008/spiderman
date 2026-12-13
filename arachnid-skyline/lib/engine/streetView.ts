import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Kind = 'taxi'|'police'|'ambulance'|'civilian';

// All pieces share one material and a single draw. Local forward is +Z, as in normalizeVehicleMesh.
export function distantCar(size: THREE.Vector3, kind: Kind, paint: number) {
  const pieces: THREE.BufferGeometry[] = [];
  function add(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
    shape.translate(x,y,z);
    const colors = new THREE.BufferAttribute(new Float32Array(shape.attributes.position.count*3),3);
    const c = new THREE.Color(color);
    for(let i=0;i<colors.count;i++) colors.setXYZ(i,c.r,c.g,c.b);
    pieces.push(shape.setAttribute('color',colors));
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new THREE.BoxGeometry(w,h,d),color,x,y,z);
  }
  const van = kind==='ambulance', tall = van || size.y/size.z>.37;
  const body = kind==='taxi'?0xffb719:kind==='civilian'?paint:0xe9eef1;
  const trim=0x202630, glass=0x354b60;
  box(body,0,.35,0,.96,.37,.99);
  box(trim,0,.20,0,.99,.067,1);
  const cabin = new THREE.BoxGeometry(.924,.415,tall?.76:.62);
  const pos=cabin.attributes.position;
  for(let i=0;i<pos.count;i++) if(pos.getY(i)>0){
    pos.setXYZ(i,pos.getX(i)*(tall?.94:.81),pos.getY(i),pos.getZ(i)*(tall?.85:.63)-.02);
  }
  cabin.computeVertexNormals();
  add(cabin,glass,0,.736,tall?-.105:-.04);
  box(body,0,.951,tall?-.125:-.06,tall?.9:.79,.075,tall?.66:.40);
  const r=Math.min(.245,.078*size.z/size.y);
  for(const side of [-1,1]){
    box(body,side*.439,.725,-.09,.055,.42,.035);
    box(0xfff6d9,side*.34,.38,.498,.23,.096,.012);
    box(0xc52b22,side*.34,.38,-.498,.23,.126,.012);
    for(const end of [-1,1]){
      for(const hub of [false,true]){
        const radius = hub?r*.56:r;
        const wheel=new THREE.CylinderGeometry(radius,radius,hub?.02:.13,12)
          .rotateZ(Math.PI/2).scale(1,1,size.y/size.z);
        add(wheel,hub?0x9ba3aa:0x171a21,side*(hub?.495:.43),r,end*.319);
      }
    }
  }
  box(trim,0,.34,.499,.38,.145,.014);
  box(0xeedebe,0,.32,-.5,.21,.105,.01);
  if(van) box(body,0,.68,-.196,.99,.64,.604);
  if(kind==='police'||van){
    box(van?0xb32626:0x285292,0,.44,0,.998,.108,.98);
    box(0xd13535,-.15,1.023,0,.3,.07,.07);
    box(0x3864be,.15,1.023,0,.3,.07,.07);
  }else if(kind==='taxi') box(0xffefbd,0,1.05,-.1,.12,.15,.22);
  const merged = mergeGeometries(pieces);
  pieces.forEach(p=>p.dispose());
  return merged.scale(size.x,size.y,size.z);
}

export interface StreetVisual {
  node: THREE.Group;
  model: THREE.Object3D;
  shadow: THREE.Mesh;
  distant?: THREE.Mesh;
  lampSize?: THREE.Vector3;
  disturbed?: unknown;
}

// Rendering only. The parent remains active for interactions, pathfinding and animation clocks.
export function streetView(highQuality:boolean){
  const frustum=new THREE.Frustum(), projection=new THREE.Matrix4(), bounds=new THREE.Sphere();
  const eye=new THREE.Vector3();
  return function prepareView(camera:THREE.Camera,cars:StreetVisual[],peds:StreetVisual[]){
    camera.updateWorldMatrix(true,false);
    eye.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let detailed=0,distant=0,walkers=0,culled=0;
    for(const list of [cars,peds]) for(const actor of list){
      if(!actor.node.visible) continue;
      const size=actor.lampSize;
      bounds.center.copy(actor.node.position);
      bounds.center.y+=size?size.y*.5:1;
      bounds.radius=size?size.length()*.55+.35:1.85;
      const visible=frustum.intersectsSphere(bounds);
      actor.shadow.visible=visible;
      if(actor.distant){
        // Keep the last LOD in a buffer zone so a slow camera pan cannot flicker between models.
        const threshold=(highQuality?36:23)+(actor.distant.visible?0:7);
        const near=!!actor.disturbed || bounds.center.distanceToSquared(eye)<threshold*threshold;
        actor.model.visible=visible && near;
        actor.distant.visible=visible && !near;
        if(visible) near?detailed++:distant++;
      }else{
        actor.model.visible=visible;
        if(visible) walkers++;
      }
      if(!visible) culled++;
    }
    return {detailed,distant,walkers,culled};
  };
}

// Pick the most-used authored paint material, ignoring rubber, trim and glass.
export function fleetPaint(template: THREE.Group, fallback:number){
  const weights=new Map<THREE.MeshStandardMaterial,number>();
  let largest=0, color=fallback;
  template.traverse(mesh=>{
    if(!(mesh instanceof THREE.Mesh)) return;
    const count=mesh.geometry.index?.count??mesh.geometry.attributes.position.count;
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    for(const [i,m] of materials.entries()){
      if(!(m instanceof THREE.MeshStandardMaterial)||!/^paint_/i.test(m.name))continue;
      const weight=materials.length===1?count:mesh.geometry.groups.reduce(
        (sum:number,g:{materialIndex?:number;count:number})=>sum+(g.materialIndex===i?g.count:0),0);
      const total=(weights.get(m)??0)+weight;
      weights.set(m,total);
      if(total>largest){largest=total;color=m.color.getHex();}
    }
  });
  return color;
}
