'use client';

import React, { useState } from 'react';
import {
  Bomb,
  Bot,
  Crosshair,
  Radio,
  Sparkles,
  Zap,
  X,
} from 'lucide-react';
import type { GadgetId, GadgetSlotState } from '@/lib/game/types';
import { GADGET_CATALOG, getGadgetMeta } from '@/lib/game/gadgetsAndStory';

interface GadgetWheelProps {
  activeGadget: GadgetId;
  gadgets: Record<GadgetId, GadgetSlotState>;
  onSelect: (id: GadgetId) => void;
  onClose: () => void;
}

const GADGET_ICONS: Record<GadgetId, React.ComponentType<{ className?: string }>> = {
  web_shooter: Crosshair,
  impact_web: Sparkles,
  web_bomb: Bomb,
  electric_web: Zap,
  concussive_blast: Radio,
  spider_drone: Bot,
};

export default function GadgetWheel({
  activeGadget,
  gadgets,
  onSelect,
  onClose,
}: GadgetWheelProps) {
  const [hoveredId, setHoveredId] = useState<GadgetId>(activeGadget);
  const inspected = getGadgetMeta(hoveredId);
  const inspectedSlot = gadgets[hoveredId];

  // Radial coordinates for 6 gadgets evenly distributed around 360 deg (top clockwise)
  const radiusPx = 154;

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-[#060a13]/68 select-none"
      role="dialog"
      aria-label="Spider-Gadget Wheel"
      data-testid="gadget-wheel"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-[460px] h-[460px] max-w-[94vw] max-h-[94vw] flex items-center justify-center">
        {/* Outer Tactical Ring */}
        <svg
          viewBox="0 0 460 460"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx="230"
            cy="230"
            r="192"
            fill="none"
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth="1.5"
            strokeDasharray="10 6"
          />
          <circle
            cx="230"
            cy="230"
            r="112"
            fill="rgba(11, 16, 27, 0.94)"
            stroke="rgba(56, 189, 248, 0.55)"
            strokeWidth="2"
          />
          {GADGET_CATALOG.map((g, idx) => {
            const angle = ((idx * 60 - 90) * Math.PI) / 180;
            const x1 = 230 + Math.cos(angle) * 112;
            const y1 = 230 + Math.sin(angle) * 112;
            const x2 = 230 + Math.cos(angle) * 192;
            const y2 = 230 + Math.sin(angle) * 192;
            const isSelected = g.id === activeGadget;
            return (
              <line
                key={g.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isSelected ? g.accentHex : 'rgba(148, 163, 184, 0.2)'}
                strokeWidth={isSelected ? '2.5' : '1'}
              />
            );
          })}
        </svg>

        {/* Center Readout Hub */}
        <div className="relative z-10 w-[198px] text-center px-3 pointer-events-none">
          <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-sky-400">
            SLOW-MO WHEEL · [TAB]
          </div>
          <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-white mt-0.5 leading-tight">
            {inspected.name}
          </div>
          <p className="text-[11px] leading-snug text-slate-300 mt-1.5">
            {inspected.description}
          </p>
          <div className="mt-2.5 flex items-center justify-center gap-2 font-mono-tabular text-xs font-bold">
            <span style={{ color: inspected.accentHex }}>
              CELLS {inspectedSlot.ammo}/{inspectedSlot.maxAmmo}
            </span>
            <span className="text-slate-500">|</span>
            <span className="text-slate-300">FIRE [Q]</span>
          </div>
        </div>

        {/* 6 Radial Gadget Nodes */}
        {GADGET_CATALOG.map((g, idx) => {
          const angle = ((idx * 60 - 90) * Math.PI) / 180;
          const left = `calc(50% + ${Math.round(Math.cos(angle) * radiusPx)}px)`;
          const top = `calc(50% + ${Math.round(Math.sin(angle) * radiusPx)}px)`;
          const slot = gadgets[g.id];
          const Icon = GADGET_ICONS[g.id];
          const isSelected = g.id === activeGadget;
          const isHovered = g.id === hoveredId;

          return (
            <button
              key={g.id}
              type="button"
              data-testid={`gadget-slot-${g.id}`}
              onMouseEnter={() => setHoveredId(g.id)}
              onClick={() => onSelect(g.id)}
              style={{
                left,
                top,
                borderColor: isSelected || isHovered ? g.accentHex : 'rgba(71, 85, 105, 0.85)',
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[112px] px-2.5 py-2 border-2 transition-transform cursor-pointer flex flex-col items-center gap-1 ${
                isSelected
                  ? 'bg-[#172136] scale-105'
                  : 'bg-[#0b101b]/95 hover:bg-[#141e33] hover:scale-105'
              }`}
            >
              <div className="w-full flex items-center justify-between text-[10px] font-mono-tabular">
                <span className="px-1 bg-slate-800 text-slate-200 font-bold">{g.keyNum}</span>
                <span
                  className="font-bold"
                  style={{ color: slot.ammo > 0 ? g.accentHex : '#94a3b8' }}
                >
                  {slot.ammo}/{slot.maxAmmo}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-white">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap">
                  {g.shortName}
                </span>
              </div>

              {/* Ammo pips bar */}
              <div className="w-full flex gap-0.5 mt-0.5">
                {Array.from({ length: Math.min(slot.maxAmmo, 8) }).map((_, pipIdx) => (
                  <div
                    key={pipIdx}
                    className="h-1 flex-1"
                    style={{
                      backgroundColor:
                        pipIdx < slot.ammo ? g.accentHex : 'rgba(51, 65, 85, 0.7)',
                    }}
                  />
                ))}
              </div>
            </button>
          );
        })}

        {/* Quick Close Button */}
        <button
          type="button"
          aria-label="Close Gadget Wheel"
          onClick={onClose}
          className="absolute bottom-0 right-0 px-3 py-1.5 bg-[#0b101b] hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close [Esc]</span>
        </button>
      </div>
    </div>
  );
}
