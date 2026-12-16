import * as THREE from 'three';
import type { BossKind, BossState, CinematicIntroState, CommsMessage, PlayerState, Vec3 } from '../game/types';
import {radioLineDuration} from '../game/storyRadio';

interface BossIntroSpec {
  title: string;
  alias: string;
  subtitle: string;
  quote: string;
  accent: 'emerald' | 'amber' | 'violet' | 'doom' | 'lime';
  duration: number;
  dropStartHeight: number;
  impactProgress: number;
}

export const BOSS_INTRO_SPECS: Record<BossKind, BossIntroSpec> = {
 darkseid:{title:'DARKSEID',alias:'LORD OF APOKOLIPS',subtitle:'OMEGA WAR · THE DIMENSIONAL BREACH',quote:'Your world stands between me and dominion. It will fall.',accent:'violet',duration:5.2,dropStartHeight:3,impactProgress:.26},
  shocker:{title:'SHOCKER',alias:'HERMAN SCHULTZ',subtitle:'VIBRO GAUNTLETS · RESONANCE BREAKER',quote:'You found my equipment? Good. Now see what it can do.',accent:'amber',duration:4.4,dropStartHeight:0,impactProgress:.26},
  lizard:{title:'LIZARD',alias:'CURT CONNORS',subtitle:'UNSTABLE SERUM · THE LAST DOSE',quote:'Connors is gone. You cannot stop what comes next!',accent:'emerald',duration:4.6,dropStartHeight:5,impactProgress:.26},
  vulture: {
    title: 'VULTURE',
    alias: 'ADRIAN TOOMES',
    subtitle: 'CHITAURI AERIAL PREDATOR · CHAPTER 02',
    quote: '“Look up, little spider! Manhattan’s skyline belongs to the Vulture now!”',
    accent: 'emerald',
    duration: 4.6,
    dropStartHeight: 34,
    impactProgress: 0.26,
  },
  rhino: {
    title: 'RHINO',
    alias: 'ALEKSEI SYTSEVICH',
    subtitle: 'ARMORED JUGGERNAUT · CHAPTER 03',
    quote: '“You put Aleksei in The Raft! Now I crush Spider-Man and this whole park into dust!”',
    accent: 'amber',
    duration: 4.6,
    dropStartHeight: 24,
    impactProgress: 0.26,
  },
  venom: {
    title: 'VENOM',
    alias: 'EDDIE BROCK',
    subtitle: 'WE ARE VENOM · CHAPTER 05',
    quote: '“WE ARE VENOM! No more running, Parker—tonight Harbor Plaza becomes your grave!”',
    accent: 'violet',
    duration: 4.8,
    dropStartHeight: 28,
    impactProgress: 0.26,
  },
  hulk: {
    title: 'HULK',
    alias: 'BRUCE BANNER',
    subtitle: 'GAMMA RAMPAGE · CHAPTER 06',
    quote: '“HULK SMASH!”',
    accent: 'emerald',
    duration: 4.8,
    dropStartHeight: 24,
    impactProgress: 0.26,
  },
  doom: {
    title: 'DR. DOOM',
    alias: 'VICTOR VON DOOM',
    subtitle: 'LATVERIAN SOVEREIGN · CHAPTER 06',
    quote: '“Kneel, insects! Your towers of glass mean nothing before science and sorcery perfected—Manhattan belongs to DOOM!”',
    accent: 'doom',
    duration: 4.8,
    dropStartHeight: 26,
    impactProgress: 0.26,
  },
  abomination: {
    title: 'ABOMINATION',
    alias: 'EMIL BLONSKY',
    subtitle: 'GAMMA RECKONING · CHAPTER 08',
    quote: '“You buried me under Midtown in chains! Now every street chokes on gamma wrath!”',
    accent: 'lime',
    duration: 5.0,
    dropStartHeight: 26,
    impactProgress: 0.26,
  },
};

const HERO_REPLIES:Record<BossKind,string>={
 darkseid:'Wrong world. The people of Manhattan are not yours to conquer.',
 shocker:'Those gauntlets are going offline before anyone else gets hurt.',
 lizard:'Connors, I know you are still in there. Let me help you.',
 vulture:'You can keep the wings, Toomes. The stolen tech is coming with me.',
 rhino:'The park is full of people, Aleksei. This ends here.',
 venom:'Eddie, listen to me. We can stop this before it spreads.',
 hulk:'Banner, hang on. I am shutting down the control signal.',
 doom:'You used Banner and put this city in danger. No more.',
 abomination:'You are done smashing my city, Blonsky. Time to go back into containment.'
};
export function bossIntroDialogue(kind:BossKind):[CommsMessage,CommsMessage]{
 const spec=BOSS_INTRO_SPECS[kind],reply=HERO_REPLIES[kind];
 const armor=kind==='hulk'||kind==='doom';
 return [
  {id:'intro_'+kind,speaker:spec.title,role:spec.alias,portrait:kind,text:spec.quote,duration:radioLineDuration(spec.quote)},
  {id:'intro_'+kind+'_reply',speaker:armor?'TONY STARK':'SPIDER-MAN',role:armor?'HULKBUSTER':'PETER PARKER',portrait:armor?'tony':'hero',text:reply,duration:radioLineDuration(reply)}
 ];
}
export interface BossCutsceneFrameResult {
  active: boolean;
  cameraPos: THREE.Vector3;
  cameraLook: THREE.Vector3;
  fov: number;
  impactJustTriggered: boolean;
  finishedJustNow: boolean;
  hudState: CinematicIntroState | null;
}

/**
 * PlayStation Spider-Man style real-time 3D Cinematic Villain Entrance Director.
 * Choreographs dramatic sky dive-ins, ground-shattering meteor slams, low-angle
 * villain orbit close-ups, and seamless swoop-in transitions into gameplay!
 */
export class BossCinematicDirector {
  private active = false;
  private kind: BossKind = 'venom';
  private timer = 0;
  private waitTimer = 0;
  private duration = 4.6;
  private impactFired = false;
  private heroLandTime=0;
  private indoor=false;
  private anchorPos: Vec3 = { x: 0, y: 0, z: 0 };

  private readonly outCamPos = new THREE.Vector3();
  private readonly outCamLook = new THREE.Vector3();

  public reset():void{this.active=false;this.timer=0;this.waitTimer=0;this.impactFired=false;this.heroLandTime=0;}

  public isActive(): boolean {
    return this.active;
  }

  public start(kind: BossKind, boss: BossState,groundY=0,indoor=false): void {
    this.indoor=indoor;
    const spec = BOSS_INTRO_SPECS[kind];
    this.active = true;
    this.kind = kind;
    this.timer = 0;
    this.waitTimer = 0;
    const lines=bossIntroDialogue(kind);
    this.duration=Math.max(spec.duration+2.8,(lines[0].duration+lines[1].duration+2.0)/(1-spec.impactProgress));
    this.impactFired = false;this.heroLandTime=0;
    this.anchorPos = { x: boss.position.x, y: groundY, z: boss.position.z };

    // Stage villain high in the sky for dramatic drop-in!
    boss.action = 'intro';
    boss.actionTimer = 0;
    boss.actionDuration = this.duration;
    boss.position.y = groundY+(kind==='rhino'||kind==='venom'?0:kind==='doom'?10:indoor?Math.min(2.4,spec.dropStartHeight):spec.dropStartHeight);
    if(kind==='rhino')boss.position.z=this.anchorPos.z-14;
    if(kind==='venom')boss.position.z=this.anchorPos.z-5;
    boss.telegraphType = 'none';
    boss.telegraphProgress = 0;
  }

  public skip(boss: BossState): void {
    if (!this.active) return;
    this.active = false;
    this.timer = this.duration;
    boss.position.x = this.anchorPos.x;
    boss.position.z = this.anchorPos.z;
    boss.position.y = this.anchorPos.y+(this.kind === 'vulture' ? 2.4 : this.kind === 'doom' ? 2.0 : 0);
    boss.action = 'stalk';
    boss.actionTimer = 0;
    boss.attackCooldown = 1.25;
    boss.telegraphType = 'none';
    boss.telegraphProgress = 0;
  }

  public getHudState(): CinematicIntroState | null {
    if (!this.active) return null;
    const spec = BOSS_INTRO_SPECS[this.kind];
    const lines=bossIntroDialogue(this.kind),sinceImpact=this.timer-this.duration*spec.impactProgress;
    const dialogue=sinceImpact<0?null:sinceImpact<lines[0].duration?lines[0]:sinceImpact<lines[0].duration+lines[1].duration?lines[1]:null;
    return {
      active: true,
      dialogue,
      kind: this.kind,
      title: spec.title,
      alias: spec.alias,
      subtitle: spec.subtitle,
      quote: spec.quote,
      progress: Math.min(1, this.timer / this.duration),
      accent: spec.accent,
    };
  }

  public update(
    dt: number,
    boss: BossState,
    player: PlayerState,
    modelReady = true
  ): BossCutsceneFrameResult {
    if (!this.active) {
      return {
        active: false,
        cameraPos: this.outCamPos,
        cameraLook: this.outCamLook,
        fov: 62,
        impactJustTriggered: false,
        finishedJustNow: false,
        hudState: null,
      };
    }

    const spec = BOSS_INTRO_SPECS[this.kind];
    if (modelReady || this.waitTimer >= 4.0) {
      this.timer += dt;
    } else {
      this.waitTimer += dt;
    }
    const t = Math.min(1, this.timer / this.duration);
    boss.actionTimer=this.timer;
    boss.animTime+=modelReady||this.waitTimer>=4?dt:0;

    let impactJustTriggered = false;
    const bx = this.anchorPos.x;
    const bz = this.anchorPos.z;
    const gy=this.anchorPos.y;
    const facing = Math.atan2(player.position.x-bx, player.position.z-bz);
    const sin = Math.sin(facing), cos = Math.cos(facing);
    const shot = (x:number,y:number,z:number) => new THREE.Vector3(bx+x*cos+z*sin,gy+y,bz-x*sin+z*cos);
    const heroDistance = Math.hypot(player.position.x-bx,player.position.z-bz);
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Orient villain toward Spider-Man and Spider-Man toward villain
    const dx = player.position.x - bx;
    const dz = player.position.z - bz;
    boss.yaw = Math.atan2(-dx, -dz);
    player.yaw = Math.atan2(dx, dz);
    const frameDt=Math.max(0,dt),aboveGround=Number.isFinite(player.groundY)?player.position.y-player.groundY:0;
    const lines=bossIntroDialogue(this.kind),speechTime=this.timer-this.duration*spec.impactProgress;
    const speaking=speechTime>=lines[0].duration&&speechTime<lines[0].duration+lines[1].duration;
    player.cinematicPose={speaking,progress:speaking?(speechTime-lines[0].duration)/lines[1].duration:0};
    player.attackState.active=false;player.hitReactTimer=0;player.heavyPose=undefined;
    player.isFlying=false;
    let pose:PlayerState['animState']='idle';
    if(aboveGround>.03){
      player.position.y-=Math.min(aboveGround,frameDt*Math.max(3,aboveGround*4));
      player.grounded=player.position.y-player.groundY<=.03;
      if(player.grounded){player.position.y=player.groundY;this.heroLandTime=.35;}
      pose=player.grounded?'land_hard':'fall';
    }else if(this.heroLandTime>0){pose='land_hard';this.heroLandTime=Math.max(0,this.heroLandTime-frameDt);}
    else player.grounded=true;
    if(player.animState!==pose){player.animState=pose;player.animTime=0;}else player.animTime+=frameDt;
    player.roll*=Math.exp(-10*frameDt);player.pitch*=Math.exp(-10*frameDt);
    player.velocity.x = 0;
    player.velocity.y = 0;
    player.velocity.z = 0;
    player.swing.active=false;player.webZip.active=false;player.wall.active=false;

    // Phase A (0 -> impactProgress): Dramatic Sky Dive / Meteor Slam Drop-In
    if (t < spec.impactProgress) {
      const dropT = t / spec.impactProgress;
      const easedDrop =
        dropT * dropT * (this.kind === 'vulture' || this.kind === 'doom' ? 1 : dropT);
      const targetRestY = this.kind === 'vulture' ? 2.4 : this.kind === 'doom' ? 2.0 : 0;
      boss.position.y = gy+THREE.MathUtils.lerp(this.indoor?Math.min(2.4,spec.dropStartHeight):spec.dropStartHeight, targetRestY, easedDrop);

      if (this.kind === 'vulture') {
        // Swooping corkscrew banking descent across Midtown Park!
        const arc = (1 - dropT) * 14;
        boss.position.x = bx + Math.sin(dropT * Math.PI * 1.4) * arc;
        boss.position.z = bz - (1 - dropT) * 16;
      } else if(this.kind==='rhino'||this.kind==='venom'){
        boss.position.x=bx;boss.position.y=gy;
        boss.position.z=bz-(1-dropT)*(this.kind==='rhino'?14:5);
      } else if(this.kind==='doom'){
        boss.position.x=bx+Math.sin(dropT*Math.PI)*4;boss.position.z=bz;
        boss.position.y=gy+THREE.MathUtils.lerp(10,2,dropT*dropT*(3-2*dropT));
      } else {
        boss.position.x = bx;
        boss.position.z = bz;
      }

      // Keep the camera between the boss and player during arrival & reveal so tall armor never blocks the villain.
      const camLift = THREE.MathUtils.lerp(2.2, 1.65, dropT);
      const arrivalDist = Math.min(5.8, Math.max(3.8, heroDistance * 0.45));
      this.outCamPos.copy(shot(this.kind==='rhino'?5.2:3.4,camLift,arrivalDist));
      this.outCamLook.set(boss.position.x, boss.position.y + 1.4, boss.position.z);
    } else {
      // Trigger dramatic impact shockwave once!
      if (!this.impactFired) {
        this.impactFired = true;
        impactJustTriggered = true;
        boss.position.x = bx;
        boss.position.z = bz;
        boss.position.y = gy+(this.kind === 'vulture' ? 2.4 : this.kind === 'doom' ? 2.0 : 0);
        boss.telegraphType = 'ring';
        boss.telegraphRadius = this.kind === 'venom' || this.kind === 'doom' || this.kind === 'abomination' ? 13 : 10;
      }

      boss.position.x = bx;
      boss.position.z = bz;
      boss.position.y = gy+(
        this.kind === 'vulture'
          ? 2.4 + Math.sin(this.timer * 4.5) * 0.35
          : this.kind === 'doom'
          ? 2.0 + Math.sin(this.timer * 3.2) * 0.25
          : 0);

      const postT = (t - spec.impactProgress) / (1 - spec.impactProgress);
      boss.telegraphProgress = Math.max(0, 1 - postT * 2.4);
      if (postT > 0.42) boss.telegraphType = 'none';

      const radius = this.indoor?4.4:Math.min(5.6,Math.max(4.2,heroDistance*0.46));
      const eyeY = this.kind==='vulture'?3.8:this.kind==='doom'?3.15:this.kind==='hulk'||this.kind==='rhino'||this.kind==='darkseid'||this.kind==='abomination'?2.7:1.85;
      const smooth = (v:number)=>v*v*(3-2*v);
      const portrait = (angle:number)=>shot(Math.sin(angle)*radius,eyeY*.78,Math.cos(angle)*radius);
      const heroLook=new THREE.Vector3(player.position.x,player.position.y+1.7,player.position.z);
      const bossLook=new THREE.Vector3(bx,gy+eyeY,bz);
      // Boss reveal, a two-character reaction shot, then gameplay-aligned handoff.
      const afterDuration=this.duration*(1-spec.impactProgress);
      const revealEnd=lines[0].duration/afterDuration;
      const replyEnd=(lines[0].duration+lines[1].duration)/afterDuration;
      if (postT < revealEnd) {
        const u=smooth(postT/revealEnd);
        // Match the exact final descent shot at impact, then move into the portrait.
        const transition=smooth(Math.min(1,postT/.12));
        const arrival=shot(this.kind==='rhino'?5.2:3.4,1.65,Math.min(5.8,Math.max(3.8,heroDistance*0.45)));
        const arrivalLook=new THREE.Vector3(bx,gy+(this.kind==='vulture'?2.4:this.kind==='doom'?2:0)+1.4,bz);
        this.outCamPos.copy(arrival).lerp(portrait(THREE.MathUtils.lerp(-.42,.38,reduced?0:u)),transition);
        this.outCamLook.copy(arrivalLook).lerp(bossLook,transition);
      } else if (postT < replyEnd) {
        const u=smooth(Math.min(1,(postT-revealEnd)*afterDuration/.8));
        const twoShot=shot(Math.min(this.indoor?4.8:9,heroDistance*.55+3),this.indoor?2.7:3.2,heroDistance*.5);
        this.outCamPos.copy(portrait(reduced?-.42:.38)).lerp(twoShot,u);
        this.outCamLook.copy(bossLook).lerp(heroLook,.42*u);
      } else {
        const u=smooth((postT-replyEnd)/(1-replyEnd));
        const twoShot=shot(Math.min(this.indoor?4.8:9,heroDistance*.55+3),this.indoor?2.7:3.2,heroDistance*.5);
        const behind=shot(0,player.position.y-gy+3.4,heroDistance+8.6);
        this.outCamPos.copy(twoShot).lerp(behind,u);
        const gameplayLook=shot(0,player.position.y-gy+1.8,heroDistance-2);
        this.outCamLook.copy(bossLook).lerp(heroLook,.42).lerp(gameplayLook,u);
      }
    }

    const smooth01=(v:number)=>{const u=THREE.MathUtils.clamp(v,0,1);return u*u*(3-2*u);};
    const fov=t<.82
      ? THREE.MathUtils.lerp(58,44,smooth01((t-spec.impactProgress)/.12))
      : THREE.MathUtils.lerp(44,62,smooth01((t-.82)/.18));

    let finishedJustNow = false;
    if (this.timer >= this.duration) {
      this.active = false;
      finishedJustNow = true;player.cinematicPose=undefined;
      // Match skip and natural completion so the encounter starts from the same state.
      boss.position.y=gy+(this.kind==='vulture'?2.4:this.kind==='doom'?2:0);
      boss.action = 'stalk';
      boss.actionTimer = 0;
      boss.attackCooldown = 1.25;
      boss.telegraphType = 'none';
      boss.telegraphProgress = 0;
    }

    return {
      active: this.active,
      cameraPos: this.outCamPos,
      cameraLook: this.outCamLook,
      fov,
      impactJustTriggered,
      finishedJustNow,
      hudState: this.getHudState(),
    };
  }
}
