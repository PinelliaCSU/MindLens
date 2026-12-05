import {z} from 'zod';
import type {Evidence, Source} from './contracts';
import {locateQuote, partsOf} from './grounding';

const positive = z.coerce.number().int().positive();
const terms = z.array(z.string().trim().min(1).max(60)).max(8);
export const scopeSchema = z.object({targets:terms,context:z.string().trim().max(80).nullish().transform(s=>s ?? '')});
export const supportSchema = z.object({claim:positive,objects:terms,
  fit:z.enum(['direct','partial','other']),
  citations:z.array(z.object({ref:positive,part:positive.nullish(),quote:z.string().trim().max(320).nullish()})).min(1).max(12),
  rationaleQuote:z.string().max(320).nullish(),conditionQuote:z.string().max(160).nullish()});
export const sidesSchema = z.array(z.object({claim:positive,ref:positive,quote:z.string().trim().min(4).max(320),sharedContext:z.string().trim().min(3).max(60)})).max(4);

type Scope = z.infer<typeof scopeSchema>;
type Support = z.infer<typeof supportSchema>;
type Candidate = {number:number; refs:number[]; statement:string; rationale:string; condition:string};
const units = '公里|千米|米|小时|分钟|元|人|间|次|台|天|周|年';
function cnNumber(s:string) {
  const values:Record<string,number> = {零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
  if (!/[十百千]/.test(s)) return s.split('').map(c=>values[c]).join('');
  let sum=0, digit=0;
  for (const ch of s) {
    const unit = ({十:10,百:100,千:1000} as Record<string,number>)[ch];
    if (unit) {sum+=(digit||1)*unit;digit=0} else digit=values[ch];
  }
  return String(sum+digit);
}
const normalize = (s: string) => s.normalize('NFKC').replace(/[\s，。、“”‘’「」,]/gu,'').toLowerCase()
  .replace(new RegExp('([〇零一二两三四五六七八九十百千]+)(?='+units+')','g'),cnNumber)
  .replace(/(\d)km\b|(?:千米)/gi,(m,d:string|undefined)=> d ? d+'公里' : '公里');
const contains = (passage: string, term: string) => normalize(passage).includes(normalize(term));
export function coversContext(text:string,context:string) {
  const value=normalize(context).replace(/(?:时|期间)$/,'');
  if (!value) return true;
  const original=normalize(text);
  const amounts=new RegExp('\\d+(?:\\.\\d+)?(?:'+units+')','g');
  const required:string[]=value.match(amounts) ?? [];
  if (!required.length) return original.includes(value);
  const available:string[]=original.match(amounts) ?? [];
  const rest=value.replace(amounts,'');
  return required.every(n=>available.includes(n)) && (!rest || original.includes(rest));
}

export function questionScope(question: string, scope: Scope) {
  const supplied = scope.context && contains(question,scope.context) ? scope.context : '';
  const primary = supplied.split(/只有|主要|偶尔|而且|并且/,1)[0].trim();
  const asksSufficiency = /(?:仅凭|仅靠|仅有|只凭|只靠|只有|单凭|单靠).{1,50}(?:能否|能判断|能保证|足以|就能)/u.test(question);
  const asksComparison = /还是|相比|对比|比较|二选一|哪[个种款项]|两者|区别|差异/u.test(question);
  // A premise and the outcome it should predict are not two competing products.
  const targets = asksSufficiency && !asksComparison ? [] : scope.targets.filter(t => t.length >= 2 && contains(question,t));
  return {targets,context:primary.length >= 2 ? primary : supplied};
}

/** Keep only a reviewed claim with a sentence-level witness for every retained citation. */
export function checkedSupport(c: Candidate, proof: Support | undefined, scope: Scope, evidence: Evidence[],sources: Source[]) {
  if (!proof || proof.fit === 'other') return;
  const citations = proof.citations.flatMap(x => {
    if (!c.refs.includes(x.ref) || !evidence[x.ref-1]) return [];
    const segment=evidence[x.ref-1].text;
    const quote=x.part ? partsOf(segment)[x.part-1] : x.quote ? locateQuote(segment,x.quote) : undefined;
    return quote ? [{ref:x.ref,quote}] : [];
  });
  if (!citations.length || citations.length !== proof.citations.length) return;
  const refs = [...new Set(citations.map(x => x.ref))];
  const citedSources = sources.filter(s => refs.some(n => evidence[n-1].sourceId === s.id));
  // Source context can resolve an abbreviation in the witness. It cannot create a witness.
  const naming = citedSources.map(s => s.title+' '+s.text).join(' ');
  if (scope.targets.length >= 2) {
    if (!proof.objects.length || proof.objects.some(object => !scope.targets.some(t => contains(t,object) || contains(object,t)))) return;
    if (proof.objects.some(object => !contains(naming,object) && !scope.targets.some(t => contains(object,t) && contains(naming,t)))) return;
    if (citedSources.some(s=>/还是|相比|比较|对比|[Vv][Ss]/.test(s.title) && scope.targets.some(t=>contains(s.title,t)) && !scope.targets.every(t=>contains(s.title+' '+s.text,t)))) return;
  }
  const contextCovered = !scope.context || citedSources.some(s => coversContext(s.title+' '+refs.filter(n=>evidence[n-1].sourceId===s.id).map(n=>evidence[n-1].text).join(' '),scope.context));
  if (!contextCovered && [c.statement,c.rationale,c.condition].some(s => contains(s,scope.context))) return;
  const certified = (quote:string | null | undefined) => quote ? refs.map(n => locateQuote(evidence[n-1].text,quote)).find(Boolean) : undefined;
  const direct=proof.fit==='direct' && contextCovered;
  if (!direct) {
    // A general observation should not acquire an extra feature, product or user scenario
    // when lifted into a new context. Keep a compact, attributed statement from its source.
    const named = (s:string) => !scope.targets.length || scope.targets.some(t=>contains(s,t));
    const supported=citations.flatMap(v=>{
      const text=evidence[v.ref-1].text;
      const start=text.indexOf(v.quote);
      const sentenceStart=Math.max(text.lastIndexOf('。',start-1),text.lastIndexOf('；',start-1),text.lastIndexOf('？',start-1))+1;
      const stop=text.slice(start+v.quote.length).search(/[。；！？]/);
      const sentence=text.slice(sentenceStart,stop<0 ? text.length : start+v.quote.length+stop+1).trim();
      if (sentence.length<=68 && named(sentence) && !/[?？]$/.test(sentence)) return [{excerpt:sentence,witness:v}];
      let short=v.quote.trim().replace(/^[但而，,]+|[，,；;：:]$/g,'');
      const detail=short.split(/[：:]/).at(-1);
      if (detail && detail.length>=8 && named(detail)) short=detail;
      return short.length>=8 && named(short) && !/[?？]$/.test(short) ? [{excerpt:short,witness:v}] : [];
    });
    if (!supported.length) return;
    // Prefer a source's explicit limit when it is among the reviewed witnesses.
    const selected = supported.find(s=>/(?:不够|还取决于|还需要|还得|不能仅凭|不足以)/u.test(s.excerpt)) ?? supported[0];
    const excerpt=selected.excerpt.replace(/[。；;]$/,'');
    return {refs:[selected.witness.ref],citations:[selected.witness],statement:'一份检索摘要提到，'+excerpt+'。',rationale:'这条材料只说明所引片段里的经验。它没有直接验证问题中的完整情境。',
      condition:'',direct:false};
  }
  const rationale = certified(proof.rationaleQuote) ? c.rationale : '检索摘要提到：'+citations[0].quote;
  const condition = certified(proof.conditionQuote) || (c.condition && refs.some(n => evidence[n-1].text.includes(c.condition)) ? c.condition : '');
  return {refs, citations,statement:c.statement, rationale,condition,direct};
}

/** A positive state cannot silently assume a second independent premise. */
export function missingPremise(label: string, assumptions: string[],citations: string[]) {
  const option = normalize(label);
  const extra = assumptions.some(a => !/^(?:无|无额外假设|无需额外假设|无额外前提|无其他假设)[。.]?$/.test(a) && !option.includes(normalize(a)));
  if (extra) return true;
  return citations.some(text => text.split(/[。！？；;]/).some(sentence => {
    const pos = sentence.indexOf(label);
    if (pos < 0) return false;
    const joint = sentence.match(/(?:并且|同时(?:还|也)?需要|且(?:还)?(?:需|要))\s*([^，,。；;]{2,32})/);
    return joint !== null && !option.includes(normalize(joint[1]));
  }));
}

/** Use an independently checked complete if–then quotation, even if the model invented an extra assumption. */
export function explicitConsequence(label:string, quotes:string[]) {
  for (const quote of quotes) {
    const pattern = /(?:如果|若|只要|假如)([^，,。！？；;]{2,32})[，,]\s*(?:或[^，,。！？；;]{2,30}[，,]\s*)?([^。！？；;]{4,100})/gu;
    for (const link of quote.matchAll(pattern)) {
      if (normalize(link[1]) !== normalize(label) || /[，,]|并且|还需|同时|只有|除非|若|如果|必须/.test(link[2])) continue;
      if (/适配|适合|优先|建议|可(?:以|考虑)|更好|更高|更低|选择|无需/.test(link[2])) return link[2];
    }
  }
}

// The quoted premise must introduce a recommendation immediately, in its own source.
export function adviceAfterCondition(condition:string, passage:string) {
  if (condition.length < 3 || condition.length > 38) return;
  const at=passage.indexOf(condition);
  if (at < 0) return;
  if (/(?:并且|而且|还须|还要|同时|且)\s*$/.test(passage.slice(0,at))) return;
  const tail=passage.slice(at+condition.length);
  const match=tail.match(/^(?:的话|时)?[，,]\s*(?:[或或者][^，,。！？]{2,26}[，,]\s*)?((?:建议|优先|可优先|可以|可考虑|推荐|就选|则选)[^，,。！？；;]{3,65})/);
  if (!match || /同时|还要|并且|必须|除非|如果/.test(match[1])) return;
  return match[1];
}

/** A dispute needs two opposing, located statements from independent voices. */
export function independentSides(sides: z.infer<typeof sidesSchema>, claims: Candidate[], evidence: Evidence[],sources: Source[]) {
  const valid = sides.flatMap(side => {
    const claim = claims.find(c => c.number === side.claim && c.refs.includes(side.ref));
    const witness = evidence[side.ref-1];
    if (!claim || !witness?.text.includes(side.quote) || !witness.text.includes(side.sharedContext)) return [];
    const author = sources.find(s => s.id === witness.sourceId)?.author?.trim();
    if (!author || /^(匿名用户|知乎用户|匿名)$/.test(author)) return [];
    return [{claim:side.claim,source:witness.sourceId,author,quote:normalize(side.quote),context:normalize(side.sharedContext)}];
  });
  for (let i=0;i<valid.length;i++) {
    const first = valid[i];
    const other = valid.slice(i+1).find(v => v.claim !== first.claim && v.author !== first.author && v.source !== first.source && v.quote !== first.quote && v.context === first.context);
    if (other) return [first.claim,other.claim];
  }
  return [];
}

export function readerText(text: string) {
  return text.replace(/\brefs?\s*(?:\[?[\d,，\s]+\]?)?/gi,'所引摘要').replace(/(?:片段|编号)\s*[0-9]+(?:[、，,和及\s]+[0-9]+)*/g,'所引摘要');
}
