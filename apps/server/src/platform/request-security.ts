import type { FastifyRequest } from 'fastify';
import { type Context, fail } from '../core.js';
const counter="local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],70) end; return n";
export function sensitiveOperation(method:string,path:string):string|undefined {
 if(method!=='POST')return;
 if(path==='/api/v1/auth/login')return 'login';
 if(path==='/api/v1/orders')return 'order';
 if(/^\/api\/v1\/episodes\/[^/]+\/unlock$/.test(path))return 'unlock';
 if(path==='/api/v1/welfare/checkin')return 'checkin';
 if(path==='/api/v1/welfare/subscribe')return 'subscribe';
 if(path.startsWith('/api/v1/phone/'))return 'phone';
 return;
}
export async function personRateLimit(ctx:Context,personId:string,operation:string){
 const key=`rate:person:${personId}:${operation}:${Math.floor(Date.now()/60000)}`;
 if(Number(await ctx.redis.eval(counter,{keys:[key],arguments:[]}))>300)fail(429,'RATE_LIMIT','操作过于频繁，请稍后再试');
}
export async function requestRateLimit(ctx:Context,request:FastifyRequest,phase:'ip'|'person'|'both'='both'){
 const path=request.url.split('?')[0]??request.url,operation=sensitiveOperation(request.method,path);
 const key=`rate:${request.clientIp}:${operation??path}:${Math.floor(Date.now()/60000)}`;
 if(phase!=='person'&&Number(await ctx.redis.eval(counter,{keys:[key],arguments:[]}))>300)fail(429,'RATE_LIMIT','请求过于频繁，请稍后再试');
 if(phase!=='ip'&&operation&&operation!=='login'&&request.principal)await personRateLimit(ctx,request.principal.personId,operation);
}
