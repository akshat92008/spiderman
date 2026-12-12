import { chromium } from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.GAME_URL||'http://127.0.0.1:3100',dir='asset-verification/interiors';
await mkdir(dir,{recursive:true});
let online=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){online=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}if(!online)throw Error('Server not available');
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});const report=[],errors=[];
page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
 for(const kind of ['warehouse','laboratory','sewer','hideout']){
  try{
   await page.goto(base+'/?autostart=1&mode=freeswing&interior='+kind,{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(k=>{const d=document.documentElement.dataset;return d.interiorReady===k&&d.assetHero==='ready'&&Number(d.nycRenderedFrames)>=5&&Number(d.interiorCollisionBlocks)>4;},kind,{timeout:90000});
   const before=await page.evaluate(()=>JSON.parse(document.documentElement.dataset.nycPosition));
   await page.keyboard.down('w');try{await page.waitForFunction(p=>{const q=JSON.parse(document.documentElement.dataset.nycPosition||'null');return q&&Math.hypot(q.x-p.x,q.z-p.z)>2;},before,{timeout:20000});}finally{await page.keyboard.up('w');}
   const after=await page.evaluate(()=>JSON.parse(document.documentElement.dataset.nycPosition));if(Math.abs(after.x)>=18||Math.abs(after.z)>=30)throw Error('Player left interior bounds');
   await page.screenshot({path:dir+'/'+kind+'.png',timeout:60000});report.push({kind,before,after,diagnostics:await page.evaluate(()=>({...document.documentElement.dataset}))});
   await writeFile(dir+'/report.json',JSON.stringify({report,errors},null,2));
  }catch(e){errors.push(kind+': '+String(e));await page.screenshot({path:dir+'/'+kind+'-failure.png',timeout:30000}).catch(()=>{});}
 }
}finally{await writeFile(dir+'/report.json',JSON.stringify({report,errors},null,2));await browser.close();}
if(report.length!==4||errors.length)throw Error('Interior capture or movement gate failed; inspect report.json');
