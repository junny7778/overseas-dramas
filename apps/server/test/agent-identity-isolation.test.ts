import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {bindPublicServices} from '../src/app.js';
import {type Site,Fault,exec,one,rows,str,hash,sign} from '../src/core.js';
import {authenticate,registerIdentity,qualification,hasPhone} from '../src/modules/identity/index.js';
import {runMerge} from '../src/merge-workflow.js';
import {hasHistory} from '../src/modules/engagement/index.js';
import {assetSummary,me,ownsDrama} from '../src/modules/assets/index.js';

test('agent isolation across phone, tokens, sessions, approvals and assets',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);
 const site=(n:number):Site=>({id:String(n),agentId:n===3?'2':'1',domain:`isolate${n}.local`,appId:`wx-isolate-${n}`,brandName:'QA',logoUrl:'',version:1,config:{}});
 const app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({code:e instanceof Fault?e.code:'VALIDATION_ERROR',message:e.message}));
 app.addHook('preHandler',async req=>{req.site=site(Number(req.headers['x-site']??1));if(req.headers.authorization)req.principal=await authenticate(ctx,req)});
 const call=(path:string,sid:number,token:string|undefined,body:unknown)=>app.inject({method:'POST',url:path,headers:{'x-site':String(sid),...(token?{authorization:`Bearer ${token}`}:{})},payload:body as Record<string,unknown>});
 const login=async(sid:number,name:string)=>{const r=await call('/api/v1/auth/login',sid,undefined,{code:`dev:${name}`});assert.equal(r.statusCode,200,r.body);return r.json() as {personId:string;token:string}};
 const bind=(sid:number,token:string,phone='13900001111')=>call('/api/v1/phone/bind',sid,token,{code:`dev:${phone}`,agreementVersion:'v1',sharedConsent:true});
 try{
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(1,'A','active'),(2,'B','active')");
  for(let n=1;n<=3;n++)await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,?,?,?,'QA','','{}','{}','active')",[n,site(n).agentId,site(n).domain,site(n).appId]);
  await exec(db,"INSERT INTO agreement(id,title,kind,version_name,content,operator) VALUES(1,'隐私政策','privacy','v1','QA','QA')");
  await registerIdentity(app,ctx);
  const a=await login(1,'owner-a'),b=await login(3,'owner-b');
  await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,200)',[a.personId]);
  await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 DAY))',[a.personId]);
  await exec(db,"INSERT INTO bface_qualification(person_id,source_site_id,status) VALUES(?,1,'active')",[a.personId]);
  await exec(db,"INSERT INTO coin_lot(id,person_id,kind,amount,remaining,source_type,source_id,site_id,agent_id) VALUES(1,?,'paid',200,200,'qa','1',1,1)",[a.personId]);
  await exec(db,"INSERT INTO episode_entitlement(person_id,episode_id,drama_id,source,site_id) VALUES(?,1,1,'coin',1)",[a.personId]);
  await exec(db,'INSERT INTO watch_progress(person_id,drama_id,episode_id,episode_no,seconds,site_id) VALUES(?,1,1,1,30,1)',[a.personId]);
  await t.test('same phone binds independently; balance, membership and qualification stay isolated',async()=>{
   for(const [sid,user]of [[1,a],[3,b]]as const){const r=await bind(sid,user.token);assert.equal(r.statusCode,200,r.body);assert.equal(r.json().mergeStatus,'none');assert.equal(r.json().personId,user.personId)}
   assert.notEqual(a.personId,b.personId);const own=await me(ctx,a.personId),other=await me(ctx,b.personId);assert.equal(own.balance,200);assert.ok(own.memberUntil);assert.equal(other.balance,0);assert.equal(other.memberUntil,null);assert.equal(await ownsDrama(ctx,a.personId,'1'),true);assert.equal(await ownsDrama(ctx,b.personId,'1'),false);assert.equal(await hasHistory(ctx,a.personId,'1'),true);assert.equal(await hasHistory(ctx,b.personId,'1'),false);assert.equal((await assetSummary(ctx,a.personId)).balance,200);assert.equal((await assetSummary(ctx,b.personId)).hasAssets,false);
   assert.equal(await qualification(ctx,b.personId),false);assert.equal(await one(db,'SELECT person_id FROM member_entitlement WHERE person_id=?',[b.personId]),undefined);
   assert.equal((await rows(db,'SELECT * FROM person_merge')).length,0);
   await exec(db,'UPDATE phone_binding SET shared_consent=0 WHERE person_id=?',[b.personId]);assert.equal(await hasPhone(ctx,b.personId),true);
   const switched=await call('/api/v1/entry/resolve',3,a.token,{});assert.equal(switched.statusCode,401);
   const fake='qa-wrong-owner';await ctx.redis.set(`session:${hash(fake)}`,JSON.stringify({personId:a.personId,siteId:'3',openid:'owner-b'}),{EX:60});
   const forged=await call('/api/v1/entry/resolve',3,fake,{});assert.equal(forged.json().code,'CROSS_AGENT_IDENTITY');await ctx.redis.del(`session:${hash(fake)}`);
  });
  await t.test('same-agent phone merge preserves assets and the old phone becomes a scoped alias',async()=>{
   const c=await login(2,'same-agent-phone');assert.equal((await bind(2,c.token,'13900002222')).statusCode,200);
   // Use the public reauthentication endpoint before changing the phone.
   const reauth=await call('/api/v1/identity/reauth',2,c.token,{code:'dev:same-agent-phone'});
   assert.equal(reauth.statusCode,200,reauth.body);
   const merged=await call('/api/v1/phone/bind',2,c.token,{code:'dev:13900001111',agreementVersion:'v1',sharedConsent:true,verificationToken:reauth.json().verificationToken});
   assert.equal(merged.statusCode,200,merged.body);assert.equal(merged.json().mergeStatus,'merged');assert.equal(merged.json().personId,a.personId);assert.equal((await assetSummary(ctx,a.personId)).balance,200);
   a.token=(await login(1,'owner-a')).token;
   const alias=await one(db,'SELECT agent_id FROM phone_alias WHERE person_id=? AND phone_hash=?',[a.personId,sign(ctx.config.PHONE_HASH_KEY,'13900002222')]);assert.equal(str(alias?.agent_id),'1');
   const d=await login(3,'alias-other-agent');const independent=await bind(3,d.token,'13900002222');assert.equal(independent.statusCode,200,independent.body);assert.equal(independent.json().mergeStatus,'none');
  });
  await t.test('cross-agent tokens are refused and legacy tokens cannot link identities',async()=>{
   const denied=await call('/api/v1/identity/jump-tokens',1,a.token,{targetAppId:site(3).appId});assert.equal(denied.statusCode,403);assert.equal(denied.json().code,'CROSS_AGENT_IDENTITY');
   await exec(db,'INSERT INTO jump_token(token_hash,person_id,target_appid,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))',[hash('legacy-cross'),a.personId,site(3).appId]);
   const resolved=await call('/api/v1/entry/resolve',3,b.token,{query:{jt:'legacy-cross'}});assert.equal(resolved.statusCode,200,resolved.body);assert.equal(resolved.json().token,undefined);assert.equal(resolved.json().face,'A');
   assert.equal((await rows(db,'SELECT * FROM person_merge WHERE source_id=? OR target_id=?',[b.personId,b.personId])).length,0);
  });
  await t.test('same-agent token is single use, target scoped and expiry checked',async()=>{
   const issued=await call('/api/v1/identity/jump-tokens',1,a.token,{targetAppId:site(2).appId});assert.equal(issued.statusCode,200,issued.body);
   const cross=await call('/api/v1/entry/resolve',3,b.token,{jumpToken:issued.json().token});assert.equal(cross.statusCode,200);assert.equal(cross.json().token,undefined);
   const c=await login(2,'token-conflict'); // Existing different OpenID on site 2 keeps an independent identity.
   const result=await call('/api/v1/entry/resolve',2,c.token,{jumpToken:issued.json().token});assert.equal(result.statusCode,200,result.body);
   const merges=await rows(db,'SELECT id FROM person_merge WHERE source_id=?',[c.personId]);assert.equal(merges.length,0);assert.equal(result.json().associationStatus,'independent');
   await call('/api/v1/entry/resolve',2,c.token,{jumpToken:issued.json().token});assert.equal((await rows(db,'SELECT id FROM person_merge WHERE source_id=?',[c.personId])).length,0);
   const exp=await call('/api/v1/identity/jump-tokens',1,a.token,{targetAppId:site(2).appId});await exec(db,'UPDATE jump_token SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE token_hash=?',[hash(exp.json().token)]);
   await call('/api/v1/entry/resolve',2,c.token,{jumpToken:exp.json().token});assert.equal((await rows(db,'SELECT id FROM person_merge WHERE source_id=?',[c.personId])).length,0);
  });
  await t.test('same-agent token automatically links an empty identity',async()=>{
   const source=await login(1,'fresh-token-source'),target=await login(2,'fresh-token-target');
   const issued=await call('/api/v1/identity/jump-tokens',1,source.token,{targetAppId:site(2).appId});assert.equal(issued.statusCode,200,issued.body);
   const linked=await call('/api/v1/entry/resolve',2,target.token,{jumpToken:issued.json().token});assert.equal(linked.statusCode,200,linked.body);assert.equal(linked.json().personId,source.personId);assert.ok(linked.json().token);
   const again=await call('/api/v1/entry/resolve',2,linked.json().token,{jumpToken:issued.json().token});assert.equal(again.statusCode,200,again.body);assert.equal(again.json().token,undefined);
  });
  await t.test('parallel phone binding serializes within each agent without global conflicts',async()=>{
   const users=await Promise.all([1,1,1,3,3,3].map(async(sid,i)=>({sid,...await login(sid,`parallel-phone-${i}`)})));
   const results=await Promise.all(users.map(u=>bind(u.sid,u.token,'13900009999')));
   for(const result of results)assert.equal(result.statusCode,200,result.body);
   assert.equal(results.filter(r=>r.json().mergeStatus==='none').length,2);
   const bindings=await rows(db,"SELECT agent_id,COUNT(*) n FROM phone_binding WHERE phone_masked='139****9999' GROUP BY agent_id");assert.equal(bindings.length,2);assert.ok(bindings.every(b=>Number(b.n)===3));
  });
  await t.test('automatic merge worker rejects cross-agent jobs before moving assets',async()=>{
   await exec(db,"INSERT INTO person_merge(id,source_id,target_id,reason) VALUES(123,?,?,'test')",[b.personId,a.personId]);
   const denied=(e:unknown)=>e instanceof Fault&&e.code==='CROSS_AGENT_IDENTITY';
   await exec(db,"UPDATE person_merge SET status='approved' WHERE id=123");for(let i=0;i<2;i++)await assert.rejects(()=>runMerge(ctx,'123'),denied);
   assert.equal((await assetSummary(ctx,a.personId)).balance,200);assert.equal((await assetSummary(ctx,b.personId)).balance,0);assert.equal((await one(db,'SELECT status FROM person WHERE id=?',[b.personId]))?.status,'active');assert.equal(await one(db,'SELECT merge_id FROM asset_merge_receipt WHERE merge_id=123'),undefined);
  });
 }finally{await app.close();await cleanup()}
});
