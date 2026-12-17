import {registerCatalog} from '../src/modules/catalog/index.js';
import {resolveSite} from '../src/modules/identity/index.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {permissionCatalog} from '@drama/contracts';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,rows,hash,Fault} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {registerAdminRoutePolicies} from '../src/platform/admin-route-policy.js';

test('site workspace atomic saves, permissions, direct price changes and current configuration',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:400).send({code:error instanceof Fault?error.code:'VALIDATION_ERROR',message:error.message}));
 try{
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(1,'Workspace agent','active')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,published_version) VALUES(1,1,'workspace-one.local','wx-workspace-one','Original','','{}','{}',0),(2,1,'workspace-two.local','wx-workspace-two','Other','','{}','{}',0)");
  await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,total_episodes,free_episodes,unit_price_coin,license_until,filing_no) VALUES(1,'Workspace drama','','','[]','[]',10,2,10,'2030-01-01','test')");
  await exec(db,"INSERT INTO site_drama(id,site_id,drama_id,status) VALUES(20,2,1,'active')");
  const actors=[{id:'1',username:'manager',permissions:permissionCatalog.map(p=>p.key),allSites:true,protected:true},{id:'2',username:'viewer',permissions:['site.read'],siteIds:['1']},{id:'3',username:'config-editor',permissions:['site.read','site.config.read','site.config.edit'],siteIds:['1']},{id:'4',username:'pool-editor',permissions:['site.read','site.update','site.drama.read','site.drama.write'],siteIds:['1']},{id:'5',username:'drama-reader',permissions:['site.read','site.drama.read'],siteIds:['1']}];
  for(const actor of actors){await seedRbacAccount(db,actor);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(actor.username),actor.id]);}
  app.addHook('onRequest',async req=>{if(req.url.startsWith('/api/'))req.site=await resolveSite(ctx,req);});
  await registerAdmin(app,ctx);await registerCatalog(app,ctx);registerAdminRoutePolicies(app);
  const call=(path:string,body?:unknown,user='manager')=>app.inject({method:body===undefined?'GET':'POST',url:'/admin/v1'+path,headers:{authorization:'Bearer '+user},...(body===undefined?{}:{payload:body})});
  const version=async()=>Number((await one(db,'SELECT version FROM site WHERE id=1'))?.version);
  const save=async(body:Record<string,unknown>,user='manager')=>call('/sites/1/workspace',{version:await version(),...body},user);
  await t.test('site search and selected-site filter compose with authorization',async()=>{
   for(const term of ['Original','Orig','workspace-one.local','wx-workspace-one']){const result=await call('/resources/sites?q='+encodeURIComponent(term));assert.equal(result.statusCode,200,result.body);assert.deepEqual(result.json().items.map((r:{id:string})=>r.id),['1']);}
   assert.deepEqual((await call('/resources/sites?siteId=1')).json().items.map((r:{id:string})=>r.id),['1']);
   assert.deepEqual((await call('/resources/sites?siteId=1&q=Other')).json().items,[]);
   assert.equal((await call('/resources/sites?siteId=2',undefined,'viewer')).statusCode,403);
   assert.deepEqual((await call('/resources/sites?q=Other',undefined,'viewer')).json().items,[]);
   assert.equal((await call('/resources/sites')).json().items.length,2);
  });
  await t.test('basic viewer sees no configuration, pool or history and cannot write or access foreign site',async()=>{
   const read=await call('/sites/1/workspace',undefined,'viewer');assert.equal(read.statusCode,200,read.body);assert.deepEqual(read.json().draft,{config:{},site_drama:[],home_config:[],channel:[],promo_link:[]});assert.equal(read.json().site.config,undefined);assert.deepEqual(read.json().revisions,[]);
   assert.equal((await save({site:{brand_name:'Forbidden'}},'viewer')).statusCode,403);
   assert.equal((await call('/sites/2/workspace',undefined,'viewer')).statusCode,403);
  });
  await t.test('history displays account usernames without account-management permission',async()=>{
   for(const [id,actor] of [['901','1'],['902','999999'],['903',null]])await exec(db,'INSERT INTO site_revision(id,site_id,revision,snapshot,created_by) VALUES(?,1,?, ?,?)',[id,Number(id),'{}',actor]);
   const read=await call('/sites/1/workspace',undefined,'config-editor');assert.equal(read.statusCode,200,read.body);
   assert.deepEqual(read.json().revisions.map((row:{createdBy:string|null;createdByUsername:string|null})=>[row.createdBy,row.createdByUsername]),[[null,null],['999999',null],['1','manager']]);
   assert.deepEqual((await call('/sites/1/workspace',undefined,'viewer')).json().revisions,[]);
   await exec(db,'DELETE FROM site_revision WHERE id IN (901,902,903)');
  });
  await t.test('site free-episode overrides are absent and rejected before creating an approval',async()=>{
   const schema=await call('/resources/site-dramas/schema');assert.equal(schema.statusCode,200,schema.body);
   assert.equal(schema.json().fields.some((field:{key:string})=>field.key==='free_override'),false);
   const approvalsBefore=(await rows(db,'SELECT id FROM approval')).length;
   for(const value of [null,0,1,99]){
    const other=await one(db,'SELECT version FROM site WHERE id=2');const rejected=await call('/sites/2/workspace',{version:Number(other?.version),changes:[{action:'update',resource:'site-dramas',id:'20',version:1,values:{free_override:value}}]});
    assert.equal(rejected.statusCode,400,rejected.body);
    const create=await call('/resources/site-dramas',{site_id:'1',drama_id:'1',status:'active',weight:0,starts_at:null,ends_at:null,price_override:null,free_override:value});
    assert.equal(create.statusCode,400,create.body);
   }
   assert.equal((await rows(db,'SELECT id FROM approval')).length,approvalsBefore);
   const columns=await rows(db,"SHOW COLUMNS FROM site_drama LIKE 'free_override'");assert.equal(columns.length,0);
  });
  await t.test('a failed homepage validation rolls back basic info, new pool and site version',async()=>{
   const before=await version();const result=await save({site:{brand_name:'Must rollback'},changes:[{action:'create',resource:'site-dramas',values:{drama_id:'1',status:'active',weight:1,starts_at:null,ends_at:null,price_override:null}},{action:'create',resource:'home-config',values:{kind:'banner',drama_id:'99',image_url:'',weight:0,status:'active'}}]});
   assert.equal(result.statusCode,400,result.body);assert.equal(await version(),before);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Original');assert.equal((await rows(db,'SELECT * FROM site_drama WHERE site_id=1')).length,0);
  });
  await t.test('one save creates pool then homepage atomically and synchronizes derived tables without activating the draft',async()=>{
   const result=await save({site:{brand_name:'Saved draft',config:{requirePhone:false}},changes:[{action:'create',resource:'home-config',values:{kind:'banner',drama_id:'1',image_url:'',weight:10,status:'active'}},{action:'create',resource:'site-dramas',values:{drama_id:'1',status:'active',weight:10,starts_at:null,ends_at:null,price_override:null}}]});
   assert.equal(result.statusCode,200,result.body);assert.equal(result.json().approvalRequired,false);assert.equal((await rows(db,'SELECT * FROM site_drama WHERE site_id=1')).length,1);assert.equal((await rows(db,'SELECT * FROM home_config WHERE site_id=1')).length,1);assert.equal((await rows(db,'SELECT * FROM published_site_drama WHERE site_id=1')).length,1);assert.equal((await one(db,'SELECT status FROM site WHERE id=1'))?.status,'draft');
  });
  await t.test('duplicate site drama fails clearly and rolls back the whole edit',async()=>{
   const before=await version();
   const result=await save({site:{brand_name:'Must not change'},changes:[{action:'create',resource:'site-dramas',values:{drama_id:'1',status:'inactive',weight:0,starts_at:null,ends_at:null,price_override:null}}]});
   assert.equal(result.statusCode,409,result.body);assert.equal(result.json().code,'SITE_DRAMA_DUPLICATE');
   assert.equal(await version(),before);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Saved draft');
   assert.equal((await rows(db,'SELECT id FROM site_drama WHERE site_id=1')).length,1);
  });
  await t.test('site drama readers receive global prices without needing catalog management access',async()=>{
   const read=await call('/sites/1/workspace',undefined,'drama-reader');assert.equal(read.statusCode,200,read.body);const entry=read.json().current.site_drama[0];assert.equal(entry.global_unit_price_coin,10);assert.equal(entry.price_override,null);
   await exec(db,'UPDATE drama SET unit_price_coin=12 WHERE id=1');const fresh=await call('/sites/1/workspace',undefined,'drama-reader');assert.equal(fresh.json().current.site_drama[0].global_unit_price_coin,12);await exec(db,'UPDATE drama SET unit_price_coin=10 WHERE id=1');
   const hidden=await call('/sites/1/workspace',undefined,'viewer');assert.deepEqual(hidden.json().current.site_drama,[]);
  });
  await t.test('stale workspace and stale row versions fail without any partial write',async()=>{
   assert.equal((await save({version:1,site:{brand_name:'Stale'}})).statusCode,409);
   const pool=(await one(db,'SELECT * FROM site_drama WHERE site_id=1'))!;const v=await version();
   const result=await save({site:{brand_name:'Rollback'},changes:[{action:'update',resource:'site-dramas',id:String(pool.id),version:99,values:{weight:99}}]});assert.equal(result.statusCode,409,result.body);assert.equal(await version(),v);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Saved draft');
  });
  await t.test('cross-site updates and create ownership spoofing cannot mutate either site',async()=>{
   assert.equal((await save({site:{brand_name:'Bad'},changes:[{action:'update',resource:'site-dramas',id:'20',version:1,values:{weight:88}}]})).statusCode,403);
   assert.equal((await save({changes:[{action:'create',resource:'site-dramas',values:{site_id:'2',drama_id:'1',price_override:10}}]})).statusCode,403);
   assert.equal(Number((await one(db,'SELECT weight FROM site_drama WHERE id=20'))?.weight),0);
  });
  await t.test('config-only editor cannot edit basics or pool; configuration saves remain supported',async()=>{
   assert.equal((await save({site:{brand_name:'No'}},'config-editor')).statusCode,403);
   assert.equal((await save({changes:[{action:'create',resource:'site-dramas',values:{drama_id:'1'}}]},'config-editor')).statusCode,403);
   const result=await save({site:{config:{requirePhone:true}}},'config-editor');assert.equal(result.statusCode,200,result.body);
  });
  await t.test('price changes require explicit permission and unauthorized batches leave every field unchanged',async()=>{
   const pool=(await one(db,'SELECT * FROM site_drama WHERE site_id=1'))!;const before=await version();
   const result=await save({site:{brand_name:'Unauthorized price batch'},changes:[{action:'update',resource:'site-dramas',id:String(pool.id),version:Number(pool.version),values:{price_override:5,weight:88}}]},'pool-editor');
   assert.equal(result.statusCode,403,result.body);assert.equal(await version(),before);
   assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Saved draft');
   const unchanged=(await one(db,'SELECT * FROM site_drama WHERE site_id=1'))!;assert.equal(unchanged.price_override,pool.price_override);assert.equal(unchanged.weight,pool.weight);assert.equal(unchanged.version,pool.version);
  });
  await t.test('price batch saves directly and stale retries cannot partially apply or create approvals',async()=>{
   const pool=(await one(db,'SELECT * FROM site_drama WHERE site_id=1'))!;const before=await version();const approvalCount=(await rows(db,'SELECT id FROM approval')).length;
   const body={version:before,site:{brand_name:'Direct batch'},changes:[{action:'update',resource:'site-dramas',id:String(pool.id),version:Number(pool.version),values:{price_override:5,weight:88}}]};
   const result=await save(body);assert.equal(result.statusCode,200,result.body);assert.notEqual(result.json().approvalRequired,true);const savedVersion=await version();assert.ok(savedVersion>before);
   assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Direct batch');const updated=(await one(db,'SELECT * FROM site_drama WHERE site_id=1'))!;assert.equal(Number(updated.price_override),5);assert.equal(Number(updated.weight),88);
   assert.equal(Number((await one(db,'SELECT price_override FROM published_site_drama WHERE site_id=1'))?.price_override),5);
   assert.equal((await rows(db,'SELECT id FROM approval')).length,approvalCount);
   const retry=await save(body);assert.equal(retry.statusCode,409,retry.body);assert.equal(await version(),savedVersion);
   const conflict=await save({site:{brand_name:'Conflicting batch'},changes:[{action:'update',resource:'site-dramas',id:String(pool.id),version:Number(pool.version),values:{price_override:9,weight:99}}]});assert.equal(conflict.statusCode,409,conflict.body);
   assert.equal(await version(),savedVersion);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Direct batch');assert.equal(Number((await one(db,'SELECT price_override FROM site_drama WHERE site_id=1'))?.price_override),5);assert.equal((await rows(db,'SELECT id FROM approval')).length,approvalCount);
  });
  await t.test('publish activates the site, saves update online and legacy rollback is retired',async()=>{
   const initialVersion=await version();const publish=await call('/sites/1/publish',{version:initialVersion});assert.equal(publish.statusCode,200,publish.body);
   const read=await call('/sites/1/workspace');assert.equal(read.json().draft.config.brand.name,'Direct batch');assert.equal(read.json().published.config.brand.name,'Direct batch');assert.equal(read.json().published.site_drama.length,1);
   await save({site:{brand_name:'Next'}});assert.equal((await call('/sites/1/workspace')).json().published.config.brand.name,'Next');
   assert.equal((await call('/sites/1/rollback',{version:initialVersion,expectedVersion:await version(),reason:'restore workspace'})).statusCode,410);assert.equal((await one(db,'SELECT brand_name FROM site WHERE id=1'))?.brand_name,'Next');
  });
  await t.test('both sites use identical global free episodes while keeping independent prices',async()=>{
   await exec(db,"UPDATE drama SET status='published',cover_url='https://fixture.invalid/cover.png' WHERE id=1");
   await exec(db,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec,status) VALUES(10,'pricing-fixture','https://fixture.invalid/video.mp4','',60,'ready')");
   for(let n=1;n<=4;n++)await exec(db,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,1,?,10,60,'published')",[n,n]);
   const other=await one(db,'SELECT version FROM site WHERE id=2');assert.equal((await call('/sites/2/publish',{version:Number(other?.version)})).statusCode,200);
   for(const numbers of [null,'[1,3]']){
    await exec(db,'UPDATE drama SET free_episode_numbers=?,free_episodes=2 WHERE id=1',[numbers]);
    await exec(db,'UPDATE catalog_cache_revision SET revision=? WHERE id=1',[Date.now()]);
    for(const host of ['workspace-one.local','workspace-two.local']){
     const response=await app.inject({method:'GET',url:'/api/v1/dramas/1/episodes',headers:{host}});assert.equal(response.statusCode,200,response.body);
     const items=response.json().items;assert.equal(items.length,4,response.body);assert.deepEqual(items.filter((item:{access:string})=>item.access==='free').map((item:{episodeNo:number})=>item.episodeNo),numbers?[1,3]:[1,2]);
     assert.ok(items.every((item:{price:number})=>item.price===(host==='workspace-one.local'?5:10)));
    }
   }
  });
 }finally{await app.close();await cleanup();}
});
