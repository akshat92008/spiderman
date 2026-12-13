'use client';
import {useEffect} from 'react';
export const FAN_NOTICE='Spider-Man: Sinister Rising is an unofficial, non-commercial fan project created by FZED Studios. It is not affiliated with, endorsed by, or sponsored by Marvel, Disney, Sony, Insomniac Games, or other rights holders. Spider-Man and related characters, names, trademarks and intellectual property belong to their respective owners. Third-party assets remain the property of their respective creators and rights holders. This project does not claim ownership of those properties or grant permission to redistribute them.';
export function FanNotice({onContinue}:{onContinue:()=>void}){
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
  const timer=window.setTimeout(onComplete,6100);
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{window.clearTimeout(timer);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 return <div className="fixed inset-0 z-[200] bg-black overflow-hidden flex items-center justify-center isolate" data-testid="studio-intro" aria-label="FZED Studios introduction">
  <div aria-hidden="true" className="fz-atmosphere absolute inset-0"/>
  <div aria-hidden="true" className="fz-red-reflection absolute left-1/2 top-1/2 w-[min(85vw,780px)] h-[120px]"/>
  <div className="fz-stage relative w-[min(78vw,710px)] text-white">
   <img src="/images/fzed-studios-intro.svg" alt="FZED Studios" width={906} height={300} className="w-full h-auto" data-testid="original-fzed-logo" decoding="sync" />
   <p className="fz-presents mt-8 sm:mt-12 text-center text-[10px] sm:text-xs uppercase tracking-[.65em] text-slate-300">Presents</p>
  </div>
  <div aria-hidden="true" className="fz-vignette absolute inset-0 pointer-events-none"/>
  <button type="button" onClick={onComplete} className="fz-skip absolute bottom-6 right-6 px-4 py-2 text-xs text-slate-400 hover:text-white border border-slate-800 rounded hover:bg-slate-900 focus-visible:outline-white">Skip intro</button>
  <style jsx>{`
   .fz-atmosphere{background:radial-gradient(ellipse at 50% 47%,#141920 0%,#07090d 32%,#000 69%);animation:atmosphere 6.1s ease both}
   .fz-red-reflection{background:radial-gradient(ellipse,rgba(174,12,22,.16),transparent 65%);transform:translate(-50%,-10%);animation:reflection 6.1s ease both}
   .fz-stage{animation:stage 6.1s cubic-bezier(.22,.61,.36,1) both}
   .fz-presents{animation:presents 1.1s 2.65s cubic-bezier(.2,.8,.2,1) both}
   .fz-vignette{background:radial-gradient(ellipse at center,transparent 58%,rgba(0,0,0,.72))}
   .fz-skip{animation:skip 1s .5s ease both}
   @keyframes stage{0%{opacity:0;transform:scale(.975)}9%{opacity:1}74%{transform:scale(1)}83%{opacity:1}100%{opacity:0;transform:scale(1.018)}}
   @keyframes atmosphere{0%,100%{opacity:0}28%,76%{opacity:.95}}
   @keyframes reflection{0%,19%,100%{opacity:0}32%,75%{opacity:1}}
   @keyframes presents{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
   @keyframes skip{from{opacity:0}to{opacity:1}}
   @media(prefers-reduced-motion:reduce){.fz-stage,.fz-presents,.fz-skip,.fz-atmosphere{animation:none;opacity:1}.fz-red-reflection{display:none}}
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
