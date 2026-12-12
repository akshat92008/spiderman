import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const BRAND_NEW_DAY_DIR='/models/hulk/brand-new-day/';
const textureNames=new Set(['hero_hulk01_S09_01.png','hero_hulk01_S09_01_sp.png','hero_hulk01_S09_02.png','hero_hulk01_S09_02_sp.png','hero_hulk01_S09_03.png','hero_hulk01_S09_03_sp.png','hero_hulk01_S09_04.png','hero_hulk01_S09_04_sp.png','kingpin_wp03.png'].map(n=>n.toLowerCase()));
export function brandNewDayTextureURL(url:string):string{
 if(url.startsWith('data:')||url.startsWith('blob:'))return url;
 let base=url.replace(/\\/g,'/').split('/').pop()??'';
 try{base=decodeURIComponent(base);}catch{}
 // Original archive contains these exact nine names. Never request author's external paths.
 const known=[...textureNames].find(n=>n===base.toLowerCase());
 if(!known)return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
 return BRAND_NEW_DAY_DIR+base.replace(/^hero_hulk01_s09/i,'hero_hulk01_S09');
}
export function parseBrandNewDay(bytes:ArrayBuffer):THREE.Group{
 const manager=new THREE.LoadingManager();
 manager.setURLModifier(brandNewDayTextureURL);
 return new FBXLoader(manager).parse(bytes,BRAND_NEW_DAY_DIR);
}
export function nativeHeavyClips(animations:THREE.AnimationClip[],root?:THREE.Object3D):Record<string,THREE.AnimationClip>{
 const clips:Record<string,THREE.AnimationClip>={};
 const byName=new Map<string,THREE.Bone[]>();
 root?.traverse(o=>{if(o instanceof THREE.Bone){const bones=byName.get(o.name)??[];bones.push(o);byName.set(o.name,bones);}});
 for(const source of animations){
  if(!Number.isFinite(source.duration)||source.duration<=0||!source.tracks.some(t=>t.name.endsWith('.quaternion')))continue;
  const clip=source.clone();
  for(const t of clip.tracks){
   // Physics is authoritative; freeze the native FBX global/root bone displacement,
   // preserve the remaining skeletal translations and scale tracks.
   if(!t.name.endsWith('.position')||!/(?:^|[|:])(?:root|Bip001|Armature|hero_hulk01_S09|pelvis|hips|Bip001[ _]?Pelvis)\.position$/i.test(t.name))continue;
   const v=t.values;if(v.length<3)continue;
   for(let i=3;i<v.length;i+=3){v[i]=v[0];v[i+2]=v[2];}
  }
  // Three's name-based mixer binds the first matching bone only. The original
  // Hulk FBX has five independent copies of the Biped. Bind every copy by UUID.
  if(root){const bound=new Map<string,THREE.KeyframeTrack>();
    for(const t of clip.tracks){const dot=t.name.lastIndexOf('.'),name=t.name.slice(0,dot),suffix=t.name.slice(dot),bones=byName.get(name);
      if(bones&&bones.length>1){for(const bone of bones){const tr=t.clone();tr.name=bone.uuid+suffix;if(!bound.has(tr.name))bound.set(tr.name,tr);}}
      else if(!bound.has(t.name))bound.set(t.name,t);
    }clip.tracks=[...bound.values()];
  }
  clips[clip.name]=clip;
 }
 return clips;
}
export function standardizeHeavyMaterials(root:THREE.Object3D,castShadows:boolean):THREE.MeshStandardMaterial[]{
 const converted=new Map<THREE.Material,THREE.MeshStandardMaterial>();
 root.traverse(o=>{
  if(!(o as THREE.Mesh).isMesh)return;
  const mesh=o as THREE.Mesh;mesh.castShadow=castShadows;mesh.receiveShadow=true;mesh.frustumCulled=!(mesh as THREE.SkinnedMesh).isSkinnedMesh;
  const transform=(old:THREE.Material)=>{
   const cached=converted.get(old);if(cached)return cached;
   if(old instanceof THREE.MeshStandardMaterial){converted.set(old,old);return old;}
   const src=old as THREE.MeshPhongMaterial;
   if(src.map)src.map.colorSpace=THREE.SRGBColorSpace;
   const material=new THREE.MeshStandardMaterial({name:old.name,map:src.map??null,normalMap:src.normalMap??null,aoMap:src.aoMap??null,alphaMap:src.alphaMap??null,color:src.color??new THREE.Color(0xffffff),roughness:.75,metalness:0,side:old.side,transparent:old.transparent,opacity:old.opacity,alphaTest:old.alphaTest});
   converted.set(old,material);return material;
  };
  mesh.material=Array.isArray(mesh.material)?mesh.material.map(transform):transform(mesh.material);
 });
 for(const [old,next] of converted)if(old!==next)old.dispose();
 return [...new Set(converted.values())];
}
