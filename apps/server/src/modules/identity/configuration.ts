import {CheckinRewardsSchema} from '@drama/contracts';
import {selectionSchema} from '../../platform/product-selection.js';
import {requirePermission} from '../../platform/admin-authorization.js';
import {activeSiteConfig,resolveAppearance,ThemeSchema,themeWarnings,siteTemplates,themeDefaults} from '@drama/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {domain} from '../../platform/domain-db.js';
import { type Context, type Sql, rows, one, exec, object, str, num, iso, required, fail, params, audit } from '../../core.js';
const tables=['home_config','channel','promo_link','site_drama'];
const snapshotSchema=z.object({config:z.record(z.string(),z.unknown()),home_config:z.array(z.record(z.string(),z.unknown())),channel:z.array(z.record(z.string(),z.unknown())),promo_link:z.array(z.record(z.string(),z.unknown())),site_drama:z.array(z.record(z.string(),z.unknown()))});
const hexColor=z.string().regex(/^#[0-9a-fA-F]{6}$/);
const imageReference=z.string().max(2048).refine(value=>{if(value==='')return true;try{const url=new URL(value,'https://static-contract.invalid');return value.startsWith('/static/')&&url.origin==='https://static-contract.invalid'&&url.pathname.startsWith('/static/')||value.startsWith('https://')&&url.protocol==='https:';}catch{return false;}},'图片仅支持空值、HTTPS或/static/资源');
const appearance=z.object({checkinRewards:CheckinRewardsSchema.nullable().optional(),theme:z.object({primary:hexColor.optional(),secondary:hexColor.optional(),gradientStart:hexColor.optional(),gradientEnd:hexColor.optional()}).passthrough().optional(),themeColor:hexColor.optional(),defaultBTab:z.enum(['home','feed','welfare','my']).optional(),homeSections:z.array(z.string().min(1).max(80)).max(50).optional(),myEntries:z.array(z.string().min(1).max(80)).max(50).optional(),tabIcons:z.partialRecord(z.enum(['home','feed','welfare','my']),z.object({active:imageReference,inactive:imageReference})).optional(),copy:z.object({balanceTitle:z.string().max(100).optional(),paymentNotice:z.string().max(1000).optional(),welfareTitle:z.string().max(100).optional(),welfareFloat:z.string().max(100).optional(),welfareRules:z.string().max(1000).optional()}).passthrough().optional(),support:z.object({hours:z.string().max(200).optional(),enterpriseQrUrl:imageReference.nullable().optional()}).passthrough().optional()}).passthrough();
export function validateSiteAppearance(config:Record<string,unknown>,appId?:string){
 try{const value=resolveAppearance(config);if(config.theme!==undefined){const theme=ThemeSchema.parse(config.theme);if(Object.keys(theme).some(key=>!Object.hasOwn(themeDefaults,key)&&!['gradientStart','gradientEnd'].includes(key)))throw new Error('存在模板不支持的主题字段');}if(config.appearance!==undefined){const warnings=themeWarnings(ThemeSchema.parse(config.theme??{}));if(warnings.length)throw new Error(warnings.join('；'));if(appId&&process.env.NODE_ENV==='production'){const manifests=z.record(z.string(),z.array(z.string())).parse(JSON.parse(process.env.SITE_CLIENT_CAPABILITIES??'{}'));if(!manifests[appId]?.includes(`${value.templateId}:${value.schemaVersion}`))throw new Error('该小程序尚未登记支持此模板版本，请先完成客户端发布并登记能力');}}return value;}catch(e){fail(400,'TEMPLATE_CONFIG_INVALID',e instanceof Error?e.message:'模板配置无效');}
}

export async function currentSnapshot(db:Sql,siteId:string){const site=required(await one(db,'SELECT config,brand_name,logo_url FROM site WHERE id=?',[siteId]));const result:Record<string,unknown>={config:{...activeSiteConfig(object(site.config)),brand:{name:str(site.brand_name),logoUrl:str(site.logo_url)}}};for(const table of tables)result[table]=await rows(db,`SELECT * FROM ${table} WHERE site_id=? ORDER BY id`,[siteId]);return snapshotSchema.parse(result);}
export async function syncSiteConfiguration(db:Sql,siteId:string){
 const site=required(await one(db,'SELECT * FROM site WHERE id=? FOR UPDATE',[siteId]));
 const snapshot=await currentSnapshot(db,siteId);
 selectionSchema.parse(snapshot.config);
 validateSiteAppearance(snapshot.config,site.status==='active'?str(site.appid):undefined);
 if(!appearance.safeParse(snapshot.config).success)fail(400,'APPEARANCE_CONFIG_INVALID','站点外观配置无效，请检查颜色、入口、图标、文案、签到奖励和客服设置');
 if(site.status==='active'){
  z.object({requirePhone:z.boolean().default(true),shareQualifies:z.boolean().default(false),payChannel:z.enum(['thirdparty_embed','wxpay_miniapp']).default('thirdparty_embed')}).passthrough().parse(snapshot.config);
  const invalid=await one(db,"SELECT p.id FROM promo_link p LEFT JOIN channel c ON c.id=p.channel_id AND c.site_id=p.site_id LEFT JOIN site_drama sd ON sd.site_id=p.site_id AND sd.drama_id=p.drama_id WHERE p.site_id=? AND p.status='active' AND (c.id IS NULL OR (p.drama_id IS NOT NULL AND sd.id IS NULL)) LIMIT 1",[siteId]);
  if(invalid)fail(400,'PROMO_REFERENCE_MISMATCH','启用推广链接存在无效渠道或剧集引用');
 }
 // Compatibility projections are rebuilt within the save transaction, never edited separately.
 for(const table of tables){await exec(db,`DELETE FROM published_${table} WHERE site_id=?`,[siteId]);await exec(db,`INSERT INTO published_${table} SELECT * FROM ${table} WHERE site_id=?`,[siteId]);}
 await exec(db,"UPDATE site SET published_config=?,published_version=IF(status='active',version,published_version) WHERE id=?",[JSON.stringify(snapshot.config),siteId]);
}
export async function publishConfiguration(db:Sql,siteId:string,version:number,adminId:string){
 const site=required(await one(db,'SELECT * FROM site WHERE id=? FOR UPDATE',[siteId]));
 if(num(site.version)!==version)fail(409,'VERSION_CONFLICT','站点已变化，请刷新后重试');
 if(site.status==='active')fail(409,'SITE_ALREADY_ACTIVE','站点已经上架，保存即可更新线上');
 await exec(db,"UPDATE site SET status='active',version=version+1 WHERE id=?",[siteId]);
 await syncSiteConfiguration(db,siteId);
 await audit(db,adminId,siteId,'site.publish',siteId,{version:version+1});return {ok:true,version:version+1};
}
export async function registerConfiguration(app:FastifyInstance,input:Context){
 const ctx=domain(input,'identity');
 app.get('/admin/v1/site-templates',async req=>{requirePermission(req,'site.config.read');return {items:siteTemplates};});
 app.get('/admin/v1/sites/:id/preview',async req=>{const siteId=required(params(req).id);requirePermission(req,'site.config.preview',{kind:'site',siteId});const site=required(await one(ctx.db,'SELECT version,published_version FROM site WHERE id=?',[siteId]));const current=await currentSnapshot(ctx.db,siteId);return {siteId,version:num(site.version),publishedVersion:num(site.published_version),published:current.config,draft:current};});
 app.get('/admin/v1/sites/:id/revisions',async req=>{const siteId=required(params(req).id);requirePermission(req,'site.config.read',{kind:'site',siteId});return {items:(await rows(ctx.db,'SELECT id,revision,created_by,created_at FROM site_revision WHERE site_id=? ORDER BY revision DESC LIMIT 100',[siteId])).map(r=>({id:str(r.id),version:num(r.revision),createdBy:r.created_by?str(r.created_by):null,createdAt:iso(r.created_at)})),nextCursor:null};});
 app.post('/admin/v1/sites/:id/rollback',async req=>{const siteId=required(params(req).id);requirePermission(req,'site.config.rollback',{kind:'site',siteId});fail(410,'SITE_VERSION_RETIRED','站点仅维护当前数据，请通过编辑站点修改；历史记录仅供审计');});
}
