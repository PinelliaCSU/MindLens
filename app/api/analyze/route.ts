import {analyzeRequest} from '../../../lib/analyze-request';
import {localServiceEnv} from '../../../lib/zhihu';

export const runtime = 'nodejs';
export const maxDuration = 150;

export async function POST(request: Request) {
  const client = process.env.VERCEL === '1' ? (request.headers.get('x-vercel-forwarded-for')?.split(',')[0] || 'unknown') : 'local';
  return analyzeRequest(request,localServiceEnv(),client);
}
