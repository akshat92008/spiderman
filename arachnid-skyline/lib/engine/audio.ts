/**
 * PlayStation-grade Hybrid Sound Engine combining real MP3 orchestral soundtrack,
 * Manhattan ambience, and hero/villain SFX from /public/audio/ with ultra-low-latency
 * Web Audio synthesis & velocity-reactive skyline wind.
 */

import {citySoundMix} from '../game/cityImmersion';
import {loadAudioSettings,saveAudioSettings,audioChannelGain,type AudioSettings} from '../game/audioSettings';

import { MUSIC_CUES,musicVolume,moveVolume,type MusicCue } from '../game/musicDirector';
import type {CommsMessage} from '../game/types';
export type MusicTrackId = MusicCue;

type SfxKey =
  | 'cutscene_sting'
  | 'web_thwip'
  | 'repulsor'
  | 'hulk_smash'
  | 'hulk_roar'
  | 'hulk_clap'
  | 'doom_blast'
  | 'doom_shield'
  | 'punch_medium'
  | 'punch_heavy'
  | 'footstep_1'
  | 'footstep_2';

const SFX_URLS: Record<SfxKey, string> = {
  cutscene_sting: '/audio/sfx_cutscene_sting.mp3',
  web_thwip: '/audio/sfx_web_thwip.mp3',
  repulsor: '/audio/sfx_repulsor.mp3',
  hulk_smash: '/audio/sfx_hulk_smash.mp3',
  hulk_roar: '/audio/sfx_hulk_roar.mp3',
  hulk_clap: '/audio/sfx_hulk_clap.mp3',
  doom_blast: '/audio/sfx_doom_blast.mp3',
  doom_shield: '/audio/sfx_doom_shield.mp3',
  punch_medium: '/audio/vendor/kenney/punch_medium.ogg',
  punch_heavy: '/audio/vendor/kenney/punch_heavy.ogg',
  footstep_1: '/audio/vendor/kenney/footstep_1.ogg',
  footstep_2: '/audio/vendor/kenney/footstep_2.ogg',
};

export class ProceduralAudio {
  private stepTimer = 0;
  private stepIndex = 0;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private environmentGain:GainNode|null=null;
  private settings=loadAudioSettings();
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private trafficGain:GainNode|null=null;
  private crowdGain:GainNode|null=null;
  private streetGain = .14;
  private muted = false;
  private initialized = false;

  private sfxBuffers = new Map<SfxKey, AudioBuffer>();
  private sfxLoadingStarted = false;
  private activeTrack: MusicTrackId = 'none';
  private musicElements: Partial<Record<Exclude<MusicTrackId, 'none'>, HTMLAudioElement>> = {};
  private ambienceEl: HTMLAudioElement | null = null;
  private dialogueActive=false;
  private cinematicActive=false;
  private speechEnabled=false;
  private speechId='';
  private voicePlaying=false;
  private voiceManifest:Record<string,string>={};
  private voiceEl:HTMLAudioElement|null=null;
  private voiceManifestReady=false;
  private utterance:SpeechSynthesisUtterance|null=null;
  private lastSfx=new Map<SfxKey,number>();
  private liveSources=new Set<AudioBufferSourceNode>();

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.syncMusicPlayback();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = .48*audioChannelGain(this.settings,'effects',this.muted);
      const limiter=this.ctx.createDynamicsCompressor();
      limiter.threshold.value=-12;limiter.knee.value=12;limiter.ratio.value=5;limiter.attack.value=.004;limiter.release.value=.18;
      this.masterGain.connect(limiter);limiter.connect(this.ctx.destination);
      this.environmentGain=this.ctx.createGain();this.environmentGain.gain.value=.48*audioChannelGain(this.settings,'ambience',this.muted);this.environmentGain.connect(limiter);

      // Continuous velocity-modulated skyline wind noise bed
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const out = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        out[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 1.4;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.014;

      noise.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.environmentGain);
      const rainFilter=this.ctx.createBiquadFilter();rainFilter.type='highpass';rainFilter.frequency.value=1600;
      this.rainGain=this.ctx.createGain();this.rainGain.gain.value=0;
      noise.connect(rainFilter);rainFilter.connect(this.rainGain);this.rainGain.connect(this.environmentGain);
      const tf=this.ctx.createBiquadFilter();tf.type='lowpass';tf.frequency.value=170;const cf=this.ctx.createBiquadFilter();cf.type='bandpass';cf.frequency.value=780;cf.Q.value=.8;
      this.trafficGain=this.ctx.createGain();this.crowdGain=this.ctx.createGain();this.trafficGain.gain.value=this.crowdGain.gain.value=0;noise.connect(tf);tf.connect(this.trafficGain);this.trafficGain.connect(this.environmentGain);noise.connect(cf);cf.connect(this.crowdGain);this.crowdGain.connect(this.environmentGain);
      noise.start();

      // Prepare looping NYC ambience + dynamic orchestral music elements
      this.ambienceEl = new Audio('/audio/ambience_nyc.mp3');
      this.ambienceEl.loop = true;
      this.ambienceEl.volume = .14*audioChannelGain(this.settings,'ambience',this.muted);
      this.ambienceEl.preload = 'none';

      // Cues are created on demand; only active/fading tracks play.
      this.settings=loadAudioSettings();this.speechEnabled=this.settings.localVoice;
      this.loadVoiceManifest();

      this.initialized = true;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.preloadSfxBuffers();
      this.syncMusicPlayback();
    } catch {
      // AudioContext unavailable in headless or restricted context
    }
  }

  private preloadSfxBuffers(): void {
    if (this.sfxLoadingStarted || !this.ctx) return;
    this.sfxLoadingStarted = true;
    const ctx = this.ctx;
    (Object.keys(SFX_URLS) as SfxKey[]).forEach((key) => {
      fetch(SFX_URLS[key])
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf && this.ctx === ctx ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded && this.ctx === ctx) this.sfxBuffers.set(key, decoded);
        })
        .catch(() => {
          // Graceful procedural fallback if audio decoding is unavailable
        });
    });
  }

  private playBufferSfx(key: SfxKey, volume = 0.7, playbackRate = 1.0): boolean {
    if (!this.ctx || !this.masterGain || this.muted) return false;
    const now=this.ctx.currentTime;
    if(this.liveSources.size>=12||now-(this.lastSfx.get(key)??-Infinity)<.045)return true;
    const buffer = this.sfxBuffers.get(key);
    if (!buffer) return false;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = playbackRate;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(this.masterGain);
      this.lastSfx.set(key,now);this.liveSources.add(src);
      src.onended = () => { this.liveSources.delete(src);src.disconnect(); gain.disconnect(); };
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  private getMusicElement(track:Exclude<MusicCue,'none'>):HTMLAudioElement{
    const existing=this.musicElements[track];if(existing)return existing;
    const cues=MUSIC_CUES[track];let index=0;
    const el=new Audio('/audio/music_'+cues[0]+'.mp3');
    el.preload='none';el.volume=0;el.loop=cues.length===1;
    let failures=0;
    const advance=()=>{
      if(this.musicElements[track]!==el)return;
      index=(index+1)%cues.length;el.src='/audio/music_'+cues[index]+'.mp3';
      if(this.activeTrack===track&&!this.muted)el.play().catch(()=>{});
    };
    el.addEventListener('ended',()=>{failures=0;advance();});
    el.addEventListener('playing',()=>{failures=0;document.documentElement.dataset.musicFile=cues[index];});
    el.addEventListener('error',()=>{if(this.activeTrack===track&&++failures<cues.length)advance();});
    this.musicElements[track]=el;return el;
  }
  private syncMusicPlayback():void{
    if(!this.initialized)return;
    if(this.muted||this.activeTrack==='none'){
      this.stopSpeech();
      for(const el of Object.values(this.musicElements)){if(el){el.pause();el.volume=0;}}
      this.ambienceEl?.pause();return;
    }
    const el=this.getMusicElement(this.activeTrack);
    // Only one outgoing deck remains audible even when cues change rapidly.
    const outgoing=Object.values(this.musicElements).filter(v=>v&&v!==el&&!v.paused).sort((a,b)=>b.volume-a.volume);
    for(const deck of outgoing.slice(1)){deck.pause();deck.volume=0;}
    if(el.paused)el.play().catch(()=>{});
    if(this.ambienceEl?.paused)this.ambienceEl.play().catch(()=>{});
  }
  public setMusicTrack(track:MusicTrackId):void{
    if(this.activeTrack===track)return;
    this.activeTrack=track;
    if(track==='none'&&this.ctx){this.rainGain?.gain.setTargetAtTime(0,this.ctx.currentTime,.08);this.trafficGain?.gain.setTargetAtTime(0,this.ctx.currentTime,.08);this.crowdGain?.gain.setTargetAtTime(0,this.ctx.currentTime,.08);}
    this.syncMusicPlayback();
  }
  public updateMix(dt:number,dialogue:boolean,cinematic:boolean):void{
    this.dialogueActive=dialogue;this.cinematicActive=cinematic;
    if(!this.initialized||this.muted||this.activeTrack==='none')return;
    const target=musicVolume(this.activeTrack,dialogue||this.voicePlaying,cinematic)*audioChannelGain(this.settings,'music',this.muted);
    for(const [key,el] of Object.entries(this.musicElements)){
      if(!el)continue;
      el.volume=moveVolume(el.volume,key===this.activeTrack?target:0,dt);
      if(key!==this.activeTrack&&el.volume<.001){el.volume=0;el.pause();}
    }
    if(this.ambienceEl)this.ambienceEl.volume=moveVolume(this.ambienceEl.volume,this.streetGain*(cinematic?.27:dialogue?.54:1)*audioChannelGain(this.settings,'ambience',this.muted),dt);
  }
  public setAudioSettings(value:AudioSettings):void{
    const old=this.settings;this.settings=saveAudioSettings(value);this.speechEnabled=this.settings.localVoice;
    if(this.ctx){this.masterGain?.gain.setTargetAtTime(.48*audioChannelGain(this.settings,'effects',this.muted),this.ctx.currentTime,.04);this.environmentGain?.gain.setTargetAtTime(.48*audioChannelGain(this.settings,'ambience',this.muted),this.ctx.currentTime,.04);}
    const voiceGain=audioChannelGain(this.settings,'dialogue',this.muted);
    if(this.voiceEl)this.voiceEl.volume=.8*voiceGain;
    if(old.localVoice!==this.settings.localVoice||voiceGain===0||old.dialogue!==this.settings.dialogue||old.master!==this.settings.master)this.stopSpeech();
  }
  public setMuted(mute:boolean):void{
    this.muted=mute;
    if(this.ctx){this.masterGain?.gain.setTargetAtTime(.48*audioChannelGain(this.settings,'effects',mute),this.ctx.currentTime,.04);this.environmentGain?.gain.setTargetAtTime(.48*audioChannelGain(this.settings,'ambience',mute),this.ctx.currentTime,.04);}
    this.syncMusicPlayback();
  }
  private loadVoiceManifest():void{
    fetch('/audio/dialogue/manifest.json').then(r=>r.ok?r.json():{}).then((data:unknown)=>{
      const next:Record<string,string>={};
      if(data&&typeof data==='object')for(const [id,url] of Object.entries(data)){
        if(/^[a-zA-Z0-9_-]+$/.test(id)&&typeof url==='string'&&/^\/audio\/dialogue\/[a-zA-Z0-9_-]+\.(mp3|ogg|wav)$/.test(url))next[id]=url;
      }
      this.voiceManifest=next;this.voiceManifestReady=true;
      document.documentElement.dataset.recordedDialogue=String(Object.keys(next).length);
    }).catch(()=>{this.voiceManifestReady=true;});
  }
  public spokenCommsEnabled():boolean{return this.speechEnabled;}
  public toggleSpokenComms():boolean{
    this.speechEnabled=!this.speechEnabled;
    if(!this.speechEnabled)this.stopSpeech();
    this.settings=saveAudioSettings({...this.settings,localVoice:this.speechEnabled});
    return this.speechEnabled;
  }
  public stopSpeech():void{
    if(this.utterance&&typeof window!=='undefined'&&'speechSynthesis' in window)window.speechSynthesis.cancel();
    if(this.voiceEl){this.voiceEl.pause();this.voiceEl.removeAttribute('src');this.voiceEl.load();this.voiceEl=null;}
    this.utterance=null;this.speechId='';this.voicePlaying=false;
  }
  public syncDialogue(message:CommsMessage|null):void{
    if(this.muted||this.activeTrack==='none'||!message||audioChannelGain(this.settings,'dialogue')===0){this.stopSpeech();return;}
    if(!this.voiceManifestReady)return;
    const recording=this.voiceManifest[message.id];
    if(!recording&&!this.speechEnabled){this.stopSpeech();return;}
    if(this.speechId===message.id)return;
    this.stopSpeech();this.speechId=message.id;
    if(recording){
      const el=new Audio(recording);this.voiceEl=el;el.volume=.8*audioChannelGain(this.settings,'dialogue');
      el.onplaying=()=>{if(this.voiceEl===el)this.voicePlaying=true;};
      el.onended=()=>{if(this.voiceEl===el)this.voicePlaying=false;};
      el.onerror=()=>{if(this.voiceEl===el)this.voicePlaying=false;};
      el.play().catch(()=>{if(this.voiceEl===el){this.voicePlaying=false;this.voiceEl=null;if(this.speechEnabled)this.speakLocal(message);}});
      return;
    }
    this.speakLocal(message);
  }
  private speakLocal(message:CommsMessage):void{
    if(typeof window==='undefined'||!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined')return;
    try{
      const line=new SpeechSynthesisUtterance(message.text.replace(/\[[^\]]+\]/g,''));
      line.lang='en-US';line.rate=1.04;line.volume=.65*audioChannelGain(this.settings,'dialogue');
      line.pitch=message.portrait==='hulk'||message.portrait==='doom'||message.portrait==='venom'?.76:message.portrait==='maya'||message.portrait==='captain'?1.1:1;
      const voices=window.speechSynthesis.getVoices().filter(v=>v.lang.startsWith('en')&&v.localService);
      const female=message.portrait==='maya'||message.portrait==='captain';
      const preferred=voices.find(v=>female?/samantha|zira|female|victoria|karen|moira/i.test(v.name):/alex|daniel|fred|male|david|tom/i.test(v.name));
      if(voices.length)line.voice=preferred??voices[0];
      else return; // Subtitles remain available without a local voice.
      line.onstart=()=>{if(this.utterance===line)this.voicePlaying=true;};
      line.onend=line.onerror=()=>{if(this.utterance===line)this.voicePlaying=false;};
      this.utterance=line;window.speechSynthesis.speak(line);
    }catch{}
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setWindSpeed(speedMph: number, active: boolean): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    const targetGain = active ? Math.min(0.2, 0.014 + (speedMph / 100) * 0.16) : 0.005;
    const targetFreq = 260 + Math.min(1800, speedMph * 18);
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
  }

  public setCityEnvironment(height:number,rain:boolean,night:boolean,active:boolean,traffic=0,crowd=0):void {
    const mix=citySoundMix(height,rain,night);
    this.streetGain=active?mix.street:0;
    if(this.ctx&&this.trafficGain&&this.crowdGain){const n=active?Math.exp(-Math.max(0,height)/30):0;this.trafficGain.gain.setTargetAtTime(n*Math.min(.045,.003*traffic),this.ctx.currentTime,.25);this.crowdGain.gain.setTargetAtTime(n*Math.min(.021,.0009*crowd),this.ctx.currentTime,.25);}
    // updateMix owns the ambience fade and dialogue ducking.
    if(this.ctx&&this.rainGain)this.rainGain.gain.setTargetAtTime(active?mix.rain:0,this.ctx.currentTime,.18);
  }

  public playWebThwip(pitchScale = 1.0): void {
    if (this.playBufferSfx('web_thwip', 0.65, pitchScale * (0.95 + Math.random() * 0.1))) {
      return;
    }
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450 * pitchScale * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(280 * pitchScale, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playCutsceneSting(): void {
    if (!this.playBufferSfx('cutscene_sting', 0.85, 1.0)) {
      this.playImpact(true);
    }
  }

  public playRepulsor(intensity = 1.0): void {
    if (!this.playBufferSfx('repulsor', Math.min(0.95, 0.68 * intensity), 0.96 + Math.random() * 0.08)) {
      this.playSwingBoost();
    }
  }

  public playHulkSmash(): void {
    if (!this.playBufferSfx('hulk_smash', 0.9, 0.94 + Math.random() * 0.1)) {
      this.playImpact(true);
    }
  }

  public playHulkRoar(): void {
    if (!this.playBufferSfx('hulk_roar', 0.92, 1.0)) {
      this.playImpact(true);
    }
  }

  public playHulkClap(): void {
    if (!this.playBufferSfx('hulk_clap', 0.9, 1.0)) {
      this.playImpact(true);
    }
  }

  public playDoomBlast(): void {
    if (!this.playBufferSfx('doom_blast', 0.78, 0.94 + Math.random() * 0.12)) {
      this.playImpact(true);
    }
  }

  public playDoomShield(): void {
    if (!this.playBufferSfx('doom_shield', 0.85, 1.0)) {
      this.playPerfectDodge();
    }
  }

  public playSwingBoost(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.18);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playImpact(heavy = false): void {
    if (this.playBufferSfx(heavy ? 'punch_heavy' : 'punch_medium', heavy ? 0.8 : 0.65, 0.94 + Math.random() * 0.12)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime((heavy ? 175 : 240) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 55, now + (heavy ? 0.24 : 0.11));

    gain.gain.setValueAtTime(heavy ? 0.5 : 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.26 : 0.13));

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (heavy ? 0.27 : 0.14));
  }

  public updateFootsteps(dt: number, speed: number, grounded: boolean): void {
    if (!grounded || speed < 1.8 || this.muted) { this.stepTimer = 0; return; }
    this.stepTimer -= Math.max(0, dt);
    if (this.stepTimer > 0) return;
    this.stepTimer = Math.max(0.21, Math.min(0.55, 2.4 / speed));
    const key: SfxKey = this.stepIndex++ % 2 === 0 ? 'footstep_1' : 'footstep_2';
    this.playBufferSfx(key, Math.min(0.55, 0.22 + speed * 0.018), 0.95 + Math.random() * 0.1);
  }

  public playPerfectDodge(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [880, 1320].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.04);
      g.gain.setValueAtTime(0.22, now + idx * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35 + idx * 0.05);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.04);
      osc.stop(now + 0.42);
    });
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.12);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playFanfare(victory: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = victory ? [392, 493.88, 587.33, 783.99] : [311.13, 277.18, 220];
    notes.forEach((n, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n, now + idx * 0.12);
      g.gain.setValueAtTime(0.24, now + idx * 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.42);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.44);
    });
  }

  public dispose(): void {
    if (this.ambienceEl) {
      this.ambienceEl.pause();
      this.ambienceEl = null;
    }
    this.stopSpeech();
    for(const el of Object.values(this.musicElements)){if(el){el.pause();el.removeAttribute('src');el.load();}}
    this.musicElements={};this.lastSfx.clear();this.liveSources.clear();this.voiceManifest={};this.voiceManifestReady=false;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.rainGain = null;this.trafficGain=null;this.crowdGain=null;
    this.sfxBuffers.clear();
    this.sfxLoadingStarted = false;
    this.activeTrack = 'none';
    this.stepTimer = 0;
    this.stepIndex = 0;
    this.initialized = false;
  }
}
