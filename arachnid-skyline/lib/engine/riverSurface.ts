import * as THREE from 'three';
// Periodic derivatives of two directional wave sets. A small shared texture
// provides surface normals without a reflection render target or extra pass.
export function createRiverNormal(){
  const size=128,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size*Math.PI*2,v=y/size*Math.PI*2;
    const dx=.24*Math.cos(u*3+v*2)+.12*Math.cos(u*8-v*3)+.07*Math.cos(u*13+v*7);
    const dy=.16*Math.cos(u*3+v*2)-.05*Math.cos(u*8-v*3)+.10*Math.cos(u*13+v*7);
    const n=1/Math.hypot(dx,dy,1),i=(y*size+x)*4;
    data[i]=Math.round((-dx*n*.5+.5)*255);data[i+1]=Math.round((-dy*n*.5+.5)*255);data[i+2]=Math.round((n*.5+.5)*255);data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(1600,1600);
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}
