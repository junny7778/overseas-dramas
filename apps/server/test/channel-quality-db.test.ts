import test from 'node:test';
import {z} from 'zod';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {readFile} from 'node:fs/promises';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {bindPublicServices} from '../src/app.js';
import {authenticate,registerIdentity,eventAttributions} from '../src/modules/identity/index.js';
import {registerAssets,applyPayment,closeAccountAssets} from '../src/modules/assets/index.js';
import {aggregateChannels,refreshChannelQuality,refreshSourceReports,appendEvents} from '../src/modules/analytics/index.js';
import {createVisit,mergeSources,sourceSnapshot} from '../src/modules/identity/sources.js';
import {runMerge} from '../src/merge-workflow.js';
import {eraseAccount} from '../src/modules/identity/accounts.js';
import {identityAdminRead} from '../src/modules/identity/management.js';
import {resolveWechatIdentity} from '../src/modules/identity/wechat-identity.js';
import {registerMiniappContractValidation} from '../src/platform/operation-contracts.js';
import {type Site,exec,one,rows,object,Fault,id,tx} from '../src/core.js';
import {activeSiteConfig} from '@drama/contracts';

test('channel acquisition, visit offers, snapshots, long-term reporting and legacy migration',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);const app=Fastify();
 const config={requirePhone:false,productIds:['101','102'],recommendedProductId:'101',payChannel:'thirdparty_embed'};
 const sites:Record<string,Site>={one:{id:'1',agentId:'1',domain:'one.local',appId:'wx-development-one',brandName:'One',logoUrl:'',version:1,config},two:{id:'2',agentId:'1',domain:'two.local',appId:'wx-development-two',brandName:'Two',logoUrl:'',version:1,config}};
 app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({code:e instanceof Fault?e.code:e.name,message:e.message}));
 registerMiniappContractValidation(app);
 app.addHook('onRequest',async req=>{req.site=sites[req.headers.host==='two.local'?'two':'one']!;req.principal=await authenticate(ctx,req);});
 async function call(path:string,payload?:unknown,auth='',visit?:string,host='one.local') {const response=await app.inject({method:payload===undefined?'GET':'POST',url:path,headers:{host,...(auth?{authorization:`Bearer ${auth}`} : {}),...(visit?{'x-visit-token':visit}:{})},...(payload===undefined?{}:{payload})});return response;}
 async function ok(path:string,payload?:unknown,auth='',visit?:string,host='one.local'){const r=await call(path,payload,auth,visit,host);assert.equal(r.statusCode,200,r.body);return r.json();}
 const order=(productId:string,key:string)=>({productId,idempotencyKey:key,platform:'android',context:{source:'channel-quality-test'}});
 let a:{token:string;personId:string},natural:{token:string;personId:string},visitA='',visitB='',orderA:any,orderB:any;
 const acquiredDay='2026-01-02',paidDay='2026-04-20';
 const eventPeople:string[]=[];
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Test')");
  for(const site of Object.values(sites))await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,1,?,?,?,'',?,?,'active')",[site.id,site.domain,site.appId,site.brandName,JSON.stringify(config),JSON.stringify(config)]);
  for(const [pid,amount]of [['101',100],['102',200]])await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base) VALUES(?,?,'coin',?,10)",[pid,pid,amount]);
  await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'Development','development','{\"notifySecret\":\"test-only\"}')");
  await exec(db,"UPDATE pay_merchant SET daily_limit_fen=10000000 WHERE provider='development'");
  await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,status,total_episodes,free_episodes,unit_price_coin,license_until,filing_no) VALUES(1,'Test','','','[]','[]','published',1,1,1,'2099-01-01','fixture')");
  await exec(db,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec) VALUES(1,'test','/test.mp4','',60)");await exec(db,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(1,1,1,1,60,'published')");
  await exec(db,"INSERT INTO published_site_drama(id,site_id,drama_id,status) VALUES(1,1,1,'active'),(2,2,1,'active')");
  await exec(db,"INSERT INTO channel(id,site_id,name,product_ids,recommended_product_id,paywall_title) VALUES(11,1,'A','[\"101\"]',101,'Offer A'),(12,1,'B','[\"102\"]',102,'Offer B'),(21,2,'Other site','[\"101\"]',101,'Other')");await exec(db,'INSERT INTO published_channel SELECT * FROM channel');
  await exec(db,"INSERT INTO promo_link(id,site_id,channel_id,drama_id,episode_id) VALUES(31,1,11,1,1),(32,1,12,1,1),(33,2,21,1,1)");await exec(db,'INSERT INTO published_promo_link SELECT * FROM promo_link');
  await registerIdentity(app,ctx);await registerAssets(app,ctx);
  await t.test('first A then B preserves acquisition, direct visits use site offers, malformed and foreign context rejected',async()=>{
   a=await ok('/api/v1/auth/login',{code:'dev:quality-A'});const entryA=await ok('/api/v1/entry/resolve',{promoLinkId:'31',query:{clickId:'click-A'}},a.token);visitA=entryA.visitToken;
   assert.ok(visitA);assert.deepEqual((await ok('/api/v1/products',undefined,a.token,visitA)).items.map((p:any)=>p.id),['101']);const concurrentOrders=await Promise.all(Array.from({length:4},()=>ok('/api/v1/orders',order('101','quality-initial-A'),a.token,visitA)));orderA=concurrentOrders[0];assert.ok(concurrentOrders.every(item=>item.orderNo===orderA.orderNo));
   const entryB=await ok('/api/v1/entry/resolve',{promoLinkId:'32',query:{clickId:'click-B'}},a.token);visitB=entryB.visitToken;
   const list=await ok('/api/v1/products',undefined,a.token,visitB);assert.equal(list.template.channelId,'12');assert.deepEqual(list.items.map((p:any)=>p.id),['102']);
   assert.equal((await call('/api/v1/orders',order('101','hidden-in-B'),a.token,visitB)).statusCode,403);
   orderB=await ok('/api/v1/orders',order('102','quality-after-B'),a.token,visitB);const snapshot=object((await one(db,'SELECT attribution_snapshot FROM commerce_order WHERE order_no=?',[orderB.orderNo]))?.attribution_snapshot);assert.equal(object(snapshot.acquisition).channelId,'11');assert.equal(object(snapshot.current).channelId,'12');assert.equal(object(snapshot.paymentTemplate).channelId,'12');assert.equal(snapshot.windowDays,undefined);
   assert.equal((await ok('/api/v1/orders',order('101','quality-initial-A'),a.token,visitB)).orderNo,orderA.orderNo);
   const repeats=await Promise.all(Array.from({length:4},()=>ok('/api/v1/orders',order('101','quality-initial-A'),a.token,visitB)));
   assert.ok(repeats.every(item=>item.orderNo===orderA.orderNo));
   assert.equal((await call('/api/v1/orders',{...order('101','quality-initial-A'),platform:'pc'},a.token,visitB)).statusCode,409);
   assert.equal((await call('/api/v1/orders',order('102','quality-initial-A'),a.token,visitB)).statusCode,409);

   await ok('/api/v1/entry/resolve',{},a.token);assert.equal((await ok('/api/v1/products',undefined,a.token)).template,null);assert.equal((await sourceSnapshot(ctx,a.personId,'1')).current?.channelId,'12');
   assert.equal((await call('/api/v1/products',undefined,a.token,'forged-context-000000')).statusCode,409);
   const other=await ok('/api/v1/auth/login',{code:'dev:other'});assert.equal((await call('/api/v1/products',undefined,other.token,visitB)).statusCode,409);
   const otherSite=await ok('/api/v1/auth/login',{code:'dev:quality-A'},'',undefined,'two.local');assert.equal((await call('/api/v1/products',undefined,otherSite.token,visitB,'two.local')).statusCode,409);
   const foreign=await ok('/api/v1/entry/resolve',{promoLinkId:'31'},otherSite.token,undefined,'two.local');assert.equal(foreign.reason,'INVALID_PROMOTION');
  });
  await t.test('natural acquisition never becomes channel acquisition; invalid links and disabled channels use defaults',async()=>{
   natural=await ok('/api/v1/auth/login',{code:'dev:natural'});await ok('/api/v1/entry/resolve',{},natural.token);await ok('/api/v1/entry/resolve',{promoLinkId:'32'},natural.token);
   const snapshot=await sourceSnapshot(ctx,natural.personId,'1');assert.equal(snapshot.acquisition.kind,'direct');assert.equal(snapshot.acquisition.channelId,null);assert.equal(snapshot.current?.channelId,'12');const profileSources=await identityAdminRead(ctx,'attributions',{personId:natural.personId});assert.equal(profileSources[0]?.acquisition_kind,'自然进入');assert.equal(profileSources[0]?.recent_channel_name,'B');
   await exec(db,"UPDATE published_channel SET status='inactive' WHERE id=12");assert.equal((await ok('/api/v1/products',undefined,a.token,visitB)).template,null);await exec(db,"UPDATE published_channel SET status='active' WHERE id=12");
   await exec(db,'UPDATE site_visit SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY) WHERE person_id=?',[natural.personId]);
   assert.equal(activeSiteConfig({attributionWindowDays:7}).attributionWindowDays,undefined);
  });
  await t.test('concurrent first entries freeze one acquisition and expired visits cannot select offers',async()=>{
   const user=await ok('/api/v1/auth/login',{code:'dev:concurrent-quality'});
   await Promise.all([ok('/api/v1/entry/resolve',{promoLinkId:'31'},user.token),ok('/api/v1/entry/resolve',{promoLinkId:'32'},user.token)]);
   const first=(await sourceSnapshot(ctx,user.personId,'1')).acquisition;assert.equal(first.kind,'promotion');assert.ok(['11','12'].includes(first.channelId!));
   const later=await ok('/api/v1/entry/resolve',{promoLinkId:'32'},user.token);assert.deepEqual((await sourceSnapshot(ctx,user.personId,'1')).acquisition,first);
   await exec(db,'UPDATE site_visit SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY) WHERE person_id=?',[user.personId]);assert.equal((await call('/api/v1/products',undefined,user.token,later.visitToken)).statusCode,409);
  });
  await t.test('existing order price and benefits survive later product changes',async()=>{
   const user=await ok('/api/v1/auth/login',{code:'dev:old-price'});await ok('/api/v1/entry/resolve',{},user.token);const orderBefore=await ok('/api/v1/orders',order('101','price-before-update'),user.token);
   await exec(db,'UPDATE product SET price_fen=999,coin_base=99 WHERE id=101');await applyPayment(ctx,{orderNo:orderBefore.orderNo,status:'PAID',amountFen:100,merchantId:'1',tradeNo:'old-price-fixture'});
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=?',[user.personId]))?.balance),10);await exec(db,'UPDATE product SET price_fen=100,coin_base=10 WHERE id=101');
  });
  await t.test('no cutoff for historical touches; event time uses previous touch, never future touch',async()=>{
   await exec(db,'UPDATE attribution_touch SET touched_at=? WHERE person_id=? AND channel_id=11',['2026-01-01 00:00:00',a.personId]);await exec(db,'UPDATE attribution_touch SET touched_at=? WHERE person_id=? AND channel_id=12',['2026-04-01 00:00:00',a.personId]);
   const events=await eventAttributions(ctx,a.personId,'1',['2026-03-01T00:00:00Z','2026-05-01T00:00:00Z','2025-01-01T00:00:00Z']);assert.deepEqual(events.map(x=>x.channelId),['11','12',null]);
  });
  await t.test('real credit preserves amount and idempotency; postback follows visit B while quality follows acquisition A',async()=>{
   const paid=await applyPayment(ctx,{orderNo:orderB.orderNo,status:'PAID',amountFen:200,merchantId:'1',tradeNo:'qa-quality-B'});assert.equal(paid.status,'CREDITED');await applyPayment(ctx,{orderNo:orderB.orderNo,status:'PAID',amountFen:200,merchantId:'1',tradeNo:'qa-quality-B'});
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=?',[a.personId]))?.balance),10);
   const event=object((await one(db,"SELECT payload FROM job WHERE type='conversion.payment' AND dedupe_key=?",[`payment:${orderB.orderNo}`]))?.payload);assert.equal(event.channelId,'12');assert.equal(event.clickId,'click-B');
   const directOrder=await ok('/api/v1/orders',order('101','direct-quality'),a.token);await applyPayment(ctx,{orderNo:directOrder.orderNo,status:'PAID',amountFen:100,merchantId:'1',tradeNo:'qa-direct'});const directEvent=object((await one(db,'SELECT payload FROM job WHERE dedupe_key=?',[`payment:${directOrder.orderNo}`]))?.payload);assert.equal(directEvent.channelId,null);
  });
  await t.test('lifetime income after 30 days belongs to acquisition A, refunds and cohort ROI are consistent',async()=>{
   await exec(db,'UPDATE site_acquisition SET acquired_at=? WHERE person_id=? AND site_id=1',[acquiredDay+' 04:00:00',a.personId]);
   await exec(db,'UPDATE commerce_order SET credited_at=?,paid_at=? WHERE person_id=? AND credited_at IS NOT NULL',[paidDay+' 04:00:00',paidDay+' 04:00:00',a.personId]);
   await exec(db,"INSERT INTO channel_spend(id,site_id,agent_id,channel_id,day,amount_fen,source,updated_by) VALUES(?,1,1,11,?,100,'fixture',1)",[id(),acquiredDay]);
   await aggregateChannels(ctx,acquiredDay);let metrics=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[acquiredDay]))?.metrics);assert.equal(metrics.definitionVersion,2);assert.equal(metrics.cohortUsers,1);assert.equal(object(metrics.lifetime).netRevenueFen,300);assert.equal(object(metrics.lifetime).roi,3);assert.equal(object(object(metrics.cohortRevenue)['30']).revenueFen,0);
   await aggregateChannels(ctx,paidDay);const reportA=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[paidDay]))?.metrics),reportB=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=12 AND day=?',[paidDay]))?.metrics);assert.equal(reportA.grossRevenueFen,300);assert.equal(reportB.grossRevenueFen,0);
   const orderRow=await one(db,'SELECT id FROM commerce_order WHERE order_no=?',[orderB.orderNo]);await exec(db,"INSERT INTO refund(id,order_id,status,reason,completed_at) VALUES(?,?,'completed','fixture',?)",[id(),orderRow?.id,paidDay+' 10:00:00']);
   await refreshChannelQuality(ctx,paidDay);metrics=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[acquiredDay]))?.metrics);assert.equal(object(metrics.lifetime).netRevenueFen,100);assert.equal(object(metrics.lifetime).refundedFen,200);
   const daily=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[paidDay]))?.metrics);assert.equal(daily.currentRevenueFen,100);
  });
  await t.test('expired raw events never turn historical retention into zero; matching saved cohorts survive and stale cohorts invalidate',async()=>{
   const initial=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[acquiredDay]))?.metrics);assert.equal(initial.day1Returning,null);assert.equal(initial.day1Retention,null);assert.equal(initial.funnelAvailable,false);assert.equal(object(initial.lifetime).netRevenueFen,100);
   await exec(db,"UPDATE channel_report SET metrics=JSON_SET(metrics,'$.day1Returning',1,'$.day7Returning',1,'$.funnelAvailable',CAST('true' AS JSON),'$.funnel',CAST(? AS JSON)) WHERE channel_id=11 AND day=?",[JSON.stringify([{name:'page_view',people:1}]),acquiredDay]);
   await aggregateChannels(ctx,acquiredDay);const preserved=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[acquiredDay]))?.metrics);assert.equal(preserved.day1Retention,1);assert.equal(preserved.day7Retention,1);assert.deepEqual(preserved.funnel,[{name:'page_view',people:1}]);
   await exec(db,"UPDATE channel_report SET metrics=JSON_SET(metrics,'$.eventCohortSignature','stale-membership') WHERE channel_id=11 AND day=?",[acquiredDay]);await aggregateChannels(ctx,acquiredDay);const invalidated=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[acquiredDay]))?.metrics);assert.equal(invalidated.day1Retention,null);assert.equal(invalidated.funnelAvailable,false);assert.equal(object(invalidated.lifetime).netRevenueFen,100);
  });
  await t.test('full chained merges refresh historical sales/refund days and deduplicate retention across old identities',async()=>{
   const first=await ok('/api/v1/auth/login',{code:'dev:merge-first'}),second=await ok('/api/v1/auth/login',{code:'dev:merge-second'}),last=await ok('/api/v1/auth/login',{code:'dev:merge-last'});
   await ok('/api/v1/entry/resolve',{promoLinkId:'31'},first.token);const secondEntry=await ok('/api/v1/entry/resolve',{promoLinkId:'32'},second.token);await ok('/api/v1/entry/resolve',{},last.token);
   const ago=(n:number)=>new Date(Date.now()-n*86400000).toISOString().slice(0,10),cohortDay=ago(60),secondDay=ago(59),lastDay=ago(58),saleDay=ago(45),refundDay=ago(44);
   for(const [pid,date]of [[first.personId,cohortDay],[second.personId,secondDay],[last.personId,lastDay]])await exec(db,'UPDATE site_acquisition SET acquired_at=? WHERE person_id=?',[date+' 01:00:00',pid]);
   const sale=await ok('/api/v1/orders',order('102','merge-old-sale'),second.token,secondEntry.visitToken);await applyPayment(ctx,{orderNo:sale.orderNo,status:'PAID',amountFen:200,merchantId:'1',tradeNo:'merge-old-sale'});
   await exec(db,'UPDATE commerce_order SET credited_at=?,paid_at=? WHERE order_no=?',[saleDay+' 04:00:00',saleDay+' 04:00:00',sale.orderNo]);
   const saved=await one(db,'SELECT id,attribution_snapshot FROM commerce_order WHERE order_no=?',[sale.orderNo]);await exec(db,"INSERT INTO refund(id,order_id,status,reason,completed_at) VALUES(?,?,'completed','merge-refund',?)",[id(),saved?.id,refundDay+' 04:00:00']);
   for(const pid of [first.personId,second.personId]){eventPeople.push(pid);await appendEvents(ctx,{personId:pid,siteId:'1',agentId:'1',events:[{name:'page_view',at:secondDay+'T04:00:00Z'}]},id());}
   for(const day of [cohortDay,secondDay,saleDay,refundDay])await aggregateChannels(ctx,day);
   assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=12 AND day=?',[saleDay]))?.metrics).grossRevenueFen,200);
   async function mergeAndRefresh(source:string,target:string){const mergeId=id();await exec(db,"INSERT INTO person_merge(id,source_id,target_id,status,reason) VALUES(?,?,?,'approved','channel-review')",[mergeId,source,target]);await runMerge(ctx,mergeId);const job=await one(db,"SELECT payload FROM job WHERE type='analytics.sources.changed' AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.personIds[0]'))=? ORDER BY id DESC LIMIT 1",[source]);const payload=object(job?.payload);assert.deepEqual(payload.personIds,[source,target]);await refreshSourceReports(ctx,z.array(z.iso.date()).parse(payload.days),z.array(z.string()).parse(payload.personIds));}
   await mergeAndRefresh(second.personId,first.personId);await mergeAndRefresh(first.personId,last.personId);
   const metrics=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[cohortDay]))?.metrics);assert.equal(metrics.cohortUsers,1);assert.equal(metrics.day1Returning,1);assert.equal(metrics.day1Retention,1);assert.equal(object(metrics.lifetime).grossRevenueFen,200);assert.equal(object(metrics.lifetime).refundedFen,200);
   assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=12 AND day=?',[saleDay]))?.metrics).grossRevenueFen,0);assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[saleDay]))?.metrics).grossRevenueFen,200);
   assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=12 AND day=?',[refundDay]))?.metrics).refundedFen,0);assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[refundDay]))?.metrics).refundedFen,200);
   assert.deepEqual((await one(db,'SELECT attribution_snapshot FROM commerce_order WHERE order_no=?',[sale.orderNo]))?.attribution_snapshot,saved?.attribution_snapshot);
   await exec(db,"UPDATE channel_report SET metrics=JSON_SET(metrics,'$.grossRevenueFen',999) WHERE channel_id=12 AND day=?",[saleDay]);await refreshSourceReports(ctx,[cohortDay]);assert.equal(object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=12 AND day=?',[saleDay]))?.metrics).grossRevenueFen,0);
  });
  await t.test('verified account erasure removes click and visit details while historical financial cohorts remain stable',async()=>{
   const code='dev:delete-quality',user=await ok('/api/v1/auth/login',{code}),entry=await ok('/api/v1/entry/resolve',{promoLinkId:'31',query:{clickId:'erase-click'}},user.token);
   await exec(db,'UPDATE site_acquisition SET acquired_at=? WHERE person_id=?',['2025-07-01 01:00:00',user.personId]);
   const sale=await ok('/api/v1/orders',order('101','erasure-sale'),user.token,entry.visitToken);await applyPayment(ctx,{orderNo:sale.orderNo,status:'PAID',amountFen:100,merchantId:'1',tradeNo:'erasure-sale'});await exec(db,'UPDATE commerce_order SET credited_at=?,paid_at=? WHERE order_no=?',['2025-08-01 04:00:00','2025-08-01 04:00:00',sale.orderNo]);
   await aggregateChannels(ctx,'2025-07-01');const before=object((await one(db,"SELECT metrics FROM channel_report WHERE channel_id=11 AND day='2025-07-01'"))?.metrics);
   const verified=await ok('/api/v1/identity/reauth',{code},user.token),deletion=await ok('/api/v1/me/deletion-request',{verificationToken:verified.verificationToken,confirmed:true,reason:'channel review'},user.token);
   await closeAccountAssets(ctx,{deletionId:deletion.id,personId:user.personId,siteId:'1',agentId:'1'});await eraseAccount(ctx,deletion.id);await eraseAccount(ctx,deletion.id);
   assert.equal((await one(db,'SELECT click_id FROM site_acquisition WHERE person_id=?',[user.personId]))?.click_id,null);for(const table of ['attribution','site_visit','attribution_touch'])assert.equal((await rows(db,`SELECT person_id FROM ${table} WHERE person_id=?`,[user.personId])).length,0);
   await aggregateChannels(ctx,'2025-07-01');const after=object((await one(db,"SELECT metrics FROM channel_report WHERE channel_id=11 AND day='2025-07-01'"))?.metrics);assert.equal(after.cohortUsers,before.cohortUsers);assert.deepEqual(after.lifetime,before.lifetime);assert.equal(object(after.lifetime).grossRevenueFen,100);
  });
  await t.test('source merge chooses earliest acquisition including direct and latest touch, cleans duplicate source records',async()=>{
   await exec(db,'UPDATE site_acquisition SET acquired_at=? WHERE person_id=? AND site_id=1',['2025-01-01 00:00:00',natural.personId]);
   const identityDb=ctx.domainPools.identity!;await tx(identityDb,db=>mergeSources(db,a.personId,natural.personId));const snapshot=await sourceSnapshot(ctx,natural.personId,'1');assert.equal(snapshot.acquisition.kind,'direct');assert.equal(snapshot.current?.channelId,'12');assert.equal((await rows(db,'SELECT * FROM site_acquisition WHERE person_id=?',[a.personId])).length,0);assert.equal((await rows(db,'SELECT * FROM site_visit WHERE person_id IN (?,?)',[a.personId,natural.personId])).length,0);
  });
  await t.test('migration marks historical evidence explicitly and does not rewrite old order snapshots',async()=>{
   // Replay the migration against a seeded pre-upgrade shape in this disposable database.
   const before=await one(db,'SELECT attribution_snapshot FROM commerce_order WHERE order_no=?',[orderB.orderNo]);
   await exec(db,'DROP VIEW v_analytics_acquisition');await exec(db,'DROP TABLE site_acquisition');await exec(db,'DROP TABLE site_visit');
   const migration=await readFile(new URL('../migrations/049_acquisition_sources.sql',import.meta.url),'utf8');for(const sql of migration.split(';').map(x=>x.trim()).filter(Boolean))await exec(db,sql);
   const legacy=await one(db,'SELECT * FROM site_acquisition WHERE person_id=? AND site_id=1',[natural.personId]);assert.equal(legacy?.source_kind,'legacy_promotion');assert.deepEqual((await one(db,'SELECT attribution_snapshot FROM commerce_order WHERE order_no=?',[orderB.orderNo]))?.attribution_snapshot,before?.attribution_snapshot);
   const snapshot=await sourceSnapshot(ctx,natural.personId,'1');assert.equal(snapshot.acquisition.kind,'legacy_promotion');
   await createVisit(ctx,natural.personId,'1',{channelId:'12',linkId:'32',clickId:null});assert.equal((await sourceSnapshot(ctx,natural.personId,'1')).acquisition.kind,'legacy_promotion');
   const legacyDay=new Date(new Date(String(legacy?.acquired_at)).getTime()+8*3600000).toISOString().slice(0,10);
   await exec(db,"INSERT INTO channel_spend(id,site_id,agent_id,channel_id,day,amount_fen,source,updated_by) VALUES(?,1,1,11,?,100,'legacy-fixture',1) ON DUPLICATE KEY UPDATE amount_fen=100",[id(),legacyDay]);await aggregateChannels(ctx,legacyDay);
   const legacyReport=object((await one(db,'SELECT metrics FROM channel_report WHERE channel_id=11 AND day=?',[legacyDay]))?.metrics);assert.ok(Number(legacyReport.legacySourceUsers)>0);assert.equal(object(legacyReport.lifetime).roi,null);assert.equal(object(object(legacyReport.cohortRevenue)['7']).roi,null);

  });
 }finally{for(const pid of eventPeople)await ctx.clickhouse.command({query:'ALTER TABLE events DELETE WHERE person_id={pid:String}',query_params:{pid},clickhouse_settings:{mutations_sync:'2'}});await app.close();await cleanup();}
});
