'use client';
import type { HudSnapshot } from '@/lib/game/types';

export default function StoryCinematicOverlay({ scene, onSkip }: { scene: NonNullable<HudSnapshot['storyCinematic']>; onSkip: () => void }) {
  return <div data-testid="story-cinematic" className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between text-white select-none">
    <div className="h-[12vh] min-h-14 bg-black flex items-center justify-between px-6 md:px-12 border-b border-white/10">
      <span className="text-[10px] md:text-xs tracking-[0.22em] uppercase text-slate-300">{scene.subtitle}</span>
      <button aria-label="Skip story cinematic" onClick={onSkip} className="pointer-events-auto cursor-pointer border border-white/30 px-4 py-2 text-xs uppercase tracking-widest hover:bg-white/15">Skip · Space</button>
    </div>
    <div className="flex-1 flex items-end px-8 md:px-16 pb-12 bg-gradient-to-t from-black/60 via-transparent to-transparent">
      <div style={{ opacity: Math.min(1, scene.progress * 8) }}><div className="w-16 h-1 bg-red-600 mb-4"/><h1 className="font-display font-extrabold text-4xl md:text-7xl uppercase tracking-tight drop-shadow-lg">{scene.title}</h1></div>
    </div>
    <div className="min-h-[14vh] bg-black flex flex-col justify-center items-center px-8 text-center border-t border-white/10">
      <p className="text-xs uppercase tracking-widest text-red-400 mb-2">{scene.speaker}</p><p className="text-sm md:text-lg max-w-3xl">{scene.quote}</p>
      <div className="mt-4 h-px w-28 bg-white/20"><div className="h-px bg-red-500" style={{width: (scene.progress*100)+'%'}}/></div>
    </div>
  </div>;
}
