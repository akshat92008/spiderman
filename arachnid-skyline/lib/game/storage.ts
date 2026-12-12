import { DEFAULT_KEY_BINDINGS, type KeyBindings, type SaveData, type StoryChapterId } from './types';

const KEYS_STORAGE = 'arachnid_skyline_keybindings_v1';
const SAVE_STORAGE = 'arachnid_skyline_save_v1';

export function loadKeyBindings(): KeyBindings {
  if (typeof window === 'undefined') return { ...DEFAULT_KEY_BINDINGS };
  try {
    const raw = window.localStorage.getItem(KEYS_STORAGE);
    if (!raw) return { ...DEFAULT_KEY_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<KeyBindings>;
    return { ...DEFAULT_KEY_BINDINGS, ...parsed };
  } catch {
    return { ...DEFAULT_KEY_BINDINGS };
  }
}

export function saveKeyBindings(bindings: KeyBindings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS_STORAGE, JSON.stringify(bindings));
  } catch {
    // ignore quota errors
  }
}

export function resetKeyBindings(): KeyBindings {
  const defaults = { ...DEFAULT_KEY_BINDINGS };
  saveKeyBindings(defaults);
  return defaults;
}

export function loadSaveData(): SaveData {
  const fallback: SaveData = {
    bestScore: 0,
    highestMissionStage: 'swing_patrol',
    crimesClearedTotal: 0,
    bossDefeatedCount: 0,
    topSpeedMph: 0,
    savedAt: 0,
    xp: 0,
    skillPoints: 2,
    unlockedSkills: [],
    activeSuit: 'advanced_scarlet',
    activeHero: 'spiderman',
    weatherMode: 'sunset',
    highestChapter: 1,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...fallback,
      ...parsed,
      unlockedSkills: Array.isArray(parsed.unlockedSkills) ? parsed.unlockedSkills : [],
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(update: Partial<SaveData>): SaveData {
  const existing = loadSaveData();
  const merged: SaveData = {
    ...existing,
    ...update,
    bestScore: Math.max(existing.bestScore, update.bestScore ?? 0),
    topSpeedMph: Math.max(existing.topSpeedMph, update.topSpeedMph ?? 0),
    xp: Math.max(existing.xp ?? 0, update.xp ?? 0),
    highestChapter: Math.max(existing.highestChapter ?? 1, update.highestChapter ?? 1) as SaveData['highestChapter'],
    savedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVE_STORAGE, JSON.stringify(merged));
    } catch {
      // ignore quota errors
    }
  }
  return merged;
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'Escape') return 'Esc';
  return code;
}


// A checkpoint is a chapter boundary, not an in-combat world snapshot.
const CHECKPOINT_STORAGE = 'arachnid_skyline_campaign_checkpoint_v1';
export function loadCampaignCheckpoint(): StoryChapterId | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHECKPOINT_STORAGE);
    const chapter = raw === null ? null : Number(raw);
    return chapter !== null && Number.isInteger(chapter) && chapter >= 1 && chapter <= 6
      ? chapter as StoryChapterId : null;
  } catch { return null; }
}

export function saveCampaignCheckpoint(chapter: StoryChapterId | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (chapter === null) window.localStorage.removeItem(CHECKPOINT_STORAGE);
    else window.localStorage.setItem(CHECKPOINT_STORAGE, String(chapter));
  } catch { /* local storage may be unavailable */ }
}
