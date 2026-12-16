'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from '@/lib/engine/GameEngine';
import type {
  BuildingAABB,
  GadgetId,
  GameMode,
  GameScreenState,
  HudSnapshot,
  KeyBindings,
  PlayableHeroId,
  RunSummary,
  SkillId,
  StoryChapterId,
  SuitId,
  WeatherMode,
} from '@/lib/game/types';
import { DEFAULT_KEY_BINDINGS } from '@/lib/game/types';
import { SUIT_CATALOG } from '@/lib/game/gadgetsAndStory';
import { loadKeyBindings, loadSaveData } from '@/lib/game/storage';
import TitleScreen from './TitleScreen';
import { FanNotice, StudioIntro } from './StartupPresentation';
import { useTitleMusic } from './useTitleMusic';
import GameHUD from './GameHUD';
import MobileControls from './MobileControls';
import CityMap from './CityMap';
import type {NavigationPin} from '@/lib/game/cityNavigation';
import GadgetWheel from './GadgetWheel';
import PauseModal, { type PauseTab } from './PauseModal';
import EndModal from './EndModal';
import BossIntroOverlay from './BossIntroOverlay';
import PerformanceCapture from './PerformanceCapture';
import { getAssetStatus, type AssetStatusMap } from '@/lib/engine/assetStatus';

export default function SpiderGameShell() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [assetStatus, setAssetStatus] = useState<AssetStatusMap>(getAssetStatus);
  useEffect(() => {
    const update = () => setAssetStatus(getAssetStatus());
    window.addEventListener('skyline-asset-status', update);
    update();
    return () => window.removeEventListener('skyline-asset-status', update);
  }, []);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<GameScreenState>('title');
  const [startup,setStartup]=useState<'loading'|'disclaimer'|'studio'|'ready'>('loading');
  const introPending=startup!=='ready';
  const menuMusic=useTitleMusic((startup==='ready'||startup==='studio')&&screen==='title',startup==='studio');
  const finishStudioIntro=useCallback(()=>setStartup('ready'),[]);
  const acceptNotice=useCallback(()=>{
    menuMusic.prime();
    try{sessionStorage.setItem('fz-fan-notice-v1','1');}catch{}
    setStartup(window.matchMedia('(prefers-reduced-motion: reduce)').matches?'ready':'studio');
  },[menuMusic.prime]);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    // Explicit development/test and internal mission deep links retain their existing fast path.
    if(params.get('autostart')==='1'||params.get('skipstudio')==='1'){setStartup('ready');return;}
    let accepted=false;try{accepted=sessionStorage.getItem('fz-fan-notice-v1')==='1';}catch{}
    setStartup(accepted?(window.matchMedia('(prefers-reduced-motion: reduce)').matches?'ready':'studio'):'disclaimer');
  },[]);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [buildings, setBuildings] = useState<BuildingAABB[]>([]);
  const [mapOpen,setMapOpen]=useState(false);
  const [navigation,setNavigation]=useState<NavigationPin|null>(null);
  const [manhattanPreview, setManhattanPreview] = useState(false);
  const [interiorMode,setInteriorMode]=useState(false);
  const [bindings, setBindings] = useState<KeyBindings>(DEFAULT_KEY_BINDINGS);
  const [bestScore, setBestScore] = useState<number>(0);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [titleControlsOpen, setTitleControlsOpen] = useState(false);
  const [titleTab,setTitleTab]=useState<PauseTab>('suits');
  const [pauseInitialTab, setPauseInitialTab] = useState<PauseTab>('menu');

  useEffect(() => {
    setBindings(loadKeyBindings());
    setBestScore(loadSaveData().bestScore);
  }, []);

  const callbacksRef = useRef({
    onHudUpdate: (snap: HudSnapshot) => setHud(snap),
    onScreenChange: (next: GameScreenState, runSum?: RunSummary) => {
      setScreen(next);
      if(next!=='paused')setMapOpen(false);
      if (runSum) setSummary(runSum);
      setBestScore(loadSaveData().bestScore);
    },
    onOpenArmory: () => {
      setPauseInitialTab('suits');
    },
  });

  useEffect(() => {
    if (introPending || !mountRef.current) return;
    const engine = new GameEngine(mountRef.current, {
      onHudUpdate: (snap) => {callbacksRef.current.onHudUpdate(snap);const layout=engineRef.current?.getCityLayout();if(layout){setBuildings(previous=>previous===layout.buildings?previous:layout.buildings);setInteriorMode(Boolean(layout.interiorKind));}},
      onScreenChange: (next, sum) => callbacksRef.current.onScreenChange(next, sum),
      onOpenArmory: () => callbacksRef.current.onOpenArmory(),
      onOpenMap:()=>setMapOpen(true),
    });
    engineRef.current = engine;
    const cityBuildings = engine.getCityLayout().buildings;
    const id = window.setTimeout(() => setBuildings(cityBuildings), 0);

    // Support ?autostart=1 and optional ?weather=night|rain & ?chapter=3|5 for instant launches
    const params = new URLSearchParams(window.location.search);
    setManhattanPreview(engine.getCityLayout().mapKind==='manhattan-preview');
    setInteriorMode(['warehouse','laboratory','sewer','hideout'].includes(params.get('interior')||''));
    if (params.get('autostart') === '1') {
      const modeParam = params.get('mode') === 'freeswing' ? 'freeswing' : 'campaign';
      engine.startGame(modeParam,modeParam==='campaign'&&params.get('resume')==='1');
      const weatherParam = params.get('weather');
      if (weatherParam === 'sunset' || weatherParam === 'night' || weatherParam === 'rain') {
        engine.setWeatherMode(weatherParam);
      }
      const suitParam = params.get('suit');
      const selectedSuit = SUIT_CATALOG.find(s => s.id === suitParam);
      if (selectedSuit) engine.equipSuit(selectedSuit.id);
      const heroParam = params.get('hero');
      if (heroParam === 'spiderman' || heroParam === 'hulk' || heroParam === 'hulkbuster') {
        engine.setPlayableHero(heroParam, false);
      }
      const chapParam = Number(params.get('chapter'));
      if (chapParam >= 1 && chapParam <= 7) {
        const skipIntro = params.get('skipintro') === '1';
        engine.jumpToChapter(chapParam as StoryChapterId, skipIntro);
      }
    }

    return () => {
      window.clearTimeout(id);
      engine.dispose();
      engineRef.current = null;
    };
  }, [introPending]);

  const handleStart = useCallback((mode: GameMode,resume=false) => {
    menuMusic.stop();
    setNavigation(null);engineRef.current?.setNavigationTarget(null);
    setTitleControlsOpen(false);
    setPauseInitialTab('menu');
    setSummary(null);
    engineRef.current?.startGame(mode,resume);
  }, [menuMusic.stop]);

  const handleResume = useCallback(() => {
    setPauseInitialTab('menu');
    engineRef.current?.resumeGame();
  }, []);

  const handleOpenMap=useCallback(()=>{engineRef.current?.pauseGame();setMapOpen(true);},[]);
  const handleNavigation=useCallback((target:NavigationPin|null)=>{setNavigation(target);engineRef.current?.setNavigationTarget(target);},[]);
  const handlePause = useCallback(() => {
    setPauseInitialTab('menu');
    engineRef.current?.pauseGame();
  }, []);

  const handleOpenMissions = useCallback(() => {
    setPauseInitialTab('missions');
    engineRef.current?.pauseGame();
  }, []);
  const handleOpenArmory = useCallback(() => {
    setPauseInitialTab('suits');
    engineRef.current?.pauseGame();
  }, []);

  const handleOpenWheel = useCallback(() => {
    engineRef.current?.setGadgetWheelOpen(true);
  }, []);

  const handleCloseWheel = useCallback(() => {
    engineRef.current?.setGadgetWheelOpen(false);
  }, []);

  const handleSelectGadget = useCallback((id: GadgetId) => {
    engineRef.current?.selectGadget(id);
  }, []);

  const handleRestart = useCallback(() => {
    setSummary(null);
    engineRef.current?.startGame(hud?.mode ?? 'campaign',hud?.mode==='campaign');
  }, [hud?.mode]);

  const handleTitle = useCallback(() => {
    setTitleControlsOpen(false);
    setSummary(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleSave = useCallback(() => {
    engineRef.current?.saveGameNow();
  }, []);

  const handleJumpToChapter = useCallback((chapter: StoryChapterId) => {
    engineRef.current?.jumpToChapter(chapter);
  }, []);

  const handleEquipSuit = useCallback((suitId: SuitId) => {
    engineRef.current?.equipSuit(suitId);
  }, []);

  const handleUnlockSkill = useCallback((skillId: SkillId) => {
    engineRef.current?.unlockSkill(skillId);
  }, []);

  const handleSetWeather = useCallback((weather: WeatherMode) => {
    engineRef.current?.setWeatherMode(weather);
  }, []);

  const handleUploadModel = useCallback(async (file: File) => {
    await engineRef.current?.loadCustomHeroModel(file);
  }, []);

  const handleClearModel = useCallback(() => {
    engineRef.current?.clearCustomHeroModel();
  }, []);

  const handleUpdateBindings = useCallback((next: KeyBindings) => {
    setBindings(next);
    engineRef.current?.updateKeyBindings(next);
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipCinematicIntro();
  }, []);

  const handleSelectHero = useCallback((heroId: PlayableHeroId) => {
    engineRef.current?.setPlayableHero(heroId, true);
  }, []);

  const debugAssets=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('debugAssets')==='1';
  const visibleAssetIssues=Object.entries(assetStatus).filter(([key,a])=>a.state==='error'||a.state==='loading'&&(debugAssets||key==='city'||key==='hero'));
  return (
    <main className="relative w-screen overflow-hidden bg-[#0b101b]" style={{height:"100dvh",overscrollBehavior:"none"}}>
      {/* Dedicated Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />
      <PerformanceCapture/>
      {startup==='loading'&&<div className="fixed inset-0 z-[200] bg-black"/>}
      {startup==='disclaimer'&&<FanNotice onContinue={acceptNotice}/>}
      {startup==='studio'&&<StudioIntro onComplete={finishStudioIntro}/>}

      {(screen === 'playing' || screen === 'title') && visibleAssetIssues.length>0 && (
        <div data-testid="asset-status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] max-w-[90vw] rounded-md border border-slate-500/80 bg-slate-950/95 px-4 py-2 text-xs text-white shadow-xl pointer-events-none">
          <div className="font-bold tracking-wider text-amber-300">3D ASSET STREAMING</div>
          {visibleAssetIssues.map(([key, a]) => <div key={key} className={a.state === 'error' ? 'text-red-300' : 'text-slate-300'}>{key}: {a.state} — {a.detail}</div>)}
          {Object.values(assetStatus).some(a => a.state === 'error') && <div className="text-slate-400">A supplied asset failed to load. Reload to retry; errors are not hidden.</div>}
        </div>
      )}

      {manhattanPreview && screen === 'title' && (
        <div className="fixed bottom-2 left-2 z-[100] hidden sm:block bg-slate-950/90 text-white text-[11px] px-2 py-1 rounded">

          NYC · <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · <a className="underline" href="https://github.com/alexandriax/nycroam" target="_blank" rel="noreferrer">NYC Roam</a> · <a className="underline" href="/?map=legacy">Original campaign</a>
          {' · '}<a className="underline" href="/?autostart=1&mode=freeswing&interior=warehouse&encounter=1">Warehouse</a>{' · '}<a className="underline" href="/?autostart=1&mode=freeswing&interior=laboratory&encounter=1">Lab</a>{' · '}<a className="underline" href="/?autostart=1&mode=freeswing&interior=sewer&encounter=1">Sewer</a>{' · '}<a className="underline" href="/?autostart=1&mode=freeswing&interior=hideout&encounter=1">Hideout</a>
        </div>
      )}

      {/* Title Screen */}
      {!introPending && screen === 'title' && !titleControlsOpen && (
        <TitleScreen
          bestScore={bestScore}
          bindings={bindings}
          legacyMap={!manhattanPreview}
          onStart={handleStart}
          onOpenControls={() => {setTitleTab('suits');setTitleControlsOpen(true);}}
          onOpenCredits={() => {setTitleTab('credits');setTitleControlsOpen(true);}}
          musicOn={menuMusic.playing}
          onToggleMusic={menuMusic.toggle}
        />
      )}

      {/* Title Screen Controls Modal */}
      {!introPending && screen === 'title' && titleControlsOpen && (
        <PauseModal
          mode="campaign"
          hud={hud}
          bindings={bindings}
          initialTab={titleTab}
          isFromTitle
          onResume={() => setTitleControlsOpen(false)}
          onRestart={() => {}}
          onTitle={() => setTitleControlsOpen(false)}
          onSave={() => {}}
          onJumpToChapter={() => {}}
          onEquipSuit={handleEquipSuit}
          onEquipArmor={choice=>engineRef.current?.equipArmor(choice)}
          suitAssetStatus={assetStatus.hero}
          onUnlockSkill={() => {}}
          onSetWeather={() => {}}
          onUploadModel={async () => {}}
          onClearModel={() => {}}
          onUpdateBindings={handleUpdateBindings}
          onAudioSettings={next=>{engineRef.current?.setAudioSettings(next);menuMusic.applySettings(next);}}
        />
      )}

      {/* PlayStation-Style Widescreen Villain Entrance Cutscene */}
      {screen === 'playing' && hud?.cinematicIntro?.active && (
        <BossIntroOverlay intro={hud.cinematicIntro} onSkip={handleSkipIntro} />
      )}

      {/* Live Playing HUD (hidden cleanly during widescreen villain entrance cutscene) */}
      {screen === 'playing' && hud && !hud.cinematicIntro?.active && (
        <GameHUD
          hud={hud}
          buildings={buildings}
          bindings={bindings}
          onPause={handlePause}
          onOpenMissions={handleOpenMissions}
          onOpenMap={interiorMode?undefined:handleOpenMap}
          navigation={interiorMode?null:navigation}
          onOpenArmory={handleOpenArmory}
          onOpenWheel={handleOpenWheel}
          onRestart={handleRestart}
          onToggleMute={handleToggleMute}
          onSelectHero={handleSelectHero}
        />
      )}

      {interiorMode&&(screen==='playing'||screen==='paused')&&<div className="fixed left-1/2 top-24 -translate-x-1/2 z-[110] flex flex-col items-center gap-1 pointer-events-none"><button type="button" data-testid="interior-exit" onClick={()=>engineRef.current?.exitInterior()} className="pointer-events-auto rounded border border-emerald-400 bg-slate-950/95 px-4 py-2 text-xs font-bold text-emerald-200 shadow-lg hover:bg-emerald-950">RETURN TO MANHATTAN [O]</button><span className="rounded bg-slate-950/80 px-2 py-1 text-[10px] text-white">Or hold X at the green exit door</span></div>}

      {screen==='playing'&&hud&&!hud.cinematicIntro?.active&&!hud.gadgetWheelOpen&&<MobileControls hero={hud.activeHero} onMove={(x,z)=>engineRef.current?.setTouchMove(x,z)} onLook={(x,y)=>engineRef.current?.touchLook(x,y)} onAction={(action,down)=>engineRef.current?.setTouchAction(action,down)} onReset={()=>engineRef.current?.resetTouchInput()} onGadget={handleOpenWheel}/>}

      {/* Slow-Motion Radial Spider-Gadget Wheel */}
      {screen === 'playing' && hud && hud.gadgetWheelOpen && !hud.cinematicIntro?.active && (
        <GadgetWheel
          activeGadget={hud.activeGadget}
          gadgets={hud.gadgets}
          onSelect={handleSelectGadget}
          onClose={handleCloseWheel}
        />
      )}

      {/* Pause & Hero Armory Hub */}
      {screen==='paused'&&mapOpen&&hud&&engineRef.current&&<CityMap hud={hud} city={engineRef.current.getCityLayout()} navigation={navigation} onNavigate={handleNavigation} onClose={handleResume}/>}
      {screen === 'paused' && !mapOpen && (
        <PauseModal
          mode={hud?.mode ?? 'campaign'}
          hud={hud}
          bindings={bindings}
          initialTab={pauseInitialTab}
          onSideActivity={(action,id)=>engineRef.current?.controlSideActivity(action,id)}
          onResume={handleResume}
          onRestart={handleRestart}
          onTitle={handleTitle}
          onSave={handleSave}
          onJumpToChapter={handleJumpToChapter}
          onEquipSuit={handleEquipSuit}
          onEquipArmor={choice=>engineRef.current?.equipArmor(choice)}
          suitAssetStatus={assetStatus.hero}
          onUnlockSkill={handleUnlockSkill}
          onSetWeather={handleSetWeather}
          onUploadModel={handleUploadModel}
          onClearModel={handleClearModel}
          onUpdateBindings={handleUpdateBindings}
          onAudioSettings={next=>engineRef.current?.setAudioSettings(next)}
        />
      )}

      {/* Victory / Game Over Modal */}
      {screen === 'gameover' && summary && (
        <EndModal summary={summary} onPlayAgain={handleRestart} onTitle={handleTitle} onPatrol={()=>handleStart('freeswing')} />
      )}
    </main>
  );
}

