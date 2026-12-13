import {chromium} from 'playwright';
const base=process.env.GAME_URL||'http://127.0.0.1:3100';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try {
  for(const [label,path] of [['title','/?skipstudio=1'],['free roam','/?autostart=1&mode=freeswing'],['legacy','/?map=legacy&autostart=1&chapter=1']]){
    const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:1});
    const errors=[];
    let rejectCrash;
    const crash=new Promise((_,reject)=>{rejectCrash=reject;});
    page.on('pageerror',error=>{errors.push(String(error));rejectCrash(error);});
    try {
      await Promise.race([crash,(async()=>{
        await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});
        await page.getByTestId('game-canvas').waitFor({state:'visible',timeout:30000});
        if(label==='title')await page.getByRole('button',{name:/Free Swing/}).waitFor({state:'visible',timeout:30000});
        else await page.waitForFunction(()=>document.body.dataset.state==='playing',undefined,{timeout:30000});
        await page.waitForTimeout(1500);
      })()]);
      if(errors.length)throw Error(errors.join('\n'));
      console.log('STARTUP VERIFIED: '+label);
    }finally{await page.close();}
  }
}finally{await browser.close();}
