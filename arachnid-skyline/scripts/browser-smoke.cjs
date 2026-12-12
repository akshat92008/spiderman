const { chromium } = require('playwright');
const { mkdir } = require('node:fs/promises');
const assert = require('node:assert/strict');
(async () => {
  await mkdir('verification', { recursive: true });
  const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.text().includes('Manhattan AABB mismatch')) console.log(message.text()); });
  page.on('response', response => {
    if (response.url().startsWith('http://127.0.0.1:3000/') && /\/(models|audio|textures|images)\//.test(response.url()) && response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  const canvas = page.locator('[data-testid="game-canvas"]');
  const attr = (name, expected) => page.waitForFunction(([name, expected]) => {
    const el = document.querySelector('[data-testid="game-canvas"]');
    return el?.getAttribute(name) === expected;
  }, [name, expected], { timeout: 150000 });
  try {
    await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' });
    await canvas.waitFor({ timeout: 120000 });
    await attr('data-city', 'manhattan');
    await attr('data-city-buildings', '81');
    await attr('data-skyline', 'provided-fbx');
    await page.waitForFunction(() => {
      const d = document.querySelector('[data-testid="game-canvas"]')?.dataset;
      return d?.heroModel && Number(d.vehicles) > 0 && Number(d.pedestrians) > 0;
    }, null, { timeout: 150000 });
    console.log('City and actors:', await canvas.evaluate(el => ({ ...el.dataset })));
    await page.screenshot({ path: 'verification/title.jpg', type: 'jpeg', quality: 85, timeout: 60000 });
    await page.getByRole('button', { name: /New Campaign/i }).click();
    await attr('data-chapter', '1');
    await page.getByTestId('story-cinematic').waitFor({timeout: 30000});
    await page.screenshot({path:'verification/prologue.jpg',type:'jpeg',quality:85,timeout:60000});
    await page.getByRole('button',{name:'Skip story cinematic'}).click();
    await page.getByTestId('story-cinematic').waitFor({state:'hidden',timeout:30000});
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(600);
    await page.keyboard.up('KeyW');
    await page.screenshot({ path: 'verification/campaign.jpg', type: 'jpeg', quality: 85, timeout: 60000 });
    await page.evaluate(() => localStorage.setItem('arachnid_skyline_campaign_checkpoint_v1', '5'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Continue.*Chapter 05/i }).click({ timeout: 120000 });
    await attr('data-chapter', '5');
    await attr('data-boss', 'venom');
    await attr('data-boss-ready', 'true');
    await page.screenshot({ path: 'verification/venom.jpg', type: 'jpeg', quality: 85, timeout: 60000 });
    await page.goto('http://127.0.0.1:3000/?autostart=1&chapter=6&skipintro=1', { waitUntil: 'domcontentloaded' });
    await attr('data-chapter', '6');
    await attr('data-boss', 'doom');
    await attr('data-boss-ready', 'true');
    await page.screenshot({ path: 'verification/doom.jpg', type: 'jpeg', quality: 85, timeout: 60000 });
    assert.deepEqual(errors, [], 'No uncaught browser errors or missing runtime assets');
    console.log('Browser smoke passed: real city, real hero, traffic, pedestrians, new game, checkpoint, Venom and Doom models.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
