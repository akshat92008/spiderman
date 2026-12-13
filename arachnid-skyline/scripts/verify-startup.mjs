import {chromium} from 'playwright';
const base=process.env.GAME_URL||'http://127.0.0.1:3100';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try {
  // Exercise the real first-launch flow, not just the diagnostic bypass.
  const normal=await browser.newPage({viewport:{width:960,height:540}});
  const startupErrors=[];normal.on('pageerror',error=>startupErrors.push(String(error)));
  try{
    await normal.goto(base+'/',{waitUntil:'domcontentloaded',timeout:30000});
    await normal.getByTestId('fan-disclaimer').waitFor({state:'visible',timeout:15000});
    if(await normal.getByTestId('game-canvas').count())throw Error('Game engine mounted before fan notice acceptance');
    await normal.getByTestId('fan-disclaimer-continue').click();
    await normal.getByTestId('studio-intro').waitFor({state:'visible',timeout:10000});
    if(await normal.getByTestId('studio-intro').locator('video').count())throw Error('Old branded logo video still mounted');
    await normal.getByTestId('original-fzed-logo').waitFor({state:'visible'});
    if(await normal.getByTestId('original-fzed-logo').getAttribute('alt')!=='FZED Studios')throw Error('Wrong studio branding');
    if(await normal.getByTestId('original-fzed-logo').getAttribute('src')!=='/images/fzed-studios-logo.svg')throw Error('Heavy animated logo asset reintroduced');
    if(await normal.getByTestId('studio-intro').getAttribute('data-intro-mode')!=='cinematic')throw Error('Wrong studio ident style');
    if(await normal.getByTestId('studio-intro').locator('img').count()!==1)throw Error('Studio ident must use one original logo');
    await normal.waitForFunction(()=>{const el=document.querySelector('[data-testid="original-fzed-logo"]');return el instanceof HTMLImageElement&&el.complete&&el.naturalWidth>0;},undefined,{timeout:4000});
    // Require actual continuous motion, not just opacity changes.
    await normal.waitForFunction(()=>{const el=document.querySelector('.studio-mark');return el&&Number(getComputedStyle(el).opacity)>.25;},undefined,{timeout:4000});
    const readMotion=()=>normal.locator('.studio-mark').evaluate(el=>getComputedStyle(el).transform);
    const firstMotion=await readMotion();
    await normal.waitForTimeout(220);
    if(await readMotion()===firstMotion)throw Error('Studio camera reveal is static');
    await normal.waitForFunction(()=>{const el=document.querySelector('[data-testid="studio-light-sweep"]');return el&&Number(getComputedStyle(el).opacity)>.4;},undefined,{timeout:3500});
    if(await normal.getByTestId('game-canvas').count())throw Error('Game engine mounted during studio animation');
    await normal.getByRole('button',{name:'Skip intro'}).click();
    await normal.getByTestId('title-credits').waitFor({state:'visible',timeout:30000});
    await normal.waitForFunction(()=>document.querySelector('[data-testid="title-music"]')?.getAttribute('aria-pressed')==='true',undefined,{timeout:15000});
    await normal.getByTestId('title-credits').click();
    await normal.getByTestId('game-credits').waitFor({state:'visible',timeout:10000});
    if(startupErrors.length)throw Error(startupErrors.join('\n'));
    console.log('STARTUP VERIFIED: fan notice, native logo animation, title music and credits');
  }finally{await normal.close();}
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
        if(label==='legacy'){
          await page.getByTestId('open-city-map').click({timeout:15000});
          await page.getByTestId('city-map').waitFor({state:'visible'});
          await page.getByRole('button',{name:/Starting district/}).click();
          await page.getByRole('status').filter({hasText:'Waypoint set'}).waitFor({state:'visible'});
          await page.getByRole('button',{name:'Resume [Esc]',exact:true}).click();
          await page.getByTestId('navigation-guidance').filter({hasText:'Starting district'}).waitFor({state:'visible'});
          await page.keyboard.press('KeyN');
          await page.getByTestId('city-map').waitFor({state:'visible'});
          await page.getByRole('button',{name:'Track mission / clear custom pin'}).click();
          await page.getByRole('button',{name:'Resume [Esc]',exact:true}).click();
          console.log('CITY NAVIGATION VERIFIED: map, waypoint, guidance, shortcut and clear');
        }
      })()]);
      if(errors.length)throw Error(errors.join('\n'));
      console.log('STARTUP VERIFIED: '+label);
    }finally{await page.close();}
  }
}finally{await browser.close();}
