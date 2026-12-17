import {saveSiteWorkspace} from '../src/modules/identity/site-workspace.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows,enqueue,Fault,type Site} from '../src/core.js';
import {registerEngagement,chinaDay} from '../src/modules/engagement/index.js';
import {runJobOnce,scheduleRecurring} from '../src/jobs.js';
import {currentSnapshot} from '../src/modules/identity/configuration.js';
import {registerMiniappContractValidation} from '../src/platform/operation-contracts.js';

test('subscription retirement preserves check-in rewards and historical assets',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 const config={subscriptionTemplates:['old-template'],subscriptionReward:56,notificationTemplates:{checkin_reminder:{templateId:'old-template'}},checkinRewards:[5,8,10,12,15,18,25]};
 const site:Site={id:'1',agentId:'1',appId:'wx-development-retired',domain:'retired.local',brandName:'QA',logoUrl:'',version:1,config};
 try{
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(1,'QA','active')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,status,config,published_config) VALUES(1,1,?,?,?,'','active',?,?)",[site.domain,site.appId,site.brandName,JSON.stringify(config),JSON.stringify(config)]);
  await exec(db,"INSERT INTO person(id,public_id,agent_id) VALUES(1,100001,1),(2,100002,1)");
  await exec(db,"INSERT INTO site_user(id,site_id,person_id,openid) VALUES(1,1,1,'qa-user'),(2,1,2,'qa-fresh')");
  await exec(db,"INSERT INTO wallet(person_id,balance) VALUES(1,56)");
  await exec(db,"INSERT INTO reward_grant(person_id,type,source_key,amount) VALUES(1,'subscription','once',56)");
  await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(1,1,56,56,'credit','subscription','1:once',1,1)");
  await exec(db,"INSERT INTO message_authorization(person_id,site_id,template_id,remaining) VALUES(1,1,'old-template',1)");
  await exec(db,"INSERT INTO notification(id,person_id,site_id,type,day,template_id,payload) VALUES(1,1,1,'checkin_reminder',?,'old-template','{}')",[chinaDay()]);
  registerMiniappContractValidation(app);
  app.addHook('onRequest',async req=>{req.site=site;req.principal={personId:req.headers['x-qa-person']==='2'?'2':'1',siteId:'1',openid:'qa-user'};});
  app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:500).send({code:error instanceof Fault?error.code:'INTERNAL_ERROR',message:error.message}));
  await registerEngagement(app,ctx);
  await t.test('old and new users cannot authorize or claim subscription rewards',async()=>{
   for(const personId of ['1','2']){const response=await app.inject({method:'POST',url:'/api/v1/welfare/subscribe',headers:{'x-qa-person':personId},payload:{acceptedTemplateIds:['old-template']}});assert.equal(response.statusCode,410,response.body);assert.equal(response.json().code,'SUBSCRIPTION_RETIRED');}
   assert.equal((await rows(db,'SELECT * FROM reward_grant')).length,1);
   assert.equal((await rows(db,'SELECT * FROM subscription')).length,0);
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=1'))?.balance),56);
  });
  await t.test('welfare returns only check-in state; check-in credits once without a notification',async()=>{
   const before=await app.inject('/api/v1/welfare');assert.deepEqual(Object.keys(before.json()).sort(),['rewards','signedToday','streak']);assert.equal(before.json().signedToday,false);
   const first=await app.inject({method:'POST',url:'/api/v1/welfare/checkin',payload:{}});assert.equal(first.statusCode,200,first.body);assert.equal(first.json().reward,5);assert.equal(first.json().balance,61);
   const second=await app.inject({method:'POST',url:'/api/v1/welfare/checkin',payload:{}});assert.equal(second.statusCode,200,second.body);assert.equal(second.json().reward,0);assert.equal(second.json().balance,61);
   assert.equal((await app.inject('/api/v1/welfare')).json().signedToday,true);
   assert.equal((await rows(db,'SELECT * FROM notification')).length,1);
   assert.equal((await rows(db,"SELECT * FROM coin_ledger WHERE ref_type='subscription'")).length,1);
   assert.equal((await rows(db,"SELECT * FROM coin_ledger WHERE ref_type='checkin'")).length,1);
  });
  await t.test('queued legacy send and schedule jobs finish without sending or consuming grants',async()=>{
   await enqueue(db,'subscription.send','retired-send',{notificationId:'1'});await enqueue(db,'notification.schedule','retired-schedule',{});
   assert.equal(await runJobOnce(ctx),true);assert.equal(await runJobOnce(ctx),true);
   assert.deepEqual((await rows(db,"SELECT status FROM job WHERE dedupe_key IN ('retired-send','retired-schedule')")).map(row=>row.status),['done','done']);
   assert.equal((await one(db,'SELECT provider_message_id FROM notification WHERE id=1'))?.provider_message_id,null);
   assert.equal(Number((await one(db,'SELECT remaining FROM message_authorization WHERE person_id=1'))?.remaining),1);
   await scheduleRecurring(ctx);
   assert.equal((await rows(db,"SELECT * FROM job WHERE type='notification.schedule'")).length,1);
  });
  await t.test('existing site snapshots remove retired settings and preserve check-in configuration',async()=>{
   const snapshot=await currentSnapshot(db,'1');assert.equal(snapshot.config.subscriptionReward,undefined);assert.equal(snapshot.config.subscriptionTemplates,undefined);assert.equal(snapshot.config.notificationTemplates,undefined);assert.deepEqual(snapshot.config.checkinRewards,config.checkinRewards);
  });
  await t.test('saving a legacy site removes retired keys from stored and published configuration',async()=>{
   await saveSiteWorkspace(ctx,'1',{version:1,site:{config},changes:[]},'1',async(table,id)=>one(db,`SELECT * FROM ${table} WHERE id=?`,[id]));
   const stored=await one(db,'SELECT config,published_config FROM site WHERE id=1');
   for(const value of [stored?.config,stored?.published_config]){const clean=typeof value==='string'?JSON.parse(value):value;assert.equal(clean.subscriptionReward,undefined);assert.equal(clean.subscriptionTemplates,undefined);assert.equal(clean.notificationTemplates,undefined);assert.deepEqual(clean.checkinRewards,config.checkinRewards);}
  });
 }finally{await app.close();await cleanup();}
});
