import type {PoolConnection} from 'mysql2/promise';
import {getLivePromotion,promotionTarget,resolvePromotion} from './promotion.js';
import {ProductPagesSchema} from '@drama/contracts';
import {createVisit,recordEntrySource,sourceSnapshot,visitSource,type PromotionSource} from './sources.js';
import {activeSiteConfig} from '@drama/contracts';
import {assertSameAgent, assertPersonAgent} from './ownership.js';
import {resolveWechatIdentity} from './wechat-identity.js';
import { personRateLimit } from '../../platform/request-security.js';
import {stableUploadURL,refreshUploadURL} from '../../platform/storage.js';
import { domain } from '../../platform/domain-db.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { BootstrapSchema, LoginSchema, resolveAppearance } from '@drama/contracts';
import { type Context, type Site, rows, one, exec, tx, id, token, hash, num, str, bool, object, json, fail, person, required, enqueue, sign } from '../../core.js';

import { consumeVerification, registerAccountSafety } from './accounts.js';
import * as wechat from '../../platform/wechat.js';
const siteCache=new WeakMap<Context['db'],Map<string,{key:string;until:number;value:Promise<Site>}>>();
export async function resolveSite(ctx:Context,request:FastifyRequest):Promise<Site> {ctx=domain(ctx,'identity');
 const host=request.hostname.toLowerCase();
 const version=await one(ctx.db,"SELECT id,version,published_version FROM site WHERE domain=? AND status='active'",[host]);
 if(!version)fail(403,'SITE_NOT_FOUND','站点不存在或未启用');
 if(num(version.published_version)===0)fail(403,'SITE_NOT_PUBLISHED','站点尚未发布配置');
 const key=`${str(version.id)}:${num(version.version)}:${num(version.published_version)}`;
 let entries=siteCache.get(ctx.db);if(!entries){entries=new Map();siteCache.set(ctx.db,entries);}
 let entry=entries.get(host);
 if(!entry||entry.key!==key||entry.until<=Date.now()){
  const value=(async()=>{const row=await one(ctx.db,"SELECT * FROM site WHERE domain=? AND status='active'",[host]);if(!row)fail(403,'SITE_NOT_FOUND','站点不存在或未启用');return {id:str(row.id),agentId:str(row.agent_id),domain:str(row.domain),appId:str(row.appid),config:object(row.published_config),brandName:typeof object(object(row.published_config).brand??{}).name==='string'?str(object(object(row.published_config).brand??{}).name):str(row.brand_name),logoUrl:typeof object(object(row.published_config).brand??{}).logoUrl==='string'?str(object(object(row.published_config).brand??{}).logoUrl):str(row.logo_url),version:num(row.published_version)};})();
  entry={key,until:Date.now()+60000,value};entries.set(host,entry);
  try{await value;}catch(error){if(entries.get(host)===entry)entries.delete(host);throw error;}
 }
 const site=structuredClone(await entry.value);
 {const referer=request.headers.referer;if((ctx.config.NODE_ENV==='production'||referer!==undefined)&&!referer?.startsWith(`https://servicewechat.com/${site.appId}/`))fail(403,'APPID_MISMATCH','小程序来源不匹配');}
 return site;
}
export async function authenticate(ctx:Context,request:FastifyRequest) {ctx=domain(ctx,'identity');
 const bearer=request.headers.authorization?.replace(/^Bearer /,''); if(!bearer)return null;const key=`session:${hash(bearer)}`;const cached=await ctx.redis.get(key);if(!cached)fail(401,'SESSION_EXPIRED','登录状态已失效');const p=z.object({personId:z.string(),siteId:z.string(),openid:z.string()}).parse(JSON.parse(cached));if(p.siteId!==request.site.id)fail(401,'SESSION_SITE_MISMATCH','登录状态不属于本站');const active=await one(ctx.db,"SELECT id FROM person WHERE id=? AND status='active'",[p.personId]);if(!active)fail(401,'SESSION_EXPIRED','登录状态已失效');await assertPersonAgent(ctx.db,p.personId,request.site.agentId);if(!await one(ctx.db,'SELECT id FROM site_user WHERE person_id=? AND site_id=? AND openid=?',[p.personId,p.siteId,p.openid]))fail(401,'SESSION_EXPIRED','登录状态已失效');await ctx.redis.expire(key,7*86400);return p;
}
export async function canAutoMerge(ctx:Context,db:import('../../core.js').Sql,source:string,target:string){
 await assertSameAgent(db,source,target);
 const assets=ctx.queries.assetSummary?await ctx.queries.assetSummary(source):fail(503,'ASSET_SERVICE_UNAVAILABLE','资产服务暂不可用');if(assets.hasAssets)return false;
 const people=await rows(db,'SELECT status FROM person WHERE id IN (?,?) ORDER BY id FOR UPDATE',[source,target]);if(people.length!==2||people.some(p=>p.status!=='active'))return false;
 if(await one(db,'SELECT a.id FROM site_user a JOIN site_user b ON b.site_id=a.site_id AND b.person_id=? WHERE a.person_id=? AND a.openid<>b.openid LIMIT 1',[target,source]))return false;
 if(await one(db,'SELECT a.id FROM site_user a JOIN site_user b ON b.person_id=? WHERE a.person_id=? AND a.unionid IS NOT NULL AND b.unionid IS NOT NULL AND a.unionid<>b.unionid LIMIT 1',[target,source]))return false;
 return true;
}
export async function revokeSessions(ctx:Context,source:string){ctx=domain(ctx,'identity');const sessions=await rows(ctx.db,'SELECT token_hash FROM session WHERE person_id=?',[source]);for(const row of sessions)await ctx.redis.del(`session:${str(row.token_hash)}`);await exec(ctx.db,'DELETE FROM session WHERE person_id=?',[source]);}
export async function qualification(ctx:Context,personId:string) {ctx=domain(ctx,'identity'); return !!await one(ctx.db,"SELECT person_id FROM bface_qualification WHERE person_id=? AND status='active' AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())",[personId]); }
export async function hasPhone(ctx:Context,personId:string) {ctx=domain(ctx,'identity'); return !!await one(ctx.db,'SELECT person_id FROM phone_binding WHERE person_id=?',[personId]); }
export async function ensureActive(ctx:Context,personId:string) {ctx=domain(ctx,'identity'); const p=required(await one(ctx.db,'SELECT status FROM person WHERE id=?',[personId])); if(p.status!=='active') fail(409,'IDENTITY_FROZEN','身份处理中，暂不可操作资产'); }
async function issueSession(ctx:Context,site:Site,personId:string,openid:string) { const value=token();const expiresAt=new Date(Date.now()+7*86400000);await exec(ctx.db,'INSERT INTO session(token_hash,person_id,site_id,openid,expires_at) VALUES(?,?,?,?,?)',[hash(value),personId,site.id,openid,expiresAt]);await ctx.redis.set(`session:${hash(value)}`,JSON.stringify({personId,siteId:site.id,openid}),{EX:7*86400}); const p=required(await one(ctx.db,'SELECT public_id FROM person WHERE id=?',[personId]));return LoginSchema.parse({token:value,personId,publicId:num(p.public_id),expiresAt:expiresAt.toISOString()}); }
export async function publishedPromotionLink(ctx:Context,siteId:string,promoId:string){
 const link=await getLivePromotion(ctx,siteId,promoId);if(!link)return undefined;
 if(link.drama_id){try{await promotionTarget(ctx,link,str(link.drama_id));}catch{return undefined;}}
 return link;
}
export type EventAttribution={channelId:string|null;promoLinkId:string|null;clickId:string|null;touchedAt:string|null};
async function eventAttributionsFrom(db:import('../../core.js').Sql,personId:string,siteId:string,eventAts:string[]):Promise<EventAttribution[]>{const times=eventAts.map(at=>new Date(z.iso.datetime().parse(at)).getTime());if(!times.length)return [];const minimum=new Date(Math.min(...times)),maximum=new Date(Math.max(...times));const older=await rows(db,'SELECT channel_id,promo_link_id,click_id,touched_at FROM attribution_touch WHERE person_id=? AND site_id=? AND touched_at<? ORDER BY touched_at DESC,id DESC LIMIT 1',[personId,siteId,minimum]);const touches=[...await rows(db,'SELECT channel_id,promo_link_id,click_id,touched_at FROM attribution_touch WHERE person_id=? AND site_id=? AND touched_at>=? AND touched_at<=? ORDER BY touched_at DESC,id DESC',[personId,siteId,minimum,maximum]),...older];return times.map(time=>{const touch=touches.find(row=>new Date(str(row.touched_at)).getTime()<=time);return touch?{channelId:str(touch.channel_id),promoLinkId:str(touch.promo_link_id),clickId:touch.click_id?str(touch.click_id):null,touchedAt:isoSourceTime(touch.touched_at)}:{channelId:null,promoLinkId:null,clickId:null,touchedAt:null};});}
function isoSourceTime(value:unknown){return z.coerce.date().parse(value).toISOString();}
export async function eventAttributions(ctx:Context,personId:string,siteId:string,eventAts:string[]){return eventAttributionsFrom(domain(ctx,'identity').db,personId,siteId,eventAts);}
async function identityEvent(db:import('../../core.js').Sql,site:Site,personId:string,name:string,properties:Record<string,unknown>){const at=new Date().toISOString();const attribution=required((await eventAttributionsFrom(db,personId,site.id,[at]))[0]);await enqueue(db,'analytics.events',`identity-event:${id()}`,{personId,siteId:site.id,agentId:site.agentId,events:[{name,at,attribution,properties:{...properties,source:'server'}}]});}
function configuredPaymentNotice(config:Record<string,unknown>){const copy=config.copy&&typeof config.copy==='object'?object(config.copy):{};return typeof copy.paymentNotice==='string'&&copy.paymentNotice.trim()?copy.paymentNotice:'未成年人请在监护人同意和指导下使用付费服务；购买前请确认金额、权益和退款规则。';}
export function bootstrapForSite(site:Site){const config=activeSiteConfig(site.config);return BootstrapSchema.parse({appearance:resolveAppearance(config),version:site.version,brandName:site.brandName,logoUrl:site.logoUrl,flags:{requirePhone:config.requirePhone!==false,adUnlock:false,shareQualifies:config.shareQualifies===true},homeSections:config.homeSections,myEntries:config.myEntries,defaultBTab:config.defaultBTab,...(config.tabIcons===undefined?{}:{tabIcons:config.tabIcons}),...(config.copy===undefined?{}:{copy:config.copy}),theme:config.theme,support:config.support,compliance:{requirePaymentConfirmation:false,requireGuardianConfirmation:false,dailySpendLimitFen:null,monthlySpendLimitFen:null,notice:configuredPaymentNotice(config)}});}
export async function registerIdentity(app:FastifyInstance,ctx:Context) {ctx=domain(ctx,'identity');
 await registerAccountSafety(app,ctx);
 app.get('/api/v1/site/bootstrap',async req=>bootstrapForSite(req.site));
 app.post('/api/v1/auth/login',async req=>{
  const body=z.object({code:z.string().min(1).max(300)}).strict().parse(req.body);const wx=await wechat.login(ctx,req.site,body.code);
  const resolved=await resolveWechatIdentity(ctx,req.site,wx);const personId=resolved.personId;await identityEvent(ctx.db,req.site,personId,'identity_resolve',{result:resolved.result,method:'wechat_login'});await ensureActive(ctx,personId);await personRateLimit(ctx,personId,'login');req.principal={personId,siteId:req.site.id,openid:wx.openid};req.log=req.log.child({person_id:personId});return issueSession(ctx,req.site,personId,wx.openid);
 });
 app.post('/api/v1/entry/resolve',async req=>{
  const p=person(req);const body=z.object({scene:z.number().optional(),query:z.record(z.string(),z.string()).optional(),promoLinkId:z.string().optional(),promotionContext:z.string().min(16).max(256).optional(),jumpToken:z.string().optional()}).strict().parse(req.body);
  if(body.query?.devPreview==='1'){
   if(ctx.config.NODE_ENV==='production'||ctx.config.DEV_ADAPTERS!=='true')fail(403,'LOCAL_PREVIEW_DISABLED','本地预览仅限开发环境');
   const dramaId=z.string().regex(/^\d+$/).parse(body.query.dramaId),episodeId=z.string().regex(/^\d+$/).parse(body.query.episodeId);
   const pool=await one(ctx.db,"SELECT id FROM published_site_drama WHERE site_id=? AND drama_id=? AND status='active' AND (starts_at IS NULL OR starts_at<=UTC_TIMESTAMP()) AND (ends_at IS NULL OR ends_at>UTC_TIMESTAMP())",[req.site.id,dramaId]);
   const content=pool&&ctx.queries.promotionContent?await ctx.queries.promotionContent(dramaId,episodeId):null;if(!content)fail(404,'PREVIEW_UNAVAILABLE','该内容尚未发布到本站');
   return {face:'B',reason:'LOCAL_PREVIEW',landing:{route:'/pkg-player/player/index',dramaId,episodeId,episodeNo:content.episodeNo}};
  }
  let entrySource:PromotionSource|null=null;let personId=p.personId;let automaticMergeId:string|undefined;let associationStatus:'none'|'merged'|'independent'='none';let reason='DEFAULT_A';let landing:Record<string,unknown>={route:'/pages/tools/index'};let face:'A'|'B'='A';
  const jt=body.jumpToken??body.query?.jt;
  if(jt)await tx(ctx.db,async db=>{const jump=await one(db,'SELECT * FROM jump_token WHERE token_hash=? AND target_appid=? AND agent_id=? AND target_site_id=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE',[hash(jt),req.site.appId,req.site.agentId,req.site.id]);if(!jump)return;const owner=await one(db,"SELECT id FROM person WHERE id=? AND agent_id=? AND status='active'",[jump.person_id,req.site.agentId]);const origin=await one(db,"SELECT id FROM site WHERE id=? AND agent_id=? AND status='active'",[jump.source_site_id,req.site.agentId]);if(!owner||!origin)return;await assertPersonAgent(db,personId,req.site.agentId);
    await exec(db,'UPDATE jump_token SET used_at=UTC_TIMESTAMP(3) WHERE token_hash=?',[hash(jt)]);await identityEvent(db,req.site,str(jump.person_id),'jump_token_redeem',{result:'redeemed',targetAppId:req.site.appId});const target=str(jump.person_id);if(target!==personId){if(!await canAutoMerge(ctx,db,personId,target)){associationStatus='independent';return;}automaticMergeId=id();await exec(db,"INSERT INTO person_merge(id,source_id,target_id,status,reason) VALUES(?,?,?,'approved','jump_token_empty_identity')",[automaticMergeId,personId,target]);await enqueue(db,'identity.merge',`merge:${automaticMergeId}`,{mergeId:automaticMergeId});associationStatus='merged';await exec(db,"UPDATE person SET status='merging' WHERE id IN (?,?)",[personId,target]);personId=target;}

  });
  if(automaticMergeId){if(!ctx.workflows.runMerge)fail(503,'MERGE_WORKFLOW_UNAVAILABLE','身份合并服务暂不可用');await ctx.workflows.runMerge(automaticMergeId);}
  const promotionContext=body.promotionContext??body.query?.promotionContext;
  if(body.promotionContext&&body.query?.promotionContext&&body.promotionContext!==body.query.promotionContext)fail(400,'PROMOTION_CONFLICT','推广入口参数冲突');
  const promoId=body.promoLinkId??body.query?.promoLinkId??body.query?.pl;
  if(body.promoLinkId&&body.query?.promoLinkId&&body.promoLinkId!==body.query.promoLinkId||body.query?.pl&&promoId!==body.query.pl)fail(400,'PROMOTION_CONFLICT','推广入口参数冲突');
  const queryClickId=z.string().trim().min(1).max(512).optional().parse(body.query?.clickId??body.query?.clickid)??null;
  if(promoId||promotionContext){
   const resolved=await resolvePromotion(ctx,req.site.id,promoId,promotionContext,personId);
   if(resolved){const link=resolved.link,linkId=str(link.id),clickId=promotionContext?resolved.clickId:queryClickId;
    entrySource={channelId:str(link.channel_id),linkId,clickId};
    await tx(ctx.db,async db=>{
     await recordEntrySource(db,personId,req.site.id,entrySource);
     if(resolved.grantQualification)await exec(db,"INSERT INTO bface_qualification(person_id,source_site_id,promo_link_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE status='active',expires_at=NULL",[personId,req.site.id,linkId]);
     const firstTouch=await exec(db,'INSERT INTO attribution(person_id,site_id,promo_link_id,channel_id,current_promo_link_id,current_channel_id,click_id,current_click_id,current_at) VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE current_promo_link_id=VALUES(current_promo_link_id),current_channel_id=VALUES(current_channel_id),current_click_id=VALUES(current_click_id),current_at=VALUES(current_at)',[personId,req.site.id,linkId,link.channel_id,linkId,link.channel_id,clickId,clickId]);
     if(firstTouch===1){const eventId=`activation:${personId}:${req.site.id}`;await enqueue(db,'conversion.activation',eventId,{eventId,personId,siteId:req.site.id,agentId:req.site.agentId,channelId:str(link.channel_id),promoLinkId:linkId,clickId,occurredAt:new Date().toISOString()});}
     await exec(db,'INSERT IGNORE INTO attribution_touch(person_id,site_id,promo_link_id,channel_id,click_id,touched_at) SELECT person_id,site_id,current_promo_link_id,current_channel_id,current_click_id,current_at FROM attribution WHERE person_id=? AND site_id=?',[personId,req.site.id]);
    });
    face=resolved.grantQualification||await qualification(ctx,personId)?'B':'A';reason='VALID_PROMOTION';
    landing=face==='B'&&resolved.dramaId?{route:'/pkg-player/player/index',dramaId:resolved.dramaId,episodeId:str(link.episode_id),episodeNo:num(link.episode_no)}:{route:face==='B'?'/pages/home/index':'/pages/tools/index'};
   }else{reason='INVALID_PROMOTION';landing={route:'/pages/unavailable/index'};face=await qualification(ctx,personId)?'B':'A';}
  }else if(req.site.config.shareQualifies===true&&body.query?.from==='share'&&body.query.dramaId&&await one(ctx.db,"SELECT id FROM published_site_drama WHERE site_id=? AND drama_id=? AND status='active'",[req.site.id,body.query.dramaId])&&ctx.queries.promotionContent&&await ctx.queries.promotionContent(body.query.dramaId)){await exec(ctx.db,"INSERT INTO bface_qualification(person_id,source_site_id,status) VALUES(?,?,'active') ON DUPLICATE KEY UPDATE status='active'",[personId,req.site.id]);face='B';reason='ENABLED_SHARE';landing={route:'/pages/home/index'};
  }else if(await qualification(ctx,personId)){face='B';reason='EXISTING_QUALIFICATION';landing={route:'/pages/home/index'};}
  await enqueue(ctx.db,'analytics.entry',`entry:${id()}`,{personId,siteId:req.site.id,agentId:req.site.agentId,body,face,reason,at:new Date().toISOString()});
  const visitToken=await createVisit(ctx,personId,req.site.id,entrySource);
  if(personId!==p.personId){await revokeSessions(ctx,p.personId);const session=await issueSession(ctx,req.site,personId,p.openid);return {face,landing,reason,associationStatus,visitToken,token:session.token,personId};}return {face,landing,reason,associationStatus,visitToken};
 });
 app.post('/api/v1/identity/jump-tokens',async req=>{const p=person(req);const b=z.object({targetAppId:z.string().min(1)}).strict().parse(req.body);const destination=required(await one(ctx.db,"SELECT id,agent_id FROM site WHERE appid=? AND status='active'",[b.targetAppId]));if(str(destination.agent_id)!==req.site.agentId)fail(403,'CROSS_AGENT_IDENTITY','不支持跨代理商关联账号');await assertPersonAgent(ctx.db,p.personId,req.site.agentId);const value=token();const expiresAt=new Date(Date.now()+600000);await tx(ctx.db,async db=>{await exec(db,'INSERT INTO jump_token(token_hash,person_id,target_appid,expires_at,agent_id,source_site_id,target_site_id) VALUES(?,?,?,?,?,?,?)',[hash(value),p.personId,b.targetAppId,expiresAt,req.site.agentId,req.site.id,destination.id]);await identityEvent(db,req.site,p.personId,'jump_token_issue',{targetAppId:b.targetAppId});});return {token:value,expiresAt:expiresAt.toISOString()};});
 app.post('/api/v1/phone/bind',async req=>{const p=person(req);const b=z.object({code:z.string().min(1),agreementVersion:z.string().min(1).optional(),sharedConsent:z.boolean(),verificationToken:z.string().optional()}).strict().parse(req.body);if(!b.sharedConsent)fail(400,'CONSENT_REQUIRED','同一代理商旗下站点的账号关联需单独同意');const phone=await wechat.phone(ctx,req.site,b.code);const phoneHash=sign(ctx.config.PHONE_HASH_KEY,phone);const masked=`${phone.slice(0,3)}****${phone.slice(-4)}`;
 const result=await tx(ctx.db,async db=>{await exec(db,'INSERT INTO identity_anchor_guard(anchor_key) VALUES(?) ON DUPLICATE KEY UPDATE anchor_key=VALUES(anchor_key)',[hash(JSON.stringify(['agent-phone',req.site.agentId,phoneHash]))]);await assertPersonAgent(db,p.personId,req.site.agentId);if(required(await one(db,'SELECT status FROM person WHERE id=? FOR UPDATE',[p.personId])).status!=='active')fail(409,'IDENTITY_FROZEN','账号状态已变化，请重新登录');const currentBinding=await one(db,'SELECT phone_hash FROM phone_binding WHERE person_id=? FOR UPDATE',[p.personId]);if(currentBinding&&str(currentBinding.phone_hash)!==phoneHash){await consumeVerification(db,p.personId,req.site.id,b.verificationToken);await exec(db,'INSERT INTO identity_anchor_guard(anchor_key) VALUES(?) ON DUPLICATE KEY UPDATE anchor_key=VALUES(anchor_key)',[hash(JSON.stringify(['agent-phone',req.site.agentId,str(currentBinding.phone_hash)]))]);}const candidates=await rows(db,'SELECT person_id FROM phone_alias WHERE agent_id=? AND phone_hash=? UNION SELECT person_id FROM phone_binding WHERE agent_id=? AND phone_hash=?',[req.site.agentId,phoneHash,req.site.agentId,phoneHash]);
 const existing=candidates.length===1?candidates[0]:undefined;let status:'none'|'independent'=candidates.some(row=>str(row.person_id)!==p.personId)?'independent':'none';
 if(existing&&str(existing.person_id)!==p.personId){const target=str(existing.person_id);if(await canAutoMerge(ctx,db,p.personId,target)){const mergeId=id();
 if(currentBinding&&str(currentBinding.phone_hash)!==phoneHash)await exec(db,'INSERT IGNORE INTO phone_alias(agent_id,phone_hash,person_id) VALUES(?,?,?)',[req.site.agentId,currentBinding.phone_hash,p.personId]);
 await exec(db,'INSERT INTO phone_binding(person_id,agent_id,phone_hash,phone_enc,phone_masked,agreement_version,shared_consent) VALUES(?,?,?,?,?,?,1) ON DUPLICATE KEY UPDATE phone_hash=VALUES(phone_hash),phone_enc=VALUES(phone_enc),phone_masked=VALUES(phone_masked),agreement_version=VALUES(agreement_version),shared_consent=1',[p.personId,req.site.agentId,phoneHash,wechat.encryptPhone(ctx,phone),masked,'current']);
 await exec(db,"INSERT INTO person_merge(id,source_id,target_id,status,reason) VALUES(?,?,?,'approved','phone_empty_identity')",[mergeId,p.personId,target]);await enqueue(db,'identity.merge',`merge:${mergeId}`,{mergeId});await exec(db,"UPDATE person SET status='merging' WHERE id IN (?,?)",[p.personId,target]);return {status:'merged' as const,personId:target,mergeId};}}
 await exec(db,'INSERT INTO phone_binding(person_id,agent_id,phone_hash,phone_enc,phone_masked,agreement_version,shared_consent) VALUES(?,?,?,?,?,?,1) ON DUPLICATE KEY UPDATE phone_hash=VALUES(phone_hash),phone_enc=VALUES(phone_enc),phone_masked=VALUES(phone_masked),agreement_version=VALUES(agreement_version),shared_consent=1',[p.personId,req.site.agentId,phoneHash,wechat.encryptPhone(ctx,phone),masked,'current']);if(currentBinding&&str(currentBinding.phone_hash)!==phoneHash)await exec(db,'DELETE FROM phone_alias WHERE agent_id=? AND phone_hash=? AND person_id=?',[req.site.agentId,currentBinding.phone_hash,p.personId]);return {status,personId:p.personId};});
 if(result.status==='merged'){if(!result.mergeId||!ctx.workflows.runMerge)fail(503,'MERGE_WORKFLOW_UNAVAILABLE','身份合并服务暂不可用');await ctx.workflows.runMerge(result.mergeId);await revokeSessions(ctx,p.personId);const session=await issueSession(ctx,req.site,result.personId,p.openid);return {token:session.token,personId:result.personId,phoneMasked:masked,mergeStatus:'merged'};}return {personId:result.personId,phoneMasked:masked,mergeStatus:result.status};
 });
}

export { eraseAccount } from './accounts.js';

export { beginMerge, applyMergeIdentity, finishMerge } from './merge.js';
export async function identityProfile(ctx:Context,personId:string){ctx=domain(ctx,'identity');const row=required(await one(ctx.db,'SELECT p.*,ph.phone_masked FROM person p LEFT JOIN phone_binding ph ON ph.person_id=p.id WHERE p.id=?',[personId]));return {personId,publicId:num(row.public_id),nickname:str(row.nickname),avatarUrl:row.avatar_url?refreshUploadURL(ctx,str(row.avatar_url)):'',phoneMasked:row.phone_masked?str(row.phone_masked):null,phoneBound:row.phone_masked!==null&&row.phone_masked!==undefined,status:str(row.status),autoUnlock:row.auto_unlock===1,autoExplained:row.auto_explained===1,autoPlay:row.auto_play===1};}
export async function publishedCatalogConfiguration(ctx:Context,siteId:string){ctx=domain(ctx,'identity');return {pool:(await rows(ctx.db,'SELECT * FROM published_site_drama WHERE site_id=?',[siteId])).map(r=>({dramaId:str(r.drama_id),status:str(r.status),recommendEnabled:bool(r.recommend_enabled),weight:num(r.weight),startsAt:r.starts_at?str(r.starts_at):null,endsAt:r.ends_at?str(r.ends_at):null,priceOverride:r.price_override===null?null:num(r.price_override)})),home:(await rows(ctx.db,'SELECT * FROM published_home_config WHERE site_id=? ORDER BY weight DESC,id',[siteId])).map(r=>({id:str(r.id),dramaId:r.drama_id?str(r.drama_id):null,kind:str(r.kind),imageUrl:str(r.image_url),weight:num(r.weight),status:str(r.status)}))};}
export async function merchantCandidates(ctx:Context,payChannel:string,identityConnection:PoolConnection){return rows(identityConnection,"SELECT * FROM pay_merchant WHERE provider=? OR (?=1 AND provider='development') ORDER BY id FOR SHARE",[payChannel,ctx.config.NODE_ENV!=='production'&&ctx.config.DEV_ADAPTERS==='true'?1:0]);}
export async function orderAttribution(ctx:Context,personId:string,siteId:string){const snapshot=await sourceSnapshot(ctx,personId,siteId);return{linkId:snapshot.acquisition.kind==='promotion'?snapshot.acquisition.linkId:null,snapshot};}

export { identityManagement } from './management.js';
export { publishConfiguration, registerConfiguration } from './configuration.js';

export * from './management.js';
export async function updateIdentityProfile(ctx:Context,personId:string,changes:{nickname?:string|undefined;avatarUrl?:string|undefined;autoUnlock?:boolean|undefined;autoExplained?:boolean|undefined;autoPlay?:boolean|undefined}){ctx=domain(ctx,'identity');const columns={nickname:'nickname',avatarUrl:'avatar_url',autoUnlock:'auto_unlock',autoExplained:'auto_explained',autoPlay:'auto_play'};for(const [name,value]of Object.entries(changes)){const key=z.enum(['nickname','avatarUrl','autoUnlock','autoExplained','autoPlay']).parse(name);await exec(ctx.db,`UPDATE person SET ${columns[key]}=? WHERE id=?`,[key==='avatarUrl'?stableUploadURL(ctx,str(value),personId):value,personId]);}}
export async function merchantById(ctx:Context,merchantId:string){ctx=domain(ctx,'identity');const row=required(await one(ctx.db,'SELECT id,provider,config FROM pay_merchant WHERE id=?',[merchantId]));return {id:str(row.id),provider:str(row.provider),config:object(row.config)};}

export {mergedIdentityIds} from './accounts.js';

export async function paidTemplateForPerson(ctx:Context,personId:string,siteId:string,visitToken?:unknown){ctx=domain(ctx,'identity');const attribution=await orderAttribution(ctx,personId,siteId),visit=await visitSource(ctx,personId,siteId,visitToken);const base={productIds:null,productPages:null,channelId:null,attribution:{...attribution,snapshot:{...attribution.snapshot,visit}}};if(!visit)return base;const channel=await one(ctx.db,"SELECT id,product_ids,product_pages FROM published_channel WHERE id=? AND site_id=? AND status='active'",[visit.channelId,siteId]);if(!channel)return base;return{...base,productIds:channel.product_ids===null?null:z.array(z.string()).parse(json(channel.product_ids)),productPages:channel.product_pages==null?null:ProductPagesSchema.parse(json(channel.product_pages)),channelId:str(channel.id)};}

export async function publishedSiteVersion(ctx:Context,siteId:string){ctx=domain(ctx,'identity');return num(required(await one(ctx.db,'SELECT published_version FROM site WHERE id=?',[siteId])).published_version);}
export {studioIdentityOptions,studioIdentitySite,studioDistributions,studioDistributionList,studioDistributionCounts,studioPromotion,studioSitePage} from './studio.js';

export {exportOrderNames} from './management.js';

export {saveSiteWorkspace,siteWorkspaceSchema} from './site-workspace.js';

export {validateCompensationTarget,withActiveSitePerson} from './ownership.js';
export {siteSalesOptions,productUsage} from './product-selection.js';

export {promotionMaterial,generatePromotionMaterial,promotionStats} from './promotion.js';

export {createPromotion} from './promotion-creation.js';
export {changeQualification} from './qualification-management.js';
