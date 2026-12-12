import {nearbyBuildings,type CityLayout} from './cityData';
import {footprintOverlaps} from './buildingFootprints';
import type {CommsMessage,EnemyArchetype,EnemyState,InputState,PlayerState,Vec3} from './types';
import type {WorldCombatState} from './combat';
import {radioLineDuration} from './storyRadio';
import {chooseEvacuationExit,advanceEscort} from './campaignOperations';

export type SideKind='collectible'|'traversal'|'combat'|'rescue';
export type Medal='bronze'|'silver'|'gold';
export interface SideRecord {runs:number;bestSeconds:number;medal:Medal}
export type SideRecords=Record<string,SideRecord>;
export interface SideActivity {id:string;title:string;kind:SideKind;region:number;points:number;limit:number;gold:number;silver:number;waves?:EnemyArchetype[][];story?:{arc:string;part:number;contact:CommsMessage['portrait'];brief:string;reply:string;resolution:string;heroReply:string}}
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
 item('rescue_harbor','Harbor extraction','rescue',2,1,145,75,110,[['marksman','enforcer','acrobat']])
];
const narrative=(activity:SideActivity,arc:string,part:number,contact:CommsMessage['portrait'],brief:string,reply:string,resolution:string,heroReply:string):SideActivity=>({...activity,story:{arc,part,contact,brief,reply,resolution,heroReply}});
export const SIDE_STORY_MISSIONS:SideActivity[]=[
 narrative(item('story_stark_1','Missing Stark Tech','collectible',0,4,0,0,0),'Ghost in the Circuit',1,'tony','Four prototype power modules vanished during a transfer. Their beacons are still transmitting.','Four missing batteries and a city full of bad ideas. On it.','The recovered modules were stripped of their tracking keys. Someone has a second shipment.','Send the location. We are not letting that shipment disappear.'),
 narrative(item('story_stark_2','Intercept the Shipment','traversal',2,5,150,70,110),'Ghost in the Circuit',2,'tony','Follow the relay trail to the waterfront before the shipment switches frequencies.','I will keep the signal in range.','The trail ends at an unauthorized assembly site. They are using my power cells.','Time to shut down the workshop.'),
 narrative(item('story_stark_3','Power Cut','combat',2,1,210,95,150,[['marksman','enforcer','thug'],['brute','marksman','acrobat']]),'Ghost in the Circuit',3,'tony','Disable the guards protecting the stolen technology. I will lock out the recovered controllers remotely.','I will take care of the guards. You take care of the expensive electronics.','The stolen equipment is accounted for. I owe you one, kid.','Make it a quieter week in Manhattan.'),
 narrative(item('story_shocker_1','Resonance Trail','collectible',0,4,0,0,0),'Aftershock',1,'shocker','You are wasting your time, Spider-Man. Every relay you find is already obsolete.','Then why are they all broadcasting your frequency, Herman?','The trail leads to the next equipment cache. You are not getting anywhere near it.','I think I just found the address.'),
 narrative(item('story_shocker_2','Street-Level Emergency','rescue',0,1,150,70,110,[['thug','marksman','enforcer']]),'Aftershock',2,'captain','The relay is shaking the street. A civilian is trapped near the crew. Clear the area first.','Stay down. I will get you out of here.','The civilian is safe. The relay carries coordinates for the crew’s central stash.','That is one less emergency. Now for the source.'),
 narrative(item('story_shocker_3','Silence the Network','combat',1,1,220,105,155,[['brute','marksman','thug'],['enforcer','acrobat','marksman'],['brute','enforcer','thug']]),'Aftershock',3,'shocker','My crew is guarding the last relay. You will never shut it down.','I have heard that one before.','The last relay is offline. Fine, you win this round.','The city can finally get some quiet.'),
 narrative(item('story_lizard_1','Contaminated Samples','collectible',1,4,0,0,0),'Cold Blood',1,'tony','Four hazardous samples are missing from a research shipment. Recover them before someone opens the containers.','I will keep them sealed.','The samples contain unstable reptilian research. The carrier went toward the park.','We need to find the people who were exposed.'),
 narrative(item('story_lizard_2','Containment Breach','rescue',1,1,160,75,120,[['brute','thug','acrobat']]),'Cold Blood',2,'lizard','Leave my research alone. The transformation is beyond your understanding.','Curt, there are people in danger. Let me help them.','The exposed worker is safe. The remaining research is in a guarded storage site.','I am shutting down the shipment, not giving up on you.'),
 narrative(item('story_lizard_3','Secure the Research','combat',2,1,220,100,155,[['brute','enforcer','marksman'],['brute','acrobat','enforcer']]),'Cold Blood',3,'tony','The research is at the waterfront. Secure the storage site and I can arrange containment.','No more samples moving through the city.','The remaining samples are secure. Connors still needs help, but the shipment is contained.','One problem at a time. We will find him.')
];
export const ALL_SIDE_ACTIVITIES=[...SIDE_ACTIVITIES,...SIDE_STORY_MISSIONS];
export function sideStoryUnlocked(a:SideActivity,records:SideRecords):boolean{
 if(!a.story||a.story.part===1)return true;
 return SIDE_STORY_MISSIONS.filter(m=>m.story?.arc===a.story!.arc&&m.story.part<a.story!.part).every(m=>Boolean(records[m.id]));
}
export function sideStoryLines(a:SideActivity,beat:'brief'|'complete'):CommsMessage[]{
 const s=a.story;if(!s)return [];
 const names:Partial<Record<CommsMessage['portrait'],string>>={tony:'TONY STARK',shocker:'SHOCKER',lizard:'DR. CURT CONNORS',hero:'SPIDER-MAN',captain:'CAPT. YURI WATANABE'};
 const first=beat==='brief'?s.brief:s.resolution,second=beat==='brief'?s.reply:s.heroReply;
 return [{id:a.id+'_'+beat+'_contact',speaker:names[s.contact]??'FIELD SUPPORT',role:s.arc.toUpperCase(),portrait:s.contact,text:first,duration:radioLineDuration(first)},
 {id:a.id+'_'+beat+'_hero',speaker:'SPIDER-MAN',role:'PETER PARKER',portrait:'hero',text:second,duration:radioLineDuration(second)}];
}
export function queueSideStory(w:WorldCombatState,a:SideActivity,beat:'brief'|'complete'){
 const lines=sideStoryLines(a,beat);if(!lines.length)return;
 w.commsQueue=w.commsQueue.filter(q=>!q.id.startsWith('story_'));
 if(w.activeComms?.id.startsWith('story_')){w.activeComms=null;w.activeCommsTimer=0;}
 w.commsQueue.push(...lines);
}
export function clearSideStoryRadio(w:WorldCombatState){
 w.commsQueue=w.commsQueue.filter(q=>!q.id.startsWith('story_'));
 if(w.activeComms?.id.startsWith('story_')){w.activeComms=null;w.activeCommsTimer=0;}
}
export interface SideRun {activity:SideActivity;stage:'travel'|'active'|'completed'|'failed';site:Vec3|null;route:Vec3[];index:number;wave:number;elapsed:number;hold:number;retryAt:number;attempt:number;rewarded:boolean;medal:Medal|null;xp:number;escort:Vec3|null;exit:Vec3|null;syncCharge:number}
export interface SideHud {title:string;kind:SideKind;selected:number;total:number;completed:number;stage:SideRun['stage']|'idle';objective:string;elapsed:number;limit:number;progress:number;medal:Medal|null;best:SideRecord|null;catalog:{id:string;title:string;arc?:string;locked:boolean;done:boolean}[];story?:{arc:string;part:number;locked:boolean;complete:number;brief:string;contact:CommsMessage['portrait']}}
export function sideMedal(a:SideActivity,seconds:number):Medal{return !a.limit||seconds<=a.gold?'gold':seconds<=a.silver?'silver':'bronze';}
const rank:Record<Medal,number>={bronze:1,silver:2,gold:3};
export function normalizeSideRecords(value:unknown):SideRecords{
 const out:SideRecords={};if(!value||typeof value!=='object')return out;
 for(const a of ALL_SIDE_ACTIVITIES){const v=(value as Record<string,unknown>)[a.id] as Partial<SideRecord>|undefined;
  if(v&&Number.isInteger(v.runs)&&v.runs!>0&&Number.isFinite(v.bestSeconds)&&v.bestSeconds!>=0&&['bronze','silver','gold'].includes(v.medal??''))out[a.id]={runs:v.runs!,bestSeconds:v.bestSeconds!,medal:v.medal!};
 }return out;
}
export function recordSideResult(records:SideRecords,a:SideActivity,seconds:number){
 const medal=sideMedal(a,seconds),previous=records[a.id];
 const improved=!previous||rank[medal]>rank[previous.medal];
 return {records:{...records,[a.id]:{runs:(previous?.runs??0)+1,bestSeconds:Math.min(previous?.bestSeconds??Infinity,seconds),medal:!previous||rank[medal]>=rank[previous.medal]?medal:previous.medal}},medal,xp:improved?(!previous?200:100)*rank[medal]:0};
}
export function startSideActivity(activity:SideActivity):SideRun{return {activity,stage:'travel',site:null,route:[],index:0,wave:0,elapsed:0,hold:0,retryAt:0,attempt:0,rewarded:false,medal:null,xp:0,escort:null,exit:null,syncCharge:0};}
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
 if(r.escort&&r.exit){return viewer&&sideDistance(viewer,r.escort)>8?r.escort:r.exit;}
 return r.route[r.index]??r.site;
}
export function tickSideActivity(w:WorldCombatState,r:SideRun,player:PlayerState,city:CityLayout,dt:number,spawn:Spawn,input?:InputState):void{
 if(r.stage==='completed'||r.stage==='failed')return;
 const a=r.activity,center=sideDistrict(city,a.region);
 if(r.stage==='travel'){
  if(sideDistance(player.position,center)>90)return;
  if(!r.site){if(w.elapsedSec<r.retryAt)return;r.retryAt=w.elapsedSec+1;r.site=sideSafePoint(city,center,ALL_SIDE_ACTIVITIES.indexOf(a)+r.attempt++,[],32);if(!r.site)return;}
  if(sideDistance(player.position,r.site)>9||Math.abs(player.position.y-r.site.y)>6)return;
  if(a.kind==='collectible'||a.kind==='traversal'){
   const points:Vec3[]=[];let last=r.site;
   for(let i=0;i<a.points;i++){const p=sideSafePoint(city,last,i+ALL_SIDE_ACTIVITIES.indexOf(a)*3+r.attempt,[r.site,...points],a.kind==='traversal'?48:28);if(!p){r.site=null;r.retryAt=w.elapsedSec+2;return;}points.push(p);last=p;}
   r.route=points;
  }else{
   if(a.story&&a.kind==='rescue'){
    r.exit=chooseEvacuationExit(city,r.site,r.attempt);
    if(!r.exit){r.site=null;r.retryAt=w.elapsedSec+2;return;}
    r.escort={...r.site};
   }
   if(!spawnWave(w,r,city,spawn)){r.site=null;r.escort=null;r.exit=null;r.retryAt=w.elapsedSec+2;return;}
  }
  r.stage='active';r.elapsed=0;return;
 }
 r.elapsed+=dt;
 if(a.limit&&r.elapsed>=a.limit){r.stage='failed';clearSideEnemies(w,r);return;}
 if(a.kind==='collectible'||a.kind==='traversal'){
  const next=r.route[r.index];
  const close=!!next&&sideDistance(player.position,next)<(a.kind==='traversal'?10:5)&&Math.abs(player.position.y-next.y)<(a.kind==='traversal'?9:5);
  const scan=a.story&&a.kind==='collectible';
  if(scan){const held=close&&input?.scanHeld&&Math.hypot(player.velocity.x,player.velocity.z)<4;r.hold=held?Math.min(2,r.hold+dt):Math.max(0,r.hold-dt*.5);}
  if(close&&(!scan||r.hold>=2)){
   r.index++;r.hold=0;if(r.index>=r.route.length)r.stage='completed';
   else if(scan)w.banner={title:'EVIDENCE RECOVERED',subtitle:'Trace the next signal',accent:'cyan',timer:2};
  }
  return;
 }
 if(w.enemies.some(e=>e.crimeId===encounterId(r)&&e.hp>0&&e.aiState!=='ko'))return;
 if(a.story&&a.kind==='combat'){
  const near=sideDistance(player.position,r.site!)<9&&Math.abs(player.position.y-r.site!.y)<5;
  r.syncCharge=near?Math.min(4,r.syncCharge+dt):Math.max(0,r.syncCharge-dt*.3);
  if(r.syncCharge<4)return;
 }
 if(r.wave+1<(a.waves?.length??0)){
  if(w.elapsedSec<r.retryAt)return;r.retryAt=w.elapsedSec+1;r.wave++;
  if(!spawnWave(w,r,city,spawn)){r.wave--;r.attempt++;}else r.syncCharge=0;
  return;
 }
 if(a.story&&a.kind==='rescue'&&r.escort&&r.exit){
  r.escort=advanceEscort(city,r.escort,r.exit,player.position,dt);
  if(sideDistance(r.escort,r.exit)>.6)return;
 }else if(a.kind==='rescue'){
  const near=sideDistance(player.position,r.site!)<8&&Math.abs(player.position.y-r.site!.y)<5;
  r.hold=near?r.hold+dt:Math.max(0,r.hold-dt);
  if(r.hold<3)return;
 }
 r.stage='completed';clearSideEnemies(w,r);
}
export function sideHud(selected:number,run:SideRun|null,records:SideRecords,w:WorldCombatState):SideHud{
 const a=run?.activity??ALL_SIDE_ACTIVITIES[selected],completed=SIDE_ACTIVITIES.filter(m=>records[m.id]).length;
 const story=a.story?{arc:a.story.arc,part:a.story.part,locked:!sideStoryUnlocked(a,records),complete:SIDE_STORY_MISSIONS.filter(m=>m.story?.arc===a.story!.arc&&records[m.id]).length,brief:a.story.brief,contact:a.story.contact}:undefined;
 let objective=story?.locked?'Complete the preceding story mission to unlock':story?'Accept this story mission · '+story.brief:']: select next activity · K: accept',progress=0;
 if(run){
  if(run.stage==='travel')objective='Reach marked district and approach the activity point';
  else if(run.stage==='active'){
   if(a.kind==='collectible'||a.kind==='traversal'){objective=(a.kind==='collectible'?(a.story?'Hold X to scan evidence ':'Recover cache '):'Pass checkpoint ')+(run.index+1)+'/'+a.points+(a.story&&a.kind==='collectible'?' · '+Math.round(run.hold/2*100)+'%':'');progress=(run.index+(a.story&&a.kind==='collectible'?run.hold/2:0))/a.points;}
   else{const alive=w.enemies.filter(e=>e.crimeId===encounterId(run)&&e.hp>0&&e.aiState!=='ko').length;
    objective=alive?'Wave '+(run.wave+1)+'/'+a.waves!.length+' · '+alive+' hostiles':a.kind==='rescue'?'Secure evacuation point · '+Math.round(Math.min(1,run.hold/3)*100)+'%':'Preparing reinforcements';
    progress=a.kind==='rescue'?Math.min(1,run.hold/3):run.wave/a.waves!.length;
    if(!alive&&a.story&&a.kind==='rescue'&&run.escort&&run.exit){const left=sideDistance(run.escort,run.exit);objective='Escort the witness · '+Math.ceil(left)+' m to safety';progress=.5+.5*Math.max(0,1-left/Math.max(1,sideDistance(run.site!,run.exit)));}
    if(!alive&&a.story&&a.kind==='combat'){objective='Return to terminal and synchronize · '+Math.round(run.syncCharge/4*100)+'%';progress=(run.wave+.65+.35*run.syncCharge/4)/a.waves!.length;}
   }
  }else if(run.stage==='completed'){objective=(run.medal??'gold').toUpperCase()+' · '+(run.xp? '+'+run.xp+' XP':'Personal best challenge')+' · K: replay / ]: next';progress=1;}
  else objective='Time expired · K: retry / ]: next';
 }
 return {title:a.title,kind:a.kind,selected:selected+1,total:ALL_SIDE_ACTIVITIES.length,completed,story,catalog:ALL_SIDE_ACTIVITIES.map(m=>({id:m.id,title:m.title,arc:m.story?.arc,locked:!sideStoryUnlocked(m,records),done:!!records[m.id]})),stage:run?.stage??'idle',objective,elapsed:run?.elapsed??0,limit:a.limit,progress,medal:run?.medal??null,best:records[a.id]??null};
}
