import * as THREE from 'three';
// Camera-local, depth-tested rain. Bounded geometry and one draw call; no postprocess.
export function createCityRain(high:boolean){
 const count=high?850:320,positions=new Float32Array(count*6),drops=new Float32Array(count*4);
 let seed=94763;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<count;i++){drops[i*4]=(rnd()-.5)*28;drops[i*4+1]=(rnd()-.5)*19;drops[i*4+2]=(rnd()-.5)*28;drops[i*4+3]=13+rnd()*9;}
 const g=new THREE.BufferGeometry(),a=new THREE.BufferAttribute(positions,3);a.setUsage(THREE.DynamicDrawUsage);g.setAttribute('position',a);
 const m=new THREE.LineBasicMaterial({color:0xb1c4d3,transparent:true,opacity:0,depthWrite:false,depthTest:true});
 const root=new THREE.LineSegments(g,m);root.frustumCulled=false;root.visible=false;root.name='bounded city rain';
 let strength=0,last=new THREE.Vector3(),initialized=false;
 const wrap=(v:number,r:number)=>((v+r)%(r*2)+r*2)%(r*2)-r;
 function update(dt:number,camera:THREE.Vector3,active:boolean){
   strength+=(Number(active)-strength)*(1-Math.exp(-dt*2.2));
   m.opacity=strength*.29;root.visible=strength>.008;
   if(!root.visible){initialized=false;return;}
   const dx=initialized?camera.x-last.x:0,dy=initialized?camera.y-last.y:0,dz=initialized?camera.z-last.z:0;
   for(let i=0;i<count;i++){const j=i*4,k=i*6,v=drops[j+3];const x=drops[j]=wrap(drops[j]+dt*3.1-dx,14),y=drops[j+1]=wrap(drops[j+1]-dt*v-dy,9.5),z=drops[j+2]=wrap(drops[j+2]+dt*1.2-dz,14);const len=.25+v*.025;positions[k]=x;positions[k+1]=y;positions[k+2]=z;positions[k+3]=x-len*.19;positions[k+4]=y+len;positions[k+5]=z-len*.08;}
   root.position.copy(camera);last.copy(camera);initialized=true;a.needsUpdate=true;
 }
 return {root,update,dispose(){g.dispose();m.dispose();}};
}
