import { z } from 'zod';
import { createCipheriv, createHash, randomBytes, createDecipheriv } from 'node:crypto';
import { fail, type Context, type Site, str } from '../core.js';
const loginResult=z.object({openid:z.string(),unionid:z.string().optional()});
async function wxRequest(url:string,init?:RequestInit) { const response=await fetch(url,{...init,signal:AbortSignal.timeout(10_000)}); if(!response.ok) fail(502,'WECHAT_UNAVAILABLE','微信服务暂时不可用'); const body:unknown=await response.json(); const error=z.object({errcode:z.number().optional()}).passthrough().parse(body); if(error.errcode) fail(400,'WECHAT_CODE_INVALID','微信授权已失效，请重新授权'); return body; }
function secret(site:Site) { const key=`WECHAT_APP_SECRET_${site.appId}`; const value=process.env[key]; return value??fail(503,'WECHAT_NOT_CONFIGURED','本站微信服务未配置'); }
export async function login(ctx:Context,site:Site,code:string) { if(ctx.config.DEV_ADAPTERS==='true'&&code.startsWith('dev:')) return {openid:code.slice(4),unionid:undefined}; return loginResult.parse(await wxRequest(`https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(site.appId)}&secret=${encodeURIComponent(secret(site))}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`)); }
export async function phone(ctx:Context,site:Site,code:string) {
 if(ctx.config.DEV_ADAPTERS==='true'&&code.startsWith('dev:')) return z.string().regex(/^1[3-9][0-9]{9}$/).parse(code.slice(4));
 const access=await accessToken(ctx,site);
 const result=z.object({phone_info:z.object({purePhoneNumber:z.string()})}).parse(await wxRequest(`https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(access)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code})})); return result.phone_info.purePhoneNumber;
}
type WechatRequest=(url:string,init?:RequestInit)=>Promise<unknown>;
const tokenFlights=new WeakMap<Context['redis'],Map<string,Promise<string>>>();
const releaseTokenLock="if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end; return 0";
const commitToken="if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[3]); return 1";
export async function accessToken(ctx:Context,site:Site,request:WechatRequest=wxRequest):Promise<string>{
 let flights=tokenFlights.get(ctx.redis);if(!flights){flights=new Map();tokenFlights.set(ctx.redis,flights);}
 const existing=flights.get(site.appId);if(existing)return existing;
 const load=(async()=>{
  const cacheKey=`wx:access:${site.appId}`,lockKey=`wx:access-lock:${site.appId}`,owner=randomBytes(24).toString('hex'),deadline=Date.now()+25000;
  while(Date.now()<deadline){
   const cached=await ctx.redis.get(cacheKey);if(cached)return cached;
   if(await ctx.redis.set(lockKey,owner,{NX:true,PX:15000})){
    try{
     const current=await ctx.redis.get(cacheKey);if(current)return current;
     const result=z.object({access_token:z.string().min(1),expires_in:z.number().int().min(60).max(86400)}).parse(await request('https://api.weixin.qq.com/cgi-bin/stable_token',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({grant_type:'client_credential',appid:site.appId,secret:secret(site)})}));
     const committed=await ctx.redis.eval(commitToken,{keys:[lockKey,cacheKey],arguments:[owner,result.access_token,String(Math.max(1,result.expires_in-300))]});
     if(Number(committed)===1)return result.access_token;
    }finally{await ctx.redis.eval(releaseTokenLock,{keys:[lockKey],arguments:[owner]});}
   }
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  return fail(503,'WECHAT_TOKEN_BUSY','微信凭证暂不可用，请稍后重试');
 })();flights.set(site.appId,load);
 try{return await load;}finally{if(flights.get(site.appId)===load)flights.delete(site.appId);}
}
export function encryptPhone(ctx:Context,phone:string) { const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(ctx.config.PHONE_KEY).digest(),iv);const data=Buffer.concat([cipher.update(phone,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64'); }
export function decryptPhone(ctx:Context,encrypted:unknown) { const bytes=Buffer.from(str(encrypted),'base64');const cipher=createDecipheriv('aes-256-gcm',createHash('sha256').update(ctx.config.PHONE_KEY).digest(),bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString(); }
