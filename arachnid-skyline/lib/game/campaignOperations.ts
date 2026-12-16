import type {BossState,CombatEvent,EnemyArchetype,EnemyState,InputState,MissionState,PlayerState,StoryChapterId,Vec3} from './types';
import type {WorldCombatState} from './combat';
import {nearbyBuildings,raycastCity,type CityLayout} from './cityData';
import {forwardFromYaw,yawFromDir,normalizeVec3,subVec3,lenVec3} from './math';
import {trafficRoute,sampleTrafficRoute,trafficTargetSpeed,type TrafficRoute} from './trafficRoutes';
import type {StreetSegment} from './streetSegments';
import {footprintOverlaps} from './buildingFootprints';
import {isBossEncounterLine,radioLineDuration} from './storyRadio';
import type {CommsMessage} from './types';

export type ObjectiveKind='recon'|'combat'|'intercept'|'rescue'|'stealth'|'puzzle'|'pursuit';
export interface CampaignObjective {title:string;kind:ObjectiveKind;brief:string;waves?:EnemyArchetype[][];scans?:number;defenseSeconds?:number}
const recon=(title:string,brief:string,scans=1):CampaignObjective=>({title,brief,kind:'recon',scans});
const combat=(title:string,brief:string,waves:EnemyArchetype[][],defenseSeconds?:number):CampaignObjective=>({title,brief,kind:'combat',waves,defenseSeconds});
const intercept=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'intercept'});
const rescue=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'rescue'});
const stealth=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'stealth'});
const puzzle=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'puzzle'});
const pursuit=(title:string,brief:string):CampaignObjective=>({title,brief,kind:'pursuit'});
export const CAMPAIGN_OPERATIONS:Record<StoryChapterId,CampaignObjective[]>={
 1:[recon('A CITY ON EDGE','The convoy was a decoy. Scan the syndicate transmitter before they erase the evidence.'),combat('THE LOOKOUTS','The transmitter belongs to a lookout crew. Clear their position before they warn their supplier.',[['thug','thug','marksman'],['acrobat','enforcer','thug']]),intercept('FOLLOW THE SIGNAL','The lookout radio is still transmitting. Follow its relays before the signal goes dark.'),rescue('WITNESS PROTECTION','A transport driver saw the supplier. Get the witness out before the syndicate returns.')],
 2:[recon('WINGS IN THE DARK','Compare two traces of stolen flight technology to identify the wing-rig supplier.',2),combat('GROUND CONTROL','The flight-rig batteries are being guarded. Stop the crew from moving them.',[['marksman','acrobat','thug'],['enforcer','marksman','acrobat']]),intercept('SKYLINE RELAY','The wing-rig is communicating with a moving relay. Follow it across Midtown.'),puzzle('TOOMES REVEALED','Decode the flight controller: isolate its signal, power and lockout terminals in the correct order to confirm Toomes’ location.')],
 3:[recon('THE ARMORED THREAT','Examine two impact sites along the transport route to identify Rhino’s armor.',2),combat('BREAK THE CONVOY','The syndicate is preparing another armored shipment. Break through its escort squads.',[['brute','thug','marksman'],['brute','enforcer','acrobat']]),rescue('CLEAR THE STREETS','Rhino’s rampage has cut off the evacuation route. Escort the stranded civilian out.'),intercept('RHINO ON THE MOVE','Follow the armor telemetry to intercept Rhino before he reaches another crowded street.')],
 4:[recon('HARBOR INTELLIGENCE','Scan the waterfront cargo records and find the hostage holding area.'),combat('THE DOCKYARD SIEGE','The guards have sealed off the waterfront. Clear their defenses to reach the workers.',[['marksman','enforcer','thug'],['brute','marksman','acrobat'],['enforcer','thug','thug']],6),rescue('EVACUATION CORRIDOR','A worker escaped the holding area. Escort them to the emergency rendezvous.'),intercept('THE BLACK SHIPMENT','The cargo was moved under a false manifest. Follow its tracking signal to the next transfer.')],
 5:[recon('THE SYMBIOTE TRACE','Compare two corrupted transmissions to trace the source of the symbiote outbreak.',2),combat('INFESTATION','The infected squads are spreading through the area. Contain them before they reach civilians.',[['acrobat','brute','thug'],['brute','acrobat','enforcer'],['marksman','brute','acrobat']]),rescue('LAST SAFE HAVEN','One survivor is stranded near the corrupted zone. Bring them to safety.'),stealth('EDDIE’S SIGNAL','Slip behind the infected sentries without sounding the alarm to recover Eddie’s broadcast coordinates.')],
 6:[recon('GAMMA DISTURBANCE','Scan two gamma-control signatures to find the source of Banner’s distress.',2),combat('LATVERIAN ADVANCE','Doom’s advance guard is protecting the control network. Break through their defenses.',[['enforcer','marksman','thug'],['brute','enforcer','marksman'],['enforcer','acrobat','marksman']],6),intercept('VERONICA LINK','Establish the Veronica uplink by linking three relays before the gamma signal overwhelms them.'),rescue('THE LAST EVACUATION','The gamma surge is growing. Get the last stranded civilian clear of the battle zone.')],
 7:[recon('AFTER THE BREACH','Scan two Omega energy traces left by the dimensional breach.',2),rescue('APOKOLIPS EVACUATION','Escort the stranded emergency technician away from the breach.'),combat('PARADEMON VANGUARD','Protect the emergency shutdown uplink while the invasion squad attacks.',[['enforcer','acrobat','marksman'],['brute','enforcer','acrobat'],['brute','marksman','enforcer']],8),intercept('OMEGA TRANSMISSION','Acquire the three emergency relays before the network goes dark.'),puzzle('CLOSE THE BOOM TUBE','Isolate the dimensional network at its three control terminals.')],
 8:[recon('GAMMA BREACH','Scan two mutagenic gamma fractures torn open near the Oscorp bio-vault.',2),rescue('HAZMAT EVACUATION','Escort the injured Oscorp bio-engineer out of the gamma blast radius.'),combat('VAULT SECURITY SWEEP','Hold off Blonsky’s rogue mercenary squads while Stark’s bio-scanners lock his trail.',[['brute','enforcer','marksman'],['acrobat','brute','enforcer'],['marksman','brute','enforcer'],['brute','enforcer','acrobat','marksman']],8),stealth('CUT THE MUTAGEN FEED','Slip past Blonsky’s perimeter sentries undetected to shut down the mutagen stabilizer pumps.'),puzzle('LOCK THE BIO-VAULT','Isolate the power, signal and containment terminals in sequence before Abomination breaks loose.')]
};
// Append new operations to preserve every existing operation ID and save index.
CAMPAIGN_OPERATIONS[1].push(stealth('CUT THE SUPPLY LINE','The driver identified a second cache. Approach three syndicate sentries from behind and silently disable them before they can transmit a warning.'));
CAMPAIGN_OPERATIONS[2].push(pursuit('RUNAWAY FLIGHT RIG','The flight controller is being moved in a getaway vehicle. Swing after the car, use three web restraints, and secure the stopped vehicle.'));
CAMPAIGN_OPERATIONS[3].push(puzzle('ARMOR LOCKDOWN','Rhino’s handlers are restoring his armor link. Use the circuit diagram to isolate their control network at three labeled terminals.'));
CAMPAIGN_OPERATIONS[4].push(stealth('THE MISSING TECHNICIAN','Silently disable the guards at the records cache to recover the missing technician’s testimony without alerting the syndicate.'));
CAMPAIGN_OPERATIONS[5].push(pursuit('QUARANTINE BREACH','An infected courier is carrying the corrupted relay toward the evacuation station. Stop the transport with webs, repel its escorts and recover the relay.'));
CAMPAIGN_OPERATIONS[6].push(puzzle('BREAK THE GAMMA CHAIN','Isolate Doom’s gamma control signal, power and lockout terminals in sequence so Stark can disable the network.'));
// Extend authored encounters with reinforcement roles; retain operation IDs and the tutorial fight.
const reinforcementWaves:Partial<Record<StoryChapterId,EnemyArchetype[]>>={
  2:['marksman','enforcer','thug','acrobat'],
  3:['brute','enforcer','marksman','thug'],
  4:['enforcer','marksman','acrobat','thug'],
  5:['brute','acrobat','enforcer','thug'],
  6:['brute','enforcer','marksman','acrobat'],
};
for(const chapter of [2,3,4,5,6] as const){
 const op=CAMPAIGN_OPERATIONS[chapter].find(o=>o.kind==='combat');
 if(op?.waves)op.waves.push(reinforcementWaves[chapter]!);
}
export const TOTAL_CAMPAIGN_OPERATIONS=Object.values(CAMPAIGN_OPERATIONS).reduce((sum,ops)=>sum+ops.length,0);
export interface FinaleRelay {nodes:Vec3[];index:number;hold:number;retryAt:number;guardSpawned:boolean}
export interface CampaignProgress {finale?:FinaleRelay;chapter:StoryChapterId;index:number;stage:'travel'|'active';site:Vec3|null;wave:number;hold:number;route:Vec3[];routeIndex:number;completed:number;original:Pick<MissionState,'title'|'objective'|'waypoint'>|null;heldBoss:BossState|null;finished:boolean;retryAt:number;attempt:number;siteIds:Vec3[];escort:Vec3|null;exit:Vec3|null;signalTime:number;briefedIndex:number;deferredComms:CommsMessage[];defenseCharge:number;defenseAnnounced:boolean;stealthAlert:number;stealthTakedowns:number;puzzleNode:number;puzzleLatched:number;pursuit:PursuitRun|null}
export function createCampaignProgress(chapter:StoryChapterId=1,index=0):CampaignProgress{
 const i=Math.max(0,Math.min(CAMPAIGN_OPERATIONS[chapter].length,Math.floor(index)||0));
 return {chapter,index:i,stage:'travel',site:null,wave:0,hold:0,route:[],routeIndex:0,completed:Object.values(CAMPAIGN_OPERATIONS).slice(0,chapter-1).reduce((sum,ops)=>sum+ops.length,0)+i,original:null,heldBoss:null,finished:i>=CAMPAIGN_OPERATIONS[chapter].length,retryAt:0,attempt:0,siteIds:[],escort:null,exit:null,signalTime:0,briefedIndex:-1,deferredComms:[],defenseCharge:0,defenseAnnounced:false,stealthAlert:0,stealthTakedowns:0,puzzleNode:-1,puzzleLatched:-1,pursuit:null};
}
const horizontal=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);
export const SIGNAL_LIMIT=45;
export const SCAN_SECONDS=3;
export const ESCORT_SPEED=2.7;
export const STEALTH_GUARD_COUNT=3;
export const PUZZLE_ORDER=[1,0,2] as const;
export function campaignPuzzleOrder(chapter:StoryChapterId):readonly number[]{return chapter===2?[0,2,1]:chapter===6?[2,1,0]:chapter===8?[1,2,0]:PUZZLE_ORDER;}
export const PUZZLE_LABELS=['A · POWER','B · SIGNAL','C · LOCKOUT'] as const;
export const PUZZLE_HOLD=1.2;
export const PURSUIT_LIMIT=55;
export const PURSUIT_WEB_RANGE=20;
export interface PursuitRun {route:TrafficRoute;distance:number;position:Vec3;yaw:number;speed:number;webs:number;cooldown:number;flash:number;stopped:boolean}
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
 if(!Number.isFinite(y)||nearbyBuildings(city.buildings,x,z,r).some(b=>b.minY<y+2.5&&b.maxY>y+.2&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint))))return null;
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
function spawnWave(w:WorldCombatState,city:CityLayout,p:CampaignProgress,types:EnemyArchetype[],spawn:Spawn,center?:Vec3){
 const site=center??p.site!;const id='operation_'+p.chapter+'_'+p.index;
 const points:Vec3[]=[];
 for(let i=0;i<types.length;i++){
  const seed=i+p.wave*7+p.attempt;
  // Try a wider safe ring on dense streets, while retaining the normal local spawn radius.
  let point:Vec3|null=null;
  for(const radius of [14,22,30,38]){point=chooseCampaignSite(city,site,seed,points,radius);if(point&&Math.abs(point.y-site.y)<=5)break;point=null;}
  if(!point)return false;
  points.push(point);
 }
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
function pursuitStreets(city:CityLayout):StreetSegment[]{
 if(city.activeStreets?.length)return city.activeStreets;
 if(city.mapKind==='manhattan-preview')return [];
 // The classic map has an explicit orthogonal street grid rather than streamed road segments.
 const streets:StreetSegment[]=[];
 const add=(id:string,ax:number,az:number,bx:number,bz:number)=>{
  const length=Math.hypot(bx-ax,bz-az);if(length<12)return;
  streets.push({id,ax,az,bx,bz,length,width:14,dx:(bx-ax)/length,dz:(bz-az)/length});
 };
 for(const [i,x] of city.avenueXs.entries())for(let j=1;j<city.streetZs.length;j++)add('pursuit_v_'+i+'_'+j,x,city.streetZs[j-1],x,city.streetZs[j]);
 for(const [i,z] of city.streetZs.entries())for(let j=1;j<city.avenueXs.length;j++)add('pursuit_h_'+i+'_'+j,city.avenueXs[j-1],z,city.avenueXs[j],z);
 return streets;
}
export function planPursuit(city:CityLayout,center:Vec3,seed:number):PursuitRun|null{
 const near=pursuitStreets(city).filter(s=>Math.hypot((s.ax+s.bx)*.5-center.x,(s.az+s.bz)*.5-center.z)<320);
 const candidates=near.filter(s=>s.length>=20&&Math.hypot((s.ax+s.bx)*.5-center.x,(s.az+s.bz)*.5-center.z)<140)
  .sort((a,b)=>Math.hypot((a.ax+a.bx)*.5-center.x,(a.az+a.bz)*.5-center.z)-Math.hypot((b.ax+b.bx)*.5-center.x,(b.az+b.bz)*.5-center.z)||a.id.localeCompare(b.id)).slice(0,18);
 const clear=(x:number,z:number,r:number)=>Boolean(campaignGroundPoint(city,x,z,r));
 let best:TrafficRoute|null=null,score=-Infinity;
 for(let i=0;i<candidates.length;i++){
  const segment=candidates[(i+seed)%candidates.length];
  for(const forward of [true,false]){
   const route=trafficRoute(segment,forward,near,clear,9);
   if(!route||route.length<70)continue;
   const start=route.points[0],distance=Math.hypot(start.x-center.x,start.z-center.z);
   const value=Math.min(route.length,350)-distance*.8;
   if(value>score){best=route;score=value;}
   if(route.length>=260&&distance<75)break;
  }
  if(best&&best.length>=260&&score>205)break;
 }
 if(!best)return null;
 const start=sampleTrafficRoute(best,0),position={x:start.x,y:city.groundHeightAt?.(start.x,start.z)??0,z:start.z};
 return {route:best,distance:0,position,yaw:start.yaw,speed:0,webs:0,cooldown:0,flash:0,stopped:false};
}
export function advancePursuit(run:PursuitRun,city:CityLayout,dt:number){
 const target=run.webs>=3?0:Math.max(5,17-run.webs*4);
 const cruise=trafficTargetSpeed(run.position.x,run.position.z,run.yaw,target,city.trafficVehicles??[]);
 const rate=cruise<run.speed?11:8;
 run.speed=Math.max(0,run.speed+Math.max(-dt*rate,Math.min(dt*rate,cruise-run.speed)));
 run.distance=Math.min(run.route.length,run.distance+run.speed*dt);
 const point=sampleTrafficRoute(run.route,run.distance),look=sampleTrafficRoute(run.route,run.distance+1.5);
 run.position={x:point.x,y:city.groundHeightAt?.(point.x,point.z)??0,z:point.z};
 run.yaw=Math.hypot(look.x-point.x,look.z-point.z)>.05?Math.atan2(look.x-point.x,look.z-point.z):point.yaw;
 run.cooldown=Math.max(0,run.cooldown-dt);run.flash=Math.max(0,run.flash-dt);
 run.stopped=run.webs>=3&&(run.speed<.7||run.distance>=run.route.length);
 if(run.stopped)run.speed=0;
}
function visibleBetween(city:CityLayout,from:Vec3,to:Vec3):boolean{
 const a={...from,y:from.y+1.35},b={...to,y:to.y+1.35},delta=subVec3(b,a),length=lenVec3(delta);
 return length<.1||!raycastCity(a,normalizeVec3(delta),city.buildings,length);
}
export function guardSeesPlayer(e:EnemyState,player:Vec3,city:CityLayout):boolean{
 const distance=horizontal(e.position,player);
 if(distance>18||Math.abs(e.position.y-player.y)>4.5)return false;
 if(distance<.25)return true;
 const f=forwardFromYaw(e.yaw),dot=(f.x*(player.x-e.position.x)+f.z*(player.z-e.position.z))/distance;
 return dot>.55&&visibleBetween(city,e.position,player);
}
export function canSilentTakedown(e:EnemyState,player:Vec3,city:CityLayout):boolean{
 if(!e.stealthGuard||e.hp<=0||e.aiState==='ko')return false;
 const distance=horizontal(e.position,player);
 if(distance<.35||distance>3.4||Math.abs(e.position.y-player.y)>2.2)return false;
 const f=forwardFromYaw(e.yaw),dot=(f.x*(player.x-e.position.x)+f.z*(player.z-e.position.z))/distance;
 return dot<-.4&&visibleBetween(city,e.position,player);
}
function spawnStealthGuards(w:WorldCombatState,city:CityLayout,p:CampaignProgress,spawn:Spawn):boolean{
 const site=p.site!,id='operation_'+p.chapter+'_'+p.index,points:Vec3[]=[],guards:EnemyState[]=[];
 for(let i=0;i<STEALTH_GUARD_COUNT;i++){
  let origin:Vec3|null=null,end:Vec3|null=null,yaw=0;
  for(let attempt=0;attempt<30;attempt++){
   const point=chooseCampaignSite(city,site,i*13+p.attempt+attempt,points,attempt<15?16:23);
   if(!point)continue;
   const away=normalizeVec3({x:point.x-site.x,y:0,z:point.z-site.z});
   if(Math.hypot(away.x,away.z)<.1)continue;
   // Validate the patrol lane and both rear approaches before placing the guard.
   for(const sign of [1,-1]){
    const dx=away.x*sign,dz=away.z*sign;
    const lane=[-2.4,0,1,2,3,4,6.4].map(d=>campaignGroundPoint(city,point.x+dx*d,point.z+dz*d,1.05));
    if(lane.some(v=>!v)||lane.some(v=>Math.abs(v!.y-point.y)>1.5))continue;
    origin=lane[1];end=lane[5];yaw=yawFromDir(dx,dz);break;
   }
   if(origin&&end)break;
  }
  if(!origin||!end)return false;
  points.push(origin);
  const guard=spawn(id+'_sentry_'+i,i===1?'marksman':'thug',origin,id);
  guard.yaw=yaw;guard.aiState='patrol';guard.stealthGuard={origin:{...origin},end:{...end},travel:0,direction:1};guards.push(guard);
 }
 w.enemies=w.enemies.filter(e=>e.crimeId!==id);w.enemies.push(...guards);return true;
}
function moveStealthGuard(e:EnemyState,city:CityLayout,dt:number){
 const s=e.stealthGuard;if(!s)return;
 const distance=horizontal(s.origin,s.end);
 if(distance<.1)return;
 const travel=s.travel+s.direction*dt*.85/distance;
 if(travel>=1){s.travel=1;s.direction=-1;}else if(travel<=0){s.travel=0;s.direction=1;}else s.travel=travel;
 const dx=s.end.x-s.origin.x,dz=s.end.z-s.origin.z;
 const next=campaignGroundPoint(city,s.origin.x+dx*s.travel,s.origin.z+dz*s.travel,.7);
 if(next){e.position=next;e.yaw=yawFromDir(dx*s.direction,dz*s.direction);e.velocity={x:dx/distance*s.direction*.85,y:0,z:dz/distance*s.direction*.85};}
}
export function operationContact(chapter:StoryChapterId):Pick<CommsMessage,'speaker'|'role'|'portrait'>{return chapter===6?{speaker:'TONY STARK',role:'STARK FIELD SUPPORT',portrait:'tony'}:{speaker:'MJ WATSON',role:'FIELD SUPPORT',portrait:'maya'};}
const chapterReplies:Record<StoryChapterId,string>={1:'I will follow the evidence. Nobody else needs to get hurt.',2:'If those parts are in the wrong hands, I need to move quickly.',3:'I will keep the armored crew away from civilians.',4:'Find me a route in. I will bring the workers out.',5:'I know Eddie. I will stop the spread and find him.',6:'Keep Veronica ready, Tony. I will clear the streets first.',7:'Keep the evacuation routes clear. I am shutting down the breach.',8:'If Blonsky is loose in Midtown, I am stopping him before anyone gets hurt.'};
export function operationHeroReply(chapter:StoryChapterId):CommsMessage{const text=chapterReplies[chapter];return {id:'operation_'+chapter+'_0_hero_reply',speaker:'SPIDER-MAN',role:'PETER PARKER',portrait:'hero',text,duration:radioLineDuration(text)};}
function comms(w:WorldCombatState,p:CampaignProgress,text:string,beat:'brief'|'complete'|'handoff'|'escort'='brief'){
 // Preserve the recorded handoff ID across campaign expansions.
 const id='operation_'+p.chapter+'_'+(beat==='handoff'?4:p.index)+'_'+beat;
 if(w.activeComms?.id===id||w.commsQueue.some(q=>q.id===id))return;
 if(w.commsQueue.length>=8)w.commsQueue.splice(0,w.commsQueue.length-7);
 w.commsQueue.push({id,...operationContact(p.chapter),text,duration:radioLineDuration(text)});
 if(beat==='brief'&&p.index===0)w.commsQueue.push(operationHeroReply(p.chapter));
}
export const completionLines:Record<ObjectiveKind,string>={
 recon:'The evidence is logged. I can cross-reference the signal with the transport records.',
 combat:'The area is clear. Their reinforcements are no longer a threat.',
 intercept:'I have the complete signal trace. The next location is coming through.',
 rescue:'The witness is safe. Emergency services can take it from here.',
 stealth:'The sentries never sent their warning. The evidence is secure.',
 puzzle:'The control circuit is isolated. The network is offline.',
 pursuit:'The getaway vehicle is secure. The stolen technology is recovered.'
};
export const operationCompletionLines:Record<StoryChapterId,string[]>={
  "1": [
    "The transmitter carries an Oscorp transport code. The lookout crew has the next piece.",
    "Their radio is still live. I have a relay frequency, but it is moving.",
    "The last relay points to a transport driver. Find them before the crew does.",
    "The driver's statement names a stolen flight rig. We can trace its parts."
  ],
  "2": [
    "Both signals use the same stolen turbine controller. Its supply crew is close.",
    "The batteries are secure. The controller is sending a location update.",
    "The relay narrows the broadcast to Midtown. One final comparison will identify the pilot.",
    "The controller belongs to Toomes. He is approaching the encounter zone."
  ],
  "3": [
    "Those impacts came from powered armor, not a conventional vehicle. The convoy is our lead.",
    "The shipment is stopped. Rhino's route intersects a civilian evacuation corridor.",
    "The civilian is clear. I have a fresh reading from the armor transmitter.",
    "The telemetry is locked. Rhino is headed straight for the park."
  ],
  "4": [
    "The manifest matches the missing transport. The workers are being held near the waterfront.",
    "Their defenses are down. One of the workers is trying to reach emergency services.",
    "The worker is safe. Their statement identifies a container that never appeared on the manifest.",
    "The tracking trail points to an experimental biological shipment. Something is wrong."
  ],
  "5": [
    "The transmissions share a biological interference pattern. The outbreak is connected to the cargo.",
    "The infected squads are contained. There is still a distress call nearby.",
    "The survivor is safe. They heard Eddie's voice on the corrupted broadcast.",
    "The recovered broadcast coordinates match Eddie’s signal. We can locate him without raising the alarm."
  ],
  "6": [
    "Both readings point to artificial gamma control. Someone is directing Banner's rampage.",
    "Doom's guard is down. Stark can establish a connection to Veronica.",
    "The uplink is stable. Hulkbuster is ready, but the civilians need to clear the area.",
    "Emergency crews have the last civilian. The battle zone is clear. Bring Banner home."
  ],
  7:['The Omega signatures identify the breach. A technician has the evacuation coordinates.','The technician is safe. Protect the emergency shutdown uplink.','The uplink is protected. Follow the emergency signal.','The relays reveal the Boom Tube controller.','The breach is isolated. Darkseid can no longer call reinforcements.'],
  8:['Those fractures match Blonsky’s cellular signature. Evacuate the lab lead first.','The bio-engineer is clear. Neutralize Blonsky’s mercenary perimeter.','The mercenaries are down. Disable the mutagen pumps before they feed his strength.','The stabilizers are offline. One final vault lockout will trap him in Midtown Plaza.','The containment grid is locked. Brace yourself—Abomination is breaching the surface!']
};
operationCompletionLines[1].push("The inventory identifies the wing harness components. The syndicate cannot resupply its lookout crews.");
operationCompletionLines[2].push("The recovered flight controller identifies Toomes’ final location. His getaway crew is in custody.");
operationCompletionLines[3].push("The armor support network is offline. Rhino must fight without reinforcements.");
operationCompletionLines[4].push("The recovered testimony confirms the biological cargo was diverted deliberately.");
operationCompletionLines[5].push("The courier is stopped. Eddie’s signal is isolated from civilian communications.");
operationCompletionLines[6].push("Stark has isolated the gamma control channel. Veronica can engage Banner without risking the evacuation network.");
export function operationCompletion(chapter:StoryChapterId,index:number):string{return operationCompletionLines[chapter][index]??completionLines[CAMPAIGN_OPERATIONS[chapter][index].kind];}
export function finish(w:WorldCombatState,p:CampaignProgress,player:PlayerState,events:CombatEvent[],reward:(w:WorldCombatState,xp:number)=>void){
 const op=CAMPAIGN_OPERATIONS[p.chapter][p.index],id='operation_'+p.chapter+'_'+p.index;
 w.enemies=w.enemies.filter(e=>e.crimeId!==id);
 reward(w,op.kind==='combat'?240:120);w.score+=op.kind==='combat'?450:200;
 if(op.kind==='rescue')w.mission.civiliansSaved++;
 player.hp=Math.min(player.maxHp,player.hp+12);
 w.banner={title:'OBJECTIVE COMPLETE',subtitle:op.title,accent:'cyan',timer:3};
 events.push({type:'crime_clear',position:{...player.position},intensity:.7});
 comms(w,p,operationCompletion(p.chapter,p.index),'complete');
 if(p.site)p.siteIds.push(p.site);
 p.index++;p.completed++;p.site=null;p.wave=0;p.hold=0;p.route=[];p.routeIndex=0;p.stage='travel';p.retryAt=0;p.attempt=0;p.escort=null;p.exit=null;p.signalTime=0;p.defenseCharge=0;p.defenseAnnounced=false;p.stealthAlert=0;p.stealthTakedowns=0;p.puzzleNode=-1;p.puzzleLatched=-1;p.pursuit=null;
 if(p.index>=CAMPAIGN_OPERATIONS[p.chapter].length){
  p.finished=true;
  if(p.original)Object.assign(w.mission,p.original);
  w.mission.operation=undefined;
  comms(w,p,'The target is confirmed. Proceed to the main encounter.','handoff');
 }
}
/** Hulk's liberation is not the last objective: Stark must disable the remaining
 * control network before facing Doom. This is a checkpointed finale, not a new
 * numbered operation, so existing saves and chapter totals remain compatible. */
export function beginFinaleRelay(w:WorldCombatState):boolean{
 const p=w.campaignProgress;
 if(w.mode!=='campaign'||!p||p.chapter!==6||!p.finished||w.boss.kind!=='doom')return false;
 p.finale={nodes:[],index:0,hold:0,retryAt:0,guardSpawned:false};
 w.boss.active=false;w.boss.telegraphType='none';
 w.mission.title='AFTERSHOCK · SHUT DOWN THE NETWORK';
 w.mission.objective='Locate the remaining gamma relays';
 w.mission.waypoint={...w.boss.position};
 w.activeComms=null;w.activeCommsTimer=0;w.commsQueue=[];
 w.commsQueue.push({id:'finale_relay_brief',speaker:'VERONICA',role:'STARK FIELD SUPPORT',portrait:'hulkbuster',text:'Banner is free, but the network is still active. Isolate the three emergency relays before Doom can use them again.',duration:7});
 w.banner={title:'BANNER LIBERATED',subtitle:'Disable the gamma network before the final encounter',accent:'cyan',timer:4};
 return true;
}
function stepFinaleRelay(w:WorldCombatState,p:CampaignProgress,player:PlayerState,city:CityLayout,dt:number,events:CombatEvent[],spawn:Spawn,reward:(w:WorldCombatState,xp:number)=>void,input?:InputState):boolean{
 const f=p.finale!;const id='finale_relay_guard';
 const center=w.boss.arenaCenter??w.boss.position;
 w.mission.title='AFTERSHOCK · SHUT DOWN THE NETWORK';
 w.mission.operation={index:CAMPAIGN_OPERATIONS[6].length,total:CAMPAIGN_OPERATIONS[6].length,completed:p.completed,totalCampaign:TOTAL_CAMPAIGN_OPERATIONS,kind:'puzzle',progress:(f.index+f.hold/2.5)/3};
 if(f.nodes.length!==3){
  w.mission.waypoint={...center};w.mission.objective='Approach the gamma control district';
  if(horizontal(player.position,center)>100||w.elapsedSec<f.retryAt)return true;
  f.retryAt=w.elapsedSec+1;
  const points:Vec3[]=[];
  for(let i=0;i<3;i++){const point=chooseCampaignSite(city,center,33+i+Math.floor(w.elapsedSec),points,32+i*10);if(!point)return true;points.push(point);}
  f.nodes=points;f.retryAt=0;
 }
 const target=f.nodes[f.index];
 if(!target)return true;
 const close=horizontal(player.position,target)<5&&Math.abs(player.position.y-target.y)<4&&visibleBetween(city,player.position,target);
 w.mission.waypoint={...target};w.mission.operation.detail='Gamma relay '+(f.index+1)+'/3';
 if(f.index===1&&!f.guardSpawned){
  w.mission.objective='Approach the guarded relay';
  if(horizontal(player.position,target)<22&&w.elapsedSec>=f.retryAt){
   const points:Vec3[]=[];const types:EnemyArchetype[]=['enforcer','marksman','brute'];
   for(let i=0;i<types.length;i++){const point=chooseCampaignSite(city,target,57+i+Math.floor(w.elapsedSec),points,14+i*4);if(!point){f.retryAt=w.elapsedSec+1;return true;}points.push(point);}
   w.enemies.push(...types.map((type,i)=>spawn(id+'_'+i,type,points[i],id)));
   f.guardSpawned=true;w.banner={title:'LATVERIAN COUNTERATTACK',subtitle:'Clear the relay guards',accent:'crimson',timer:3};
  }
  return true;
 }
 const guards=w.enemies.filter(e=>e.crimeId===id&&e.hp>0&&e.aiState!=='ko');
 if(f.index===1&&guards.length){f.hold=0;w.mission.objective='Defeat relay guards · '+guards.length;return true;}
 f.hold=close&&input?.scanHeld?Math.min(2.5,f.hold+Math.max(0,dt)):0;
 w.mission.objective=(close?'Hold scan to isolate relay':'Reach gamma relay')+' · '+(f.index+1)+'/3';
 w.mission.operation.progress=(f.index+f.hold/2.5)/3;
 if(f.hold<2.5)return true;
 f.index++;f.hold=0;events.push({type:'crime_clear',position:{...target},intensity:.7});
 if(f.index<3){w.banner={title:'RELAY ISOLATED',subtitle:f.index+'/3 · move to the next relay',accent:'cyan',timer:2};return true;}
 delete p.finale;w.enemies=w.enemies.filter(e=>e.crimeId!==id);reward(w,300);
 w.boss.active=true;w.boss.action='intro';w.boss.actionTimer=0;
 w.mission.operation=undefined;w.mission.title='FINAL BOSS: DR. DOOM';w.mission.objective='The network is offline. Defeat Doom.';w.mission.waypoint={...w.boss.position};
 w.activeComms=null;w.activeCommsTimer=0;w.commsQueue=[];
 events.push({type:'boss_intro',position:{...w.boss.position},intensity:1.8});
 return true;
}
/** Returns true while the extended operation owns the mission waypoint. Native story resumes afterward. */
export function stepCampaignOperations(w:WorldCombatState,player:PlayerState,city:CityLayout,dt:number,events:CombatEvent[],spawn:Spawn,reward:(w:WorldCombatState,xp:number)=>void,input?:InputState):boolean{
 let p=w.campaignProgress;if(!p||w.mode!=='campaign')return false;
 if(p.chapter!==w.mission.chapter){p=w.campaignProgress=createCampaignProgress(w.mission.chapter);}
 if(p.finale)return stepFinaleRelay(w,p,player,city,dt,events,spawn,reward,input);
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
 const pendingBoss=p.heldBoss?.kind??({2:'vulture',3:'rhino',5:'venom',6:'hulk',7:'darkseid',8:'abomination'} as Partial<Record<StoryChapterId,import('./types').BossKind>>)[p.chapter];
 if(pendingBoss){
  if(w.activeComms&&isBossEncounterLine(w.activeComms,pendingBoss)){if(!p.deferredComms.some(q=>q.id===w.activeComms!.id))p.deferredComms.push(w.activeComms);w.activeComms=null;w.activeCommsTimer=0;}
  w.commsQueue=w.commsQueue.filter(q=>{if(!isBossEncounterLine(q,pendingBoss))return true;if(!p.deferredComms.some(d=>d.id===q.id))p.deferredComms.push(q);return false;});
 }
 const op=CAMPAIGN_OPERATIONS[p.chapter][p.index],center=p.heldBoss?{...p.heldBoss.position}:anchor(city,p.chapter);
 if(p.briefedIndex!==p.index){p.briefedIndex=p.index;comms(w,p,op.brief);}
 w.mission.title=op.title;
 w.mission.operation={index:p.index+1,total:CAMPAIGN_OPERATIONS[p.chapter].length,completed:p.completed,totalCampaign:TOTAL_CAMPAIGN_OPERATIONS,kind:op.kind,progress:0};
 if(!p.site){
  w.mission.waypoint={...center,y:city.groundHeightAt?.(center.x,center.z)??center.y};w.mission.objective='Reach the operation district · '+op.brief;
  if(horizontal(player.position,center)>90||w.elapsedSec<p.retryAt)return true;
  p.retryAt=w.elapsedSec+1;
  if(op.kind==='pursuit'){p.pursuit=planPursuit(city,center,p.attempt++);p.site=p.pursuit?{...p.pursuit.position}:null;}
  else p.site=chooseCampaignSite(city,center,p.chapter*5+p.index+p.attempt++,p.siteIds);
  if(!p.site){w.mission.objective=op.kind==='pursuit'?'Move toward the district roads to acquire the getaway route.':'Move toward an open street to establish a safe operation point.';return true;}
 }
 const site=p.site;
 if(p.stage==='travel'){
  w.mission.waypoint=site;w.mission.objective='Reach the marked location · '+op.brief;
  if(horizontal(player.position,site)>10||Math.abs(player.position.y-site.y)>6)return true;
  if(op.kind==='stealth'){
   if(!spawnStealthGuards(w,city,p,spawn)){p.site=null;p.retryAt=w.elapsedSec+2;return true;}
   p.stealthAlert=0;p.stealthTakedowns=0;
  }
  if(op.kind==='puzzle'){
   p.route=[site];
   for(let i=1;i<3;i++){
    const node=chooseCampaignSite(city,site,p.chapter*19+i+p.attempt,p.route,18);
    if(!node){p.site=null;p.route=[];p.retryAt=w.elapsedSec+2;return true;}p.route.push(node);
   }
   p.routeIndex=0;p.puzzleNode=-1;p.puzzleLatched=-1;p.hold=0;
  }
  if(op.kind==='rescue'){
   p.exit=chooseEvacuationExit(city,site,p.attempt);
   if(!p.exit){p.site=null;p.retryAt=w.elapsedSec+2;return true;}
   p.escort={...site};
  }
  if(op.kind==='combat'||op.kind==='rescue'){
   const types=op.kind==='rescue'?['thug','marksman','acrobat'] as EnemyArchetype[]:op.waves![0];
   if(!spawnWave(w,city,p,types,spawn)){p.site=null;p.escort=null;p.exit=null;p.retryAt=w.elapsedSec+2;return true;}
  }
  if(op.kind==='recon'&&(op.scans??1)>1){
   p.route=[site];
   for(let i=1;i<op.scans!;i++){
    const point=chooseCampaignSite(city,p.route.at(-1)!,p.chapter*11+p.index+i+p.attempt,p.route,24);
    if(!point){p.route=[];p.site=null;p.retryAt=w.elapsedSec+2;return true;}p.route.push(point);
   }
  }
  if(op.kind==='intercept'){
   p.route=[];let last=site;
   for(let i=0;i<3;i++){const next=chooseCampaignSite(city,last,p.index+i+7+p.attempt,[site,...p.route],35);if(!next){p.route=[];p.site=null;p.retryAt=w.elapsedSec+2;return true;}p.route.push(next);last=next;}
  }
  p.stage='active';p.retryAt=0;p.signalTime=op.kind==='pursuit'?PURSUIT_LIMIT:SIGNAL_LIMIT;
 }
 const id='operation_'+p.chapter+'_'+p.index;
 if(op.kind==='pursuit'){
  const run=p.pursuit;
  if(!run){p.stage='travel';p.site=null;return true;}
  advancePursuit(run,city,dt);p.signalTime=Math.max(0,p.signalTime-dt);
  const distance=horizontal(player.position,run.position),vertical=Math.abs(player.position.y-run.position.y);
  if(input?.webAttackPressed&&run.cooldown<=0&&run.webs<3&&distance<PURSUIT_WEB_RANGE&&vertical<12&&visibleBetween(city,player.position,run.position)){
   run.webs++;run.cooldown=.75;run.flash=.25;
   events.push({type:'web_shot',position:{...run.position},intensity:.65,label:'VEHICLE RESTRAINED '+run.webs+'/3'});
   w.banner={title:'VEHICLE RESTRAINED',subtitle:run.webs+'/3 web restraints',accent:'cyan',timer:1.5};
  }
  if(run.stopped&&p.chapter===5){
   // A stopped quarantine transport becomes a recovery set piece, not an automatic win.
   if(p.wave===0&&distance<10&&vertical<5&&w.elapsedSec>=p.retryAt){
    if(spawnWave(w,city,p,['acrobat','enforcer','brute'],spawn,run.position)){
     p.wave=1;p.hold=0;w.banner={title:'QUARANTINE COUNTERATTACK',subtitle:'Secure the corrupted relay',accent:'crimson',timer:3};
    }else{p.attempt++;p.retryAt=w.elapsedSec+1;}
   }
   if(p.wave>0){
    const guards=w.enemies.filter(e=>e.crimeId===id&&e.hp>0&&e.aiState!=='ko');
    const close=distance<6&&vertical<4&&visibleBetween(city,player.position,run.position);
    p.hold=guards.length===0&&close&&input?.scanHeld?Math.min(3,p.hold+dt):0;
    w.mission.waypoint={...run.position};w.mission.operation.progress=.75+.25*p.hold/3;
    w.mission.objective=guards.length?'Protect the stopped transport · '+guards.length+' escorts':close?'Hold scan to recover the relay':'Return to the transport';
    w.mission.operation.detail='Defeat the escorts and recover the corrupted relay. The vehicle cannot escape now.';
    if(p.hold>=3)finish(w,p,player,events,reward);
    return true;
   }
   w.mission.waypoint={...run.position};w.mission.operation.progress=.75;w.mission.objective='Approach the stopped transport';return true;
  }
  if(run.stopped&&distance<6&&vertical<4){finish(w,p,player,events,reward);return true;}
  if(p.signalTime<=0||(run.distance>=run.route.length&&run.webs<3)||distance>150){
   p.stage='travel';p.site=null;p.pursuit=null;p.retryAt=w.elapsedSec+2;p.signalTime=PURSUIT_LIMIT;
   w.banner={title:'SUSPECT ESCAPED',subtitle:'Return to the district to retry the pursuit',accent:'crimson',timer:3};return true;
  }
  w.mission.waypoint={...run.position};w.mission.operation.remaining=p.signalTime;
  w.mission.operation.progress=(run.webs+(run.stopped?1:0))/4;
  w.mission.objective=run.stopped?'Secure the stopped vehicle':distance<PURSUIT_WEB_RANGE&&vertical<12?'Use web attack to restrain the vehicle · '+run.webs+'/3':'Catch the moving vehicle · '+Math.round(distance)+' m';
  w.mission.operation.detail='Get within 20 m and use the web attack control. Three restraints stop the car.';
  return true;
 }
 if(op.kind==='stealth'){
  const guards=w.enemies.filter(e=>e.crimeId===id&&e.hp>0&&e.aiState!=='ko'),all=w.enemies.filter(e=>e.crimeId===id);
  const loud=Boolean(input?.attackPressed||input?.webAttackPressed||input?.suitPowerPressed)||all.some(e=>e.stealthGuard?.disturbed);
  const seen=guards.some(e=>guardSeesPlayer(e,player.position,city));
  p.stealthAlert=Math.max(0,Math.min(1,p.stealthAlert+(seen?dt*.8:-dt*.65)));
  if(loud||p.stealthAlert>=1||all.length!==STEALTH_GUARD_COUNT){
   w.enemies=w.enemies.filter(e=>e.crimeId!==id);p.stage='travel';p.site=null;p.stealthAlert=0;p.stealthTakedowns=0;p.retryAt=w.elapsedSec+1.5;
   w.banner={title:'ALARM TRIGGERED',subtitle:'Return to the infiltration point and try again silently',accent:'crimson',timer:3};
   return true;
  }
  if(input?.finisherPressed&&!player.attackState.active){
   const target=guards.find(e=>canSilentTakedown(e,player.position,city));
   if(target){
    target.hp=0;target.aiState='ko';target.koTimer=.55;target.velocity={x:0,y:0,z:0};p.stealthTakedowns++;
    player.yaw=yawFromDir(target.position.x-player.position.x,target.position.z-player.position.z);
    player.attackState={active:true,type:'finisher',timer:0,duration:.72,hitApplied:true,comboStep:0,comboResetTimer:0,targetId:target.id};
    events.push({type:'finisher',position:{...target.position},intensity:.6,label:'SILENT TAKEDOWN'});
   }
  }
  if(p.stealthTakedowns===STEALTH_GUARD_COUNT){w.mission.enemiesDefeated+=STEALTH_GUARD_COUNT;finish(w,p,player,events,reward);return true;}
  const remaining=guards.filter(e=>e.hp>0);
  const nearest=remaining.reduce<EnemyState|null>((best,e)=>!best||horizontal(e.position,player.position)<horizontal(best.position,player.position)?e:best,null);
  if(nearest){
   const forward=forwardFromYaw(nearest.yaw);
   w.mission.waypoint={x:nearest.position.x-forward.x*2.5,y:nearest.position.y,z:nearest.position.z-forward.z*2.5};
  }
  const ready=remaining.some(e=>canSilentTakedown(e,player.position,city));
  w.mission.objective=(ready?'Silent takedown available':'Approach sentries from behind')+' · '+p.stealthTakedowns+'/'+STEALTH_GUARD_COUNT;
  w.mission.operation.progress=p.stealthTakedowns/STEALTH_GUARD_COUNT;w.mission.operation.alert=p.stealthAlert;
  w.mission.operation.detail='Press the finisher control from behind a guard. Avoid their line of sight and loud attacks.';
  for(const e of remaining)moveStealthGuard(e,city,dt);
  return true;
 }
 if(op.kind==='puzzle'){
  const nearest=p.route.reduce((best,node,i)=>horizontal(node,player.position)<horizontal(p.route[best],player.position)?i:best,0);
  const close=horizontal(p.route[nearest],player.position)<4&&Math.abs(p.route[nearest].y-player.position.y)<3;
  const holding=close&&Boolean(input?.scanHeld)&&Math.hypot(player.velocity.x,player.velocity.z)<4;
  if(!holding||nearest!==p.puzzleLatched)p.puzzleLatched=-1;
  if(!holding||nearest!==p.puzzleNode){p.hold=0;p.puzzleNode=holding?nearest:-1;}
  if(holding&&p.puzzleLatched!==nearest)p.hold=Math.min(PUZZLE_HOLD,p.hold+dt);
  const order=campaignPuzzleOrder(p.chapter);
  const clue=p.chapter===2?'Restore POWER first, open LOCKOUT, then trace SIGNAL.':p.chapter===6?'Engage LOCKOUT first, isolate SIGNAL, then disconnect POWER.':'Isolate SIGNAL before POWER; engage LOCKOUT last.';
  w.mission.waypoint=site;
  w.mission.objective=close?'Hold scan at '+PUZZLE_LABELS[nearest]:'Locate the three labeled circuit terminals';
  w.mission.operation.detail='Circuit diagram: '+clue+' '+p.routeIndex+'/3 accepted.';
  w.mission.operation.progress=(p.routeIndex+(p.puzzleLatched===nearest?0:p.hold/PUZZLE_HOLD)*.25)/3;
  if(p.hold>=PUZZLE_HOLD){
   p.hold=0;p.puzzleLatched=nearest;
   if(nearest===order[p.routeIndex]){
    p.routeIndex++;
    if(p.routeIndex===order.length){finish(w,p,player,events,reward);return true;}
    w.banner={title:'CIRCUIT LINKED',subtitle:PUZZLE_LABELS[nearest]+' isolated',accent:'cyan',timer:2};
   }else{
    p.routeIndex=0;w.banner={title:'CIRCUIT RESET',subtitle:'Incorrect order. Check the circuit diagram.',accent:'crimson',timer:2};
   }
  }
  return true;
 }
 if(op.kind==='combat'||op.kind==='rescue'){
  const living=w.enemies.filter(e=>e.crimeId===id&&e.hp>0&&e.aiState!=='ko');
  if(living.length){
   if(op.kind==='combat'&&op.defenseSeconds){
    const near=horizontal(player.position,site)<10&&Math.abs(player.position.y-site.y)<5;
    p.defenseCharge=near?Math.min(op.defenseSeconds,p.defenseCharge+dt):Math.max(0,p.defenseCharge-dt*.35);
    w.mission.waypoint=site;
    w.mission.objective='Defend uplink · '+living.length+' hostiles · '+Math.round(p.defenseCharge/op.defenseSeconds*100)+'%';
    w.mission.operation.detail='Fight within 10 m of the terminal to synchronize it while under attack.';
    w.mission.operation.progress=(p.wave+.65*(1-living.length/op.waves![p.wave].length)+.35*p.defenseCharge/op.defenseSeconds)/op.waves!.length;
    return true;
   }
   const nearest=living.reduce((a,b)=>horizontal(a.position,player.position)<=horizontal(b.position,player.position)?a:b);
   w.mission.waypoint={...nearest.position};w.mission.objective=(op.kind==='rescue'?(p.wave>0?'Repel the evacuation ambush':'Eliminate threats to the witness'):'Wave '+(p.wave+1)+'/'+op.waves!.length)+' · '+living.length+' hostiles';
   w.mission.operation.progress=op.kind==='combat'?(p.wave+(1-living.length/op.waves![p.wave].length)*(op.defenseSeconds?.65:1))/op.waves!.length:Math.max(0,(1-living.length/3)*.5);
   if(op.defenseSeconds)w.mission.operation.detail='Clear attackers before the uplink can synchronize.';
   return true;
  }
  if(op.kind==='combat'&&op.defenseSeconds){
   const nearby=horizontal(player.position,site)<10&&Math.abs(player.position.y-site.y)<5;
   if(!p.defenseAnnounced){p.defenseAnnounced=true;w.banner={title:'UPLINK EXPOSED',subtitle:'Hold position to synchronize the terminal',accent:'cyan',timer:2.5};}
   p.defenseCharge=nearby?Math.min(op.defenseSeconds,p.defenseCharge+dt):Math.max(0,p.defenseCharge-dt*.35);
   w.mission.waypoint=site;w.mission.objective=nearby?'Synchronizing uplink · '+Math.round(p.defenseCharge/op.defenseSeconds*100)+'%':'Return to the uplink';
   w.mission.operation.detail='Stay within 10 m of the terminal between waves.';
   w.mission.operation.progress=(p.wave+.65+.35*p.defenseCharge/op.defenseSeconds)/op.waves!.length;
   if(p.defenseCharge<op.defenseSeconds)return true;
  }
  if(op.kind==='combat'&&p.wave+1<op.waves!.length){
   if(w.elapsedSec<p.retryAt)return true;
   p.wave++;
   if(!spawnWave(w,city,p,op.waves![p.wave],spawn)){p.wave--;p.attempt++;p.retryAt=w.elapsedSec+1;return true;}
   p.retryAt=0;p.defenseCharge=0;p.defenseAnnounced=false;
   w.banner={title:'REINFORCEMENTS',subtitle:op.title,accent:'crimson',timer:2};return true;
  }
  if(op.kind==='combat'){finish(w,p,player,events,reward);return true;}
 }
 if(op.kind==='intercept'){
  p.signalTime=Math.max(0,p.signalTime-dt);
  if(p.signalTime<=0){p.routeIndex=0;p.hold=0;p.signalTime=SIGNAL_LIMIT;p.stage='travel';p.route=[];w.banner={title:'SIGNAL LOST',subtitle:'Return to the relay and reacquire the trace',accent:'crimson',timer:3};return true;}
  const next=p.route[p.routeIndex],close=horizontal(player.position,next)<8&&Math.abs(player.position.y-next.y)<6;
  const secure=p.chapter===4||p.chapter===6||p.chapter===7,required=p.chapter>=6?2:1.2;
  if(secure)p.hold=close&&input?.scanHeld?Math.min(required,p.hold+dt):Math.max(0,p.hold-dt);
  w.mission.waypoint=next;w.mission.objective=(secure&&close?'Hold scan to lock relay':'Follow signal')+' · '+(p.routeIndex+1)+'/3';
  w.mission.operation.remaining=p.signalTime;w.mission.operation.detail=secure?'Acquire each relay with the scan control before the signal expires.':'Reach each relay before the signal expires.';
  w.mission.operation.progress=(p.routeIndex+(secure?p.hold/required:0))/p.route.length;
  if(close&&(!secure||p.hold>=required)){p.routeIndex++;p.hold=0;if(p.routeIndex>=p.route.length)finish(w,p,player,events,reward);}
  return true;
 }
 if(op.kind==='rescue'&&p.escort&&p.exit){
  if(p.hold===0){p.hold=1;comms(w,p,'The area is clear. Stay beside the witness and walk them to the evacuation marker.','escort');}
  const near=horizontal(player.position,p.escort)<=9&&Math.abs(player.position.y-p.escort.y)<=5;
  const corridorLength=horizontal(site,p.exit);
  // Later rescues have an authored mid-route ambush instead of a second identical walk.
  if((p.chapter===3||p.chapter===5)&&p.wave===0&&horizontal(p.escort,p.exit)<=corridorLength*.6){
   if(w.elapsedSec>=p.retryAt){
    p.wave=1;
    if(spawnWave(w,city,p,p.chapter===3?['brute','marksman']:['acrobat','enforcer'],spawn)){
    p.retryAt=0;w.banner={title:'EVACUATION AMBUSH',subtitle:'Protect the witness before continuing',accent:'crimson',timer:3};
    }else{p.wave=0;p.attempt++;p.retryAt=w.elapsedSec+1;}
   }
   w.mission.waypoint={...p.escort};w.mission.objective='Protect the witness · ambush';return true;
  }
  p.escort=advanceEscort(city,p.escort,p.exit,player.position,dt);
  const remaining=horizontal(p.escort,p.exit);
  w.mission.waypoint=near?p.exit:p.escort;
  w.mission.objective=near?'Escort witness to safety · '+Math.ceil(remaining)+' m':'Return to the witness';
  w.mission.operation.progress=.5+.5*Math.max(0,1-remaining/Math.max(1,horizontal(site,p.exit)));
  w.mission.operation.detail='Stay within 9 m of the witness.';
  if(remaining<.6&&near)finish(w,p,player,events,reward);
  return true;
 }
 const scanSite=p.route[p.routeIndex]??site,scanCount=op.scans??1;
 w.mission.waypoint=scanSite;
 const close=horizontal(player.position,scanSite)<8&&Math.abs(player.position.y-scanSite.y)<5;
 const scanning=close&&Boolean(input?.scanHeld)&&Math.hypot(player.velocity.x,player.velocity.z)<4;
 p.hold=scanning?Math.min(SCAN_SECONDS,p.hold+dt):Math.max(0,p.hold-dt*.6);
 w.mission.objective=(close?'Hold X / controller Select to scan':'Approach the evidence')+' · '+Math.round(p.hold/SCAN_SECONDS*100)+'%';
 w.mission.operation.detail=(scanCount>1?'Evidence '+(p.routeIndex+1)+'/'+scanCount+' · ':'')+'Remain near the evidence and hold scan.';
 w.mission.operation.progress=(p.routeIndex+p.hold/SCAN_SECONDS)/scanCount;
 if(p.hold>=SCAN_SECONDS){
  if(p.routeIndex+1>=scanCount)finish(w,p,player,events,reward);
  else{p.routeIndex++;p.hold=0;w.banner={title:'EVIDENCE LOGGED',subtitle:'Locate the next trace',accent:'cyan',timer:2};}
 }
 return true;
}

/** Four existing recon operations receive an interior evidence encounter rather than a duplicate outdoor scan. */
export function campaignInteriorFor(chapter:StoryChapterId,index:number):import('./interiorLayout').InteriorKind|null{
 if(index!==0)return null;
 return chapter===1?'warehouse':chapter===4?'hideout':chapter===5?'sewer':chapter===6?'laboratory':null;
}
