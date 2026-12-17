import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,rows} from '../src/core.js';
import {currentAgreements,acceptAgreements,agreementStatus} from '../src/modules/support/index.js';
import {resourceGateway} from '../src/resource-gateway.js';

test('current agreement selection and editing preserve scope and historical records',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 try {
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'QA')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'qa.local','qa-app','QA','','{}','{}')");
  const store=resourceGateway(ctx).forResource('agreements');
  const body={site_id:null,title:'Default',kind:'payment',content:'Default body',operator:'QA',status:'active'};
  await store.command({action:'create',resource:'agreements',target:'10',values:body,adminId:'1'});
  await store.command({action:'create',resource:'agreements',target:'11',values:{...body,site_id:'1',title:'Site'},adminId:'1'});
  assert.deepEqual((await currentAgreements(ctx,'1')).map(r=>String(r.id)),['11']);
  assert.deepEqual((await currentAgreements(ctx,'2')).map(r=>String(r.id)),['10']);
  await assert.rejects(store.command({action:'create',resource:'agreements',target:'12',values:{...body,site_id:'1'},adminId:'1'}),/已有协议/);
  await store.command({action:'update',resource:'agreements',target:'11',values:{content:'Edited'},version:1,adminId:'1'});
  assert.equal((await currentAgreements(ctx,'1'))[0]?.content,'Edited');
  const concurrent=await Promise.allSettled(['20','21'].map(target=>store.command({action:'create',resource:'agreements',target,values:{...body,kind:'member'},adminId:'1'})));
  assert.equal(concurrent.filter(result=>result.status==='fulfilled').length,1);
  const rejected=concurrent.find(result=>result.status==='rejected');assert.ok(rejected?.status==='rejected');assert.equal(rejected.reason.code,'AGREEMENT_EXISTS');
  assert.equal((await rows(db,'SELECT id FROM agreement')).length,3);
  await acceptAgreements(ctx,'1','1',[{id:'11',version:'old-version'}]);
  assert.equal((await rows(db,'SELECT * FROM agreement_acceptance')).length,0);
  await assert.rejects(acceptAgreements(ctx,'1','2',[{id:'11',version:'current'}]));
  assert.equal((await agreementStatus(ctx,'1','1')).items[0]?.isMajor,false);
  await store.command({action:'archive',resource:'agreements',target:'11',values:{},version:2,adminId:'1'});
  assert.deepEqual((await currentAgreements(ctx,'1')).filter(r=>r.kind==='payment').map(r=>String(r.id)),['10']);
  await exec(db,"INSERT INTO agreement(id,site_id,title,kind,content,operator,retired_at) VALUES(13,1,'Old','payment','Old','QA',UTC_TIMESTAMP()),(14,1,'Minor','minor','Minor','QA',UTC_TIMESTAMP())");
  assert.equal(await store.get('agreements','13'),undefined);
  assert.equal(await store.get('agreements','14'),undefined);
  await assert.rejects(store.command({action:'update',resource:'agreements',target:'13',values:{status:'active'},version:1,adminId:'1'}));
 }finally {await cleanup();}
});
