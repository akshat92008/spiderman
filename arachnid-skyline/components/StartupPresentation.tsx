'use client';
import {useEffect} from 'react';
export const FAN_NOTICE='Spider-Man: Sinister Rising is an unofficial, non-commercial fan project created by FZED Studios. It is not affiliated with, endorsed by, or sponsored by Marvel, Disney, Sony, Insomniac Games, or other rights holders. Spider-Man and related characters, names, trademarks and intellectual property belong to their respective owners. Third-party assets remain the property of their respective creators and rights holders. This project does not claim ownership of those properties or grant permission to redistribute them.';
export function FanNotice({onContinue}:{onContinue:()=>void}){
 // Preload the small static logo while the notice is being read.
 useEffect(()=>{const image=new Image();image.src='/images/fzed-studios-logo.svg';},[]);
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
 useEffect(()=>{
  const timer=window.setTimeout(onComplete,5200);
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{window.clearTimeout(timer);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 return <div className="fixed inset-0 z-[200] bg-black overflow-hidden flex items-center justify-center" data-testid="studio-intro" aria-label="FZED Studios introduction">
  <div aria-hidden="true" className="fz-glow absolute w-[min(90vw,900px)] h-[min(50vh,350px)] pointer-events-none"/>
  <div className="fz-stage relative w-[min(78vw,700px)] text-white">
   <img src="/images/fzed-studios-logo.svg" alt="FZED Studios" width={906} height={300} className="w-full h-auto" data-testid="original-fzed-logo" decoding="async" />
   <div className="fz-caption mt-8 sm:mt-10 flex items-center justify-center gap-4">
    <span className="fz-rule h-px w-8 sm:w-12 bg-red-600" aria-hidden="true"/>
    <p className="text-[10px] sm:text-xs uppercase tracking-[.55em] text-slate-300 pl-[.55em]">Presents</p>
    <span className="fz-rule h-px w-8 sm:w-12 bg-red-600" aria-hidden="true"/>
   </div>
  </div>
  <button type="button" onClick={onComplete} className="absolute bottom-6 right-6 px-4 py-2 text-xs text-slate-400 hover:text-white border border-slate-800 rounded focus-visible:outline-white">Skip intro</button>
  <style jsx>{`
   /* Static SVG, black background, compositor-only opacity/transform. No
      animated vector paths, masks, blur, gradients, or full-screen effects. */
   .fz-glow{background:radial-gradient(ellipse,rgba(130,18,30,.23),rgba(28,34,47,.16) 40%,transparent 72%);animation:glow 5.2s ease both;will-change:opacity,transform}
   .fz-stage{will-change:opacity,transform;animation:stage 5.2s cubic-bezier(.22,.61,.36,1) both}
   @keyframes glow{0%,100%{opacity:0;transform:scale(.86)}35%,77%{opacity:1;transform:scale(1)}}
   .fz-caption{animation:caption .7s 1.05s cubic-bezier(.2,.8,.2,1) both}
   .fz-rule{transform-origin:center;animation:rule .65s 1.25s ease both}
   @keyframes stage{0%{opacity:0;transform:translateY(10px) scale(.94)}25%{opacity:1;transform:translateY(0) scale(.99)}81%{opacity:1;transform:translateY(0) scale(1)}100%{opacity:0;transform:translateY(0) scale(1.015)}}
   @keyframes caption{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
   @keyframes rule{from{transform:scaleX(0)}to{transform:scaleX(1)}}
   @media(prefers-reduced-motion:reduce){.fz-stage,.fz-caption,.fz-rule,.fz-glow{animation:none;opacity:1;transform:none;will-change:auto}}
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
