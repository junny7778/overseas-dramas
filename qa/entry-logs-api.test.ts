import {bindPublicServices} from '../apps/server/src/app.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {Fault,exec,hash,passwordHash} from '../apps/server/src/core.js';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {registerFinanceReport} from '../apps/server/src/modules/finance-report/index.js';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
test('entry logs exact public user search, filters and scoped detail',async t=>{
 const {ctx,db,cleanup,name}=await isolatedRbacDatabase();bindPublicServices(ctx);ctx.config.DEV_ADAPTERS='true';const app=Fastify();const results:string[]=[];let chMaintenance:any;
 app.setErrorHandler((e:any,_r:any,reply:any)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({message:e.message}));
 const request=async(url:string,token='root',method='GET',payload?:unknown)=>app.inject({method,url,headers:{authorization:`Bearer ${token}`},payload});
 const get=async(url:string,token='root')=>{const r=await request(url,token);assert.equal(r.statusCode,200,r.body);return r.json();};
 const check=async(label:string,run:()=>Promise<void>)=>{await t.test(label,async()=>{await run();results.push(label);});};
 try{
 const {createClient}=createRequire(new URL('../apps/server/package.json',import.meta.url))('@clickhouse/client');
 chMaintenance=createClient({url:ctx.config.CLICKHOUSE_URL,username:ctx.config.CLICKHOUSE_USERNAME,password:ctx.config.CLICKHOUSE_PASSWORD});await chMaintenance.command({query:`CREATE DATABASE ${name}`});await ctx.clickhouse.close();ctx.clickhouse=createClient({url:ctx.config.CLICKHOUSE_URL,username:ctx.config.CLICKHOUSE_USERNAME,password:ctx.config.CLICKHOUSE_PASSWORD,database:name});
 await ctx.clickhouse.command({query:"CREATE TABLE entry_logs (id String,person_id String,site_id String,agent_id String,at DateTime64(3,'UTC'),face String,reason String,raw String) ENGINE=MergeTree ORDER BY (site_id,at,id)"});
 await ctx.clickhouse.insert({table:'entry_logs',format:'JSONEachRow',values:Array.from({length:106},(_,i)=>({id:String(i+1),person_id:i===105?'1002':'1001',site_id:i===105?'2':'1',agent_id:i===105?'2':'1',at:'2026-10-22 01:00:00.000',face:'B',reason:'EXISTING_QUALIFICATION',raw:'{}'}))});
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'验收代理商')");
 for(const sid of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[sid,`ops-${sid}.local`,`ops-${sid}`,`验收站点${sid}`]);
 await seedRbacAccount(db,{id:'100',username:'ops-admin',permissions:permissionCatalog.map(p=>p.key),allSites:true,protected:true});
 await seedRbacAccount(db,{id:'101',username:'ops-site-one',permissions:['person.read','order.read','finance.read','ticket.read','ticket.write','report.read','approval.read'],siteIds:['1']});
 await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=101 AND scope='platform'");
 for(const [id,token]of [[100,'root'],[101,'scoped']] as const){await exec(db,'UPDATE admin_user SET password_hash=? WHERE id=?',[passwordHash('OpsAcceptance!123456'),id]);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR))',[hash(token),id]);}
 await exec(db,"INSERT INTO person(id,public_id,nickname) VALUES(1001,9001,'甲用户'),(1002,9002,'乙用户')");
 for(const [id,pid,sid]of [[1,1001,1],[2,1002,2]])await exec(db,"INSERT INTO site_user(id,person_id,site_id,openid) VALUES(?,?,?,?)",[id,pid,sid,`openid-${id}`]);
 await registerAdmin(app,ctx);await registerFinanceReport(app,ctx);await app.ready();

 await check('public ID only; no nickname or raw parameters',async()=>{const page=await get('/admin/v1/entry-logs?publicUserId=9001');assert.equal(page.items.length,100);assert.ok(page.items.every((r:any)=>r.person_public_id==='9001'&&!('person_name' in r)&&!('raw' in r)));assert.equal((await get('/admin/v1/entry-logs?publicUserId=1001')).items.length,0);assert.equal((await get('/admin/v1/entry-logs?publicUserId=900')).items.length,0);assert.equal((await request('/admin/v1/entry-logs?publicUserId=abc')).statusCode,400);});
 await check('pagination, dates and face/reason filters',async()=>{const first=await get('/admin/v1/entry-logs?publicUserId=9001');const tail=await get('/admin/v1/entry-logs?publicUserId=9001&cursor='+first.nextCursor);assert.equal(tail.items.length,5);assert.equal(new Set([...first.items,...tail.items].map((r:any)=>r.id)).size,105);assert.match(first.items[0].at,/Z$/);assert.equal((await get('/admin/v1/entry-logs?face=A')).items.length,0);assert.equal((await get('/admin/v1/entry-logs?face=B&reason=EXISTING_QUALIFICATION')).items.length,100);assert.equal((await get('/admin/v1/entry-logs?reason=DEFAULT_A')).items.length,0);assert.equal((await request('/admin/v1/entry-logs?face=C')).statusCode,400);assert.equal((await request('/admin/v1/entry-logs?cursor=invalid')).statusCode,400);assert.equal((await get('/admin/v1/entry-logs?from=2026-10-23&to=2026-10-23')).items.length,0);});
 await check('direct details and site isolation',async()=>{assert.equal((await get('/admin/v1/entry-logs/1','scoped')).person_public_id,'9001');assert.equal((await request('/admin/v1/entry-logs/106','scoped')).statusCode,404);assert.equal((await get('/admin/v1/entry-logs?publicUserId=9002','scoped')).items.length,0);assert.equal((await request('/admin/v1/entry-logs?siteId=2','scoped')).statusCode,403);assert.equal((await request('/admin/v1/entry-logs/not-found')).statusCode,404);assert.equal((await request('/admin/v1/entry-logs','invalid')).statusCode,401);});
 await check('A face, missing profile and unknown historic reason remain readable',async()=>{await ctx.clickhouse.insert({table:'entry_logs',format:'JSONEachRow',values:[{id:'legacy',person_id:'999999',site_id:'1',agent_id:'1',at:'2026-10-22 02:00:00.000',face:'A',reason:'LEGACY_REASON',raw:'{\"jumpToken\":\"secret\"}'}]});const page=await get('/admin/v1/entry-logs?face=A');assert.equal(page.items.length,1);assert.equal(page.items[0].person_public_id,null);assert.equal(page.items[0].raw,undefined);assert.equal((await get('/admin/v1/entry-logs/legacy')).face,'A');const person=await get('/admin/v1/people/1001');assert.equal(person.entryLogs[0].person_public_id,'9001');});
 }finally{await app.close();await cleanup();if(chMaintenance){await chMaintenance.command({query:`DROP DATABASE IF EXISTS ${name}`});await chMaintenance.close();}}
});
