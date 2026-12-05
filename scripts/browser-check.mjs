import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { checkRecovery } from './check-recovery.mjs';

const origin = process.env.CHECK_URL || 'http://127.0.0.1:3000';
const live = process.argv.includes('--live');
const capture = process.argv.includes('--capture');
const requireLiveCondition = process.argv.includes('--require-live-condition');
const directory = process.env.CHECK_SCREENSHOTS || 'submission/screenshots';
const entry = new URL(origin);
const studioHost = name => name === 'modelscope.cn' || name === 'www.modelscope.cn';
const studio = studioHost(entry.hostname) && /^\/studios\/[^/]+\/[^/]+\/?$/.test(entry.pathname);
const question = process.env.CHECK_QUESTION || '上下班通勤，折叠自行车和普通自行车该怎么选？';
// Submission acceptance runs without a browser proxy. System mode is for diagnosis.
const systemProxy = process.argv.includes('--system-proxy');
const network = systemProxy ? '系统代理设置' : '浏览器禁用代理';
const browser = await chromium.launch({
  channel: process.env.CHECK_BROWSER || 'chrome',
  args: systemProxy ? [] : ['--no-proxy-server'],
});
const checks = [];
const faults = [];
const studioShellFaults = [];
async function screenshot(page, filename) {
  if (!capture) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: directory + '/' + filename, animations: 'disabled' });
}
async function testViewport(page, surface) {
  const frames = surface === page.mainFrame() ? [surface] : [page.mainFrame(), surface];
  for (const frame of frames) {
    const fits = await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.ok(fits, '内容越过视口右缘');
  }
}
async function exerciseResult(page, surface, name, takePictures, analysis) {
  const cards = surface.locator('.claim-card h3');
  const original = await cards.allTextContents();
  assert.ok(original.length > 0, name + '：该场景预期存在有依据的观点，实际为零。');
  const sources = await surface.locator('.source-list li').allTextContents();
  await surface.getByRole('button', { name: '地图', exact: true }).click();
  await surface.locator('.map-list button').first().click();
  assert.deepEqual(await cards.allTextContents(), original);
  const buttons = surface.locator('.condition-control').first().locator('fieldset button');
  const count = await buttons.count();
  if (count >= 2) {
    await buttons.nth(0).click();
    const judgments = () => surface.locator('.condition-control').first().locator('.change-card').evaluateAll(cards =>
      Object.fromEntries(cards.map(card => [card.dataset.claimId, card.querySelector('.change-state strong').textContent])));
    const first = await judgments();
    await buttons.nth(1).click();
    const second = await judgments();
    assert.ok(Object.keys(first).length && Object.keys(second).length);
    const conditions = await buttons.allTextContents();
    const changedClaims = Object.keys(first).filter(id => first[id] !== second[id] && id in second);
    checks.push({ name, conditions, changedClaims, conditionJudgmentsChanged: changedClaims.length > 0, first, second });
    if (name === 'desktop-live' && requireLiveCondition) assert.notDeepEqual(first, second);
    await testViewport(page, surface);
    if (takePictures) {
      await surface.locator('.condition-panel').scrollIntoViewIfNeeded();
      await screenshot(page, name + '-conditions.png');
    }
  }
  if (name === 'desktop-live' && requireLiveCondition) assert.ok(count >= 2, '该问题未形成有证据的处境差异');
  assert.deepEqual(await cards.allTextContents(), original);
  assert.deepEqual(await surface.locator('.source-list li').allTextContents(), sources);
  const chosen = count >= 2 ? analysis?.conditionDefinitions[0]?.options[1] : undefined;
  const supported = chosen?.outcomes.find(row => row.after !== '暂不能判断' && row.evidenceIds.length)
    ?? chosen?.outcomes.find(row => row.evidenceIds.length);
  const claim = supported ? analysis.claims.find(c => c.id === supported.claimId) : analysis?.claims[0];
  const evidenceId = supported?.evidenceIds[0] ?? claim?.evidenceIds[0];
  const cited = analysis?.evidence.find(item => item.id === evidenceId);
  const source = analysis?.sources.find(item => item.id === cited?.sourceId);
  const owner = supported
    ? surface.locator('.change-card').filter({has:surface.getByText(claim.statement, {exact:true})})
    : surface.locator('.claim-card').first();
  if (supported && !await owner.isVisible()) await surface.locator('.other-outcomes summary').first().click();
  await owner.locator('.evidence-chip').first().click();
  const dialog = surface.getByRole('dialog');
  await dialog.waitFor();
  assert.ok(await dialog.locator('.source-fragment p, .source-text p').first().innerText());
  if (analysis) {
    assert.ok(source && cited, '所选判断缺少可还原的证据或来源');
    assert.equal(await dialog.locator('h2').innerText(), source.title);
    assert.equal(await dialog.locator('.source-fragment p').innerText(), cited.text);
    assert.equal(await dialog.locator('.source-context p').innerText(), claim.statement);
    if (source.author) await dialog.getByText(source.author, {exact:true}).waitFor();
    if (supported) assert.deepEqual(await dialog.locator('.context-judgment dd').allTextContents(), [chosen.label, supported.after]);
  }
  if (name !== 'mobile-example') {
    const link = dialog.getByRole('link', { name: /打开原始来源/ });
    const target = new URL(await link.getAttribute('href'));
    if (source) assert.equal(target.href, source.url, '原文链接或溯源参数改变');
    assert.match(target.hostname, /(^|\.)zhihu\.com$/);
    const docResponse = page.context().waitForEvent('response', {
      predicate: r => r.url() === target.href && r.request().resourceType() === 'document',
      timeout: 15000,
    }).catch(() => null);
    const newTab = page.waitForEvent('popup');
    await link.click();
    const tab = await newTab;
    await tab.waitForLoadState('domcontentloaded', { timeout: 18000 }).catch(() => {});
    const response = await docResponse;
    checks.push({ name, sourceLinkOpened: true, sourceSite: target.hostname, sourceHTTP: response?.status() ?? null, redirectedSite: new URL(tab.url()).hostname });
    await tab.close();
  }
  await testViewport(page, surface);
  if (takePictures) await screenshot(page, name + '-source.png');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}
async function openWorkspace(options) {
  const page = await browser.newPage({ ...options, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  assert.equal((await page.context().cookies()).length, 0, '测试必须从未登录的新浏览器会话开始');
  page.context().on('weberror', event => {
    if (event.page() !== page) return;
    const scriptURL = URL.parse(event.location().url);
    const record = { name: event.error().name, host: scriptURL?.hostname, script: scriptURL?.pathname, line: event.location().line };
    const shellScript = studio && record.host === 'g.alicdn.com' && record.script?.startsWith('/sail-web/maas/');
    (shellScript ? studioShellFaults : faults).push(record);
  });
  const casesLoaded = page.waitForResponse(r => r.url().endsWith('/api/cases'), {timeout:studio ? 180000 : 30000}).catch(() => null);
  const homepage = await page.goto(origin, {waitUntil:'domcontentloaded'});
  assert.ok(homepage?.ok(), `${network}访问首页失败：HTTP ${homepage?.status() ?? '无响应'}`);
  const landed = new URL(page.url());
  let surface = page.mainFrame();
  if (studio) {
    assert.ok(studioHost(landed.hostname) && landed.protocol === 'https:' && landed.pathname.replace(/\/$/, '') === entry.pathname.replace(/\/$/, ''), '没有到达指定的魔搭公开作品页');
    const selector = 'iframe[src*=".ms.show"]';
    const embedded = await page.locator(selector).first().elementHandle({timeout:90000});
    assert.ok(embedded, '未找到作品的公开应用窗口');
    const embeddedURL = new URL(await embedded.getAttribute('src'), landed);
    assert.ok(embeddedURL.protocol === 'https:' && embeddedURL.hostname.endsWith('.ms.show'), '应用窗口不在魔搭运行域内');
    surface = await embedded.contentFrame();
    assert.ok(surface, '应用窗口尚未加载');
  } else {
    assert.equal(landed.origin, entry.origin, '首页发生跨域跳转');
  }
  checks.push({ network, homepage: homepage.status() });
  await surface.locator('textarea').waitFor({timeout:studio ? 90000 : 30000});
  const replay = surface.locator('.sample-action, .cases-section .suggestion');
  const casesResponse = await casesLoaded;
  assert.ok(casesResponse?.ok(), '案例服务未返回成功结果');
  assert.equal(new URL(casesResponse.url()).origin, new URL(surface.url()).origin, '案例响应与所测应用来源不一致');
  const cases = (await casesResponse.json()).cases;
  const expected = cases.length;
  assert.ok(expected >= 2, '两个真实回放案例未加载');
  await replay.nth(expected - 1).waitFor();
  return {page, surface, replay, cases};
}
try {
  if (process.argv.includes('--recovery')) {
    const probe = await openWorkspace({viewport:{width:1440,height:950}});
    checks.push(await checkRecovery(probe.page, probe.surface, probe.replay, probe.cases[0]));
    await probe.page.close();
  }
  let {page, surface, replay, cases} = await openWorkspace({viewport:{width:1440,height:950}});
  await testViewport(page, surface);
  await screenshot(page, 'desktop-home.png');
  if (live || process.argv.includes('--desktop-question')) {
    await surface.locator('textarea').fill(question);
    const started = Date.now();
    const apiOrigin = new URL(surface.url()).origin;
    const response = page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.origin === apiOrigin && url.pathname === '/api/analyze' && r.request().method() === 'POST';
    }, {timeout:150000});
    await surface.getByRole('button', { name: /开始分析/ }).click();
    const lines = (await (await response).text()).trim().split('\n').map(s => JSON.parse(s));
    const result = lines.find(x => x.type === 'result')?.analysis;
    if (!result) throw Error('实时请求未完成：' + (lines.find(x => x.type === 'error')?.code ?? '无结果'));
    assert.equal(result.question, question);
    if (live) assert.equal(result.mode, 'live', '本轮要求真实新分析');
    else assert.ok(['cache','live'].includes(result.mode));
    await surface.getByRole('heading', { name: question, exact: true }).waitFor();
    assert.equal(await surface.locator('.claim-card').count(), result.claims.length);
    for (const c of result.claims) {
      assert.ok(c.evidenceIds.length);
      for (const id of c.evidenceIds) {
        const e = result.evidence.find(e => e.id === id);
        assert.ok(e && result.sources.some(s => s.id === e.sourceId && s.text.includes(e.text)));
      }
    }
    const stages = lines.filter(x=>x.type === 'stage').map(x=>x.stage);
    if (result.mode === 'live') {
      assert.equal(stages[0], 'search');
      assert.equal(stages.at(-1), 'verify');
      if (result.claims.length) assert.ok(stages.includes('analyze'));
    }
    checks.push({ name: '桌面提问', seconds: (Date.now()-started)/1000, question, mode: result.mode, sources:result.sources.length, claims:result.claims.length, conditions:result.conditionDefinitions.length, stages });
    await screenshot(page,'desktop-live.png');
    if (result.claims.length) await exerciseResult(page, surface, 'desktop-live', true, result);
    else await surface.getByText('材料不足', {exact:true}).waitFor();
    console.log('桌面提问结果', JSON.stringify(checks));
    await surface.getByRole('button', { name: /重新提问/ }).click();
  }
  const total = await replay.count();
  for (let i=0; i<total; i++) {
    await replay.nth(i).click();
    await exerciseResult(page, surface, 'desktop-case-' + (i+1), i === 0, cases[i]);
    await surface.getByRole('button', { name: /重新提问/ }).click();
  }
  await page.close();
  ({page, surface, replay, cases} = await openWorkspace({...devices['Pixel 7'], viewport:{width:390,height:844}}));
  await testViewport(page, surface);
  await screenshot(page, 'mobile-home.png');
  if (process.argv.includes('--gap')) {
    const q = '自拟的“蓝杉双夹交接法”能减少家庭钥匙交接遗漏吗？';
    await surface.locator('textarea').fill(q);
    const started = Date.now();
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/analyze') && r.request().method() === 'POST', {timeout:150000}),
      surface.getByRole('button', {name:/开始分析/}).click(),
    ]);
    const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    const a = events.find(e => e.type === 'result')?.analysis;
    assert.ok(a, events.find(e => e.type === 'error')?.code);
    assert.equal(a.question, q);
    assert.ok(['live', 'cache'].includes(a.mode));
    assert.ok(a.sources.length && !a.claims.length && !a.conditionDefinitions.length);
    await surface.getByText('材料不足', {exact:true}).waitFor();
    assert.ok(await surface.getByText(a.summary, {exact:true}).isVisible());
    checks.push({name:'自拟方法', mode:a.mode, sources:a.sources.length, sourceSetId:a.sourceSetId, claims:0, conditions:0, seconds:(Date.now()-started)/1000, stages:events.filter(e=>e.type==='stage').map(e=>e.stage)});
    await screenshot(page, 'round-insufficient.png');
    await surface.getByRole('link', {name:/查看检索结果/}).click();
    await surface.locator('.source-list button').first().click();
    assert.equal(await surface.getByRole('dialog').locator('.source-text p').innerText(), a.sources[0].text);
    await surface.getByRole('button', {name:'关闭',exact:true}).click();
    await surface.getByRole('button', {name:'修改问题',exact:true}).click();
    assert.equal(await surface.locator('textarea').inputValue(),q);
  }
  if (live || process.argv.includes('--mobile-question')) {
    await surface.locator('textarea').fill(question);
    const resultResponse = page.waitForResponse(r => r.url() === new URL('/api/analyze', surface.url()).href && r.request().method() === 'POST', {timeout:150000});
    await surface.getByRole('button', { name:/开始分析/ }).click();
    const events = (await (await resultResponse).text()).trim().split('\n').map(line => JSON.parse(line));
    const result = events.find(event => event.type === 'result')?.analysis;
    assert.ok(result && ['live','cache'].includes(result.mode) && result.question === question);
    await surface.getByRole('heading', {name:question,exact:true}).waitFor();
    if (result.claims.length) await exerciseResult(page, surface, 'mobile-question', true, result);
    else await surface.getByText('材料不足', {exact:true}).waitFor();
    if (requireLiveCondition) assert.ok(checks.find(item => item.name === 'mobile-question')?.conditionJudgmentsChanged);
    checks.push({name:'手机提问', mode:result.mode, sources:result.sources.length, claims:result.claims.length});
    await surface.getByRole('button', {name:/重新提问/}).click();
  }
  if (total) {
    await replay.first().click();
    await exerciseResult(page, surface, 'mobile-case', true, cases[0]);
    await surface.getByRole('button', { name: /重新提问/ }).click();
  }
  await surface.getByRole('button', { name:/打开模拟示例/ }).click();
  await exerciseResult(page, surface, 'mobile-example', false);
  await surface.getByRole('button', { name: /重新提问/ }).click();
  await surface.locator('textarea').fill('验收用故障场景');
  await page.route('**/api/analyze', route => route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: JSON.stringify({ type:'error', code:'RATE_LIMIT', message:'当前访问较多，请稍后重试。' })+'\n' }));
  await surface.getByRole('button', { name: /开始分析/ }).click();
  await surface.locator('.notice[role="alert"]').waitFor();
  assert.equal(await surface.locator('.claim-card').count(), 0);
  assert.ok(await surface.getByRole('button', {name:/重试本次提问/}).isVisible());
  await page.unroute('**/api/analyze');
  let releaseRequest;
  const held = new Promise(resolve => { releaseRequest = resolve; });
  await page.route('**/api/analyze', async route => {
    await held;
    await route.fulfill({ status: 503, body:'temporarily unavailable' }).catch(() => {});
  });
  const outgoingRequest = page.waitForRequest(req => req.url().endsWith('/api/analyze'));
  await surface.getByRole('button', { name: /重试本次提问/ }).click();
  await outgoingRequest;
  await surface.getByRole('button', { name: '取消分析' }).click();
  await surface.getByText('已取消，问题已保留。').waitFor();
  await surface.getByRole('button', { name:/打开模拟示例/ }).click();
  releaseRequest();
  await surface.locator('.claim-card').first().waitFor();
  assert.equal(await surface.locator('.notice.error').count(), 0);
  checks.push({ desktop: '1440×950', mobile:'390×844', realCases: total, failureUI:'注入限流，显示失败和重试；取消重试后可打开示例，旧响应未覆盖结果', pageErrors: faults, studioShellFaults });
  assert.deepEqual(faults, []);
  console.log(JSON.stringify(checks, null, 2));
} finally {
  await browser.close();
}
