import test from 'node:test';import assert from 'node:assert/strict';import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';import {exec,hash,Fault} from '../src/core.js';import {registerAdmin} from '../src/modules/admin/index.js';
test('merchant activity pagination is complete, stable at timestamp ties and isolated by merchant',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({message:e.message}));
 try{
  await exec(db,"INSERT INTO pay_merchant(id,name,provider,config) VALUES(101,'One','development','{}'),(102,'Two','development','{}')");
  await seedRbacAccount(db,{id:'1',username:'reader',permissions:['merchant.read']});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('reader')]);
  for(let n=1;n<=45;n++)await exec(db,"INSERT INTO approval(id,kind,target_id,payload,requester_id,reason,created_at) VALUES(?,'resource.update','101','{\"resource\":\"merchants\"}',1,?,'2026-10-23 00:00:00.000')",[n,'record '+n]);
  await exec(db,"INSERT INTO approval(id,kind,target_id,payload,requester_id,reason,created_at) VALUES(99,'resource.update','102','{\"resource\":\"merchants\"}',1,'other','2026-10-23 00:00:00'),(100,'resource.update','101','{\"resource\":\"products\"}',1,'other resource','2026-10-23 00:00:00')");
  await registerAdmin(app,ctx);const get=(path:string)=>app.inject({url:'/admin/v1/merchants/'+path,headers:{authorization:'Bearer reader'}});
  const first=await get('101/activity');assert.equal(first.statusCode,200,first.body);assert.equal(first.json().items.length,20);assert.equal(first.json().items[0].id,'45');assert.ok(first.json().nextCursor);
  const second=await get('101/activity?cursor='+first.json().nextCursor);assert.equal(second.statusCode,200,second.body);assert.equal(second.json().items.length,20);
  const last=await get('101/activity?cursor='+second.json().nextCursor);assert.equal(last.json().items.length,5);assert.equal(last.json().nextCursor,null);
  const ids=[first,second,last].flatMap(r=>r.json().items.map((v:{id:string})=>v.id));assert.equal(new Set(ids).size,45);assert.deepEqual(ids,Array.from({length:45},(_,i)=>String(45-i)));
  const empty=await get('102/activity?cursor='+second.json().nextCursor);assert.equal(empty.json().items.length,0);assert.equal(empty.json().nextCursor,null);
  assert.equal((await get('101/activity?cursor=invalid')).statusCode,400);assert.equal((await get('999/activity')).statusCode,404);assert.equal((await app.inject({url:'/admin/v1/merchants/101/activity'})).statusCode,401);
 }finally{await app.close();await cleanup();}
});
