// Test-only isolated WebGL scene. Uses exactly the production shader and artwork loader.
import * as THREE from 'three';
import {createArtworkVfx} from '../lib/engine/artworkVfx';
import type {CombatEvent} from '../lib/game/types';
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(1);renderer.setSize(960,600);renderer.outputColorSpace=THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x182028);
const grid=new THREE.GridHelper(24,24,0x576370,0x303944);scene.add(grid);
const camera=new THREE.PerspectiveCamera(38,960/600,.1,100);camera.position.set(8,9,15);camera.lookAt(0,.8,0);camera.updateMatrixWorld();
const fx=createArtworkVfx(true,false);scene.add(fx.root);
const read=()=>{
 renderer.render(scene,camera);
 const gl=renderer.getContext(),pixels=new Uint8Array(960*600*4);gl.readPixels(0,0,960,600,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 return pixels;
};
const baseline=read();
let last=baseline;
const preview={
 emit(event:CombatEvent){
  fx.step(2,camera.quaternion);if(!fx.emit(event))throw Error('Artwork did not render');last=baseline;
 },
 advance(dt:number){
  fx.step(dt,camera.quaternion);const current=read();let changed=0,moved=0;
  for(let i=0;i<current.length;i+=4){
   const delta=Math.abs(current[i]-baseline[i])+Math.abs(current[i+1]-baseline[i+1])+Math.abs(current[i+2]-baseline[i+2]);
   if(delta>24)changed++;
   const step=Math.abs(current[i]-last[i])+Math.abs(current[i+1]-last[i+1])+Math.abs(current[i+2]-last[i+2]);if(step>24)moved++;
  }last=current;return {changed,moved};
 }
};
(window as Window&{vfxPreview?:typeof preview}).vfxPreview=preview;
