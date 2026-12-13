// Extract only rest transforms and keyed motion. Never dispatch embedded texture loads.
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {TextureLoader,Texture,AnimationClip} from 'three';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
TextureLoader.prototype.load=()=>new Texture();
globalThis.window={URL};
const dir='public/models/spiderman/user-traversal/';
const pack={};
for(const file of ['web-swing','swing-alternate','run-to-roll','swing-to-land','low-crawl']){
 const bytes=readFileSync(dir+file+'.fbx');
 const scene=new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 const bones=new Map();
 scene.traverse(o=>{
   if(!o.isBone || (o.parent?.name===o.name&&o.position.lengthSq()<1e-8))return;
   const entry=[o.parent?.isBone?o.parent.name:'',o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()];
   if(bones.has(o.name)&&JSON.stringify(bones.get(o.name))!==JSON.stringify(entry))throw Error('Conflicting bind transforms '+file+' '+o.name);
   bones.set(o.name,entry);
 });
 const clip=scene.animations[0];
 const tracks=AnimationClip.toJSON(clip).tracks;
 console.log(file,bones.size,createHash('sha256').update(JSON.stringify(tracks)).digest('hex').slice(0,12),[...bones.keys()].slice(0,4));
 pack[file]={bones:Object.fromEntries(bones),duration:clip.duration,tracks};
}
writeFileSync(dir+'motion.json',JSON.stringify(pack,(_,v)=>typeof v==='number'?+v.toFixed(7):v));
