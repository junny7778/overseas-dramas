import { randomBytes, createHash, createHmac, timingSafeEqual, scryptSync } from 'node:crypto';
import mysql, { type Pool, type PoolConnection } from 'mysql2/promise';
import { createClient } from 'redis';
import { createClient as createClickHouseClient } from '@clickhouse/client';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import type { AdminActor } from '@drama/contracts';

export class Fault extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } }
export function fail(status: number, code: string, message: string): never { throw new Fault(status, code, message); }
export const id = () => (randomBytes(8).readBigUInt64BE() & 0x7fffffffffffffffn).toString();
export const token = () => randomBytes(32).toString('hex');
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const now = () => new Date();
export const iso = (value: unknown) => value instanceof Date ? value.toISOString() : typeof value === 'string' ? new Date(value).toISOString() : null;
export const json = (value: unknown): unknown => typeof value === 'string' ? JSON.parse(value) : value;
export const object = (value: unknown) => z.record(z.string(), z.unknown()).parse(json(value));
export const str = (value: unknown) => value instanceof Date ? value.toISOString() : z.union([z.string(), z.number()]).transform(String).parse(value);
export const num = (value: unknown) => z.coerce.number().finite().parse(value);
export const bool = (value: unknown) => value === true || value === 1 || value === '1';
export const keySchema = z.string().regex(/^[0-9]{1,20}$/);
export const params = (request: FastifyRequest) => z.record(z.string(), z.string()).parse(request.params);
export const query = (request: FastifyRequest) => z.record(z.string(), z.string()).parse(request.query);
export const required = <T>(value: T | undefined | null, code = 'NOT_FOUND'): T => value ?? fail(404, code, '记录不存在');
const envSchema = z.object({ NODE_ENV:z.enum(['development','test','production']).default('development'), ROLE:z.enum(['api','ingest','worker']).default('api'), TRUSTED_PROXY_CIDRS:z.string().default(''), PORT:z.coerce.number().int().default(3000), HOST:z.string().default('0.0.0.0'), MYSQL_URL:z.string().min(1), REDIS_URL:z.string().min(1), CLICKHOUSE_URL:z.url(), CLICKHOUSE_DATABASE:z.string().default('drama'), CLICKHOUSE_USERNAME:z.string().default('default'), CLICKHOUSE_PASSWORD:z.string().default(''), DEV_ADAPTERS:z.enum(['true','false']).default('false'), PHONE_KEY:z.string().min(32), PHONE_HASH_KEY:z.string().min(32), CDN_SIGNING_KEY:z.string().min(32), PUBLIC_API_URL:z.url().default('http://localhost:3000'), ADMIN_ORIGINS:z.string().default('http://localhost:5174,http://127.0.0.1:5174'), ADMIN_SEED_PASSWORD:z.string().optional() });
export type Config = z.infer<typeof envSchema>;
export function configuration(env: NodeJS.ProcessEnv = process.env): Config {
  const config = envSchema.parse({ ...env, MYSQL_URL: env.MYSQL_URL ?? env.DATABASE_URL, CLICKHOUSE_USERNAME: env.CLICKHOUSE_USERNAME ?? env.CLICKHOUSE_USER, PHONE_KEY: env.PHONE_KEY ?? env.PHONE_ENCRYPTION_KEY, ADMIN_SEED_PASSWORD: env.ADMIN_SEED_PASSWORD ?? env.ADMIN_PASSWORD });
  if (config.NODE_ENV === 'production') {
    if(config.ROLE!=='worker'&&!config.TRUSTED_PROXY_CIDRS.trim())fail(500,'INSECURE_CONFIG','生产API与上报进程必须显式配置可信代理地址');
    if(!env.ADMIN_ORIGINS)fail(500,'INSECURE_CONFIG','生产必须显式配置后台来源白名单');
    if(config.DEV_ADAPTERS === 'true') fail(500,'INSECURE_CONFIG','生产环境禁止开发适配器');
    if(!config.PUBLIC_API_URL.startsWith('https://')) fail(500,'INSECURE_CONFIG','生产环境要求HTTPS');
    for(const key of [config.PHONE_KEY,config.PHONE_HASH_KEY,config.CDN_SIGNING_KEY]) if(key.includes('development')) fail(500,'INSECURE_CONFIG','生产环境必须配置独立密钥');
  }
  return config;
}
export type Row = Record<string, unknown>;
export type Sql = Pool | PoolConnection;
export async function rows(db: Sql, sql: string, values: unknown[] = []): Promise<Row[]> {
  const [result] = await db.query(sql, values);
  return z.array(z.record(z.string(),z.unknown())).parse(result);
}
export async function one(db: Sql, sql: string, values: unknown[] = []) { return (await rows(db,sql,values))[0]; }
export async function exec(db: Sql, sql: string, values: unknown[] = []) {
  const [result] = await db.query(sql,values);
  return z.object({affectedRows:z.number()}).parse(result).affectedRows;
}
export async function tx<T>(db: Pool, work: (db: PoolConnection) => Promise<T>): Promise<T> {
  for(let attempt=0;;attempt++) { const conn = await db.getConnection(); try { await conn.beginTransaction(); const result = await work(conn); await conn.commit(); return result; } catch(error) { await conn.rollback(); if(attempt<3 && error instanceof Error && 'code' in error && ['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(String(error.code))) continue; throw error; } finally { conn.release(); } }
}
export async function enqueue(db: Sql, type: string, dedupe: string, payload: unknown, delaySec = 0) { await exec(db,"INSERT IGNORE INTO job(id,type,dedupe_key,payload,run_at) VALUES(?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? SECOND))",[id(),type,dedupe,JSON.stringify(payload),delaySec]); }
export function createPool(connectionUrl:string){const url=new URL(connectionUrl);return mysql.createPool({host:url.hostname,port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:url.pathname.slice(1),connectionLimit:15,supportBigNumbers:true,bigNumberStrings:true,dateStrings:false,timezone:'Z',charset:'utf8mb4',multipleStatements:false});}
export function resources(config: Config) {
  const db=createPool(config.MYSQL_URL);
  const domainPools:Partial<Record<'identity'|'assets'|'catalog'|'engagement'|'admin'|'job'|'analytics',Pool>>={};for(const name of ['identity','assets','catalog','engagement','admin','job','analytics'] satisfies Array<keyof typeof domainPools>){const url=process.env[`MYSQL_${name.toUpperCase()}_URL`];if(url)domainPools[name]=createPool(url);}
  const readPools:Partial<Record<'catalog'|'engagement',Pool>>={};for(const name of ['catalog','engagement'] as const){const url=process.env[`MYSQL_${name.toUpperCase()}_READ_URL`];if(url)readPools[name]=createPool(url);}
  const maintenanceDb=config.DEV_ADAPTERS==='true'&&config.NODE_ENV!=='production'&&process.env.MYSQL_MAINTENANCE_URL?createPool(process.env.MYSQL_MAINTENANCE_URL):undefined;const activeDomain:string='system';
  const redis = createClient({url:config.REDIS_URL});
  const clickhouse = createClickHouseClient({url:config.CLICKHOUSE_URL,database:config.CLICKHOUSE_DATABASE,username:config.CLICKHOUSE_USERNAME,password:config.CLICKHOUSE_PASSWORD});
  const workflows:{erasePrivacy:null|((personId:string)=>Promise<void>);runMerge:null|((mergeId:string)=>Promise<unknown>)}={erasePrivacy:null,runMerge:null};const queries:{accountClosed:null|((deletionId:string)=>Promise<boolean>);assetSummary:null|((personId:string)=>Promise<{hasAssets:boolean;balance:number;debt:number;unsettled:boolean}>);promotionContent:null|((dramaId:string,episodeId?:string)=>Promise<{episodeNo:number;episodeId:string;title?:string}|null>);orderOwned:null|((personId:string,orderNo:string)=>Promise<boolean>);dramaAccessible:null|((personId:string,dramaId:string)=>Promise<boolean>);episodeAssets:null|((personId:string,episodeIds:string[])=>Promise<{purchasedIds:string[];member:boolean}>);episodeWatched:null|((personId:string,episodeIds:string[])=>Promise<string[]>)}={accountClosed:null,assetSummary:null,promotionContent:null,orderOwned:null,dramaAccessible:null,episodeAssets:null,episodeWatched:null};return { db, redis, clickhouse, config, workflows, queries, domainPools, readPools, activeDomain, maintenanceDb };
}
export type Context = ReturnType<typeof resources>;
export interface Site { id:string; agentId:string; domain:string; appId:string; config:Record<string,unknown>; brandName:string; logoUrl:string; version:number }
export interface Principal { personId:string; siteId:string; openid:string }
declare module 'fastify' { interface FastifyRequest { clientIp:string; rawBody:string; site:Site; principal:Principal|null; admin:AdminActor|null } }
export function person(request: FastifyRequest) { return request.principal ?? fail(401,'LOGIN_REQUIRED','请先登录'); }
export async function audit(db: Sql, adminId: string, siteId: string|null, action: string, target: string, details: unknown) { await exec(db,'INSERT INTO audit_log(id,admin_id,site_id,action,target_id,details) VALUES(?,?,?,?,?,?)',[id(),adminId,siteId,action,target,JSON.stringify(details)]); }
export function passwordHash(password: string, salt = randomBytes(16).toString('hex')) { return `${salt}:${scryptSync(password,salt,64).toString('hex')}`; }
export function passwordValid(password: string, encoded: string) { const [salt,digest] = encoded.split(':'); if(!salt||!digest) return false; const actual=scryptSync(password,salt,64); const expected=Buffer.from(digest,'hex'); return expected.length===actual.length&&timingSafeEqual(expected,actual); }
export function sign(secret: string, value: string) { return createHmac('sha256',secret).update(value).digest('hex'); }
export async function closeResources(ctx:Context){await Promise.all([...new Set([ctx.db,...Object.values(ctx.domainPools),...Object.values(ctx.readPools),...(ctx.maintenanceDb?[ctx.maintenanceDb]:[])])].map(pool=>pool.end()));if(ctx.redis.isOpen)await ctx.redis.quit();await ctx.clickhouse.close();}
