import type {BossState,CombatEvent,EnemyArchetype,EnemyState,InputState,MissionState,PlayerState,StoryChapterId,Vec3} from './types';
import type {WorldCombatState} from './combat';
import type {CityLayout} from './cityData';
import {footprintOverlaps} from './buildingFootprints';
import {isBossEncounterLine,radioLineDuration} from './storyRadio';
import type {CommsMessage} from './types';

export type ObjectiveKind='recon'|'combat'|'intercept'|'rescue';
export interface CampaignObjective {title:string;kind:ObjectiveKind;brief:string;waves?:EnemyArchetype[][]}
const recon=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'recon'});
const combat=(title:string,brief:string,waves:EnemyArchetype[][]):CampaignObjective=>({title,brief,kind:'combat',waves});
const intercept=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'intercept'});
const rescue=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'rescue'});
export const CAMPAIGN_OPERATIONS:Record<StoryChapterId,CampaignObjective[]>={
 1:[recon('A CITY ON EDGE','Scan the first syndicate radio signal.'),combat('THE LOOKOUTS','Clear the lookout crew and their reinforcements.',[['thug','thug','marksman'],['acrobat','enforcer','thug']]),intercept('FOLLOW THE SIGNAL','Follow the intercepted radio trail through three checkpoints.'),rescue('WITNESS PROTECTION','Protect and reach the stranded witness.')],
 2:[recon('WINGS IN THE DARK','Trace the stolen flight technology.'),combat('GROUND CONTROL','Neutralize the wing-rig supply team.',[['marksman','acrobat','thug'],['enforcer','marksman','acrobat']]),intercept('SKYLINE RELAY','Track the relay signal across Midtown.'),recon('TOOMES REVEALED','Confirm the final transmission before the aerial showdown.')],
 3:[recon('THE ARMORED THREAT','Inspect the syndicate transport route.'),combat('BREAK THE CONVOY','Stop the armored escort squads.',[['brute','thug','marksman'],['brute','enforcer','acrobat']]),rescue('CLEAR THE STREETS','Protect the evacuation point.'),intercept('RHINO ON THE MOVE','Trace the armored target to his last known location.')],
 4:[recon('HARBOR INTELLIGENCE','Locate the hostage operation.'),combat('THE DOCKYARD SIEGE','Clear the waterfront guards and reinforcements.',[['marksman','enforcer','thug'],['brute','marksman','acrobat'],['enforcer','thug','thug']]),rescue('EVACUATION CORRIDOR','Secure the evacuation point for the hostages.'),intercept('THE BLACK SHIPMENT','Trace the stolen symbiote cargo route.')],
 5:[recon('THE SYMBIOTE TRACE','Investigate the corrupted signal.'),combat('INFESTATION','Defeat the corrupted syndicate squads.',[['acrobat','brute','thug'],['brute','acrobat','enforcer'],['marksman','brute','acrobat']]),rescue('LAST SAFE HAVEN','Reach the remaining survivors.'),recon('EDDIE’S SIGNAL','Confirm Venom’s position before the confrontation.')],
 6:[recon('GAMMA DISTURBANCE','Investigate the energy surge.'),combat('LATVERIAN ADVANCE','Neutralize Doom’s advance guard.',[['enforcer','marksman','thug'],['brute','enforcer','marksman'],['enforcer','acrobat','marksman']]),intercept('VERONICA LINK','Follow the signal to establish the Hulkbuster uplink.'),rescue('THE LAST EVACUATION','Secure the civilian evacuation point before the final battle.')]
};
export interface CampaignProgress {chapter:StoryChapterId;index:number;stage:'travel'|'active';site:Vec3|null;wave:number;hold:number;route:Vec3[];routeIndex:number;completed:number;original:Pick<MissionState,'title'|'objective'|'waypoint'>|null;heldBoss:BossState|null;finished:boolean;retryAt:number;attempt:number;siteIds:Vec3[];escort:Vec3|null;exit:Vec3|null;signalTime:number;briefedIndex:number;deferredComms:CommsMessage[]}
export function createCampaignProgress(chapter:StoryChapterId=1,index=0):CampaignProgress{
 const i=Math.max(0,Math.min(CAMPAIGN_OPERATIONS[chapter].length,Math.floor(index)||0));
 return {chapter,index:i,stage:'travel',site:null,wave:0,hold:0,route:[],routeIndex:0,completed:(chapter-1)*4+i,original:null,heldBoss:null,finished:i>=4,retryAt:0,attempt:0,siteIds:[],escort:null,exit:null,signalTime:0,briefedIndex:-1,deferredComms:[]};
}
const horizontal=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);
export const SIGNAL_LIMIT=45;
export const SCAN_SECONDS=3;
export const ESCORT_SPEED=2.7;
function anchor(city:CityLayout,chapter:StoryChapterId):Vec3{
 if(chapter===1)return {...city.crimeLocations.armoredHeist};
 if(chapter===4)return {...city.crimeLocations.waterfrontHostage};
 if(chapter===5)return {...city.bossArenaCenter};
 const x=(city.parkRect.minX+city.parkRect.maxX)/2,z=(city.parkRect.minZ+city.parkRect.maxZ)/2;
 return {x,y:city.groundHeightAt?.(x,z)??0,z};
}
export function campaignGroundPoint(city:CityLayout,x:number,z:number,r=1):Vec3|null{
 const bounds=city.worldBounds??{minX:-city.worldHalfSize,maxX:city.worldHalfSize,minZ:-city.worldHalfSize,maxZ:city.worldHalfSize};
 if(x<bounds.minX+r||x>bounds.maxX-r||z<bounds.minZ+r||z>bounds.maxZ-r||city.landAt&&!city.landAt(x,z))return null;
 const y=city.groundHeightAt?.(x,z)??0;
 if(!Number.isFinite(y)||city.buildings.some(b=>b.minY<y+2.5&&b.maxY>y+.2&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint))))return null;
 return {x,y,z};
}
export function chooseCampaignSite(city:CityLayout,center:Vec3,sequence:number,previous:Vec3[],radius=52):Vec3|null{
 for(const dist of [radius,radius*.65,radius*.35,0]){
  for(let i=0;i<16;i++){
   const a=(i*2.399963+sequence*.9),p=campaignGroundPoint(city,center.x+Math.cos(a)*dist,center.z+Math.sin(a)*dist,1.1);
   if(p&&previous.every(v=>horizontal(v,p)>Math.min(12,radius*.3)))return p;
  }
 }
 return null;
}
/** A short, walkable evacuation corridor. Check the entire path, not just its endpoint. */
export function chooseEvacuationExit(city:CityLayout,site:Vec3,seed:number):Vec3|null{
 for(const radius of [22,16,10,6])for(let i=0;i<20;i++){
  const angle=i*2.399963+seed*.83;
  const exit=campaignGroundPoint(city,site.x+Math.cos(angle)*radius,site.z+Math.sin(angle)*radius,1);
  if(!exit||Math.abs(exit.y-site.y)>radius*.22)continue;
  let safe=true,previous=site;
  for(let d=2;d<radius;d+=2){
   const p=campaignGroundPoint(city,site.x+(exit.x-site.x)*d/radius,site.z+(exit.z-site.z)*d/radius,1);
   if(!p||Math.abs(p.y-previous.y)>1){safe=false;break;}previous=p;
  }
  if(safe)return exit;
 }return null;
}
export function advanceEscort(city:CityLayout,current:Vec3,exit:Vec3,player:Vec3,dt:number):Vec3{
 const distance=horizontal(current,exit);
 if(distance<.05||horizontal(current,player)>9||Math.abs(current.y-player.y)>5)return current;
 const step=Math.min(distance,Math.max(0,dt)*ESCORT_SPEED);
 const x=current.x+(exit.x-current.x)*step/distance,z=current.z+(exit.z-current.z)*step/distance;
 return campaignGroundPoint(city,x,z,.6)??current;
}
type Spawn=(id:string,archetype:EnemyArchetype,pos:Vec3,crimeId:string)=>EnemyState;
function spawnWave(w:WorldCombatState,city:CityLayout,p:CampaignProgress,types:EnemyArchetype[],spawn:Spawn){
 const site=p.site!;const id='operation_'+p.chapter+'_'+p.index;
 const points:Vec3[]=[];
 for(let i=0;i<types.length;i++){const point=chooseCampaignSite(city,site,i+p.wave*3+p.attempt,points,14)??chooseCampaignSite(city,site,i+p.wave*3+p.attempt,points,22);if(!point)return false;points.push(point);}
 w.enemies=w.enemies.filter(e=>e.crimeId!==id);
 w.enemies.push(...types.map((kind,i)=>{
  const e=spawn(id+'_'+p.wave+'_'+i,kind,points[i],id);
  // Gradual difficulty progression, without turning ordinary enemies into damage sponges.
  const scale=1+Math.min(.18,(p.chapter-1)*.025+p.wave*.025);
  e.maxHp=Math.round(e.maxHp*scale);e.hp=e.maxHp;e.attackCooldown+=i*.23;
  return e;
 }));
 return true;
}
function comms(w:WorldCombatState,p:CampaignProgress,text:string,beat:'brief'|'complete'|'handoff'|'escort'='brief'){
 const id='operation_'+p.chapter+'_'+p.index+'_'+beat;
 if(w.activeComms?.id===id||w.commsQueue.some(q=>q.id===id))return;
 if(w.commsQueue.length>=8)w.commsQueue.splice(0,w.commsQueue.length-7);
 w.commsQueue.push({id,speaker:'MJ WATSON',role:'FIELD SUPPORT',portrait:'maya',text,duration:radioLineDuration(text)});
}
export const completionLines:Record<ObjectiveKind,string>={
 recon:'The evidence is logged. I can cross-reference the signal with the transport records.',
 combat:'The area is clear. Their reinforcements are no longer a threat.',
 intercept:'I have the complete signal trace. The next location is coming through.',
 rescue:'The witness is safe. Emergency services can take it from here.'
};
function finish(w:WorldCombatState,p:CampaignProgress,player:PlayerState,events:CombatEvent[],reward:(w:WorldCombatState,xp:number)=>void){
 const op=CAMPAIGN_OPERATIONS[p.chapter][p.index],id='operation_'+p.chapter+'_'+p.index;
 w.enemies=w.enemies.filter(e=>e.crimeId!==id);
 reward(w,op.kind==='combat'?240:120);w.score+=op.kind==='combat'?450:200;
 if(op.kind==='rescue')w.mission.civiliansSaved++;
 player.hp=Math.min(player.maxHp,player.hp+12);
 w.banner={title:'OBJECTIVE COMPLETE',subtitle:op.title,accent:'cyan',timer:3};
 events.push({type:'crime_clear',position:{...player.position},intensity:.7});
 comms(w,p,completionLines[op.kind],'complete');
 if(p.site)p.siteIds.push(p.site);
 p.index++;p.completed++;p.site=null;p.wave=0;p.hold=0;p.route=[];p.routeIndex=0;p.stage='travel';p.retryAt=0;p.attempt=0;p.escort=null;p.exit=null;p.signalTime=0;
 if(p.index>=CAMPAIGN_OPERATIONS[p.chapter].length){
  p.finished=true;
  if(p.original)Object.assign(w.mission,p.original);
  w.mission.operation=undefined;
  comms(w,p,'The target is confirmed. Proceed to the main encounter.','handoff');
 }
}
/** Returns true while the extended operation owns the mission waypoint. Native story resumes afterward. */
export function stepCampaignOperations(w:WorldCombatState,player:PlayerState,city:CityLayout,dt:number,events:CombatEvent[],spawn:Spawn,reward:(w:WorldCombatState,xp:number)=>void,input?:InputState):boolean{
 let p=w.campaignProgress;if(!p||w.mode!=='campaign')return false;
 if(p.chapter!==w.mission.chapter){p=w.campaignProgress=createCampaignProgress(w.mission.chapter);}
 if(p.finished){
  w.mission.operation=undefined;
  if(p.heldBoss){
   const target=p.heldBoss.position;
   w.mission.waypoint={...target};w.mission.objective='Reach the main encounter · '+p.heldBoss.name;
   if(horizontal(player.position,target)>38||Math.abs(player.position.y-target.y)>12)return true;
   if(p.original)Object.assign(w.mission,p.original);
   w.boss=p.heldBoss;w.boss.active=true;w.boss.action='intro';w.boss.actionTimer=0;p.heldBoss=null;
   w.activeComms=null;w.activeCommsTimer=0;
   w.commsQueue=p.deferredComms.filter(q=>q.portrait!==w.boss.kind);p.deferredComms=[];
   events.push({type:'boss_intro',position:{...w.boss.position},intensity:1.5});
  }
  return false;
 }
 if(!p.original){
  p.original={title:w.mission.title,objective:w.mission.objective,waypoint:w.mission.waypoint?{...w.mission.waypoint}:null};
  if(w.boss.active){p.heldBoss=w.boss;w.boss={...w.boss,active:false};for(let i=events.length-1;i>=0;i--)if(events[i].type==='boss_intro')events.splice(i,1);}
 }
 // A chapter can already have queued villain dialogue before its preparation operations begin.
 const pendingBoss=p.heldBoss?.kind??({2:'vulture',3:'rhino',5:'venom',6:'hulk'} as Partial<Record<StoryChapterId,import('./types').BossKind>>)[p.chapter];
 if(pendingBoss){
  if(w.activeComms&&isBossEncounterLine(w.activeComms,pendingBoss)){if(!p.deferredComms.some(q=>q.id===w.activeComms!.id))p.deferredComms.push(w.activeComms);w.activeComms=null;w.activeCommsTimer=0;}
  w.commsQueue=w.commsQueue.filter(q=>{if(!isBossEncounterLine(q,pendingBoss))return true;if(!p.deferredComms.some(d=>d.id===q.id))p.deferredComms.push(q);return false;});
 }
 const op=CAMPAIGN_OPERATIONS[p.chapter][p.index],center=p.heldBoss?{...p.heldBoss.position}:anchor(city,p.chapter);
 if(p.briefedIndex!==p.index){p.briefedIndex=p.index;comms(w,p,op.brief);}
 w.mission.title=op.title;
 w.mission.operation={index:p.index+1,total:4,completed:p.completed,totalCampaign:24,kind:op.kind,progress:0};
 if(!p.site){
  w.mission.waypoint={...center,y:city.groundHeightAt?.(center.x,center.z)??center.y};w.mission.objective='Reach the operation district · '+op.brief;
  if(horizontal(player.position,center)>90||w.elapsedSec<p.retryAt)return true;
  p.retryAt=w.elapsedSec+1;
  p.site=chooseCampaignSite(city,center,p.chapter*4+p.index+p.attempt++,p.siteIds);
  if(!p.site){w.mission.objective='Move toward an open street to establish a safe operation point.';return true;}
 }
 const site=p.site;
 if(p.stage==='travel'){
  w.mission.waypoint=site;w.mission.objective='Reach the marked location · '+op.brief;
  if(horizontal(player.position,site)>10||Math.abs(player.position.y-site.y)>6)return true;
  if(op.kind==='rescue'){
   p.exit=chooseEvacuationExit(city,site,p.attempt);
   if(!p.exit){p.site=null;p.retryAt=w.elapsedSec+2;return true;}
   p.escort={...site};
  }
  if(op.kind==='combat'||op.kind==='rescue'){
   const types=op.kind==='rescue'?['thug','marksman','acrobat'] as EnemyArchetype[]:op.waves![0];
   if(!spawnWave(w,city,p,types,spawn)){p.site=null;p.escort=null;p.exit=null;p.retryAt=w.elapsedSec+2;return true;}
  }
  if(op.kind==='intercept'){
   p.route=[];let last=site;
   for(let i=0;i<3;i++){const next=chooseCampaignSite(city,last,p.index+i+7+p.attempt,[site,...p.route],35);if(!next){p.route=[];p.site=null;p.retryAt=w.elapsedSec+2;return true;}p.route.push(next);last=next;}
  }
  p.stage='active';p.retryAt=0;p.signalTime=SIGNAL_LIMIT;
 }
 const id='operation_'+p.chapter+'_'+p.index;
 if(op.kind==='combat'||op.kind==='rescue'){
  const living=w.enemies.filter(e=>e.crimeId===id&&e.hp>0&&e.aiState!=='ko');
  if(living.length){
   const nearest=living.reduce((a,b)=>horizontal(a.position,player.position)<=horizontal(b.position,player.position)?a:b);
   w.mission.waypoint={...nearest.position};w.mission.objective=(op.kind==='rescue'?'Eliminate threats to the witness':'Wave '+(p.wave+1)+'/'+op.waves!.length)+' · '+living.length+' hostiles';
   w.mission.operation.progress=op.kind==='combat'?(p.wave+(1-living.length/op.waves![p.wave].length))/op.waves!.length:Math.max(0,(1-living.length/3)*.5);
   return true;
  }
  if(op.kind==='combat'&&p.wave+1<op.waves!.length){
   if(w.elapsedSec<p.retryAt)return true;
   p.wave++;
   if(!spawnWave(w,city,p,op.waves![p.wave],spawn)){p.wave--;p.attempt++;p.retryAt=w.elapsedSec+1;return true;}
   p.retryAt=0;
   w.banner={title:'REINFORCEMENTS',subtitle:op.title,accent:'crimson',timer:2};return true;
  }
  if(op.kind==='combat'){finish(w,p,player,events,reward);return true;}
 }
 if(op.kind==='intercept'){
  p.signalTime=Math.max(0,p.signalTime-dt);
  if(p.signalTime<=0){p.routeIndex=0;p.signalTime=SIGNAL_LIMIT;p.stage='travel';p.route=[];w.banner={title:'SIGNAL LOST',subtitle:'Return to the relay and reacquire the trace',accent:'crimson',timer:3};return true;}
  const next=p.route[p.routeIndex];w.mission.waypoint=next;w.mission.objective='Follow signal · '+(p.routeIndex+1)+'/3';
  w.mission.operation.remaining=p.signalTime;w.mission.operation.detail='Reach each relay before the signal expires.';
  w.mission.operation.progress=p.routeIndex/3;
  if(horizontal(player.position,next)<8&&Math.abs(player.position.y-next.y)<6){p.routeIndex++;if(p.routeIndex>=p.route.length)finish(w,p,player,events,reward);}
  return true;
 }
 if(op.kind==='rescue'&&p.escort&&p.exit){
  if(p.hold===0){p.hold=1;comms(w,p,'The area is clear. Stay beside the witness and walk them to the evacuation marker.','escort');}
  const near=horizontal(player.position,p.escort)<=9&&Math.abs(player.position.y-p.escort.y)<=5;
  p.escort=advanceEscort(city,p.escort,p.exit,player.position,dt);
  const remaining=horizontal(p.escort,p.exit);
  w.mission.waypoint=near?p.exit:p.escort;
  w.mission.objective=near?'Escort witness to safety · '+Math.ceil(remaining)+' m':'Return to the witness';
  w.mission.operation.progress=.5+.5*Math.max(0,1-remaining/Math.max(1,horizontal(site,p.exit)));
  w.mission.operation.detail='Stay within 9 m of the witness.';
  if(remaining<.6&&near)finish(w,p,player,events,reward);
  return true;
 }
 w.mission.waypoint=site;
 const close=horizontal(player.position,site)<8&&Math.abs(player.position.y-site.y)<5;
 const scanning=close&&Boolean(input?.scanHeld)&&Math.hypot(player.velocity.x,player.velocity.z)<4;
 p.hold=scanning?Math.min(SCAN_SECONDS,p.hold+dt):Math.max(0,p.hold-dt*.6);
 w.mission.objective=(close?'Hold X / controller Select to scan':'Approach the evidence')+' · '+Math.round(p.hold/SCAN_SECONDS*100)+'%';
 w.mission.operation.detail='Remain near the evidence and hold scan.';
 w.mission.operation.progress=p.hold/SCAN_SECONDS;
 if(p.hold>=SCAN_SECONDS)finish(w,p,player,events,reward);
 return true;
}
