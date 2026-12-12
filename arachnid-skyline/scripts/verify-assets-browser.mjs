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
try {
  await page.goto(base + '/?autostart=1&chapter=1&suit=iron_arachnid', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-testid="game-canvas"]', { timeout: 90000 });
  await page.waitForFunction(() => ['city', 'hero', 'gangster', 'empire', 'district', 'skyline'].every(k => ['ready','error'].includes(document.documentElement.getAttribute('data-asset-' + k) || '')), { timeout: 180000 }).catch(e => console.log('Asset wait:', String(e)));
  state = await page.evaluate(() => Object.fromEntries(['city', 'hero', 'gangster', 'empire', 'armed-enemy', 'district', 'skyline'].map(k => [k, { status: document.documentElement.getAttribute('data-asset-' + k), detail: document.documentElement.getAttribute('data-asset-' + k + '-detail') }])));
  await page.screenshot({ path: 'asset-verification/gameplay.png', timeout: 60000 });
  console.log('ACTUAL ASSET STATUS', JSON.stringify(state));
  if (state.city.status !== 'ready' || !state.city.detail?.includes('original') || state.hero.status !== 'ready' || !state.hero.detail?.includes('Meshy') || state.gangster.status !== 'ready' || state['armed-enemy'].status !== 'ready') throw new Error('Required original city, Meshy hero or armed enemy failed to mount');
  if (state.empire.status !== 'ready') throw new Error('Original Empire State Building failed to mount; inspect the LFS retrieval log');
  if (state.district.status !== 'ready' || !state.district.detail?.includes('playable buildings') || state.skyline.status !== 'ready') throw new Error('Supplied city expansion or skyline failed to mount');
  // Exercise every wardrobe button and assert the actual visible animated model changed.
  await page.keyboard.press('Escape');
  await page.getByTestId('armory-tab-suits').click();
  for (const id of ['advanced_scarlet','stealth_noir','velocity_mk2','meshy_variant_3','iron_arachnid']) {
    await page.getByTestId('equip-suit-'+id).click();
    await page.waitForFunction(id => document.documentElement.getAttribute('data-visible-suit') === id && document.documentElement.getAttribute('data-asset-hero') === 'ready' && Number(document.documentElement.getAttribute('data-suit-clips')) > 0, id, {timeout:180000});
    // Resume before capturing the actual model; the pause overlay obscures it.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await page.screenshot({path:'asset-verification/suit-'+id+'.png',timeout:60000});
    console.log('Verified wardrobe switch:',id);
    if (id !== 'iron_arachnid') {
      await page.keyboard.press('Escape');
      await page.getByTestId('armory-tab-suits').click();
    }
  }
  // Validate actual browser decoding, not just the presence of files or HTTP 200 responses.
  media = await page.evaluate(async () => {
    const sounds = ['ambience_nyc', 'music_manhattan', 'music_boss', 'music_doom', 'sfx_cutscene_sting', 'sfx_web_thwip', 'sfx_repulsor', 'sfx_hulk_smash', 'sfx_hulk_roar', 'sfx_hulk_clap', 'sfx_doom_blast', 'sfx_doom_shield'];
    const results = [];
    const ctx = new OfflineAudioContext(1, 44100, 44100);
    for (const name of sounds) {
      const path = '/audio/' + name + '.mp3';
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
} finally {
  await writeFile('asset-verification/diagnostics.json', JSON.stringify({ state, media, diagnostics }, null, 2));
  await browser.close();
}
