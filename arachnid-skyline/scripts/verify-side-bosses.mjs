import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.GAME_URL||'http://127.0.0.1:3100',dir='asset-verification/side-bosses';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const report=[],errors=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('response',r=>{if(r.url().includes('/models/')&&r.status()>=400)errors.push('HTTP '+r.status()+' '+r.url());});
try{
 for(const kind of ['shocker','lizard']){
  try{
   await page.goto(base+'/asset-lab/bosses?boss='+kind,{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(()=>['ready','error'].includes(document.documentElement.dataset.bossLab),undefined,{timeout:180000});
   const status=await page.evaluate(()=>({...document.documentElement.dataset}));
   if(status.bossLab!=='ready')throw Error('Asset failed: '+await page.getByTestId('boss-lab-status').innerText());
   await page.waitForFunction(()=>Number(document.documentElement.dataset.bossLabFrames)>=10,undefined,{timeout:60000});
   const clips=JSON.parse(status.bossLabClips||'[]');
   if(Number(status.bossLabMeshes)<1||Number(status.bossLabPbr)<1)throw Error('Original textured geometry did not render');
   if(kind==='shocker'&&(Number(status.bossLabSkinned)<1||!clips.includes('idle')||!clips.includes('aim')))throw Error('Shocker animation rig not mounted');
   await page.screenshot({path:dir+'/'+kind+'-original.png',timeout:60000});
   const attack=clips.find(c=>['burst','volley','claw','aim'].includes(c));
   if(attack){await page.getByTestId('boss-clip-'+attack).click();await page.waitForFunction(name=>document.documentElement.dataset.bossLabActiveClip===name,attack);await page.waitForTimeout(350);await page.screenshot({path:dir+'/'+kind+'-attack.png',timeout:60000});}
   report.push({kind,visibleMeshes:Number(status.bossLabMeshes),pbrSurfaces:Number(status.bossLabPbr),skinnedMeshes:Number(status.bossLabSkinned),clips,animationGate:kind==='lizard'&&(!clips.includes('idle')||!clips.includes('claw'))?'incomplete':'ready'});
  }catch(e){errors.push(kind+': '+String(e));await page.screenshot({path:dir+'/'+kind+'-failure.png',timeout:30000}).catch(()=>{});}
 }
}finally{await writeFile(dir+'/report.json',JSON.stringify({report,errors},null,2));await browser.close();}
console.log(JSON.stringify({report,errors},null,2));
if(report.length!==2||errors.length)throw Error('Original side-boss asset gate failed; see report and screenshots');
if(report.some(r=>r.animationGate==='incomplete'))console.warn('Lizard original geometry is verified, but the animation production gate is still open.');
