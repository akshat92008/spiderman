import type {BossKind,CombatEvent,Projectile} from './types';
export interface CombatFxStyle{primary:number;secondary:number;debris:number;sparks:number;speed:number;life:number;ring:number;arc:boolean;dust:number;lift:number}
const style=(primary:number,secondary:number,debris:number,sparks:number,speed:number,life:number,ring=0,arc=false,dust=0,lift=1):CombatFxStyle=>({primary,secondary,debris,sparks,speed,life,ring,arc,dust,lift});
export const BOSS_FX:Record<BossKind,CombatFxStyle>={
 darkseid:style(0xf04444,0xffb4a2,0x5a464a,24,18,.55,12,true,4,.7),
 vulture:style(0xb9dbe2,0xe1c28c,0x8d9293,18,18,.44,6,true,2,.8),
 rhino:style(0xd8a77a,0xe1d3bd,0x8d8273,22,14,.58,8,true,5,.35),
 venom:style(0x484054,0x9280ae,0x39313f,20,13,.56,8,true,3,.8),
 hulk:style(0xa1c487,0xd9d9b8,0x807b60,25,17,.6,10,true,6,.35),
 doom:style(0x64c4a0,0xe5c88a,0x63766b,22,16,.52,9,true,3,1),
 shocker:style(0xe3b669,0xf1dbaf,0x9f896a,22,18,.48,9,true,3,.55),
 lizard:style(0x72935a,0xb2c58b,0x626b4c,18,15,.45,7,true,4,.5),
 abomination:style(0x9ee84b,0xdcf79e,0x4b5c34,28,17,.58,12,true,6,.4)
};
const HERO_FX={
 spiderman:style(0xe4e9ec,0xe7b483,0xaaa29b,13,12,.28,0,true,0,1),
 hulk: BOSS_FX.hulk,
 hulkbuster:style(0x96d3e8,0xf3ca89,0x868d92,22,19,.42,6,true,3,1.1)
};
export function combatFxStyle(ev:CombatEvent):CombatFxStyle|null{
 const boss=ev.source&&ev.source in BOSS_FX?BOSS_FX[ev.source as BossKind]:null;
 const hero=ev.source&&ev.source in HERO_FX?HERO_FX[ev.source as keyof typeof HERO_FX]:HERO_FX.spiderman;
 const ringRadius=Number.isFinite(ev.radius)?Math.min(18,Math.max(.2,ev.radius!)):undefined;
 switch(ev.type){
 case 'boss_slam':case 'boss_claw':case 'boss_charge':case 'boss_beam':case 'boss_phase':case 'boss_intro':case 'boss_stagger':{
  const s=boss??BOSS_FX.rhino;
  return {...s,ring:ev.type==='boss_slam'?(ringRadius??s.ring):ev.type==='boss_phase'?3.2:ev.type==='boss_stagger'?1.8:0,arc:ev.type==='boss_claw'||ev.type==='boss_charge'||ev.type==='boss_beam',dust:ev.type==='boss_slam'?s.dust:ev.type==='boss_charge'?2:0,lift:ev.type==='boss_slam'?.2:ev.type==='boss_beam'?0:s.lift,sparks:ev.type==='boss_intro'?8:s.sparks};
 }
 case 'melee_hit':return {...hero,ring:0,dust:0,arc:true,sparks:12};
 case 'heavy_hit':case 'finisher':return {...hero,ring:ev.label==='GROUND SLAM'?(ringRadius??8.5):0,sparks:22,dust:ev.label==='GROUND SLAM'?3:1,life:.4,arc:true};
 case 'web_shot':case 'swing_attach':case 'web_pull':case 'web_zip':return style(0xf1f0e9,0xbacbd2,0xbfc5c8,8,9,.26);
 case 'web_bomb_detonate':return style(0xefeee5,0xbbccd4,0xd2d1c8,26,14,.46,7,true,2,.35);
 case 'electric_arc':return style(0x93d4ee,0xe9e2ae,0xabcbd2,20,16,.38,0,true);
 case 'concussive_blast':return style(0xeed3a0,0xf5e3c7,0xa19b8a,24,18,.48,8,true,4,.35);
 case 'perfect_dodge':return style(0xe4ebf0,0xa7c3d8,0xaaaab8,10,10,.35,0,true);
 case 'suit_power':return {...hero,ring:3,sparks:25,dust:0};
 case 'hulk_smash':return {...BOSS_FX.hulk,ring:ringRadius??9};
 case 'hulk_clap':return {...BOSS_FX.hulk,ring:ringRadius??12,lift:.6,dust:3};
 case 'hulk_roar':return {...BOSS_FX.hulk,ring:3.4,lift:1.5,dust:0};
 case 'repulsor_blast':return {...HERO_FX.hulkbuster,ring:0,dust:0,lift:0};
 case 'doom_blast':return {...BOSS_FX.doom,ring:0,dust:0,lift:0};
 case 'doom_shield':return {...BOSS_FX.doom,ring:2.8,dust:0,arc:false};
 case 'land_hard':return style(0xd0c7b7,0xe4dbcf,0x9c9182,7,7,.38,1.5,false,3,.1);
 case 'swing_boost':case 'point_launch':return style(0xd8e4e9,0xa4b8c9,0xb0c0c0,10,15,.26,0,true,0,.6);
 case 'player_hit':return style(0xe8bd94,0xa64039,0x9b8279,10,8,.25);
 case 'bullet_muzzle':return style(0xffdeb1,0xe7b56d,0xb6b3a9,7,12,.14,0,false,0,0);
 case 'crate_break':return style(0xe1bd8c,0xcfb89b,0x8b7761,18,11,.52,0,false,4,0);
 case 'projectile_impact':return style(0xe6d4b5,0xece5db,0x988b79,8,9,.22,0,false,0,0);
 case 'enemy_ko':return style(0xd9c9b1,0xd7d5cc,0x8b8379,7,5,.32,0,false,1,.3);
 case 'crime_clear':case 'victory':return null;
 case 'drone_deploy':return style(0xc1d6e0,0xf0c8a1,0x999da0,10,8,.26,0,false,0,.2);
 default:return null;
 }
}
export function projectileFx(p:Pick<Projectile,'type'|'source'>):{color:number;length:number;width:number}{
 if(p.type==='bullet')return {color:0xf0d5a4,length:1.5,width:.075};
 if(p.type==='plasma'&&p.source==='darkseid')return {color:0xff4b4b,length:1.8,width:.38};
 if(p.type==='plasma'&&p.source==='venom')return {color:0x8b749f,length:1.1,width:.32};
 if(p.type==='plasma'&&p.source==='abomination')return {color:0x84cc16,length:1.4,width:.36};
 if(p.type==='plasma')return {color:p.source==='hulkbuster'?0xb2e0ec:0x76c9a0,length:1.3,width:.3};
 if(p.type==='volt_bolt'||p.type==='electric_web')return {color:0xcbe1a5,length:1.1,width:.17};
 if(p.type==='web_bomb')return {color:0xe6e3d8,length:.6,width:.32};
 if(p.type==='drone_bolt')return {color:0xf3bf9e,length:.9,width:.15};
 return {color:0xe9edf0,length:1.0,width:.12};
}
export function combatFxBudget(high:boolean,reduced:boolean){return {sparks:reduced?48:high?160:96,arcs:reduced?3:high?8:5,dust:reduced?0:high?12:6,emission:reduced?.35:high?1:.65};}
