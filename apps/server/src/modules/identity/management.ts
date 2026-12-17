import {rows,fail,num,json,sign,audit,id} from '../../core.js';
import {refreshPromotionMediaReferences} from './promotion-media-lifecycle.js';
import {validatePromotionMediaSelection,validatePromotionButtonImage} from './promotion-media.js';
import {paymentAdapter} from '../../platform/payment.js';
import {PromotionH5WriteSchema,ProductPagesSchema,validateProductPages} from '@drama/contracts';
import {adminQuery,readCursor,pageCursor} from '../../platform/admin-query.js';
import {validateSiteAppearance,syncSiteConfiguration} from './configuration.js';
import {z} from 'zod';
import {selectionSchema,productIdsSchema} from '../../platform/product-selection.js';
import type {Context} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {resourceStore,type ResourceLookup} from '../../platform/resource-store.js';
export function identityManagement(ctx:Context,lookup:ResourceLookup){return resourceStore(domain(ctx,'identity'),['agents', 'sites', 'site-dramas', 'home-config', 'channels', 'promo-links', 'merchants'],lookup,'identity_management_receipt',async(db,command,previous)=>{const siteIds=command.resource==='sites'?[command.target]:['site-dramas','home-config','channels','promo-links'].includes(command.resource)?[command.values.site_id,previous?.site_id].filter(value=>value!=null).map(str):[];for(const siteId of [...new Set(siteIds)].sort())await syncSiteConfiguration(db,siteId);if(command.resource==='promo-links')await refreshPromotionMediaReferences(db,previous?.h5_config??null);},async(_db,name,row)=>{if(name==='merchants'){
 if(row.provider==='development'&&ctx.config.NODE_ENV==='production')fail(400,'PAYMENT_PROVIDER_INVALID','正式环境不能使用开发支付');
 if(row.status==='active'){if(row.provider!=='development'&&!row.merchant_no)fail(400,'MERCHANT_NUMBER_REQUIRED','请填写商户号');if(row.provider==='thirdparty_embed')fail(400,'PAYMENT_NOT_CONFIGURED','支付服务尚未接入');}
 }
 if(name==='sites'){
 const config=selectionSchema.parse(json(row.config));validateSiteAppearance(config);
 for(const productId of config.productIds)if(!await lookup('product',productId))fail(400,'PRODUCT_INVALID','所选商品不存在');
 }
 if(name==='promo-links'){if(row.h5_config){const pages=PromotionH5WriteSchema.parse(json(row.h5_config));row.h5_config=pages;if(ctx.config.NODE_ENV==='production'&&[pages.A,pages.B].some(p=>p.backgroundUrl.startsWith('http:')||p.posterUrl.startsWith('http:')||p.buttonImageUrl?.startsWith('http:')))fail(400,'MEDIA_HTTPS_REQUIRED','生产环境素材必须使用 HTTPS');for(const page of [pages.A,pages.B]){if(page.buttonStyle==='image')await validatePromotionButtonImage(_db,page.buttonImageUrl!);else page.buttonImageUrl='';await validatePromotionMediaSelection(_db,page.backgroundUrl,page.backgroundType,str(row.site_id));if(page.backgroundType==='video')await validatePromotionMediaSelection(_db,page.posterUrl,'image',str(row.site_id));}for(const page of [pages.A,pages.B])if(page.dramaId){if(!await one(_db,"SELECT id FROM site_drama WHERE site_id=? AND drama_id=? AND status='active'",[row.site_id,page.dramaId]))fail(400,'PROMO_DRAMA_SCOPE','所选短剧尚未在此站点启用');if(row.status==='active'&&!await ctx.queries.promotionContent?.(page.dramaId))fail(400,'FIRST_EPISODE_UNAVAILABLE','第一集暂不可播放，请检查剧集资源');}}if(row.type==='h5'&&!row.h5_config)fail(400,'H5_CONFIG_REQUIRED','请配置 A/B 页面');if(row.drama_id){const content=await ctx.queries.promotionContent?.(str(row.drama_id));if(row.status==='active'&&!content)fail(400,'FIRST_EPISODE_UNAVAILABLE','第一集暂不可播放，请检查剧集资源');row.episode_id=content?.episodeId??null;}else row.episode_id=null;}
 if(name==='promo-links'&&row.status==='active'){if(row.drama_id&&!await one(_db,"SELECT id FROM site_drama WHERE site_id=? AND drama_id=? AND status='active'",[row.site_id,row.drama_id]))fail(400,'PROMO_DRAMA_SCOPE','所选短剧尚未在此站点启用');const channel=await one(_db,"SELECT id FROM channel WHERE id=? AND site_id=? AND status='active'",[row.channel_id,row.site_id]);if(!channel)fail(400,'PROMO_CHANNEL_INACTIVE','所选渠道尚未启用');}
 if(name==='channels'&&row.product_ids!==null){
 const ids=productIdsSchema.parse(json(row.product_ids));const site=required(await one(_db,'SELECT config FROM site WHERE id=?',[row.site_id]));const allowed=selectionSchema.parse(json(site.config)).productIds;
 if(ids.some(id=>!allowed.includes(id)))fail(400,'CHANNEL_PRODUCT_SCOPE','渠道只能选择本站已配置的商品');
 if(row.product_pages){const pages=ProductPagesSchema.parse(json(row.product_pages));const products=await Promise.all(ids.map(async id=>({id,kind:z.enum(['coin','member']).parse((await lookup('product',id))?.kind)})));try{validateProductPages(products,pages);}catch(error){fail(400,'PRODUCT_PAGE_INVALID',error instanceof Error?error.message:'商品页面配置无效');}}
 }
 if(name==='channels'&&row.product_ids===null&&row.product_pages!=null)fail(400,'PRODUCT_RECOMMENDATION_INVALID','沿用站点商品时也沿用站点页面配置');});}

import {tx,one,exec,required,str,type Row} from '../../core.js';

export async function identityAdminRead(input:Context,kind:'profiles'|'rbacSites'|'people'|'personScope'|'personSummary'|'anchors'|'qualification'|'attributions',args:Record<string,unknown>){
 args=adminQuery(args);const ctx=domain(input,'identity'),pid=str(args.personId??'0'),sites=Array.isArray(args.siteIds)?args.siteIds.map(str):[];
 if(kind==='profiles'){const ids=Array.isArray(args.ids)?args.ids.map(str):[];return ids.length?rows(ctx.db,`SELECT id,nickname,public_id FROM person WHERE id IN (${ids.map(()=>'?').join(',')})`,ids):[];}
 if(kind==='rbacSites')return rows(ctx.db,'SELECT id,brand_name,status FROM site ORDER BY id');
 if(kind==='personScope'){const person=required(await one(ctx.db,'SELECT id FROM person WHERE id=?',[pid]));if(args.global)return[person];return rows(ctx.db,`SELECT id FROM site_user WHERE person_id=? AND site_id IN (${sites.map(()=>'?').join(',')||'NULL'}) LIMIT 1`,[pid,...sites]);}
 if(kind==='personSummary')return rows(ctx.db,'SELECT p.status,p.created_at,p.agent_id,a.name agent_name FROM person p LEFT JOIN agent a ON a.id=p.agent_id WHERE p.id=?',[pid]);
 if(kind==='anchors')return rows(ctx.db,'SELECT u.site_id,u.openid,u.unionid,u.created_at,s.appid,s.agent_id FROM site_user u JOIN site s ON s.id=u.site_id WHERE u.person_id=?',[pid]);
 if(kind==='qualification')return rows(ctx.db,'SELECT * FROM bface_qualification WHERE person_id=?',[pid]);
 if(kind==='attributions')return rows(ctx.db,`SELECT a.*,q.person_id,q.site_id,CASE q.source_kind WHEN 'promotion' THEN '推广获客' WHEN 'direct' THEN '自然进入' WHEN 'legacy_promotion' THEN '历史推广来源（待确认）' WHEN 'pending' THEN '待入口确认' ELSE '历史来源不明' END acquisition_kind,q.channel_id acquisition_channel_id,ac.name acquisition_channel_name,q.acquired_at,c.name channel_name,rc.name recent_channel_name FROM site_acquisition q LEFT JOIN attribution a ON a.person_id=q.person_id AND a.site_id=q.site_id LEFT JOIN channel c ON c.id=a.channel_id LEFT JOIN channel ac ON ac.id=q.channel_id LEFT JOIN channel rc ON rc.id=a.current_channel_id WHERE q.person_id=?`,[pid]);
 const filters:string[]=[],values:unknown[]=[];
 if(!args.global||args.siteId){filters.push(`EXISTS(SELECT 1 FROM site_user su WHERE su.person_id=person.id AND su.site_id IN (${sites.map(()=>'?').join(',')||'NULL'}))`);values.push(...sites);}
 if(args.publicUserId){filters.push('public_id=?');values.push(str(args.publicUserId));}
 if(args.q){if(args.exactIds){filters.push('(public_id=? OR id=?)');values.push(str(args.q),str(args.q));}else{filters.push('(nickname LIKE ? OR public_id=? OR id=?)');values.push(`%${str(args.q).slice(0,100)}%`,str(args.q),str(args.q));}}
 if(args.agentId){filters.push('EXISTS(SELECT 1 FROM site_user su JOIN site s ON s.id=su.site_id WHERE su.person_id=person.id AND s.agent_id=?)');values.push(args.agentId);}
 if(args.phone){const phone=z.string().regex(/^1[3-9][0-9]{9}$/).parse(args.phone);filters.push('EXISTS(SELECT 1 FROM phone_binding ph WHERE ph.person_id=person.id AND ph.phone_hash=?)');values.push(sign(ctx.config.PHONE_HASH_KEY,phone));}
 if(args.openid||args.unionid){filters.push('EXISTS(SELECT 1 FROM site_user su WHERE su.person_id=person.id AND '+(args.openid?'su.openid=?':'su.unionid=?')+')');values.push(args.openid??args.unionid);}
 if(args.cursor){const c=readCursor(args.cursor)!;filters.push('(created_at,id)<(?,?)');values.push(new Date(c.time),c.id);}
 if(args.status){filters.push('status=?');values.push(args.status);}
 if(args.from){filters.push('created_at>=?');values.push(args.from);}
 if(args.to){filters.push('created_at<?');values.push(args.to);}
 return rows(ctx.db,`SELECT * FROM person${filters.length?' WHERE '+filters.join(' AND '):''} ORDER BY created_at DESC,id DESC LIMIT 101`,values);
}
export async function copySiteConfiguration(input:Context,args:{sourceSiteId:string;targetSiteId:string;adminId:string}){const ctx=domain(input,'identity');await tx(ctx.db,async db=>{const source=required(await one(db,'SELECT config FROM site WHERE id=?',[args.sourceSiteId]));await exec(db,'UPDATE site SET config=?,version=version+1 WHERE id=?',[JSON.stringify(json(source.config)),args.targetSiteId]);for(const row of await rows(db,'SELECT * FROM site_drama WHERE site_id=?',[args.sourceSiteId]))await exec(db,'INSERT INTO site_drama(id,site_id,drama_id,status,weight,recommend_enabled) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),weight=VALUES(weight),recommend_enabled=VALUES(recommend_enabled),version=version+1',[id(),args.targetSiteId,row.drama_id,row.status,row.weight,row.recommend_enabled]);await syncSiteConfiguration(db,args.targetSiteId);await audit(db,args.adminId,args.targetSiteId,'site.copy',args.targetSiteId,{sourceSiteId:args.sourceSiteId});});}


export async function batchSiteDramaStatus(input:Context,args:{ids:string[];status:'active'|'inactive';siteIds:string[];adminId:string}){const ctx=domain(input,'identity');return tx(ctx.db,async db=>{const ids=[...new Set(args.ids)].sort();const entries=await rows(db,`SELECT id,site_id FROM site_drama WHERE id IN (${ids.map(()=>'?').join(',')}) ORDER BY id FOR UPDATE`,ids);if(entries.length!==ids.length)fail(404,'SITE_DRAMA_MISSING','部分站点剧目已不存在，请刷新');if(entries.some(row=>!args.siteIds.includes(str(row.site_id))))fail(403,'SITE_SCOPE','部分剧目不在授权站点内');const updated=await exec(db,`UPDATE site_drama SET status=?,version=version+1 WHERE id IN (${ids.map(()=>'?').join(',')})`,[args.status,...ids]);const sites=[...new Set(entries.map(row=>str(row.site_id)))];await exec(db,`UPDATE site SET version=version+1 WHERE id IN (${sites.map(()=>'?').join(',')})`,sites);for(const siteId of sites)await syncSiteConfiguration(db,siteId);for(const siteId of sites)await audit(db,args.adminId,siteId,'site-dramas.batch','batch',{ids,status:args.status});return{ok:true,updated};});}
export async function exportOrderNames(input:Context,siteIds:string[]){const siteNames=new Map<string,string>(),agentNames=new Map<string,string>();if(!siteIds.length)return {siteNames,agentNames};for(const row of await rows(domain(input,'identity').db,`SELECT s.id,s.brand_name,s.agent_id,a.name agent_name FROM site s JOIN agent a ON a.id=s.agent_id WHERE s.id IN (${siteIds.map(()=>'?').join(',')})`,siteIds)){siteNames.set(str(row.id),str(row.brand_name));agentNames.set(str(row.agent_id),str(row.agent_name));}return {siteNames,agentNames};}
