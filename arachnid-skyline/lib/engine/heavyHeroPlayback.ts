import * as THREE from 'three';
import {resolveHeavyClip,isHeavyLoop,type HeavyMotion} from '../game/heavyHeroMotion';
export type HeavyBundle={mixer:THREE.AnimationMixer|null;clips:Record<string,THREE.AnimationClip>};
export class HeavyMotionDriver {
 private key:string|null=null;
 private motion:HeavyMotion|null=null;
 private clockOwned=false;
 private lastPhase=-1;
 get currentClip(){return this.key;}
 step(bundle:HeavyBundle,motion:HeavyMotion,dt:number,speed=1,phase?:number,attackProgress?:number):boolean {
   const mixer=bundle.mixer;if(!mixer)return false;
   const key=resolveHeavyClip(Object.keys(bundle.clips),motion);
   if(!key)return false;
   const clip=bundle.clips[key];
   const idle=resolveHeavyClip(Object.keys(bundle.clips),'idle');
   const loop=isHeavyLoop(motion)||key===idle;
   const changed=key!==this.key||(!loop&&motion!==this.motion);
   const restarted=!loop&&phase!==undefined&&phase+.03<this.lastPhase;
   const action=mixer.clipAction(clip);
   if(changed||restarted){
     const fade=motion==='cast'||motion==='takeoff'||motion==='dodge'||motion==='hit'?.08:isHeavyLoop(motion)?.21:.14;
     if(this.key&&this.key!==key&&bundle.clips[this.key])mixer.clipAction(bundle.clips[this.key]).fadeOut(fade);
     action.reset().setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
     action.clampWhenFinished=!loop;
     action.setEffectiveWeight(1).setEffectiveTimeScale(speed);
     if(this.key&&this.key!==key)action.fadeIn(fade);
     action.play();this.clockOwned=false;this.key=key;this.motion=motion;
   }
   if(attackProgress!==undefined&&!loop){
     action.enabled=true;action.paused=true;action.time=THREE.MathUtils.clamp(attackProgress,0,1)*clip.duration;this.clockOwned=true;
   }else{
     if(this.clockOwned){action.paused=false;this.clockOwned=false;}
     action.setEffectiveTimeScale(speed);
   }
   this.motion=motion;this.lastPhase=phase??-1;
   mixer.update(Math.max(0,dt));
   return true;
 }
 reset(bundle:HeavyBundle){bundle.mixer?.stopAllAction();this.key=null;this.motion=null;this.clockOwned=false;this.lastPhase=-1;}
}
