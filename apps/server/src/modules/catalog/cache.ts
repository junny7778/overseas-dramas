import { z } from 'zod';
import { type Context, type Row, type Sql, one, num, exec, fail, hash } from '../../core.js';
import { domain } from '../../platform/domain-db.js';
import { publishedSiteVersion } from '../identity/index.js';
const flights=new WeakMap<Context['redis'],Map<string,Promise<Row[]>>>();
export async function invalidateCatalog(db:Sql){
 if(!await exec(db,'UPDATE catalog_cache_revision SET revision=revision+1 WHERE id=1'))fail(503,'CATALOG_REVISION_MISSING','内容缓存版本未初始化');
}
export async function catalogCacheToken(ctx:Context,siteId:string){
 const row=await one(domain(ctx,'catalog').db,'SELECT revision FROM catalog_cache_revision WHERE id=1');
 if(!row)fail(503,'CATALOG_REVISION_MISSING','内容缓存版本未初始化');
 return `${await publishedSiteVersion(ctx,siteId)}:${num(row.revision)}`;
}
export async function cachedCatalogRows(ctx:Context,siteId:string,key:string,load:(primary:boolean)=>Promise<Row[]>):Promise<Row[]>{
 const token=await catalogCacheToken(ctx,siteId);
 const cacheKey=`catalog:config:${siteId}:${token}:${hash(key)}`;
 const raw=await ctx.redis.get(cacheKey);
 if(raw){try{return z.array(z.record(z.string(),z.unknown())).parse(JSON.parse(raw));}catch{await ctx.redis.del(cacheKey);}}
 let active=flights.get(ctx.redis);if(!active){active=new Map();flights.set(ctx.redis,active);}
 const existing=active.get(cacheKey);if(existing)return existing;
 const promise=(async()=>{const replica=ctx.readPools.catalog?await one(ctx.readPools.catalog,'SELECT revision FROM catalog_cache_revision WHERE id=1'):undefined;const primary=!replica||String(replica.revision)!==token.split(':')[1];const data=await load(primary);await ctx.redis.set(cacheKey,JSON.stringify(data),{EX:300});return data;})();active.set(cacheKey,promise);
 try{return await promise;}finally{active.delete(cacheKey);}
}
