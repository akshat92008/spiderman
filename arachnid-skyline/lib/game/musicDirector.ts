import type {BossKind,WeatherMode} from './types';
export const MUSIC_CUES = {
 traversal:['traversal','manhattan','manhattan_alt_1','manhattan_alt_2','manhattan_alt_3'],
 night:['night_patrol'],rain:['rain_exploration'],sunset:['manhattan','sunset','dawn','manhattan_alt_1','manhattan_alt_2','manhattan_alt_3'],
 combat:['street_combat'],pursuit:['pursuit'],rescue:['rescue'],recon:['stealth'],
 vulture:['talon'],rhino:['shockwave'],venom:['symbiosis'],hulk:['colossus'],shocker:['shockwave','pursuit'],lizard:['symbiosis','street_combat'],
 doom:['sovereign','doom','doom_alt_1','doom_alt_2'],darkseid:['final_stand','boss'],abomination:['colossus','boss'],final:['final_stand','boss'],
} as const;
export type MusicCue=keyof typeof MUSIC_CUES|'none';
export interface MusicContext {playing:boolean;boss:BossKind|null;bossPhase:number;bossMaxPhases:number;cinematic:boolean;threat:boolean;weather:WeatherMode;swinging:boolean;objective?:'recon'|'combat'|'intercept'|'rescue'|'stealth'|'puzzle'|'pursuit'}
export function chooseMusicCue(c:MusicContext):MusicCue{
 if(!c.playing)return 'none';
 if(c.boss)return c.bossPhase>=c.bossMaxPhases&&!c.cinematic?'final':c.boss;
 if(c.threat)return 'combat';
 if(c.objective==='rescue')return 'rescue';
 if(c.objective==='intercept'||c.objective==='pursuit')return 'pursuit';
 if(c.objective==='recon'||c.objective==='stealth'||c.objective==='puzzle')return 'recon';
 if(c.weather==='night')return 'night';
 if(c.weather==='rain')return 'rain';
 return c.swinging?'traversal':'sunset';
}
export function musicVolume(cue:MusicCue,dialogue:boolean,cinematic:boolean):number{
 if(cue==='none')return 0;
 const base=cue==='final'||cue==='doom'?.27:.23;
 return base*(dialogue?.43:1)*(cinematic?.78:1);
}
/** Combat enters immediately, but does not switch off on every dodge or brief gap. */
export function combatMusicUntil(now:number,previous:number,threat:boolean):number{return threat?now+6:previous;}
export function moveVolume(current:number,target:number,dt:number,seconds=1.3):number{
 const delta=Math.max(0,Math.min(.1,dt))*.3/seconds;
 return current<target?Math.min(target,current+delta):Math.max(target,current-delta);
}

/** Urgent cues supersede calm exploration immediately; calm cue changes settle first. */
export function stabilizeMusicCue(current:MusicCue,next:MusicCue,age:number):MusicCue{
 const calm:MusicCue[]=['traversal','sunset','rain','night'];
 return calm.includes(current)&&calm.includes(next)&&age<3?current:next;
}
