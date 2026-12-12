'use client';

import React from 'react';
import { Home, Play } from 'lucide-react';
import type { RunSummary } from '@/lib/game/types';

interface EndModalProps {
  summary: RunSummary;
  onPlayAgain: () => void;
  onTitle: () => void;
  onPatrol: () => void;
}

export default function EndModal({ summary, onPlayAgain, onTitle,onPatrol }: EndModalProps) {
  const isVictory = summary.outcome === 'victory';
  const mins = Math.floor(summary.clearTimeSec / 60);
  const secs = String(summary.clearTimeSec % 60).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070b14]/86"
      role="dialog"
      aria-modal="true"
      aria-label={isVictory ? 'Mission Victory' : 'Defeated'}
    >
      <div className="w-full max-w-md bg-[#0e1525] border border-slate-700 text-slate-100 shadow-2xl">
        <div
          className={`px-6 py-5 border-b ${
            isVictory ? 'border-amber-500/40 bg-[#1a1508]' : 'border-red-600/40 bg-[#1d0b0e]'
          }`}
        >
          <div
            className={`text-xs font-semibold tracking-widest uppercase ${
              isVictory ? 'text-amber-300' : 'text-red-300'
            }`}
          >
            {isVictory
              ? 'Sinister Rising · Manhattan Secured'
              : `Hero Down · Chapter 0${summary.chapterReached ?? 1}`}
          </div>
          <h2 className="font-display text-4xl font-extrabold tracking-wider uppercase text-white mt-0.5">
            {isVictory ? 'Victory' : 'Game Over'}
          </h2>
        </div>

        <div className="p-6">
          {isVictory&&<div data-testid="campaign-epilogue" className="mb-5 border-l-2 border-amber-500 pl-3">
            <p className="text-[10px] uppercase tracking-widest text-amber-300">Epilogue · One more night</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">Doom's control network has fallen. Banner is free, and the city's emergency teams are bringing the streets back to life.</p>
            <p className="mt-2 text-xs italic text-slate-400">Peter: “Manhattan gets to breathe again. Tomorrow, we start rebuilding.”</p>
          </div>}
          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="p-3 bg-slate-900 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Score</div>
              <div className="font-display text-2xl font-bold text-white font-mono-tabular">
                {summary.score.toLocaleString()}
              </div>
              <div className="text-[10px] font-mono-tabular text-sky-400">
                +{(summary.xpEarned ?? 0).toLocaleString()} XP
              </div>
            </div>

            <div className="p-3 bg-slate-900 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {isVictory ? 'Clear Time' : 'Boss HP Left'}
              </div>
              <div className="font-display text-2xl font-bold text-white font-mono-tabular">
                {isVictory ? `${mins}:${secs}` : `${summary.bossHpPercentRemaining}%`}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-400">
                Top {summary.topSpeedMph} MPH
              </div>
            </div>

            <div className="p-3 bg-slate-900 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Max Combo</div>
              <div className="font-display text-2xl font-bold text-amber-400 font-mono-tabular">
                {summary.maxCombo}x
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-400">
                {summary.civiliansSaved} Saved
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {isVictory&&<button type="button" data-testid="post-campaign-patrol" onClick={onPatrol} className="flex items-center justify-between px-6 py-3 bg-sky-800 hover:bg-sky-700 text-white font-display text-lg font-bold uppercase"><span>Continue patrolling</span><Play className="w-5 h-5"/></button>}
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex items-center justify-between px-6 py-3 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-xl font-bold tracking-wider uppercase cursor-pointer"
            >
              <span>{isVictory ? 'Play Again' : 'Try Again'}</span>
              <Play className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTitle}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-semibold cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Return to Title</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
