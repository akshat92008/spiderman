import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const base = process.env.GAME_URL || 'http://127.0.0.1:3100';
await mkdir('asset-verification', { recursive: true });
let online = false;
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(base)).ok) { online = true; break; } } catch {}
  await new Promise(r => setTimeout(r, 1000));
}
if (!online) throw new Error('Game server did not start');
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const diagnostics = [];
page.on('console', message => {
  const text = message.text();
  if (text.includes('[skyline asset]') || message.type() === 'error' || (message.type() === 'warning' && /FBX|GLB|asset|skeleton|Draco/i.test(text))) {
    diagnostics.push(message.type() + ': ' + text); console.log(diagnostics.at(-1));
  }
});
page.on('pageerror', error => { diagnostics.push('PAGE ERROR: ' + error); console.log(diagnostics.at(-1)); });
page.on('response', response => { if (response.url().includes('/models/') && response.status() >= 400) { diagnostics.push('ASSET HTTP ' + response.status() + ': ' + response.url()); console.log(diagnostics.at(-1)); } });
let state;
let media;
let latestCityDiagnostics;
const performanceSamples=[];
async function waitForHealthyNYCFrame(){
  try{
    await page.waitForFunction(()=>{const d=document.documentElement.dataset;return Number(d.nycRenderedFrames)>=5&&Number(d.nycCameraClearance)>=.7&&Number(d.nycPlayerClearance)>=-.08&&Number(d.nycPlayerClearance)<500;},undefined,{timeout:120000});
  }catch(error){
    const frame=await page.evaluate(()=>({...document.documentElement.dataset}));
    console.error('UNHEALTHY NYC FRAME',JSON.stringify(frame));
    await page.screenshot({path:'asset-verification/nyc-frame-failure.png',timeout:60000}).catch(()=>{});
    throw error;
  }
  console.log('NYC CAMERA VERIFIED',await page.evaluate(()=>({cameraClearance:document.documentElement.dataset.nycCameraClearance,playerClearance:document.documentElement.dataset.nycPlayerClearance,frames:document.documentElement.dataset.nycRenderedFrames})));
}
try {
  await page.goto(base + '/?map=legacy&autostart=1&chapter=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-testid="game-canvas"]', { timeout: 90000 });
  await page.waitForFunction(() => ['city', 'hero', 'gangster', 'empire'].every(k => ['ready','error'].includes(document.documentElement.getAttribute('data-asset-' + k) || '')),undefined,{ timeout: 180000 }).catch(e => console.log('Asset wait:', String(e)));
  state = await page.evaluate(() => Object.fromEntries(['city', 'hero', 'gangster', 'empire', 'armed-enemy'].map(k => [k, { status: document.documentElement.getAttribute('data-asset-' + k), detail: document.documentElement.getAttribute('data-asset-' + k + '-detail') }])));
  await page.waitForFunction(() => document.documentElement.getAttribute('data-asset-warehouse') === 'ready',undefined,{ timeout: 90000 });
  await page.waitForFunction(() => ['tactical','quilted','brawler'].every(k=>['ready','error'].includes(document.documentElement.getAttribute('data-asset-'+k)||'')),undefined,{timeout:180000});
  await page.waitForFunction(()=>document.documentElement.dataset.vfxArtwork==='ready'&&document.documentElement.dataset.vfxArtworkGenerated==='3',undefined,{timeout:90000});
  const variants=await page.evaluate(()=>Object.fromEntries(['tactical','quilted','brawler'].map(k=>[k,{status:document.documentElement.getAttribute('data-asset-'+k),mounted:document.documentElement.getAttribute('data-asset-'+k+'-mounted')}])));
  console.log('NEW ENEMY VARIANTS',JSON.stringify(variants));
  if(Object.values(variants).some(v=>v.status!=='ready'||v.mounted!=='true'))throw new Error('New enemy mesh/animation transfer not verified');
  if (await page.locator('html').getAttribute('data-asset-warehouse-count') !== '7') throw new Error('Warehouse dressing failed to mount');
  await page.waitForFunction(()=>Number(document.documentElement.dataset.missionCivilianModels)>0,undefined,{timeout:120000});
  await page.screenshot({ path: 'asset-verification/gameplay.png', timeout: 60000 });
  console.log('SUPPLIED MISSION CIVILIAN MESH MOUNTED');
  await page.waitForFunction(()=>document.documentElement.getAttribute('data-asset-armed-enemy')==='ready',undefined,{timeout:90000});
  state=await page.evaluate(()=>Object.fromEntries(['city','hero','gangster','empire','armed-enemy'].map(k=>[k,{status:document.documentElement.getAttribute('data-asset-'+k),detail:document.documentElement.getAttribute('data-asset-'+k+'-detail')}])));
  console.log('ACTUAL ASSET STATUS', JSON.stringify(state));
  if (state.city.status !== 'ready' || !/(original|optimized)/i.test(state.city.detail || '') || state.hero.status !== 'ready' || !state.hero.detail?.includes('advanced_scarlet · original Stark FBX rig') || state.gangster.status !== 'ready' || state['armed-enemy'].status !== 'ready') throw new Error('Required original city, original Stark hero or armed enemy failed to mount');
  if (state.empire.status !== 'ready') throw new Error('Original Empire State Building failed to mount; inspect the LFS retrieval log');
  // Exercise the real wardrobe and require each selected source mesh to mount.
  // A successful texture fetch alone does not prove that a suit rendered.
  await page.keyboard.press('KeyU');
  await page.waitForSelector('[data-testid="equip-suit-advanced_scarlet"]', { timeout: 30000 });
  for (const removed of ['meshy_classic','meshy_variant_1','meshy_variant_2']) {
    if (await page.getByTestId('equip-suit-' + removed).count()) throw new Error('Removed suit is still selectable: ' + removed);
  }
  const suits=['advanced_suit','stealth_noir','iron_arachnid','brand_new_day','official_spider','advanced_scarlet'];
  suits.splice(suits.length-1,0,'friendly_neighborhood','brand_new_day_mff','spider_man_mcu');
  const expected={advanced_suit:'UV/PBR skin transfer',stealth_noir:'UV/PBR skin transfer',iron_arachnid:'Infinity War Iron Spider',brand_new_day:'Dec13 brand-new-day',official_spider:'Dec13 spider-man-official',friendly_neighborhood:'Dec13 friendly-neighborhood-game',brand_new_day_mff:'Dec13 brand-new-day-mff',spider_man_mcu:'Dec13 spider-man-mcu',advanced_scarlet:'original Stark FBX rig'};
  for (const suit of suits) {
    await page.getByTestId('equip-suit-' + suit).click({ timeout: 30000 });
    await page.waitForFunction(({id,source}) => {
      const d=document.documentElement.dataset;
      return d.assetHero==='ready'&&d.heroMountedSuit===id&&d.heroMountedSource?.includes(source);
    }, {id:suit,source:expected[suit]}, { timeout: 120000 });
    const evidence=await page.evaluate(()=>({suit:document.documentElement.dataset.heroMountedSuit,source:document.documentElement.dataset.heroMountedSource,nativeClips:document.documentElement.dataset.heroMountedNativeClips?.split(',')??[]}));
    if(suit==='iron_arachnid'&&!['stand','walk','nativeWebShot','nativeWebPull','nativeComboA','nativeComboB','nativeComboC'].every(k=>evidence.nativeClips.includes(k)))throw Error('Native Iron Spider clip bindings missing: '+JSON.stringify(evidence));
    console.log('Verified suit mount:', JSON.stringify(evidence));
    await page.screenshot({ path: 'asset-verification/suit-' + suit + '.png', timeout: 60000 });
  }
  // Validate actual browser decoding, not just the presence of files or HTTP 200 responses.
  media = await page.evaluate(async () => {
    const sounds = ['ambience_nyc', 'music_manhattan', 'music_boss', 'music_doom', 'sfx_cutscene_sting', 'sfx_web_thwip', 'sfx_repulsor', 'sfx_hulk_smash', 'sfx_hulk_roar', 'sfx_hulk_clap', 'sfx_doom_blast', 'sfx_doom_shield'];
    const additionalSounds = ["/audio/music_menu.mp3","/audio/music_traversal.mp3","/audio/music_night_patrol.mp3","/audio/music_rain_exploration.mp3","/audio/music_sunset.mp3","/audio/music_dawn.mp3","/audio/music_street_combat.mp3","/audio/music_pursuit.mp3","/audio/music_rescue.mp3","/audio/music_stealth.mp3","/audio/music_colossus.mp3","/audio/music_symbiosis.mp3","/audio/music_sovereign.mp3","/audio/music_talon.mp3","/audio/music_shockwave.mp3","/audio/music_final_stand.mp3","/audio/music_manhattan_alt_1.mp3","/audio/music_manhattan_alt_2.mp3","/audio/music_manhattan_alt_3.mp3","/audio/music_doom_alt_1.mp3","/audio/music_doom_alt_2.mp3"];
    additionalSounds.push("/audio/vendor/kenney/punch_medium.ogg", "/audio/vendor/kenney/punch_heavy.ogg", "/audio/vendor/kenney/footstep_1.ogg", "/audio/vendor/kenney/footstep_2.ogg");
    const results = [];
    const ctx = new OfflineAudioContext(1, 44100, 44100);
    for (const path of [...sounds.map(name => '/audio/' + name + '.mp3'), ...additionalSounds]) {
      try {
        const response = await fetch(path);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const decoded = await ctx.decodeAudioData(await response.arrayBuffer());
        if (!(decoded.duration > 0 && decoded.numberOfChannels > 0)) throw new Error('Empty decoded audio');
        results.push({ path, ok: true, duration: decoded.duration, channels: decoded.numberOfChannels });
      } catch (error) { results.push({ path, ok: false, error: String(error) }); }
    }
    for (const suit of ['advanced_suit', 'iron_spider', 'symbiote_suit', 'hulkbuster']) {
      for (const channel of ['d', 'n', 'm', 'r']) {
        const path = suit === 'hulkbuster' ? '/models/hulkbuster/' + channel + '_original.png' : '/models/suits/' + suit + '_' + channel + '_original.png';
        try {
          const response = await fetch(path);
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const bitmap = await createImageBitmap(await response.blob());
          results.push({ path, ok: bitmap.width > 0 && bitmap.height > 0, width: bitmap.width, height: bitmap.height });
          bitmap.close();
        } catch (error) { results.push({ path, ok: false, error: String(error) }); }
      }
    }
    return results;
  });
  console.log('MEDIA DECODE STATUS', JSON.stringify(media));
  if (media.some(result => !result.ok)) throw new Error('Supplied audio or PBR texture failed browser decoding');
  await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForSelector('[data-testid="game-canvas"]',{timeout:90000});
  await page.waitForFunction(()=>document.documentElement.getAttribute('data-asset-city')==='ready' && Number(document.documentElement.dataset.manhattanBuildings)>100 && Number(document.documentElement.dataset.manhattanResident)>=9,undefined,{timeout:120000});
  await page.waitForFunction(()=>document.documentElement.dataset.manhattanCampaign==='explore',undefined,{timeout:120000});
  const coverage=await page.evaluate(()=>Number(document.documentElement.dataset.manhattanCoverage));
  if(process.env.REQUIRE_FULL_MANHATTAN==='1'&&coverage!==3237)throw new Error('Full map snapshot unavailable: '+coverage);
  if(await page.locator('html').getAttribute('data-manhattan-terrain')!=='ready')throw new Error('Source DEM not ready');
  console.log('NYC PREVIEW',await page.evaluate(()=>({coverage:document.documentElement.dataset.manhattanCoverage,buildings:document.documentElement.dataset.manhattanBuildings,resident:document.documentElement.dataset.manhattanResident})));
  await waitForHealthyNYCFrame();
  await page.waitForFunction(()=>{const n=Number(document.documentElement.dataset.nycPatrolAlerts);return n>0&&n<=3;},undefined,{timeout:60000});
  console.log('PHASE 3 DYNAMIC STREET ALERTS',await page.locator('html').getAttribute('data-nyc-patrol-alerts'));
  await page.waitForFunction(()=>document.documentElement.dataset.vfxArtwork==='ready'&&document.documentElement.dataset.vfxArtworkGenerated==='3',undefined,{timeout:90000});
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(()=>document.documentElement.dataset.vfxArtworkLastFrames?.includes('generated_web_bolt')||Number(document.documentElement.dataset.webProjectileVisuals)>0,undefined,{timeout:15000});
  await page.screenshot({path:'asset-verification/gameplay-generated-web.png',timeout:60000});
  console.log('LIVE GAMEPLAY GENERATED WEB VFX',await page.evaluate(()=>({frames:document.documentElement.dataset.vfxArtworkLastFrames,projectiles:document.documentElement.dataset.webProjectileVisuals})));
  await page.keyboard.press('Escape');
  await page.getByTestId('armory-tab-audio').click({timeout:60000});
  await page.getByTestId('audio-settings').waitFor({timeout:60000});
  const audioSlider=page.getByTestId('audio-music');
  await audioSlider.focus();await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('skyline-audio-settings-v1')||'{}').music===.05,undefined,{timeout:15000});
  const audioState=await page.evaluate(()=>JSON.parse(localStorage.getItem('skyline-audio-settings-v1')||'null'));
  if(audioState?.music!==.05||audioState.effects!==1)throw new Error('Independent saved audio settings failed');
  await page.getByRole('button',{name:'Reset audio defaults'}).click();
  await page.keyboard.press('Escape');
  console.log('SAVED AUDIO MIXER VERIFIED');
  await page.waitForFunction(()=>{const d=document.documentElement.dataset;return d.nycStreetAssets==='ready'&&Number(d.nycVehicles)>0&&Number(d.nycPedestrians)>0;},undefined,{timeout:120000});
  await page.waitForFunction(()=>{const raw=document.documentElement.dataset.nycVisualDetail;if(!raw)return false;const v=JSON.parse(raw);return v.facades===6&&v.storefronts===2&&v.lamps>0&&v.leafClusters>0&&v.roofDetails>0;},undefined,{timeout:90000});
  await page.waitForFunction(()=>Number(document.documentElement.dataset.nycGroundScans)===9&&Number(document.documentElement.dataset.nycFacadeScans)===6,undefined,{timeout:120000});
  console.log('NYC PHOTOGRAPHIC MATERIALS VERIFIED',await page.evaluate(()=>({ground:document.documentElement.dataset.nycGroundScans,facades:document.documentElement.dataset.nycFacadeScans})));
  await page.getByRole('button',{name:'Open missions'}).click({timeout:60000});
  const missionSelect=page.getByTestId('side-mission-select');await missionSelect.waitFor({timeout:60000});
  await missionSelect.selectOption('story_shocker_2');if(!(await page.getByTestId('side-accept').isDisabled()))throw Error('Side story prerequisite not enforced');
  await missionSelect.selectOption('story_shocker_1');if(await page.getByTestId('side-accept').isDisabled())throw Error('First story mission locked unexpectedly');
  for(const id of ['encounter_magneto','encounter_darkseid']){await missionSelect.selectOption(id);if(await page.getByTestId('side-accept').isDisabled())throw Error(id+' not selectable');}
  await missionSelect.selectOption('cache_midtown');
  console.log('NYC ARCHITECTURAL DETAIL VERIFIED',await page.locator('html').getAttribute('data-nyc-visual-detail'));
  console.log('NYC STREET POPULATION VERIFIED',await page.evaluate(()=>({vehicles:document.documentElement.dataset.nycVehicles,pedestrians:document.documentElement.dataset.nycPedestrians})));
  await page.screenshot({path:'asset-verification/midtown-preview.png',timeout:60000});
  await page.waitForSelector('[data-testid="side-activity"]',{timeout:60000});
  await page.getByTestId('side-next').click({timeout:60000});await page.getByTestId('side-accept').click({timeout:60000});
  await page.waitForFunction(()=>document.querySelector('[data-testid="side-activity"]')?.textContent?.includes('Reach marked district'),undefined,{timeout:60000});
  console.log('PHASE 7 SIDE ACTIVITY ACCEPTED',await page.getByTestId('side-activity').innerText());
  await page.screenshot({path:'asset-verification/side-activity.png',timeout:60000});
  await page.getByTestId('side-accept').click({timeout:60000});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.body.dataset.state==='playing',undefined,{timeout:60000});
  const before=JSON.parse(await page.locator('html').getAttribute('data-nyc-position'));
  await page.keyboard.down('KeyW');
  try{await page.waitForFunction(p=>{const q=JSON.parse(document.documentElement.dataset.nycPosition||'null');return q&&Math.hypot(q.x-p.x,q.z-p.z)>1;},before,{timeout:30000});}finally{await page.keyboard.up('KeyW');}
  await waitForHealthyNYCFrame();
  await page.waitForFunction(()=>Boolean(document.documentElement.dataset.skylinePerformance),undefined,{timeout:120000});
  await page.screenshot({path:'asset-verification/nyc-traversal.png',timeout:60000});
  const metrics=await page.evaluate(()=>({streaming:document.documentElement.dataset.nycStreaming,performance:document.documentElement.dataset.skylinePerformance,detail:document.documentElement.dataset.nycVisualDetail,traffic:document.documentElement.dataset.nycConnectedTraffic,walkers:document.documentElement.dataset.nycWalkingPedestrians}));
  console.log('NYC RENDER METRICS',metrics);
  performanceSamples.push({scene:'midtown-traversal',...metrics});
  if(!metrics.performance)throw new Error('Missing actual renderer performance sample');
  const renderMetrics=JSON.parse(metrics.performance);
  if(!Number.isFinite(renderMetrics.fps)||renderMetrics.frameCount<3||!Number.isFinite(renderMetrics.worstFrameMs)||!Number.isFinite(renderMetrics.p95FrameMs)||!Number.isInteger(renderMetrics.streamHoldFrames))throw new Error('Invalid frame timing diagnostics');
  for(const weather of ['night','rain']){
    await page.evaluate(mode=>{const key='arachnid_skyline_save_v1';const save=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({...save,weatherMode:mode}));},weather);
    await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing',{waitUntil:'domcontentloaded',timeout:60000});
    await waitForHealthyNYCFrame();
    await page.waitForFunction(()=>document.documentElement.dataset.nycStreetAssets==='ready'&&Number(document.documentElement.dataset.nycVehicles)>0, undefined, {timeout:120000});
    await page.screenshot({path:'asset-verification/nyc-'+weather+'.png',timeout:60000});
    performanceSamples.push(await page.evaluate(scene=>({scene,streaming:document.documentElement.dataset.nycStreaming,performance:document.documentElement.dataset.skylinePerformance,traffic:document.documentElement.dataset.nycConnectedTraffic}),weather));
  }
  await page.evaluate(()=>{const key='arachnid_skyline_save_v1';const save=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({...save,weatherMode:'sunset'}));});
  await page.goto(base+'/?autostart=1&mode=campaign',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.documentElement.dataset.manhattanCampaign==='ready',undefined,{timeout:150000});
  await waitForHealthyNYCFrame();
  await page.screenshot({path:'asset-verification/nyc-campaign.png',timeout:60000});
  await page.waitForSelector('[data-testid="campaign-operation"]',{timeout:60000});
  console.log('PHASE 5 CAMPAIGN OBJECTIVE',await page.getByTestId('campaign-operation').innerText());
  if(Number(await page.locator('html').getAttribute('data-nyc-patrol-alerts'))!==0)throw new Error('Dynamic street patrol leaked into story campaign');
  console.log('NYC CAMPAIGN INITIALIZED');
  await page.waitForFunction(()=>Number(document.documentElement.dataset.nycLandmarks)>=1,undefined,{timeout:120000});
  console.log('NYC LANDMARKS',await page.locator('html').getAttribute('data-nyc-landmarks'));
  await page.screenshot({path:'asset-verification/nyc-landmarks.png',timeout:60000});
  await page.goto(base+'/?map=manhattan&autostart=1&mode=freeswing&landmark=empire',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.documentElement.dataset.nycEmpire==='ready'&&document.documentElement.dataset.nycWarehouse==='ready',undefined,{timeout:180000});
  await waitForHealthyNYCFrame();
  console.log('NYC ORIGINAL EMPIRE AND WAREHOUSE MOUNTED');
  await page.screenshot({path:'asset-verification/nyc-empire.png',timeout:60000});
  await page.goto(base+'/?map=manhattan&autostart=1&chapter=6&skipintro=1',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>{const d=document.documentElement.dataset;return d.nycHero==='hulkbuster'&&d.nycBoss==='hulk'&&d.nycBossModel==='ready'&&d.hulkModelState==='ready'&&Number(d.hulkModelMeshes)>0&&Math.abs(Number(d.hulkModelHeight)-2.68)<.15&&d.assetHulkbuster==='ready'&&Number(d.assetHulkbusterMeshes)>0;},undefined,{timeout:180000});
  await waitForHealthyNYCFrame();
  await page.screenshot({path:'asset-verification/hulkbuster-vs-hulk.png',timeout:60000});
  await page.waitForSelector('[data-testid="boss-attack-readout"]',{timeout:90000});
  console.log('PHASE 4 BOSS ATTACK READOUT',await page.getByTestId('boss-attack-readout').innerText());
  await page.screenshot({path:'asset-verification/hulk-attack-telegraph.png',timeout:60000});
  await page.waitForFunction(()=>['hulk','final'].includes(document.documentElement.dataset.musicCue||''),undefined,{timeout:60000});
  console.log('PHASE 6 CONTEXTUAL HULK SCORE',await page.locator('html').getAttribute('data-music-cue'));
  // Seed a known legitimate checkpoint to verify persistence/rehydration in the real UI.
  // This is a resume smoke test, not proof that a human beat the preceding encounters.
  await page.evaluate(()=>{const key='arachnid_skyline_save_v1';const saved=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({...saved,campaignCheckpoint:{chapter:6,index:4,encounter:'doom'}}));});
  await page.goto(base+'/?map=manhattan',{waitUntil:'domcontentloaded',timeout:60000});
  await page.getByTestId('continue-campaign').waitFor({timeout:90000});
  if(!(await page.getByTestId('continue-campaign').innerText()).includes('Doctor Doom'))throw new Error('Doom checkpoint missing from Continue Campaign menu');
  await page.getByTestId('continue-campaign').click({timeout:60000});
  await page.waitForFunction(()=>{const d=document.documentElement.dataset;return d.nycChapter==='6'&&d.nycBoss==='doom'&&d.doomModelState==='ready'&&Number(d.doomModelMeshes)>0&&Math.abs(Number(d.doomModelHeight)-2.38)<.15&&d.doomTextures==='5/5';},undefined,{timeout:180000});
  await waitForHealthyNYCFrame();
  await page.screenshot({path:'asset-verification/doom-checkpoint-resume.png',timeout:60000});
  console.log('FINAL ENCOUNTER CHECKPOINT RESUME VERIFIED');
  await page.goto(base+'/asset-lab/sewer',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.documentElement.dataset.sewerKit==='ready',undefined,{timeout:120000});
  await page.screenshot({path:'asset-verification/sewer-kit.png',timeout:60000});
  console.log('NYC HULKBUSTER SHOWDOWN AND SEWER KIT VERIFIED');
} catch(error){
  diagnostics.push('VERIFICATION FAILURE: '+String(error));
  latestCityDiagnostics=await page.evaluate(()=>({...document.documentElement.dataset})).catch(()=>null);
  await page.screenshot({path:'asset-verification/failure-state.png',timeout:60000}).catch(()=>{});
  throw error;
} finally {
  await writeFile('asset-verification/diagnostics.json', JSON.stringify({ state, media, diagnostics,latestCityDiagnostics,performanceSamples,benchmarkEnvironment:'headless Chromium / SwiftShader; not physical GPU performance' }, null, 2));
  await browser.close();
}
