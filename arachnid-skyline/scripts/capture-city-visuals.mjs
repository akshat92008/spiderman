import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const dir='asset-verification/city-visuals';
const base=process.env.GAME_URL||'http://127.0.0.1:3100';
await mkdir(dir,{recursive:true});
let online=false;
for(let n=0;n<60;n++){try{if((await fetch(base)).ok){online=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
if(!online)throw Error('City capture: game server did not start');
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});
const samples=[],errors=[];
page.on('pageerror',err=>errors.push(String(err)));
page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
async function capture(name,weather,landmark='',roof=false){
  await page.goto(base+'/?skipstudio=1',{waitUntil:'domcontentloaded',timeout:60000});
  await page.evaluate(mode=>{const k='arachnid_skyline_save_v1';let save={};try{save=JSON.parse(localStorage.getItem(k)||'{}')||{};}catch{}localStorage.setItem(k,JSON.stringify({...save,weatherMode:mode}));},weather);
  await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing'+(landmark?'&landmark='+landmark:'')+(roof?'&view=roof':''),{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForSelector('[data-testid="game-canvas"]',{timeout:90000});
  await page.waitForFunction(()=>{const d=document.documentElement.dataset;return d.assetCity==='ready'&&Number(d.nycRenderedFrames)>=5&&Number(d.manhattanBuildings)>100&&Number(d.nycCameraClearance)>.65;},undefined,{timeout:180000});
  await page.waitForFunction(()=>{const raw=document.documentElement.dataset.nycVisualDetail;if(!raw)return false;const d=JSON.parse(raw);return d.facadeParts>0&&d.lamps>0&&d.leafClusters>0&&d.sidewalkMeters>0;},undefined,{timeout:120000});
  await page.waitForFunction(mode=>document.documentElement.dataset.nycWeather===mode&&document.documentElement.dataset.nycWeatherSettled==='true',weather,{timeout:90000});
  if(roof)await page.waitForFunction(()=>Boolean(document.documentElement.dataset.nycRoofView)&&Number(document.documentElement.dataset.nycPlayerClearance)>20,undefined,{timeout:30000});
  // Capture actual WebGL frames, never concept art or menu artwork.
  await page.screenshot({path:dir+'/'+name+'.png',timeout:60000});
  samples.push({name,weather,diagnostics:await page.evaluate(()=>({...document.documentElement.dataset}))});
}
let failed=false;
try{
  for(const [name,weather,landmark,roof] of [['01-sunset-street','sunset',''],['02-night-street','night',''],['03-rain-street','rain',''],['04-empire-district','sunset','empire'],['05-midtown-rooftop','sunset','',true]]){
    try{await capture(name,weather,landmark,roof);}catch(err){failed=true;errors.push(name+': '+String(err));await page.screenshot({path:dir+'/'+name+'-failure.png',timeout:30000}).catch(()=>{});}
  }
}finally{await writeFile(dir+'/capture-report.json',JSON.stringify({renderer:'headless Chromium SwiftShader',samples,errors},null,2));await browser.close();}
if(failed)throw Error('One or more city captures failed; inspect capture-report.json');
