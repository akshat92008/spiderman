import * as THREE from 'three';

// Transfer skin weights from an already rigged character to the original UV-mapped
// Meshy surface. Work in normalized character space, not FBX vertex order:
// Mixamo reorders the original topology and strips UVs from these exports.
type Sample = { p: [number, number, number]; i: number };
type Node = { s: Sample; axis: number; left: Node | null; right: Node | null };
function build(samples: Sample[], depth = 0): Node | null {
  if (!samples.length) return null;
  const axis = depth % 3;
  samples.sort((a, b) => a.p[axis] - b.p[axis]);
  const m = samples.length >> 1;
  return { s: samples[m], axis, left: build(samples.slice(0, m), depth + 1), right: build(samples.slice(m + 1), depth + 1) };
}
function nearest(root: Node, p: THREE.Vector3): { index: number; distance: number } {
  let index = root.s.i, distance = Infinity;
  const values = [p.x, p.y, p.z];
  const visit = (node: Node | null) => {
    if (!node) return;
    const q = node.s.p;
    const d = (q[0]-p.x)**2 + (q[1]-p.y)**2 + (q[2]-p.z)**2;
    if (d < distance) { distance = d; index = node.s.i; }
    const diff = values[node.axis] - q[node.axis];
    visit(diff < 0 ? node.left : node.right);
    if (diff * diff < distance) visit(diff < 0 ? node.right : node.left);
  };
  visit(root);
  return { index, distance };
}
function nearestMany(root:Node,p:THREE.Vector3,count=4):{index:number;distance:number}[]{
  const found:{index:number;distance:number}[]=[];
  const visit=(node:Node|null)=>{
    if(!node)return;
    const q=node.s.p,d=(q[0]-p.x)**2+(q[1]-p.y)**2+(q[2]-p.z)**2;
    const at=found.findIndex(x=>d<x.distance);
    if(at<0)found.push({index:node.s.i,distance:d});else found.splice(at,0,{index:node.s.i,distance:d});
    if(found.length>count)found.pop();
    const diff=[p.x-q[0],p.y-q[1],p.z-q[2]][node.axis],near=diff<0?node.left:node.right,far=diff<0?node.right:node.left;
    visit(near);
    if(found.length<count||diff*diff<found[found.length-1].distance)visit(far);
  };
  visit(root);
  return found;
}

export function transferTexturedSurface(donor: THREE.Group, textured: THREE.Group,maxRmsDistance?:number): THREE.SkinnedMesh {
  donor.updateMatrixWorld(true);
  textured.updateMatrixWorld(true);
  const skins: THREE.SkinnedMesh[] = [];
  const surfaces: THREE.Mesh[] = [];
  donor.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && m.geometry.getAttribute('skinIndex') && m.geometry.getAttribute('skinWeight')) skins.push(m);
  });
  textured.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.getAttribute('uv')) surfaces.push(m);
  });
  skins.sort((a,b) => b.geometry.getAttribute('position').count-a.geometry.getAttribute('position').count);
  surfaces.sort((a,b) => b.geometry.getAttribute('position').count-a.geometry.getAttribute('position').count);
  const skin = skins[0], surface = surfaces[0];
  if (!skin || !surface || !skin.skeleton.bones.length) throw new Error('Missing skin donor or UV-mapped Meshy geometry');
  const dp = skin.geometry.getAttribute('position');
  const di = skin.geometry.getAttribute('skinIndex');
  const dw = skin.geometry.getAttribute('skinWeight');
  const tmp = new THREE.Vector3();
  const samples: Sample[] = [];
  const seen = new Set<string>();
  for (let i=0;i<dp.count;i++) {
    tmp.fromBufferAttribute(dp,i).applyMatrix4(skin.matrixWorld);
    const key = [tmp.x,tmp.y,tmp.z].map(v=>Math.round(v*100000)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    samples.push({p:[tmp.x,tmp.y,tmp.z],i});
  }
  const kd = build(samples);
  if (!kd) throw new Error('Empty skin donor');
  const geometry = surface.geometry.clone();
  geometry.applyMatrix4(surface.matrixWorld);
  const pos = geometry.getAttribute('position');
  // Match differing exporter facing axes by minimum geometric distance.
  let bestAngle = 0, bestScore = Infinity;
  const axis = new THREE.Vector3(0,1,0);
  for (const angle of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
    let score=0;
    for (let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/512))) {
      tmp.fromBufferAttribute(pos,i).applyAxisAngle(axis,angle);
      score+=nearest(kd,tmp).distance;
    }
    if (score<bestScore) {bestScore=score;bestAngle=angle;}
  }
  if(maxRmsDistance!==undefined){
    const sampleStep=Math.max(1,Math.floor(pos.count/512));
    const rms=Math.sqrt(bestScore/Math.ceil(pos.count/sampleStep));
    if(!Number.isFinite(rms)||rms>maxRmsDistance){geometry.dispose();throw Error('Donor geometry mismatch: RMS '+rms.toFixed(3)+'m');}
  }
  geometry.rotateY(bestAngle);
  const aligned = geometry.getAttribute('position');
  const indices = new Uint16Array(aligned.count*4);
  const weights = new Float32Array(aligned.count*4);
  for(let i=0;i<aligned.count;i++) {
    tmp.fromBufferAttribute(aligned,i);
    const neighbors=nearestMany(kd,tmp,4),exact=neighbors.find(x=>x.distance<1e-10);
    const accumulated=new Map<number,number>();
    for(const match of exact?[exact]:neighbors){
      const j=match.index,blend=exact?1:1/Math.sqrt(Math.max(match.distance,1e-10));
      for(const [bone,value] of [[di.getX(j),dw.getX(j)],[di.getY(j),dw.getY(j)],[di.getZ(j),dw.getZ(j)],[di.getW(j),dw.getW(j)]] as const){
        if(value>0)accumulated.set(bone,(accumulated.get(bone)??0)+blend*value);
      }
    }
    const best=[...accumulated.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=best.reduce((total,x)=>total+x[1],0);
    if(sum<=0){const j=nearest(kd,tmp).index;indices.set([di.getX(j),di.getY(j),di.getZ(j),di.getW(j)],i*4);weights[i*4]=1;}
    else best.forEach(([bone,value],slot)=>{indices[i*4+slot]=bone;weights[i*4+slot]=value/sum;});
  }
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geometry.applyMatrix4(skin.matrixWorld.clone().invert());
  geometry.computeBoundingSphere();
  const old=skin.geometry;
  skin.geometry=geometry;
  old.dispose();
  skin.frustumCulled=false;
  // The original UV surface is now the rendered mesh; the donor only supplies
  // skeleton/weights. Hide any extra donor geometry, retaining its bones.
  donor.traverse(o=>{if ((o as THREE.Mesh).isMesh && o!==skin) o.visible=false;});
  textured.traverse(o=>{if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();});
  return skin;
}

// Meshopt may store positions as signed normalized shorts. Writing
// metre-scale coordinates back to those attributes clips the upper body.
export function armorGeometry(source:THREE.BufferGeometry){
  const geometry=source.clone(),pos=source.attributes.position;
  if(pos.normalized||!(pos.array instanceof Float32Array)){
    const floats=new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3);
    for(let i=0;i<pos.count;i++)floats.setXYZ(i,pos.getX(i),pos.getY(i),pos.getZ(i));
    geometry.setAttribute('position',floats);
  }
  return geometry;
}

/** Transfer a complete static armor, preserving ALL its meshes and material groups.
 * Candidate is admitted only when its normalized surface is close to the donor.
 */
export function transferArmorSurfaces(donor:THREE.Group,armor:THREE.Group,maxRmsDistance:number):THREE.SkinnedMesh[]{
 donor.updateMatrixWorld(true);armor.updateMatrixWorld(true);
 const source:THREE.SkinnedMesh[]=[];const surfaces:THREE.Mesh[]=[];
 donor.traverse(o=>{if(o instanceof THREE.SkinnedMesh&&o.geometry.getAttribute('skinIndex')&&o.geometry.getAttribute('skinWeight'))source.push(o);});
 armor.traverse(o=>{if(o instanceof THREE.Mesh&&o.geometry.getAttribute('position'))surfaces.push(o);});
 source.sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count);
 const skin=source[0];if(!skin||!skin.parent||!surfaces.length)throw Error('Armor transfer: missing skinned donor or mesh');
 const dp=skin.geometry.attributes.position,di=skin.geometry.attributes.skinIndex,dw=skin.geometry.attributes.skinWeight,p=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0),samples:Sample[]=[],seen=new Set<string>();
 for(let i=0;i<dp.count;i++){p.fromBufferAttribute(dp,i).applyMatrix4(skin.matrixWorld);const key=[p.x,p.y,p.z].map(v=>Math.round(v*10000)).join(',');if(seen.has(key))continue;seen.add(key);samples.push({p:[p.x,p.y,p.z],i});}
 const kd=build(samples);if(!kd)throw Error('Armor transfer: empty donor');
 let best=Infinity,angle=0;
 for(const rotation of [0,Math.PI/2,Math.PI,-Math.PI/2]){let sum=0,n=0;for(const mesh of surfaces){const pos=mesh.geometry.attributes.position;for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/180))){p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).applyAxisAngle(axis,rotation);sum+=nearest(kd,p).distance;n++;}}const rms=Math.sqrt(sum/Math.max(1,n));if(rms<best){best=rms;angle=rotation;}}
 if(!Number.isFinite(best)||best>maxRmsDistance)throw Error('Armor donor mismatch: '+best.toFixed(3)+' m RMS');
 const inverse=skin.matrixWorld.clone().invert(),built:THREE.SkinnedMesh[]=[];
 try{
 // The gauntlets hang beside the waist. Nearest-surface lookup alone
 // attaches their inner faces to the pelvis, stretching plates on casts.
 const height=new THREE.Box3().setFromObject(armor).getSize(new THREE.Vector3()).y;
 const bulky=height>2.5;
 const joints=new Map(skin.skeleton.bones.map((b,i)=>[b.name.replace(/^mixamorig\d*/i,''),i]));
 for(const mesh of surfaces){const geo=armorGeometry(mesh.geometry);geo.applyMatrix4(mesh.matrixWorld);geo.rotateY(angle);const pos=geo.attributes.position,indices=new Uint16Array(pos.count*4),weights=new Float32Array(pos.count*4);
 for(let i=0;i<pos.count;i++){
   p.fromBufferAttribute(pos,i);
   const x=Math.abs(p.x)/height,y=p.y/height,side=p.x<0?'Left':'Right';
   const shoulder=joints.get(side+'Arm'),elbow=joints.get(side+'ForeArm');
   const outer=bulky?y>.30&&y<.58&&x>.27
     :y>.44&&y<.89&&x>Math.max(.098,.238-.192*y);
   if(outer&&shoulder!==undefined&&elbow!==undefined){
     const blend=THREE.MathUtils.smoothstep(y,bulky?.46:.63,bulky?.58:.71);
     indices.set([shoulder,elbow,0,0],i*4);
     weights.set([blend,1-blend,0,0],i*4);
     continue;
   }
   const neighbors=nearestMany(kd,p,4),exact=neighbors.find(n=>n.distance<1e-10),accumulated=new Map<number,number>();
   for(const match of exact?[exact]:neighbors){
     const j=match.index,blend=exact?1:1/Math.sqrt(Math.max(match.distance,1e-10));
     for(const [bone,value] of [[di.getX(j),dw.getX(j)],[di.getY(j),dw.getY(j)],[di.getZ(j),dw.getZ(j)],[di.getW(j),dw.getW(j)]] as const){
       if(value>0)accumulated.set(bone,(accumulated.get(bone)??0)+blend*value);
     }
   }
   const best=[...accumulated.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=best.reduce((a,b)=>a+b[1],0);
   if(sum<=0){const j=nearest(kd,p).index;indices.set([di.getX(j),di.getY(j),di.getZ(j),di.getW(j)],i*4);weights.set([1,0,0,0],i*4);}
   else best.forEach(([bone,value],slot)=>{indices[i*4+slot]=bone;weights[i*4+slot]=value/sum;});}
 geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));geo.applyMatrix4(inverse);geo.computeBoundingSphere();
 const part=new THREE.SkinnedMesh(geo,mesh.material);part.name='Rigged armor '+mesh.name;part.position.copy(skin.position);part.quaternion.copy(skin.quaternion);part.scale.copy(skin.scale);part.bindMode=skin.bindMode;part.bind(skin.skeleton,skin.bindMatrix);part.frustumCulled=false;part.castShadow=mesh.castShadow;part.receiveShadow=true;built.push(part);
 }
 }catch(error){built.forEach(m=>m.geometry.dispose());throw error;}
 donor.traverse(o=>{if(o instanceof THREE.Mesh)o.visible=false;});for(const part of built)skin.parent!.add(part);
 surfaces.forEach(m=>m.geometry.dispose());donor.updateMatrixWorld(true);
 return built;
}
