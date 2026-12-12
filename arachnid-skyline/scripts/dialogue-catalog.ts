import {readFile,writeFile,stat} from 'node:fs/promises';
import {STORY_COMMS} from '../lib/game/gadgetsAndStory';
import {CAMPAIGN_OPERATIONS,operationCompletion,operationContact,operationHeroReply} from '../lib/game/campaignOperations';
import {bossPhaseLine,chapterBridgeLine,EPILOGUE_LINES,radioLineDuration} from '../lib/game/storyRadio';
import {BOSS_INTRO_SPECS} from '../lib/engine/cinematicCutscene';
import {NARRATIVE_SIDE_MISSIONS,sideStoryLines} from '../lib/game/sideActivities';
import type {CommsMessage,BossKind} from '../lib/game/types';
const lines=new Map<string,CommsMessage>();
function add(line:CommsMessage){
 const previous=lines.get(line.id);
 if(previous&&previous.text!==line.text)throw Error('Conflicting dialogue ID '+line.id);
 lines.set(line.id,line);
}
Object.values(STORY_COMMS).flat().forEach(add);EPILOGUE_LINES.forEach(add);
for(const a of NARRATIVE_SIDE_MISSIONS){sideStoryLines(a,'brief').forEach(add);sideStoryLines(a,'complete').forEach(add);}
for(const chapter of [1,2,3,4,5,6] as const){
 add(chapterBridgeLine(chapter));add(operationHeroReply(chapter));
 for(const [i,op] of CAMPAIGN_OPERATIONS[chapter].entries()){
  const make=(suffix:string,text:string)=>add({id:'operation_'+chapter+'_'+i+'_'+suffix,...operationContact(chapter),text,duration:radioLineDuration(text)});
  make('brief',op.brief);make('complete',operationCompletion(chapter,i));
  if(op.kind==='rescue')make('escort','The area is clear. Stay beside the witness and walk them to the evacuation marker.');
 }
 add({id:'operation_'+chapter+'_4_handoff',...operationContact(chapter),text:'The target is confirmed. Proceed to the main encounter.',duration:5});
}
for(const kind of Object.keys(BOSS_INTRO_SPECS) as BossKind[]){
 const spec=BOSS_INTRO_SPECS[kind];
 add({id:'intro_'+kind,speaker:spec.title,role:spec.alias,portrait:kind,text:spec.quote,duration:radioLineDuration(spec.quote)});
 add(bossPhaseLine(kind,2));
 if(kind==='venom'||kind==='doom'||kind==='lizard')add(bossPhaseLine(kind,3));
}
const manifest=JSON.parse(await readFile(new URL('../public/audio/dialogue/manifest.json',import.meta.url),'utf8')) as Record<string,string>;
let covered=0;
const catalog=[];
for(const line of lines.values()){
 const path=manifest[line.id];let valid=false;
 if(path&&/^\/audio\/dialogue\/[a-zA-Z0-9_-]+\.(mp3|ogg|wav)$/.test(path)){
  try{valid=(await stat(new URL('../public'+path,import.meta.url))).size>=512;}catch{}
 }
 if(valid)covered++;
 catalog.push({...line,path:'/audio/dialogue/'+line.id+'.mp3',recorded:valid});
}
const missing=catalog.filter(l=>!l.recorded);
const report={total:catalog.length,covered,missing:missing.length,missingCharacters:missing.reduce((n,l)=>n+l.text.length,0),lines:catalog};
if(process.argv.includes('--export'))await writeFile(new URL('../dialogue-recording-catalog.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({total:report.total,covered,missing:report.missing,missingCharacters:report.missingCharacters}));
if(process.argv.includes('--require-all')&&missing.length)throw Error('Recorded dialogue coverage incomplete: '+missing.map(l=>l.id).join(', '));
