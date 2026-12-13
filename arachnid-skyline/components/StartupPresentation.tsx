'use client';
import {useEffect,useState} from 'react';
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
const STUDIO_DURATION=4400;
export function StudioIntro({onComplete}:{onComplete:()=>void}){
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let live=true;
  const timeout=window.setTimeout(()=>{if(live)setReady(true);},650);
  void loadLogo().then(()=>{if(live)setReady(true);});
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{live=false;clearTimeout(timeout);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 useEffect(()=>{
  if(!ready)return;
  const timer=window.setTimeout(onComplete,STUDIO_DURATION);
  return()=>clearTimeout(timer);
 },[ready,onComplete]);
 return <div className="fixed inset-0 z-[200] bg-[#050506] overflow-hidden flex items-center justify-center" data-testid="studio-intro" data-intro-mode="refined" aria-label="FZED Studios introduction">
  {ready&&<div className="studio-lockup relative flex flex-col items-center w-[min(75vw,600px)]">
   <div className="studio-mark w-full">
    <img src={LOGO} alt="FZED Studios" width={906} height={300} className="block w-full h-auto" data-testid="original-fzed-logo" decoding="async" draggable={false}/>
   </div>
   <div className="studio-byline mt-8 sm:mt-10 flex items-center justify-center gap-4">
    <span aria-hidden="true" className="studio-line studio-left block w-6 sm:w-10 h-px bg-[#67676c]"/>
    <p className="studio-presents text-[10px] sm:text-[11px] tracking-[.38em] pl-[.38em] uppercase text-[#c1c1c5] font-medium">Presents</p>
    <span aria-hidden="true" className="studio-line studio-right block w-6 sm:w-10 h-px bg-[#67676c]"/>
   </div>
  </div>}
  <button type="button" onClick={onComplete} className="absolute bottom-6 right-6 px-3 py-2 text-[11px] text-neutral-500 hover:text-white focus-visible:outline-white transition-colors">Skip intro</button>
  <style jsx>{`
   /* Restrained studio ident: one original logo, one reveal, one exit.
      Only opacity and transforms; no WebGL, masks, flashes or filters. */
   .studio-lockup{animation:lockup-out 4.4s linear both}
   .studio-mark{animation:mark-in 1.45s cubic-bezier(.18,.72,.24,1) both}
   .studio-presents{animation:caption-in .65s 1.22s cubic-bezier(.22,.61,.36,1) both}
   .studio-line{animation:line-in .65s 1.4s cubic-bezier(.22,.61,.36,1) both}
   .studio-left{transform-origin:right}.studio-right{transform-origin:left}
   @keyframes mark-in{0%{opacity:0;transform:translate3d(0,12px,0) scale(.97)}38%{opacity:.88}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}
   @keyframes caption-in{from{opacity:0;transform:translate3d(0,4px,0)}to{opacity:1;transform:translate3d(0,0,0)}}
   @keyframes line-in{from{opacity:0;transform:scaleX(0)}to{opacity:1;transform:scaleX(1)}}
   @keyframes lockup-out{0%,80%{opacity:1}100%{opacity:0}}
   @media(prefers-reduced-motion:reduce){.studio-lockup,.studio-mark,.studio-presents,.studio-line{animation:none;opacity:1;transform:none}}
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
