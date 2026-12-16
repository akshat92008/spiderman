'use client';

import React from 'react';
import { FastForward } from 'lucide-react';
import CharacterPortrait from './CharacterPortrait';
import type { CinematicIntroState } from '@/lib/game/types';

interface BossIntroOverlayProps {
  intro: CinematicIntroState;
  onSkip: () => void;
}

const ACCENT_STYLES = {
  emerald: {
    bar: '#10b981',
    glow: 'rgba(16, 185, 129, 0.55)',
    text: 'text-emerald-300',
    badgeBg: 'bg-emerald-950/90 border-emerald-500/70 text-emerald-200',
    slash: 'linear-gradient(112deg, rgba(6,78,59,0.92) 0%, rgba(16,185,129,0.88) 48%, rgba(6,78,59,0) 100%)',
  },
  amber: {
    bar: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.55)',
    text: 'text-amber-300',
    badgeBg: 'bg-amber-950/90 border-amber-500/70 text-amber-200',
    slash: 'linear-gradient(112deg, rgba(120,53,15,0.92) 0%, rgba(245,158,11,0.88) 48%, rgba(120,53,15,0) 100%)',
  },
  violet: {
    bar: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.65)',
    text: 'text-purple-300',
    badgeBg: 'bg-purple-950/90 border-purple-500/70 text-purple-200',
    slash: 'linear-gradient(112deg, rgba(59,7,100,0.94) 0%, rgba(168,85,247,0.88) 52%, rgba(59,7,100,0) 100%)',
  },
  doom: {
    bar: '#10b981',
    glow: 'rgba(16, 185, 129, 0.72)',
    text: 'text-emerald-300',
    badgeBg: 'bg-emerald-950/95 border-amber-400/80 text-amber-200',
    slash: 'linear-gradient(112deg, rgba(2,44,34,0.96) 0%, rgba(16,185,129,0.9) 46%, rgba(217,119,6,0.55) 78%, rgba(2,44,34,0) 100%)',
  },
  lime: {
    bar: '#84cc16',
    glow: 'rgba(132, 204, 22, 0.72)',
    text: 'text-lime-300',
    badgeBg: 'bg-lime-950/95 border-lime-400/80 text-lime-200',
    slash: 'linear-gradient(112deg, rgba(26,46,5,0.96) 0%, rgba(132,204,22,0.88) 48%, rgba(250,204,21,0.45) 80%, rgba(26,46,5,0) 100%)',
  },
} as const;

export default function BossIntroOverlay({ intro, onSkip }: BossIntroOverlayProps) {
  const style = ACCENT_STYLES[intro.accent];
  const showCard = intro.progress >= 0.26 && intro.progress <= 0.62;
  const cardOpacity = !showCard
    ? 0
    : intro.progress < 0.3
    ? (intro.progress - 0.26) / 0.04
    : intro.progress > 0.54
    ? (0.62 - intro.progress) / 0.08
    : 1;

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none select-none flex flex-col justify-between"
      aria-live="assertive"
    >
      {/* Top 2.35:1 Cinema Widescreen Letterbox Bar */}
      <div className="w-full h-[8vh] min-h-[36px] bg-black border-b border-white/10 flex items-center justify-between px-6 md:px-10">
        <div className="flex items-center gap-3">
          <span
            className="w-2.5 h-2.5 inline-block animate-pulse"
            style={{ backgroundColor: style.bar }}
          />
          <span className="font-mono-tabular text-[11px] font-bold tracking-[0.26em] uppercase text-slate-300">
            BOSS ENCOUNTER · {intro.subtitle}
          </span>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 border border-slate-600/80 text-slate-200 hover:text-white text-[11px] font-mono-tabular font-bold tracking-widest uppercase transition-colors cursor-pointer"
        >
          <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Skip</span>
        </button>
      </div>

      {/* PlayStation-Style Diagonal Villain Slash Title Card */}
      <div
        className="relative flex-1 flex items-end justify-start px-8 md:px-16 pb-10 transition-opacity duration-200"
        style={{ opacity: cardOpacity }}
      >
        <div className="relative max-w-xl">
          {/* Diagonal glowing slash ribbon behind villain name */}
          <div
            aria-hidden="true"
            className="absolute -inset-x-8 -inset-y-3 -skew-x-12"
            style={{
              background: style.slash,
            }}
          />

          <div className="relative z-10">
            <div
              className={`inline-block px-2.5 py-0.5 mb-2 border text-[11px] font-mono-tabular font-bold tracking-[0.24em] uppercase ${style.badgeBg}`}
            >
              {intro.alias}
            </div>
            <h1
              className="font-display text-3xl md:text-5xl font-bold tracking-tight uppercase text-white leading-none"
              style={{
                textShadow: `0 6px 24px rgba(0,0,0,0.85), 0 0 28px ${style.glow}`,
              }}
            >
              {intro.title}
            </h1>
            <div className="mt-2 h-1 w-48" style={{ backgroundColor: style.bar }} />
          </div>
        </div>
      </div>

      {/* Bottom 2.35:1 Cinema Widescreen Letterbox Bar with Villain Voice Subtitle */}
      <div className="w-full min-h-[10vh] bg-black border-t border-white/10 flex items-center justify-center px-3 sm:px-6 py-2 gap-3">
        {intro.dialogue&&<>
          <CharacterPortrait portrait={intro.dialogue.portrait} size={44} />
          <p className="font-sans text-xs md:text-base font-medium text-slate-100 max-w-3xl leading-snug">
            <span className={`font-display font-bold uppercase tracking-wider mr-2 ${intro.dialogue.portrait===intro.kind?style.text:'text-sky-200'}`}>
              {intro.dialogue.speaker}:
            </span>
            {intro.dialogue.text}
          </p>
        </>}
      </div>
    </div>
  );
}
