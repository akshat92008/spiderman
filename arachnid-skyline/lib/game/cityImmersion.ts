export function citySoundMix(height:number,rain:boolean,night:boolean){
  const h=Math.max(0,height);
  return {street:(night?.095:.14)/(1+h/28)*(rain?.78:1),rain:rain?.045:0};
}
export function pedestrianYield(distance:number,verticalDistance:number,closingSpeed:number){
  if(verticalDistance>2.5||closingSpeed<2.5)return 1;
  return Math.max(0,Math.min(1,(distance-2.5)/4));
}
export function mayRecycleTraffic(remaining:number,speed:number,distanceToPlayer:number){
  return remaining<.25&&speed<.3&&distanceToPlayer>95;
}

export type CrowdMood='walk'|'observe'|'flee'|'police'|'yield'|'rest';
export interface CrowdReaction { mood:CrowdMood; remaining:number; cooldown:number; direction:1|-1 }
export interface CrowdInputs {dt:number;phase:number;police:boolean;heroDistance:number;heroHeight:number;heroSpeed:number;threatDistance:number;threatAlong:number;threatHeight:number;atEnd:boolean}
export function cityActivity(weather:'sunset'|'night'|'rain',wideRoad:boolean){
 return {pedestrians:(weather==='night'?.58:weather==='rain'?.68:1)*(wideRoad?1:.85),traffic:weather==='night'?.70:weather==='rain'?.87:1,walkSpeed:weather==='rain'?1.14:1,driveSpeed:weather==='rain'?.76:weather==='night'?.9:1};
}
export function crowdReaction(previous:CrowdReaction,input:CrowdInputs):CrowdReaction{
 const dt=Math.max(0,Math.min(.1,input.dt)),remaining=Math.max(0,previous.remaining-dt),cooldown=Math.max(0,previous.cooldown-dt);
 const danger=input.threatDistance<20&&input.threatHeight<3.8;
 if(danger)return {mood:input.police?'police':'flee',remaining:input.police?1.7:3.8,cooldown:5,direction:Math.abs(input.threatAlong)>.7?(input.threatAlong>0?-1:1):previous.direction};
 if(remaining>0&&(previous.mood==='flee'||previous.mood==='police'))return {...previous,remaining,cooldown};
 if(input.heroHeight<2.8&&input.heroDistance<5&&input.heroSpeed>3)return {...previous,mood:'yield',remaining:0,cooldown};
 if(previous.mood==='observe'&&remaining>0)return {...previous,remaining,cooldown};
 if(cooldown===0&&input.heroDistance<9&&input.heroHeight<3&&input.heroSpeed<2.4&&input.phase<.38)return {...previous,mood:'observe',remaining:1.8+input.phase*3,cooldown:12};
 if(previous.mood==='rest'&&remaining>0)return {...previous,remaining,cooldown};
 if(input.atEnd)return {...previous,mood:'rest',remaining:.55+input.phase*1.4,cooldown,direction:previous.direction===1?-1:1};
 return {...previous,mood:'walk',remaining:0,cooldown};
}
export function crowdSpeed(mood:CrowdMood,base:number,weather:'sunset'|'night'|'rain'){
 return mood==='flee'?Math.max(2.8,base*2.35):mood==='walk'?base*cityActivity(weather,true).walkSpeed:mood==='yield'?base*.18:0;
}

/** Ambient activities deliberately have bounded lifetimes and never alter mission state. */
export function socialPauseEligible(distance:number,threatDistance:number,weather:'sunset'|'night'|'rain',cooldown:number){
 return weather!=='rain'&&cooldown<=0&&distance>=1.15&&distance<=2.8&&threatDistance>23;
}
export function roadsideIncidentEligible(distance:number,speed:number,remainingRoute:number,nearbyThreat:boolean){
 return distance>22&&distance<100&&speed>2&&remainingRoute>12&&!nearbyThreat;
}
export function responseCruise(distance:number,cruise:number){
 return distance<12?0:Math.min(cruise*1.2,Math.sqrt(Math.max(0,(distance-12)*3)));
}
