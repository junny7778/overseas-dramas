import { readdir } from 'node:fs/promises';
import { domain, domainTables } from './domain-db.js';
import { z } from 'zod';
import { type Context, rows, str, object, fail } from '../core.js';
import { paymentAdapter } from './payment.js';
export async function validateRuntimeDatabases(ctx:Context){
 const expected=(await readdir(new URL('../../migrations/',import.meta.url))).filter(name=>name.endsWith('.sql'));
 const applied=new Set((await rows(domain(ctx,'job').db,'SELECT name FROM schema_migration')).map(row=>str(row.name)));
 if(expected.some(name=>!applied.has(name)))fail(503,'DATABASE_MIGRATION_REQUIRED','数据库迁移尚未完成');
 for(const name of ['identity','assets','catalog','engagement','admin','job','analytics'] as const){const scoped=domain(ctx,name);const table=domainTables[name][0];await rows(scoped.db,`SELECT 1 FROM ${table} LIMIT 0`);}
}
export async function validateProduction(ctx:Context){if(ctx.config.NODE_ENV!=='production')return;await validateRuntimeDatabases(ctx);for(const name of ['identity','assets','catalog','engagement','admin','job','analytics'] satisfies Array<keyof typeof domainTables>)domain(ctx,name);if(process.env.MYSQL_MAINTENANCE_URL)fail(500,'INSECURE_CONFIG','生产进程禁止维护数据库连接');ctx=domain(ctx,'identity');
 const sites=await rows(ctx.db,"SELECT * FROM site WHERE status='active'");if(!sites.length)fail(500,'NO_ACTIVE_SITE','生产环境尚未配置启用站点');
 for(const site of sites){const appId=str(site.appid);if(!process.env[`WECHAT_APP_SECRET_${appId}`])fail(500,'WECHAT_NOT_CONFIGURED',`站点${str(site.id)}缺少微信AppSecret`);const config=object(site.published_config);const channel=z.enum(['thirdparty_embed','wxpay_miniapp']).parse(config.payChannel??'thirdparty_embed');const merchants=await rows(ctx.db,"SELECT * FROM pay_merchant WHERE status='active' AND provider=? AND (daily_limit_fen IS NULL OR daily_limit_fen>0) AND merchant_no<>'' ORDER BY id",[channel]);const merchant=merchants.find(candidate=>{try{paymentAdapter(ctx,candidate);return true;}catch{return false;}});if(!merchant)fail(500,'PAYMENT_NOT_CONFIGURED',`站点${str(site.id)}未配置对应支付渠道`);if(channel==='thirdparty_embed')fail(500,'THIRDPARTY_ADAPTER_NOT_CONFIGURED','第三方支付供应商接口与验签协议尚未提供，禁止生产启动');paymentAdapter(ctx,merchant);}
 if(!process.env.VOD_ANTI_LEECH_KEY)fail(500,'VOD_SIGNING_NOT_CONFIGURED','生产点播防盗链密钥未配置');
 if(!process.env.COS_BASE_URL||!process.env.COS_SECRET_ID||!process.env.COS_SECRET_KEY)fail(500,'STORAGE_NOT_CONFIGURED','生产环境未配置工单附件对象存储');
}
