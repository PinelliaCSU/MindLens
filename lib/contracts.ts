import * as z from 'zod/mini';

const text = z.string();
const texts = z.array(text);
const materialKind = z.enum(['summary', 'paraphrase']);
const source = z.object({
  id: text, provider: z.enum(['知乎搜索', '交互示例']), title: text, url: text,
  author: z.optional(text), retrievedAt: text, contentKind: materialKind, text,
});
const evidence = z.object({ id: text, sourceId: text, text, kind: materialKind });
const claim = z.object({
  id: text, statement: text, rationale: text, evidenceIds: texts,
  conditions: z.array(z.object({ text, kind: z.enum(['explicit', 'inferred']) })),
  limitations: text,
});
const applicability = z.object({
  claimId: text, before: text, after: z.enum(['更值得参考', '参考价值降低', '暂不能判断']),
  reason: text, evidenceIds: texts, assumptions: texts, remainingQuestions: texts,
});
const condition = z.object({
  id: text, label: text,
  options: z.array(z.object({ id: text, label: text, outcomes: z.array(applicability) })),
});
const disagreement = z.object({
  id: text, claimIds: texts, kind: z.enum(['fact', 'value', 'condition', 'uncertain']), explanation: text,
});

export const analysisSchema = z.object({
  scenarioTitle: z.optional(text),
  question: text, sourceSetId: text, sources: z.array(source), evidence: z.array(evidence),
  claims: z.array(claim), summary: text, disagreements: z.array(disagreement),
  conditionDefinitions: z.array(condition), coverageLimits: texts, generatedAt: text,
  mode: z.enum(['live', 'replay', 'example', 'cache']),
});
export type Source = z.infer<typeof source>;
export type Evidence = z.infer<typeof evidence>;
export type Claim = z.infer<typeof claim>;
export type Applicability = z.infer<typeof applicability>;
export type ConditionDefinition = z.infer<typeof condition>;
export type Analysis = z.infer<typeof analysisSchema>;

export const analysisEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stage'), stage: z.enum(['search', 'analyze', 'verify']) }),
  z.object({ type: z.literal('result'), analysis: analysisSchema }),
  z.object({ type: z.literal('error'), code: text, message: text,
    retrieval: z.optional(z.object({ question: text, sources: z.array(source) })) }),
]);
export type AnalysisEvent = z.infer<typeof analysisEventSchema>;
