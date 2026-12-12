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
    const {index:j}=nearest(kd,tmp);
    indices.set([di.getX(j),di.getY(j),di.getZ(j),di.getW(j)],i*4);
    const w=[dw.getX(j),dw.getY(j),dw.getZ(j),dw.getW(j)];
    const sum=w.reduce((a,b)=>a+b,0);
    if(sum>0) weights.set(w.map(v=>v/sum),i*4);
    else weights[i*4]=1;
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
