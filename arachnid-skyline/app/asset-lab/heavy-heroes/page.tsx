'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadHulkHeroModel,loadHulkbusterHeroModel,loadIronManArmorModel,loadDec13NativePreview,loadDec13OpponentBundle,meshCount,type BossModelBundle} from '@/lib/engine/modelLoader';

function disposeBundle(bundle:BossModelBundle){
 bundle.mixer?.stopAllAction();if(bundle.mixer)bundle.mixer.uncacheRoot(bundle.mixer.getRoot());
 const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skins=new Set<THREE.Skeleton>();
 bundle.model.traverse(o=>{
   if(!(o instanceof THREE.Mesh))return;
   geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){
     mats.add(m);for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v);
   }if(o instanceof THREE.SkinnedMesh)skins.add(o.skeleton);
 });
 skins.forEach(s=>s.dispose());geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}
type LabCharacter='hulk'|'hulkbuster'|'mark7'|'iron-spider'|'iron-man-native'|'fortnite-iron-man'|'punisher'|'abomination';
export default function HeavyHeroLab(){
 const host=useRef<HTMLDivElement>(null),bundleRef=useRef<BossModelBundle|null>(null),actionRef=useRef<THREE.AnimationAction|null>(null);
 const [hero,setHero]=useState<LabCharacter>('hulk');
 const [clips,setClips]=useState<string[]>([]),[selected,setSelected]=useState(''),[status,setStatus]=useState('Loading native model…');
 const [playing,setPlaying]=useState(true),[speed,setSpeed]=useState(1);
 const playingRef=useRef(true),speedRef=useRef(1);
 useEffect(()=>{playingRef.current=playing;},[playing]);
 useEffect(()=>{speedRef.current=speed;},[speed]);
 useEffect(()=>{
   const el=host.current;if(!el)return;
   let disposed=false,raf=0,owned:BossModelBundle|null=null;
   setClips([]);setSelected('');setStatus('Loading native model…');bundleRef.current=null;actionRef.current=null;
   const scene=new THREE.Scene();scene.background=new THREE.Color(0x202832);
   const renderer=new THREE.WebGLRenderer({antialias:true});
   renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
   renderer.toneMapping=THREE.ACESFilmicToneMapping;el.appendChild(renderer.domElement);
   const camera=new THREE.PerspectiveCamera(42,1,.05,100);
   const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,1.3,0);camera.position.set(4,2.6,5.5);
   scene.add(new THREE.HemisphereLight(0xe8f2ff,0x666055,2.4));
   const key=new THREE.DirectionalLight(0xfff0dc,3);key.position.set(4,7,5);scene.add(key);
   const rim=new THREE.DirectionalLight(0x91bbff,1.6);rim.position.set(-4,4,-5);scene.add(rim);
   const grid=new THREE.GridHelper(14,28,0x596777,0x39444d);scene.add(grid);
   const resize=()=>{const w=el.clientWidth||1,h=el.clientHeight||1;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();};
   const observer=new ResizeObserver(resize);observer.observe(el);resize();
   let last=performance.now();
   const tick=(now:number)=>{
     if(disposed)return;
     const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
     if(playingRef.current)owned?.mixer?.update(dt*speedRef.current);
     controls.update();renderer.render(scene,camera);raf=requestAnimationFrame(tick);
   };
   raf=requestAnimationFrame(tick);
   const load=hero==='hulk'?loadHulkHeroModel(false):hero==='hulkbuster'?loadHulkbusterHeroModel(false):hero==='mark7'?loadIronManArmorModel(false):hero==='punisher'||hero==='abomination'?loadDec13OpponentBundle(hero,false):loadDec13NativePreview(hero,false);
   load.then(b=>{
     if(disposed){disposeBundle(b);return;}
     owned=b;bundleRef.current=b;scene.add(b.model);
     const names=Object.keys(b.clips);setClips(names);
     const idle=names.find(n=>/@idle$|^Idle_C$|^Idle$/i.test(n))??names[0]??'';
     setSelected(idle);
     setStatus((b.model.name||hero)+' · '+meshCount(b.model)+' meshes · '+names.length+' native clips');
     const bounds=new THREE.Box3().setFromObject(b.model),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
     controls.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(.65,.35,.9).normalize().multiplyScalar(Math.max(size.x,size.y,size.z)*2.1));controls.update();
     document.documentElement.dataset.heavyHeroLab='ready';document.documentElement.dataset.heavyHeroLabClips=String(names.length);
   }).catch(e=>{if(!disposed){setStatus(String(e));document.documentElement.dataset.heavyHeroLab='error';}});
   return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();controls.dispose();if(owned)disposeBundle(owned);grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();bundleRef.current=null;actionRef.current=null;delete document.documentElement.dataset.heavyHeroLab;delete document.documentElement.dataset.heavyHeroLabClips;};
 },[hero]);
 useEffect(()=>{
   const b=bundleRef.current;if(!b?.mixer||!b.clips[selected])return;
   actionRef.current?.stop();
   const a=b.mixer.clipAction(b.clips[selected]);a.reset().setLoop(THREE.LoopRepeat,Infinity).play();actionRef.current=a;
   b.mixer.update(0);
 },[selected]);
 return <main className="fixed inset-0 bg-slate-950 text-white">
   <div ref={host} className="absolute inset-0"/>
   <div className="absolute top-4 left-4 w-[min(390px,90vw)] max-h-[85vh] overflow-auto border border-slate-600 bg-slate-950/90 p-4 space-y-3">
     <a href="/" className="text-sm text-sky-300 underline">Back to game</a>
     <h1 className="text-xl font-semibold">Heavy hero animation lab</h1>
     <p className="text-sm text-slate-300">{status}</p>
     <label className="block text-sm">Character
       <select value={hero} onChange={e=>setHero(e.target.value as LabCharacter)} className="block w-full bg-slate-800 p-2 mt-1">
         <option value="hulk">Hulk</option><option value="hulkbuster">Hulkbuster</option><option value="mark7">Iron Man Mark VII · shared rig</option><option value="iron-spider">Iron Spider · native clips</option><option value="iron-man-native">Iron Man · helmet animation source</option><option value="fortnite-iron-man">Iron Man Fortnite · native source</option><option value="punisher">Punisher</option><option value="abomination">Abomination</option>
       </select>
     </label>
     <label className="block text-sm">Native clip
       <select data-testid="heavy-clip" value={selected} onChange={e=>setSelected(e.target.value)} className="block w-full bg-slate-800 p-2 mt-1" disabled={!clips.length}>
         {!clips.length&&<option value="">No native clips</option>}{clips.map(n=><option key={n} value={n}>{n.split('@').at(-1)}</option>)}
       </select>
     </label>
     <div className="flex gap-2"><button onClick={()=>setPlaying(v=>!v)} className="border border-slate-500 px-3 py-2">{playing?'Pause':'Play'}</button><button onClick={()=>{actionRef.current?.reset().play();bundleRef.current?.mixer?.update(0);}} className="border border-slate-500 px-3 py-2">Restart</button></div>
     <label className="block text-sm">Playback speed {speed.toFixed(2)}×
       <input className="block w-full" type="range" min=".25" max="2" step=".25" value={speed} onChange={e=>setSpeed(Number(e.target.value))}/>
     </label>
     {hero==='mark7'&&<a className="block border border-sky-600 p-2 text-sm text-sky-200" href="/?autostart=1&mode=freeswing&map=manhattan&hero=hulkbuster&armor=mark7">Try Mark VII with shared Hulkbuster gameplay</a>}
     <p className="text-xs text-slate-400">Orbit with mouse, scroll to zoom. Preview all native clips, including unassigned skills. A preview is not a gameplay binding.</p>
   </div>
 </main>;
}
