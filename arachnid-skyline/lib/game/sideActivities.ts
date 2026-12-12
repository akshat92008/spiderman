import {nearbyBuildings,type CityLayout} from './cityData';
import {footprintOverlaps} from './buildingFootprints';
import type {EnemyArchetype,EnemyState,PlayerState,Vec3} from './types';
import type {WorldCombatState} from './combat';

export type SideKind='collectible'|'traversal'|'combat'|'rescue';
export type Medal='bronze'|'silver'|'gold';
export interface SideRecord {runs:number;bestSeconds:number;medal:Medal}
export type SideRecords=Record<string,SideRecord>;
export interface SideActivity {id:string;title:string;kind:SideKind;region:number;points:number;limit:number;gold:number;silver:number;waves?:EnemyArchetype[][]}
const item=(id:string,title:string,kind:SideKind,region:number,points:number,limit:number,gold:number,silver:number,waves?:EnemyArchetype[][]):SideActivity=>({id,title,kind,region,points,limit,gold,silver,waves});
export const SIDE_ACTIVITIES:SideActivity[]=[
 item('cache_midtown','Midtown evidence caches','collectible',0,4,0,0,0),
 item('cache_park','Park research samples','collectible',1,4,0,0,0),
 item('cache_harbor','Harbor lost equipment','collectible',2,4,0,0,0),
 item('race_midtown','Midtown skyline sprint','traversal',0,5,100,43,68),
 item('race_park','Park perimeter circuit','traversal',1,5,110,49,76),
 item('race_harbor','Harbor express','traversal',2,6,130,58,92),
 item('arena_midtown','Syndicate hideout','combat',0,1,150,60,100,[['thug','marksman','acrobat'],['brute','enforcer','marksman']]),
 item('arena_park','Park defense','combat',1,1,170,70,115,[['thug','brute','marksman'],['acrobat','enforcer','brute']]),
 item('arena_harbor','Dockyard endurance','combat',2,1,210,95,145,[['thug','marksman','thug'],['enforcer','acrobat','brute'],['marksman','brute','enforcer']]),
 item('rescue_midtown','Emergency response','rescue',0,1,120,55,85,[['thug','marksman','acrobat']]),
 item('rescue_park','Park evacuation','rescue',1,1,130,62,95,[['brute','thug','enforcer']]),
 item('rescue_harbor','Harbor extraction','rescue',2,1,145,75,110,[['marksman','enforcer','acrobat']]),
 item('race_courier','Midtown courier circuit','traversal',0,8,160,70,112),
 item('race_waterfront','Waterfront relay sprint','traversal',2,8,180,80,125),
 item('cache_evacuation','Evacuation supply search','collectible',1,6,0,0,0),
 item('cache_smuggling','Smuggler evidence trail','collectible',2,7,0,0,0),
 item('arena_marksmen','Crossfire gauntlet','combat',0,1,175,70,120,[['marksman','marksman','thug'],['marksman','acrobat','enforcer'],['marksman','brute','thug']]),
 item('arena_heavy','Gamma containment drill','combat',1,1,220,100,155,[['brute','enforcer','thug'],['brute','acrobat','enforcer'],['brute','brute','marksman']]),
 item('rescue_blackout','Blackout response','rescue',0,1,155,70,110,[['thug','enforcer','marksman'],['acrobat','marksman','thug']]),
 item('rescue_quarantine','Quarantine extraction','rescue',2,1,170,80,120,[['brute','acrobat','thug'],['enforcer','marksman','acrobat']])
];
export interface SideRun {activity:SideActivity;stage:'travel'|'active'|'completed'|'failed';site:Vec3|null;route:Vec3[];index:number;wave:number;elapsed:number;hold:number;retryAt:number;attempt:number;rewarded:boolean;medal:Medal|null;xp:number}
export interface SideHud {title:string;kind:SideKind;selected:number;total:number;completed:number;stage:SideRun['stage']|'idle';objective:string;elapsed:number;limit:number;progress:number;medal:Medal|null;best:SideRecord|null}
export function sideMedal(a:SideActivity,seconds:number):Medal{return !a.limit||seconds<=a.gold?'gold':seconds<=a.silver?'silver':'bronze';}
const rank:Record<Medal,number>={bronze:1,silver:2,gold:3};
export function normalizeSideRecords(value:unknown):SideRecords{
 const out:SideRecords={};if(!value||typeof value!=='object')return out;
 for(const a of SIDE_ACTIVITIES){const v=(value as Record<string,unknown>)[a.id] as Partial<SideRecord>|undefined;
  if(v&&Number.isInteger(v.runs)&&v.runs!>0&&Number.isFinite(v.bestSeconds)&&v.bestSeconds!>=0&&['bronze','silver','gold'].includes(v.medal??''))out[a.id]={runs:v.runs!,bestSeconds:v.bestSeconds!,medal:v.medal!};
 }return out;
}
export function recordSideResult(records:SideRecords,a:SideActivity,seconds:number){
 const medal=sideMedal(a,seconds),previous=records[a.id];
 const improved=!previous||rank[medal]>rank[previous.medal];
 return {records:{...records,[a.id]:{runs:(previous?.runs??0)+1,bestSeconds:Math.min(previous?.bestSeconds??Infinity,seconds),medal:!previous||rank[medal]>=rank[previous.medal]?medal:previous.medal}},medal,xp:improved?(!previous?200:100)*rank[medal]:0};
}
export function startSideActivity(activity:SideActivity):SideRun{return {activity,stage:'travel',site:null,route:[],index:0,wave:0,elapsed:0,hold:0,retryAt:0,attempt:0,rewarded:false,medal:null,xp:0};}
export const sideDistance=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);
export function sideDistrict(city:CityLayout,region:number):Vec3{
 if(region===0)return {...city.crimeLocations.armoredHeist};
 if(region===2)return {...city.crimeLocations.waterfrontHostage};
 const x=(city.parkRect.minX+city.parkRect.maxX)/2,z=(city.parkRect.minZ+city.parkRect.maxZ)/2;
 return{x,y:city.groundHeightAt?.(x,z)??0,z};
}
export function sideSafePoint(city:CityLayout,center:Vec3,seed:number,previous:Vec3[],radius:number):Vec3|null{
 for(const r of [radius,radius*.75,radius*.5,radius*.25,0])for(let i=0;i<20;i++){
  const a=seed*.83+i*2.399963,x=center.x+Math.cos(a)*r,z=center.z+Math.sin(a)*r;
  const bounds=city.worldBounds??{minX:-city.worldHalfSize,maxX:city.worldHalfSize,minZ:-city.worldHalfSize,maxZ:city.worldHalfSize};
  if(x<bounds.minX+2||x>bounds.maxX-2||z<bounds.minZ+2||z>bounds.maxZ-2||city.landAt&&!city.landAt(x,z))continue;
  const y=city.groundHeightAt?.(x,z)??0,p={x,y,z};
  if(!Number.isFinite(y)||previous.some(v=>sideDistance(p,v)<Math.min(radius*.4,14)))continue;
  if(nearbyBuildings(city.buildings,x,z,1.2).some(b=>b.minY<y+2.5&&b.maxY>y+.1&&x+1.2>b.minX&&x-1.2<b.maxX&&z+1.2>b.minZ&&z-1.2<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,1.2,b.footprint))))continue;
  return p;
 }return null;
}
const encounterId=(run:SideRun)=>'side_'+run.activity.id;
export function clearSideEnemies(w:WorldCombatState,r:SideRun){w.enemies=w.enemies.filter(e=>e.crimeId!==encounterId(r));}
type Spawn=(id:string,kind:EnemyArchetype,position:Vec3,crimeId:string)=>EnemyState;
function spawnWave(w:WorldCombatState,r:SideRun,city:CityLayout,spawn:Spawn):boolean{
 const types=r.activity.waves?.[r.wave]??[],points:Vec3[]=[];
 for(let i=0;i<types.length;i++){const p=sideSafePoint(city,r.site!,i+r.wave*7+r.attempt,points,12)??sideSafePoint(city,r.site!,i+r.wave*7+r.attempt,points,22);if(!p)return false;points.push(p);}
 clearSideEnemies(w,r);
 w.enemies.push(...types.map((kind,i)=>spawn(encounterId(r)+'_'+r.wave+'_'+i,kind,points[i],encounterId(r))));
 return true;
}
export function sideWaypoint(city:CityLayout,r:SideRun,world?:WorldCombatState,viewer?:Vec3):Vec3|null{
 if(r.stage==='completed'||r.stage==='failed')return null;
 if(r.stage==='travel')return r.site??sideDistrict(city,r.activity.region);
 if(world&&viewer&&(r.activity.kind==='combat'||r.activity.kind==='rescue')){
  const enemies=world.enemies.filter(e=>e.crimeId===encounterId(r)&&e.hp>0&&e.aiState!=='ko');
  if(enemies.length)return enemies.reduce((a,b)=>sideDistance(a.position,viewer)<=sideDistance(b.position,viewer)?a:b).position;
 }
 return r.route[r.index]??r.site;
}
export function tickSideActivity(w:WorldCombatState,r:SideRun,player:PlayerState,city:CityLayout,dt:number,spawn:Spawn):void{
 if(r.stage==='completed'||r.stage==='failed')return;
 const a=r.activity,center=sideDistrict(city,a.region);
 if(r.stage==='travel'){
  if(sideDistance(player.position,center)>90)return;
  if(!r.site){if(w.elapsedSec<r.retryAt)return;r.retryAt=w.elapsedSec+1;r.site=sideSafePoint(city,center,SIDE_ACTIVITIES.indexOf(a)+r.attempt++,[],32);if(!r.site)return;}
  if(sideDistance(player.position,r.site)>9||Math.abs(player.position.y-r.site.y)>6)return;
  if(a.kind==='collectible'||a.kind==='traversal'){
   const points:Vec3[]=[];let last=r.site;
   for(let i=0;i<a.points;i++){const p=sideSafePoint(city,last,i+SIDE_ACTIVITIES.indexOf(a)*3+r.attempt,[r.site,...points],a.kind==='traversal'?48:28);if(!p){r.site=null;r.retryAt=w.elapsedSec+2;return;}points.push(p);last=p;}
   r.route=points;
  }else if(!spawnWave(w,r,city,spawn)){r.site=null;r.retryAt=w.elapsedSec+2;return;}
  r.stage='active';r.elapsed=0;return;
 }
 r.elapsed+=dt;
 if(a.limit&&r.elapsed>=a.limit){r.stage='failed';clearSideEnemies(w,r);return;}
 if(a.kind==='collectible'||a.kind==='traversal'){
  const next=r.route[r.index];
  if(next&&sideDistance(player.position,next)<(a.kind==='traversal'?10:5)&&Math.abs(player.position.y-next.y)<(a.kind==='traversal'?9:5)){
   r.index++;if(r.index>=r.route.length)r.stage='completed';
  }
  return;
 }
 if(w.enemies.some(e=>e.crimeId===encounterId(r)&&e.hp>0&&e.aiState!=='ko'))return;
 if(r.wave+1<(a.waves?.length??0)){
  if(w.elapsedSec<r.retryAt)return;r.retryAt=w.elapsedSec+1;r.wave++;
  if(!spawnWave(w,r,city,spawn)){r.wave--;r.attempt++;}
  return;
 }
 if(a.kind==='rescue'){
  const near=sideDistance(player.position,r.site!)<8&&Math.abs(player.position.y-r.site!.y)<5;
  r.hold=near?r.hold+dt:Math.max(0,r.hold-dt);
  if(r.hold<3)return;
 }
 r.stage='completed';clearSideEnemies(w,r);
}
export function sideHud(selected:number,run:SideRun|null,records:SideRecords,w:WorldCombatState):SideHud{
 const a=run?.activity??SIDE_ACTIVITIES[selected],completed=Object.keys(records).length;
 let objective=']: select next activity · K: accept',progress=0;
 if(run){
  if(run.stage==='travel')objective='Reach marked district and approach the activity point';
  else if(run.stage==='active'){
   if(a.kind==='collectible'||a.kind==='traversal'){objective=(a.kind==='collectible'?'Recover cache ':'Pass checkpoint ')+(run.index+1)+'/'+a.points;progress=run.index/a.points;}
   else{const alive=w.enemies.filter(e=>e.crimeId===encounterId(run)&&e.hp>0&&e.aiState!=='ko').length;
    objective=alive?'Wave '+(run.wave+1)+'/'+a.waves!.length+' · '+alive+' hostiles':a.kind==='rescue'?'Secure evacuation point · '+Math.round(Math.min(1,run.hold/3)*100)+'%':'Preparing reinforcements';
    progress=a.kind==='rescue'?Math.min(1,run.hold/3):run.wave/a.waves!.length;
   }
  }else if(run.stage==='completed'){objective=(run.medal??'gold').toUpperCase()+' · '+(run.xp? '+'+run.xp+' XP':'Personal best challenge')+' · K: replay / ]: next';progress=1;}
  else objective='Time expired · K: retry / ]: next';
 }
 return {title:a.title,kind:a.kind,selected:selected+1,total:SIDE_ACTIVITIES.length,completed,stage:run?.stage??'idle',objective,elapsed:run?.elapsed??0,limit:a.limit,progress,medal:run?.medal??null,best:records[a.id]??null};
}
