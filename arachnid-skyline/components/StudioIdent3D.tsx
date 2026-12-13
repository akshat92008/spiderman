'use client';
import {useEffect,useRef} from 'react';
import type * as Three from 'three';
export const STUDIO_DURATION=5600;
const LOGO='/images/fzed-studios-logo.svg';
const ease=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
export default function StudioIdent3D({onReady,onError}:{onReady:()=>void;onError:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const el=canvas.current;if(!el)return;
  let disposed=false,frame=0,renderer:Three.WebGLRenderer|undefined,observer:ResizeObserver|undefined;
  const geometries:Three.BufferGeometry[]=[],materials:Three.Material[]=[];
  const controller=new AbortController();
  const lost=(event:Event)=>{event.preventDefault();if(!disposed)onError();};
  el.addEventListener('webglcontextlost',lost);
  void (async()=>{
   try{
    const [T,{SVGLoader},response]=await Promise.all([import('three'),import('three/addons/loaders/SVGLoader.js'),fetch(LOGO,{signal:controller.signal})]);
    if(!response.ok)throw Error('Studio logo unavailable');
    const svg=await response.text();if(disposed)return;
    const logo=new SVGLoader().parse(svg);
    renderer=new T.WebGLRenderer({canvas:el,alpha:true,antialias:true,powerPreference:'low-power'});
    renderer.setClearColor(0x000000,0);renderer.outputColorSpace=T.SRGBColorSpace;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,80);
    const group=new T.Group();scene.add(group);
    const whiteFace=new T.MeshPhongMaterial({color:0xe9ebef,specular:0xffffff,shininess:76});
    const whiteEdge=new T.MeshPhongMaterial({color:0x606771,specular:0xf0f4ff,shininess:95});
    const redFace=new T.MeshPhongMaterial({color:0xc91a29,specular:0xffa4a9,shininess:68,emissive:0x180104});
    const redEdge=new T.MeshPhongMaterial({color:0x711421,specular:0xff6879,shininess:82});
    materials.push(whiteFace,whiteEdge,redFace,redEdge);
    for(const path of logo.paths){
     const red=path.color.r>path.color.g*1.5;
     for(const shape of SVGLoader.createShapes(path)){
      const geometry=new T.ExtrudeGeometry(shape,{depth:7,bevelEnabled:true,bevelThickness:1.25,bevelSize:.85,bevelSegments:2,steps:1,curveSegments:4});
      geometries.push(geometry);geometry.translate(-453,-150,-3.5);
      const mesh=new T.Mesh(geometry,red?[redFace,redEdge]:[whiteFace,whiteEdge]);
      mesh.scale.set(.01,-.01,.01);group.add(mesh);
     }
    }
    if(group.children.length<5)throw Error('Studio logo geometry incomplete');
    const ambient=new T.AmbientLight(0xcbd5e5,.68);scene.add(ambient);
    const key=new T.DirectionalLight(0xffffff,1.15);key.position.set(-4,5,7);scene.add(key);
    const fill=new T.DirectionalLight(0xadbcd6,.34);fill.position.set(4,-2,4);scene.add(fill);
    const sweep=new T.PointLight(0xe6efff,16,20,2);scene.add(sweep);
    let distance=15;
    const fit=()=>{
      if(disposed||!renderer)return;
      const w=Math.max(1,el.clientWidth),h=Math.max(1,el.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25,1280/w,720/h));
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
      const tan=Math.tan(T.MathUtils.degToRad(camera.fov/2));
      distance=Math.max(4.53/(tan*camera.aspect),1.50/tan)*1.16;
    };
    observer=new ResizeObserver(fit);observer.observe(el);fit();
    camera.position.set(0,0,distance);camera.lookAt(0,0,0);renderer.compile(scene,camera);
    const start=performance.now();let rendered=0;
    const draw=(now:number)=>{
      if(disposed||!renderer)return;
      try{
       const sec=Math.min(STUDIO_DURATION/1000,(now-start)/1000),p=ease(sec/3.8),angle=-.30*(1-p);
       const d=distance*(.82+.18*p);
       camera.position.set(Math.sin(angle)*d,.58*(1-p),Math.cos(angle)*d);
       camera.lookAt(-.58*(1-p),.10*(1-p),0);
       const reveal=ease(sec/.9);key.intensity=.38+reveal*.77;ambient.intensity=.25+reveal*.43;
       const sweepP=ease((sec-.48)/2.75);sweep.position.set(-8+16*sweepP,2.2,3.2);sweep.intensity=16*Math.sin(Math.PI*sweepP);
       renderer.render(scene,camera);rendered++;
       if(rendered===1||rendered%8===0){el.dataset.frames=String(rendered);el.dataset.cameraX=camera.position.x.toFixed(3);}
       if(rendered===1){el.dataset.logoMeshes=String(group.children.length);onReady();}
       if(sec<STUDIO_DURATION/1000)frame=requestAnimationFrame(draw);
      }catch{if(!disposed)onError();}
    };
    frame=requestAnimationFrame(draw);
   }catch{if(!disposed)onError();}
  })();
  return()=>{disposed=true;controller.abort();cancelAnimationFrame(frame);observer?.disconnect();el.removeEventListener('webglcontextlost',lost);for(const g of geometries)g.dispose();for(const m of materials)m.dispose();renderer?.dispose();renderer?.forceContextLoss();};
 },[onReady,onError]);
 return <canvas ref={canvas} aria-label="FZED Studios extruded logo" data-testid="studio-3d" data-logo-source={LOGO} className="block w-full h-full"/>;
}
