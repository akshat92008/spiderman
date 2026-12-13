import {chromium} from 'playwright';
import {mkdir,readFile,writeFile,rm,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
const temp=await mkdtemp(join(tmpdir(),'skyline-vfx-'));
const build=await Bun.build({entrypoints:['scripts/vfx-artwork-preview.ts'],outdir:temp,naming:'preview.js',target:'browser',minify:true});
if(!build.success)throw Error(build.logs.join('\n'));
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<html><body style="margin:0;background:#182028;color:#e6edf4;font-family:system-ui"><h2 id="caption" style="margin:16px">Combat artwork QA</h2><script src="/preview.js"></script></body></html>');return;}
  if(path==='/favicon.ico'){res.writeHead(204);res.end();return;}
  if(path==='/preview.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile(join(temp,'preview.js')));return;}
  if(/^\/vfx\/kenney\/[a-z_0-9]+\.png$/.test(path)){res.setHeader('Content-Type','image/png');res.end(await readFile('public'+path));return;}
  if(/^\/vfx\/generated\/[a-z_0-9]+\.webp$/.test(path)){res.setHeader('Content-Type','image/webp');res.end(await readFile('public'+path));return;}
  res.writeHead(404);res.end();
 }catch{res.writeHead(500);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const port=server.address().port,browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 await mkdir('asset-verification',{recursive:true});
 const page=await browser.newPage({viewport:{width:960,height:660},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://127.0.0.1:'+port,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.documentElement.dataset.vfxArtwork==='ready',undefined,{timeout:30000});
 const artworkStatus=await page.evaluate(()=>({...document.documentElement.dataset}));
 if(artworkStatus.vfxArtworkFrames!=='35'||artworkStatus.vfxArtworkGenerated!=='3'||artworkStatus.vfxArtworkFallbacks)throw Error('Missing source artwork: '+JSON.stringify(artworkStatus));
 const cases=[
 ['spiderman','melee_hit','Spider-Man · melee impact'],['hulkbuster','repulsor_blast','Hulkbuster · repulsor'],
 ['vulture','boss_beam','Vulture · feather barrage'],['rhino','boss_slam','Rhino · seismic impact'],
 ['venom','boss_claw','Venom · symbiote slash'],['hulk','hulk_clap','Hulk · gamma thunderclap'],
 ['doom','doom_blast','Doom · arcane blast'],['spiderman','electric_arc','Spider-Man · electric web'],
 ['spiderman','web_bomb_detonate','Spider-Man · web bomb'],['spiderman','web_shot','Spider-Man · web projectile flash'],['spiderman','finisher','Spider-Man · finisher']
 ];
 const report=[];
 for(const [source,type,label] of cases){
  await page.evaluate(({source,type,label})=>{document.getElementById('caption').textContent=label;window.vfxPreview.emit({source,type,position:{x:0,y:0,z:0},direction:{x:0,y:0,z:-1},radius:5});},{source,type,label});
  const a=await page.evaluate(()=>window.vfxPreview.advance(.09));
  await page.screenshot({path:'asset-verification/vfx-'+source+'-'+type+'-a.png'});
  const b=await page.evaluate(()=>window.vfxPreview.advance(.10));
  await page.screenshot({path:'asset-verification/vfx-'+source+'-'+type+'-b.png'});
  if(Math.max(a.changed,b.changed)<40||b.moved<15)throw Error(label+' did not show visible animated artwork: '+JSON.stringify({a,b}));
  report.push({source,type,a,b});
 }
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile('asset-verification/vfx-artwork-diagnostics.json',JSON.stringify(report,null,2));
 console.log('AUTHORED COMBAT VFX PIXEL AND ANIMATION VERIFIED',JSON.stringify(report));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
