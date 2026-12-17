import {bindPublicServices} from '../src/app.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {type Site,Fault,exec,one,rows,str} from '../src/core.js';
import {resolveWechatIdentity} from '../src/modules/identity/wechat-identity.js';
import {identityManagement} from '../src/modules/identity/management.js';
import {authenticate,registerIdentity} from '../src/modules/identity/index.js';

test('agent-scoped WeChat identities, backfill, conflicts and site ownership',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 const site=(n:number,agentId='1'):Site=>({id:String(n),agentId,domain:`s${n}.local`,appId:`wx-${n}`,brandName:'QA',logoUrl:'',version:1,config:{}});
 const login=(n:number,openid:string,unionid?:string,agentId='1')=>resolveWechatIdentity(ctx,site(n,agentId),{openid,...(unionid?{unionid}:{})});
 try{
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(1,'One','active'),(2,'Two','active')");
  for(let i=1;i<=10;i++)await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status,published_version) VALUES(?,?,?,?,?,'','{}','{}','active',?)",[i,i===3?2:1,`s${i}.local`,`wx-${i}`,'QA',i===10?0:1]);
  await t.test('same agent links across sites; another agent stays separate',async()=>{
   const a=await login(1,'a','Union-A'),b=await login(2,'b','Union-A'),c=await login(3,'c','Union-A','2');
   assert.equal(a.personId,b.personId);assert.equal(b.result,'unionid_linked');assert.notEqual(a.personId,c.personId);
  });
  await t.test('missing UnionID remains site scoped; later backfill keeps public identity',async()=>{
   const a=await login(4,'legacy'),other=await login(5,'legacy');assert.notEqual(a.personId,other.personId);
   const before=await one(db,'SELECT public_id FROM person WHERE id=?',[a.personId]);
   assert.deepEqual(await login(4,'legacy','Union-legacy'),{personId:a.personId,result:'unionid_backfilled'});
   assert.equal((await login(6,'later','Union-legacy')).personId,a.personId);
   assert.deepEqual(await one(db,'SELECT public_id FROM person WHERE id=?',[a.personId]),before);
   assert.equal((await login(4,'legacy')).personId,a.personId);
   await assert.rejects(()=>login(4,'legacy','wrong'),e=>e instanceof Fault&&e.code==='WECHAT_IDENTITY_CHANGED');
  });
  await t.test('backfill conflict preserves independent accounts without manual review',async()=>{
   const a=await login(7,'old-a'),b=await login(8,'old-b','Union-conflict');
   await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,120)',[a.personId]);
   assert.equal((await login(7,'old-a','Union-conflict')).result,'independent');
   await login(7,'old-a','Union-conflict');await login(8,'old-b','Union-conflict');
   const pending=await rows(db,"SELECT * FROM person_merge WHERE reason='independent' AND ((source_id=? AND target_id=?) OR (source_id=? AND target_id=?))",[a.personId,b.personId,b.personId,a.personId]);
   assert.equal(pending.length,0);
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=?',[a.personId]))?.balance),120);
   assert.equal((await login(8,'old-b')).personId,b.personId);
   const independent=await login(9,'ambiguous-new','Union-conflict');assert.equal(independent.result,'independent');assert.notEqual(independent.personId,a.personId);assert.notEqual(independent.personId,b.personId);assert.equal((await login(9,'ambiguous-new','Union-conflict')).personId,independent.personId);
  });
  await t.test('parallel first logins converge and identifiers are case sensitive',async()=>{
   const result=await Promise.all(Array.from({length:16},(_,i)=>login(i%2?1:2,'parallel','Union-parallel')));
   assert.equal(new Set(result.map(r=>r.personId)).size,1);
   const lower=await login(1,'Case-OpenID','case-union'),upper=await login(1,'case-openid','Case-union');
   assert.notEqual(lower.personId,upper.personId);
   const different=await login(1,'parallel-other','Union-parallel');assert.equal(different.result,'independent');assert.notEqual(different.personId,result[0]?.personId);
   const columns=await rows(db,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('site','site_user') AND COLUMN_NAME='open_platform_id'");assert.equal(columns.length,0);
  });
  await t.test('site identity changes are allowed only before use',async()=>{
   const store=identityManagement(ctx,async(table,target)=>one(db,`SELECT * FROM ${table} WHERE id=?`,[target]));
   const update=(target:string,values:Record<string,unknown>,version=1)=>store.command({action:'update',resource:'sites',target,values,version,adminId:'1'});
   await assert.rejects(()=>update('1',{agent_id:'2'}),e=>e instanceof Fault&&e.code==='SITE_IDENTITY_LOCKED');
   await assert.rejects(()=>update('1',{appid:'wx-changed'}),e=>e instanceof Fault&&e.code==='SITE_IDENTITY_LOCKED');
   await update('10',{agent_id:'2',appid:'wx-unused'});
   assert.equal(str((await one(db,'SELECT agent_id FROM site WHERE id=10'))?.agent_id),'2');
   await assert.rejects(()=>login(10,'stale'),e=>e instanceof Fault&&e.code==='SITE_IDENTITY_CHANGED');
   await assert.rejects(()=>update('1',{open_platform_id:'spoof'}),e=>e instanceof Fault&&e.code==='FIELD_INVALID');
  });
  await t.test('public login accepts only WeChat code and uses the new resolver',async()=>{
   const app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({code:e instanceof Fault?e.code:'VALIDATION_ERROR'}));
   app.addHook('preHandler',async req=>{req.site=site(9)});await registerIdentity(app,ctx);
   try{
    const first=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{code:'dev:http-user'}});assert.equal(first.statusCode,200,first.body);
    const again=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{code:'dev:http-user'}});assert.equal(again.json().personId,first.json().personId);
    const spoof=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{code:'dev:http-user',unionid:'spoof',agentId:'2'}});assert.equal(spoof.statusCode,400);
   }finally{await app.close()}
  });
  await t.test('verified phone stays separate across agents and retains existing balance',async()=>{
   bindPublicServices(ctx);
   const target=await login(9,'phone-target','Union-phone'),source=await login(3,'phone-source','Union-phone','2');assert.notEqual(target.personId,source.personId);
   await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,75)',[target.personId]);
   await exec(db,"INSERT INTO agreement(id,title,kind,version_name,content,operator) VALUES(1,'隐私政策','privacy','v1','QA','QA')");
   const app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({code:e instanceof Fault?e.code:'VALIDATION_ERROR',message:e.message}));
   app.addHook('preHandler',async req=>{req.site=req.headers['x-qa-site']==='3'?site(3,'2'):site(9);if(req.headers.authorization)req.principal=await authenticate(ctx,req)});await registerIdentity(app,ctx);
   const httpLogin=async(code:string,sid:string)=>{const response=await app.inject({method:'POST',url:'/api/v1/auth/login',headers:{'x-qa-site':sid},payload:{code:'dev:'+code}});assert.equal(response.statusCode,200,response.body);return response.json()};
   try{
    const a=await httpLogin('phone-target','9'),b=await httpLogin('phone-source','3');
    const bind=(token:string,sid:string)=>app.inject({method:'POST',url:'/api/v1/phone/bind',headers:{authorization:'Bearer '+token,'x-qa-site':sid},payload:{code:'dev:13987654321',agreementVersion:'v1',sharedConsent:true}});
    const first=await bind(a.token,'9');assert.equal(first.statusCode,200,first.body);
    const merged=await bind(b.token,'3');assert.equal(merged.statusCode,200,merged.body);assert.equal(merged.json().mergeStatus,'none');assert.equal(merged.json().personId,source.personId);assert.equal(merged.json().token,undefined);
    assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=?',[target.personId]))?.balance),75);
    assert.equal((await login(3,'phone-source','Union-phone','2')).personId,source.personId);
    assert.equal((await rows(db,'SELECT person_id FROM phone_binding WHERE phone_hash=(SELECT phone_hash FROM phone_binding WHERE person_id=?)',[target.personId])).length,2);
    assert.equal((await rows(db,'SELECT id FROM person_merge WHERE source_id=? OR target_id=?',[source.personId,source.personId])).length,0);
   }finally{await app.close()}
  });
 }finally{await cleanup()}
});
