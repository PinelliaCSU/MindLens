import {analyze} from './analysis';
import {recent, remember, reserve} from './access';
import type {AnalysisEvent} from './contracts';
import {AnalysisError, digest, type ServiceEnv} from './zhihu';

const streamHeaders = {'Content-Type':'application/x-ndjson; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'X-Accel-Buffering':'no'};
const encoder = new TextEncoder();
const frame = (event: AnalysisEvent) => encoder.encode(JSON.stringify(event) + '\n');
function failure(error: unknown, status: number) {
  const safe = error instanceof AnalysisError ? error : new AnalysisError('UPSTREAM');
  return Response.json({type:'error',code:safe.code,message:safe.message}, {status, headers:{'Cache-Control':'no-store'}});
}

async function getQuestion(request: Request) {
  if (!request.body || !request.headers.get('content-type')?.includes('application/json')) throw new AnalysisError('INPUT');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 2048) {
        await reader.cancel();
        throw new AnalysisError('INPUT');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {bytes.set(chunk,offset); offset += chunk.length}
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    const question = typeof payload?.question === 'string' ? payload.question.trim().replace(/\s+/g,' ') : '';
    if (question.length < 2 || question.length > 200) throw new AnalysisError('INPUT');
    return {question,fresh:payload.fresh === true};
  } finally {reader.releaseLock()}
}

export async function analyzeRequest(request: Request, environment: ServiceEnv, client: string) {
  let input: {question:string; fresh:boolean};
  try {input = await getQuestion(request)} catch {return failure(new AnalysisError('INPUT'), 400)}
  const {question,fresh} = input;
  const cached = !fresh && recent(question);
  if (cached) return new Response(frame({type:'result',analysis:cached}), {headers:streamHeaders});
  let release: () => void;
  try {

    release = reserve(await digest(client));
  } catch (error) {return failure(error,429)}

  const controller = new AbortController();
  const signal = AbortSignal.any([request.signal,controller.signal,AbortSignal.timeout(135_000)]);
  const stream = new ReadableStream<Uint8Array>({
    async start(output) {
      const emit = (event: AnalysisEvent) => {if (!controller.signal.aborted) output.enqueue(frame(event))};
      try {
        const result = await analyze(question,signal,stage => emit({type:'stage',stage}), environment);
        signal.throwIfAborted();
        remember(question,result);
        emit({type:'result',analysis:result});
      } catch (error) {
        const safe = error instanceof AnalysisError ? error : new AnalysisError('UPSTREAM');
        if (safe.code === 'INVALID_MODEL') console.warn('MindLens model response rejected', safe.diagnostic ?? 'unverified');
        emit({type:'error',code:safe.code,message:safe.message,retrieval:safe.retrieval});
      } finally {
        release();
        if (!controller.signal.aborted) output.close();
      }
    },
    cancel() {controller.abort()},
  });
  return new Response(stream,{headers:streamHeaders});
}
