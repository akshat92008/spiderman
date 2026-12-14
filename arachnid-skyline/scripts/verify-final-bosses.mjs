import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.GAME_URL||'http://127.0.0.1:3100',dir='asset-verification/final-bosses';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const results=[],errors=[];
page.on('pageerror',e=>errors.push(String(e)));
try{
 for(const kind of ['hulk','doom','darkseid']){
  try{
   if(kind==='hulk'){
    await page.goto(base+'/?map=manhattan&autostart=1&chapter=6&skipintro=1',{waitUntil:'domcontentloaded',timeout:60000});
   }else{
    await page.evaluate(kind=>{const key='arachnid_skyline_save_v1';const saved=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({...saved,campaignCheckpoint:kind==='doom'?{chapter:6,index:5,encounter:'doom'}:{chapter:7,index:5}}));},kind);
    await page.goto(base+'/?map=manhattan&autostart=1&resume=1',{waitUntil:'domcontentloaded',timeout:60000});
   }
   await page.waitForFunction(kind=>{const d=document.documentElement.dataset;return d.nycBoss===kind&&d.nycBossModel==='ready'&&d[kind+'ModelState']==='ready'&&Number(d[kind+'ModelMeshes'])>0&&Number(d.nycRenderedFrames)>=5;},kind,{timeout:180000});
   const d=await page.evaluate(()=>({...document.documentElement.dataset}));
   const expected=kind==='hulk'?2.68:kind==='doom'?2.38:2.6;
   if(Math.abs(Number(d[kind+'ModelHeight'])-expected)>.15)throw Error(kind+' wrong model scale');
   if(kind==='doom'&&d.doomTextures!=='5/5')throw Error('Doom textures decoded '+d.doomTextures);
   if(kind==='hulk'&&d.nycHero!=='hulkbuster')throw Error('Wrong playable hero for Hulk');
   await page.waitForFunction(()=>{const d=document.documentElement.dataset;return Boolean(d.bossAnimation&&d.bossAnimation!=='none');},undefined,{timeout:60000});
   await page.screenshot({path:dir+'/'+kind+'-gameplay.png',timeout:60000});
   results.push({kind,meshes:Number(d[kind+'ModelMeshes']),height:Number(d[kind+'ModelHeight']),textures:kind==='doom'?d.doomTextures:d.hulkSource,animation:await page.locator('html').getAttribute('data-boss-animation')});
  }catch(error){errors.push(kind+': '+String(error));const d=await page.evaluate(()=>({...document.documentElement.dataset})).catch(()=>null);await writeFile(dir+'/'+kind+'-failure.json',JSON.stringify(d,null,2));await page.screenshot({path:dir+'/'+kind+'-failure.png',timeout:30000}).catch(()=>{});}
 }
}finally{await writeFile(dir+'/report.json',JSON.stringify({results,errors},null,2));await browser.close();}
console.log(JSON.stringify({results,errors},null,2));
if(results.length!==3||errors.length)throw Error('Final boss runtime verification failed; see screenshots and diagnostics.');
