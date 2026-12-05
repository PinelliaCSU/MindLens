import {z} from 'zod';
import type {Analysis, Applicability, Claim, ConditionDefinition} from './contracts';
import {AnalysisError, ask, digest, localServiceEnv, MODEL, search, type Material, type ServiceEnv} from './zhihu';
import {adviceAfterCondition, checkedSupport, coversContext, explicitConsequence, independentSides, missingPremise, questionScope, readerText, scopeSchema, sidesSchema, supportSchema} from './support';
import {pairedAdvice, partsOf, premiseLabel, type ExplicitAdvice} from './grounding';

const phrase = z.string().trim().min(1).max(500);
const index = z.preprocess(value=>{
  if (typeof value !== 'string') return value;
  const match=value.trim().match(/^(?:(?:ref|片段)\s*)?([1-9]\d*)$/i);
  return match ? Number(match[1]) : value;
},z.number().int().positive());
const optionalNote = (fallback:string) => z.string().trim().max(500).nullish().transform(value=>value || fallback);
const candidate = z.object({
  statement: phrase, rationale: phrase, refs: z.array(index).min(1).max(8),
  condition: z.string().trim().max(240).nullish().transform(s=>s ?? ''),
  limitation: optionalNote('目前仅能依据这组摘要判断。'),
});
const extraction = z.object({
  scope:scopeSchema,
  claims: z.array(z.unknown()).max(10).transform((raw,ctx)=>{
    const valid=raw.flatMap(item=>{
      const parsed=candidate.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
    if (raw.length && !valid.length) {
      ctx.addIssue({code:'custom',message:'没有结构完整的候选观点'});
      return z.NEVER;
    }
    // Review assigns fresh candidate numbers later. Source reference numbers stay untouched.
    return valid;
  }),
  dimension: z.object({label: phrase, options: z.tuple([phrase, phrase]), anchors: z.tuple([z.string().max(60),z.string().max(60)]).nullish()}).nullable().catch(null),
});
const review = z.object({
  accepted: z.array(index).max(4), summary: phrase.catch(''),
  kind: z.enum(['fact','value','condition','uncertain','none']).catch('none'),
  tensions: z.array(index).max(4).catch([]),
  proofs:z.array(supportSchema).max(4),
  sides:sidesSchema.catch([]),
  premise: z.object({claim:index, id:index}).nullable().catch(null),
  rows: z.array(z.object({
    option: index, claim: index, status: z.enum(['更值得参考','参考价值降低','暂不能判断']),
    reason: phrase, refs: z.array(index).max(8), assumption: z.string().max(300).nullish().transform(s=>s ?? ''), missing: optionalNote('使用情境是否符合材料给出的前提？'),
  })).max(8).catch([]),
});
const pairReview = z.object({confirmed:z.array(index).max(2).refine(ids=>ids.every(id=>id===1 || id===2) && new Set(ids).size===ids.length)});
const extractTask = '你是资料编目员。依据主题和编号摘要片段，挑出1到3个真正回应问题的不同主张，观点可兼容。只见提问、无关信息或证据不足时，claims=[]，dimension=null。不要以提问者的描述冒充回答者立场。仔细检查转折和否定。简洁转述，每条主张、理由必须由本条所列 refs 的文字直接支持，refs 只填材料片段的整数编号。条件 condition 仅填摘要明说的适用前提，否则为空串。limitation 写资料解释不了什么。如果同一组材料支持某个真实差异，dimension 选一个短名称、两个具体互斥处境；无法支持则 null。';
const extractShape = '{"scope":{"targets":["从用户问题逐字复制待比较对象的最短可区分名词，未比较则为空数组"],"context":"问题的主要使用场景或人群原词，通常2–6字，如无具体场景则空字符串"},"claims":[{"statement":"一句主张","rationale":"有材料支持的理由","refs":[1],"condition":"来源明说的前提，可为空串","limitation":"局限"}],"dimension":{"label":"短标题","options":["处境一","处境二"],"anchors":["从所列片段逐字复制的处境一短语，含否定等关键限定","同样逐字复制处境二短语；没有就留空"]}}';
const reviewTask = '逐个审查候选观点的 statement、rationale、condition，只有所列 refs 的摘要能支撑整项，并且没有扭曲转折、否定或把个案当普遍结论时，才将该观点的整数编号纳入 accepted。summary 用一句中文概括通过复核的观点在哪些地方有分歧或共识，不提未通过复核者。tensions 只列确有实质分歧的 accepted 编号，否则 []，kind=none。若给了 dimension，针对两个处境（option 取1或2）和每个 accepted 观点（claim 取整数编号），分别作系统适用性分析；不能改写原观点。每行 refs 只能选该观点已列出的片段编号，reason 说清该处境与具体证据之间的关系。缺乏直接联系则 status=暂不能判断；不能以一种处境的证据为另一种反面结论。assumption 写系统推断前提，没有则为空，missing 写仍需向使用者或原文确认的信息。没有维度 rows=[]。';
const reviewShape = '{"accepted":[1],"proofs":[{"claim":1,"objects":["实际作出建议或比较的对象，使用材料中具体类别名"],"fit":"direct 或 partial 或 other","rationaleQuote":"逐字摘取支撑理由的连续短句","conditionQuote":"若材料明说适用前提，复制其完整连续前提，否则空字符串","citations":[{"ref":1,"part":1}]}],"summary":"一句中文概括具体取舍","kind":"fact/value/condition/uncertain/none 五选一","tensions":[],"sides":[],"premise":null,"rows":[{"option":1,"claim":1,"status":"更值得参考/参考价值降低/暂不能判断 三选一","reason":"给读者的理由，不写编号、refs等标记","refs":[1],"assumption":"","missing":"还需确认什么"}]}';
const scopeTask = '先确定提问的精确比较对象、用途与人群。区别外形相近的器材或商品类别，不得把第三种产品的优缺点用于题中二者；区别不同的应用场景。材料只给出通用属性时如实限定为一般信息，不得把提问中的场景写成作者经验，或把来源中的另一种生活场景作为用户选项。';
const proofTask = '对每个 accepted 在 proofs 填其实际比较或推荐的具体 objects（不得代换为题目中的别称）和支持核心主张、理由与条件的精准短句。每条只列实际支撑主张的子句编号，保留必要的否定、转折与前提。理由另用 rationaleQuote 核对，来源明确前提用 conditionQuote 逐字定位，缺少时留空，禁止扩大原意或漏掉须同时满足的内容。fit=direct 表示对象与场景直接吻合，partial 表示仅有相关的一般属性，other 表示比较对象换了或仅涉及另一个情境，other 不应 accepted。若不同作者明确在同对象、同条件上给出相反建议，在 sides 填两项 {claim,ref,quote,sharedContext}，quote 逐字直接表达各自相反方向；sharedContext 必须是两份材料均实际出现的相同具体适用条件短语，不能只填比较对象名，没有相同条件的证据则不报分歧。不同条件下分别给建议或同一作者权衡利弊均不可算争议，此时 sides=[]、tensions=[]。若前提是 A 并且 B，读者只确认 A 时一定判暂不能判断，不替用户确认 B。';
const limits = ['只核对本次检索返回的有限摘要。来源排序和观点数量不能代表社区整体，也不能衡量结论正确率。'];

export type Stage = 'search' | 'analyze' | 'verify';

async function reviewSourcePair(
  draft: Omit<Analysis,'summary'>, pair: ExplicitAdvice[], materials: Material, signal: AbortSignal, environment: ServiceEnv,
): Promise<Analysis> {
  const evidence=materials.evidence[pair[0].ref-1];
  const source=materials.sources.find(s=>s.id===evidence?.sourceId);
  if (!source || !evidence || pair.some(p=>p.ref!==pair[0].ref || !evidence.text.includes(p.quote))) {
    throw new AnalysisError('INVALID_MODEL','dangling-refs');
  }
  const choices=pair.map((p,i)=>({id:i+1,object:p.target,condition:p.when,action:p.action,quote:p.quote}));
  const {confirmed}=await ask(
    '请逐项核对这两条从同一份知乎检索摘要定位的条件建议。仅确认对象属于提问所比较的具体对象、处境符合提问范围、完整前提和建议均在原句、确为该材料提出的做法，且上下文未否定或反驳它的条目。留意反问、转述、同名不同物、额外前提和含混指代。任何一点不能确认就排除该编号。两项都不能确认就返回空数组。只返回确认的整数编号，绝不改写观点或猜测来源。',
    {question:draft.question,source:{title:source.title,author:source.author,summary:source.text},choices},
    '结构示例：{"confirmed":[]}。数组只写通过核对的整数编号，两项都通过就填写 1 和 2。',pairReview,signal,environment);
  const accepted=choices.filter(c=>confirmed.includes(c.id));
  if (!accepted.length) return {...draft,summary:'这份摘要中两项建议的对象或完整适用条件没有通过复核。'};
  const claims:Claim[]=accepted.map(p=>({id:'c'+p.id,statement:premiseLabel(p.condition).replace(/时$/,'')+'时，'+p.action+'。',
    rationale:'检索摘要把这项建议直接放在该处境下。',conditions:[{kind:'explicit',text:p.condition}],evidenceIds:[evidence.id],
    limitations:'仅能核对这份摘要里的建议；其他情境还需要独立材料。'}));
  const conditionDefinitions:ConditionDefinition[]=accepted.length===2 ? [{id:'d1',label:'材料比较的两种处境',options:accepted.map(p=>({
    id:'o'+p.id,label:premiseLabel(p.condition),outcomes:claims.map(claim=>{
      const selected=claim.id==='c'+p.id;
      return {claimId:claim.id,before:'未设个人条件',after:selected?'更值得参考':'暂不能判断',
        reason:selected?'检索摘要在这一处境下明确提出：'+p.action+'。':'这条建议讨论的是另一种处境，现有材料无法确认其在当前条件下的适用性。',
        evidenceIds:selected?[evidence.id]:[],assumptions:[],remainingQuestions:['你的实际情况是否还有摘要未提到的限制？']};
    }),
  }))}] : [];
  const summary=claims.length===2 ? '同一份材料分别讨论了两种处境。'+claims.map(c=>c.statement).join(' ') : claims[0].statement;
  return {...draft,claims,conditionDefinitions,summary,evidence:[evidence],sources:draft.sources.map(s=>s.id===source.id?{...s,text:evidence.text}:s),
    coverageLimits:conditionDefinitions.length ? draft.coverageLimits : [...draft.coverageLimits,'仅一项条件建议通过复核，无法对比两种处境。']};
}

// Applicability is a relation between THIS setting and THIS claim. Sharing a topic is insufficient.
export function withEvidenceAnchor(row: Applicability, label: string, citations: string[]): Applicability {
  const normalize = (s: string) => s.replace(/[\s，。、“”‘’「」]/gu, '').toLowerCase();
  const anchor = normalize(label);
  const grounded = anchor.length >= 3 && citations.some(text => {
    const passage = normalize(text);
    const offset = passage.indexOf(anchor);
    if (offset < 0) return false;
    return !/(没有|没|不|并非|缺乏|无需|并不|无)$/.test(passage.slice(0,offset));
  });
  if (row.after === '暂不能判断') return row;
  if (grounded && !missingPremise(label,row.assumptions,citations)) return row;
  if (grounded) return {...row,after:'暂不能判断',reason:'材料还列出了其他适用前提。只改变当前这一项，无法确认其余前提也已满足。'};
  return {...row, after:'暂不能判断', reason:'这条观点的关联摘要没有直接交代所选处境，现有证据不足以判定参考价值的变化。',
    assumptions:[], remainingQuestions:['需要能将这项处境与该观点直接联系起来的材料。']};
}

export async function analyze(question: string, signal: AbortSignal, stage: (s: Stage) => void, environment = localServiceEnv()): Promise<Analysis> {
  stage('search');
  const materials = await search(question, signal, environment);
  try {
    return await interpret(question, materials, signal, stage, environment);
  } catch (error) {
    if (error instanceof AnalysisError && error.code !== 'CANCELLED') {
      error.retrieval = {question, sources:materials.sources.map(s => ({...s, text:s.text.slice(0,210)}))};
    }
    throw error;
  }
}

export async function interpret(question: string, materials: Material, signal: AbortSignal, stage: (s: Stage) => void, environment = localServiceEnv()): Promise<Analysis> {
  const {sources, evidence} = materials;
  const draft = {
    question, sourceSetId: 'set-' + await digest(JSON.stringify(sources.map(s => [s.id, s.text]))), mode: 'live' as const,
    sources: sources.map(source => ({...source, text: source.text.slice(0, 110)})), generatedAt: new Date().toISOString(),
    coverageLimits: [...limits], evidence: [], claims: [], disagreements: [], conditionDefinitions: [],
  };
  // A self-named method needs a witness for the method itself. Similar topics alone
  // cannot establish its effectiveness; this check doesn't consume a model call.
  const namedMethod=question.match(/(?:自拟|自创|我起名|我命名)(?:的|为|叫)?\s*[“「『"]([^”」』"\n]{2,40})[”」』"]/u)?.[1];
  const evaluatingMethod=/(?:能否|是否|有用|效果|有效|管用|能.{1,35}[吗么])/u.test(question) && !/(?:相似|类似|别称|借鉴|替代方法)/u.test(question);
  if (namedMethod && evaluatingMethod && !sources.some(s => (s.title+' '+s.text).includes(namedMethod))) {
    stage('verify');
    return {...draft,summary:'本次检索的材料没有提到你命名的“'+namedMethod+'”，无法据此判断这项方法的效果。'};
  }
  const snippets = evidence.map((ev, i) => ({
    ref: i + 1, source:ev.sourceId, title: sources.find(s => s.id === ev.sourceId)?.title, text: ev.text,
  }));
  stage('analyze');
  const proposed = await ask(extractTask + scopeTask + ' 条件选项要能被证据逐字定位：尽量从片段连续复制3–16字，表示读者已有的基础、资源、约束或目标，保留否定，不能把两种候选方案本身当处境。至少一个选项必须能从证据原词找到，否则 dimension=null。个人经验始终标明个人叙述，禁止将个案扩张为普遍优劣。', {topic: question, snippets}, extractShape, extraction, signal, environment);
  const scope = questionScope(question,proposed.scope);
  const pair = pairedAdvice(scope,evidence,sources,coversContext);
  const proposedValid = proposed.claims.filter(c=>c.refs.every(ref=>Boolean(evidence[ref-1])));
  if (proposed.claims.length && !proposedValid.length && !pair.length) throw new AnalysisError('INVALID_MODEL','dangling-refs');
  const candidates = proposedValid.slice(0,4).map((claim,i)=>({...claim,number:i+1,refs:[...new Set(claim.refs)]}));
  stage('verify');
  if (pair.length===2) return reviewSourcePair(draft,pair,materials,signal,environment);
  if (!candidates.length) return {...draft, summary: '现有摘要不足以提取能够核对的观点。'};
  const used = new Set(candidates.flatMap(c => c.refs));
  const dimension = proposed.dimension ? {
    label:proposed.dimension.label, options:proposed.dimension.options.map((label,i) => {
      const quote = proposed.dimension?.anchors?.[i]?.trim();
      return quote && quote.length >= 3 && quote.length <= 26 && !/是不是|是否|需不需要|有没有|能否|[?？]/.test(quote) && [...used].some(n => evidence[n-1].text.includes(quote)) ? quote : label;
    })
  } : null;
  const premises: {id:number; ref:number; when:string; then:string}[] = [];
  for (const snippet of snippets.filter(s => used.has(s.ref))) {
    for (const m of snippet.text.matchAll(/((?:如果|若|只要|一旦|假如)[^，,。！？；;\n]{2,30})[，,]\s*([^。！？；;\n]{4,100})/gu)) {
      premises.push({id:premises.length+1,ref:snippet.ref,when:m[1],then:m[2]});
    }
  }
  const reviewSnippets=snippets.filter(s=>used.has(s.ref)).map(s=>({ref:s.ref,source:s.source,title:s.title,parts:partsOf(s.text).map((text,i)=>({part:i+1,text}))}));
  const verified = await ask(reviewTask + proofTask + ' 在 proofs.citations 只填 {ref,part} 整数，part 是该 ref 的已编号原文子句，不能凭空编序号，不必复写其文字。objects 填被比较的物品或方案名，不填用途与情境。每个 sourceAdvice 也是候选，需按材料确认是作者本人在该完整处境下给出的建议。仅有兼容性不证明更适用；只改变选项指定的维度。非未知行的 refs 必须包含所选处境的原词。premises 为摘要条件句，只有完整前提直接支持做法才填 premise，否则 null。', {topic: question,scope,snippets:reviewSnippets,candidates,dimension,premises}, reviewShape, review, signal, environment);
  const validIndices = (ns: number[]) => ns.every(n => candidates[n-1] !== undefined);
  if (!validIndices(verified.accepted)) throw new AnalysisError('INVALID_MODEL');
  const retained = candidates.flatMap(c => {
    if (!verified.accepted.includes(c.number)) return [];
    const proof=verified.proofs.find(p=>p.claim===c.number);
    const support = checkedSupport(c,proof,scope,evidence,sources);
    if (!support) return [];
    const unsupportedAbsolutes = (c.statement + c.rationale).match(/全面优于|全面领先|全面碾压|一定成功|必然成功|毫无风险|百分之百/g) ?? [];
    return unsupportedAbsolutes.every(term => support.refs.some(n => evidence[n-1].text.includes(term))) ? [{...c,...support}] : [];
  });
  if (!retained.length) return {...draft, summary: '逐条复核后，现有摘要没有充分支持候选观点。'};
  const claims: Claim[] = retained.map(c => {
    const linked = c.refs.map(r => evidence[r-1]);
    const individual = new Set(linked.map(e => e.sourceId)).size === 1 && linked.some(e => /我|本人|个人|亲测|亲身|感受|体验/.test(e.text));
    return {id: 'c' + c.number, statement: individual && c.direct ? '这位分享者认为，' + c.statement : c.statement, rationale: readerText(c.rationale),
    conditions: c.condition ? [{kind:'explicit', text:c.condition}] : [],
    limitations: (!c.direct && scope.context ? '这份材料没有直接验证你提出的“'+scope.context+'”处境。' : '')+readerText(c.limitation), evidenceIds: c.refs.map(r => evidence[r-1].id),
  }});
  const conditionDefinitions: ConditionDefinition[] = [];
  if (dimension && dimension.options[0] !== dimension.options[1]) {
    const options = dimension.options.map((label, i) => {
      const outcomes: Applicability[] = retained.map(c => {
        const rows = verified.rows.filter(r => r.claim === c.number && r.option === i + 1);
        if (rows.length !== 1 || rows[0].refs.some(ref=>!c.refs.includes(ref)) || (rows[0].status!=='暂不能判断' && !rows[0].refs.length)) return {claimId:'c'+c.number,before:'未设个人条件',after:'暂不能判断',reason:'复核没有给出这个处境下可单独核对的变化。',evidenceIds:[],assumptions:[],remainingQuestions:['需要该处境下的直接证据。']};
        const row = rows[0];
        const refs = [...new Set(row.refs.filter(n => c.refs.includes(n)))];
        const directQuotes = c.citations.filter(v=>refs.includes(v.ref)).map(v=>v.quote);
        const consequence = c.direct && row.status === '更值得参考' ? explicitConsequence(label,directQuotes) : undefined;
        if (consequence) return {claimId:'c'+c.number,before:'未设个人条件',after:'更值得参考',reason:'你选择的处境满足摘要中明确给出的前提。材料接着指出，'+consequence+'。',evidenceIds:refs.map(n=>evidence[n-1].id),assumptions:[],remainingQuestions:[readerText(row.missing)]};
        return withEvidenceAnchor({claimId:'c' + c.number, before:'未设个人条件', after:c.direct ? row.status : '暂不能判断', reason:c.direct ? readerText(row.reason) : '材料所讨论的情境与本题范围尚未直接对应。',
          evidenceIds:refs.map(r => evidence[r-1].id), assumptions:row.assumption ? [readerText(row.assumption)] : [], remainingQuestions:[readerText(row.missing)]}, label, refs.map(n => evidence[n-1].text));
      });
      return {id:'o' + (i+1), label, outcomes};
    });
    if (options[0].outcomes.some((row, i) => row.after !== options[1].outcomes[i].after)) {
      conditionDefinitions.push({id:'d1',label:dimension.label,options});
    }
  }
  // Where two genuinely different settings cannot be compared, the user may still
  // test a single explicit premise. The converse of a conditional is never assumed.
  const selected = verified.premise;
  const link = selected ? premises.find(p => p.id === selected.id) : undefined;
  if (!conditionDefinitions.length && link && selected) {
    const item = evidence[link.ref-1];
    const target = retained.find(c => c.number === selected.claim && c.direct && c.refs.includes(link.ref));
    const when = link.when.trim();
    const then = link.then.trim();
    const offset = item?.text.indexOf(when) ?? -1;
    const tail = offset >= 0 ? item.text.slice(offset + when.length).trimStart() : '';
    if (target && /^(如果|若|当|只要|一旦|假如|对于)/.test(when) && when.length >= 5 && when.length <= 32 &&
        then.length >= 4 && !/(?:并且|同时(?:还|也)?需|且(?:还)?[要需])/.test(then) && /^[，,:：、）)]/.test(tail) && tail.replace(/^[，,:：、）)\s]+/,'').startsWith(then)) {
      conditionDefinitions.push({id:'d1',label:'材料中明确提到的前提',options:[true,false].map(met => ({
        id:met ? 'o1' : 'o2',label:met ? when.replace(/^(如果|假如|只要|若)/,'') : '我不满足这项前提',
        outcomes:retained.map(c => ({
          claimId:'c'+c.number,before:'未设个人条件', after:met && c.number === target.number ? '更值得参考' : '暂不能判断',
          reason:c.number !== target.number ? '复核通过的条件句支持另一条观点，无法据此确定这条观点的变化。' :
            met ? '你选的处境满足摘要明说的前提，材料在这项前提下提出：' + then :
            '摘要解释了满足该前提时的做法。缺少这个前提时，无法从同一句话推出相反结论。',
          evidenceIds:c.number === target.number ? [item.id] : [], assumptions:[],
          remainingQuestions:[c.number === target.number ? '你的具体情境与这份材料还有哪些差异？' : '这条观点是否有直接讨论该前提的材料？'],
        })),
      }))});
    }
  }
  if (!conditionDefinitions.length) {
    const controls = retained.flatMap(c => {
      if (!c.direct || !c.condition) return [];
      for (const ref of c.refs) {
        const advice=adviceAfterCondition(c.condition,evidence[ref-1].text);
        if (advice) return [{claim:c.number,ref,condition:c.condition,advice}];
      }
      return [];
    });
    // Use the model's shared decision dimension only when at least one concrete source
    // independently supplies both alternative antecedents and their recommendations.
    const first = controls[0];
    const second = first && controls.find(c=>c.claim!==first.claim && c.condition!==first.condition && c.ref===first.ref && c.advice!==first.advice);
    if (first && second) {
      conditionDefinitions.push({id:'d1',label:'材料比较的两种处境',options:[first,second].map((active,i)=>({
        id:'o'+(i+1),label:premiseLabel(active.condition),
        outcomes:retained.map(c=>({claimId:'c'+c.number,before:'未设个人条件',after:c.number===active.claim ? '更值得参考' : '暂不能判断',
          reason:c.number===active.claim ? '摘要在这个前提下直接提出：'+active.advice+'。' : '当前选择对应另一项建议，不能据此推定这条观点适用。',
          evidenceIds:c.number===active.claim ? [evidence[active.ref-1].id] : [],assumptions:[],remainingQuestions:['实际使用条件是否还有材料未提到的限制？']})),
      }))});
    }
  }
  const refs = new Set(claims.flatMap(c => c.evidenceIds));
  const linkedEvidence = evidence.filter(e => refs.has(e.id));
  const claimIds = independentSides(verified.sides,retained.filter(c => c.direct && verified.tensions.includes(c.number)),evidence,sources).map(n => 'c'+n);
  const citedSources = new Set(linkedEvidence.map(e => e.sourceId));
  const distinctVoices = new Set(sources.filter(s => citedSources.has(s.id)).map(s => s.author || s.id));
  const oneVoice = citedSources.size === 1 || distinctVoices.size === 1;
  const hasDispute = !oneVoice && verified.kind !== 'none' && Boolean(verified.summary) && claimIds.length >= 2;
  const summary = hasDispute ? readerText(verified.summary) : claims.length === 1 ? claims[0].statement :
    (oneVoice ? '同一来源或署名提出了几种取舍。' : '材料中有两项可以分别核对的建议。') + claims.slice(0,2).map(c => c.statement).join(' ');
  return {...draft, claims, evidence:linkedEvidence,
    sources: draft.sources.map(s => ({...s, text:linkedEvidence.filter(e => e.sourceId === s.id).map(e => e.text).join(' … ') || s.text})),
    conditionDefinitions, summary,
    disagreements: hasDispute ? [{id:'g1',claimIds,kind:verified.kind === 'none' ? 'uncertain' : verified.kind,explanation:summary}] : [],
    coverageLimits: limits,
  };
}

export const pipelineVersion = MODEL + '/review-6';
