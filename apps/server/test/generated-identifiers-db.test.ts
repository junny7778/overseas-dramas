import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,tx} from '../src/core.js';
import {insertWithGeneratedIds,retryGeneratedIds} from '../src/platform/generated-identifiers.js';

test('identifier collisions retry with full rollback and preserve other constraints',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {db,cleanup}=await isolatedRbacDatabase();
 try{
 await exec(db,'CREATE TABLE collision_fixture(id BIGINT PRIMARY KEY,order_no VARCHAR(60) UNIQUE,request_key VARCHAR(60) UNIQUE)');
 await exec(db,'CREATE TABLE collision_effect(counter INT NOT NULL)');await exec(db,'INSERT INTO collision_effect VALUES(0)');
 await exec(db,"INSERT INTO collision_fixture VALUES(1,'existing','original')");
 for(const key of ['PRIMARY','order_no'])await t.test(`${key}: regenerate and roll back preceding writes`,async()=>{
  let calls=0;const fresh=key==='PRIMARY'?2:3;
  const result=await retryGeneratedIds(()=>tx(db,async conn=>{
   calls++;await exec(conn,'UPDATE collision_effect SET counter=counter+1');
   const candidate=calls===1&&key==='PRIMARY'?1:fresh;
   const orderNo=calls===1&&key==='order_no'?'existing':`order-${fresh}`;
   await insertWithGeneratedIds(conn,'INSERT INTO collision_fixture VALUES(?,?,?)',[candidate,orderNo,`request-${fresh}`],['PRIMARY','order_no']);return candidate;
  }));assert.equal(result,fresh);assert.equal(calls,2);
 });
 assert.equal((await one(db,'SELECT counter FROM collision_effect'))?.counter,2);
 await t.test('three attempts maximum, no partial writes on exhaustion',async()=>{
  let calls=0;await assert.rejects(retryGeneratedIds(()=>tx(db,async conn=>{calls++;await exec(conn,'UPDATE collision_effect SET counter=counter+1');await insertWithGeneratedIds(conn,"INSERT INTO collision_fixture VALUES(1,'unused','unused')",[],['PRIMARY']);})),{code:'ER_DUP_ENTRY'});assert.equal(calls,3);assert.equal((await one(db,'SELECT counter FROM collision_effect'))?.counter,2);
 });
 await t.test('business unique keys and other database failures are not retried',async()=>{
  for(const [sql,code] of [["INSERT INTO collision_fixture VALUES(8,'new','original')",'ER_DUP_ENTRY'],["INSERT INTO nonexistent_collision_table VALUES(8)",'ER_NO_SUCH_TABLE']] as const){let calls=0;await assert.rejects(retryGeneratedIds(()=>tx(db,async conn=>{calls++;await insertWithGeneratedIds(conn,sql,[],['PRIMARY','order_no']);})),{code});assert.equal(calls,1);}
 });
 await t.test('concurrent creators converge on distinct persisted identifiers',async()=>{
  const create=(fallback:number)=>{let attempt=0;return retryGeneratedIds(()=>tx(db,async conn=>{const candidate=++attempt===1?10:fallback;await insertWithGeneratedIds(conn,'INSERT INTO collision_fixture VALUES(?,?,?)',[candidate,`parallel-${candidate}`,`request-${fallback}`],['PRIMARY','order_no']);return candidate;}));};
  const ids=await Promise.all([create(11),create(12)]);assert.equal(new Set(ids).size,2);assert.ok(ids.includes(10));
 });
 }finally{await cleanup();}
});
