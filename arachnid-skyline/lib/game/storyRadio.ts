import type { BossKind,CommsMessage,StoryChapterId } from './types';

const bossLines:Record<BossKind,string[]> = {
 darkseid:['His Omega energy is intensifying. Evade the beam before countering.','The breach is collapsing. Stay outside the shockwave and finish the fight.'],
 shocker:['The gauntlets are overcharging. Jump the resonance wave and counter after his volley.','His resonator is failing. Finish the fight.'],
 lizard:['Connors is regenerating. Keep him webbed and stay outside the leap marker.','The serum is collapsing. Dodge the lunge and create an opening for the antidote.'],
 vulture:['His wing rig is losing stability. Catch him when he drops.','The turbines are failing. Stay out of his flight path.'],
 rhino:['His armor cannot take another impact. Use the buildings against him.','Keep the streets clear. Wait for him to overcommit.'],
 venom:['The symbiote is calling for help. Clear the swarm and disrupt its guard.','The bond is weakening. Use the opening after the lunge.'],
 hulk:['Gamma readings are climbing. Rise above the shockwave, then counter.','Banner is still in there. Keep him safe; disable the control signal.'],
 doom:['Doom has deployed reinforcements. Break the shield and clear the bots.','The reactor is overloaded. Survive the barrage and strike when exposed.'],
 abomination:['Blonsky’s gamma levels just spiked off the charts! Dodge his leap shockwaves and break his guard!','He is completely enraged! Watch the stampede lane, web-bind him, and end the reckoning!']
};
const chapterLines:Record<StoryChapterId,string>={
 1:'The convoy records connect the attack to stolen Oscorp technology. We need the source of the rooftop signal.',
 2:'Toomes was a courier, not the architect. Someone supplied the wing rig.',
 3:'We intercepted a harbor manifest. The syndicate is moving something more dangerous than armor.',
 4:'The workers are safe. The shipment points to a biological weapon.',
 5:'The symbiote is only part of the plan. A gamma-control signal is originating nearby.',
 6:'Doom’s reactor has opened a dimensional breach. Find the source before it spreads.',
 7:'The Boom Tube collapsed—but the seismic tremor cracked Oscorp’s deep containment vault. Emil Blonsky is loose!',
 8:'Every syndicate cell and supervillain threat in Manhattan has been neutralized. Manhattan is safe.'
};
export function bossPhaseLine(kind:BossKind,phase:number):CommsMessage{
 const speaker=kind==='hulk'?'VERONICA':'MJ WATSON';
 return{id:'boss_phase_'+kind+'_'+phase,speaker,role:kind==='hulk'?'STARK FIELD SUPPORT':'FIELD INTELLIGENCE',portrait:kind==='hulk'?'hulkbuster':'maya',text:bossLines[kind][phase>=3?1:0],duration:6};
}
export function chapterBridgeLine(chapter:StoryChapterId):CommsMessage{
 return{id:'chapter_bridge_'+chapter,speaker:'MJ WATSON',role:'INVESTIGATIVE LINK',portrait:'maya',text:chapterLines[chapter],duration:6};
}
export function appendRadioLine(queue:CommsMessage[],active:CommsMessage|null,line:CommsMessage,seen:Set<string>):boolean{
 if(seen.has(line.id)||active?.id===line.id||queue.some(q=>q.id===line.id))return false;
 seen.add(line.id);
 // Keep tactical instructions timely instead of building a long backlog.
 if(queue.length>=8)queue.splice(0,queue.length-7);
 queue.push(line);return true;
}

export function isBossEncounterLine(line:CommsMessage,kind:BossKind):boolean{
 const ids:Record<BossKind,string[]>={vulture:['c2_1','c2_2'],rhino:['c3_1','c3_2'],venom:['c5_1','c5_2'],hulk:['c6_gamma'],doom:['c6_1','c6_2'],shocker:[],lizard:[],darkseid:[],abomination:['c8_1','c8_2']};
 return ids[kind].includes(line.id);
}
/** Long lines need enough subtitle and playback time; do not cut off the last sentence. */
export function radioLineDuration(text:string,minimum=3.2):number{
 return Math.max(minimum,Math.min(14,text.trim().split(/\s+/).length/2.7+1));
}

export const EPILOGUE_LINES:CommsMessage[]=[
 {id:'ending_yuri',speaker:'CAPT. YURI WATANABE',role:'NYPD · EMERGENCY RESPONSE',portrait:'captain',text:'The control network is down. Banner is safe, and the emergency crews have the streets. You did it.',duration:8},
 {id:'ending_peter',speaker:'SPIDER-MAN',role:'PETER PARKER',portrait:'hero',text:'Manhattan gets to breathe again. Tomorrow, we start rebuilding.',duration:5}
];
export const EPILOGUE_DURATION=EPILOGUE_LINES.reduce((n,l)=>n+l.duration,0)+1;
export function epilogueLineAt(time:number):CommsMessage|null{
 let t=time;
 for(const line of EPILOGUE_LINES){if(t<line.duration)return line;t-=line.duration;}
 return null;
}
