import * as THREE from 'three';

/**
 * Transfer existing Mixamo skin weights to an original static Meshy mesh.
 * Both inputs must already be normalized to the same height/facing.
 * This is a nearest-surface approximation, not artist-authored skinning.
 */
export function skinSuppliedSuit(target: THREE.Group, reference: THREE.Group): THREE.Group {
  target.updateMatrixWorld(true);
  reference.updateMatrixWorld(true);
  const candidates: THREE.SkinnedMesh[] = [];
  reference.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) candidates.push(o as THREE.SkinnedMesh); });
  const ref = candidates.sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count)[0];
  if (!ref) throw new Error('Showcase reference has no Mixamo skeleton');
  const p=ref.geometry.attributes.position, si=ref.geometry.attributes.skinIndex, sw=ref.geometry.attributes.skinWeight;
  if (!si || !sw) throw new Error('Showcase reference has no skin weights');
  const cell=.08;
  const grid=new Map<string,number[]>();
  const positions=new Float32Array(p.count*3);
  const vertex=new THREE.Vector3();
  const key=(x:number,y:number,z:number)=>x+','+y+','+z;
  for(let i=0;i<p.count;i++){
    vertex.fromBufferAttribute(p,i).applyMatrix4(ref.matrixWorld);
    positions.set(vertex.toArray(),i*3);
    const k=key(Math.floor(vertex.x/cell),Math.floor(vertex.y/cell),Math.floor(vertex.z/cell));
    const bucket=grid.get(k);
    if(bucket)bucket.push(i);else grid.set(k,[i]);
  }
  const result=new THREE.Group();
  result.add(reference);
  const staticMeshes: THREE.Mesh[]=[];
  target.traverse(o=>{if(o instanceof THREE.Mesh)staticMeshes.push(o);});
  if(!staticMeshes.length)throw new Error('Supplied suit contains no mesh');
  const cache=new Map<string,number>();
  const nearest=(v:THREE.Vector3)=>{
    const ck=key(Math.round(v.x*10000),Math.round(v.y*10000),Math.round(v.z*10000));
    const cached=cache.get(ck);if(cached!==undefined)return cached;
    const x=Math.floor(v.x/cell),y=Math.floor(v.y/cell),z=Math.floor(v.z/cell);
    let index=-1,distance=Infinity;
    const check=(i:number)=>{
      const j=i*3,dx=positions[j]-v.x,dy=positions[j+1]-v.y,dz=positions[j+2]-v.z;
      // Avoid borrowing opposite-side limbs at the centre seam.
      const d=dx*dx+dy*dy+dz*dz+((v.x*positions[j]<0&&Math.abs(v.x)>.08)?.08:0);
      if(d<distance){distance=d;index=i;}
    };
    for(let r=0;r<=5;r++){
      for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)for(let c=-r;c<=r;c++){
        if(Math.max(Math.abs(a),Math.abs(b),Math.abs(c))!==r)continue;
        const bucket=grid.get(key(x+a,y+b,z+c));
        if(bucket)for(const i of bucket)check(i);
      }
      if(index>=0&&distance<Math.max(0,r-1)**2*cell*cell)break;
    }
    if(index<0)for(let i=0;i<p.count;i+=3)check(i);
    if(index<0)throw new Error('Unable to transfer skin weight');
    cache.set(ck,index);return index;
  };
  // Keep only the reference skeleton, not any of the donor's visible geometry.
  for(const mesh of candidates){mesh.visible=false;}
  result.updateMatrixWorld(true);
  const skeleton=new THREE.Skeleton(ref.skeleton.bones);
  for(const source of staticMeshes){
    const geometry=source.geometry.clone().applyMatrix4(source.matrixWorld);
    const attr=geometry.attributes.position;
    const indices=new Uint16Array(attr.count*4),weights=new Float32Array(attr.count*4);
    for(let i=0;i<attr.count;i++){
      vertex.fromBufferAttribute(attr,i);
      const j=nearest(vertex),k=i*4;
      indices.set([si.getX(j),si.getY(j),si.getZ(j),si.getW(j)],k);
      weights.set([sw.getX(j),sw.getY(j),sw.getZ(j),sw.getW(j)],k);
    }
    geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
    geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
    const mesh=new THREE.SkinnedMesh(geometry,source.material);
    mesh.name='Original supplied Meshy surface';
    mesh.castShadow=source.castShadow;mesh.receiveShadow=true;mesh.frustumCulled=false;
    result.add(mesh);
    mesh.bind(skeleton,new THREE.Matrix4());
    mesh.normalizeSkinWeights();
    source.geometry.dispose();
  }
  for(const mesh of candidates){mesh.removeFromParent();mesh.geometry.dispose();for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])mat.dispose();}
  result.updateMatrixWorld(true);
  return result;
}
