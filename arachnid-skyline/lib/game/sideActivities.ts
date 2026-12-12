import {nearbyBuildings,type CityLayout} from './cityData';
import {footprintOverlaps} from './buildingFootprints';
import type {BossState,CombatEvent,EnemyArchetype,EnemyState,PlayerState,Vec3} from './types';
import {createBossState,type WorldCombatState} from './combat';

export type SideKind='collectible'|'traversal'|'combat'|'rescue'|'boss';
export type Medal='bronze'|'silver'|'gold';
export interface SideRecord {runs:number;bestSeconds:number;medal:Medal}
export type SideRecords=Record<string,SideRecord>;
export interface SideActivity {id:string;title:string;kind:SideKind;region:number;points:number;limit:number;gold:number;silver:number;waves?:EnemyArchetype[][];story?:{arc:string;brief:string;complete:string;requires?:string;boss?:'shocker'|'lizard'}}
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
// Narrative objectives share the tested activity runtime but are counted and rewarded separately.
function narrative(id:string,title:string,kind:SideKind,region:number,points:number,arc:string,brief:string,complete:string,requires?:string,boss?:'shocker'|'lizard'):SideActivity {
 const waves:EnemyArchetype[][]|undefined=kind==='combat'?[['thug','marksman','enforcer'],['brute','acrobat','marksman']]:kind==='rescue'?[['thug','enforcer','acrobat']]:undefined;
 return {...item(id,title,kind,region,points,0,0,0,waves),story:{arc,brief,complete,requires,boss}};
}
export const NARRATIVE_SIDE_MISSIONS:SideActivity[]=[
 narrative("story_shocker_1","Aftershock","collectible",0,4,"Shocker investigation","A series of bank vault failures left unusual vibration residue. Recover damaged security sensors.","The frequency matches Herman Schultz’s gauntlets.",undefined),
 narrative("story_shocker_2","The Fence","combat",0,1,"Shocker investigation","A stolen resonator has been traced to a crew handling experimental equipment. Recover it from the guards.","The resonator contains a second address and a planned robbery date.","story_shocker_1"),
 narrative("story_shocker_3","Resonance Breaker","boss",0,1,"Shocker investigation","The technician has isolated the gauntlet frequency. Intercept Schultz and shut down his resonator before the next robbery.","Schultz is in custody. The stolen resonator is disabled and the bank is safe.","story_shocker_2","shocker"),
 narrative("story_lizard_1","Missing Samples","collectible",1,4,"Lizard investigation","Recover discarded sample canisters linked to a missing research team.","These samples contain unstable regenerative compounds.",undefined),
 narrative("story_lizard_2","Containment Failure","rescue",2,1,"Lizard investigation","A laboratory worker escaped the transfer site. Clear the threats and secure the pickup point.","The worker identifies Connors as the source of the serum.","story_lizard_1"),
 narrative("story_lizard_3","The Last Dose","boss",2,1,"Lizard investigation","The escaped researcher has prepared an antidote. Stop Connors at the waterfront before his next mutation and create an opening for treatment.","Connors is subdued. The medical team can begin treatment with the antidote.","story_lizard_2","lizard"),
 narrative("story_syndicate_1","Unmarked Cargo","collectible",2,4,"Syndicate fallout","The seized manifests contain discrepancies. Find the missing shipment tags.","The tags identify a syndicate depot still operating after the raids.",undefined),
 narrative("story_syndicate_2","Depot Shutdown","combat",2,1,"Syndicate fallout","Clear the remaining depot guards before they distribute the stolen equipment.","The depot is secure; the final truck driver has requested protection.","story_syndicate_1"),
 narrative("story_syndicate_3","Last Witness","rescue",0,1,"Syndicate fallout","Protect the driver at the rendezvous point so they can testify.","The driver's testimony connects the remaining cargo to the syndicate leadership.","story_syndicate_2"),
 narrative("story_neighborhood_1","Signal Blackout","collectible",0,4,"Neighborhood watch","Emergency call boxes have been sabotaged. Recover the damaged components.","The damage was deliberate. A local crew is targeting the repair team.",undefined),
 narrative("story_neighborhood_2","Repair Team","rescue",0,1,"Neighborhood watch","Defend the repair team’s temporary refuge until their evacuation is ready.","The team is safe and the repair supplies have arrived.","story_neighborhood_1"),
 narrative("story_neighborhood_3","Safe Streets","combat",1,1,"Neighborhood watch","Remove the last crew blocking emergency access to the park.","The neighborhood’s emergency network is back online.","story_neighborhood_2"),
 narrative("story_symbiote_1","Residual Traces","collectible",2,5,"Symbiote aftermath","Recover residual biological samples before they reach the water supply.","The samples confirm a small number of contaminated storage sites remain.",undefined),
 narrative("story_symbiote_2","Isolation Zone","combat",2,1,"Symbiote aftermath","Clear the guards trying to retrieve contaminated containers.","The containers are quarantined and the recovery crew is ready.","story_symbiote_1"),
 narrative("story_symbiote_3","Recovery Detail","rescue",2,1,"Symbiote aftermath","Secure the recovery crew’s evacuation point.","The remaining samples are in containment.","story_symbiote_2"),
 narrative("story_latverian_1","Broken Network","collectible",0,5,"Latverian remnants","Recover damaged control modules left by Doom’s network.","The modules point to an unauthorized weapons cache.",undefined),
 narrative("story_latverian_2","Remnant Cell","combat",0,1,"Latverian remnants","Defeat the cell protecting the cache before it can reactivate the hardware.","The hardware has been secured; one final engineer needs extraction.","story_latverian_1"),
 narrative("story_latverian_3","Manhattan Rebuilt","rescue",1,1,"Latverian remnants","Protect the engineer while emergency services secure the final control site.","The last known control site is offline. The cleanup teams can take over.","story_latverian_2")
];
export const CITY_ACTIVITIES=[...SIDE_ACTIVITIES,...NARRATIVE_SIDE_MISSIONS];
export function canStartSideActivity(a:SideActivity,records:SideRecords):boolean {
 return !a.story||(!records[a.id]&&(!a.story.requires||Boolean(records[a.story.requires])));
}
export interface SideRun {activity:SideActivity;stage:'travel'|'active'|'completed'|'failed';site:Vec3|null;route:Vec3[];index:number;wave:number;elapsed:number;hold:number;retryAt:number;attempt:number;rewarded:boolean;medal:Medal|null;xp:number;boss?:BossState}
export interface SideHud {category:'story'|'challenge';arc?:string;brief?:string;locked:boolean;storyDone:boolean;title:string;kind:SideKind;selected:number;total:number;completed:number;stage:SideRun['stage']|'idle';objective:string;elapsed:number;limit:number;progress:number;medal:Medal|null;best:SideRecord|null}
export function sideMedal(a:SideActivity,seconds:number):Medal{return !a.limit||seconds<=a.gold?'gold':seconds<=a.silver?'silver':'bronze';}
const rank:Record<Medal,number>={bronze:1,silver:2,gold:3};
export function normalizeSideRecords(value:unknown):SideRecords{
 const out:SideRecords={};if(!value||typeof value!=='object')return out;
 for(const a of CITY_ACTIVITIES){const v=(value as Record<string,unknown>)[a.id] as Partial<SideRecord>|undefined;
  if(v&&Number.isInteger(v.runs)&&v.runs!>0&&Number.isFinite(v.bestSeconds)&&v.bestSeconds!>=0&&['bronze','silver','gold'].includes(v.medal??''))out[a.id]={runs:v.runs!,bestSeconds:v.bestSeconds!,medal:v.medal!};
 }return out;
}
export function recordSideResult(records:SideRecords,a:SideActivity,seconds:number){
 const medal=sideMedal(a,seconds),previous=records[a.id];
 if(a.story)return {records:previous?records:{...records,[a.id]:{runs:1,bestSeconds:seconds,medal:'gold' as const}},medal:'gold' as const,xp:previous?0:a.story.boss?900:350};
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
export function clearSideEnemies(w:WorldCombatState,r:SideRun){
 w.enemies=w.enemies.filter(e=>e.crimeId!==encounterId(r));
 if(r.boss&&w.boss===r.boss){w.boss.active=false;w.boss.telegraphType='none';w.boss.telegraphProgress=0;
  w.projectiles=w.projectiles.filter(p=>!p.id.startsWith('boss_'+r.boss!.kind+'_'));}
}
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
 if(r.boss?.active)return r.boss.position;
 if(world&&viewer&&(r.activity.kind==='combat'||r.activity.kind==='rescue')){
  const enemies=world.enemies.filter(e=>e.crimeId===encounterId(r)&&e.hp>0&&e.aiState!=='ko');
  if(enemies.length)return enemies.reduce((a,b)=>sideDistance(a.position,viewer)<=sideDistance(b.position,viewer)?a:b).position;
 }
 return r.route[r.index]??r.site;
}
export function tickSideActivity(w:WorldCombatState,r:SideRun,player:PlayerState,city:CityLayout,dt:number,spawn:Spawn,events:CombatEvent[]=[]):void{
 if(r.stage==='completed'||r.stage==='failed')return;
 const a=r.activity,center=sideDistrict(city,a.region);
 if(r.stage==='travel'){
  if(sideDistance(player.position,center)>90)return;
  if(!r.site){if(w.elapsedSec<r.retryAt)return;r.retryAt=w.elapsedSec+1;r.site=sideSafePoint(city,center,CITY_ACTIVITIES.indexOf(a)+r.attempt++,[],32);if(!r.site)return;}
  if(sideDistance(player.position,r.site)>9||Math.abs(player.position.y-r.site.y)>6)return;
  if(a.kind==='boss'){
   if(!a.story?.boss||w.boss.active)return;
   const point=sideSafePoint(city,r.site,CITY_ACTIVITIES.indexOf(a)+r.attempt,[r.site],13);
   if(!point){r.site=null;r.retryAt=w.elapsedSec+2;return;}
   const boss=createBossState(a.story.boss,point);
   boss.position={...point};boss.active=true;boss.introPlayed=true;boss.phase=1;boss.action='intro';boss.actionTimer=0;boss.actionDuration=1.6;
   w.boss=boss;r.boss=boss;
   events.push({type:'boss_intro',position:{...point},intensity:1.5});
  }else if(a.kind==='collectible'||a.kind==='traversal'){
   const points:Vec3[]=[];let last=r.site;
   for(let i=0;i<a.points;i++){const p=sideSafePoint(city,last,i+CITY_ACTIVITIES.indexOf(a)*3+r.attempt,[r.site,...points],a.kind==='traversal'?48:28);if(!p){r.site=null;r.retryAt=w.elapsedSec+2;return;}points.push(p);last=p;}
   r.route=points;
  }else if(!spawnWave(w,r,city,spawn)){r.site=null;r.retryAt=w.elapsedSec+2;return;}
  r.stage='active';r.elapsed=0;return;
 }
 r.elapsed+=dt;
 if(a.kind==='boss'){
  if(!r.boss||w.boss!==r.boss){r.stage='failed';return;}
  if(r.boss.hp<=0&&r.boss.action==='defeated'){r.stage='completed';clearSideEnemies(w,r);return;}
  if(!r.boss.active||sideDistance(player.position,r.boss.arenaCenter??r.site!)>95){r.stage='failed';clearSideEnemies(w,r);}
  return;
 }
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
 const a=run?.activity??CITY_ACTIVITIES[selected],catalog=a.story?NARRATIVE_SIDE_MISSIONS:SIDE_ACTIVITIES,completed=catalog.filter(x=>records[x.id]).length;
 const storyDone=Boolean(a.story&&records[a.id]),locked=Boolean(a.story&&!storyDone&&!canStartSideActivity(a,records));
 let objective=storyDone?'Story mission completed':locked?'Complete the preceding mission in this story arc first':']: select next activity · K: accept',progress=storyDone?1:0;
 if(run){
  if(run.stage==='travel')objective='Reach marked district and approach the activity point';
  else if(run.stage==='active'){
   if(a.kind==='boss'){objective='Defeat '+(run.boss?.name??a.title);progress=run.boss?1-run.boss.hp/run.boss.maxHp:0;}
   else if(a.kind==='collectible'||a.kind==='traversal'){objective=(a.kind==='collectible'?'Recover cache ':'Pass checkpoint ')+(run.index+1)+'/'+a.points;progress=run.index/a.points;}
   else{const alive=w.enemies.filter(e=>e.crimeId===encounterId(run)&&e.hp>0&&e.aiState!=='ko').length;
    objective=alive?'Wave '+(run.wave+1)+'/'+a.waves!.length+' · '+alive+' hostiles':a.kind==='rescue'?'Secure evacuation point · '+Math.round(Math.min(1,run.hold/3)*100)+'%':'Preparing reinforcements';
    progress=a.kind==='rescue'?Math.min(1,run.hold/3):run.wave/a.waves!.length;
   }
  }else if(run.stage==='completed'){objective=a.story?a.story.complete:(run.medal??'gold').toUpperCase()+' · '+(run.xp? '+'+run.xp+' XP':'Personal best challenge')+' · K: replay / ]: next';progress=1;}
  else objective=a.kind==='boss'?'Encounter abandoned · K: retry / ]: next':'Time expired · K: retry / ]: next';
 }
 return {category:a.story?'story':'challenge',arc:a.story?.arc,brief:a.story?.brief,locked,storyDone,title:a.title,kind:a.kind,selected:catalog.indexOf(a)+1,total:catalog.length,completed,stage:run?.stage??'idle',objective,elapsed:run?.elapsed??0,limit:a.limit,progress,medal:run?.medal??null,best:a.story?null:records[a.id]??null};
}
