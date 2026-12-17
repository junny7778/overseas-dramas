import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
import {Fault,exec,hash,rows} from '../apps/server/src/core.js';
import {bindPublicServices} from '../apps/server/src/app.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {registerSupport} from '../apps/server/src/modules/support/index.js';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
test('data services FAQ and agreement API lifecycle and authorization',async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);const app=Fastify();
 app.setErrorHandler((e:any,_r:any,reply:any)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({message:e.message,code:e.code}));
 app.addHook('onRequest',async(req:any)=>{req.site={id:String(req.headers['x-qa-site']??'1')};});
 const call=(path:string,method='GET',payload?:unknown,token='root',site='1')=>app.inject({url:path,method,payload,headers:{authorization:`Bearer ${token}`,'x-qa-site':site}});
 const ok=async(path:string,method='GET',payload?:unknown,token='root',site='1')=>{const r=await call(path,method,payload,token,site);assert.equal(r.statusCode,200,r.body);return r.json();};
 let fid='',global='',aid='';
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Data QA')");
 for(const id of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,1,?,?,?,'','{}','{}','active')",[id,`data-${id}.test`,`data-${id}`,`Data ${id}`]);
 for(const [id,token,permissions,siteIds]of [[100,'root',permissionCatalog.map(p=>p.key),undefined],[101,'scoped',['faq.read','faq.write','agreement.read','agreement.write'],['1']],[102,'reader',['faq.read','agreement.read'],['1']]] as const){await seedRbacAccount(db,{id:String(id),username:token,permissions:[...permissions],...(siteIds?{siteIds:[...siteIds]}:{allSites:true,protected:true})});if(siteIds)await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=? AND scope='platform'",[id]);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(token),id]);}
 await registerAdmin(app,ctx);await registerSupport(app,ctx);await app.ready();
 await t.test('FAQ create, global + site visibility, other-site isolation',async()=>{const g=await ok('/admin/v1/resources/faqs','POST',{site_id:null,question:'全局问题',answer:'全局答案',status:'active'});global=g.id;const f=await ok('/admin/v1/resources/faqs','POST',{site_id:'1',question:'专项问题',answer:'专项答案',status:'active'},'scoped');fid=f.id;assert.equal((await ok('/api/v1/support/faqs')).items.length,2);assert.deepEqual((await ok('/api/v1/support/faqs','GET',undefined,'root','2')).items.map((r:any)=>r.id),[global]);});
 await t.test('FAQ search, update, stale version conflict and user content consistency',async()=>{assert.equal((await ok('/admin/v1/resources/faqs?q=专项','GET',undefined,'scoped')).items.length,1);await ok('/admin/v1/resources/faqs/'+fid,'PATCH',{version:1,answer:'新答案'},'scoped');assert.equal((await call('/admin/v1/resources/faqs/'+fid,'PATCH',{version:1,answer:'旧覆盖'},'scoped')).statusCode,409);assert.equal((await ok('/api/v1/support/faqs')).items.find((r:any)=>r.id===fid).answer,'新答案');});
 for(const [label,body] of Object.entries({blankQuestion:{question:'   ',answer:'x'},blankAnswer:{question:'x',answer:' '},longQuestion:{question:'x'.repeat(301),answer:'x'},longAnswer:{question:'x',answer:'x'.repeat(10001)},unknownField:{question:'x',answer:'x',unexpected:1}})) await t.test('FAQ validation '+label,async()=>{const r=await call('/admin/v1/resources/faqs','POST',{site_id:'1',status:'active',...body});console.log('PROBE FAQ',label,r.statusCode,r.statusCode===200?JSON.stringify(r.json()):'rejected');if(r.statusCode===200){const published=(await ok('/api/v1/support/faqs')).items.find((x:any)=>x.id===r.json().id);console.log('PUBLIC FAQ',JSON.stringify(published));}assert.equal(r.statusCode,400);});
 await t.test('FAQ read-only, unauthenticated, cross-site/global writes denied',async()=>{assert.equal((await call('/admin/v1/resources/faqs','GET',undefined,'invalid')).statusCode,401);for(const token of ['reader','scoped']){const body={site_id:token==='reader'?'1':'2',question:'Denied',answer:'Denied',status:'active'};assert.equal((await call('/admin/v1/resources/faqs','POST',body,token)).statusCode,403);}assert.equal((await call('/admin/v1/resources/faqs/'+global,'PATCH',{version:1,answer:'Denied'},'scoped')).statusCode,403);});
 await t.test('FAQ disable/re-enable/archive reflected immediately in user API and audit trail',async()=>{await ok('/admin/v1/resources/faqs/'+fid,'PATCH',{version:2,status:'inactive'},'scoped');assert.ok(!(await ok('/api/v1/support/faqs')).items.some((r:any)=>r.id===fid));await ok('/admin/v1/resources/faqs/'+fid,'PATCH',{version:3,status:'active'},'scoped');assert.ok((await ok('/api/v1/support/faqs')).items.some((r:any)=>r.id===fid));await ok('/admin/v1/resources/faqs/'+fid,'DELETE',undefined,'scoped');assert.ok(!(await ok('/api/v1/support/faqs')).items.some((r:any)=>r.id===fid));assert.ok((await rows(db,"SELECT id FROM audit_log WHERE target_id=? AND action='faqs.update'",[fid])).length>=3);});
 await t.test('agreement public detail, edit concurrency, read-only and cross-site protection',async()=>{const body={site_id:'1',title:'支付协议',kind:'payment',content:'协议正文',operator:'QA',status:'active'};aid=(await ok('/admin/v1/resources/agreements','POST',body,'scoped')).id;assert.equal((await ok('/api/v1/agreements/'+aid)).content,'协议正文');assert.equal((await call('/api/v1/agreements/'+aid,'GET',undefined,'root','2')).statusCode,404);assert.equal((await call('/admin/v1/resources/agreements/'+aid,'PATCH',{version:1,content:'No'},'reader')).statusCode,403);await ok('/admin/v1/resources/agreements/'+aid,'PATCH',{version:1,content:'更新正文'},'scoped');assert.equal((await call('/admin/v1/resources/agreements/'+aid,'PATCH',{version:1,content:'旧正文'},'scoped')).statusCode,409);assert.equal((await ok('/api/v1/agreements/'+aid)).content,'更新正文');});
 await t.test('all FAQ and agreement required text fields reject whitespace on create and update without changing saved content',async()=>{
 for(const [resource,fields,valid] of [['faqs',['question','answer'],{site_id:'1',question:'问题',answer:'答案',status:'active'}],['agreements',['title','content','operator'],{site_id:'1',title:'协议',kind:'privacy',content:'正文',operator:'QA',status:'active'}]] as const){
 const saved=await ok('/admin/v1/resources/'+resource,'POST',valid,'scoped');
 for(const field of fields)for(const blank of ['', '   ','　　','\t\r\n',' \n　\t']){
 assert.equal((await call('/admin/v1/resources/'+resource,'POST',{...valid,[field]:blank},'scoped')).statusCode,400,resource+' create '+field);
 assert.equal((await call('/admin/v1/resources/'+resource+'/'+saved.id,'PATCH',{version:1,[field]:blank},'scoped')).statusCode,400,resource+' update '+field);
 }
 const current=(await rows(db,`SELECT * FROM ${resource==='faqs'?'faq':'agreement'} WHERE id=?`,[saved.id]))[0];assert.equal(current.version,1);for(const field of fields)assert.equal(current[field],valid[field as keyof typeof valid]);
 const field=resource==='faqs'?'answer':'content',formatted='　　第一段\n\n第二段\t正文\n';
 await ok('/admin/v1/resources/'+resource+'/'+saved.id,'PATCH',{version:1,[field]:formatted},'scoped');
 const displayed=resource==='faqs'?(await ok('/api/v1/support/faqs')).items.find((r:any)=>r.id===saved.id):await ok('/api/v1/agreements/'+saved.id);assert.equal(displayed[field],formatted);
 }
 });
 }finally{await app.close();await cleanup();}
});
