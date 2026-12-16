import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const BRAND_NEW_DAY_DIR='/models/hulk/brand-new-day/';
const textureNames=new Map(['hero_hulk01_S09_01.png','hero_hulk01_S09_01_sp.png','hero_hulk01_S09_02.png','hero_hulk01_S09_02_sp.png','hero_hulk01_S09_03.png','hero_hulk01_S09_03_sp.png','hero_hulk01_S09_04.png','hero_hulk01_S09_04_sp.png','kingpin_wp03.png'].map(n=>[n.toLowerCase(),n]));
export function brandNewDayTextureURL(url:string):string{
 if(url.startsWith('data:')||url.startsWith('blob:'))return url;
 let base=url.replace(/\\/g,'/').split('/').pop()??'';
 try{base=decodeURIComponent(base);}catch{}
 // Original archive contains these exact nine names. Never request author's external paths.
 const known=textureNames.get(base.toLowerCase());
 if(!known)return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
 return BRAND_NEW_DAY_DIR+known;
}
export function parseBrandNewDay(bytes:ArrayBuffer):THREE.Group{
 const manager=new THREE.LoadingManager();
 manager.setURLModifier(brandNewDayTextureURL);
 return new FBXLoader(manager).parse(bytes,BRAND_NEW_DAY_DIR);
}
/** Bind tracks referencing shared bone names across every duplicate skeleton by UUID. */
export function bindHeavyClipToAllCopies(clip:THREE.AnimationClip,root?:THREE.Object3D):THREE.AnimationClip{
 if(!root)return clip;
 const byName=new Map<string,THREE.Bone[]>();
 root.traverse(o=>{if(o instanceof THREE.Bone){const bones=byName.get(o.name)??[];bones.push(o);byName.set(o.name,bones);}});
 const bound=new Map<string,THREE.KeyframeTrack>();
 for(const t of clip.tracks){
  const dot=t.name.lastIndexOf('.'),name=t.name.slice(0,dot),suffix=t.name.slice(dot),bones=byName.get(name);
  if(bones&&bones.length>1){for(const bone of bones){const tr=t.clone();tr.name=bone.uuid+suffix;if(!bound.has(tr.name))bound.set(tr.name,tr);}}
  else if(!bound.has(t.name))bound.set(t.name,t);
 }
 clip.tracks=[...bound.values()];
 return clip;
}
export function nativeHeavyClips(animations:THREE.AnimationClip[],root?:THREE.Object3D):Record<string,THREE.AnimationClip>{
 const clips:Record<string,THREE.AnimationClip>={};
 for(const source of animations){
  const suffix=source.name.split('@').at(-1)??source.name;
  if(!Number.isFinite(source.duration)||source.duration<0.1||/_cam$/i.test(suffix)||/^collection$/i.test(suffix)||!source.tracks.some(t=>t.name.endsWith('.quaternion')))continue;
  const clip=source.clone();
  for(const t of clip.tracks){
   // Physics is authoritative; freeze the native FBX global/root bone displacement,
   // preserve the remaining skeletal translations and scale tracks.
   if(!t.name.endsWith('.position')||!/(?:^|[|:])(?:root|Bip001|Armature|hero_hulk01_S09|pelvis|hips|Bip001[ _]?Pelvis)\.position$/i.test(t.name))continue;
   const v=t.values;if(v.length<3)continue;
   for(let i=3;i<v.length;i+=3){v[i]=v[0];v[i+2]=v[2];}
  }
  bindHeavyClipToAllCopies(clip,root);
  clips[clip.name]=clip;
 }
 return clips;
}
export function standardizeHeavyMaterials(root:THREE.Object3D,castShadows:boolean):THREE.MeshStandardMaterial[]{
 const converted=new Map<THREE.Material,THREE.MeshStandardMaterial>();
 const box=new THREE.Box3(),size=new THREE.Vector3();
 root.traverse(o=>{
  if(!(o as THREE.Mesh).isMesh)return;
  const mesh=o as THREE.Mesh;mesh.castShadow=castShadows;mesh.receiveShadow=true;mesh.frustumCulled=!(mesh as THREE.SkinnedMesh).isSkinnedMesh;
  if(mesh.geometry){
   mesh.geometry.computeBoundingBox();
   if(mesh.geometry.boundingBox){
    box.copy(mesh.geometry.boundingBox);box.getSize(size);
    if(Math.max(size.x,size.y,size.z)<1e-4)mesh.visible=false;
   }
  }
  const transform=(old:THREE.Material)=>{
   const cached=converted.get(old);if(cached)return cached;
   const keepTransparent=old.opacity<0.99||Boolean((old as THREE.MeshPhongMaterial).alphaMap)||old.alphaTest>0||/transparent|glass|hair|lash|brow|cornea|tear|lens|visor|wing/i.test(old.name+' '+mesh.name);
   if(old instanceof THREE.MeshStandardMaterial){if(old.transparent&&!keepTransparent)old.transparent=false;converted.set(old,old);return old;}
   const src=old as THREE.MeshPhongMaterial;
   if(src.map)src.map.colorSpace=THREE.SRGBColorSpace;
   const material=new THREE.MeshStandardMaterial({name:old.name,map:src.map??null,normalMap:src.normalMap??null,aoMap:src.aoMap??null,alphaMap:src.alphaMap??null,color:src.color??new THREE.Color(0xffffff),roughness:.64,metalness:0,side:old.side,transparent:keepTransparent&&old.transparent,opacity:old.opacity,alphaTest:old.alphaTest});
   converted.set(old,material);return material;
  };
  mesh.material=Array.isArray(mesh.material)?mesh.material.map(transform):transform(mesh.material);
 });
 for(const [old,next] of converted)if(old!==next)old.dispose();
 return [...new Set(converted.values())];
}
