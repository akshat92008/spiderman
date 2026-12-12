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
import { loadKeyBindings, loadSaveData, loadCampaignCheckpoint } from '@/lib/game/storage';
import TitleScreen from './TitleScreen';
import GameHUD from './GameHUD';
import GadgetWheel from './GadgetWheel';
import PauseModal, { type PauseTab } from './PauseModal';
import EndModal from './EndModal';
import BossIntroOverlay from './BossIntroOverlay';
import StoryCinematicOverlay from './StoryCinematicOverlay';

export default function SpiderGameShell() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<GameScreenState>('title');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [buildings, setBuildings] = useState<BuildingAABB[]>([]);
  const [bindings, setBindings] = useState<KeyBindings>(DEFAULT_KEY_BINDINGS);
  const [bestScore, setBestScore] = useState<number>(0);
  const [checkpoint, setCheckpoint] = useState<StoryChapterId | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [titleControlsOpen, setTitleControlsOpen] = useState(false);
  const [pauseInitialTab, setPauseInitialTab] = useState<PauseTab>('menu');

  useEffect(() => {
    setBindings(loadKeyBindings());
    setBestScore(loadSaveData().bestScore);
    setCheckpoint(loadCampaignCheckpoint());
  }, []);

  const callbacksRef = useRef({
    onHudUpdate: (snap: HudSnapshot) => setHud(snap),
    onScreenChange: (next: GameScreenState, runSum?: RunSummary) => {
      setScreen(next);
      if (runSum) setSummary(runSum);
      setBestScore(loadSaveData().bestScore);
    setCheckpoint(loadCampaignCheckpoint());
    },
    onOpenArmory: () => {
      setPauseInitialTab('suits');
    },
  });

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new GameEngine(mountRef.current, {
      onHudUpdate: (snap) => callbacksRef.current.onHudUpdate(snap),
      onScreenChange: (next, sum) => callbacksRef.current.onScreenChange(next, sum),
      onOpenArmory: () => callbacksRef.current.onOpenArmory(),
    });
    engineRef.current = engine;
    const cityBuildings = engine.getCityLayout().buildings;
    const id = window.setTimeout(() => setBuildings(cityBuildings), 0);

    // Support ?autostart=1 and optional ?weather=night|rain & ?chapter=3|5 for instant launches
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const modeParam = params.get('mode') === 'freeswing' ? 'freeswing' : 'campaign';
      engine.startGame(modeParam);
      const weatherParam = params.get('weather');
      if (weatherParam === 'sunset' || weatherParam === 'night' || weatherParam === 'rain') {
        engine.setWeatherMode(weatherParam);
      }
      const suitParam = params.get('suit');
      if (
        suitParam === 'advanced_scarlet' ||
        suitParam === 'stealth_noir' ||
        suitParam === 'iron_arachnid' ||
        suitParam === 'velocity_mk2'
      ) {
        engine.equipSuit(suitParam);
      }
      const heroParam = params.get('hero');
      if (heroParam === 'spiderman' || heroParam === 'hulk' || heroParam === 'hulkbuster') {
        engine.setPlayableHero(heroParam, false);
      }
      const chapParam = Number(params.get('chapter'));
      if (chapParam >= 1 && chapParam <= 6) {
        const skipIntro = params.get('skipintro') === '1';
        engine.jumpToChapter(chapParam as StoryChapterId, skipIntro);
      }
    }

    return () => {
      window.clearTimeout(id);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback((mode: GameMode, resumeCheckpoint = false) => {
    setTitleControlsOpen(false);
    setPauseInitialTab('menu');
    setSummary(null);
    engineRef.current?.startGame(mode, resumeCheckpoint);
  }, []);

  const handleResume = useCallback(() => {
    setPauseInitialTab('menu');
    engineRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    setPauseInitialTab('menu');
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
    engineRef.current?.startGame(hud?.mode ?? 'campaign');
  }, [hud?.mode]);

  const handleRetry = useCallback(() => {
    setSummary(null);
    engineRef.current?.startGame(hud?.mode ?? 'campaign', summary?.outcome === 'defeat');
  }, [hud?.mode, summary?.outcome]);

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

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b101b]">
      {/* Dedicated Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Title Screen */}
      {screen === 'title' && !titleControlsOpen && (
        <TitleScreen
          bestScore={bestScore}
          checkpoint={checkpoint}
          bindings={bindings}
          onStart={handleStart}
          onOpenControls={() => setTitleControlsOpen(true)}
        />
      )}

      {/* Title Screen Controls Modal */}
      {screen === 'title' && titleControlsOpen && (
        <PauseModal
          mode="campaign"
          hud={hud}
          bindings={bindings}
          initialTab="controls"
          isFromTitle
          onResume={() => setTitleControlsOpen(false)}
          onRestart={() => {}}
          onTitle={() => setTitleControlsOpen(false)}
          onSave={() => {}}
          onJumpToChapter={() => {}}
          onEquipSuit={() => {}}
          onUnlockSkill={() => {}}
          onSetWeather={() => {}}
          onUploadModel={async () => {}}
          onClearModel={() => {}}
          onUpdateBindings={handleUpdateBindings}
        />
      )}

      {screen === 'playing' && hud?.storyCinematic && (
        <StoryCinematicOverlay scene={hud.storyCinematic} onSkip={handleSkipIntro} />
      )}

      {/* PlayStation-Style Widescreen Villain Entrance Cutscene */}
      {screen === 'playing' && hud?.cinematicIntro?.active && (
        <BossIntroOverlay intro={hud.cinematicIntro} onSkip={handleSkipIntro} />
      )}

      {/* Live Playing HUD (hidden cleanly during widescreen villain entrance cutscene) */}
      {screen === 'playing' && hud && !hud.cinematicIntro?.active && !hud.storyCinematic && (
        <GameHUD
          hud={hud}
          buildings={buildings}
          bindings={bindings}
          onPause={handlePause}
          onOpenArmory={handleOpenArmory}
          onOpenWheel={handleOpenWheel}
          onRestart={handleRestart}
          onToggleMute={handleToggleMute}
          onSelectHero={handleSelectHero}
        />
      )}

      {/* Slow-Motion Radial Spider-Gadget Wheel */}
      {screen === 'playing' && hud && hud.gadgetWheelOpen && !hud.cinematicIntro?.active && !hud.storyCinematic && (
        <GadgetWheel
          activeGadget={hud.activeGadget}
          gadgets={hud.gadgets}
          onSelect={handleSelectGadget}
          onClose={handleCloseWheel}
        />
      )}

      {/* Pause & Hero Armory Hub */}
      {screen === 'paused' && (
        <PauseModal
          mode={hud?.mode ?? 'campaign'}
          hud={hud}
          bindings={bindings}
          initialTab={pauseInitialTab}
          onResume={handleResume}
          onRestart={handleRestart}
          onTitle={handleTitle}
          onSave={handleSave}
          onJumpToChapter={handleJumpToChapter}
          onEquipSuit={handleEquipSuit}
          onUnlockSkill={handleUnlockSkill}
          onSetWeather={handleSetWeather}
          onUploadModel={handleUploadModel}
          onClearModel={handleClearModel}
          onUpdateBindings={handleUpdateBindings}
        />
      )}

      {/* Victory / Game Over Modal */}
      {screen === 'gameover' && summary && (
        <EndModal summary={summary} onPlayAgain={handleRetry} onTitle={handleTitle} />
      )}
    </main>
  );
}
