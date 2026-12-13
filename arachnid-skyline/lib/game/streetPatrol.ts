import type { CityLayout } from './cityData';
import type { CrimeEvent, EnemyArchetype, Vec3 } from './types';
import { footprintOverlaps } from './buildingFootprints';
import { streetPoint, type StreetSegment } from './streetSegments';

const templates: ReadonlyArray<{title:string;subtitle:string;enemies:EnemyArchetype[];civilians:number;visualModel?:'punisher'|'abomination'}> = [
  {title:'STREET ROBBERY',subtitle:'Stop the crew threatening pedestrians',enemies:['thug','thug','acrobat'],civilians:2},
  {title:'ARMORED TRUCK AMBUSH',subtitle:'Protect the convoy from the armed crew',enemies:['marksman','brute','enforcer','thug'],civilians:2},
  {title:'GANG TERRITORY CLASH',subtitle:'Disperse the rival gang fighters',enemies:['thug','acrobat','thug','brute'],civilians:0},
  {title:'CIVILIANS UNDER THREAT',subtitle:'Neutralize the attackers and secure the street',enemies:['enforcer','marksman','thug'],civilians:3},
  {title:'MERCENARY INTERCEPT',subtitle:'Stop the heavily armed squad',enemies:['marksman','marksman','enforcer','brute'],civilians:1},
  {title:'ILLEGAL WEAPONS DEAL',subtitle:'Break up the syndicate exchange',enemies:['thug','enforcer','acrobat','marksman','brute'],civilians:1},
  {title:'MARKET EXTORTION',subtitle:'Protect shopkeepers and disperse the intimidation crew',enemies:['thug','enforcer','acrobat'],civilians:3},
  {title:'GETAWAY CREW',subtitle:'Stop the gang before they escape with stolen property',enemies:['acrobat','thug','marksman'],civilians:1},
  {title:'EMERGENCY RESPONDER AMBUSH',subtitle:'Clear the armed crew blocking access to civilians',enemies:['marksman','enforcer','thug','brute'],civilians:3},
  {title:'NIGHT STREET SHAKE-DOWN',subtitle:'Intervene to protect the threatened pedestrians',enemies:['thug','thug','enforcer'],civilians:2},
  {title:'PUNISHER CHALLENGE',subtitle:'Optional rival combat encounter',enemies:['marksman'],civilians:0,visualModel:'punisher'},
  {title:'ABOMINATION ENCOUNTER',subtitle:'Stop the rampaging gamma brute',enemies:['brute'],civilians:0,visualModel:'abomination'},
];
export const PATROL_VARIANT_COUNT=templates.length;
export const distanceXZ=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);
export function streetIsClear(city:CityLayout,x:number,z:number,r=.65,buildings=city.buildings):boolean{
  if(city.landAt&&!city.landAt(x,z))return false;
  const y=city.groundHeightAt?.(x,z)??0;
  return Number.isFinite(y)&&!buildings.some(b=>b.minY<y+2.5&&b.maxY>y+.1&&x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ&&(!b.footprint||footprintOverlaps(x,z,r,b.footprint)));
}
export interface PatrolPlan {crime:CrimeEvent; spawns:{archetype:EnemyArchetype;position:Vec3;visualModel?:'punisher'|'abomination'}[]}
export function planStreetPatrol(city:CityLayout,player:Vec3,sequence:number,occupied:Vec3[]):PatrolPlan|null{
  const streets=city.activeStreets??[];
  const ordered=city.streetWeather==='night'?[9,5,1,4,0,2,3,6,7,8,10,11]:city.streetWeather==='rain'?[8,1,7,3,0,4,2,5,6,9,10,11]:templates.map((_,i)=>i);
  const template=templates[ordered[((sequence%ordered.length)+ordered.length)%ordered.length]];
  // Different alerts use different nearby streets; never place actors on unloaded land or in geometry.
  const candidates=streets.filter(s=>s.length>=24).map(s=>({s,p:{...streetPoint(s,.5,0),y:0}}))
    .filter(({p})=>distanceXZ(p,player)>=55&&distanceXZ(p,player)<=210&&occupied.every(o=>distanceXZ(o,p)>65))
    .sort((a,b)=>distanceXZ(a.p,player)-distanceXZ(b.p,player)||a.s.id.localeCompare(b.s.id)).slice(0,36);
  const offset=candidates.length?sequence%candidates.length:0;
  function point(s:StreetSegment,t:number,lane:number):Vec3{
    const p=streetPoint(s,t,lane);return {...p,y:city.groundHeightAt?.(p.x,p.z)??0};
  }
  for(let k=0;k<candidates.length;k++){
    const s=candidates[(k+offset)%candidates.length].s;
    const location=point(s,.5,0);
    const spawns=template.enemies.map((archetype,i)=>({archetype,visualModel:template.visualModel,position:point(s,.28+i*.44/Math.max(1,template.enemies.length-1),(i%2?1:-1)*Math.min(1.7,s.width*.18))}));
    const civilianPositions=Array.from({length:template.civilians},(_,i)=>{
      const t=.18+i*.13;
      const side=point(s,t,s.width*.5+.8),other=point(s,t,-s.width*.5-.8);
      return streetIsClear(city,side.x,side.z)?side:streetIsClear(city,other.x,other.z)?other:point(s,t,Math.min(s.width*.34,3));
    });
    if(![location,...spawns.map(a=>a.position),...civilianPositions].every(p=>streetIsClear(city,p.x,p.z)))continue;
    return {crime:{id:'street_patrol_'+sequence,type:'armored_heist',title:template.title,subtitle:template.subtitle,location,radius:30,active:true,completed:false,enemiesRemaining:spawns.length,totalEnemies:spawns.length,civiliansTotal:civilianPositions.length,civiliansSaved:0,civilianPositions},spawns};
  }
  return null;
}

/** Bounded street motion with physically continuous turnaround. */
export function advanceStreetProgress(t:number,direction:number,speed:number,length:number,dt:number){
  let next=t+direction*speed*Math.min(Math.max(dt,0),.1)/Math.max(length,1);
  let dir=direction;
  if(next>=.85){next=.85;dir=-1;}else if(next<=.15){next=.15;dir=1;}
  return {t:next,direction:dir};
}
