import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import {readFile,readdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';

test('agent isolation migration preserves history and refuses ambiguous ownership before DDL',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const db=await mysql.createConnection(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:13306/mysql');
 const root=new URL('../migrations/',import.meta.url);const migration=await readFile(new URL('039_agent_identity_isolation.sql',root),'utf8');
 async function execute(text:string){for(const statement of text.split(';').map(s=>s.trim()).filter(Boolean))await db.query(statement)}
 try{for(const mixed of [false,true])await t.test(mixed?'mixed legacy identity blocks migration without assigning an arbitrary owner':'single-agent history backfills merged ancestors and expires old tokens',async()=>{
  const name=`identity_migration_qa_${randomBytes(6).toString('hex')}`;await db.query(`CREATE DATABASE \`${name}\``);
  try{
   await db.query(`USE \`${name}\``);
   for(const file of (await readdir(root)).filter(n=>n.endsWith('.sql')&&n<'039').sort())await execute(await readFile(new URL(file,root),'utf8'));
   await db.query("INSERT INTO agent(id,name,status) VALUES(1,'A','active'),(2,'B','active')");
   await db.query("INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'a','wx-a','A','','{}','{}'),(2,2,'b','wx-b','B','','{}','{}')");
   await db.query("INSERT INTO person(id,public_id,status) VALUES(1,1,'active'),(2,2,'merged')");
   await db.query("INSERT INTO site_user(id,person_id,site_id,openid) VALUES(1,1,1,'user')");
   await db.query("INSERT INTO person_merge(id,source_id,target_id,status,phase,reason) VALUES(1,2,1,'completed','completed','legacy')");
   await db.query("INSERT INTO phone_binding(person_id,phone_hash,phone_enc,phone_masked,agreement_version,shared_consent) VALUES(1,REPEAT('a',64),'encrypted','139****1111','v1',1)");
   await db.query("INSERT INTO jump_token(token_hash,person_id,target_appid,expires_at) VALUES(REPEAT('a',64),1,'wx-b',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))");
   if(mixed){
    await db.query("INSERT INTO site_user(id,person_id,site_id,openid) VALUES(2,1,2,'other')");
    await assert.rejects(()=>execute(migration),/Check constraint/);
    const [columns]=await db.query<mysql.RowDataPacket[]>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='person' AND COLUMN_NAME='agent_id'",[name]);assert.equal(columns.length,0);
   }else{
    await execute(migration);const [people]=await db.query<mysql.RowDataPacket[]>('SELECT agent_id FROM person ORDER BY id');assert.deepEqual(people.map(p=>p.agent_id),[1,1]);
    const [tokens]=await db.query<mysql.RowDataPacket[]>('SELECT used_at FROM jump_token');assert.ok(tokens[0]?.used_at);
    const [bindings]=await db.query<mysql.RowDataPacket[]>('SELECT agent_id,phone_masked FROM phone_binding');assert.equal(bindings[0]?.agent_id,1);assert.equal(bindings[0]?.phone_masked,'139****1111');
   }
  }finally{
   for(const table of ['identity_agent_origins','identity_agent_backfill','identity_agent_targets','identity_isolation_preflight'])await db.query(`DROP TEMPORARY TABLE IF EXISTS ${table}`);
   await db.query(`DROP DATABASE \`${name}\``);
  }
 })}finally{await db.end()}
});
