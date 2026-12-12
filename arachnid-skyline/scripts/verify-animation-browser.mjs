import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';
const base=process.env.GAME_URL??'http://127.0.0.1:3100';
const out='asset-verification/animation';await mkdir(out,{recursive:true});
let online=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/asset-lab/heavy-heroes')).ok){online=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
if(!online)throw Error('Game server did not start');
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const report={nativeHulk:null,spiderSamples:[],issues:[],notes:['Automated screenshot and state capture is not a human visual acceptance gate.','Imported local-only fan clips cannot be exercised until installed.']};
page.on('pageerror',e=>report.issues.push('PAGE '+String(e)));
page.on('console',m=>{if(m.type()==='error'||/No target node found|PropertyBinding:|NaN/.test(m.text()))report.issues.push(m.text());});
const snapshot=()=>page.evaluate(()=>({...document.documentElement.dataset}));
try{
 await page.goto(base+'/asset-lab/heavy-heroes',{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>document.documentElement.dataset.heavyHeroLab==='ready'&&document.documentElement.dataset.hulkSource==='brand-new-day',null,{timeout:120000});
 const choices=await page.getByTestId('heavy-clip').locator('option').evaluateAll(opts=>opts.map(x=>({label:x.textContent,value:x.value})));
 if(choices.length<19)throw Error('Expected 19 native Hulk motions, got '+choices.length);
 report.nativeHulk={clips:choices,source:(await snapshot()).hulkSource};
 for(const suffix of ['idle','walk','dash','atk01','atk02','skill01','skill02','skill03','skill04','skill05','skill07-02','hit','die']){
   const match=choices.find(c=>c.value.endsWith('@'+suffix));if(!match)continue;
   await page.getByTestId('heavy-clip').selectOption(match.value);
   await page.waitForTimeout(650);await page.screenshot({path:out+'/hulk-'+suffix+'.png',timeout:60000});
 }
 await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing',{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForSelector('[data-testid="game-canvas"]',{timeout:90000});
 await page.waitForFunction(()=>{const d=document.documentElement.dataset;return Number(d.nycRenderedFrames)>5&&d.heroAnimationClips?.split(',').includes('stand');},null,{timeout:180000});
 async function capture(name,keys,ms=650){
   for(const key of keys)await page.keyboard.down(key);
   try{for(let i=0;i<3;i++){await page.waitForTimeout(ms/3);const d=await snapshot();report.spiderSamples.push({name,state:d.heroMotionState,clip:d.heroAnimation,feet:d.heroFootLocks,hand:d.heroSwingHand,position:d.nycPosition});}await page.screenshot({path:out+'/spider-'+name+'.png',timeout:60000});}
   finally{for(const key of [...keys].reverse())await page.keyboard.up(key);}
 }
 await capture('idle',[]);
 await capture('run',['KeyW'],1200);
 await capture('sprint',['KeyW','ShiftLeft'],1100);
 await capture('jump',['Space'],500);
 await capture('swing-attempt',['KeyW','KeyC'],1400);
 if(!report.spiderSamples.some(s=>s.clip))throw Error('No actual hero animation playback observed');
 console.log('ANIMATION BROWSER REPORT',JSON.stringify(report));
}finally{
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));await browser.close();
}
