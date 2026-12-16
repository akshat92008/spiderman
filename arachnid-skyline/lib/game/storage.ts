import { DEFAULT_KEY_BINDINGS, type KeyBindings, type SaveData,type CampaignCheckpoint } from './types';

import {normalizeSideRecords} from './sideActivities';
import {CAMPAIGN_OPERATIONS} from './campaignOperations';

const KEYS_STORAGE = 'arachnid_skyline_keybindings_v1';
const SAVE_STORAGE = 'arachnid_skyline_save_v1';

export function loadKeyBindings(): KeyBindings {
  if (typeof window === 'undefined') return { ...DEFAULT_KEY_BINDINGS };
  try {
    const raw = window.localStorage.getItem(KEYS_STORAGE);
    if (!raw) return { ...DEFAULT_KEY_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<KeyBindings>|null;
    const bindings={...DEFAULT_KEY_BINDINGS};
    if(parsed&&typeof parsed==='object')for(const key of Object.keys(bindings) as (keyof KeyBindings)[]){const value=parsed[key];if(typeof value==='string'&&value.length>0&&value.length<64)bindings[key]=value;}
    return bindings;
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

export function normalizeCampaignCheckpoint(value:unknown):CampaignCheckpoint|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Partial<CampaignCheckpoint>;
 if(!Number.isInteger(v.chapter)||!Number.isInteger(v.index)||v.chapter!<1||v.chapter!>7||v.index!<0||v.index!>CAMPAIGN_OPERATIONS[v.chapter!].length)return null;
 // Legacy Doom checkpoints already cleared Hulk; migrate old terminal index without replaying him.
 const end=CAMPAIGN_OPERATIONS[v.chapter!].length;
 if(v.chapter===6&&v.encounter==='doom_relay'&&v.index===end)return {chapter:6,index:end,encounter:'doom_relay'};
 if(v.chapter===6&&v.encounter==='doom'&&(v.index===4||v.index===end))return {chapter:6,index:end,encounter:'doom'};
 return {chapter:v.chapter!,index:v.index!};
}

const validStages:SaveData['highestMissionStage'][]=['swing_patrol','stop_crimes','volt_approach','volt_fight','harbor_siege','boss_approach','boss_fight','victory'];
const validSkills:SaveData['unlockedSkills']=['velocity_webs','impact_mastery','expanded_cells','titanium_weave','arc_capacitor','focus_surge'];
const finiteNonnegative=(value:unknown,fallback:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:fallback;
const integer=(value:unknown,fallback:number)=>Math.floor(finiteNonnegative(value,fallback));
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
    campaignCompleted:false,
    sideRecords:{},
    campaignCheckpoint:null,
    campaignPlaySeconds:0,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if(!parsed||typeof parsed!=='object')return fallback;
    return {
      ...fallback,
      bestScore:integer(parsed.bestScore,0),
      crimesClearedTotal:integer(parsed.crimesClearedTotal,0),
      bossDefeatedCount:integer(parsed.bossDefeatedCount,0),
      topSpeedMph:finiteNonnegative(parsed.topSpeedMph,0),
      savedAt:integer(parsed.savedAt,0),
      xp:integer(parsed.xp,0),
      skillPoints:integer(parsed.skillPoints,2),
      highestChapter:Math.min(7,Math.max(1,integer(parsed.highestChapter,1))) as SaveData['highestChapter'],
      highestMissionStage:validStages.includes(parsed.highestMissionStage!)?parsed.highestMissionStage!:fallback.highestMissionStage,
      activeHero:parsed.activeHero==='hulk'||parsed.activeHero==='hulkbuster'?parsed.activeHero:'spiderman',
      weatherMode:parsed.weatherMode==='night'||parsed.weatherMode==='rain'?parsed.weatherMode:'sunset',
      activeSuit: (['advanced_scarlet', 'advanced_suit', 'stealth_noir', 'iron_arachnid', 'brand_new_day', 'official_spider', 'friendly_neighborhood', 'brand_new_day_mff', 'spider_man_mcu', 'ps4_advanced'] as const).some(id => id === parsed.activeSuit) ? parsed.activeSuit! : fallback.activeSuit,
      unlockedSkills: Array.isArray(parsed.unlockedSkills) ? [...new Set(parsed.unlockedSkills.filter(s=>validSkills.includes(s)))] : [],
      campaignCompleted:parsed.campaignCompleted===true||(parsed.highestChapter===7&&parsed.highestMissionStage==='victory'),
      sideRecords:normalizeSideRecords(parsed.sideRecords),
      campaignCheckpoint:normalizeCampaignCheckpoint(parsed.campaignCheckpoint)??(parsed.highestChapter===6&&parsed.campaignCompleted===true?{chapter:7,index:0}:null),
      campaignPlaySeconds:finiteNonnegative(parsed.campaignPlaySeconds,0),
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
    bestScore:Math.max(existing.bestScore,finiteNonnegative(update.bestScore,0)),
    highestMissionStage:validStages.indexOf(update.highestMissionStage??existing.highestMissionStage)>validStages.indexOf(existing.highestMissionStage)?update.highestMissionStage!:existing.highestMissionStage,
    crimesClearedTotal:Math.max(existing.crimesClearedTotal,integer(update.crimesClearedTotal,0)),
    bossDefeatedCount:Math.max(existing.bossDefeatedCount,integer(update.bossDefeatedCount,0)),
    topSpeedMph:Math.max(existing.topSpeedMph,finiteNonnegative(update.topSpeedMph,0)),
    xp:Math.max(existing.xp??0,integer(update.xp,0)),
    highestChapter:Math.min(7,Math.max(existing.highestChapter??1,integer(update.highestChapter,1))) as SaveData['highestChapter'],
    campaignCompleted:existing.campaignCompleted===true||update.campaignCompleted===true,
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
