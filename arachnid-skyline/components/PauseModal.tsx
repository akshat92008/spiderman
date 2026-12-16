'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CreditsPanel } from './StartupPresentation';
import {
  BookOpen,
  Box,
  Check,
  CloudRain,
  Crosshair,
  Home,
  Moon,
  Play,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  getTouchControlsMode,
  setTouchControlsMode,
  subscribeTouchControls,
  type TouchControlsMode,
} from '@/lib/game/mobileInput';
import type {
  GameMode,
  HudSnapshot,
  KeyBindings,
  SkillId,
  StoryChapterId,
  SuitId,
  WeatherMode,
} from '@/lib/game/types';
import { formatKeyCode, resetKeyBindings, saveKeyBindings } from '@/lib/game/storage';
import {
  SKILL_CATALOG,
  STORY_CHAPTERS,
  SUIT_CATALOG,
} from '@/lib/game/gadgetsAndStory';

import {loadAudioSettings,saveAudioSettings,DEFAULT_AUDIO_SETTINGS,type AudioSettings} from '@/lib/game/audioSettings';

export type PauseTab = 'menu' | 'story' | 'missions' | 'suits' | 'model' | 'controls' | 'audio' | 'credits';

interface PauseModalProps {
  mode: GameMode;
  hud: HudSnapshot | null;
  bindings: KeyBindings;
  initialTab?: PauseTab;
  onResume: () => void;
  onSideActivity?: (action:'next'|'accept'|'select',id?:string)=>void;
  onRestart: () => void;
  onTitle: () => void;
  onSave: () => void;
  onJumpToChapter: (chapter: StoryChapterId) => void;
  onEquipArmor?: (choice:'mark7'|'buster')=>void;
  onEquipSuit: (suitId: SuitId) => void;
  suitAssetStatus?: { state: 'loading' | 'ready' | 'error'; detail: string };
  onUnlockSkill: (skillId: SkillId) => void;
  onSetWeather: (weather: WeatherMode) => void;
  onUploadModel: (file: File) => Promise<void>;
  onClearModel: () => void;
  onUpdateBindings: (next: KeyBindings) => void;
  isFromTitle?: boolean;
  onAudioSettings?: (next:AudioSettings)=>void;
}

const BINDING_LABELS: { key: keyof KeyBindings; label: string }[] = [
  { key: 'forward', label: 'Move Forward' },
  { key: 'backward', label: 'Move Backward' },
  { key: 'left', label: 'Move Left' },
  { key: 'right', label: 'Move Right' },
  { key: 'jump', label: 'Jump / Point Launch' },
  { key: 'sprint', label: 'Sprint / Swing Boost / Wall Run' },
  { key: 'altSwing', label: 'Web Swing (Alt Keyboard Key)' },
  { key: 'webZip', label: 'Web Zip' },
  { key: 'webAttack', label: 'Fire Active Spider-Gadget / Web Pull' },
  { key: 'gadgetWheel', label: 'Slow-Mo Gadget Wheel' },
  { key: 'suitPower', label: 'Activate Suit Power' },
  { key: 'finisher', label: 'Finisher' },
  { key: 'dive', label: 'Aerial Dive / Ground Slam' },
  { key: 'dodge', label: 'Dodge / Perfect Counter' },
  { key: 'pause', label: 'Pause Menu' },
];

export default function PauseModal({
  mode,
  hud,
  bindings,
  initialTab = 'menu',
  onResume,
  onSideActivity,
  onRestart,
  onTitle,
  onSave,
  onJumpToChapter,
  onEquipSuit, onEquipArmor,
  suitAssetStatus,
  onUnlockSkill,
  onSetWeather,
  onUploadModel,
  onClearModel,
  onUpdateBindings,
  isFromTitle = false,
  onAudioSettings,
}: PauseModalProps) {
  const [tab, setTab] = useState<PauseTab>(initialTab);
  const [touchMode, setTouchMode] = useState<TouchControlsMode>('auto');
  useEffect(() => {
    const sync = () => setTouchMode(getTouchControlsMode());
    sync();
    return subscribeTouchControls(sync);
  }, []);
  const [audio,setAudio]=useState<AudioSettings>(DEFAULT_AUDIO_SETTINGS);
  useEffect(()=>{setAudio(loadAudioSettings());},[]);
  function applyAudio(next:AudioSettings){const saved=saveAudioSettings(next);setAudio(saved);onAudioSettings?.(saved);}
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);
  const [modelStatus, setModelStatus] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!listeningKey) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const updated: KeyBindings = { ...bindings, [listeningKey]: e.code };
      saveKeyBindings(updated);
      onUpdateBindings(updated);
      setListeningKey(null);
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [listeningKey, bindings, onUpdateBindings]);

  const weatherMode: WeatherMode = hud?.weatherMode ?? 'sunset';
  const activeSuit: SuitId = hud?.activeSuit ?? 'advanced_scarlet';
  const unlockedSkills: SkillId[] = hud?.unlockedSkills ?? [];
  const skillPoints = hud?.skillPoints ?? 0;
  const level = hud?.level ?? 1;
  const currentChapter = hud?.mission.chapter ?? 1;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelLoading(true);
    setModelStatus(null);
    try {
      await onUploadModel(file);
      setModelStatus(`Loaded "${file.name}" onto Scarlet Weaver rig!`);
    } catch {
      setModelStatus('Failed to parse 3D model. Please select a valid .glb or .gltf file.');
    } finally {
      setModelLoading(false);
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070b14]/84"
      role="dialog"
      aria-modal="true"
      aria-label={isFromTitle ? 'Controls and Key Bindings' : 'Pause and Armory Hub'}
    >
      <div className="w-full max-w-3xl bg-[#0e1525] border border-slate-700 text-slate-100 shadow-2xl flex flex-col max-h-[90vh]">
        {/* Modal Header & Tab Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-wider uppercase text-white leading-none">
              {isFromTitle ? 'Suit Wardrobe & Controls' : 'Hero Command Hub'}
            </h2>
            {!isFromTitle && hud && (
              <div className="mt-1 text-xs font-mono-tabular text-slate-400">
                LVL {level} · {hud.xp.toLocaleString()} XP · {skillPoints} Skill Points Available
              </div>
            )}
          </div>

          {isFromTitle && (
            <div className="flex flex-wrap gap-2 mb-3">
              <button type="button" onClick={() => setTab('suits')} className="px-4 py-2 border border-sky-500 text-sky-200">Suit Wardrobe</button>
              <button type="button" onClick={() => setTab('audio')} className="px-4 py-2 border border-slate-600 text-slate-200">Audio</button>
              <button type="button" onClick={() => setTab('controls')} className="px-4 py-2 border border-slate-600 text-slate-200">Controls</button>
              <button type="button" data-testid="armory-tab-credits" onClick={() => setTab('credits')} className="px-4 py-2 border border-slate-600 text-slate-200">Credits</button>
            </div>
          )}
          {!isFromTitle && (
            <div className="flex flex-wrap items-center gap-1 bg-slate-900 p-1 border border-slate-800">
              {(
                [
                  { id: 'menu', label: 'Menu' },
                  { id: 'story', label: 'Story (7)' },
                  { id: 'missions', label: 'Side Missions' },
                  { id: 'suits', label: 'Suits & Skills' },
                  { id: 'model', label: '3D Model' },
                  { id: 'controls', label: 'Controls' },
                  { id: 'audio', label: 'Audio' },
                  { id: 'credits', label: 'Credits' },
                ] as { id: PauseTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`armory-tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wider cursor-pointer ${
                    tab === t.id ? 'bg-[#dc2626] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto">
          {tab==='credits'&&<CreditsPanel/>}
          {tab === 'menu' && !isFromTitle && (
            <div className="flex flex-col gap-4">
              <button
                type="button"
                onClick={onResume}
                className="flex items-center justify-between px-5 py-3 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-xl font-bold tracking-wider uppercase cursor-pointer"
              >
                <span>Resume Patrol</span>
                <Play className="w-5 h-5 fill-current" />
              </button>

              {/* Live Graphics & Weather Preset Switcher */}
              <div className="p-4 bg-slate-900/90 border border-slate-800">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
                  Midtown Time of Day & Weather Graphics
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'sunset', label: 'Golden Sunset', Icon: Sun, desc: 'Warm Manhattan glow' },
                      { id: 'night', label: 'Neon Night', Icon: Moon, desc: 'Lit towers & bloom' },
                      { id: 'rain', label: 'Storm Rain', Icon: CloudRain, desc: 'Wet asphalt & rain' },
                    ] as const
                  ).map(({ id, label, Icon, desc }) => {
                    const active = weatherMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        data-testid={`weather-${id}`}
                        onClick={() => onSetWeather(id)}
                        className={`p-3 border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-950/80 border-sky-400 text-white'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-600 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon className={`w-4 h-4 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                          {active && <Check className="w-3.5 h-3.5 text-sky-400" />}
                        </div>
                        <div className="font-display text-base font-bold uppercase mt-1">{label}</div>
                        <div className="text-[11px] text-slate-400">{desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onSave}
                  className="flex items-center justify-between px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold cursor-pointer"
                >
                  <span>Save Progress</span>
                  <Save className="w-4 h-4 text-sky-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setTab('suits')}
                  className="flex items-center justify-between px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-sky-200 text-sm font-semibold cursor-pointer"
                >
                  <span>Suits & Skill Tree ({skillPoints} SP)</span>
                  <Shield className="w-4 h-4 text-sky-400" />
                </button>

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(2);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-emerald-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.2 Boss: Vulture (3D FBX)</span>
                    <Zap className="w-4 h-4 text-emerald-400" />
                  </button>
                )}

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(3);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.3 Boss: Rhino (3D FBX)</span>
                    <Shield className="w-4 h-4 text-amber-400" />
                  </button>
                )}

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(5);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-purple-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.5 Boss: Venom (3D GLB)</span>
                    <Crosshair className="w-4 h-4 text-purple-400" />
                  </button>
                )}

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(6);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/60 text-emerald-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.6 Boss: DR. DOOM (3D PBR)</span>
                    <Zap className="w-4 h-4 text-amber-400" />
                  </button>
                )}

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(7);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-rose-950/80 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.7 Boss: DARKSEID (Omega War)</span>
                    <Zap className="w-4 h-4 text-rose-400" />
                  </button>
                )}

                {mode === 'campaign' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToChapter(8);
                      onResume();
                    }}
                    className="flex items-center justify-between px-4 py-2.5 bg-lime-950/80 hover:bg-lime-900 border border-lime-500/60 text-lime-200 text-sm font-semibold cursor-pointer"
                  >
                    <span>Ch.8 Finale: ABOMINATION (Gamma)</span>
                    <Shield className="w-4 h-4 text-lime-400" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Restart Run</span>
                </button>
                <button
                  type="button"
                  onClick={onTitle}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-semibold cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  <span>Title Screen</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'story' && !isFromTitle && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-sky-300">
                  <BookOpen className="w-4 h-4" />
                  Campaign: Full 8-Chapter Saga — Vulture, Rhino, Venom, Doom, Darkseid & Abomination
                </span>
                <span>Select any chapter to deploy immediately</span>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {STORY_CHAPTERS.map((ch) => {
                  const isCurrent = ch.id === currentChapter;
                  return (
                    <div
                      key={ch.id}
                      className={`p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isCurrent
                          ? 'bg-[#152038] border-sky-400/80'
                          : 'bg-slate-900/85 border-slate-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono-tabular font-bold text-red-400">
                            {ch.code}
                          </span>
                          <span className="font-display text-lg font-extrabold uppercase tracking-wider text-white">
                            {ch.title}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-amber-300">
                            +{ch.xpReward} XP
                          </span>
                        </div>
                        <div className="text-xs text-sky-300 font-medium">
                          {ch.subtitle} · {ch.district}
                        </div>
                        <div className="text-xs text-slate-300 mt-0.5">{ch.objectiveSummary}</div>
                      </div>
                      <button
                        type="button"
                        data-testid={`chapter-jump-${ch.id}`}
                        onClick={() => {
                          onJumpToChapter(ch.id);
                          onResume();
                        }}
                        className="px-4 py-2 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-sm font-bold uppercase tracking-wider shrink-0 cursor-pointer"
                      >
                        {isCurrent ? 'Redeploy' : 'Play Chapter'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab==='missions'&&!isFromTitle&&<section className="space-y-4">
            <h2 className="text-2xl font-bold text-white">Mission journal</h2>
            {hud?.mode==='campaign'&&<div className="rounded-lg bg-slate-900 p-4 text-slate-200"><h3 className="font-bold text-white">{hud.mission.title}</h3><p className="text-sm">{hud.mission.objective}</p>{hud.mission.operation?.detail&&<p className="text-xs mt-2">{hud.mission.operation.detail}</p>}</div>}
            {hud?.sideActivity ? <>{hud.sideActivity&&<div data-testid="side-activity" className="mt-3 border-t border-slate-600 pt-2 text-left">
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
            </div>}</> : <p className="text-sm text-slate-300">Side missions and replay challenges are available in Free Swing. Resume your patrol or start Free Swing from the title screen.</p>}
          </section>}

          {tab === 'suits' && (
            <div className="flex flex-col gap-5">
              {onEquipArmor&&<section className="border-b border-slate-700 pb-3">
                <h3 className="text-xs uppercase tracking-wider text-sky-300">Flight armor · Iron Man &amp; Hulkbuster</h3>
                <div className="mt-2 flex flex-wrap gap-3">
                  {(['mark7','buster'] as const).map(id=><button key={id} type="button" data-testid={'equip-armor-'+id} onClick={()=>onEquipArmor(id)}
                    className="bg-slate-800 border border-slate-700 text-white hover:bg-red-700 px-4 py-2 font-bold cursor-pointer">
                    {id==='mark7'?'Iron Man Mark VII':'Hulkbuster Mark 44'}
                  </button>)}
                </div>
                {hud?.activeHero==='hulkbuster'&&<p role="status" className="mt-2 text-sm text-amber-200">{suitAssetStatus?.detail}</p>}
              </section>}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    Spider-Man Suit Wardrobe · Select a model
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SUIT_CATALOG.map((suit) => {
                    const equipped = activeSuit === suit.id && (!hud||hud.activeHero==='spiderman');
                    const loadState = equipped ? suitAssetStatus?.state : undefined;
                    return (
                      <div
                        key={suit.id}
                        className={`p-3.5 border flex flex-col justify-between gap-2.5 ${
                          equipped
                            ? 'bg-[#17223a] border-amber-400'
                            : 'bg-slate-900/90 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className="w-11 h-11 shrink-0 border border-slate-600"
                            style={{ background: suit.swatchCss }}
                          />
                          <div className="min-w-0">
                            <div className="font-display text-lg font-extrabold uppercase tracking-wider text-white leading-tight">
                              {suit.name}
                            </div>
                            <div className="text-[11px] text-slate-300 leading-snug mt-0.5">
                              {suit.tagline}
                            </div>
                          </div>
                        </div>

                        <div className="px-2.5 py-1.5 bg-slate-950/80 border border-slate-800 text-[11px]">
                          <span className="font-bold text-amber-300 uppercase">
                            Power: {suit.powerName}
                          </span>
                          <div className="text-slate-300 mt-0.5">{suit.powerDesc}</div>
                        </div>

                        <button
                          type="button"
                          data-testid={`equip-suit-${suit.id}`}
                          onClick={() => onEquipSuit(suit.id)}
                          className={`w-full py-1.5 font-display text-sm font-bold uppercase tracking-wider cursor-pointer ${
                            equipped
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-800 hover:bg-[#dc2626] text-white'
                          }`}
                        >
                          {equipped ? loadState === 'loading' ? 'Loading model…' : loadState === 'error' ? 'Retry model' : 'Equipped' : 'Equip Suit'}
                        </button>
                        {equipped && loadState === 'error' && <div className="text-xs text-red-300 break-words">{suitAssetStatus?.detail}</div>}
                        {suit.id === 'velocity_mk2' && <div className="text-xs text-slate-400">Recolor of the original animated Stark rig.</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 6-Node Skill Tree */}
              <div className="pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Hero Skill Tree
                  </span>
                  <span className="font-mono-tabular text-xs font-bold text-white bg-slate-800 px-2.5 py-1 border border-slate-700">
                    {skillPoints} Skill Points
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {SKILL_CATALOG.map((sk) => {
                    const owned = unlockedSkills.includes(sk.id);
                    const canBuy = !owned && skillPoints >= sk.cost;
                    return (
                      <div
                        key={sk.id}
                        className={`p-3 border flex flex-col justify-between gap-2 ${
                          owned
                            ? 'bg-emerald-950/40 border-emerald-500/70'
                            : 'bg-slate-900/90 border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between text-[10px] font-mono-tabular uppercase">
                            <span className="text-sky-400">{sk.category}</span>
                            <span className={owned ? 'text-emerald-300' : 'text-amber-300'}>
                              {owned ? 'UNLOCKED' : `${sk.cost} SP`}
                            </span>
                          </div>
                          <div className="font-display text-base font-bold uppercase text-white mt-0.5">
                            {sk.name}
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug mt-1">
                            {sk.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={owned || !canBuy}
                          data-testid={`unlock-skill-${sk.id}`}
                          onClick={() => onUnlockSkill(sk.id)}
                          className={`w-full py-1.5 text-xs font-bold uppercase tracking-wider ${
                            owned
                              ? 'bg-emerald-700/50 text-emerald-100 cursor-default'
                              : canBuy
                              ? 'bg-[#dc2626] hover:bg-[#ef4444] text-white cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {owned ? 'Active' : canBuy ? 'Unlock Skill' : 'Need 1 SP'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'model' && !isFromTitle && (
            <div className="flex flex-col gap-4">
              <div className="p-4 bg-slate-900/90 border border-slate-800">
                <div className="flex items-center gap-2 text-sky-300 font-display text-xl font-bold uppercase">
                  <Box className="w-5 h-5" />
                  <span>Custom 3D Hero Model Importer (.GLB / .GLTF)</span>
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Import any rigged or static humanoid <code>.glb</code> / <code>.gltf</code> 3D
                  model exported from Blender, Mixamo, Ready Player Me, or Sketchfab directly onto
                  the live hero controller. The engine automatically scales the mesh to 1.8m height,
                  enables PBR shadows, and plays embedded skeletal animations if present.
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={modelLoading}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-base font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{modelLoading ? 'Loading Model...' : 'Import .GLB / .GLTF File'}</span>
                  </button>

                  {hud?.customModelName && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearModel();
                        setModelStatus('Restored built-in sculpted Scarlet Weaver rig.');
                      }}
                      className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 text-red-400" />
                      <span>Reset to Default Rig</span>
                    </button>
                  )}
                </div>

                <div className="mt-3 text-xs font-mono-tabular text-slate-400">
                  Active 3D Mesh:{' '}
                  <span className="text-white font-bold">
                    {hud?.customModelName ?? 'Built-In Sculpted Scarlet Weaver (32+ Parts + Iron Arms)'}
                  </span>
                </div>

                {modelStatus && (
                  <div className="mt-3 px-3 py-2 bg-sky-950/70 border border-sky-500/60 text-xs text-sky-200">
                    {modelStatus}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab==='audio'&&<div data-testid="audio-settings" className="space-y-4">
            <p className="text-sm text-slate-300">Adjust the sound mix independently. Settings are saved on this device.</p>
            {([['master','Master'],['music','Music'],['effects','Combat & effects'],['ambience','Environment'],['dialogue','Dialogue']] as const).map(([key,label])=><label key={key} className="block text-sm">
              <span className="flex justify-between mb-1"><span>{label}</span><span>{Math.round(audio[key]*100)}%</span></span>
              <input data-testid={'audio-'+key} className="w-full accent-sky-400" type="range" min={0} max={100} step={5} value={Math.round(audio[key]*100)} onChange={e=>applyAudio({...audio,[key]:Number(e.target.value)/100})}/>
            </label>)}
            <label className="flex items-start gap-2 text-sm"><input data-testid="audio-local-voice" type="checkbox" checked={audio.localVoice} onChange={e=>applyAudio({...audio,localVoice:e.target.checked})}/><span>Use device speech for missing recordings. Subtitles remain available.</span></label>
            <button type="button" onClick={()=>applyAudio({...DEFAULT_AUDIO_SETTINGS})} className="px-4 py-2 border border-slate-600 text-sm">Reset audio defaults</button>
          </div>}

          {tab === 'controls' && (
            <div>
              <div className="mb-3 p-3 border border-slate-800 bg-slate-950/75 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-200">
                  <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Mobile Touch Controls</div>
                    <div className="text-[11px] text-slate-400">
                      Left thumbstick: Move · Drag screen: Camera · Right cluster: Swing, Attack, Web &amp; Gadgets
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1" data-testid="toggle-touch-controls">
                  {(['auto', 'on', 'off'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`touch-mode-${mode}`}
                      onClick={() => setTouchControlsMode(mode)}
                      className={`px-2.5 py-1 text-[11px] font-bold uppercase border cursor-pointer ${
                        touchMode === mode
                          ? 'bg-sky-600 border-sky-300 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {mode === 'auto' ? 'Auto' : mode === 'on' ? 'Always On' : 'Off'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mb-3 text-xs text-slate-300 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
                <span>
                  Mouse Left: Attack / Combo · Mouse Right: Web Swing · Keys 1–6: Instant Gadgets ·
                  Gamepad supported. Click any binding below to remap.
                </span>
              </div>
              <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-800 border border-slate-800 bg-slate-950/60">
                {BINDING_LABELS.map((item) => {
                  const isListening = listeningKey === item.key;
                  const code = bindings[item.key] || '';
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between px-3.5 py-2 text-xs"
                    >
                      <span className="text-slate-200 font-medium">{item.label}</span>
                      <button
                        type="button"
                        data-rebind="true"
                        onClick={() => setListeningKey(isListening ? null : item.key)}
                        className={`min-w-[84px] px-2.5 py-1 font-mono-tabular font-bold border cursor-pointer ${
                          isListening
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-600'
                        }`}
                      >
                        {isListening ? 'Press Key...' : formatKeyCode(code)}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const defaults = resetKeyBindings();
                    onUpdateBindings(defaults);
                    setListeningKey(null);
                  }}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Reset Defaults
                </button>

                <button
                  type="button"
                  onClick={onResume}
                  className="px-6 py-2 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display text-lg font-bold tracking-wider uppercase cursor-pointer"
                >
                  {isFromTitle ? 'Back to Title' : 'Resume Patrol'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
