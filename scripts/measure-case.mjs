import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';

const url = process.env.CHECK_URL;
const destination = process.env.MEASURE_DIR;
if (!url || !destination) throw new Error('Set CHECK_URL and MEASURE_DIR');
await mkdir(destination, {recursive:true});
const browser = await chromium.launch({channel:'chrome', args:['--no-proxy-server']});
const records = [];
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}), viewport: mobile ? {width:390,height:844} : {width:1440,height:950},
      locale:'zh-CN', timezoneId:'Asia/Shanghai'
    });
    assert.deepEqual(await page.context().cookies(), []);
    const start = performance.now();
    const response = await page.goto(url, {waitUntil:'domcontentloaded'});
    assert.ok(response?.ok());
    const app = new URL(url).hostname.includes('modelscope.cn')
      ? page.frameLocator('iframe[src*=".ms.show"]').first() : page;
    const feature = app.locator('.sample-panel');
    await feature.locator('.mode-replay').waitFor({timeout:150000});
    const featured = (await feature.locator('h2').innerText()).includes('毕业');
    const enter = featured ? feature.locator('button') : app.locator('.cases-section button').filter({hasText:'毕业'});
    await enter.waitFor();
    const ready = performance.now();
    let clicks = 1;
    await enter.click();
    const buttons = app.locator('.condition-control').first().locator('fieldset button');
    if (await buttons.first().getAttribute('aria-pressed') !== 'true') {
      await buttons.first().click();
      clicks++;
    }
    await buttons.nth(1).click();
    clicks++;
    const card = featured ? app.locator('.change-results > .change-card')
      : app.locator('.change-card').filter({hasText:'把能积累的经验和现有工作机会一起评估'});
    await card.getByText('更值得参考', {exact:true}).waitFor();
    const changedAt = performance.now();
    const inView = await card.locator('h4').evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    });
    const box = await card.locator('h4').boundingBox();
    const visibleOnPage = !!box && box.y >= 0 && box.y + box.height <= page.viewportSize().height;
    await page.screenshot({path:destination+'/'+(mobile?'phone':'desktop')+'-after-choice.png'});
    await card.locator('.evidence-chip').first().click();
    const dialog = app.getByRole('dialog');
    await dialog.getByText('不严肃的导员', {exact:true}).waitFor();
    const evidenceAt = performance.now();
    assert.ok((await dialog.locator('.source-fragment p').innerText()).includes('机会'));
    const seconds = ms => Math.round(ms / 10) / 100;
    records.push({mobile, featured, homeToReadySeconds:seconds(ready-start),
      readyToChangeSeconds:seconds(changedAt-ready), readyToEvidenceSeconds:seconds(evidenceAt-ready),
      changeClicks:clicks, changeHeadingInAppViewport:inView, changeHeadingInPageViewport:visibleOnPage, gapInDrawer:await dialog.locator('.source-gap').count() === 1});
    await page.close();
  }
  await writeFile(destination+'/first-change.json',JSON.stringify({url, measuredAtBeijing:new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}), records},null,2));
  console.log(JSON.stringify(records));
} finally {
  await browser.close();
}
