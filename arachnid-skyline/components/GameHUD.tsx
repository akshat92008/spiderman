'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  Layers,
  Pause,
  Radio,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  BuildingAABB,
  CommsMessage,
  HudSnapshot,
  KeyBindings,
  PlayableHeroId,
} from '@/lib/game/types';
import { formatKeyCode } from '@/lib/game/storage';
import {
  getGadgetMeta,
  getHeroMeta,
  getSuitMeta,
  HERO_CATALOG,
} from '@/lib/game/gadgetsAndStory';

interface GameHUDProps {
  hud: HudSnapshot;
  buildings: BuildingAABB[];
  bindings: KeyBindings;
  onPause: () => void;
  onSideActivity?: (action:'next'|'accept'|'select',id?:string)=>void;
  onOpenArmory: () => void;
  onOpenWheel: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onSelectHero: (heroId: PlayableHeroId) => void;
}

function CommsPortrait({ portrait }: { portrait: CommsMessage['portrait'] }) {
  if(portrait==='tony')return <Image src="/images/portraits/tony.jpg" alt="Tony Stark" width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-sky-500/80"/>;
  if (portrait === 'hero') {
    return (
      <Image
        src="/images/portraits/spiderman.jpg"
        alt="Spider-Man"
        width={44}
        height={44}
        referrerPolicy="no-referrer"
        className="w-11 h-11 shrink-0 object-cover border border-red-500/80 bg-[#180a10]"
      />
    );
  }
  if (portrait === 'hulk') {
    return (
      <Image
        src="/images/portraits/hulk.jpg"
        alt="The Hulk"
        width={44}
        height={44}
        referrerPolicy="no-referrer"
        className="w-11 h-11 shrink-0 object-cover border border-emerald-400/80 bg-[#071a10]"
      />
    );
  }
  if (portrait === 'hulkbuster') {
    return (
      <Image
        src="/images/portraits/hulkbuster.jpg"
        alt="Hulkbuster Mark 44"
        width={44}
        height={44}
        referrerPolicy="no-referrer"
        className="w-11 h-11 shrink-0 object-cover border border-amber-400/80 bg-[#1c0c08]"
      />
    );
  }
  if(portrait==='shocker'||portrait==='lizard')return <Image src={'/images/portraits/'+portrait+'.jpg'} alt={portrait==='shocker'?'Shocker':'Lizard'} width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-amber-400/80"/>;
  if (portrait === 'doom') {
    return <Image src="/images/portraits/doom.jpg" alt="Doctor Doom" width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-emerald-400/80" />;
  }
  if (portrait === 'vulture') {
    return <Image src="/images/portraits/vulture.jpg" alt="Vulture" width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-emerald-400/80" />;
  }
  if (portrait === 'rhino') {
    return <Image src="/images/portraits/rhino.jpg" alt="Rhino" width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-amber-400/80" />;
  }
  if (portrait === 'venom') {
    return <Image src="/images/portraits/venom.jpg" alt="Venom" width={44} height={44} className="w-11 h-11 shrink-0 object-cover border border-purple-400/80" />;
  }
  if (portrait === 'captain') {
    return (
      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0 bg-[#0c162c] border border-blue-400/70">
        <circle cx="24" cy="22" r="11" fill="#d6a37a" />
        <path d="M12 19 C13 10 35 10 36 19 Z" fill="#1e3a8a" />
        <rect x="19" y="13" width="10" height="4" fill="#facc15" />
        <path d="M11 43 C13 33 35 33 37 43 Z" fill="#1e3a8a" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0 bg-[#0b1926] border border-cyan-400/70">
      <circle cx="24" cy="23" r="11" fill="#e2b494" />
      <path d="M12 22 C12 9 36 9 36 22 C35 16 13 16 12 22 Z" fill="#0f172a" />
      <rect x="15" y="21" width="18" height="4" rx="1" fill="#38bdf8" opacity="0.85" />
      <path d="M12 43 C14 34 34 34 36 43 Z" fill="#0e7490" />
    </svg>
  );
}

export default function GameHUD({
  hud,
  buildings,
  bindings,
  onPause,
  onSideActivity,
  onOpenArmory,
  onOpenWheel,
  onRestart,
  onToggleMute,
  onSelectHero,
}: GameHUDProps) {
  const [ghostHp, setGhostHp] = useState(hud.hp);

  useEffect(() => {
    const delay = hud.hp >= ghostHp ? 0 : 340;
    const id = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, delay);
    return () => window.clearTimeout(id);
  }, [hud.hp, ghostHp]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (ghostHp / hud.maxHp) * 100));
  const focusPct = Math.max(0, Math.min(100, hud.focus));
  const suitPct = Math.max(0, Math.min(100, hud.suitPowerCharge));
  const suitReady = hud.suitPowerCharge >= 100;
  const lowHp = hud.hp <= 30;

  const activeGadgetMeta = getGadgetMeta(hud.activeGadget);
  const activeGadgetSlot = hud.gadgets[hud.activeGadget];
  const activeSuitMeta = getSuitMeta(hud.activeSuit);
  const activeHeroMeta = getHeroMeta(hud.activeHero);

  const radarRange = 115;
  const radarSize = 132;
  const toRadar = (wx: number, wz: number) => {
    const dx = wx - hud.playerPos.x;
    const dz = wz - hud.playerPos.z;
    const sx = radarSize * 0.5 + (dx / radarRange) * (radarSize * 0.5);
    const sy = radarSize * 0.5 + (dz / radarRange) * (radarSize * 0.5);
    return { x: sx, y: sy };
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Critical Low-HP Peripheral Screen Vignette */}
      {lowHp && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 110px 26px rgba(220, 38, 38, 0.52)',
          }}
        />
      )}

      {/* TOP-LEFT: Vitality + Focus + Suit Power + Score/Level/Combo */}
      <div className="fixed top-4 left-4 sm:top-5 sm:left-6 flex flex-col gap-1.5 w-[216px] sm:w-[246px]">
        <div
          className="px-3.5 py-2.5 bg-[#0b101b]/90 border border-slate-700/80"
          style={{ clipPath: 'polygon(0 0, 100% 0, 96% 100%, 0 100%)' }}
        >
          {/* Vitality Bar */}
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-[11px] font-semibold tracking-widest uppercase text-slate-300">
              Vitality
            </span>
            <span className="font-mono-tabular text-sm font-bold text-white hud-stroke">
              {hud.hp}/{hud.maxHp}
            </span>
          </div>
          <div className="relative h-3 bg-slate-900 border border-slate-700 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-amber-400/90 transition-all duration-300"
              style={{ width: `${ghostPct}%` }}
            />
            <div
              className={`absolute inset-y-0 left-0 transition-all duration-100 ${
                lowHp ? 'bg-red-500' : 'bg-[#dc2626]'
              }`}
              style={{ width: `${hpPct}%` }}
            />
          </div>

          {/* Focus / Finisher Bar */}
          <div className="flex items-baseline justify-between mt-2 mb-1">
            <span className="text-[10px] font-semibold tracking-widest uppercase text-slate-300">
              Focus
            </span>
            <span className="font-mono-tabular text-[11px] font-bold text-sky-300">
              {hud.canFinisher ? `READY [${formatKeyCode(bindings.finisher)}]` : `${hud.focus}%`}
            </span>
          </div>
          <div className="relative h-2 bg-slate-900 border border-slate-700 overflow-hidden">
            <div
              className={`absolute inset-y-0 left-0 transition-all duration-100 ${
                hud.canFinisher ? 'bg-amber-400' : 'bg-sky-400'
              }`}
              style={{ width: `${focusPct}%` }}
            />
          </div>

          {/* Hero Ultimate / Suit Power Meter */}
          <div className="flex items-baseline justify-between mt-1.5 mb-1">
            <span className="text-[10px] font-semibold tracking-widest uppercase text-slate-400 truncate max-w-[140px]">
              {hud.activeHero === 'spiderman' ? activeSuitMeta.powerName : activeHeroMeta.ultimateName}
            </span>
            <span
              className={`font-mono-tabular text-[10px] font-bold ${
                hud.suitPowerActiveTimer > 0
                  ? 'text-emerald-300'
                  : suitReady
                  ? 'text-amber-300'
                  : 'text-slate-400'
              }`}
            >
              {hud.suitPowerActiveTimer > 0
                ? `ACTIVE ${hud.suitPowerActiveTimer}s`
                : suitReady
                ? `PRESS [${formatKeyCode(bindings.suitPower || 'KeyV')}]`
                : `${hud.suitPowerCharge}%`}
            </span>
          </div>
          <div className="relative h-1.5 bg-slate-900 border border-slate-800 overflow-hidden">
            <div
              className={`absolute inset-y-0 left-0 transition-all duration-100 ${
                hud.suitPowerActiveTimer > 0
                  ? 'bg-emerald-400'
                  : suitReady
                  ? 'bg-amber-400'
                  : 'bg-violet-400'
              }`}
              style={{ width: `${suitPct}%` }}
            />
          </div>
        </div>

        {/* Score, Level & Active Combat Combo Readout */}
        <div className="flex items-end gap-4">
          <div className="bg-[#0b101b]/82 border border-slate-700/70 px-3 py-1.5">
            <div className="flex items-center gap-2 text-[10px] font-semibold tracking-widest uppercase text-slate-300">
              <span>Score</span>
              <span className="text-sky-300 font-mono-tabular">LVL {hud.level}</span>
              {hud.skillPoints > 0 && (
                <span className="text-amber-300 font-mono-tabular">+{hud.skillPoints} SP</span>
              )}
            </div>
            <div
              className="font-display text-3xl font-extrabold leading-none text-white font-mono-tabular hud-stroke"
              aria-label={`Score ${hud.score}`}
            >
              {hud.score.toLocaleString()}
            </div>
          </div>

          {hud.combo > 1 && (
            <div className="pl-2">
              <div className="text-[10px] font-semibold tracking-widest uppercase text-amber-300 hud-stroke">
                Combo
              </div>
              <div className="font-display text-3xl font-extrabold leading-none text-amber-400 font-mono-tabular hud-stroke">
                {hud.combo}x
              </div>
            </div>
          )}
        </div>

        {/* Playable Hero Roster Switch Dock ([H] Key or Click) */}
        <div
          data-testid="hero-switch-dock"
          className="pointer-events-auto flex items-center gap-1.5 p-1.5 bg-[#0b101b]/90 border border-slate-700/80 w-fit"
        >
          {HERO_CATALOG.map((hero) => {
            const active = hud.activeHero === hero.id;
            return (
              <button
                key={hero.id}
                type="button"
                tabIndex={-1}
                data-testid={`switch-hero-${hero.id}`}
                title={`Switch to ${hero.name} [H]`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectHero(hero.id);
                }}
                className={`relative flex items-center gap-1.5 pr-2 border transition-all cursor-pointer ${
                  active
                    ? 'bg-slate-800/95 border-amber-400 text-white shadow-md'
                    : 'bg-slate-950/75 border-slate-700/80 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                }`}
              >
                <Image
                  src={hero.portraitUrl}
                  alt={hero.name}
                  width={32}
                  height={32}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 object-cover shrink-0"
                />
                <div className="text-left leading-tight">
                  <div className="font-display text-[11px] font-extrabold uppercase tracking-wider">
                    {hero.name}
                  </div>
                  {active && (
                    <div
                      className="text-[9px] font-mono-tabular font-bold uppercase"
                      style={{ color: hero.accentHex }}
                    >
                      ACTIVE
                    </div>
                  )}
                </div>
              </button>
            );
          })}
          <span className="px-1.5 text-[10px] font-mono-tabular font-bold text-slate-400">
            [H]
          </span>
        </div>
      </div>

      {/* TOP-CENTER: Boss Health Bar OR Story Chapter Objective */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[min(430px,46vw)] flex flex-col items-center gap-2">
        {hud.boss && hud.boss.active ? (
          <div
            className={`w-full px-4 py-2.5 bg-[#0b101b]/94 border ${
              hud.boss.kind === 'vulture'
                ? 'border-emerald-400/85'
                : hud.boss.kind === 'rhino'
                ? 'border-amber-400/85'
                : hud.boss.kind === 'doom'
                ? 'border-emerald-400/95'
                : 'border-purple-500/90'
            }`}
          >
            <div className="flex items-baseline justify-between mb-1">
              <div>
                <span className="font-display text-xl font-extrabold tracking-wider uppercase text-white">
                  {hud.boss.name}
                </span>
                <span className="ml-2 text-[11px] text-slate-300 hidden sm:inline">
                  Phase {hud.boss.phase}/{hud.boss.maxPhases}
                </span>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-amber-300">
                {hud.boss.finisherReady
                  ? `PRESS [${formatKeyCode(bindings.finisher)}] FINISHER`
                  : hud.boss.staggered
                  ? 'STAGGERED — STRIKE!'
                  : `${hud.boss.hp} / ${hud.boss.maxHp}`}
              </span>
            </div>
            <div className="relative h-3 bg-slate-900 border border-slate-700 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  hud.boss.kind === 'vulture'
                    ? 'bg-gradient-to-r from-emerald-600 to-lime-400'
                    : hud.boss.kind === 'rhino'
                    ? 'bg-gradient-to-r from-amber-600 to-yellow-400'
                    : hud.boss.kind === 'doom'
                    ? 'bg-gradient-to-r from-emerald-700 via-emerald-500 to-amber-400'
                    : 'bg-gradient-to-r from-purple-700 via-fuchsia-600 to-red-500'
                }`}
                style={{ width: `${(hud.boss.hp / hud.boss.maxHp) * 100}%` }}
              />
              {hud.boss.maxPhases === 3 ? (
                <>
                  <div className="absolute inset-y-0 left-1/3 w-0.5 bg-slate-950/90" />
                  <div className="absolute inset-y-0 left-2/3 w-0.5 bg-slate-950/90" />
                </>
              ) : (
                <div className="absolute inset-y-0 left-1/2 w-0.5 bg-slate-950/90" />
              )}
            </div>
            {hud.boss.maxArmorShield > 0 && (
              <div className="mt-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono-tabular font-bold uppercase tracking-wider mb-0.5">
                  <span
                    className={
                      hud.boss.kind === 'rhino'
                        ? 'text-amber-300'
                        : hud.boss.kind === 'doom'
                        ? 'text-emerald-300'
                        : 'text-purple-300'
                    }
                  >
                    {hud.boss.kind === 'rhino'
                      ? 'Mech Armor Shield'
                      : hud.boss.kind === 'doom'
                      ? 'Latverian Arcane Shield'
                      : 'Symbiote Shield'}
                  </span>
                  <span className="text-slate-300">
                    {hud.boss.armorShield > 0
                      ? `${hud.boss.armorShield} / ${hud.boss.maxArmorShield}`
                      : 'SHATTERED!'}
                  </span>
                </div>
                <div className="relative h-1.5 bg-slate-900 border border-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.boss.kind === 'rhino'
                        ? 'bg-gradient-to-r from-amber-500 to-orange-300'
                        : hud.boss.kind === 'doom'
                        ? 'bg-gradient-to-r from-emerald-500 to-amber-300'
                        : 'bg-gradient-to-r from-violet-600 to-fuchsia-400'
                    }`}
                    style={{
                      width: `${(hud.boss.armorShield / hud.boss.maxArmorShield) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}
            {hud.boss.attackLabel&&(
              <div className="mt-2" data-testid="boss-attack-readout">
                <div className="flex items-center justify-between text-[11px] font-bold tracking-wide">
                  <span className={hud.boss.staggered?'text-emerald-300':'text-amber-200'}>{hud.boss.attackLabel}</span>
                  {hud.boss.staggered&&<span className="text-emerald-200">{(hud.boss.recoverySeconds??0).toFixed(1)}s</span>}
                </div>
                {!!hud.boss.telegraphProgress&&<div className="mt-1 h-1 bg-slate-700 overflow-hidden"><div className="h-full bg-amber-400" style={{width:`${Math.min(1,hud.boss.telegraphProgress)*100}%`}}/></div>}
              </div>
            )}
            <div className="flex items-center justify-between mt-1 text-[11px] text-slate-300">
              <span>Stagger Gauge: {hud.boss.webbedPercent}%</span>
              <span>
                {hud.boss.kind === 'vulture'
                  ? 'Electric [4] & Impact Webs Ground Vulture'
                  : hud.boss.kind === 'rhino'
                  ? 'Break Armor with Crates [Q] & Electric Webs [4]'
                  : hud.boss.kind === 'doom'
                  ? 'Switch Heroes [H] · Unibeam & Thunderclap Shatter Shield'
                  : hud.boss.kind === 'hulk' ? 'Hulkbuster: rise above slams · Q repulsors · punish recovery' : hud.boss.kind==='shocker'?'Jump shockwaves · break gauntlet shield':hud.boss.kind==='lizard'?'Web Connors to suppress regeneration · dodge pounces':'Sonic Blasts [5] & Suit Power [V] Break Symbiote'}
              </span>
            </div>
          </div>
        ) : (
          <div className="px-4 py-2 bg-[#0b101b]/86 border border-slate-700/75 text-center max-w-full">
            <div className="flex items-center justify-center gap-2">
              <span className="text-[10px] font-mono-tabular font-bold tracking-widest uppercase text-red-400">
                {hud.mission.chapterCode}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-display text-base font-bold tracking-wider uppercase text-white leading-tight truncate">
                {hud.mission.title}
              </span>
            </div>
            <div className="text-xs text-slate-200">{hud.mission.objective}</div>
            {hud.mission.operation&&<div data-testid="campaign-operation" className="mt-2 text-left text-[11px] text-slate-300">
              <div className="flex justify-between gap-3"><span className="uppercase text-sky-300">{hud.mission.operation.kind} · {hud.mission.operation.index}/{hud.mission.operation.total}</span><span>{hud.mission.operation.completed}/{hud.mission.operation.totalCampaign} operations</span></div>
              <div className="mt-1 h-1 bg-slate-700"><div className="h-full bg-sky-400" style={{width:`${hud.mission.operation.progress*100}%`}}/></div>
              {hud.mission.operation.detail&&<div className="mt-1 text-[11px] text-slate-300">{hud.mission.operation.detail}</div>}
              {hud.mission.operation.alert!==undefined&&<div className="mt-1 text-[11px] text-amber-200">Detection · {Math.round(hud.mission.operation.alert*100)}%<div className="h-1 bg-slate-700"><div className="h-full bg-amber-400" style={{width:Math.min(100,hud.mission.operation.alert*100)+'%'}}/></div></div>}
              {hud.mission.operation.remaining!==undefined&&<div className="mt-1 font-mono text-amber-200">{Math.ceil(hud.mission.operation.remaining)}s · Signal lifetime</div>}
            </div>}
            {hud.sideActivity&&<div data-testid="side-activity" className="mt-3 border-t border-slate-600 pt-2 text-left">
              <div className="flex justify-between gap-3 text-[10px] uppercase tracking-wider text-sky-300"><span>{hud.sideActivity.category==='story'?'Story missions':'Replay challenges'} · {hud.sideActivity.selected}/{hud.sideActivity.total}</span><span>{hud.sideActivity.completed}/{hud.sideActivity.total} {hud.sideActivity.category==='story'?'completed':'mastered'}</span></div>
              <select aria-label="Select city mission" data-testid="side-mission-select" className="w-full my-1 bg-slate-950 border border-slate-600 text-xs text-white pointer-events-auto p-1" value={hud.sideActivity.selectedId} disabled={hud.sideActivity.stage==='active'||hud.sideActivity.stage==='travel'} onChange={e=>{onSideActivity?.('select',e.target.value);e.currentTarget.blur();}}>{hud.sideActivity.catalog.map(a=><option key={a.id} value={a.id}>{a.arc?a.arc+' · ':''}{a.title}{a.locked?' · Locked':a.done?' · Complete':''}</option>)}</select>
              <div className="text-sm font-bold text-white">{hud.sideActivity.title}</div>
              {hud.sideActivity.arc&&<div className="text-[11px] text-sky-300">{hud.sideActivity.arc}{hud.sideActivity.interior?' · '+hud.sideActivity.interior.toUpperCase():''}</div>}
              {hud.sideActivity.brief&&hud.sideActivity.stage!=='completed'&&<div className="text-[11px] text-slate-300">{hud.sideActivity.brief}</div>}
              <div className="text-xs text-slate-200">{hud.sideActivity.objective}</div>
              {hud.sideActivity.stage==='active'&&hud.sideActivity.limit>0&&<div className="mt-1 text-xs font-mono-tabular text-amber-200">{Math.max(0,Math.ceil(hud.sideActivity.limit-hud.sideActivity.elapsed))}s remaining</div>}
              <div className="mt-1 h-1 bg-slate-700"><div className="h-full bg-sky-400" style={{width:`${hud.sideActivity.progress*100}%`}}/></div>
              <div className="mt-1 text-[10px] text-slate-400">{hud.sideActivity.best?'Best '+hud.sideActivity.best.medal.toUpperCase()+' · '+hud.sideActivity.best.bestSeconds.toFixed(1)+'s':''}</div>
              <div className="mt-2 flex gap-2 pointer-events-auto"><button type="button" data-testid="side-next" onClick={()=>onSideActivity?.('next')} className="border border-slate-600 px-2 py-1 text-[11px] text-white hover:bg-slate-700">Next (])</button><button type="button" data-testid="side-accept" disabled={hud.sideActivity.locked||hud.sideActivity.storyDone} onClick={()=>onSideActivity?.('accept')} className="border border-sky-700 bg-sky-950 px-2 py-1 text-[11px] text-white hover:bg-sky-800">{hud.sideActivity.storyDone?'Completed':hud.sideActivity.locked?'Locked':hud.sideActivity.stage==='travel'||hud.sideActivity.stage==='active'?'Cancel':hud.sideActivity.stage==='completed'||hud.sideActivity.stage==='failed'?'Replay':hud.sideActivity.interior?'Enter interior':'Accept'} [K]</button></div>
            </div>}
            {hud.activeCrime && !hud.mission.operation &&
              (hud.mission.stage === 'stop_crimes' || hud.mission.stage === 'harbor_siege' || hud.mode==='freeswing') && (
                <div className="text-[11px] font-mono-tabular text-amber-300 mt-0.5">
                  {hud.activeCrime.title} · {hud.activeCrime.distanceM}m ·{' '}
                  {hud.activeCrime.enemiesRemaining} Hostiles{hud.mode==='freeswing'?' · '+hud.mission.crimesCleared+' cleared':''}
                </div>
              )}
          </div>
        )}

        {/* Transient Event / Chapter / Level-Up Banner */}
        {hud.banner && (
          <div
            className={`px-5 py-2 border text-center ${
              hud.banner.accent === 'gold'
                ? 'bg-[#1a1508]/94 border-amber-500/85 text-amber-200'
                : hud.banner.accent === 'cyan'
                ? 'bg-[#081722]/94 border-sky-500/85 text-sky-100'
                : 'bg-[#1d0b0e]/94 border-red-500/85 text-red-100'
            }`}
          >
            <div className="font-display text-lg font-extrabold tracking-wider uppercase leading-tight">
              {hud.banner.title}
            </div>
            <div className="text-xs opacity-90">{hud.banner.subtitle}</div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Compact Utility Bar (Armory [U], Mute [M], Restart [R], Pause [Esc]) */}
      <div className="fixed top-4 right-4 sm:top-5 sm:right-6 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Suits, Story and Armory"
            title={`Switch Suit [U] · ${activeSuitMeta.name}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenArmory();
            }}
            className="h-10 px-3 flex items-center gap-1.5 bg-[#0b101b]/90 hover:bg-[#1e293b] border border-sky-500/60 text-sky-200 hover:text-white text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <Shield className="w-4 h-4 text-sky-400" />
            <span className="inline">Switch Suit [U]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
            title="Mute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 flex items-center justify-center bg-[#0b101b]/88 hover:bg-[#182238] border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart Run"
            title="Restart [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-10 h-10 flex items-center justify-center bg-[#0b101b]/88 hover:bg-[#182238] border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-10 h-10 flex items-center justify-center bg-[#0b101b]/88 hover:bg-[#dc2626] border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* IN-WORLD STORY COMMS RADIO CALL BOX */}
        {hud.comms && (
          <div
            data-testid="story-comms"
            className="w-[300px] sm:w-[330px] p-2.5 bg-[#090f1c]/94 border-l-2 border-l-sky-400 border border-slate-700/85 flex items-start gap-2.5"
          >
            <CommsPortrait portrait={hud.comms.portrait} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-extrabold tracking-wider uppercase text-white truncate">
                  {hud.comms.speaker}
                </span>
                <span className="flex items-center gap-1 text-[10px] font-mono-tabular text-sky-400 shrink-0">
                  <Radio className="w-3 h-3" />
                  LIVE
                </span>
              </div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                {hud.comms.role}
              </div>
              <p className="mt-1 text-xs leading-snug text-slate-100">{hud.comms.text}</p>
              <div className="mt-1 text-[10px] text-slate-400">B · toggle local spoken dialogue</div>
            </div>
          </div>
        )}
      </div>

      {/* EXACT CENTER RETICLE + WEB ANCHOR & SPIDER-SENSE CUE */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
        <svg viewBox="0 0 44 44" className="w-11 h-11 overflow-visible">
          {hud.spiderSense && (
            <circle
              cx="22"
              cy="22"
              r="19"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
          )}
          <circle
            cx="22"
            cy="22"
            r={hud.canWebAnchor || hud.isSwinging ? 7 : 4}
            fill="none"
            stroke={
              hud.isSwinging
                ? '#f8fafc'
                : hud.canWebAnchor
                ? '#38bdf8'
                : 'rgba(248, 250, 252, 0.45)'
            }
            strokeWidth="1.8"
          />
          <circle cx="22" cy="22" r="1.8" fill="#ffffff" />
        </svg>

        {hud.canPointLaunch && (
          <div className="mt-1 px-2 py-0.5 bg-sky-500 text-slate-950 font-display text-xs font-extrabold tracking-wider uppercase">
            [{formatKeyCode(bindings.jump)}] Point Launch!
          </div>
        )}
        {!hud.canPointLaunch && hud.perfectDodgeActive && (
          <div className="mt-1 px-2 py-0.5 bg-amber-400 text-slate-950 font-display text-xs font-extrabold tracking-wider uppercase">
            Counter Window!
          </div>
        )}
        {!hud.canPointLaunch && !hud.perfectDodgeActive && hud.spiderSense && (
          <div className="mt-1 text-[11px] font-display font-bold tracking-widest uppercase text-amber-300 hud-stroke">
            Dodge [{formatKeyCode(bindings.dodge)}]
          </div>
        )}
      </div>

      {/* BOTTOM-LEFT: Real-Geometry Midtown Harbor Radar Minimap */}
      <div className="fixed bottom-5 left-4 sm:bottom-7 sm:left-6 hidden sm:block">
        <div className="p-1.5 bg-[#0b101b]/90 border border-slate-700/80">
          <svg
            width={radarSize}
            height={radarSize}
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            className="block bg-[#121a2b]"
            aria-label="Midtown Harbor City Radar"
          >
            {buildings.map((b) => {
              const tl = toRadar(b.minX, b.minZ);
              const bw = (b.width / radarRange) * (radarSize * 0.5);
              const bh = (b.depth / radarRange) * (radarSize * 0.5);
              if (tl.x + bw < 0 || tl.x > radarSize || tl.y + bh < 0 || tl.y > radarSize) {
                return null;
              }
              return (
                <rect
                  key={b.id}
                  x={tl.x}
                  y={tl.y}
                  width={Math.max(2, bw)}
                  height={Math.max(2, bh)}
                  fill={b.style === 'spire_landmark' ? '#475569' : '#26334d'}
                />
              );
            })}

            {hud.radarCrimes.map((c, idx) => {
              const p = toRadar(c.x, c.z);
              const cx = Math.max(6, Math.min(radarSize - 6, p.x));
              const cy = Math.max(6, Math.min(radarSize - 6, p.y));
              return (
                <circle
                  key={`cr_${idx}`}
                  cx={cx}
                  cy={cy}
                  r="5"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="1.8"
                />
              );
            })}

            {hud.radarEnemies.map((e, idx) => {
              const p = toRadar(e.x, e.z);
              if (p.x < 2 || p.x > radarSize - 2 || p.y < 2 || p.y > radarSize - 2) return null;
              return (
                <circle
                  key={`en_${idx}`}
                  cx={p.x}
                  cy={p.y}
                  r={e.isBoss ? 4.5 : 2.3}
                  fill={e.isBoss ? '#ef4444' : '#fb7185'}
                />
              );
            })}

            {hud.radarWaypoint &&
              (() => {
                const wp = toRadar(hud.radarWaypoint.x, hud.radarWaypoint.z);
                const wx = Math.max(6, Math.min(radarSize - 6, wp.x));
                const wy = Math.max(6, Math.min(radarSize - 6, wp.y));
                return (
                  <polygon
                    points={`${wx},${wy - 5} ${wx + 4},${wy} ${wx},${wy + 5} ${wx - 4},${wy}`}
                    fill="#38bdf8"
                  />
                );
              })()}

            <g
              transform={`translate(${radarSize * 0.5}, ${radarSize * 0.5}) rotate(${
                (-hud.playerYaw * 180) / Math.PI
              })`}
            >
              <polygon
                points="0,-6 4.5,5 0,2.5 -4.5,5"
                fill="#ffffff"
                stroke="#dc2626"
                strokeWidth="1"
              />
            </g>
          </svg>
          <div className="mt-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-300 px-0.5">
            <span>{hud.weatherMode.toUpperCase()}</span>
            <span>ALT {hud.altitudeM}M</span>
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Speedometer, Active Spider-Gadget & Ability Strip */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-6 flex flex-col items-end gap-2">
        <div className="flex items-baseline gap-2.5 hud-stroke">
          {hud.activeDrones > 0 && (
            <span className="text-[11px] font-mono-tabular font-bold text-rose-400">
              DRONE x{hud.activeDrones}
            </span>
          )}
          <span className="text-xs font-display font-bold tracking-widest uppercase text-sky-300">
            {hud.traversalLabel}
          </span>
          <span
            className="font-display text-5xl font-extrabold leading-none text-white font-mono-tabular"
            data-testid="hud-speed"
          >
            {hud.speedMph}
          </span>
          <span className="text-xs font-semibold tracking-wider uppercase text-slate-300">
            MPH
          </span>
        </div>

        {/* Compact Live Hero Ability + Traversal Strip */}
        <div className="flex items-center gap-2 px-3 py-2 bg-[#0b101b]/90 border border-slate-700/80 text-xs pointer-events-auto">
          {hud.activeHero === 'spiderman' ? (
            <>
              <div className="flex flex-col items-center min-w-[52px]">
                <span
                  className={`font-mono-tabular font-bold ${
                    hud.isSwinging || hud.canWebAnchor ? 'text-white' : 'text-slate-500'
                  }`}
                >
                  RMB/{formatKeyCode(bindings.altSwing)}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Swing</span>
              </div>

              <div className="w-px h-7 bg-slate-700" />

              <div className="flex flex-col items-center min-w-[40px]">
                <span
                  className={`font-mono-tabular font-bold ${
                    hud.canWebZip ? 'text-sky-300' : 'text-slate-300'
                  }`}
                >
                  {formatKeyCode(bindings.webZip)}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Zip</span>
              </div>

              <div className="w-px h-7 bg-slate-700" />

              {/* Active Gadget Readout + Clickable Wheel Trigger */}
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-gadget-btn"
                title="Open Gadget Wheel [Tab] or press 1-6"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWheel();
                }}
                className="flex items-center gap-2 px-2 py-0.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" style={{ color: activeGadgetMeta.accentHex }} />
                <div className="text-left">
                  <div className="flex items-center gap-1.5 leading-none">
                    <span
                      className="font-display text-xs font-extrabold uppercase tracking-wider"
                      style={{ color: activeGadgetMeta.accentHex }}
                    >
                      {activeGadgetMeta.shortName}
                    </span>
                    <span className="font-mono-tabular text-[11px] font-bold text-white">
                      {activeGadgetSlot.ammo}/{activeGadgetSlot.maxAmmo}
                    </span>
                  </div>
                  <div className="text-[9px] font-mono-tabular uppercase text-slate-400 mt-0.5">
                    [{formatKeyCode(bindings.webAttack)}] Fire · [Tab] Wheel
                  </div>
                </div>
              </button>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center min-w-[66px]">
                <span className="font-mono-tabular font-bold text-white">
                  {hud.activeHero === 'hulkbuster' ? 'Space / RMB' : 'Space'}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  {hud.activeHero === 'hulkbuster' ? 'Jet Flight' : 'Super-Leap'}
                </span>
              </div>

              <div className="w-px h-7 bg-slate-700" />

              <div className="px-2 py-0.5 bg-slate-900 border border-slate-700 text-left">
                <div
                  className="font-display text-xs font-extrabold uppercase tracking-wider leading-none"
                  style={{ color: activeHeroMeta.accentHex }}
                >
                  {activeHeroMeta.specialName}
                </div>
                <div className="text-[9px] font-mono-tabular uppercase text-slate-400 mt-0.5">
                  [{formatKeyCode(bindings.webAttack)}] Trigger
                </div>
              </div>
            </>
          )}

          <div className="w-px h-7 bg-slate-700" />

          <div className="flex flex-col items-center min-w-[48px]">
            <span
              className={`font-mono-tabular font-bold flex items-center gap-0.5 ${
                suitReady ? 'text-amber-400' : 'text-slate-500'
              }`}
            >
              <Zap className="w-3 h-3" />
              {formatKeyCode(bindings.suitPower || 'KeyV')}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Power</span>
          </div>

          <div className="w-px h-7 bg-slate-700" />

          <div className="flex flex-col items-center min-w-[46px]">
            <span
              className={`font-mono-tabular font-bold ${
                hud.canFinisher ? 'text-amber-400' : 'text-slate-500'
              }`}
            >
              {formatKeyCode(bindings.finisher)}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Finish</span>
          </div>
        </div>
      </div>
    </div>
  );
}
