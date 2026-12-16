import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';
const base=process.env.GAME_URL??'http://127.0.0.1:3100';
const out='asset-verification/animation';await mkdir(out,{recursive:true});
let online=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/asset-lab/heavy-heroes')).ok){online=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
if(!online)throw Error('Game server did not start');
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:800,height:450},deviceScaleFactor:1});
const report={nativeHulk:null,spiderSamples:[],issues:[],notes:['Automated screenshot and state capture is not a human visual acceptance gate.','Imported local-only fan clips cannot be exercised until installed.']};
page.on('pageerror',e=>report.issues.push('PAGE '+String(e)));
page.on('console',m=>{if(m.type()==='error'||/No target node found|PropertyBinding:|NaN/.test(m.text()))report.issues.push(m.text());});
const snapshot=()=>page.evaluate(()=>({...document.documentElement.dataset}));
try{
 await page.goto(base+'/asset-lab/heavy-heroes',{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>document.documentElement.dataset.heavyHeroLab==='ready'&&['marvel-rivals','brand-new-day'].includes(document.documentElement.dataset.hulkSource||''),null,{timeout:120000});
 const choices=await page.getByTestId('heavy-clip').locator('option').evaluateAll(opts=>opts.map(x=>({label:x.textContent,value:x.value})));
 if(choices.length<11)throw Error('Expected native Hulk motions, got '+choices.length);
 report.nativeHulk={clips:choices,source:(await snapshot()).hulkSource};
 for(const suffix of ['idle','walk','dash','atk01','atk02','skill01','skill02','skill03','skill04','skill05','skill07-02','hit','die']){
   const match=choices.find(c=>c.value.endsWith('@'+suffix));if(!match)continue;
   await page.getByTestId('heavy-clip').selectOption(match.value);
   await page.waitForTimeout(650);await page.screenshot({path:out+'/hulk-'+suffix+'.png',timeout:60000});
 }
 await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing',{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForSelector('[data-testid="game-canvas"]',{timeout:90000});
 await page.waitForFunction(()=>{const d=document.documentElement.dataset;return Number(d.nycRenderedFrames)>5&&d.heroAnimationClips?.split(',').includes('stand');},null,{timeout:180000});
 // Advance on actual rendered frames, not wall-clock sleeps: software WebGL can
 // render only one frame over several seconds. A screenshot alone is not proof
 // that the requested action happened.
 const observed=new Set();
 async function capture(name,keys,wanted,frames=8){
   for(const key of keys)await page.keyboard.down(key);
   let reached=false;
   try{
     for(let i=0;i<frames;i++){
       const before=Number((await snapshot()).nycRenderedFrames??0);
       await page.waitForFunction(n=>Number(document.documentElement.dataset.nycRenderedFrames)>n,before,{timeout:45000});
       const d=await snapshot();
       report.spiderSamples.push({name,state:d.heroMotionState,clip:d.heroAnimation,feet:d.heroFootLocks,chains:d.heroGroundChains,hand:d.heroSwingHand,rate:d.heroAnimationRate,blend:d.heroAnimationBlend,weights:d.heroAnimationWeights,position:d.nycPosition});
       if(d.heroMotionState)observed.add(d.heroMotionState);
       if(wanted.includes(d.heroMotionState)){reached=true;if(!['run','sprint'].includes(name)||Number(d.heroFootLocks)>0)break;}
     }
     await page.screenshot({path:out+'/spider-'+name+'.png',timeout:60000});
   }catch(e){report.issues.push(name+': '+String(e));}
   finally{for(const key of [...keys].reverse())await page.keyboard.up(key);}
   return reached;
 }
 const idle=await capture('idle',[],['idle'],3);
 // Combat must be exercised too; a traversal-only pass cannot detect twisted
 // or stale attack playback. Record the actual action and capture its pose.
 const combatSamples=[];
 for(let strike=0;strike<4;strike++){
   await page.keyboard.press('KeyJ');
   for(let i=0;i<12;i++){
     const before=Number((await snapshot()).nycRenderedFrames??0);
     await page.waitForFunction(n=>Number(document.documentElement.dataset.nycRenderedFrames)>n,before,{timeout:45000});
     const d=await snapshot();
     if(/^melee_|^uppercut$|^air_attack$|^web_zip$/.test(d.heroMotionState??'')){
       combatSamples.push({state:d.heroMotionState,clip:d.heroAnimation,blend:d.heroAnimationBlend,weights:d.heroAnimationWeights});
       await page.screenshot({path:out+'/spider-combat-'+strike+'.png',timeout:60000});
       break;
     }
   }
 }
 report.combatSamples=combatSamples;
 if(!combatSamples.length)report.issues.push('No attack state observed in combat capture');

 const run=await capture('run',['KeyW'],['run','sprint'],16);
 const sprint=await capture('sprint',['KeyW','ShiftLeft'],['sprint'],18);
 // Let sprint momentum settle back to grounded idle so the standing groundJumpFull clip triggers cleanly.
 await page.waitForFunction(()=>['idle','walk'].includes(document.documentElement.dataset.heroMotionState||''),null,{timeout:30000}).catch(()=>{});
 // A full jump must actually exercise the supplied multi-keyframe clip
 // from ascent through descent and recovery. The former one-frame jump
 // test passed even when the controller selected effectively static poses.
 await page.waitForFunction(()=>document.documentElement.dataset.fullGroundJump==='ready'&&document.documentElement.dataset.heroAnimationClips?.split(',').includes('groundJumpFull'),null,{timeout:120000});
 const fullJump=[];
 await page.keyboard.down('Space');
 try{
   for(let i=0;i<100;i++){
     const before=Number((await snapshot()).nycRenderedFrames??0);
     await page.waitForFunction(n=>Number(document.documentElement.dataset.nycRenderedFrames)>n,before,{timeout:45000});
     const d=await snapshot();
     if(d.heroAnimation==='groundJumpFull'){
       const sample={state:d.heroMotionState,clip:d.heroAnimation,time:Number(d.heroGroundJumpTime)};
       const last=fullJump.at(-1);
       fullJump.push(sample);
       if(!last||last.state!==sample.state)await page.screenshot({path:out+'/full-jump-'+sample.state+'.png',timeout:60000});
     }else if(fullJump.some(s=>s.state==='fall')&&['idle','walk','run','sprint'].includes(d.heroMotionState))break;
   }
 }finally{await page.keyboard.up('Space');}
 report.fullJump=fullJump;
 const phases=new Set(fullJump.map(s=>s.state));
 if(!phases.has('jump')||!phases.has('fall')||!phases.has('land_hard')||fullJump.some((s,i)=>!Number.isFinite(s.time)||(i>0&&s.time+.001<fullJump[i-1].time)))throw Error('Full grounded jump acceptance incomplete: '+JSON.stringify(fullJump));
 const jump=await capture('jump',['Space'],['jump','double_jump'],10);
 const swing=await capture('swing',['KeyW','KeyC'],['swing_left','swing_right'],20);
 const release=swing?await capture('release',[],['swing_release','fall','jump'],10):false;
 report.gates={idle,run,sprint,jump,swing,release,footContact:report.spiderSamples.some(s=>Number(s.feet)>0),observed:[...observed]};
 console.log('ANIMATION BROWSER REPORT',JSON.stringify(report));
 if(!idle||!run||!jump||!swing||!release||!report.gates.footContact)throw Error('Traversal acceptance incomplete: '+JSON.stringify(report.gates));
}finally{
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));await browser.close();
}
