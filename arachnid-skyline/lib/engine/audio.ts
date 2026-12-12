/**
 * PlayStation-grade Hybrid Sound Engine combining real MP3 orchestral soundtrack,
 * Manhattan ambience, and hero/villain SFX from /public/audio/ with ultra-low-latency
 * Web Audio synthesis & velocity-reactive skyline wind.
 */

export type MusicTrackId = 'none' | 'manhattan' | 'boss' | 'doom';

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

const MUSIC_URLS: Record<Exclude<MusicTrackId, 'none'>, string> = {
  manhattan: '/audio/music_manhattan.mp3',
  boss: '/audio/music_boss.mp3',
  doom: '/audio/music_doom.mp3',
};

const MUSIC_VARIANTS: Record<Exclude<MusicTrackId, 'none'>, string[]> = {
  manhattan: ['traversal', 'night_patrol', 'rain_exploration', 'sunset', 'dawn', 'pursuit', 'rescue', 'stealth', 'manhattan', 'manhattan_alt_1', 'manhattan_alt_2', 'manhattan_alt_3'].map(x => '/audio/music_' + x + '.mp3'),
  boss: ['street_combat', 'colossus', 'symbiosis', 'talon', 'shockwave', 'final_stand', 'boss'].map(x => '/audio/music_' + x + '.mp3'),
  doom: ['sovereign', 'doom', 'doom_alt_1', 'doom_alt_2'].map(x => '/audio/music_' + x + '.mp3'),
};

export class ProceduralAudio {
  private stepTimer = 0;
  private stepIndex = 0;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private muted = false;
  private initialized = false;

  private sfxBuffers = new Map<SfxKey, AudioBuffer>();
  private sfxLoadingStarted = false;
  private activeTrack: MusicTrackId = 'none';
  private musicElements: Partial<Record<Exclude<MusicTrackId, 'none'>, HTMLAudioElement>> = {};
  private ambienceEl: HTMLAudioElement | null = null;
  private cityAltitude=0;
  private cityCrowd=0;
  private cityTraffic=0;
  private cityActive=false;
  private trafficGain:GainNode|null=null;
  private crowdGain:GainNode|null=null;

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
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.ctx.destination);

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
      this.windGain.connect(this.masterGain);
      noise.start();
      // Two quiet filtered layers provide a fallback when the recorded city bed is missing.
      const trafficFilter=this.ctx.createBiquadFilter();trafficFilter.type='lowpass';trafficFilter.frequency.value=170;
      const crowdFilter=this.ctx.createBiquadFilter();crowdFilter.type='bandpass';crowdFilter.frequency.value=780;crowdFilter.Q.value=.8;
      this.trafficGain=this.ctx.createGain();this.crowdGain=this.ctx.createGain();this.trafficGain.gain.value=this.crowdGain.gain.value=0;
      noise.connect(trafficFilter);trafficFilter.connect(this.trafficGain);this.trafficGain.connect(this.masterGain);
      noise.connect(crowdFilter);crowdFilter.connect(this.crowdGain);this.crowdGain.connect(this.masterGain);

      // Prepare looping NYC ambience + dynamic orchestral music elements
      this.ambienceEl = new Audio('/audio/ambience_nyc.mp3');
      this.ambienceEl.loop = true;
      this.ambienceEl.volume = this.muted ? 0 : 0.14;
      this.ambienceEl.preload = 'none';

      (['manhattan', 'boss', 'doom'] as const).forEach((track) => {
        const variants = MUSIC_VARIANTS[track];
        let index = 0;
        const el = new Audio(variants[index] || MUSIC_URLS[track]);
        el.loop = variants.length === 1;
        if (variants.length > 1) el.addEventListener('ended', () => {
          if (this.musicElements[track] !== el) return;
          index = (index + 1) % variants.length;
          el.src = variants[index];
          if (!this.muted && this.activeTrack === track) el.play().catch(() => {});
        });
        el.volume = this.muted ? 0 : 0.24;
        el.preload = 'none';
        this.musicElements[track] = el;
      });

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
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  private syncMusicPlayback(): void {
    if (!this.initialized) return;
    const wantAmbience = !this.muted && this.activeTrack !== 'none';
    if (this.ambienceEl) {
      this.ambienceEl.volume = this.muted ? 0 : .05+.11*Math.exp(-this.cityAltitude/35);
      if (wantAmbience) {
        if(this.ambienceEl.paused)this.ambienceEl.play().catch(() => {});
      } else {
        this.ambienceEl.pause();
      }
    }
    (['manhattan', 'boss', 'doom'] as const).forEach((track) => {
      const el = this.musicElements[track];
      if (!el) return;
      if (!this.muted && this.activeTrack === track) {
        el.volume = track === 'doom' ? 0.28 : 0.23;
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });
  }

  public updateCityAmbience(altitude:number,traffic:number,crowd:number,active:boolean):void{
    this.cityAltitude=Math.max(0,altitude);this.cityTraffic=Math.max(0,traffic);this.cityCrowd=Math.max(0,crowd);this.cityActive=active;
    const near=Math.exp(-this.cityAltitude/30),enabled=active&&!this.muted&&this.activeTrack!=='none';
    if(this.ambienceEl)this.ambienceEl.volume=enabled?.035+.13*near:0;
    if(this.ctx&&this.trafficGain&&this.crowdGain){const now=this.ctx.currentTime;
      this.trafficGain.gain.setTargetAtTime(enabled?near*Math.min(.045,.003*this.cityTraffic):0,now,.25);
      this.crowdGain.gain.setTargetAtTime(enabled?near*Math.min(.021,.0009*this.cityCrowd):0,now,.25);
    }
  }
  public setMusicTrack(track: MusicTrackId): void {
    if (this.activeTrack === track) return;
    this.activeTrack = track;
    this.syncMusicPlayback();
    this.updateCityAmbience(this.cityAltitude,this.cityTraffic,this.cityCrowd,this.cityActive);
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
    this.syncMusicPlayback();
    this.updateCityAmbience(this.cityAltitude,this.cityTraffic,this.cityCrowd,this.cityActive);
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
    (['manhattan', 'boss', 'doom'] as const).forEach((track) => {
      const el = this.musicElements[track];
      if (el) {
        el.pause();
        delete this.musicElements[track];
      }
    });
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.trafficGain=null;this.crowdGain=null;
    this.sfxBuffers.clear();
    this.sfxLoadingStarted = false;
    this.activeTrack = 'none';
    this.stepTimer = 0;
    this.stepIndex = 0;
    this.initialized = false;
  }
}
