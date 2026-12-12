import * as THREE from 'three';

// Shared, deterministic surface texture rather than smooth, untextured green balls.
export function createUrbanCanopy(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  let seed=83922;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  ctx.fillStyle='#596347';ctx.fillRect(0,0,256,256);
  const colors=['#34452a','#455631','#617344','#78894d','#8b985c','#4b653a'];
  for(let i=0;i<3500;i++){
    const x=rand()*256,y=rand()*256,angle=rand()*Math.PI*2,rx=2+rand()*4,ry=1+rand()*2.5;
    ctx.fillStyle=colors[Math.floor(rand()*colors.length)];
    // Repeat-edge copies avoid seams on the shared texture.
    for(const dx of x<7?[0,256]:x>249?[0,-256]:[0])for(const dy of y<7?[0,256]:y>249?[0,-256]:[0]){
      ctx.beginPath();ctx.ellipse(x+dx,y+dy,rx,ry,angle,0,Math.PI*2);ctx.fill();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(2,2);texture.anisotropy=2;
  // Coordinate-based displacement keeps coincident vertices together and breaks the spherical silhouette.
  function shape(detail:number){
  const geometry=new THREE.IcosahedronGeometry(1,detail),pos=geometry.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const f=1+.13*Math.sin(x*8.4+y*4.7)*Math.cos(z*7.3-y*3.5)+.08*Math.cos(x*15.6+z*10.9);
    pos.setXYZ(i,x*f,y*f,z*f);
  }
  pos.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
  }
  const geometry=shape(2),farGeometry=shape(0);
  const material=new THREE.MeshStandardMaterial({map:texture,color:0xffffff,roughness:.94});
  return {geometry,farGeometry,material,texture};
}
