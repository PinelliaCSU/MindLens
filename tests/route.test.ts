import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../app/api/analyze/route';
import { recent, remember } from '../lib/access';
import { analyzeRequest } from '../lib/analyze-request';
import type { Analysis } from '../lib/contracts';

function request(body: string) {
  return new Request('http://localhost/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

test('拒绝无效 JSON、超长问题和超大请求体', async () => {
  for (const body of ['{', JSON.stringify({ question: 'a' }), JSON.stringify({ question: '字'.repeat(201) }), 'a'.repeat(2050)]) {
    const result = await POST(request(body));
    assert.equal(result.status, 400);
    assert.equal((await result.json()).code, 'INPUT');
  }
});

test('直答格式不合法时保留本次检索材料，失败结果不入缓存', async t => {
  const question = '用于验证部分失败的受控问题';
  const summary = '这条材料用于检查检索已经完成、观点整理失败时的页面。';
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/quota')) return Response.json({Code:0,Data:[{APIID:url.searchParams.get('APIIDs'),RemainingQuota:50}]});
    if (url.pathname.endsWith('/zhihu_search')) return Response.json({Code:0,Data:{Items:[
      { ContentID:'partial-fixture', ContentType:'Answer', ContentText:summary, Title:'受控测试材料', Url:'https://www.zhihu.com/', AuthorName:'测试作者' }
    ]}});
    return Response.json({choices:[{message:{content:'受控的无效响应'},finish_reason:'stop'}]});
  });
  const warning = t.mock.method(console, 'warn', () => {});
  const res = await analyzeRequest(request(JSON.stringify({question})), {ZHIHU_ACCESS_SECRET:'test-only'}, 'partial-test');
  const events = (await res.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events.map(e => e.type), ['stage','stage','error']);
  const failure = events.at(-1);
  assert.equal(failure.code, 'INVALID_MODEL');
  assert.equal(failure.retrieval.question, question);
  assert.equal(failure.retrieval.sources[0].text, summary);
  assert.equal(failure.retrieval.sources[0].contentKind, 'summary');
  assert.equal(recent(question), undefined);
  assert.deepEqual(warning.mock.calls[0].arguments, ['MindLens model response rejected', 'json-envelope']);
});

test('重新实时检索跳过同题缓存，缺凭证时返回显式失败', async t => {
  const previous = process.env.ZHIHU_ACCESS_SECRET;
  delete process.env.ZHIHU_ACCESS_SECRET;
  t.after(() => { if (previous !== undefined) process.env.ZHIHU_ACCESS_SECRET = previous; });
  const question = '缓存隔离的路由测试';
  const cached: Analysis = {
    question, sourceSetId: 'unit', generatedAt: new Date().toISOString(), mode: 'live',
    sources: [], claims: [], evidence: [], disagreements: [], conditionDefinitions: [], coverageLimits: [], summary: '',
  };
  remember(question, cached);
  const stored = await POST(request(JSON.stringify({ question })));
  assert.equal(JSON.parse((await stored.text()).trim()).analysis.mode, 'cache');
  const fresh = await POST(request(JSON.stringify({ question, fresh: true })));
  const events = (await fresh.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events.map(e => e.type), ['stage', 'error']);
  assert.equal(events.at(-1)?.code, 'CONFIG');
});
