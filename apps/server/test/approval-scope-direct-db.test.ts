import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,hash,Fault} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {permissionCatalog} from '@drama/contracts';

test('direct qualification and site prices preserve authorization, validation and atomic save; only financial approvals remain actionable',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({message:e.message}));
 const call=(method:'GET'|'POST'|'PATCH',url:string,payload?:unknown,actor='writer')=>app.inject({method,url,headers:{authorization:'Bearer '+actor},...(payload?{payload:payload as never}:{})});
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'one'),(2,'two')");
  for(const id of ['1','2'])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,?,?,?,?,'','{}','{}','active')",[id,id,id+'.test','wx'+id,id]);
  await exec(db,"INSERT INTO person(id,public_id,agent_id) VALUES(1,101,1),(2,102,2)");
  await exec(db,"INSERT INTO site_user(id,site_id,person_id,openid) VALUES(1,1,1,'one'),(2,2,2,'two')");
  for(const [id,username,permissions] of [['1','writer',permissionCatalog.map(p=>p.key)],['2','reviewer',permissionCatalog.map(p=>p.key)],['3','limited',['person.read','site.read','site.drama.write']],['4','scoped',['person.qualification.write']]] as const){
   await seedRbacAccount(db,{id,username,permissions:[...permissions],siteIds:['1'],protected:id==='1'||id==='2'});
   await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(username),id]);
  }
  await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=4 AND scope='platform'");
  await registerAdmin(app,ctx);
  const qualification={siteId:'1',status:'active',reason:'用户资格修正'};
  assert.equal((await call('POST','/admin/v1/people/1/qualification',qualification,'limited')).statusCode,403);
  assert.equal((await call('POST','/admin/v1/people/2/qualification',{...qualification,siteId:'2'},'scoped')).statusCode,403);
  const granted=await call('POST','/admin/v1/people/1/qualification',qualification,'scoped');assert.equal(granted.statusCode,200,granted.body);
  assert.equal((await one(db,'SELECT status FROM bface_qualification WHERE person_id=1'))!.status,'active');
  assert.equal((await call('POST','/admin/v1/people/1/qualification',{...qualification,status:'revoked'})).statusCode,200);
  assert.equal((await one(db,'SELECT status FROM bface_qualification WHERE person_id=1'))!.status,'revoked');
  assert.ok(await one(db,"SELECT id FROM audit_log WHERE action='person.qualification.change' AND JSON_UNQUOTE(JSON_EXTRACT(details,'$.reason'))=?",[qualification.reason]));
  await exec(db,"UPDATE person SET status='deleted' WHERE id=1");assert.equal((await call('POST','/admin/v1/people/1/qualification',qualification)).statusCode,409);await exec(db,"UPDATE person SET status='active' WHERE id=1");
  assert.equal((await call('POST','/admin/v1/people/1/qualification-request',qualification)).statusCode,404);
  assert.equal((await call('POST','/admin/v1/people/1/episode-refund-request',{episodeId:'1',reason:'old'})).statusCode,404);
  await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,total_episodes,free_episodes,unit_price_coin,license_until,filing_no) VALUES(1,'one','','','[]','[]',1,0,10,'2030-01-01','test')");
  const price={site_id:'1',drama_id:'1',status:'active',weight:0,starts_at:null,ends_at:null,price_override:20};
  assert.equal((await call('POST','/admin/v1/resources/site-dramas',price,'limited')).statusCode,403);
  const created=await call('POST','/admin/v1/resources/site-dramas',price);assert.equal(created.statusCode,200,created.body);const rowId=created.json().id;
  const update=await call('PATCH',`/admin/v1/resources/site-dramas/${rowId}`,{version:1,price_override:30});assert.equal(update.statusCode,200,update.body);
  assert.equal((await call('PATCH',`/admin/v1/resources/site-dramas/${rowId}`,{version:1,price_override:40})).statusCode,409);
  const version=Number((await one(db,'SELECT version FROM site WHERE id=1'))!.version);
  const batch={version,site:{brand_name:'updated'},changes:[{action:'update',resource:'site-dramas',id:rowId,version:2,values:{price_override:40}}]};
  const saved=await call('POST','/admin/v1/sites/1/workspace',batch);assert.equal(saved.statusCode,200,saved.body);assert.equal(saved.json().approvalRequired,false);
  assert.equal(Number((await one(db,'SELECT price_override FROM site_drama WHERE id=?',[rowId]))!.price_override),40);
  const stale=await call('POST','/admin/v1/sites/1/workspace',{...batch,version:Number((await one(db,'SELECT version FROM site WHERE id=1'))!.version),site:{brand_name:'must not save'}});assert.equal(stale.statusCode,409,stale.body);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))!.brand_name,'updated');
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM approval'))!.n),0);
  await exec(db,"INSERT INTO approval(id,site_id,kind,target_id,payload,requester_id,reason) VALUES(900,1,'qualification','1','{}',1,'legacy'),(901,1,'resource.update','1','{}',1,'legacy'),(902,1,'episode_refund','1','{}',1,'legacy')");
  for(const id of ['900','901','902'])assert.equal((await call('POST',`/admin/v1/approvals/${id}/decide`,{decision:'approve',reason:'test'},'reviewer')).statusCode,409);
  for(const [kind,path,values] of [['coin_grant','coin-grant',{amount:5}],['adjust','adjust',{delta:-1}],['member_grant','member-grant',{days:3}]] as const){
   const requested=await call('POST',`/admin/v1/people/1/${path}-request`,{siteId:'1',reason:'financial review',...values,...(kind==='adjust'?{}:{requestId:randomUUID()})});assert.equal(requested.statusCode,200,requested.body);
   const aid=requested.json().id;assert.equal((await call('POST',`/admin/v1/approvals/${aid}/decide`,{decision:'reject'},'reviewer')).statusCode,400);assert.equal((await call('POST',`/admin/v1/approvals/${aid}/decide`,{decision:'reject',reason:'   '},'reviewer')).statusCode,400);assert.equal((await one(db,'SELECT kind FROM approval WHERE id=?',[aid]))!.kind,kind);
   assert.equal((await call('POST',`/admin/v1/approvals/${aid}/decide`,{decision:'approve',reason:'self'})).statusCode,403);
   const approved=await call('POST',`/admin/v1/approvals/${aid}/decide`,{decision:'approve'},'reviewer');assert.equal(approved.statusCode,200,approved.body);
   assert.equal((await one(db,'SELECT status FROM approval WHERE id=?',[aid]))!.status,'approved');
   assert.equal((await one(db,'SELECT execution_status FROM approval WHERE id=?',[aid]))!.execution_status,'completed');
  }
  assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=1'))!.balance),4);
  assert.ok(await one(db,"SELECT person_id FROM member_entitlement WHERE person_id=1 AND expires_at>UTC_TIMESTAMP()"));
  const pending=await call('GET','/admin/v1/approvals?view=pending',undefined,'reviewer');assert.equal(pending.statusCode,200,pending.body);assert.equal(pending.json().items.length,0);
 }finally{await app.close();await cleanup();}
});
