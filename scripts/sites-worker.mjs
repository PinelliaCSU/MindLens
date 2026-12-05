import {z} from 'zod';
import {analyzeRequest} from '../lib/analyze-request.ts';
import {GET as cases} from '../app/api/cases/route.ts';
import assets from 'sites:assets';

z.config({jitless:true});

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/api/analyze' && request.method === 'POST') {
      const client = request.headers.get('cf-connecting-ip') || 'sites-anonymous';
      return analyzeRequest(request,{ZHIHU_ACCESS_SECRET:env?.ZHIHU_ACCESS_SECRET},client);
    }
    if (pathname === '/api/cases' && request.method === 'GET') return cases();
    if (pathname.startsWith('/api/')) {
      const known = pathname === '/api/analyze' || pathname === '/api/cases';
      return new Response(null,{status:known ? 405 : 404});
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null,{status:405});
    const file = Object.hasOwn(assets,pathname) ? assets[pathname] : null;
    if (!file) return new Response('页面不存在',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    const headers = {'Content-Type':file.mime,'X-Content-Type-Options':'nosniff',
      'Cache-Control':pathname.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache'};
    if (request.method === 'HEAD') return new Response(null,{headers});
    const body = file.binary ? Uint8Array.from(atob(file.content),c => c.charCodeAt(0)) : file.content;
    return new Response(body,{headers});
  },
};
