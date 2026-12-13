'use client';
import {useEffect} from 'react';
export const FAN_NOTICE='Spider-Man: Sinister Rising is an unofficial, non-commercial fan project created by FZ Studios. It is not affiliated with, endorsed by, or sponsored by Marvel, Disney, Sony, Insomniac Games, or other rights holders. Spider-Man and related characters, names, trademarks and intellectual property belong to their respective owners. Third-party assets remain the property of their respective creators and rights holders. This project does not claim ownership of those properties or grant permission to redistribute them.';
export function FanNotice({onContinue}:{onContinue:()=>void}){
 return <div className="fixed inset-0 z-[200] bg-[#080b10] text-slate-200 flex items-center justify-center p-6 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="fan-notice-heading" data-testid="fan-disclaimer">
  <div className="max-w-xl w-full text-center space-y-5">
   <p className="text-xs tracking-[.35em] uppercase text-slate-400">FZ Studios · Fan project</p>
   <div className="mx-auto w-10 h-px bg-red-500"/>
   <h1 id="fan-notice-heading" className="font-display text-2xl sm:text-3xl font-bold text-white">Important notice</h1>
   <p className="text-sm sm:text-base leading-relaxed text-slate-300">{FAN_NOTICE}</p>
   <button type="button" autoFocus onClick={onContinue} data-testid="fan-disclaimer-continue" className="px-8 py-3 bg-slate-100 text-slate-950 font-semibold hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Continue</button>
  </div>
 </div>;
}
export function StudioIntro({onComplete}:{onComplete:()=>void}){
 useEffect(()=>{
  const timer=window.setTimeout(onComplete,4200);
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{window.clearTimeout(timer);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 return <div className="fixed inset-0 z-[200] bg-[#050609] overflow-hidden flex items-center justify-center" data-testid="studio-intro" aria-label="FZ Studios introduction">
  <div aria-hidden="true" className="fz-halo absolute inset-0" style={{background:'radial-gradient(ellipse at center, #242936 0%, #080a10 46%, #050609 78%)'}}/>
  <div className="fz-lockup relative w-[min(72vw,440px)] flex flex-col items-center text-white">
   <svg viewBox="0 0 320 150" role="img" aria-label="FZ Studios" className="w-full h-auto">
    <defs><linearGradient id="fz-metal" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ffffff"/><stop offset=".55" stopColor="#e3e6ed"/><stop offset="1" stopColor="#98a3b3"/></linearGradient></defs>
    <g fill="url(#fz-metal)" transform="translate(42 11)">
     <path className="fz-letter" d="M0 0h112l-16 23H29v24h58L71 70H29v48H0z"/>
     <path className="fz-letter fz-second" d="M128 0h112v24l-76 71h76v23H121V95l77-72h-70z"/>
    </g>
    <path className="fz-rule" d="M42 143h236" stroke="#ce454b" strokeWidth="2.5"/>
   </svg>
   <div className="fz-word text-[clamp(.75rem,2.4vw,1.4rem)] font-semibold tracking-[.65em] pl-[.65em] mt-4">STUDIOS</div>
   <p className="fz-word text-[10px] uppercase tracking-[.35em] text-slate-400 mt-5">Presents</p>
  </div>
  <button type="button" onClick={onComplete} className="absolute bottom-6 right-6 px-4 py-2 text-xs text-slate-300 border border-slate-600 rounded hover:bg-slate-800">Skip intro</button>
  <style jsx>{`
   .fz-lockup{animation:fz-lockup 4.2s ease both}
   .fz-halo{animation:fz-halo 4.2s ease both}
   .fz-letter{animation:fz-reveal 1.15s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:center}
   .fz-second{animation-delay:.15s}
   .fz-rule{stroke-dasharray:236;stroke-dashoffset:236;animation:fz-line .8s .65s ease forwards}
   .fz-word{animation:fz-text .7s 1.0s ease both}
   @keyframes fz-reveal{from{opacity:0;transform:translateY(15px)}to{opacity:1;transform:translateY(0)}}
   @keyframes fz-line{to{stroke-dashoffset:0}}
   @keyframes fz-text{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
   @keyframes fz-halo{0%,100%{opacity:0}25%,75%{opacity:1}}
   @keyframes fz-lockup{0%{opacity:0;transform:scale(.96)}12%,82%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.025)}}
   @media(prefers-reduced-motion:reduce){.fz-lockup,.fz-letter,.fz-word,.fz-halo,.fz-rule{animation:none;opacity:1;stroke-dashoffset:0}}
  `}</style>
 </div>;
}
export function CreditsPanel(){
 return <section data-testid="game-credits" className="space-y-5 max-w-2xl">
  <header><p className="text-xs tracking-[.25em] uppercase text-slate-400">FZ Studios</p><h2 className="text-2xl font-bold text-white mt-1">Spider-Man: Sinister Rising</h2><p className="text-sm text-slate-300 mt-1">Unofficial fan game · Development, gameplay integration and presentation</p></header>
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
