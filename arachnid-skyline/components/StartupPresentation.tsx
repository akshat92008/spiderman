'use client';
import {useEffect,useState} from 'react';
export const FAN_NOTICE='Spider-Man: Sinister Rising is an unofficial, non-commercial fan project created by FZED Studios. It is not affiliated with, endorsed by, or sponsored by Marvel, Disney, Sony, Insomniac Games, or other rights holders. Spider-Man and related characters, names, trademarks and intellectual property belong to their respective owners. Third-party assets remain the property of their respective creators and rights holders. This project does not claim ownership of those properties or grant permission to redistribute them.';
const LOGO='/images/fzed-studios-logo.svg';
const PARTS=['f','z','e','d','accent','signature','rules'];
const src=(key:string)=>'/images/studio-intro/'+key+'.svg';
function loadLogo(){return Promise.all([LOGO,...PARTS.map(src)].map(url=>new Promise<boolean>(resolve=>{const i=new Image();i.onload=()=>resolve(true);i.onerror=()=>resolve(false);i.src=url;}))).then(r=>r.every(Boolean));}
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
 const [mode,setMode]=useState<'loading'|'assembled'|'simple'>('loading');
 useEffect(()=>{
  let live=true;
  const fallback=window.setTimeout(()=>{if(live)setMode(m=>m==='loading'?'simple':m);},900);
  void loadLogo().then(ok=>{if(live)setMode(m=>m==='loading'?(ok?'assembled':'simple'):m);});
  const skip=(e:KeyboardEvent)=>{if(['Escape','Enter','Space'].includes(e.code)){e.preventDefault();onComplete();}};
  window.addEventListener('keydown',skip);
  return()=>{live=false;clearTimeout(fallback);window.removeEventListener('keydown',skip);};
 },[onComplete]);
 useEffect(()=>{if(mode==='loading')return;const t=window.setTimeout(onComplete,6200);return()=>clearTimeout(t);},[mode,onComplete]);
 return <div className="fixed inset-0 z-[200] bg-[#030406] overflow-hidden flex items-center justify-center" data-testid="studio-intro" data-intro-mode={mode} aria-label="FZED Studios introduction">
  {mode!=='loading'&&<>
   <div aria-hidden="true" className="fz-glow absolute w-[min(90vw,850px)] h-[min(46vh,310px)] pointer-events-none"/>
   <div aria-hidden="true" className="fz-flare absolute h-px w-[min(88vw,780px)] pointer-events-none"/>
   <div className="fz-stage relative w-[min(80vw,740px)] text-white">
    <div className="relative aspect-[906/300] w-full">
     <img src={LOGO} alt="FZED Studios" width={906} height={300} className={'fz-final absolute inset-0 w-full h-full '+(mode==='simple'?'fz-simple':'')} data-testid="original-fzed-logo" decoding="async"/>
     {mode==='assembled'&&<div aria-hidden="true" className="fz-parts absolute inset-0 pointer-events-none">
      {PARTS.map(key=><img key={key} src={src(key)} alt="" draggable={false} className={'fz-part fz-'+key+' absolute inset-0 w-full h-full'} width={906} height={300}/>)}
     </div>}
    </div>
    <div className="fz-caption mt-9 sm:mt-12 flex items-center justify-center gap-4">
     <span className="fz-rule h-px w-8 sm:w-12 bg-red-600"/>
     <p className="text-[10px] sm:text-xs uppercase tracking-[.55em] text-slate-300 pl-[.55em]">Presents</p>
     <span className="fz-rule h-px w-8 sm:w-12 bg-red-600"/>
    </div>
   </div>
  </>}
  <button type="button" onClick={onComplete} className="absolute bottom-6 right-6 px-4 py-2 text-xs text-slate-400 hover:text-white border border-slate-800 rounded focus-visible:outline-white">Skip intro</button>
  <style jsx>{`
   .fz-glow{background:radial-gradient(ellipse,rgba(137,23,38,.23),rgba(26,32,44,.16) 42%,transparent 72%);animation:glow 6.2s ease both}
   .fz-flare{background:linear-gradient(90deg,transparent,#9b2331,#e2d9de,#9b2331,transparent);animation:flare 1.25s .15s ease both}
   .fz-stage{will-change:transform,opacity;animation:stage 6.2s ease both}
   .fz-part{animation:letter .85s cubic-bezier(.17,.84,.27,1) both;will-change:transform,opacity}
   .fz-f{animation-delay:.55s;--dy:13px;--dx:-18px}
   .fz-z{animation-delay:.72s;--dy:13px;--dx:-8px}
   .fz-e{animation-delay:.89s;--dy:13px;--dx:8px}
   .fz-d{animation-delay:1.06s;--dy:13px;--dx:18px}
   .fz-accent{animation:letter .72s 1.75s ease both;--dy:12px;--dx:-30px}
   .fz-signature{animation:letter .75s 2.05s ease both;--dy:6px}
   .fz-rules{animation:letter .65s 2.05s ease both}
   .fz-parts{animation:parts .01s 2.85s both}
   .fz-final{animation:final .01s 2.85s both}
   .fz-final.fz-simple{animation:letter 1s .35s both;--dy:6px}
   .fz-caption{animation:letter .65s 3.02s ease both;--dy:5px}
   .fz-rule{transform-origin:center;animation:rule .65s 3.15s ease both}
   @keyframes letter{from{opacity:0;transform:translate3d(var(--dx,0px),var(--dy,0px),0)}to{opacity:1;transform:translate3d(0,0,0)}}
   @keyframes parts{from{opacity:1}to{opacity:0;visibility:hidden}}
   @keyframes final{from{opacity:0}to{opacity:1}}
   @keyframes glow{0%,100%{opacity:0;transform:scale(.8)}36%,78%{opacity:1;transform:scale(1)}}
   @keyframes flare{0%{opacity:0;transform:scaleX(.05)}35%{opacity:.7;transform:scaleX(1)}100%{opacity:0;transform:scaleX(1.15)}}
   @keyframes stage{0%{opacity:0;transform:scale(.96)}9%{opacity:1}75%{transform:scale(1)}84%{opacity:1}100%{opacity:0;transform:scale(1.012)}}
   @keyframes rule{from{transform:scaleX(0)}to{transform:scaleX(1)}}
   @media(prefers-reduced-motion:reduce){.fz-parts,.fz-flare{display:none}.fz-stage,.fz-final,.fz-caption,.fz-rule,.fz-glow{animation:none!important;opacity:1;transform:none;will-change:auto}}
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
