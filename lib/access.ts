import type {Analysis} from './contracts';
import {AnalysisError} from './zhihu';
import {pipelineVersion} from './analysis';

// One process, one cache. Upstream quota checks still run for every external paid-capable call.
const state = {
  active: 0, dailyCount: 0, day: '', hits: new Map<string, number[]>(),
  cache: new Map<string, {expires: number; analysis: Analysis}>(),
};
const cacheKey = (question: string) => pipelineVersion + '/' + question;

export function recent(question: string, now = Date.now()): Analysis | undefined {
  const entry = state.cache.get(cacheKey(question));
  if (entry && entry.expires > now) return {...entry.analysis, mode:'cache'};
}

export function remember(question: string, analysis: Analysis) {
  if (state.cache.size >= 24) {
    const oldest = state.cache.keys().next().value;
    if (oldest) state.cache.delete(oldest);
  }
  state.cache.set(cacheKey(question), {analysis,expires:Date.now()+10*60_000});
}

export function reserve(client: string, now = Date.now()) {
  const day = new Date(now + 8*3600_000).toISOString().slice(0,10);
  if (state.day !== day) {
    state.dailyCount = 0;
    state.day = day;
  }
  for (const [key, times] of state.hits) {
    if (times[times.length-1] <= now-60_000) state.hits.delete(key);
  }
  const key = client;
  const times = (state.hits.get(key) ?? []).filter(t => t > now-60_000);
  if (times.length >= 3 || state.active >= 2) throw new AnalysisError('BUSY');
  if (state.dailyCount >= 35) throw new AnalysisError('QUOTA');
  state.hits.set(key,[...times,now]);
  state.active++;
  state.dailyCount++;
  return () => {state.active--};
}

