import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {bindPublicServices} from '../src/app.js';
import {type Site,Fault,exec,one,rows,sign,tx} from '../src/core.js';
import {authenticate,registerIdentity,canAutoMerge,beginMerge,applyMergeIdentity,withActiveSitePerson,validateCompensationTarget} from '../src/modules/identity/index.js';
import {resolveWechatIdentity} from '../src/modules/identity/wechat-identity.js';

test('automatic identity association keeps ambiguous users independent and phone binding usable',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);const app=Fastify();
 const site=(n:number):Site=>({id:String(n),agentId:n===4?'2':'1',domain:`automatic-${n}.local`,appId:`automatic-${n}`,brandName:'QA',logoUrl:'',version:1,config:{}});
 app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({code:e instanceof Fault?e.code:'VALIDATION_ERROR',message:e.message}));
 app.addHook('preHandler',async req=>{req.site=site(Number(req.headers['x-qa-site']??1));if(req.headers.authorization)req.principal=await authenticate(ctx,req)});
 const login=async(n:number,name:string)=>{const r=await app.inject({method:'POST',url:'/api/v1/auth/login',headers:{'x-qa-site':String(n)},payload:{code:'dev:'+name}});assert.equal(r.statusCode,200,r.body);return r.json()};
 const bind=(n:number,token:string,phone:string)=>app.inject({method:'POST',url:'/api/v1/phone/bind',headers:{'x-qa-site':String(n),authorization:'Bearer '+token},payload:{code:'dev:'+phone,agreementVersion:'v1',sharedConsent:true}});
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'One'),(2,'Two')");for(let n=1;n<=4;n++)await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,?,?,?,?,'','{}','{}','active')",[n,n===4?2:1,`automatic-${n}.local`,`automatic-${n}`,'QA']);
  await exec(db,"INSERT INTO agreement(id,title,kind,version_name,content,operator) VALUES(1,'Privacy','privacy','v1','QA','QA')");await registerIdentity(app,ctx);
  await t.test('unique same-agent phone and alias owners deduplicate and empty compatible source associates automatically',async()=>{
   const target=await login(1,'unique-target'),source=await login(2,'unique-source');assert.equal((await bind(1,target.token,'13900000001')).json().mergeStatus,'none');
   await exec(db,'INSERT INTO phone_alias(agent_id,phone_hash,person_id) VALUES(1,?,?)',[sign(ctx.config.PHONE_HASH_KEY,'13900000001'),target.personId]);
   const merged=await bind(2,source.token,'13900000001');assert.equal(merged.statusCode,200,merged.body);assert.equal(merged.json().mergeStatus,'merged');assert.equal(merged.json().personId,target.personId);assert.ok(merged.json().token);assert.equal((await login(2,'unique-source')).personId,target.personId);
   assert.equal((await one(db,'SELECT status FROM person WHERE id=?',[source.personId]))?.status,'merged');assert.equal((await rows(db,'SELECT * FROM phone_alias WHERE person_id=?',[target.personId])).length,1);
  });
  await t.test('same-site different openids retain separate phone owners and repeated binding never jumps randomly',async()=>{
   const a=await login(1,'collision-a'),b=await login(1,'collision-b'),c=await login(2,'collision-c');await bind(1,a.token,'13900000002');
   for(const [sid,user]of [[1,b],[2,c]]as const){const r=await bind(sid,user.token,'13900000002');assert.equal(r.statusCode,200,r.body);assert.equal(r.json().mergeStatus,'independent');assert.equal(r.json().personId,user.personId);assert.equal(r.json().token,undefined);}
   assert.equal((await bind(1,b.token,'13900000002')).json().personId,b.personId);assert.equal((await rows(db,'SELECT * FROM phone_binding WHERE agent_id=1 AND phone_hash=?',[sign(ctx.config.PHONE_HASH_KEY,'13900000002')])).length,3);
   assert.equal(Number((await one(db,"SELECT COUNT(*) n FROM person_merge WHERE status='pending'"))?.n),0);
  });
  await t.test('owned assets, distinct verified UnionIDs and inactive candidates prevent automatic association',async()=>{
   for(const [suffix,mode]of [['03','assets'],['04','union'],['05','inactive']]as const){const a=await login(1,'target-'+mode),b=await login(2,'source-'+mode);await bind(1,a.token,'139000000'+suffix);
    if(mode==='assets')await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,5) ON DUPLICATE KEY UPDATE balance=5',[b.personId]);
    if(mode==='union'){await exec(db,"UPDATE site_user SET unionid='verified-a' WHERE person_id=?",[a.personId]);await exec(db,"UPDATE site_user SET unionid='verified-b' WHERE person_id=?",[b.personId]);}
    if(mode==='inactive')await exec(db,"UPDATE person SET status='inactive' WHERE id=?",[a.personId]);
    const r=await bind(2,b.token,'139000000'+suffix);assert.equal(r.statusCode,200,r.body);assert.equal(r.json().mergeStatus,'independent');assert.ok(await one(db,'SELECT person_id FROM phone_binding WHERE person_id=?',[b.personId]));assert.equal((await login(2,'source-'+mode)).personId,b.personId);
   }
  });
  await t.test('phone owner lookup checks both aliases and primary bindings before choosing any candidate',async()=>{
   const a=await login(1,'alias-owner'),b=await login(1,'primary-owner'),source=await login(3,'ambiguous-source');await bind(1,b.token,'13900000006');
   await exec(db,'INSERT INTO phone_alias(agent_id,phone_hash,person_id) VALUES(1,?,?)',[sign(ctx.config.PHONE_HASH_KEY,'13900000006'),a.personId]);
   const r=await bind(3,source.token,'13900000006');assert.equal(r.statusCode,200,r.body);assert.equal(r.json().mergeStatus,'independent');assert.equal(r.json().personId,source.personId);
  });
  await t.test('jump association conflict preserves account and entry routing semantics without review',async()=>{
   const a=await login(1,'jump-owner'),b=await login(2,'jump-source');await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,20) ON DUPLICATE KEY UPDATE balance=20',[b.personId]);
   await exec(db,"INSERT INTO bface_qualification(person_id,source_site_id,status) VALUES(?,2,'active')",[b.personId]);
   const issued=await app.inject({method:'POST',url:'/api/v1/identity/jump-tokens',headers:{authorization:'Bearer '+a.token,'x-qa-site':'1'},payload:{targetAppId:'automatic-2'}});assert.equal(issued.statusCode,200,issued.body);
   const entry=await app.inject({method:'POST',url:'/api/v1/entry/resolve',headers:{authorization:'Bearer '+b.token,'x-qa-site':'2'},payload:{jumpToken:issued.json().token}});assert.equal(entry.statusCode,200,entry.body);assert.equal(entry.json().associationStatus,'independent');assert.equal(entry.json().reason,'EXISTING_QUALIFICATION');assert.equal(entry.json().face,'B');assert.equal(entry.json().token,undefined);assert.equal((await login(2,'jump-source')).personId,b.personId);
  });
  await t.test('cross-agent phone and jump remain isolated',async()=>{
   const a=await login(1,'cross-one'),b=await login(4,'cross-two');await bind(1,a.token,'13900000007');const r=await bind(4,b.token,'13900000007');assert.equal(r.json().mergeStatus,'none');assert.equal(r.json().personId,b.personId);
   const jump=await app.inject({method:'POST',url:'/api/v1/identity/jump-tokens',headers:{authorization:'Bearer '+a.token,'x-qa-site':'1'},payload:{targetAppId:'automatic-4'}});assert.equal(jump.statusCode,403);
  });
  await t.test('compensation holds identity lock through asset transaction, auto merge rechecks committed source assets',async()=>{
   const target=await login(1,'lock-target'),source=await login(2,'lock-source');let signal!:()=>void;const entered=new Promise<void>(r=>signal=r);let release!:()=>void;const gate=new Promise<void>(r=>release=r);
   const compensation=withActiveSitePerson(ctx,{personId:source.personId,siteId:'2',agentId:'1'},async()=>{signal();await gate;await exec(ctx.domainPools.assets!,'INSERT INTO wallet(person_id,balance) VALUES(?,12) ON DUPLICATE KEY UPDATE balance=12',[source.personId]);});await entered;
   const attempt=tx(ctx.domainPools.identity!,async connection=>canAutoMerge(ctx,connection,source.personId,target.personId));release();await compensation;assert.equal(await attempt,false);
   await assert.rejects(()=>validateCompensationTarget(ctx,{personId:source.personId,siteId:'4'}),e=>e instanceof Fault&&e.code==='IDENTITY_TARGET_INVALID');
  });
  await t.test('inactive UnionID owner yields stable independent new anchor',async()=>{
   const owner=await resolveWechatIdentity(ctx,site(1),{openid:'inactive-union-owner',unionid:'inactive-union'});await exec(db,"UPDATE person SET status='inactive' WHERE id=?",[owner.personId]);
   const child=await resolveWechatIdentity(ctx,site(2),{openid:'inactive-union-child',unionid:'inactive-union'});assert.equal(child.result,'independent');assert.notEqual(child.personId,owner.personId);assert.equal((await resolveWechatIdentity(ctx,site(2),{openid:'inactive-union-child',unionid:'inactive-union'})).personId,child.personId);
  });
  await t.test('independent phone replacement does not keep the removed number as an identity alias',async()=>{
   const target=await login(1,'replace-target'),source=await login(1,'replace-source');await bind(1,target.token,'13900000009');await bind(1,source.token,'13900000010');
   await exec(db,'INSERT INTO phone_alias(agent_id,phone_hash,person_id) VALUES(1,?,?)',[sign(ctx.config.PHONE_HASH_KEY,'13900000010'),source.personId]);
   const verified=await app.inject({method:'POST',url:'/api/v1/identity/reauth',headers:{authorization:'Bearer '+source.token,'x-qa-site':'1'},payload:{code:'dev:replace-source'}});assert.equal(verified.statusCode,200,verified.body);
   const changed=await app.inject({method:'POST',url:'/api/v1/phone/bind',headers:{authorization:'Bearer '+source.token,'x-qa-site':'1'},payload:{code:'dev:13900000009',agreementVersion:'v1',sharedConsent:true,verificationToken:verified.json().verificationToken}});assert.equal(changed.statusCode,200,changed.body);assert.equal(changed.json().mergeStatus,'independent');
   const oldHash=sign(ctx.config.PHONE_HASH_KEY,'13900000010');assert.equal((await rows(db,'SELECT person_id FROM phone_alias WHERE phone_hash=? UNION SELECT person_id FROM phone_binding WHERE phone_hash=?',[oldHash,oldHash])).length,0);
  });
  await t.test('automatic association is durable and recovers from immediate executor failure without manual review',async()=>{
   const target=await login(1,'recover-target'),source=await login(2,'recover-source');await bind(1,target.token,'13900000008');const execute=ctx.workflows.runMerge!;ctx.workflows.runMerge=async()=>{throw new Error('QA simulated worker outage')};
   try{assert.notEqual((await bind(2,source.token,'13900000008')).statusCode,200);}finally{ctx.workflows.runMerge=execute;}
   const merge=await one(db,"SELECT id,status FROM person_merge WHERE source_id=? AND reason='phone_empty_identity'",[source.personId]);assert.equal(merge?.status,'approved');assert.ok(await one(db,"SELECT id FROM job WHERE type='identity.merge' AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.mergeId'))=?",[String(merge!.id)]));
   const started=await beginMerge(ctx,String(merge!.id));const {transferMergeAssets}=await import('../src/modules/assets/index.js');const {transferMergeEngagement}=await import('../src/modules/engagement/index.js');const {transferSupport}=await import('../src/modules/support/index.js');
   await transferMergeAssets(ctx,started);await transferMergeEngagement(ctx,started);await transferSupport(ctx,started.sourceId,started.targetId);await applyMergeIdentity(ctx,String(merge!.id));assert.equal((await one(db,'SELECT status FROM person WHERE id=?',[source.personId]))?.status,'merged');
   await execute(String(merge!.id));await execute(String(merge!.id));assert.equal((await one(db,'SELECT status FROM person WHERE id=?',[source.personId]))?.status,'merged');assert.equal((await login(2,'recover-source')).personId,target.personId);assert.equal((await one(db,'SELECT status FROM person_merge WHERE id=?',[merge!.id]))?.status,'completed');
  });
  await t.test('migration retires only unapproved manual work and preserves approved automatic and running tasks',async()=>{
   const a=await login(1,'migration-a'),b=await login(2,'migration-b');
   await exec(db,"INSERT INTO person_merge(id,source_id,target_id,status,reason,phase) VALUES(9001,?,?,'pending','phone_conflict','pending'),(9002,?,?,'approved','phone_empty_identity','freezing')",[a.personId,b.personId,a.personId,b.personId]);
   await exec(db,"INSERT INTO approval(id,kind,target_id,payload,requester_id,reason) VALUES(9001,'merge','9001','{}',1,'Legacy manual')");
   for(const [id,type,status,payload]of [[9001,'identity.merge','pending',{mergeId:'9001'}],[9002,'identity.merge','pending',{mergeId:'9002'}],[9003,'identity.merge','processing',{mergeId:'9001'}],[9004,'domain.management','pending',{approvalId:'9001'}]]as const)await exec(db,'INSERT INTO job(id,type,dedupe_key,payload,status,run_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())',[id,type,'migration-'+id,JSON.stringify(payload),status]);
   const migration=await readFile(new URL('../migrations/041_automatic_identity_only.sql',import.meta.url),'utf8');for(const sql of migration.split(';').map(x=>x.trim()).filter(x=>x.startsWith('UPDATE ')))await exec(db,sql);
   assert.equal((await one(db,'SELECT status FROM person_merge WHERE id=9001'))?.status,'rejected');assert.equal((await one(db,'SELECT status FROM person_merge WHERE id=9002'))?.status,'approved');
   assert.deepEqual((await rows(db,'SELECT status FROM job WHERE id BETWEEN 9001 AND 9004 ORDER BY id')).map(r=>r.status),['completed','pending','processing','completed']);
  });
 }finally{await app.close();await cleanup();}
});
