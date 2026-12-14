import {generateCityLayout,refreshBuildingIndex,type CityLayout} from './cityData';
import type {BuildingAABB,BossState} from './types';
export type InteriorKind='warehouse'|'laboratory'|'sewer'|'hideout';
export const INTERIOR_NAMES:Record<InteriorKind,string>={warehouse:'Syndicate warehouse',laboratory:'Research laboratory',sewer:'Utility sewer',hideout:'Villain safehouse'};
export function parseInterior(s:string|null):InteriorKind|null{return s==='warehouse'||s==='laboratory'||s==='sewer'||s==='hideout'?s:null;}
export const ROOM_CEILING=8;
export type InteriorBlock={id:string;x:number;z:number;w:number;d:number;h:number;kind:'wall'|'partition'|'rack'|'bench'|'crate'|'pipe'|'console'};
export function interiorBlocks(kind:InteriorKind):InteriorBlock[]{
 const blocks:InteriorBlock[]=[{id:'west',x:-18.25,z:0,w:.5,d:60,h:8,kind:'wall'},{id:'east',x:18.25,z:0,w:.5,d:60,h:8,kind:'wall'},{id:'north',x:0,z:-30.25,w:37,d:.5,h:8,kind:'wall'},{id:'south',x:0,z:30.25,w:37,d:.5,h:8,kind:'wall'}];
 const add=(x:number,z:number,w:number,d:number,h:number,type:InteriorBlock['kind'])=>blocks.push({id:type+'_'+blocks.length,x,z,w,d,h,kind:type});
 if(kind==='warehouse'){for(const x of [-12,12])for(const z of [-20,-6,8])add(x,z,3.5,8,4.5,'rack');for(const x of [-6,6])add(x,-23,3,3,1.6,'crate');}
 if(kind==='laboratory'){for(const x of [-11,11])for(const z of [-16,0,15])add(x,z,3,7,1.15,'bench');add(0,-20,8,2.5,1.35,'console');for(const x of [-12,12])add(x,-25,5,1.2,4.5,'partition');}
 if(kind==='sewer'){for(const x of [-14,14])for(const z of [-21,-7,7,21])add(x,z,1.8,4,2.4,'pipe');for(const x of [-8,8])add(x,-21,3,1.1,3.3,'partition');}
 if(kind==='hideout'){for(const x of [-12,12]){add(x,-19,5,2.8,1.5,'console');add(x,-4,3,8,2.5,'rack');add(x,15,4,3,1.2,'bench');}add(0,-23,5,2,2,'crate');}
 return blocks;
}
export function createInteriorLayout(kind:InteriorKind):CityLayout{
 const city=generateCityLayout();
 const buildings:BuildingAABB[]=interiorBlocks(kind).map(b=>({id:'interior_'+b.id,x:b.x,z:b.z,width:b.w,depth:b.d,height:b.h,minX:b.x-b.w/2,maxX:b.x+b.w/2,minZ:b.z-b.d/2,maxZ:b.z+b.d/2,minY:0,maxY:b.h,style:'warehouse',colorIndex:0,isClimbable:false,isSwingable:false}));
 refreshBuildingIndex(buildings);
 return {...city,interiorKind:kind,mapKind:'manhattan-preview',buildings,zipPoints:[],activeStreets:[],streetThreats:[],avenueXs:[],streetZs:[],worldHalfSize:36,worldBounds:{minX:-22,maxX:22,minZ:-34,maxZ:34},waterlineZ:50,groundHeightAt:()=>0,landAt:(x,z)=>Math.abs(x)<18&&Math.abs(z)<30,spawnPos:{x:0,y:0,z:23},spawnYaw:0,parkRect:{minX:0,maxX:0,minZ:0,maxZ:0}};
}

export const INTERIOR_OBJECTIVES:Record<InteriorKind,{title:string;scan:string;target:{x:number;y:number;z:number};spawns:{x:number;y:number;z:number;archetype:import('./types').EnemyArchetype}[]}>={
 warehouse:{title:'Stolen cargo',scan:'Scan the cargo manifest',target:{x:0,y:0,z:-24},spawns:[{x:-4,y:0,z:1,archetype:'thug'},{x:4,y:0,z:-9,archetype:'marksman'},{x:0,y:0,z:-18,archetype:'enforcer'}]},
 laboratory:{title:'Contaminated research',scan:'Scan the research terminal',target:{x:0,y:0,z:-16},spawns:[{x:-4,y:0,z:0,archetype:'acrobat'},{x:4,y:0,z:-8,archetype:'thug'},{x:0,y:0,z:-12,archetype:'marksman'}]},
 sewer:{title:'Underground transmission',scan:'Scan the relay signal',target:{x:0,y:0,z:-25},spawns:[{x:-4,y:0,z:3,archetype:'thug'},{x:4,y:0,z:-8,archetype:'acrobat'},{x:0,y:0,z:-17,archetype:'brute'}]},
 hideout:{title:'Syndicate intelligence',scan:'Scan the stolen intelligence',target:{x:0,y:0,z:-19},spawns:[{x:-4,y:0,z:2,archetype:'enforcer'},{x:4,y:0,z:-6,archetype:'marksman'},{x:0,y:0,z:-14,archetype:'brute'}]}
};
export function interiorScanProgress(current:number,dt:number,held:boolean,remaining:number,distance:number){return remaining>0||!held||distance>3?0:Math.min(2.5,current+Math.max(0,dt));}

export const INTERIOR_EXIT={x:0,y:0,z:27};
export function atInteriorExit(p:{x:number;y:number;z:number}):boolean{return Math.hypot(p.x-INTERIOR_EXIT.x,p.z-INTERIOR_EXIT.z)<3.2&&Math.abs(p.y-INTERIOR_EXIT.y)<1.8;}


/** Campaign interiors have authored sequences; standalone encounter previews keep their original flow. */
type InteriorSpawn=typeof INTERIOR_OBJECTIVES[InteriorKind]['spawns'][number];
export interface InteriorBeat {
 kind:'scan'|'web'|'defend'|'boss'|'extract';
 boss?:'shocker'|'lizard';
 label:string;
 target:{x:number;y:number;z:number};
 seconds:number;
 deadlineSeconds?:number;
 requiresClear?:boolean;
 reinforcements?:InteriorSpawn[];
}
const at=(x:number,z:number)=>({x,y:0,z});
export const CAMPAIGN_INTERIOR_BEATS:Record<InteriorKind,readonly InteriorBeat[]>={
 warehouse:[
  {kind:'scan',label:'Recover the shipping manifest',target:at(0,-24),seconds:2.5,requiresClear:true},
  {kind:'scan',label:'Cross-check the hidden cargo inventory',target:at(-5,-10),seconds:2.5},
  {kind:'extract',label:'Carry the evidence back to the street',target:INTERIOR_EXIT,seconds:0},
 ],
 hideout:[
  {kind:'scan',label:'Copy the syndicate contact list',target:at(0,-19),seconds:2.5,requiresClear:true},
  {kind:'defend',label:'Protect the intelligence upload',target:at(0,-12),seconds:8,requiresClear:true,reinforcements:[{...at(-5,8),archetype:'thug'},{...at(5,12),archetype:'marksman'}]},
  {kind:'boss',boss:'shocker',label:'Defeat Shocker and disable his resonance gauntlets',target:at(0,-7),seconds:0},
  {kind:'extract',label:'Escape with the intelligence',target:INTERIOR_EXIT,seconds:0},
 ],
 sewer:[
  {kind:'web',label:'Web shut the western contaminated conduit',target:at(-8,7),seconds:0},
  {kind:'web',label:'Web shut the eastern contaminated conduit',target:at(8,-9),seconds:0},
  {kind:'boss',boss:'lizard',label:'Stop the Lizard before the contamination spreads',target:at(0,-14),seconds:0},
  {kind:'scan',label:'Trace the source of the underground transmission',target:at(0,-25),seconds:2.5,requiresClear:true},
  {kind:'extract',label:'Escape before the contaminated surge',target:INTERIOR_EXIT,seconds:0,deadlineSeconds:25,reinforcements:[{...at(-4,12),archetype:'acrobat'},{...at(4,19),archetype:'thug'}]},
 ],
 laboratory:[
  {kind:'scan',label:'Identify the gamma controller',target:at(0,-16),seconds:2.5,requiresClear:true},
  {kind:'web',label:'Jam the backup power relay with a web shot',target:at(5,-8),seconds:0},
  {kind:'defend',label:'Keep the controller isolated until Stark finishes the transfer',target:at(0,-24),seconds:10,requiresClear:true,reinforcements:[{...at(-4,7),archetype:'enforcer'},{...at(4,12),archetype:'acrobat'},{...at(0,17),archetype:'marksman'}]},
  {kind:'extract',label:'Extract the controller data',target:INTERIOR_EXIT,seconds:0},
 ],
};
export function interiorBossComplete(beat:InteriorBeat,boss:Pick<BossState,'kind'|'action'|'hp'|'active'>):boolean{return beat.kind==='boss'&&beat.boss===boss.kind&&boss.action==='defeated'&&boss.hp<=0&&!boss.active;}
export function interiorDeadline(beat:InteriorBeat,elapsed:number){return beat.deadlineSeconds===undefined?undefined:Math.max(0,beat.deadlineSeconds-elapsed);}
export function advanceInteriorBeat(beat:InteriorBeat,progress:number,dt:number,distance:number,remaining:number,scanHeld:boolean,webPressed:boolean):{progress:number;complete:boolean}{
 const clear=!beat.requiresClear||remaining===0;
 if(beat.kind==='boss')return {progress:0,complete:false};
 if(beat.kind==='extract')return {progress:0,complete:distance<=3.2&&scanHeld&&clear};
 if(beat.kind==='web')return {progress:0,complete:distance<=6&&webPressed&&clear};
 const nearby=distance<=(beat.kind==='defend'?7:3);
 const active=nearby&&(beat.kind==='defend'||(scanHeld&&clear));
 const next=active?Math.min(beat.seconds,progress+Math.max(0,dt)):beat.kind==='defend'?Math.max(0,progress-Math.max(0,dt)*.5):0;
 return {progress:next,complete:next>=beat.seconds&&clear};
}
