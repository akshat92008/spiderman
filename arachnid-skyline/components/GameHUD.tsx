'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import CharacterPortrait from './CharacterPortrait';
import {nearbyBuildings} from '@/lib/game/cityData';
import {navigationBearing,type NavigationPin} from '@/lib/game/cityNavigation';
import {
  Layers,
  Pause,
  Radio,
  RotateCcw,
  Shield,
  Smartphone,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  setTouchControlsMode,
  shouldShowTouchControls,
  subscribeTouchControls,
} from '@/lib/game/mobileInput';
import type {
  BuildingAABB,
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
  onOpenMissions: () => void;
  onOpenMap?:()=>void;
  navigation?:NavigationPin|null;
  onOpenArmory: () => void;
  onOpenWheel: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onSelectHero: (heroId: PlayableHeroId) => void;
}


export default function GameHUD({
  hud,
  buildings,
  bindings,
  onPause,
  onOpenMissions,onOpenMap,navigation,
  onOpenArmory,
  onOpenWheel,
  onRestart,
  onToggleMute,
  onSelectHero,
}: GameHUDProps) {
  const [ghostHp, setGhostHp] = useState(hud.hp);
  const [touchActive, setTouchActive] = useState(false);
  useEffect(() => {
    const refresh = () => setTouchActive(shouldShowTouchControls());
    refresh();
    return subscribeTouchControls(refresh);
  }, []);
  const bannerKey=hud.banner?hud.banner.title+'|'+hud.banner.subtitle:'';
  const [showBanner,setShowBanner]=useState(false);
  useEffect(()=>{setShowBanner(!!bannerKey);if(!bannerKey)return;const timer=window.setTimeout(()=>setShowBanner(false),2800);return()=>window.clearTimeout(timer);},[bannerKey]);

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

  const target=navigation??(hud.radarWaypoint?{...hud.radarWaypoint,label:'Current objective'}:null);
  const bearing=target?navigationBearing(hud.playerPos,hud.playerYaw,target):null;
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
      <div className="fixed top-4 left-4 sm:top-5 sm:left-6 flex flex-col gap-1.5 w-[172px] sm:w-[195px]">
        <div
          className="px-3.5 py-2.5 bg-slate-950/65 border border-slate-700/80"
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
          <div className="bg-slate-950/55 border border-slate-700/70 px-3 py-1.5">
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
          className="pointer-events-auto flex items-center gap-1 p-1 rounded-md bg-slate-950/55 w-fit"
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
                <div className="sr-only">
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
          {!touchActive && (
            <span className="px-1.5 text-[10px] font-mono-tabular font-bold text-slate-400">
              [H]
            </span>
          )}
        </div>
      </div>

      {/* TOP-CENTER: Boss Health Bar OR Story Chapter Objective */}
      <div className="fixed top-3 sm:top-4 left-1/2 -translate-x-1/2 w-[min(430px,42vw)] sm:w-[min(430px,46vw)] flex flex-col items-center gap-1.5 sm:gap-2">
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
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 min-w-0">
                <CharacterPortrait portrait={hud.boss.kind} size={36} />
                <div className="min-w-0">
                <span className="font-display text-base md:text-xl font-extrabold tracking-wider uppercase text-white">
                  {hud.boss.name}
                </span>
                <span className="ml-2 text-[11px] text-slate-300 hidden sm:inline">
                  Phase {hud.boss.phase}/{hud.boss.maxPhases}
                </span>
                </div>
              </div>
              <span className="font-mono-tabular text-[10px] sm:text-xs font-bold text-amber-300 text-right">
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
        ) : hud.mode==='campaign' ? (
          <div className="px-3 py-1.5 rounded-md bg-slate-950/55 text-center max-w-full">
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
            {hud.activeCrime && !hud.mission.operation &&
              (hud.mission.stage === 'stop_crimes' || hud.mission.stage === 'harbor_siege') && (
                <div className="text-[11px] font-mono-tabular text-amber-300 mt-0.5">
                  {hud.activeCrime.title} · {hud.activeCrime.distanceM}m ·{' '}
                  {hud.activeCrime.enemiesRemaining} Hostiles
                </div>
              )}
          </div>
        ) : null}

        {/* Transient Event / Chapter / Level-Up Banner */}
        {showBanner && hud.banner && (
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
      <div className="fixed top-3 right-3 sm:top-5 sm:right-6 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          {onOpenMap&&<button type="button" data-testid="open-city-map" onClick={onOpenMap} className="h-9 px-2.5 sm:px-3 rounded-md bg-slate-950/80 hover:bg-slate-800 text-xs font-semibold text-white">{touchActive?'Map':'Map [N]'}</button>}
          <button type="button" onClick={onOpenMissions} aria-label="Open missions" title="Side missions and campaign objectives" className="h-9 px-2.5 sm:px-3 rounded-md bg-slate-950/65 hover:bg-slate-800 text-xs font-semibold text-white">Missions</button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Suits, Story and Armory"
            title={`Switch Suit [U] · ${activeSuitMeta.name}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenArmory();
            }}
            className="h-9 sm:h-10 px-2.5 sm:px-3 flex items-center gap-1.5 bg-slate-950/65 hover:bg-[#1e293b] border border-sky-500/60 text-sky-200 hover:text-white text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <Shield className="w-4 h-4 text-sky-400" />
            <span className="inline">{touchActive ? 'Suits' : 'Switch Suit [U]'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-touch-toggle"
            aria-label={touchActive ? 'Hide Mobile Touch Controls' : 'Show Mobile Touch Controls'}
            aria-pressed={touchActive}
            title={touchActive ? 'Hide Touch Controls' : 'Show Mobile Touch Controls'}
            onClick={(e) => {
              e.currentTarget.blur();
              setTouchControlsMode(touchActive ? 'off' : 'on');
            }}
            className={`h-9 sm:h-10 px-2 flex items-center gap-1 border text-xs font-semibold transition-colors cursor-pointer ${
              touchActive
                ? 'bg-sky-900/80 border-sky-400 text-sky-100 hover:bg-sky-800'
                : 'bg-[#0b101b]/88 border-slate-700 text-slate-300 hover:bg-[#182238] hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{touchActive ? 'Touch On' : 'Touch'}</span>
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
            className="w-[min(330px,calc(100vw-2rem))] p-2.5 bg-[#090f1c]/94 border-l-2 border-l-sky-400 border border-slate-700/85 flex items-start gap-2.5"
          >
            <CharacterPortrait portrait={hud.comms.portrait} size={48} />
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

      {bearing&&target&&<div className={`fixed ${hud.boss?.active||hud.mode==='campaign'?'top-[92px] sm:top-[108px]':'top-4'} left-1/2 -translate-x-1/2 max-w-[48vw] bg-slate-950/80 border border-sky-600/50 px-3 py-1 flex items-center gap-2 text-white rounded pointer-events-none`} data-testid="navigation-guidance">
        <span className="inline-block text-sky-300 text-lg" style={{transform:'rotate('+bearing.degrees+'deg)'}}>↑</span>
        <div className="min-w-0"><div className="truncate text-[11px] font-semibold">{target.label}</div><div className="text-[10px] text-slate-300">{bearing.distance<25?'Destination nearby':bearing.distance>=1000?(bearing.distance/1000).toFixed(1)+' km':Math.round(bearing.distance)+' m'} · {bearing.direction}</div></div>
      </div>}
      {/* BOTTOM-LEFT: Real-Geometry Midtown Harbor Radar Minimap */}
      <div className="fixed bottom-5 left-4 sm:bottom-7 sm:left-6 hidden sm:block">
        <div className="p-1.5 bg-slate-950/65 border border-slate-700/80">
          <svg
            width={radarSize}
            height={radarSize}
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            className="block bg-[#121a2b]"
            aria-label="Midtown Harbor City Radar"
          >
            {nearbyBuildings(buildings,hud.playerPos.x,hud.playerPos.z,radarRange*1.5).map((b) => {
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

            {target &&
              (() => {
                const wp = toRadar(target.x, target.z);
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
            {onOpenMap?<button className="pointer-events-auto hover:text-white" onClick={onOpenMap}>CITY MAP [N]</button>:<span>{hud.weatherMode.toUpperCase()}</span>}
            <span>ALT {hud.altitudeM}M</span>
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Speedometer, Active Spider-Gadget & Ability Strip (compact non-overlapping on touch) */}
      <div
        className={`fixed flex flex-col items-end gap-2 ${
          touchActive
            ? 'right-3 top-[58px]'
            : 'bottom-4 right-4 sm:bottom-5 sm:right-6'
        }`}
      >
        <div className="flex items-baseline gap-2 hud-stroke">
          {hud.activeDrones > 0 && (
            <span className="text-[11px] font-mono-tabular font-bold text-rose-400">
              DRONE x{hud.activeDrones}
            </span>
          )}
          <span className="text-[11px] sm:text-xs font-display font-bold tracking-widest uppercase text-sky-300">
            {hud.traversalLabel}
          </span>
          <span
            className={`font-display font-bold leading-none text-white font-mono-tabular ${touchActive ? 'text-xl' : 'text-3xl'}`}
            data-testid="hud-speed"
          >
            {hud.speedMph}
          </span>
          <span className="text-[10px] sm:text-xs font-semibold tracking-wider uppercase text-slate-300">
            MPH
          </span>
        </div>

        {/* Compact Live Hero Ability + Traversal Strip (hidden on touch so MobileControls never collide) */}
        {!touchActive && (
        <div className="flex items-center gap-2 px-3 py-2 bg-slate-950/65 border border-slate-700/80 text-xs pointer-events-auto">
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
        )}
      </div>
    </div>
  );
}
