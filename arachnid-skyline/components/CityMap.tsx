'use client';
import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import type {CityLayout} from '@/lib/game/cityData';
import type {HudSnapshot} from '@/lib/game/types';
import type {TileIndex,TileJson} from '@/lib/game/manhattanData';
import type {LandOutline} from '@/lib/game/manhattanTerrain';
import {decodeTileBinary} from '@/lib/game/vendor/nycroam/tileBinary';
import {mapPoint,navigationBearing,type NavigationPin} from '@/lib/game/cityNavigation';
const NAMES:Record<string,string>={'one-wtc':'One World Trade Center','hearst-tower':'Hearst Tower','chrysler':'Chrysler Building','empire-state':'Empire State Building','one-bryant':'One Bryant Park','chase-hq':'270 Park Avenue','central-park-tower':'Central Park Tower','steinway-tower':'Steinway Tower','432-park':'432 Park Avenue','one-vanderbilt':'One Vanderbilt','woolworth':'Woolworth Building','municipal-building':'Municipal Building','new-york-life':'New York Life Building','met-life-tower':'Met Life Tower','top-of-the-rock':'Rockefeller Center','msg':'Madison Square Garden','edge-deck':'Edge at Hudson Yards','fifty-hudson':'50 Hudson Yards'};
type Destination=NavigationPin&{kind:'landmark'|'objective'|'crime'|'district';id:string};
type Span={file:string;offset:number;length:number};
const initialSpan=1100;
const getJSON=async<T,>(url:string,signal:AbortSignal):Promise<T>=>{const r=await fetch(url,{signal});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
export default function CityMap({hud,city,navigation,onNavigate,onClose}:{hud:HudSnapshot;city:CityLayout;navigation:NavigationPin|null;onNavigate:(p:NavigationPin|null)=>void;onClose:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),wrapper=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState({w:800,h:560}),[center,setCenter]=useState({x:hud.playerPos.x,z:hud.playerPos.z}),[span,setSpan]=useState(initialSpan);
 const [outline,setOutline]=useState<LandOutline|null>(null),[index,setIndex]=useState<TileIndex|null>(null),[landmarks,setLandmarks]=useState<Destination[]>([]);
 const [tiles,setTiles]=useState<TileJson[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[search,setSearch]=useState(''),[notice,setNotice]=useState('');
 const regionCache=useRef(new Map<string,ArrayBuffer>());
 const drag=useRef<{x:number;y:number;cx:number;cz:number;moved:boolean}|null>(null);
 const geographic=city.mapKind==='manhattan-preview';
 const bounds=city.worldBounds??{minX:-city.worldHalfSize,maxX:city.worldHalfSize,minZ:-city.worldHalfSize,maxZ:city.worldHalfSize};
 const fullSpan=Math.max(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ);
 const scale=span/Math.max(1,Math.min(size.w,size.h));
 const inside=(p:{x:number;z:number})=>p.x>=bounds.minX&&p.x<bounds.maxX&&p.z>=bounds.minZ&&p.z<bounds.maxZ;
 const destinations:Destination[]=useMemo(()=>{
   const base:Destination[]=[{...city.spawnPos,label:'Starting district',id:'spawn',kind:'district'},{...city.harborPlaza.center,label:'Harbor plaza',id:'harbor',kind:'district'},{x:(city.parkRect.minX+city.parkRect.maxX)/2,z:(city.parkRect.minZ+city.parkRect.maxZ)/2,label:'Park district',id:'park',kind:'district'}];
   if(hud.radarWaypoint)base.unshift({...hud.radarWaypoint,label:hud.sideActivity?.title??hud.mission.title,id:'objective',kind:'objective'});
   hud.radarCrimes.forEach((c,i)=>base.push({...c,label:'Active crime '+(i+1),id:'crime-'+i,kind:'crime'}));
   return [...base,...landmarks].filter(p=>p.x>=bounds.minX&&p.x<bounds.maxX&&p.z>=bounds.minZ&&p.z<bounds.maxZ);
 },[city,hud,landmarks,bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ]);
 const filtered=destinations.filter(p=>p.label.toLowerCase().includes(search.toLowerCase()));
 const target=navigation??(hud.radarWaypoint?{...hud.radarWaypoint,label:'Current objective'}:null);
 useEffect(()=>{const el=wrapper.current;if(!el)return;const ro=new ResizeObserver(()=>{const r=el.getBoundingClientRect();setSize({w:Math.max(1,r.width),h:Math.max(1,r.height)});});ro.observe(el);return()=>ro.disconnect();},[]);
 useEffect(()=>{
  if(!geographic)return;const c=new AbortController();
  void getJSON<LandOutline>('/manhattan/outline.json',c.signal).then(setOutline).catch(()=>{});
  void getJSON<TileIndex>('/manhattan/full-index.json',c.signal).catch(()=>getJSON<TileIndex>('/manhattan/index.json',c.signal)).then(v=>{if(!c.signal.aborted)setIndex(v);}).catch(()=>{if(!c.signal.aborted)setError('Street data unavailable; existing city geometry is shown.');});
  void getJSON<{fits:Record<string,{cx:number;cz:number}>}>('/manhattan/landmarks-fit.json',c.signal).then(v=>{if(!c.signal.aborted)setLandmarks(Object.entries(v.fits).map(([id,p])=>({id,label:NAMES[id]??id,x:p.cx,z:p.cz,kind:'landmark'})));}).catch(()=>{});
  return()=>c.abort();
 },[geographic]);
 const spans=useMemo(()=>{const out=new Map<string,Span>();if(index)for(const r of Object.values(index.regions))for(const [key,[offset,length]] of Object.entries(r.t))out.set(key,{file:r.f,offset,length});return out;},[index]);
 // Quantize the visible area so dragging does not refetch on every pointer event.
 const tileX=Math.floor(center.x/256),tileZ=Math.floor(center.z/256);
 const detailRadius=Math.min(4,Math.ceil(span/512*Math.max(size.w,size.h)/Math.max(1,Math.min(size.w,size.h))));
 useEffect(()=>{
  if(!geographic||!index||span>1900){setTiles([]);setLoading(false);return;}
  const ctrl=new AbortController(),keys:{key:string;dist:number}[]=[];
  for(let x=tileX-detailRadius;x<=tileX+detailRadius;x++)for(let z=tileZ-detailRadius;z<=tileZ+detailRadius;z++){const key=x+'_'+z;if(spans.has(key))keys.push({key,dist:(x-tileX)**2+(z-tileZ)**2});}
  const selected=keys.sort((a,b)=>a.dist-b.dist).slice(0,64).map(k=>spans.get(k.key)!);
  setLoading(true);setError('');
  const id=window.setTimeout(async()=>{
    const files=[...new Set(selected.map(s=>s.file))];
    let failed=0;
    for(let i=0;i<files.length;i+=4){
      if(ctrl.signal.aborted)return;
      await Promise.all(files.slice(i,i+4).map(async file=>{
        if(regionCache.current.has(file))return;
        try{const res=await fetch('/manhattan/'+file,{signal:ctrl.signal});if(!res.ok)throw Error('HTTP '+res.status);const data=await res.arrayBuffer();if(ctrl.signal.aborted)return;regionCache.current.set(file,data);}catch{failed++;}
      }));
    }
    if(ctrl.signal.aborted)return;
    const result:TileJson[]=[];
    for(const s of selected){const data=regionCache.current.get(s.file);if(!data||s.offset+s.length>data.byteLength)continue;try{result.push(decodeTileBinary(data.slice(s.offset,s.offset+s.length)));}catch{failed++;}}
    // Bound the separate map cache. Never retain the entire geographic dataset.
    for(const file of regionCache.current.keys())if(regionCache.current.size>18&&!files.includes(file))regionCache.current.delete(file);
    setTiles(result);setLoading(false);if(failed)setError('Some street tiles are unavailable.');
  },120);
  return()=>{clearTimeout(id);ctrl.abort();};
 },[geographic,index,spans,tileX,tileZ,detailRadius,span>1900]);
 useEffect(()=>{
  const node=canvas.current;if(!node)return;const dpr=Math.min(1.5,window.devicePixelRatio||1);
  node.width=Math.round(size.w*dpr);node.height=Math.round(size.h*dpr);const c=node.getContext('2d');if(!c)return;
  c.scale(dpr,dpr);const w=size.w,h=size.h;
  const x=(v:number)=>(v-center.x)/scale+w/2,z=(v:number)=>(v-center.z)/scale+h/2;
  const inView=(p:{x:number;z:number})=>x(p.x)>-30&&x(p.x)<w+30&&z(p.z)>-30&&z(p.z)<h+30;
  c.fillStyle=geographic?'#0b1622':'#15232e';c.fillRect(0,0,w,h);
  if(geographic&&outline){c.fillStyle='#202d38';c.strokeStyle='#506477';c.lineWidth=1;for(const ring of outline.rings){if(ring.length<6)continue;c.beginPath();c.moveTo(x(ring[0]),z(ring[1]));for(let i=2;i<ring.length;i+=2)c.lineTo(x(ring[i]),z(ring[i+1]));c.closePath();c.fill();c.stroke();}}
  if(!geographic){c.strokeStyle='#64748b';c.lineWidth=12/scale;for(const sx of city.avenueXs){c.beginPath();c.moveTo(x(sx),0);c.lineTo(x(sx),h);c.stroke();}for(const sz of city.streetZs){c.beginPath();c.moveTo(0,z(sz));c.lineTo(w,z(sz));c.stroke();}}
  c.fillStyle='#354755';
  if(tiles.length&&span<=1900){
   for(const t of tiles){const ox=t.x*256,oz=t.z*256;
    if(span<1300)for(const b of t.buildings??[]){c.beginPath();for(const ring of b.p){if(ring.length<6)continue;c.moveTo(x(ox+ring[0]/10),z(oz+ring[1]/10));for(let i=2;i<ring.length;i+=2)c.lineTo(x(ox+ring[i]/10),z(oz+ring[i+1]/10));c.closePath();}c.fill('evenodd');}
    for(const r of t.roads??[]){if(r.p.length<4)continue;c.strokeStyle=r.c==='primary'||r.c==='secondary'?'#748694':'#485c6e';c.lineWidth=Math.max(.7,Math.min(3,(r.w??65)/10/scale));c.beginPath();c.moveTo(x(ox+r.p[0]/10),z(oz+r.p[1]/10));for(let i=2;i<r.p.length;i+=2)c.lineTo(x(ox+r.p[i]/10),z(oz+r.p[i+1]/10));c.stroke();}
   }
  }else if(span<=1900)for(const b of city.buildings){const left=x(b.minX),top=z(b.minZ),bw=b.width/scale,bh=b.depth/scale;if(left+bw<0||left>w||top+bh<0||top>h)continue;c.fillRect(left,top,Math.max(.5,bw),Math.max(.5,bh));}
  if(target){c.strokeStyle='#38bdf8';c.lineWidth=2;c.setLineDash([6,6]);c.beginPath();c.moveTo(x(hud.playerPos.x),z(hud.playerPos.z));c.lineTo(x(target.x),z(target.z));c.stroke();c.setLineDash([]);}
  const colors={landmark:'#b4c4d5',district:'#8fb7a0',crime:'#fbbf24',objective:'#e0f2fe'};
  for(const p of destinations){if(!inView(p))continue;const px=x(p.x),py=z(p.z);c.fillStyle=colors[p.kind];c.beginPath();c.arc(px,py,p.kind==='objective'?5:3.5,0,Math.PI*2);c.fill();if(span<2200||p.kind==='objective'){c.font='11px system-ui';c.strokeStyle='#091019';c.lineWidth=3;c.strokeText(p.label,px+8,py-5);c.fillText(p.label,px+8,py-5);}}
  if(target&&inView(target)){const px=x(target.x),py=z(target.z);c.fillStyle='#38bdf8';c.beginPath();c.moveTo(px,py-9);c.lineTo(px+7,py);c.lineTo(px,py+9);c.lineTo(px-7,py);c.closePath();c.fill();}
  if(inView(hud.playerPos)){c.save();c.translate(x(hud.playerPos.x),z(hud.playerPos.z));c.rotate(-hud.playerYaw);c.fillStyle='#fff';c.strokeStyle='#ef4444';c.lineWidth=1.5;c.beginPath();c.moveTo(0,-10);c.lineTo(7,7);c.lineTo(0,3);c.lineTo(-7,7);c.closePath();c.fill();c.stroke();c.restore();}
  c.font='12px system-ui';c.fillStyle='#e2e8f0';c.fillText('N ↑',12,20);const meters=span<900?100:span<3000?250:1000;const len=meters/scale;c.fillRect(14,h-20,len,2);c.fillText(meters>=1000?'1 km':meters+' m',14,h-26);
 },[size,center,scale,span,outline,geographic,city,tiles,hud,destinations,target]);
 const zoom=(factor:number)=>setSpan(s=>Math.max(200,Math.min(fullSpan*1.3,s*factor)));
 function choose(p:NavigationPin,focus=false){
  if(!inside(p)||city.landAt&&!city.landAt(p.x,p.z)||index&&!spans.has(Math.floor(p.x/256)+'_'+Math.floor(p.z/256))){setNotice('Choose a destination on playable land.');return;}
  if('id' in p&&p.id==='objective'){onNavigate(null);setNotice('Tracking the live mission objective.');}
  else{onNavigate(p);setNotice('Waypoint set. Follow the blue aerial guide.');}
  if(focus){setCenter({x:p.x,z:p.z});setSpan(initialSpan);}
 }
 function clickMap(e:PointerEvent<HTMLCanvasElement>){
  const d=drag.current;drag.current=null;if(!d||d.moved)return;
  const r=e.currentTarget.getBoundingClientRect(),p=mapPoint(e.clientX-r.left,e.clientY-r.top,r.width,r.height,center,span);
  const nearby=destinations.map(d=>({d,dist:Math.hypot(d.x-p.x,d.z-p.z)})).sort((a,b)=>a.dist-b.dist)[0];
  choose(nearby&&nearby.dist<scale*14?nearby.d:{...p,label:'Custom waypoint'});
 }
 return <div role="dialog" aria-modal="true" aria-label="City navigation" data-testid="city-map" className="fixed inset-0 z-[100] bg-[#080d15] text-slate-100 flex flex-col">
  <header className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-700 bg-slate-950">
   <div><p className="text-[10px] uppercase tracking-[.25em] text-sky-300">FZED Studios · Navigation</p><h2 className="font-display text-xl sm:text-2xl font-bold">{geographic?'MANHATTAN':'MIDTOWN'} CITY MAP</h2></div>
   <button onClick={onClose} autoFocus className="px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded text-sm">Resume [Esc]</button>
  </header>
  <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
   <div ref={wrapper} className="relative flex-1 min-h-[42vh] overflow-hidden">
    <canvas ref={canvas} data-testid="city-map-canvas" aria-label="Interactive city map" className="absolute inset-0 w-full h-full touch-none cursor-crosshair"
     onPointerDown={e=>{if(e.button!==0)return;drag.current={x:e.clientX,y:e.clientY,cx:center.x,cz:center.z,moved:false};e.currentTarget.setPointerCapture(e.pointerId);}}
     onPointerMove={e=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(dx,dy)>5)d.moved=true;if(d.moved)setCenter({x:Math.max(bounds.minX,Math.min(bounds.maxX,d.cx-dx*scale)),z:Math.max(bounds.minZ,Math.min(bounds.maxZ,d.cz-dy*scale))});}}
     onPointerUp={clickMap} onPointerCancel={()=>{drag.current=null;}} onWheel={e=>zoom(e.deltaY>0?1.25:.8)}/>
    <div className="absolute top-3 right-3 flex flex-col gap-2">
     <button aria-label="Zoom in" onClick={()=>zoom(.65)} className="bg-slate-950/90 border border-slate-600 rounded w-10 h-10 text-xl">+</button>
     <button aria-label="Zoom out" onClick={()=>zoom(1.55)} className="bg-slate-950/90 border border-slate-600 rounded w-10 h-10 text-xl">−</button>
     <button onClick={()=>{setCenter({x:hud.playerPos.x,z:hud.playerPos.z});setSpan(initialSpan);}} className="bg-slate-950/90 border border-slate-600 rounded p-2 text-xs">Player</button>
     <button onClick={()=>{setCenter({x:(bounds.minX+bounds.maxX)/2,z:(bounds.minZ+bounds.maxZ)/2});setSpan(fullSpan*1.08);}} className="bg-slate-950/90 border border-slate-600 rounded p-2 text-xs">City</button>
    </div>
    <div className="absolute bottom-3 right-3 text-[10px] text-slate-300 bg-slate-950/85 px-2 py-1 rounded pointer-events-none">{loading?'Loading streets…':error|| (span>1900?'Zoom in for detailed streets':'Drag to pan · Click to set a pin')}</div>
   </div>
   <aside className="w-full sm:w-72 sm:max-w-[34%] border-t sm:border-t-0 sm:border-l border-slate-700 bg-[#101b28] flex flex-col min-h-0 max-h-[38vh] sm:max-h-none">
    <div className="p-3 border-b border-slate-700"><h3 className="text-sm font-bold">Destinations</h3><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search landmarks or missions" className="mt-2 w-full bg-slate-950 border border-slate-600 rounded px-3 py-2 text-sm" /></div>
    <div className="overflow-y-auto min-h-0 flex-1 p-2">
     {filtered.map(p=><button key={p.id} onClick={()=>choose(p,true)} className="w-full text-left px-3 py-2 hover:bg-slate-800 border-b border-slate-700/60 flex items-center justify-between gap-2"><span><span className="block text-xs font-semibold">{p.label}</span><span className="text-[10px] uppercase text-slate-400">{p.kind}</span></span><span className="text-[11px] text-sky-200">{(navigationBearing(hud.playerPos,hud.playerYaw,p).distance/1000).toFixed(2)} km</span></button>)}
     {!filtered.length&&<p className="p-3 text-xs text-slate-400">No matching destinations.</p>}
    </div>
    <div className="p-3 border-t border-slate-700 text-xs space-y-2">
     <div className="text-sky-200 font-semibold">{target?target.label:'No tracked destination'}</div>
     {target&&<div>{Math.round(navigationBearing(hud.playerPos,hud.playerYaw,target).distance)} m · Direct aerial guidance</div>}
     {notice&&<div role="status" className="text-slate-300">{notice}</div>}
     <button onClick={()=>{onNavigate(null);setNotice('Custom waypoint cleared.');}} className="border border-slate-600 rounded px-3 py-2 w-full">Track mission / clear custom pin</button>
    </div>
   </aside>
  </div>
  <footer className="px-4 py-2 text-[10px] text-slate-400 border-t border-slate-700">White: player · Blue: tracked destination · Amber: crime · Gray: landmark {geographic?'· © OpenStreetMap contributors · NYC Roam':''}</footer>
 </div>;
}
