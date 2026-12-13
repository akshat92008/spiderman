'use client';
import {useCallback,useEffect,useState} from 'react';
import StudioIdent3D,{STUDIO_DURATION} from './StudioIdent3D';
export const FAN_NOTICE='Spider-Man: Sinister Rising is an unofficial, non-commercial fan project created by FZED Studios. It is not affiliated with, endorsed by, or sponsored by Marvel, Disney, Sony, Insomniac Games, or other rights holders. Spider-Man and related characters, names, trademarks and intellectual property belong to their respective owners. Third-party assets remain the property of their respective creators and rights holders. This project does not claim ownership of those properties or grant permission to redistribute them.';
const LOGO='/images/fzed-studios-logo.svg';
function loadLogo(){return new Promise<boolean>(resolve=>{const i=new Image();i.onload=()=>resolve(true);i.onerror=()=>resolve(false);i.src=LOGO;});}
export function FanNotice({onContinue}:{onContinue:()=>void}){
 // Preload the small static logo while the notice is being read.
 useEffect(()=>{void loadLogo();},[]);
 return <div className="fixed inset-0 z-[200] bg-[#080b10] text-slate-200 flex items-center justify-center p-6 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="fan-notice-heading" data-testid="fan-disclaimer">
  <div className="max-w-xl w-full text-center space-y-5">
   <p className="text-xs tracking-[.35em] uppercase text-slate-400">FZED Studios · Fan project</p>
   <div className="mx-auto w-10 h-px bg-red-500"/>
   <h1 id="fan-notice-heading" className="font-display text-2xl sm:text-3xl font-bold text-white">Important notice</h1>
   <p className="text-sm sm:text-base leading-relaxed text-slate-300">{FAN_NOTICE}</p>
   <button type="button" autoFocus onClick={onContinue} data-testid="fan-disclaimer-continue" className="px-8 py-3 bg-slate-100 text-slate-950 font-semibold hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Continue</button>
  </div>
 </div>;
}
export function StudioIntro({onComplete}:{onComplete:()=>void}){
 const [mode,setMode]=useState<'loading'|'3d'|'fallback'>('loading');
 const ready=useCallback(()=>setMode(m=>m==='loading'?'3d':m),[]);
 const failed=useCallback(()=>setMode('fallback'),[]);
 useEffect(()=>{
  const timeout=window.setTimeout(()=>setMode(m=>m==='loading'?'fallback':m),2500);
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{clearTimeout(timeout);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 useEffect(()=>{if(mode==='loading')return;const timer=window.setTimeout(onComplete,mode==='3d'?STUDIO_DURATION:4200);return()=>clearTimeout(timer);},[mode,onComplete]);
 return <div className="fixed inset-0 z-[200] bg-[#050608] overflow-hidden flex items-center justify-center" data-testid="studio-intro" data-intro-mode={mode} aria-label="FZED Studios introduction">
  <div aria-hidden="true" className="studio-atmosphere absolute inset-0 pointer-events-none"/>
  <div className={'studio-content relative w-[min(86vw,820px)] '+(mode==='3d'?'studio-live':mode==='fallback'?'studio-safe':'')}>
   <div className="relative aspect-[16/7]">
    {mode!=='fallback'&&<div className={'absolute inset-0 '+(mode==='3d'?'opacity-100':'opacity-0')}><StudioIdent3D onReady={ready} onError={failed}/></div>}
    {mode==='fallback'&&<div className="absolute inset-0 flex items-center justify-center"><img src={LOGO} alt="FZED Studios" width={906} height={300} className="w-[84%] h-auto" data-testid="original-fzed-logo" draggable={false}/></div>}
   </div>
   {mode!=='loading'&&<p className="studio-caption text-center mt-1 text-[10px] sm:text-[11px] tracking-[.45em] pl-[.45em] uppercase font-medium text-[#a0a5ae]">Presents</p>}
  </div>
  <button type="button" onClick={onComplete} className="absolute bottom-6 right-6 px-3 py-2 text-[11px] text-neutral-500 hover:text-white focus-visible:outline-white transition-colors">Skip intro</button>
  <style jsx>{`
   .studio-atmosphere{background:radial-gradient(ellipse at 50% 42%,#15191f 0%,#090b0e 31%,transparent 68%)}
   .studio-live{animation:studio-live 5.6s linear both}
   .studio-safe{animation:studio-safe 4.2s ease both}
   .studio-caption{animation:caption-in 1.1s 2.3s ease both}
   .studio-safe .studio-caption{animation-delay:.8s}
   @keyframes studio-live{0%{opacity:0}8%,83%{opacity:1}100%{opacity:0}}
   @keyframes studio-safe{0%{opacity:0}25%,81%{opacity:1}100%{opacity:0}}
   @keyframes caption-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
   @media(prefers-reduced-motion:reduce){.studio-live,.studio-safe,.studio-caption{animation:none}}
  `}</style>
 </div>;
}
export function CreditsPanel(){
 return <section data-testid="game-credits" className="space-y-5 max-w-2xl">
  <header><p className="text-xs tracking-[.25em] uppercase text-slate-400">FZED Studios</p><h2 className="text-2xl font-bold text-white mt-1">Spider-Man: Sinister Rising</h2><p className="text-sm text-slate-300 mt-1">Unofficial fan game · Development, gameplay integration and presentation</p></header>
  <div className="border-t border-slate-700 pt-4 space-y-3 text-sm">
   <h3 className="font-semibold text-white uppercase tracking-wider">Acknowledgements</h3>
   <p><strong>Characters &amp; universe</strong> — Marvel and respective rights holders. Inspired by Spider-Man and related superhero media; no official affiliation.</p>
   <p><strong>City data</strong> — <a className="underline text-sky-300" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · <a className="underline text-sky-300" href="https://github.com/alexandriax/nycroam" target="_blank" rel="noreferrer">NYC Roam</a>.</p>
   <p><strong>Animation library</strong> — Quaternius Universal Animation Library 2 (CC0 1.0); other supplied models and motions by their respective creators.</p>
   <p><strong>Impact &amp; footstep sound effects</strong> — <a className="underline text-sky-300" href="https://kenney.nl/assets/impact-sounds" target="_blank" rel="noreferrer">Kenney</a> (CC0).</p>
   <p><strong>Music, character art &amp; additional assets</strong> — Project-supplied media and their respective creators; individual attribution and redistribution permissions are not fully verified.</p>
   <p><strong>Technology</strong> — Three.js, React, Next.js and supporting open-source libraries.</p>
  </div>
  <div className="border-t border-slate-700 pt-4"><h3 className="font-semibold text-white uppercase tracking-wider text-sm mb-2">Fan project notice</h3><p className="text-xs leading-relaxed text-slate-300">{FAN_NOTICE}</p></div>
 </section>;
}
