'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadSideBossModel,type BossModelBundle} from '@/lib/engine/modelLoader';

export default function BossAssetLab(){
 const host=useRef<HTMLDivElement>(null),bundleRef=useRef<BossModelBundle|null>(null);
 const [kind,setKind]=useState<'shocker'|'lizard'>('shocker');
 const [status,setStatus]=useState('Loading original character assets…');
 const [clips,setClips]=useState<string[]>([]);
 const [active,setActive]=useState('');
 useEffect(()=>{
  const el=host.current;if(!el)return;
  const selected=new URLSearchParams(location.search).get('boss')==='lizard'?'lizard':'shocker';setKind(selected);
  let disposed=false,frame=0,rendered=0;
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  el.appendChild(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x20252d);
  scene.add(new THREE.HemisphereLight(0xe6efff,0x5b5349,2.2));
  const key=new THREE.DirectionalLight(0xffe4c4,2.8);key.position.set(4,6,5);scene.add(key);
  const fill=new THREE.DirectionalLight(0xb6d5ff,1.5);fill.position.set(-4,3,-3);scene.add(fill);
  const floor=new THREE.Mesh(new THREE.CircleGeometry(5,64),new THREE.MeshStandardMaterial({color:0x414950,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-.03;scene.add(floor);
  const camera=new THREE.PerspectiveCamera(40,1,.05,100);camera.position.set(4,2.1,6);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,1.2,0);
  const resize=()=>{const w=el.clientWidth||1,h=el.clientHeight||1;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();};
  const observer=new ResizeObserver(resize);observer.observe(el);resize();
  const data=document.documentElement.dataset;data.bossLab='loading';data.bossLabKind=selected;data.bossLabFrames='0';
  const disposeBundle=(b:BossModelBundle)=>{b.mixer?.stopAllAction();b.mixer?.uncacheRoot(b.model);const g=new Set<THREE.BufferGeometry>(),m=new Set<THREE.Material>(),t=new Set<THREE.Texture>();b.model.traverse(o=>{if(o instanceof THREE.SkinnedMesh)o.skeleton.dispose();if(o instanceof THREE.Mesh){g.add(o.geometry);for(const mat of Array.isArray(o.material)?o.material:[o.material]){m.add(mat);for(const v of Object.values(mat))if(v instanceof THREE.Texture)t.add(v);}}});g.forEach(x=>x.dispose());m.forEach(x=>x.dispose());t.forEach(x=>x.dispose());};
  let last=performance.now();
  const draw=(now:number)=>{if(disposed)return;const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;bundleRef.current?.mixer?.update(dt);controls.update();renderer.render(scene,camera);if(bundleRef.current){rendered++;if(rendered<=15)data.bossLabFrames=String(rendered);}frame=requestAnimationFrame(draw);};
  loadSideBossModel(selected,false).then(b=>{
   if(disposed){disposeBundle(b);return;}bundleRef.current=b;scene.add(b.model);
   let visible=0,pbr=0,skinned=0;
   b.model.traverse(o=>{if(!(o instanceof THREE.Mesh))return;let parent:THREE.Object3D|null=o;while(parent){if(!parent.visible)return;parent=parent.parent;}visible++;if(o instanceof THREE.SkinnedMesh&&o.geometry.getAttribute('skinWeight'))skinned++;if((Array.isArray(o.material)?o.material:[o.material]).some(m=>m instanceof THREE.MeshStandardMaterial&&m.map&&m.normalMap&&m.metalnessMap&&m.roughnessMap))pbr++;});
   if(!visible||!pbr){data.bossLab='error';setStatus('Original surface or PBR material missing');return;}
   const keys=Object.keys(b.clips);const idle=b.clips.idle?'idle':keys[0];if(idle&&b.mixer){b.mixer.clipAction(b.clips[idle]).play();setActive(idle);}
   setClips(keys);setStatus(visible+' visible meshes · '+pbr+' PBR surfaces · '+skinned+' skinned meshes · '+keys.length+' bound animation clips');
   const box=new THREE.Box3().setFromObject(b.model),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());controls.target.set(center.x,size.y*.52,center.z);camera.position.set(size.y*.95,size.y*.78,size.y*1.9);controls.update();
   data.bossLabMeshes=String(visible);data.bossLabPbr=String(pbr);data.bossLabSkinned=String(skinned);data.bossLabClips=JSON.stringify(keys);data.bossLab='ready';
  }).catch(error=>{if(!disposed){data.bossLab='error';setStatus(String(error));}});
  frame=requestAnimationFrame(draw);
  return ()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();if(bundleRef.current){disposeBundle(bundleRef.current);bundleRef.current=null;}floor.geometry.dispose();(floor.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();for(const k of Object.keys(data))if(k.startsWith('bossLab'))delete data[k];};
 },[]);
 function play(name:string){const b=bundleRef.current;if(!b?.mixer||!b.clips[name])return;b.mixer.stopAllAction();b.mixer.clipAction(b.clips[name]).reset().play();setActive(name);document.documentElement.dataset.bossLabActiveClip=name;}
 return <main className="fixed inset-0 bg-slate-950 text-white"><div ref={host} className="absolute inset-0"/><div className="absolute left-5 top-5 max-w-sm border border-slate-600 bg-slate-950/90 p-4"><a href="/" className="text-sky-300 underline text-sm">Back to game</a><h1 className="mt-2 text-xl font-bold">{kind==='shocker'?'Shocker · Quilted Vigilante':'Lizard · Verdant Tyrant'}</h1><p className="mt-2 text-sm text-slate-300" data-testid="boss-lab-status">{status}</p><div className="mt-3 flex gap-3 text-sm"><a href="?boss=shocker" className="underline">Shocker</a><a href="?boss=lizard" className="underline">Lizard</a></div><div className="mt-3 flex flex-wrap gap-2">{clips.map(c=><button key={c} data-testid={'boss-clip-'+c} onClick={()=>play(c)} className={'border px-2 py-1 text-xs '+(active===c?'border-sky-300 bg-sky-900':'border-slate-600')}>{c}</button>)}</div><p className="mt-3 text-xs text-slate-400">Original assets, no placeholder model. Drag to orbit; scroll to zoom. Animation count reports actual retargeted bindings.</p></div></main>;
}
