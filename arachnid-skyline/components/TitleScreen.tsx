'use client';

import React, { useEffect, useState } from 'react';
import { Compass, Play, SlidersHorizontal, Info, Volume2, VolumeX } from 'lucide-react';
import type { GameMode, KeyBindings } from '@/lib/game/types';
import { formatKeyCode,loadSaveData } from '@/lib/game/storage';
import { shouldShowTouchControls, subscribeTouchControls } from '@/lib/game/mobileInput';

interface TitleScreenProps {
  bestScore: number;
  legacyMap?:boolean;
  bindings: KeyBindings;
  onStart: (mode: GameMode,resume?:boolean) => void;
  onOpenControls: () => void;
  onOpenCredits: () => void;
  musicOn: boolean;
  onToggleMusic: () => void;
}

export default function TitleScreen({
  bestScore,
  legacyMap=false,
  bindings,
  onStart,
  onOpenControls,onOpenCredits,musicOn,onToggleMusic,
}: TitleScreenProps) {
  const [checkpoint,setCheckpoint]=useState<ReturnType<typeof loadSaveData>['campaignCheckpoint']>(null);
  const [touchControls, setTouchControls] = useState(false);
  useEffect(()=>{
    setCheckpoint(loadSaveData().campaignCheckpoint);
    const refresh = () => setTouchControls(shouldShowTouchControls());
    refresh();
    return subscribeTouchControls(refresh);
  },[]);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if((e.target as HTMLElement)?.closest?.('input,select,textarea,button,[contenteditable=true]')||document.querySelector('[aria-modal="true"]'))return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart('campaign');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between overflow-y-auto p-3 sm:p-8 md:p-14">
      <div className="title-backdrop fixed inset-0 bg-black" aria-hidden="true" style={{ backgroundImage: 'url(/images/menu_background.jpg)', backgroundSize: 'cover', backgroundPosition: 'center' }} />
      {/* Subtle left-side contrast scrim so typography stays crisp over golden-hour skyline */}
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 w-[58%] max-w-[780px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8, 13, 24, 0.84) 0%, rgba(8, 13, 24, 0.56) 55%, rgba(8, 13, 24, 0) 100%)',
        }}
      />

      {/* Asymmetric Left-Third Hero Title Lockup & Menu Actions */}
      <div className="title-arrival relative z-10 my-auto max-w-md pointer-events-auto">
        {/* Bespoke Inline SVG Arachnid Crest & Display Title Emblem */}
        <div className="title-logo mb-3 sm:mb-8">
          <svg
            viewBox="0 0 420 128"
            className="w-[220px] sm:w-[400px] h-auto overflow-visible"
            role="img"
            aria-label="Spider-Man: Sinister Rising"
          >
            {/* Geometric Spider Crest */}
            <g transform="translate(34, 48)">
              <polygon
                points="0,-28 11,-8 0,24 -11,-8"
                fill="#dc2626"
                stroke="#0b101b"
                strokeWidth="3"
              />
              <polygon points="0,-16 6,-6 0,8 -6,-6" fill="#f8fafc" />
              {/* Articulated angular arachnid legs */}
              <path
                d="M-9,-10 L-24,-22 L-30,-6 M-10,-2 L-28,-6 L-33,10 M-8,6 L-24,14 L-26,28 M9,-10 L24,-22 L30,-6 M10,-2 L28,-6 L33,10 M8,6 L24,14 L26,28"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="3.2"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
            </g>

            {/* Primary Display Wordmark */}
            <text
              x="82"
              y="56"
              fill="#f8fafc"
              stroke="#090d16"
              strokeWidth="6"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '54px',
                fontWeight: 800,
                letterSpacing: '0.03em',
                paintOrder: 'stroke fill',
              }}
            >
              SPIDER-MAN
            </text>
            <rect x="84" y="68" width="298" height="3" fill="#dc2626" />
            <text
              x="84"
              y="98"
              fill="#e2e8f0"
              stroke="#090d16"
              strokeWidth="4"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '23px',
                fontWeight: 700,
                letterSpacing: '0.22em',
                paintOrder: 'stroke fill',
              }}
            >
              SINISTER RISING
            </text>
          </svg>
        </div>

        <div className="title-actions flex flex-col gap-2 sm:gap-3 max-w-[300px]">
          {!legacyMap&&checkpoint&&<button type="button" data-testid="continue-campaign" onClick={()=>onStart('campaign',true)} className="px-5 py-3 bg-slate-100 hover:bg-white text-slate-950 text-left font-semibold uppercase">Continue campaign <span className="block text-xs normal-case font-normal">Chapter {checkpoint.chapter} · {checkpoint.encounter==='doom_relay'?'Gamma network':checkpoint.encounter==='doom'?'Doctor Doom':checkpoint.index>=5?'Main encounter':`Operation ${checkpoint.index+1}`}</span></button>}
          <button
            type="button"
            data-start="true"
            onClick={() => onStart('campaign')}
            className="group flex items-center justify-between px-6 py-3.5 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-2xl font-bold tracking-wider uppercase transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
            style={{
              clipPath: 'polygon(0 0, 100% 0, 95% 100%, 0 100%)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
            }}
          >
            <span className="whitespace-nowrap">{!legacyMap&&checkpoint?'New Campaign':'Play Campaign'}</span>
            <Play className="w-5 h-5 fill-current shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onStart('freeswing')}
            className="flex items-center justify-between px-6 py-3 bg-[#11192a]/90 hover:bg-[#1a263e] text-slate-100 border border-slate-600/70 font-display text-xl font-semibold tracking-wider uppercase transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
            style={{ clipPath: 'polygon(0 0, 100% 0, 96% 100%, 0 100%)' }}
          >
            <span className="whitespace-nowrap">Free Swing &amp; Patrol</span>
            <Compass className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          </button>

          <div className="flex gap-4 text-xs text-slate-300"><a className="underline" href={legacyMap?'/?map=legacy&quality=high':'/?quality=high'}>High graphics</a><a className="underline" href={legacyMap?'/?map=legacy&quality=low':'/?quality=low'}>Performance</a></div>
          <a href={legacyMap?'/?map=manhattan':'/?map=legacy'} className="text-sm text-slate-300 underline underline-offset-4 hover:text-white">
            {legacyMap?'Return to geographic NYC':'Original Midtown campaign (fallback)'}
          </a>
          <button
            type="button"
            onClick={onOpenControls}
            className="flex items-center justify-between px-6 py-2.5 bg-[#0b101b]/85 hover:bg-[#162033] text-slate-300 hover:text-white border border-slate-700/70 font-sans text-sm font-semibold tracking-wide transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
          >
            <span className="whitespace-nowrap">Suits, Armory &amp; Controls</span>
            <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="title-utilities mt-3 flex flex-wrap gap-3 items-center text-sm text-slate-200 pointer-events-auto">
          <button type="button" data-testid="title-credits" onClick={onOpenCredits} className="flex items-center gap-2 px-3 py-2 border border-slate-600/80 bg-slate-950/75 hover:bg-slate-800"><Info className="w-4 h-4" aria-hidden="true"/>Credits</button>
          <button type="button" data-testid="title-music" onClick={onToggleMusic} aria-pressed={musicOn} className="flex items-center gap-2 px-3 py-2 border border-slate-600/80 bg-slate-950/75 hover:bg-slate-800">{musicOn?<Volume2 className="w-4 h-4"/>:<VolumeX className="w-4 h-4"/>}{musicOn?'Mute music':'Play music'}</button>
        </div>
        <p className="mt-3 text-[11px] text-slate-300">Unofficial, non-commercial fan project · Not affiliated with Marvel or Sony.</p>
        {bestScore > 0 && (
          <div className="mt-5 text-xs font-mono-tabular text-slate-300 tracking-wide hud-stroke">
            Best Score {bestScore.toLocaleString()}
          </div>
        )}
      </div>

      {/* Single Flat Borderless Control Hint Line in Bottom Safe Margin */}
      <div className="title-footer relative z-10 text-xs sm:text-sm text-slate-200/90 font-medium tracking-wide hud-stroke">
        {touchControls
          ? 'Touch Controls Ready · Left Thumbstick: Move · Drag Screen: Camera · Right Buttons: Swing, Attack, Jump, Dodge, Web & Gadgets'
          : `WASD Move · Right-Click / ${formatKeyCode(bindings.altSwing)} Web Swing · ${formatKeyCode(bindings.sprint)} Boost · Left-Click Attack · ${formatKeyCode(bindings.webAttack)} Gadget · Tab Wheel · V Suit Power · U Armory · N City Map`}
      </div>
      <style jsx>{`
        .title-backdrop{animation:menu-fade .8s ease both}
        .title-arrival{animation:menu-fade .7s .12s ease both}
        @keyframes menu-fade{from{opacity:0}to{opacity:1}}
        @media(prefers-reduced-motion:reduce){.title-arrival,.title-backdrop{animation:none}}
      `}</style>
    </div>
  );
}
