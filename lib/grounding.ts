import type {Evidence, Source} from './contracts';

// Number source fragments on the server. A selected index always resolves to text actually received.
export function partsOf(text:string): string[] {
  const phrases=text.match(/[^，,；;。！？!?]+[，,；;。！？!?]?/gu) ?? [];
  const result:string[]=[];
  let group='';
  for (const phrase of phrases) {
    if (group.length >= 12 || (group && group.length+phrase.length > 75)) {result.push(group.trim());group=''}
    group+=phrase;
  }
  if (group.trim()) result.push(group.trim());
  return result;
}

/** Return the actual substring; never display the model's spelling of a quotation as the source. */
export function locateQuote(source:string, proposed:string): string | undefined {
  const wanted=proposed.trim();
  if (wanted.length < 4) return;
  if (source.includes(wanted)) return wanted;
  const canonical=(ch:string) => ch.normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]/gu,'')
    .replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/。/g,'.');
  let normalized='';
  const offsets:number[]=[];
  for (let i=0;i<source.length;i++) {
    const ch=canonical(source[i]);
    for (let j=0;j<ch.length;j++) {normalized+=ch[j];offsets.push(i)}
  }
  const needle=Array.from(wanted,canonical).join('');
  if (needle.length < 4 || /…|\.\.\./.test(needle)) return;
  const index=normalized.indexOf(needle);
  if (index>=0) return source.slice(offsets[index],offsets[index+needle.length-1]+1);
}

export type ExplicitAdvice = {when:string; action:string; ref:number; target:string; quote:string};
export const premiseLabel=(when:string) => when.replace(/^(?:假如|如果|若|如何)|(?:的话)$/g,'');
export function pairedAdvice(scope:{targets:string[];context:string}, evidence:Evidence[],sources:Source[],contextFits:(text:string,context:string)=>boolean) {
  if (scope.targets.length !== 2 || !scope.context) return [];
  for (const [i,item] of evidence.entries()) {
    const source=sources.find(s=>s.id===item.sourceId);
    if (!source || !contextFits(source.title+' '+item.text,scope.context)) continue;
    if (/[?？]|有人(?:说|主张|认为)|常见误区|据说|然而|但(?:是|其实|我|需)|并非|并不|反驳|不认同|前提是|条件是|还需|还要|必须|并且|而且|同时(?:也|还)?需|难道|岂/.test(item.text)) continue;
    const raw=item.text.match(/[^，,；;。！？!?]+/gu) ?? [];
    const matches:ExplicitAdvice[]=[];
    for (let j=0;j+1<raw.length;j++) {
      const when=raw[j].trim(),action=raw[j+1].trim();
      if (when.length < 4 || when.length > 38 || action.length > 55) continue;
      if (!/^(?:如果|假如|若|当|如需|需要|如何|仅|只|要是)|(?:的话|期间|时)$/.test(when)) continue;
      if (/并且|且需|同时还|除非|只要.*并|无论/.test(when) || !/^(?:建议|推荐|优先|可优先|可考虑|可以考虑|就选|宜选)/.test(action)) continue;
      if (/但|不要|不建议|不宜|以外|除外|否则|还需|并且/.test(action)) continue;
      const named=scope.targets.filter(target=>action.includes(target));
      if (named.length !== 1) continue;
      const start=item.text.indexOf(when);
      const end=item.text.indexOf(action,start+when.length);
      if (end<0) continue;
      matches.push({when,action,ref:i+1,target:named[0],quote:item.text.slice(start,end+action.length)});
    }
    const a=matches[0],b=a && matches.find(v=>v.target!==a.target && v.when!==a.when);
    if (a && b) return [a,b];
  }
  return [];
}
