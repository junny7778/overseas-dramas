import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {permissionCatalog} from '@drama/contracts';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {one,exec,Fault,hash} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';

test('agent codes, duplicate names, visibility and optimistic versions through HTTP/MySQL', {skip:process.env.STUDIO_DB_TEST!=='true'}, async()=>{
 const {ctx,db:pool,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:400).send({code:error instanceof Fault?error.code:'VALIDATION_ERROR'}));
 try {
  await exec(pool,"INSERT INTO agent(id,name,status) VALUES(1,'Existing','active'),(2,'Unlinked active','active'),(3,'Unlinked inactive','inactive'),(4,'Legacy duplicate','active'),(5,'Legacy duplicate','active')");
  await exec(pool,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'fixture.local','wx-fixture','Fixture','','{}','{}')");
  await seedRbacAccount(pool,{id:'1',username:'manager',permissions:permissionCatalog.map(p=>p.key),siteIds:['1'],protected:true});await seedRbacAccount(pool,{id:'2',username:'reader',permissions:['site.read'],siteIds:['1']});
  for(const [id,token]of [[1,'manager-token'],[2,'reader-token']]as const)await exec(pool,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(token),id]);
  await registerAdmin(app,ctx);
  const get=(token='manager-token',cursor?:string)=>app.inject({method:'GET',url:'/admin/v1/resources/agents'+(cursor?'?cursor='+cursor:''),headers:{authorization:`Bearer ${token}`}});
  const create=(name:string)=>app.inject({method:'POST',url:'/admin/v1/resources/agents',headers:{authorization:'Bearer manager-token'},payload:{name,status:'active'}});
  const update=(id:string,payload:Record<string,unknown>)=>app.inject({method:'PATCH',url:`/admin/v1/resources/agents/${id}`,headers:{authorization:'Bearer manager-token'},payload});
  const listed=await get();assert.equal(listed.statusCode,200,listed.body);assert.equal(listed.json().items.length,5,'administrator must see unlinked and inactive agents');assert.deepEqual(listed.json().items.map((row:{agent_code:string})=>row.agent_code),['AG00005','AG00004','AG00003','AG00002','AG00001']);
  assert.equal((await get('reader-token')).statusCode,403,'site readers cannot access platform agent records');
  const siteFiltered=await app.inject({method:'GET',url:'/admin/v1/resources/agents?siteId=1',headers:{authorization:'Bearer manager-token'}});assert.equal(siteFiltered.statusCode,200,siteFiltered.body);assert.deepEqual(siteFiltered.json().items.map((row:{id:string})=>row.id),['1'],'site filter must return only its owning agent');
  for(const [query,expected] of [['agentId=4',['4']],['agentId=5',['5']],['agentId=3&status=active',[]],['agentId=1&siteId=1',['1']],['agentId=4&siteId=1',[]],['agentId=999999',[]]] as const){
   const result=await app.inject({method:'GET',url:'/admin/v1/resources/agents?'+query,headers:{authorization:'Bearer manager-token'}});
   assert.equal(result.statusCode,200,result.body);assert.deepEqual(result.json().items.map((row:{id:string})=>row.id),expected,query);
  }
  assert.equal((await get()).json().items.length,5,'clearing filters restores all agents');
  const foreignSite=await app.inject({method:'GET',url:'/admin/v1/resources/agents?siteId=2',headers:{authorization:'Bearer manager-token'}});assert.equal(foreignSite.statusCode,403,'site filter must preserve site authorization');
  const created=await create('  New company  ');assert.equal(created.statusCode,200,created.body);assert.equal(created.json().name,'New company');assert.equal(created.json().agent_code,'AG00006');const id=created.json().id;
  assert.ok((await get()).json().items.some((row:{id:string})=>row.id===id),'new record is immediately visible without a linked site');
  const createdCodes=new Set([created.json().agent_code]);
  for(const name of ['New company',' New company ','Unlinked inactive','Legacy duplicate']){const duplicate=await create(name);assert.equal(duplicate.statusCode,200,duplicate.body);assert.equal(duplicate.json().name,name.trim());assert.ok(!createdCodes.has(duplicate.json().agent_code),'same names must receive distinct codes');createdCodes.add(duplicate.json().agent_code);}
  const empty=await create('   ');assert.equal(empty.statusCode,400,empty.body);
  const renamed=await update(id,{name:'Existing',version:1});assert.equal(renamed.statusCode,200,renamed.body);assert.equal(renamed.json().agent_code,'AG00006');
  const saved=await update(id,{name:'New company',status:'inactive',version:2});assert.equal(saved.statusCode,200,saved.body);assert.equal(saved.json().version,3);assert.equal(saved.json().agent_code,'AG00006');
  const stale=await update(id,{status:'active',version:1});assert.equal(stale.statusCode,409,stale.body);assert.equal(stale.json().code,'VERSION_CONFLICT');
  const legacy=await update('4',{status:'inactive',version:1});assert.equal(legacy.statusCode,200,legacy.body);
  for(let n=0;n<101;n++)await exec(pool,"INSERT INTO agent(id,name,status) VALUES(?,?,'active')",[100+n,`Pagination ${n}`]);
  const first=await get();assert.equal(first.json().items.length,100);const second=await get('manager-token',first.json().nextCursor);assert.equal(second.statusCode,200,second.body);assert.equal(second.json().items.length,11);assert.equal(second.json().nextCursor,null);assert.equal(second.json().items.at(-1).agent_code,'AG00001');
  const codes=[...first.json().items,...second.json().items].map((row:{agent_code:string})=>row.agent_code);assert.equal(new Set(codes).size,111);
 }finally{await app.close();await cleanup();}
});
