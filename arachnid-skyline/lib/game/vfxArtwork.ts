import type {CombatEvent} from './types';
export const FX_ARTWORK=["slash_01","slash_02","slash_03","slash_04","spark_01","spark_03","spark_05","spark_07","smoke_01","smoke_04","smoke_06","smoke_09","magic_01","magic_02","magic_03","magic_05","muzzle_01","muzzle_03","muzzle_05","trace_01","trace_03","trace_05","trace_07","circle_02","circle_03","circle_05","dirt_01","dirt_02","dirt_03","scratch_01","twirl_01","twirl_03","generated_web_splat","generated_web_bolt","generated_impact"] as const;
export type FxArtwork=typeof FX_ARTWORK[number];
export type FxLayer={frames:readonly FxArtwork[];size:number;duration:number;opacity:number;placement:'camera'|'ground'|'attack';color:number;delay?:number;blend?:'normal'|'add';grow?:number};
const layer=(frames:readonly FxArtwork[],size:number,duration:number,opacity:number,placement:FxLayer['placement'],color:number,extra:Partial<FxLayer>={}):FxLayer=>({frames,size,duration,opacity,placement,color,...extra});
const slash=['slash_01','slash_02','slash_03','slash_04'] as const;
const spark=['spark_01','spark_03','spark_05','spark_07'] as const;
const smoke=['smoke_01','smoke_04','smoke_06','smoke_09'] as const;
const magic=['magic_01','magic_02','magic_03','magic_05'] as const;
const flash=['muzzle_01','muzzle_03','muzzle_05'] as const;
const ring=['circle_02','circle_03','circle_05'] as const;
const trace=['trace_01','trace_03','trace_05','trace_07'] as const;
export function artworkLayers(ev:CombatEvent):FxLayer[]{
 const radius=Math.max(.6,Math.min(15,ev.radius??4));
 if(ev.type==='bullet_muzzle')return [layer(flash,1.05,.13,.95,'camera',0xffe1bc,{blend:'add'})];
 if(ev.type==='crate_break')return [layer(['dirt_01','dirt_02','dirt_03'],2.5,.42,.72,'camera',0xc2ad94),layer(smoke,2.4,.65,.34,'camera',0xaaa49a,{grow:1.6})];
 if(ev.type==='projectile_impact'&&['web','impact_web','electric_web','web_bomb'].includes(ev.projectileKind??''))return [layer(['generated_web_splat'],1.8,.42,.95,'camera',0xffffff,{grow:.9})];
 if(ev.type==='projectile_impact')return [layer(spark,.7,.21,.65,'camera',ev.projectileKind==='bullet'?0xf3d4a7:ev.source==='doom'?0x9bd3a9:0xd9e4e9)];
 const ground=ev.type==='boss_slam'||ev.type==='hulk_smash'||ev.type==='hulk_clap'||ev.label==='GROUND SLAM';
 if(ground){
  const gamma=ev.source==='hulk'||ev.type.startsWith('hulk_'),magicAttack=ev.source==='doom',venom=ev.source==='venom';
  const color=gamma?0xb8c69a:magicAttack?0x78b69a:venom?0x8b789c:0xd6c6ab;
  return [layer(ring,radius*2,.53,.54,'ground',color,{grow:1,blend:'normal'}),layer(smoke,Math.min(5,radius*.85),.82,.38,'camera',0xa29889,{delay:.035,grow:1.7}),layer(magicAttack?magic:venom?['scratch_01','twirl_03']:['dirt_01','dirt_02','dirt_03'],Math.min(4,radius*.6),.39,.68,'camera',color)];
 }
 if(ev.type==='doom_blast'||ev.type==='doom_shield'||ev.source==='doom'&&ev.type.startsWith('boss_'))return [layer(magic,ev.type==='doom_shield'?5:2.4,.42,.72,'camera',0x87d1aa,{blend:'add',grow:1.15}),layer(ring,2.1,.35,.44,'attack',0xe1c991,{delay:.03})];
 if(ev.source==='venom'&&ev.type.startsWith('boss_'))return [layer(['scratch_01','twirl_01','twirl_03'],3.4,.34,.82,'attack',0x5b4b72,{grow:1.25}),layer(slash,2.1,.27,.52,'attack',0xb6a1cc,{delay:.035})];
 if(ev.type==='repulsor_blast'||ev.source==='hulkbuster'&&['heavy_hit','suit_power'].includes(ev.type))return [layer(flash,1.65,.18,.72,'camera',0xc5e5ef,{blend:'add'}),layer(trace,2.5,.28,.66,'attack',0x8fcce6,{grow:1.15})];
 if(ev.type==='boss_charge'||ev.type==='boss_claw'||ev.type==='boss_beam'){
  const vulture=ev.source==='vulture';
  return [layer(vulture?trace:slash,vulture?3.2:3.8,.32,.72,'attack',vulture?0xd7e8ec:0xd9bf95),layer(spark,1.8,.23,.67,'camera',0xf0dfc0,{delay:.045})];
 }
 if(ev.source==='hulk'&&['melee_hit','heavy_hit','finisher'].includes(ev.type))return [layer(['dirt_01','dirt_02','dirt_03'],2.3,.35,.73,'camera',0xc6b6a0),layer(slash,2.8,.28,.65,'attack',0xb6c39b)];
 if(ev.source==='hulkbuster'&&ev.type==='melee_hit')return [layer(spark,1.8,.23,.72,'camera',0xf2d4aa),layer(slash,2.4,.28,.68,'attack',0xc0dbe7)];
 if(ev.label==='WEBBED!'||ev.label==='IMPACT WEB!')return [layer(['generated_web_splat'],1.65,.38,.95,'camera',0xffffff),layer(spark,.8,.22,.55,'camera',0xddeaf0)];
 if(ev.type==='melee_hit'||ev.type==='heavy_hit'||ev.type==='finisher')return [layer(['generated_impact'],ev.type==='melee_hit'?1.4:ev.type==='finisher'?2.9:2.15,.28,.95,'camera',0xffffff,{grow:.85}),layer(slash,ev.type==='melee_hit'?1.65:2.6,.25,.72,'attack',0xf1e5d3)];
 if(ev.type==='electric_arc')return [layer(magic,2.2,.35,.68,'camera',0xa3dcf1,{blend:'add'}),layer(spark,1.6,.22,.64,'camera',0xdceef4)];
 if(ev.type==='web_bomb_detonate')return [layer(['generated_web_splat'],3.4,.43,.88,'camera',0xffffff,{grow:1.35}),layer(spark,1.2,.24,.4,'camera',0xced9e1)];
 if(['web_shot','web_pull','web_zip','swing_attach','swing_boost','point_launch'].includes(ev.type))return [layer([ev.type==='swing_attach'?'generated_web_splat':'generated_web_bolt'],ev.type==='swing_attach'?1.0:1.3,.26,.92,'camera',0xffffff)];
 if(ev.type==='concussive_blast')return [layer(ring,12,.46,.58,'ground',0xe6d3b5,{grow:1}),layer(smoke,3.4,.68,.33,'camera',0xb7a38a,{grow:1.5})];
 if(ev.type==='land_hard')return [layer(smoke,1.8,.55,.32,'camera',0xb0a698,{grow:1.55})];
 if(['boss_phase','suit_power','hulk_roar','boss_intro','boss_stagger','perfect_dodge'].includes(ev.type))return [layer(magic,ev.type==='boss_intro'?2.5:1.8,.35,.54,'camera',ev.source==='hulk'?0xb9d19a:0xd2e2ec)];
 if(ev.type==='player_hit'||ev.type==='enemy_ko')return [layer(spark,.95,.19,.55,'camera',0xf3cb9e)];
 return [];
}
export function artworkFrameIndex(progress:number,count:number):number{return Math.min(Math.max(0,count-1),Math.max(0,Math.floor(Math.min(1,Math.max(0,progress))*count)));}
