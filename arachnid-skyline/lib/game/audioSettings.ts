export interface AudioSettings{master:number;music:number;effects:number;ambience:number;dialogue:number;localVoice:boolean}
export const DEFAULT_AUDIO_SETTINGS:AudioSettings={master:1,music:1,effects:1,ambience:1,dialogue:1,localVoice:false};
const KEY='skyline-audio-settings-v1';
export function normalizeAudioSettings(value:unknown):AudioSettings{
 const o=value&&typeof value==='object'?value as Partial<AudioSettings>:{};
 const level=(key:Exclude<keyof AudioSettings,'localVoice'>)=>typeof o[key]==='number'&&Number.isFinite(o[key])?Math.max(0,Math.min(1,o[key]!)):DEFAULT_AUDIO_SETTINGS[key];
 return {master:level('master'),music:level('music'),effects:level('effects'),ambience:level('ambience'),dialogue:level('dialogue'),localVoice:typeof o.localVoice==='boolean'?o.localVoice:false};
}
export function loadAudioSettings():AudioSettings{
 if(typeof window==='undefined')return {...DEFAULT_AUDIO_SETTINGS};
 try{const raw=window.localStorage.getItem(KEY);return raw?normalizeAudioSettings(JSON.parse(raw)):{...DEFAULT_AUDIO_SETTINGS,localVoice:window.localStorage.getItem('skyline-spoken-comms')==='1'};}catch{return {...DEFAULT_AUDIO_SETTINGS};}
}
export function saveAudioSettings(value:AudioSettings):AudioSettings{
 const next=normalizeAudioSettings(value);if(typeof window!=='undefined')try{window.localStorage.setItem(KEY,JSON.stringify(next));window.localStorage.setItem('skyline-spoken-comms',next.localVoice?'1':'0');}catch{}
 return next;
}
export function audioChannelGain(s:AudioSettings,channel:'music'|'effects'|'ambience'|'dialogue',muted=false){return muted?0:s.master*s[channel];}
