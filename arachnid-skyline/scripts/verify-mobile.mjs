import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.GAME_URL||'http://127.0.0.1:3100',dir='asset-verification/mobile';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
try{
 await page.goto(base+'/?map=legacy&autostart=1&touch=1&quality=low',{waitUntil:'domcontentloaded',timeout:60000});
 await page.getByTestId('mobile-controls').waitFor({timeout:180000});
 const client=await page.context().newCDPSession(page);
 const move=await page.getByTestId('touch-move').boundingBox(),swing=await page.getByTestId('touch-swing').boundingBox();
 if(!move||!swing)throw Error('Touch controls lack usable bounds');
 const a={x:move.x+move.width*.5,y:move.y+move.height*.2,id:1},b={x:swing.x+swing.width*.5,y:swing.y+swing.height*.5,id:2};
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
 await page.waitForFunction(()=>{const d=JSON.parse(document.documentElement.dataset.touchInput||'{}');return d.moveZ>.3&&d.swing===true;},undefined,{timeout:30000});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForFunction(()=>{const d=JSON.parse(document.documentElement.dataset.touchInput||'{}');return d.moveZ===0&&d.swing===false;},undefined,{timeout:30000});
 await page.screenshot({path:dir+'/landscape-controls.png',timeout:60000});
 await page.getByRole('button',{name:'Pause Game'}).tap();
 await page.waitForFunction(()=>document.body.dataset.state==='paused',undefined,{timeout:30000});
 if(await page.getByTestId('mobile-controls').count())throw Error('Touch overlay remained active on pause');
 await page.screenshot({path:dir+'/pause.png',timeout:60000});
 if(errors.length)throw Error(errors.join('\n'));
 console.log('MOBILE TOUCH INPUT VERIFIED');
}finally{await writeFile(dir+'/report.json',JSON.stringify({errors,profile:await page.locator('html').getAttribute('data-mobile-profile').catch(()=>null)},null,2));await browser.close();}
