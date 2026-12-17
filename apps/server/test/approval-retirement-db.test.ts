import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows} from '../src/core.js';
import {runJobOnce} from '../src/jobs.js';
import {executeManagementDecision} from '../src/management-workflow.js';

test('retired approval migration preserves history, scopes and receipts; workers cannot execute old actions',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 try{
  await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids) VALUES(1,'migration-user','unused','rbac','[]')");
  await exec(db,"INSERT INTO admin_role(id,name) VALUES(1,'operator'),(2,'reviewer')");
  const old=['person.qualification.request','site.drama.price.request','person.episode-refund.request','approval.qualification.decide','approval.resource.decide','approval.episode_refund.decide'];
  for(const key of old){await exec(db,"INSERT INTO admin_permission(permission_key,label,scopes) VALUES(?,?,'[\"sites\"]')",[key,key]);await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(?,?)',[key.startsWith('approval.')?2:1,key]);}
  await exec(db,"INSERT INTO admin_role_binding(id,admin_id,role_id,scope) VALUES(1,1,1,'sites')");
  await exec(db,'INSERT INTO admin_role_binding_site(binding_id,site_id) VALUES(1,123)');
  const samples=[['1','qualification','pending'],['2','resource.update','approved'],['3','qualification','approved'],['4','episode_refund','approved'],['5','resource.create','rejected'],['6','refund','pending'],['7','resource.update','approved'],['8','qualification','approved'],['9','episode_refund','pending']] as const;
  for(const [id,kind,status] of samples)await exec(db,"INSERT INTO approval(id,kind,target_id,payload,requester_id,status,reason,execution_status) VALUES(?,?,'999','{}',1,?,'original',?)",[id,kind,status,id==='8'?'completed':'pending']);
  await exec(db,"INSERT INTO identity_management_receipt(command_id) VALUES('2'),('decision:3')");
  await exec(db,"INSERT INTO job(id,type,dedupe_key,payload,run_at) VALUES(1,'episode.refund','old-refund','{}',UTC_TIMESTAMP(3))");
  const source=await readFile(new URL('../migrations/063_approval_scope.sql',import.meta.url),'utf8');
  for(const sql of source.split(';').map(s=>s.trim()).filter(Boolean))await exec(db,sql);
  assert.deepEqual((await rows(db,'SELECT permission_key FROM admin_role_permission WHERE role_id=1 ORDER BY permission_key')).map(x=>x.permission_key),['person.qualification.write','site.drama.price.write']);
  assert.equal((await rows(db,'SELECT * FROM admin_role_permission WHERE role_id=2')).length,0);
  assert.equal(String((await one(db,'SELECT site_id FROM admin_role_binding_site WHERE binding_id=1'))?.site_id),'123');
  const approvals=await rows(db,'SELECT id,status,execution_status,reason FROM approval ORDER BY id');
  assert.deepEqual(approvals.map(x=>[String(x.id),x.status,x.execution_status]),[['1','cancelled','not_required'],['2','approved','completed'],['3','approved','completed'],['4','approved','blocked'],['5','rejected','pending'],['6','pending','pending'],['7','approved','blocked'],['8','approved','completed'],['9','cancelled','not_required']]);
  assert.equal((await one(db,'SELECT status FROM job WHERE id=1'))?.status,'done');
  await exec(db,"INSERT INTO job(id,type,dedupe_key,payload,run_at) VALUES(2,'episode.refund','late-refund','{}',UTC_TIMESTAMP(3))");
  await runJobOnce(ctx);
  assert.equal((await one(db,'SELECT status FROM job WHERE id=2'))?.status,'done');
  assert.ok(approvals.every(x=>x.reason==='original'));
  for(const [id] of samples)if(id!=='6')await executeManagementDecision(ctx,id);
  assert.equal((await one(db,'SELECT COUNT(*) n FROM coin_ledger'))?.n,'0');
  assert.equal((await one(db,'SELECT COUNT(*) n FROM bface_qualification'))?.n,'0');
  assert.equal((await one(db,'SELECT execution_status FROM approval WHERE id=7'))?.execution_status,'blocked');
 }finally{await cleanup();}
});
