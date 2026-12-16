import type {AnimationState} from './types';
export type HeavyMotion='idle'|'walk'|'run'|'jump'|'fall'|'dive'|'land'|'punch'|'punch2'|'heavy'|'uppercut'|'throw'|'hit'|'defeat'|'flight'|'hover'|'takeoff'|'dodge'|'roar'|'clap'|'cast'|'area'|'block'|'transform'|'grab'|'slam';
export const VULTURE_LANDING_PHASE=.72;
const aliases:Record<HeavyMotion,readonly string[]>={
 idle:['Idle_C','Idle','wait','Standing Idle','Fight_Idle','Fight_Start','menu_idle'],walk:['Walk_Fwd_C','Walk_Fwd','Walk','Walking','fly_slow'],
 run:['Run_Fwd_C','Run_Fwd','Run','Running','Sprint','dash','fly_fast'],jump:['Jump_Start_C','Jump_Start','Jump','Standing Jump','jump_start'],
 fall:['Jump_Falling_C','Jump_Falling','Fall','Jump_Loop'],dive:['Dive','Diving','Corkscrew'],land:['101291_Jump_Attack_Land','Jump_Land','Land','Landing','fly_slow'],
 punch:['101211_Punch_01','atk01','103511_Attack01','attack_light1','Punch','Punch1','Attack01','Melee','Smashing'],
 punch2:['101211_Punch_02','atk02','attack_light2','Punch2','Attack02','Smashing'],
 heavy:['Smashing','Smash','Heavy_Attack','HeavyAttack','Ground_Slam','attack_heavy1','skill02','skill04','Attack02','atk02'],
 uppercut:['Uppercut','Uppercut_Punch','Attack_Uppercut','skill07-02','attack_popup1','Smashing'],
 throw:['101199_Throw_End','Throw','101199_Throw_Start','Throw_Start','Clap','Smashing'],
 hit:['Giddiness','Hit','Hit_React','Hit_Chest','Stagger','React','stun','pain_blocking','victim2'],
 defeat:['Knockout','Death','Defeat','Death01','die','ko','victim1'],
 flight:['Fly_Forward','Flight','Flying','Fly','Flying_Forward','fly_fast'],hover:['Hover','Fly_Idle','Flight_Idle','Flying_Idle','fly_idle'],
 takeoff:['Takeoff','Take_Off','Fly_Start','Jump_Start','jump_start'],dodge:['Dodge','Roll','Evade','Dodge_Roll','dash'],
 roar:['Roar','Taunt','Fight_Start','skill05','menu_action'],clap:['Clap','Thunderclap','Thunder_Clap','101221_GammaLightning','skill01','Smashing'],
 cast:['cast','aim','103521_Tentacles_01','power_1_boss','power_1','Repulsor','Fire'],area:['area','power_10_boss','power_3_boss','skill03','Smashing','103521_Tentacles_01'],block:['block','blocking','Shield','Guard'],transform:['transform','power_5_boss','skill03','Fight_Start','Roar'],grab:['grab','101197_PickUp_End','Grab'],slam:['slam','101291_Jump_Attack_Land','Ground_Slam','skill02','Smashing']
};
const fallback:Partial<Record<HeavyMotion,HeavyMotion[]>>={walk:['run'],run:['walk'],jump:['takeoff','fall'],fall:['hover','jump'],dive:['fall','flight'],land:['fall'],punch:['heavy'],punch2:['punch','heavy'],heavy:['punch'],uppercut:['heavy','punch'],throw:['clap','heavy'],hit:['idle'],defeat:['hit'],flight:['hover','fall'],hover:['flight','fall'],takeoff:['jump','flight'],dodge:['run'],roar:['idle'],clap:['heavy'],cast:['punch'],area:['heavy','cast'],block:['idle'],transform:['roar'],grab:['punch'],slam:['heavy']};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
export function resolveHeavyClip(names:readonly string[],motion:HeavyMotion):string|null{
 const byName=new Map<string,string>();
 for(const n of names){byName.set(norm(n),n);const suffix=n.split('@').at(-1);if(suffix)byName.set(norm(suffix),n);}
 for(const key of [motion,...(fallback[motion]??[]),'idle'] as HeavyMotion[]){
   const direct=byName.get(norm(key));if(direct)return direct;
   for(const a of aliases[key]){const found=byName.get(norm(a));if(found)return found;}
 }
 return null;
}
export function isHeavyLoop(motion:HeavyMotion):boolean{return ['idle','walk','run','fall','flight','hover'].includes(motion);}
export function heavyHeroMotion(state:AnimationState,isBuster:boolean,flying:boolean,speed:number):HeavyMotion{
 if(state==='hit_react')return 'hit';
 if(state==='ground_slam')return 'slam';
 if(state==='heavy_attack'||state==='finisher')return 'heavy';
 if(state==='uppercut')return 'uppercut';
 if(state==='web_shot')return isBuster?'cast':'clap';
 if(state==='web_pull')return isBuster?'cast':'throw';
 if(state==='melee_2'||state==='melee_4')return 'punch2';
 if(state.startsWith('melee_')||state==='air_attack')return 'punch';
 if(state==='dodge')return 'dodge';
 if(state==='land_hard')return 'land';
 if(isBuster&&flying)return speed>2?'flight':'hover';
 if(state==='jump'||state==='double_jump')return isBuster?'takeoff':'jump';
 if(state==='fall'||state==='dive'||state==='flip')return 'fall';
 if(state==='walk')return 'walk';
 if(state==='run'||state==='sprint')return 'run';
 return 'idle';
}
export function heavyBossMotion(action:string,progress:number):HeavyMotion{
 if(action==='defeated')return 'defeat';
 if(action==='staggered')return 'hit';
 if(action==='intro')return 'roar';
 if(action==='phase_transition')return 'transform';
 if(action==='stalk'||action==='overdrive_charge')return 'run';
 if(action==='leap_slam')return progress<.72?'fall':'slam';
 if(action==='claw_combo')return 'punch';
 if(action==='hover_barrage')return 'clap';
 return 'idle';
}

export function villainMotion(kind:string,action:string,progress:number):HeavyMotion{
 if(kind==='hulk'||kind==='abomination')return heavyBossMotion(action,progress);
 if(action==='defeated')return 'defeat';
 if(action==='staggered')return 'hit';
 if(action==='intro')return kind==='vulture'||kind==='rhino'?'roar':'transform';
 if(action==='phase_transition')return 'transform';
 if(kind==='doom'||kind==='darkseid'){
   if(action==='plasma_sweep'||action==='hover_barrage'||action==='volt_blink')return 'cast';
   if(action==='volt_storm'||action==='leap_slam')return 'area';
   if(action==='overdrive_charge')return 'block';
 }
 if(kind==='vulture'){
   if(action==='stalk')return 'flight';
   if(action==='overdrive_charge'||action==='volt_blink')return 'dive';
   if(action==='leap_slam')return progress<VULTURE_LANDING_PHASE?'dive':'slam';
   if(action==='hover_barrage'||action==='plasma_sweep')return 'cast';
   if(action==='volt_storm')return 'area';
 }
 if(kind==='venom'&&(action==='hover_barrage'||action==='plasma_sweep'))return 'cast';
 if(action==='stalk'||action==='overdrive_charge')return 'run';
 if(action==='claw_combo'||action==='volt_blink')return 'punch';
 if(action==='leap_slam')return kind==='rhino'?(progress<.72?'jump':'land'):'heavy';
 if(action==='volt_storm')return 'heavy';
 return 'idle';
}


/** Cinematic actions follow the arrival, impact, speech, and reply beats rather than stretching one clip across the entire scene. */
export function cinematicBossMotion(kind:string,elapsed:number,duration:number,villainSpeechSeconds:number,impactFraction=.26):{motion:HeavyMotion;phase:number}{
 const impact=duration*impactFraction,after=elapsed-impact;
 const normalized=(value:number,length:number)=>Math.max(0,Math.min(1,value/Math.max(.001,length)));
 if(after<0){
  const arrival:HeavyMotion=kind==='doom'?'hover':kind==='vulture'?'flight':kind==='rhino'||kind==='venom'?'run':kind==='hulk'||kind==='lizard'||kind==='abomination'?'fall':'idle';
  return {motion:arrival,phase:normalized(elapsed,impact)};
 }
 const contactDuration=kind==='doom'||kind==='shocker'?0:.52;
 if(after<contactDuration)return {motion:'land',phase:normalized(after,contactDuration)};
 const gestureDuration=Math.max(.3,Math.min(2.2,villainSpeechSeconds-contactDuration));
 if(after<contactDuration+gestureDuration){
  return {motion:kind==='doom'||kind==='shocker'?'cast':'roar',phase:normalized(after-contactDuration,gestureDuration)};
 }
 return {motion:kind==='doom'||kind==='vulture'?'hover':'idle',phase:normalized(after-contactDuration-gestureDuration,duration-impact-contactDuration-gestureDuration)};
}
