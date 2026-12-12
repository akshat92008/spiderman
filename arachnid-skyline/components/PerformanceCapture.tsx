'use client';
import {useEffect,useRef,useState} from 'react';
interface Sample{position?:{x:number;y:number;z:number};clearance?:number;sampleId:number;windowSeconds:number;fps:number;frameMs:number;p95FrameMs:number;worstFrameMs:number;frameCount:number;longFrames:number;renderScale:number;streamHoldFrames:number;streamHoldSimulationSeconds:number;softwareRenderer:boolean;drawCalls:number;triangles:number;geometries:number;textures:number}
export default function PerformanceCapture(){
 const [enabled,setEnabled]=useState(false),[active,setActive]=useState(false),[last,setLast]=useState<Sample|null>(null),[count,setCount]=useState(0);
 const samples=useRef<Sample[]>([]),recording=useRef(false),lastId=useRef(-1),started=useRef(0),ended=useRef(0);
 function toggle(){
  if(recording.current){recording.current=false;ended.current=Date.now();setActive(false);return;}
  samples.current=[];lastId.current=-1;
  try{lastId.current=JSON.parse(document.documentElement.dataset.skylinePerformance||'{}').sampleId??-1;}catch{}
  started.current=Date.now();ended.current=0;setCount(0);recording.current=true;setActive(true);
 }
 useEffect(()=>{
  const show=new URLSearchParams(window.location.search).get('benchmark')==='1';setEnabled(show);if(!show)return;
  const key=(event:KeyboardEvent)=>{if(event.code==='F8'&&!event.repeat){event.preventDefault();toggle();}};
  const timer=window.setInterval(()=>{
   if(!recording.current||document.hidden||document.body.dataset.state!=='playing')return;
   try{
    const s=JSON.parse(document.documentElement.dataset.skylinePerformance||'null') as Sample|null;
    if(!s||!Number.isFinite(s.fps)||s.sampleId===lastId.current)return;
    lastId.current=s.sampleId;try{s.position=JSON.parse(document.documentElement.dataset.nycPosition||'null')??undefined;s.clearance=Number(document.documentElement.dataset.nycPlayerClearance||0);}catch{}samples.current.push(s);setLast(s);setCount(samples.current.length);
    if(samples.current.length>=600){recording.current=false;ended.current=Date.now();setActive(false);}
   }catch{}
  },500);
  window.addEventListener('keydown',key);return()=>{clearInterval(timer);window.removeEventListener('keydown',key);};
 },[]);
 function download(){
  if(!samples.current.length)return;
  const s=samples.current,totalFrames=s.reduce((n,x)=>n+x.frameCount,0),totalSeconds=s.reduce((n,x)=>n+x.windowSeconds,0);
  const traveled=s.reduce((n,x,i)=>{const a=s[i-1]?.position,b=x.position;return n+(a&&b?Math.hypot(a.x-b.x,a.z-b.z):0);},0),maxClearance=Math.max(0,...s.map(x=>x.clearance??0)),meanFPS=totalFrames/Math.max(.001,totalSeconds),longFraction=s.reduce((n,x)=>n+x.longFrames,0)/Math.max(1,totalFrames),holdFraction=Math.max(0,s.at(-1)!.streamHoldFrames-s[0].streamHoldFrames)/Math.max(1,totalFrames),worstWindowP95=Math.max(...s.map(x=>x.p95FrameMs));
  const checks={hardware:!s.some(x=>x.softwareRenderer),duration:totalSeconds>=120,traversal:traveled>=500,rooftop:maxClearance>=20,meanFPS:meanFPS>=30,p95Window:worstWindowP95<=50,longFrames:longFraction<=.03,streamHolds:holdFraction<=.01};
  const report={gate:{passed:Object.values(checks).every(Boolean),checks,traveledMeters:traveled,maxClearance,worstWindowP95,longFraction,holdFraction},startedAt:new Date(started.current).toISOString(),endedAt:new Date(ended.current||Date.now()).toISOString(),userAgent:navigator.userAgent,viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},quality:document.documentElement.dataset.nycRenderQuality,softwareRenderer:s.some(x=>x.softwareRenderer),frames:totalFrames,measuredSeconds:totalSeconds,meanFPS:totalFrames/Math.max(.001,totalSeconds),worstFrameMs:Math.max(...s.map(x=>x.worstFrameMs)),longFrames:s.reduce((n,x)=>n+x.longFrames,0),streamHoldFrames:Math.max(0,s.at(-1)!.streamHoldFrames-s[0].streamHoldFrames),note:'Per-window p95, not an aggregate p95. Stream hold seconds are simulation time. Capture reflects only the measured device and session.',samples:s};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='skyline-performance-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 if(!enabled)return null;
 return <div className="fixed bottom-8 right-4 z-[110] pointer-events-auto bg-slate-950/90 border border-slate-600 px-3 py-2 text-xs text-white max-w-60" data-testid="performance-capture">
  <div className="font-bold">Hardware benchmark · F8</div>
  <div className="text-slate-300">Record ≥120 s; run, swing ≥500 m and reach a rooftop. Export for the hardware gate.</div>
  <div>{active?'Recording':'Stopped'} · {count} timing windows</div>
  {last&&<div>{last.fps.toFixed(1)} FPS · p95 {last.p95FrameMs.toFixed(1)} ms · {last.streamHoldFrames} holds</div>}
  <div className="flex gap-3 mt-2"><button className="underline" onClick={toggle}>{active?'Stop':'Start'}</button><button className="underline disabled:opacity-40" disabled={!count} onClick={download}>Export JSON</button></div>
 </div>;
}
