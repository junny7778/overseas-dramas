import {registerPromotionPages} from './modules/identity/promotion.js';
import {registerSiteLogos} from './modules/identity/logos.js';
import {registerStudio} from './studio-workflow.js';
import {registerAdminRoutePolicies} from './platform/admin-route-policy.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { z } from 'zod';
import { requestRateLimit } from './platform/request-security.js';
import { parseTrustedProxies, resolveClientIp } from './platform/client-ip.js';
import { type Context, Fault, fail, hash, one, num, str } from './core.js';
import { resolveSite, authenticate, registerIdentity, identityProfile, mergedIdentityIds } from './modules/identity/index.js';
import { registerCatalog, registerMedia, promotionContent } from './modules/catalog/index.js';
import { registerAssets, batchEpisodeAssets, assetSummary, ownsOrder, ownsDrama, accountClosed, eraseDeviceClaims } from './modules/assets/index.js';
import { registerEngagement, registerIngest, batchEpisodeWatched, hasHistory, eraseEngagement } from './modules/engagement/index.js';
import { registerAdmin } from './modules/admin/index.js';
import { registerFinanceReport } from './modules/finance-report/index.js';
import { registerDev } from './dev.js';
import { registerSupport, anonymizeSupport } from './modules/support/index.js';
import { deleteUploadedObjects, deleteLocalPersonUploads, registerStorage } from './platform/storage.js';
import { validateProduction, validateRuntimeDatabases } from './platform/startup.js';
import { runMerge } from './merge-workflow.js';
import { registerMiniappContractValidation } from './platform/operation-contracts.js';
import { eraseAnalyticsPerson, registerObservability } from './modules/analytics/index.js';
export function bindPublicServices(ctx:Context){ ctx.workflows.runMerge=mergeId=>runMerge(ctx,mergeId);ctx.queries.accountClosed=id=>accountClosed(ctx,id);ctx.workflows.erasePrivacy=async pid=>{for(const identityId of await mergedIdentityIds(ctx,pid)){await eraseDeviceClaims(ctx,identityId);const profile=await identityProfile(ctx,identityId);await deleteUploadedObjects(ctx,[profile.avatarUrl]);await anonymizeSupport(ctx,identityId);await deleteLocalPersonUploads(ctx,identityId);await eraseEngagement(ctx,identityId);await eraseAnalyticsPerson(ctx,identityId);}};ctx.queries.assetSummary=pid=>assetSummary(ctx,pid);ctx.queries.promotionContent=(did,eid)=>promotionContent(ctx,did,eid);ctx.queries.orderOwned=(pid,no)=>ownsOrder(ctx,pid,no);ctx.queries.dramaAccessible=async(pid,did)=>await ownsDrama(ctx,pid,did)||await hasHistory(ctx,pid,did);ctx.queries.episodeAssets=(pid,ids)=>batchEpisodeAssets(ctx,pid,ids);ctx.queries.episodeWatched=(pid,ids)=>batchEpisodeWatched(ctx,pid,ids);return ctx;}
export async function buildApp(ctx:Context) {
 const trustedProxies=parseTrustedProxies(ctx.config.TRUSTED_PROXY_CIDRS);
 bindPublicServices(ctx);
 await validateProduction(ctx);
 const app=Fastify({logger:{level:process.env.LOG_LEVEL??'info',redact:['req.headers.authorization','req.headers.x-visit-token','req.headers.x-qa-secret','req.body.password','req.body.currentPassword','req.body.newPassword','req.body.otp','req.body.code','req.body.contact']},bodyLimit:128*1024,trustProxy:false,requestTimeout:15000});
 const operationContracts=registerMiniappContractValidation(app);
 registerAdminRoutePolicies(app);
 await registerObservability(app,ctx);
 app.decorateRequest('rawBody','');app.removeContentTypeParser('application/json');app.addContentTypeParser('application/json',{parseAs:'string'},(req,body,done)=>{try{req.rawBody=typeof body==='string'?body:body.toString();done(null,JSON.parse(req.rawBody));}catch{done(new Fault(400,'INVALID_JSON','JSON格式无效'));}});
 await app.register(helmet);
 await app.register(cors,{origin:ctx.config.ADMIN_ORIGINS.split(','),methods:['GET','POST','PUT','PATCH','DELETE'],allowedHeaders:['Content-Type','Authorization','X-HTTP-Method-Override','X-Device-Id','X-Visit-Token'],exposedHeaders:['X-Admin-Auth-Version','Content-Disposition']});
 app.decorateRequest('clientIp','');
 app.decorateRequest('principal',null);app.decorateRequest('admin',null);
 app.setErrorHandler((error,req,reply)=>{const fault=error instanceof Fault?error:null;const isValidation=error instanceof z.ZodError||(typeof error==='object'&&error!==null&&'validation'in error&&!!error.validation);const status=fault?.status??(isValidation?400:500);req.log.error({err:status>=500?error:undefined,code:fault?.code??(isValidation?'VALIDATION_ERROR':'INTERNAL_ERROR')},'request_failed');return reply.code(status).send({code:fault?.code??(isValidation?'VALIDATION_ERROR':'INTERNAL_ERROR'),message:fault?.message??(isValidation?'请求参数不符合接口约定':'服务暂时不可用'),requestId:req.id});});
 app.addHook('onRequest',async req=>{
  req.log=req.log.child({request_id:req.id,site_id:null,person_id:null});
  req.clientIp=resolveClientIp(req.raw.socket.remoteAddress??req.ip,req.headers['x-forwarded-for'],trustedProxies);
  req.log=req.log.child({request_id:req.id,site_id:null,person_id:null,client_ip:req.clientIp});
  const path=req.url.split('?')[0]??req.url;
  if(['/healthz','/readyz','/health/live','/health/ready'].includes(path))return;
  await requestRateLimit(ctx,req,'ip');
  if(req.url.startsWith('/api/v1/')){req.site=await resolveSite(ctx,req);req.principal=await authenticate(ctx,req);req.log=req.log.child({site_id:req.site.id,person_id:req.principal?.personId??null});}
  await requestRateLimit(ctx,req,'person');
 });
 app.get('/healthz',async()=>({ok:true,role:ctx.config.ROLE}));
 app.get('/health/live',async()=>({ok:true,role:ctx.config.ROLE}));
 const readiness=async()=>{
  try{if(ctx.config.NODE_ENV==='production')await validateRuntimeDatabases(ctx);await one(ctx.db,'SELECT 1');await ctx.redis.ping();const result=await ctx.clickhouse.ping();if(!result.success)throw new Error('ClickHouse ping failed');}
  catch(error){app.log.warn({err:error},'readiness_failed');fail(503,'DEPENDENCIES_UNAVAILABLE','服务依赖暂不可用');}
  return {ok:true,role:ctx.config.ROLE};
 };
 app.get('/readyz',readiness);
 app.get('/health/ready',readiness);
 if(ctx.config.ROLE==='api'){await registerIdentity(app,ctx);await registerPromotionPages(app,ctx);await registerSiteLogos(app,ctx);await registerCatalog(app,ctx);await registerAssets(app,ctx);await registerEngagement(app,ctx);await registerSupport(app,ctx);await registerAdmin(app,ctx);await registerStudio(app,ctx);await registerMedia(app,ctx);await registerFinanceReport(app,ctx);await registerDev(app,ctx);await registerStorage(app,ctx);}
 if(ctx.config.ROLE==='ingest')await registerIngest(app,ctx);
 if(ctx.config.ROLE==='api')app.addHook('onReady',async()=>{const missing=[...operationContracts.expected].filter(name=>!operationContracts.registered.has(name));if(missing.length)throw new Error(`Miniapp routes missing: ${missing.join(',')}`);});
 return app;
}
