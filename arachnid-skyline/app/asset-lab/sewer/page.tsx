'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadSewerKit, meshCount } from '@/lib/engine/modelLoader';

export default function SewerKitPage(){
  const host=useRef<HTMLDivElement>(null);
  const [status,setStatus]=useState('Loading supplied sewer modules…');
  useEffect(()=>{
    const el=host.current;if(!el)return;
    let disposed=false,frame=0,kit:THREE.Group|null=null;
    const renderer=new THREE.WebGLRenderer({antialias:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);
    const scene=new THREE.Scene();scene.background=new THREE.Color(0x242a30);
    const camera=new THREE.PerspectiveCamera(44,1,.1,400);camera.position.set(35,28,45);
    scene.add(new THREE.HemisphereLight(0xe8f2ff,0x57504b,2));
    const sun=new THREE.DirectionalLight(0xffe6c4,2.5);sun.position.set(35,45,20);scene.add(sun);
    const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
    function resize(){if(!el)return;const w=el.clientWidth||1,h=el.clientHeight||1;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    function disposeModel(g:THREE.Group){const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),tex=new Set<THREE.Texture>();g.traverse(o=>{if(o instanceof THREE.Mesh){geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){mats.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)tex.add(v);}}});geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());tex.forEach(t=>t.dispose());}
    function render(){if(disposed)return;controls.update();renderer.render(scene,camera);frame=requestAnimationFrame(render);}
    loadSewerKit(false).then(model=>{
      if(disposed){disposeModel(model);return;}kit=model;scene.add(model);
      const bounds=new THREE.Box3().setFromObject(model),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
      const dist=Math.max(size.x,size.y,size.z)*1.25;controls.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(.65,.55,.85).normalize().multiplyScalar(dist));controls.update();
      renderer.render(scene,camera);
      document.documentElement.dataset.sewerKit='ready';document.documentElement.dataset.sewerKitMeshes=String(meshCount(model));
      setStatus(meshCount(model)+' rendered mesh primitives · original modular layout');
    }).catch(error=>{if(!disposed){document.documentElement.dataset.sewerKit='error';setStatus(String(error));}});
    render();
    return ()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();if(kit)disposeModel(kit);renderer.dispose();renderer.domElement.remove();delete document.documentElement.dataset.sewerKit;delete document.documentElement.dataset.sewerKitMeshes;};
  },[]);
  return <main className="fixed inset-0 bg-slate-950 text-white"><div ref={host} className="absolute inset-0"/><div className="absolute left-5 top-5 max-w-md bg-slate-950/85 border border-slate-600 p-4"><a href="/" className="text-sm text-sky-300 underline">Back to game</a><h1 className="text-xl font-bold mt-2">Sewer environment asset lab</h1><p className="text-sm text-slate-300 mt-2">{status}</p><p className="text-xs mt-2 text-slate-400">Drag to orbit · scroll to zoom. Source modules, not an assembled playable level.</p></div></main>;
}
