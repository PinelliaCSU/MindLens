import {test, type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {analyze, withEvidenceAnchor} from '../lib/analysis';
import {search} from '../lib/zhihu';
import {recent, remember, reserve} from '../lib/access';
import {adviceAfterCondition, checkedSupport, coversContext, explicitConsequence, independentSides} from '../lib/support';
import type {Evidence,Source} from '../lib/contracts';
import {locateQuote, pairedAdvice} from '../lib/grounding';

const signal = () => AbortSignal.timeout(2000);
const items = [{ContentID:'fixture',ContentType:'Answer',ContentText:'这里是仅供验证的句子。这条模拟资料明确提出有时间时可以练习。',Title:'测试资料',Url:'https://www.zhihu.com/?utm_source=fixture'}];
const scope = {targets:[],context:''};
const proof = (claim:number,quote:string) => ({claim,objects:[],fit:'direct',citations:[{ref:1,quote}]});
const extracted = {scope,claims:[{statement:'有时间时可以练习',rationale:'样本描述了可以练习的条件',refs:[1],condition:'有时间',limitation:'未说明练习时长'}],dimension:{label:'时间',options:['有时间','时间紧']}};
const audited = {accepted:[1],proofs:[proof(1,'有时间时可以练习')],summary:'样本只提出一种观点。',kind:'none',tensions:[],rows:[
  {option:1,claim:1,status:'更值得参考',reason:'满足资料中提及的前提。',refs:[1],assumption:'',missing:'能投入多少时间？'},
  {option:2,claim:1,status:'暂不能判断',reason:'资料未给出时间不足时的建议。',refs:[],assumption:'',missing:'是否有短时间练习方法？'},
]};
function mock(t: TestContext, options: {items?: unknown[]; replies?: unknown[]; quota?: number; status?: number} = {}) {
  const saved = process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET = 'test-only';
  t.after(() => {
    if (saved === undefined) delete process.env.ZHIHU_ACCESS_SECRET;
    else process.env.ZHIHU_ACCESS_SECRET = saved;
  });
  let chatCalls = 0;
  let dataCalls = 0;
  const prompts:string[]=[];
  const replies = options.replies ?? [extracted,audited];
  t.mock.method(globalThis,'fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path);
    assert.equal(url.origin,'https://developer.zhihu.com');
    assert.equal(init.redirect,'manual');
    if (url.pathname.includes('/quota')) {
      return Response.json({Code:0,Data:[{APIID:url.searchParams.get('APIIDs'),RemainingQuota:options.quota ?? 40}]});
    }
    dataCalls++;
    if (options.status) return new Response('',{status:options.status});
    if (url.pathname.includes('zhihu_search')) return Response.json({Code:0,Data:{Items:options.items ?? items}});
    prompts.push(JSON.parse(String(init.body)).messages[0].content);
    const value = replies[chatCalls++];
    return Response.json({choices:[{message:{content:typeof value === 'string' ? value : JSON.stringify(value)},finish_reason:'stop'}]});
  });
  return {chats:()=>chatCalls,data:()=>dataCalls,prompts};
}

test('同一组摘要支持两种处境，引用可回到保留参数的来源',async t=>{
  const calls = mock(t);
  const stages: string[] = [];
  const a = await analyze('测试提问',signal(),s => stages.push(s));
  assert.deepEqual(stages,['search','analyze','verify']);
  assert.equal(calls.chats(),2);
  assert.equal(a.sources[0].url,items[0].Url);
  assert.ok(a.sources[0].text.includes(a.evidence[0].text));
  const [first,second] = a.conditionDefinitions[0].options;
  assert.equal(first.outcomes[0].claimId,second.outcomes[0].claimId);
  assert.deepEqual(first.outcomes[0].evidenceIds,a.claims[0].evidenceIds);
  assert.notEqual(first.outcomes[0].after,second.outcomes[0].after);
  remember(a.question,a);
  assert.equal(recent(a.question)?.mode,'cache');
  assert.equal(recent(a.question,Date.now()+11*60_000),undefined);
});
test('缺少凭证时不发出请求',async t=>{
  mock(t);
  delete process.env.ZHIHU_ACCESS_SECRET;
  await assert.rejects(search('输入问题',signal()),{code:'CONFIG'});
});
test('空结果与不受信任的跳转地址都不能进入分析',async t=>{
  const calls = mock(t,{items:[{...items[0],Url:'https://elsewhere.example/'}]});
  await assert.rejects(analyze('输入问题',signal(),()=>{}),{code:'NO_RESULTS'});
  assert.equal(calls.chats(),0);
});
test('配额保护在调用计费能力前生效',async t=>{
  const calls = mock(t,{quota:10});
  await assert.rejects(search('输入问题',signal()),{code:'QUOTA'});
  assert.equal(calls.data(),0);
});
test('限流给出可恢复错误',async t=>{
  mock(t,{status:429});
  await assert.rejects(search('输入问题',signal()),{code:'QUOTA'});
});
test('超时不返回已保存的成功结果',async t=>{
  mock(t);
  t.mock.method(globalThis,'fetch',async()=>{throw new Error('aborted')});
  const expired = AbortSignal.abort(new DOMException('timeout','TimeoutError'));
  await assert.rejects(search('输入问题',expired),{code:'TIMEOUT'});
});
test('直答 HTTP 200 但结构无效时拒绝',async t=>{
  mock(t,{replies:['这里是一篇分析文章。']});
  await assert.rejects(analyze('输入问题',signal(),()=>{}),{code:'INVALID_MODEL'});
});
test('可选局限和待确认事项留空时保留已复核观点与条件',async t=>{
  mock(t,{replies:[
    {...extracted,claims:[{...extracted.claims[0],limitation:'  '}]},
    {...audited,rows:audited.rows.map(row=>({...row,missing:''}))},
  ]});
  const a=await analyze('输入问题',signal(),()=>{});
  assert.equal(a.claims[0].limitations,'目前仅能依据这组摘要判断。');
  assert.deepEqual(a.conditionDefinitions[0].options[0].outcomes[0].remainingQuestions,['使用情境是否符合材料给出的前提？']);
});
test('剔除坏候选后重新编观点号，真实来源编号不变',async t=>{
  const second={...items[0],ContentID:'second',Url:'https://www.zhihu.com/?utm_source=second',ContentText:'第二份测试材料提出：按周整理笔记可以方便复习。'};
  const good={...extracted.claims[0],statement:'按周整理笔记可以方便复习',rationale:'材料描述按周整理的用途',condition:'',refs:['ref 2']};
  mock(t,{items:[...items,second],replies:[
    {...extracted,claims:[{...good,statement:''},{...good,refs:[true]},good],dimension:null},
    {...audited,rows:[],proofs:[{claim:1,objects:[],fit:'direct',citations:[{ref:2,quote:'按周整理笔记可以方便复习'}]}]},
  ]});
  const a=await analyze('输入问题',signal(),()=>{});
  assert.deepEqual(a.claims.map(c=>[c.id,c.statement]),[['c1',good.statement]]);
  assert.equal(a.evidence.length,1);
  assert.equal(a.claims[0].evidenceIds[0],a.evidence[0].id);
  assert.equal(a.sources.find(s=>s.id===a.evidence[0].sourceId)?.url,second.Url);
});
test('非空候选全部缺实质内容或合法引用时返回模型错误',async t=>{
  const calls=mock(t,{replies:[{...extracted,claims:[{...extracted.claims[0],rationale:' '},{...extracted.claims[0],refs:[true]}]}]});
  await assert.rejects(analyze('输入问题',signal(),()=>{}),{code:'INVALID_MODEL'});
  assert.equal(calls.chats(),1);
});
test('拒绝引用摘要集合以外的编号',async t=>{
  mock(t,{replies:[{...extracted,claims:[{...extracted.claims[0],refs:[99]}]}]});
  await assert.rejects(analyze('输入问题',signal(),()=>{}),{code:'INVALID_MODEL'});
});
test('只有一方证据不能编造争议，没有观点时不显示条件',async t=>{
  mock(t,{replies:[{scope,claims:[],dimension:null}]});
  const a = await analyze('输入问题',signal(),()=>{});
  assert.equal(a.claims.length,0);
  assert.equal(a.conditionDefinitions.length,0);
  assert.equal(a.disagreements.length,0);
});
test('服务端限制同时进行的请求',()=>{
  const first = reserve('test-a');
  const second = reserve('test-b');
  try {assert.throws(()=>reserve('test-c'),{code:'BUSY'})}
  finally {first();second()}
});
test('改变通勤方式不能据此推定道路颠簸，非未知结果需逐字处境锚点',()=>{
  const initial = {claimId:'c1',before:'未设个人条件',after:'更值得参考' as const,reason:'假定路面颠簸',evidenceIds:['e1'],assumptions:['路面颠簸'],remainingQuestions:['路面怎样？']};
  const corrected = withEvidenceAnchor(initial,'全程骑行直达',['路面颠簸时车架刚性会影响体验。']);
  assert.equal(corrected.after,'暂不能判断');
  assert.deepEqual(corrected.assumptions,[]);
});
test('单人的体验保留归因，缺乏依据的绝对判断被撤回',async t=>{
  mock(t,{items:[{...items[0],ContentText:'我有时间时会做练习，这是我的个人体验。'}],replies:[
    {...extracted,claims:[{...extracted.claims[0],statement:'练习方式全面优于其他方式'},extracted.claims[0]],dimension:null},
    {...audited,accepted:[1,2],proofs:[proof(1,'我有时间时会做练习'),proof(2,'我有时间时会做练习')],rows:[]},
  ]});
  const a = await analyze('输入问题',signal(),()=>{});
  assert.equal(a.claims.length,1);
  assert.match(a.claims[0].statement,/这位分享者认为/);
  assert.ok(!a.summary.includes('全面优于'));
});
test('同一来源的条件句仅在满足前提时支持变化，不能推出逆命题或多方分歧',async t=>{
  mock(t,{items:[{...items[0],ContentText:'如果周末有时间，可以安排一次练习。材料还提到练习可以结伴。'}],replies:[
    {...extracted,claims:[extracted.claims[0],{...extracted.claims[0],statement:'可以结伴练习'}],dimension:null},
    {...audited,accepted:[1,2],proofs:[proof(1,'如果周末有时间，可以安排一次练习'),proof(2,'材料还提到练习可以结伴')],summary:'双方有分歧',kind:'fact',tensions:[1,2],premise:{id:1,claim:1},rows:[]},
  ]});
  const a = await analyze('输入问题',signal(),()=>{});
  const [met,other] = a.conditionDefinitions[0].options;
  assert.equal(met.label,'周末有时间');
  assert.equal(met.outcomes[0].after,'更值得参考');
  assert.equal(other.outcomes[0].after,'暂不能判断');
  assert.equal(met.outcomes[1].after,'暂不能判断');
  assert.deepEqual(a.disagreements,[]);
  assert.ok(!a.summary.includes('双方有分歧'));
});

const commutingSource={...items[0],Title:'十公里通勤怎样选车',ContentText:'假如需要骑到地铁站再换乘，建议选择折叠车；若全程踩踏上下班，建议选择城市车。'};
const commutingDraft={scope:{targets:['折叠车','城市车'],context:'十公里通勤'},claims:[],dimension:null};
const commutingQuestion='十公里通勤选折叠车还是城市车？搭地铁和一路骑到公司分别怎么选？';
test('独立通勤变体只核对两条原句的编号，不要求冗余的复核字段',async t=>{
  const calls=mock(t,{items:[commutingSource],replies:[commutingDraft,{confirmed:[2,1]}]});
  const a=await analyze(commutingQuestion,signal(),()=>{});
  assert.equal(calls.chats(),2);
  assert.match(calls.prompts[1],/未否定或反驳/);
  assert.ok(calls.prompts[1].includes(commutingSource.ContentText));
  assert.ok(!calls.prompts[1].includes('"proofs"'));
  assert.deepEqual(a.claims.map(c=>c.id),['c1','c2']);
  assert.ok(a.sourceSetId.startsWith('set-') && a.sources[0].text.includes(a.evidence[0].text));
  assert.deepEqual(a.conditionDefinitions[0].options.map(o=>o.outcomes.map(r=>r.after)),[
    ['更值得参考','暂不能判断'],['暂不能判断','更值得参考'],
  ]);
  assert.deepEqual(a.disagreements,[]);
});
test('只有一项原句获确认时仅呈现对应主张，不能解锁两项切换',async t=>{
  mock(t,{items:[commutingSource],replies:[commutingDraft,{confirmed:[2]}]});
  const a=await analyze(commutingQuestion,signal(),()=>{});
  assert.deepEqual(a.claims.map(c=>c.id),['c2']);
  assert.ok(a.claims[0].statement.includes('城市车'));
  assert.deepEqual(a.conditionDefinitions,[]);
});
test('两项均未通过来源核对时呈现材料不足',async t=>{
  mock(t,{items:[commutingSource],replies:[commutingDraft,{confirmed:[]}]});
  const a=await analyze(commutingQuestion,signal(),()=>{});
  assert.deepEqual(a.claims,[]);
  assert.deepEqual(a.conditionDefinitions,[]);
});
test('成对核对不能用无效编号表示确认',async t=>{
  mock(t,{items:[commutingSource],replies:[commutingDraft,{confirmed:[1,3]}]});
  await assert.rejects(analyze(commutingQuestion,signal(),()=>{}),{code:'INVALID_MODEL'});
});
test('通用复核附加字段损坏时保留主张和绑定证据，撤下不可核对的变化',async t=>{
  mock(t,{replies:[extracted,{accepted:[1],proofs:audited.proofs,rows:[{option:1,claim:1,refs:[7]}],
    tensions:'格式错误',kind:null,summary:{},premise:{id:'未知'},sides:[{}]}]});
  const a=await analyze('输入问题',signal(),()=>{});
  assert.deepEqual(a.claims.map(c=>c.statement),[extracted.claims[0].statement]);
  assert.deepEqual(a.claims[0].evidenceIds,[a.evidence[0].id]);
  assert.deepEqual(a.disagreements,[]);
  assert.deepEqual(a.conditionDefinitions,[]);
});
test('通用复核缺少必需的证据证明时仍返回模型错误',async t=>{
  mock(t,{replies:[extracted,{accepted:[1],rows:[]}]});
  await assert.rejects(analyze('输入问题',signal(),()=>{}),{code:'INVALID_MODEL'});
});

test('一个因素能否决定结果：在完整处境缺失时只呈现有出处的限制',async t=>{
  const paper={...items[0],Title:'一次纸张使用记录',ContentText:'只看厚度还不够，如果表层遇水变软，纸一样容易破。'};
  const candidate={statement:'厚纸能否防破还要看表面处理。',rationale:'材料记录了潮湿时的情况。',refs:[1],condition:'',limitation:'没有测试这本笔记。'};
  const q='只有厚纸，能判断这本笔记经历雨天后不易破吗？';
  mock(t,{items:[paper],replies:[{scope:{targets:['厚纸','这本笔记'],context:'雨天'},claims:[candidate],dimension:null},
    {accepted:[1],proofs:[{claim:1,objects:['厚度','表层'],fit:'partial',citations:[{ref:1,part:1}]}],rows:[]}]});
  const a=await analyze(q,signal(),()=>{});
  assert.equal(a.claims.length,1);
  assert.ok(a.claims[0].statement.includes(paper.ContentText));
  assert.ok(a.claims[0].limitations.includes('雨天'));
  assert.deepEqual(a.claims[0].evidenceIds,[a.evidence[0].id]);
  assert.deepEqual(a.conditionDefinitions,[]);
});

test('自拟名称在近似结果中没有出现时止于检索',async t=>{
  const q='自拟的“晴雨换页法”能减少漏记吗？';
  const calls=mock(t,{items});
  const stages:string[]=[];
  const a=await analyze(q,signal(),s=>stages.push(s));
  assert.deepEqual(stages,['search','verify']);
  assert.equal(calls.chats(),0);
  assert.deepEqual(a.claims,[]);
  assert.deepEqual(a.conditionDefinitions,[]);
  assert.equal(a.sources.length,1);
  assert.ok(a.summary.includes('晴雨换页法'));
});

test('自拟名称确已在摘要出现，仍交给已有模型复核判断',async t=>{
  const calls=mock(t,{items:[{...items[0],ContentText:'这篇笔记用晴雨换页法为例，提出了待验证的问题。'}],replies:[{scope:{targets:[],context:''},claims:[],dimension:null}]});
  const a=await analyze('自拟的“晴雨换页法”能减少漏记吗？',signal(),()=>{});
  assert.equal(calls.chats(),1);
  assert.deepEqual(a.claims,[]);
});

test('用户主动寻找自拟做法的类似经验时允许整理相关材料',async t=>{
  const calls=mock(t,{items,replies:[{scope:{targets:[],context:''},claims:[],dimension:null}]});
  await analyze('自拟的“晴雨换页法”是否有类似做法可以借鉴？',signal(),()=>{});
  assert.equal(calls.chats(),1);
});

test('容纳格式包裹、可选控件损坏和编号子句；逐字材料仍由服务器取回',async t=>{
  const draft='结果如下：\n'+JSON.stringify({...extracted,dimension:{options:null}})+'\n（完）';
  mock(t,{replies:[draft,{...audited,proofs:[{claim:1,objects:[],fit:'direct',citations:[{ref:1,part:1}]}],rows:[]}]});
  const a=await analyze('测试提问',signal(),()=>{});
  assert.equal(a.claims.length,1);
  assert.equal(a.evidence[0].text,items[0].ContentText);
  assert.deepEqual(a.conditionDefinitions,[]);
  assert.equal(locateQuote('发动态\u200b：“原图”  亦可','发动态:"原图"亦可'),'发动态\u200b：“原图”  亦可');
  assert.equal(locateQuote('场景不适合这种产品','场景适合这种产品'),undefined);
});

test('同一适用范围内的成对明确建议可核对，转述反驳和并列前提不能采信',()=>{
  const scope={targets:['数字本','纸质本'],context:'上课'};
  const text='如果上课时需要同步资料，建议选数字本；若课堂不允许电子设备，建议选纸质本。';
  const e:Evidence={id:'e',sourceId:'s',kind:'summary',text};
  const s:Source={id:'s',title:'上课如何记录',text,provider:'知乎搜索',url:'https://www.zhihu.com',retrievedAt:'2026-12-03T00:00:00Z',contentKind:'summary'};
  assert.deepEqual(pairedAdvice(scope,[e],[s],coversContext).map(p=>p.target),scope.targets);
  for(const text of ['有人认为：'+e.text+'但我不认同。',e.text+'前提是事先获得授权。','难道'+e.text+'？']) {
    assert.deepEqual(pairedAdvice(scope,[{...e,text}],[s],coversContext),[]);
  }
});

test('只改空间不等于也有人中途转衣，复合前提仍待确认',()=>{
  const initial={claimId:'c1',before:'未设条件',after:'更值得参考' as const,reason:'据此可选',evidenceIds:['e1'],assumptions:[],remainingQuestions:[]};
  const corrected=withEvidenceAnchor(initial,'有地方安置洗烘套装',['如果有地方安置洗烘套装，并且洗涤时家中有人，就可考虑洗烘套装。']);
  assert.equal(corrected.after,'暂不能判断');
  assert.equal(adviceAfterCondition('洗涤时家中有人','如果空间足够，并且洗涤时家中有人，建议选择套装。'),undefined);
  assert.equal(explicitConsequence('仅预留了单个设备位',['若仅预留了单个设备位，或居住空间较小，一体机的适配性更高。']),'一体机的适配性更高');
});
test('数量和场景必须在同一材料内对应，中文数字和公制距离可同义',()=>{
  assert.equal(coversContext('每天通勤 10 公里怎么选车','通勤十公里'),true);
  assert.equal(coversContext('10km 上下班通勤怎么选车','通勤十公里'),true);
  assert.equal(coversContext('每天通勤 110 公里','通勤十公里'),false);
  assert.equal(coversContext('旅行途中走十公里','通勤十公里'),false);
  assert.equal(adviceAfterCondition('假如全程骑行自行车到单位的话','假如全程骑行自行车到单位的话，建议你骑行普通自行车。'),'建议你骑行普通自行车');
});

test('拒绝把第三种器材移植到原比较，也不把其他场景写成用户自己的',()=>{
  const e: Evidence = {id:'e',sourceId:'s',text:'旅行时手机比卡片机更便携。',kind:'summary'};
  const s: Source = {id:'s',title:'旅行如何选设备',provider:'知乎搜索',contentKind:'summary',url:'https://www.zhihu.com',retrievedAt:'2026-12-03T00:00:00Z',text:e.text};
  const c={number:1,statement:'通勤该用手机',rationale:'便于携带',condition:'',refs:[1]};
  const context={targets:['手机','微单'],context:'通勤'};
  const ev={claim:1,objects:['手机','卡片机'],fit:'direct' as const,citations:[{ref:1,quote:'手机比卡片机更便携'}]};
  assert.equal(checkedSupport(c,ev,context,[e],[s]),undefined);
  assert.equal(checkedSupport(c,{...ev,objects:['手机']},context,[e],[s]),undefined);
  assert.equal(checkedSupport({...c,statement:'手机便于携带'},{...ev,objects:['手机'],fit:'partial'},context,[e],[s])?.direct,false);
  assert.equal(checkedSupport(c,{...ev,citations:[{ref:1,quote:'出行的选择主要看预算'}]},context,[e],[s]),undefined);
});

test('即使整组材料有多位作者，同一作者提供的两种建议仍不能构成争议',()=>{
  const evidence = ['在相同预算下，应优先选择前者。','在相同预算下，应优先选择后者。','还有一个独立角度。'].map((text,i)=>({id:'e'+i,sourceId:'s'+i,text,kind:'summary' as const}));
  const sources = evidence.map((e,i)=>({id:e.sourceId,author:i === 2 ? '乙':'甲',title:'测试',url:'https://www.zhihu.com',contentKind:'summary' as const,provider:'知乎搜索' as const,retrievedAt:'2026-12-03T00:00:00Z',text:e.text}));
  const claims=evidence.map((e,i)=>({number:i+1,refs:[i+1],statement:e.text,rationale:'示例',condition:''}));
  const sides=evidence.slice(0,2).map((e,i)=>({claim:i+1,ref:i+1,quote:e.text,sharedContext:'相同预算下'}));
  assert.deepEqual(independentSides(sides,claims,evidence,sources),[]);
  sources[1].author='丙';
  assert.deepEqual(independentSides(sides,claims,evidence,sources),[1,2]);
});
