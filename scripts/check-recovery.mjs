import assert from 'node:assert/strict';

// Exercise transport failures in an isolated browser session. All injected
// responses are intercepted locally; these cases never call the Zhihu API.
export async function checkRecovery(page, app, replay, sample) {
  const route = '**/api/analyze';
  const alert = app.locator('.notice[role="alert"]');
  const retry = app.getByRole('button', {name: /重试本次提问/});
  const sent = [];
  const partial = {...sample.sources[0], contentKind:'summary', title:'传输测试用条目', text:'这是受控浏览器测试使用的检索材料。'};
  const replies = [
    {type:'error', code:'TIMEOUT', message:'服务响应超时，请稍后再试。', retrieval:{question:sample.question,sources:[partial]}},
    {type:'result', analysis:{...sample, mode:'cache'}},
    {type:'result', analysis:sample},
    {type:'result', analysis:{...sample, mode:'live', question:'另一个问题'}},
    {type:'result', analysis:{...sample, mode:'live', conditionDefinitions:null}},
  ];
  await page.route(route, async request => {
    sent.push(request.request().postDataJSON());
    await request.fulfill({contentType:'application/x-ndjson', body:JSON.stringify(replies.shift()) + '\n'});
  });
  await replay.first().click();
  await app.getByRole('button', {name:/用此问题再分析/}).click();
  await alert.getByText(/超时/).waitFor();
  await app.locator('.retrieved-materials summary').click();
  await app.getByText(partial.text, {exact:true}).waitFor();
  assert.equal(await app.locator('.claim-card').count(), 0);
  for (const message of [/本次提问不符/, /本次提问不符/, /本次提问不符/, /内容不完整/]) {
    const response = page.waitForResponse(r => r.url().endsWith('/api/analyze'));
    await retry.click();
    await response;
    await alert.getByText(message).waitFor();
    assert.equal(await app.locator('.retrieved-materials').count(), 0);
    assert.equal(await app.locator('.claim-card').count(), 0);
  }
  assert.equal(sent.length, 5);
  assert.ok(sent.every(payload => payload.fresh === true && payload.question === sample.question));
  await page.unroute(route);

  // Jump the browser's timer while a request is held by the test proxy.
  await page.clock.install();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(route, async request => {
    await held;
    await request.abort().catch(() => {});
  });
  const outgoing = page.waitForRequest(r => r.url().endsWith('/api/analyze'));
  await app.locator('textarea').fill('网关等待测试');
  await app.getByRole('button', {name:/开始分析/}).click();
  assert.equal((await outgoing).postDataJSON().fresh, false);
  await page.clock.fastForward(146_000);
  await alert.getByText(/等待分析服务超时/).waitFor();
  assert.equal(await app.locator('textarea').inputValue(), '网关等待测试');
  release();
  await page.unroute(route);
  return { retries:sent.length - 1, wrongQuestionRejected:true, incompleteRejected:true, timeoutRecovered:true, partialSourcesVerified:true };
}
