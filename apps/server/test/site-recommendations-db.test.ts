import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {permissionCatalog} from '@drama/contracts';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,rows,hash,Fault,id} from '../src/core.js';
import {registerCatalog} from '../src/modules/catalog/index.js';
import {resolveSite} from '../src/modules/identity/index.js';
import {computeRanks} from '../src/modules/analytics/index.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {registerAdminRoutePolicies} from '../src/platform/admin-route-policy.js';

test('site recommendation modules and eligibility through real database and HTTP',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();const sid=id(),other=id(),agent=id();
 const ids=Array.from({length:7},()=>id());const [a,b,c,blocked,inactive,future,draft]=ids;
 const redisKeys:string[]=[];
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:400).send({code:error instanceof Fault?error.code:'VALIDATION_ERROR',message:error.message}));
 try{
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(?,'Recommendations QA','active')",[agent]);
  for(const siteId of [sid,other])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,status,config,published_config,published_version) VALUES(?,?,?,?,'Recommendations','','active','{}','{}',1)",[siteId,agent,`rec-${siteId}.local`,`wx-rec-${siteId}`]);
  for(const [index,did]of ids.entries()){
   const media=id();await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,status,total_episodes,free_episodes,unit_price_coin,license_until,filing_no,published_at) VALUES(?,?,?,'QA','[]','[]',?,1,1,10,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 YEAR),'QA',?)",[did,`Drama ${index}`,'https://fixture.invalid/cover.png',did===draft?'draft':'published',new Date(Date.now()-(did===c?40:2)*86400000)]);
   await exec(db,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec,status) VALUES(?,?,?,'',60,'ready')",[media,media,'https://fixture.invalid/video.mp4']);
   await exec(db,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,?,1,?,60,'published')",[id(),did,media]);
   await exec(db,"INSERT INTO site_drama(id,site_id,drama_id,status,recommend_enabled,weight,starts_at) VALUES(?,?,?,?,?,?,?)",[id(),sid,did,did===inactive?'inactive':'active',did!==blocked,100-index,did===future?new Date(Date.now()+86400000):null]);
  }
  for(const [kind,did,weight]of [['banner',a,20],['banner',blocked,10],['must',b,20],['must',blocked,10],['hot',b,20],['hot',blocked,10],['new',b,20],['new',c,30],['new',blocked,10]]as const)await exec(db,'INSERT INTO home_config(id,site_id,kind,drama_id,image_url,weight,status) VALUES(?,?,?,?,?,?,?)',[id(),sid,kind,did,'https://fixture.invalid/banner.png',weight,'active']);
  await exec(db,'INSERT INTO published_site_drama SELECT * FROM site_drama');await exec(db,'INSERT INTO published_home_config SELECT * FROM home_config');
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  for(const [did,count]of [[a,5],[b,2],[c,3],[blocked,10]]as const){const key=`pf:drama:${sid}:${did}:${day}`;redisKeys.push(key);for(let n=0;n<count;n++)await ctx.redis.pfAdd(key,`person-${n}`);}
  for(const kind of ['hot','new'])redisKeys.push(`rank:${kind}:${sid}`,`rank:${kind}:${other}`);
  await computeRanks(ctx,day);
  await t.test('unknown publication dates do not abort hot ranks or qualify as new releases',async()=>{
   const published=await one(db,'SELECT published_at FROM drama WHERE id=?',[c]);
   await exec(db,'UPDATE drama SET published_at=NULL WHERE id=?',[c]);
   try{await computeRanks(ctx,day);const hot=JSON.parse((await ctx.redis.get(`rank:hot:${sid}`))!),fresh=JSON.parse((await ctx.redis.get(`rank:new:${sid}`))!);assert.ok(hot.includes(c));assert.ok(hot.includes(a));assert.ok(fresh.includes(a));assert.equal(fresh.includes(c),false);}
   finally{await exec(db,'UPDATE drama SET published_at=? WHERE id=?',[published!.published_at,c]);}
  });
  await seedRbacAccount(db,{id:'1',username:'manager',permissions:permissionCatalog.map(p=>p.key),allSites:true,protected:true});
  await seedRbacAccount(db,{id:'2',username:'viewer',permissions:['site.read','site.config.read'],siteIds:[other]});
  for(const [aid,name]of [['1','manager'],['2','viewer']])await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(name!),aid]);
  app.addHook('onRequest',async req=>{if(req.url.startsWith('/api/'))req.site=await resolveSite(ctx,req);});
  await registerAdmin(app,ctx);await registerCatalog(app,ctx);registerAdminRoutePolicies(app);
  const admin=(path:string,body?:unknown,user='manager')=>app.inject({method:body===undefined?'GET':'POST',url:'/admin/v1'+path,headers:{authorization:`Bearer ${user}`},...(body===undefined?{}:{payload:body})});
  const publicGet=(path:string)=>app.inject({method:'GET',url:'/api/v1'+path,headers:{host:`rec-${sid}.local`}});
  const rankIds=async(kind:string)=>{const r=await publicGet(`/ranks/${kind}`);assert.equal(r.statusCode,200,r.body);return r.json().items.map((d:{id:string})=>d.id);};
  const save=async(changes:unknown[])=>{const version=Number((await one(db,'SELECT version FROM site WHERE id=?',[sid]))!.version);const r=await admin(`/sites/${sid}/workspace`,{version,changes});assert.equal(r.statusCode,200,r.body);};
  await t.test('fixed rules, manual priority, exclusions, new age and automatic sources',async()=>{
   assert.deepEqual(await rankIds('must'),[b]);assert.deepEqual(await rankIds('hot'),[b,a,c]);assert.deepEqual(await rankIds('new'),[b,a]);
   const r=await admin(`/sites/${sid}/recommendations`);assert.equal(r.statusCode,200,r.body);assert.deepEqual(r.json().ranks.hot.map((item:{source:string})=>item.source),['manual','automatic','automatic']);
   assert.equal((await admin(`/sites/${sid}/recommendations`,undefined,'viewer')).statusCode,403);
  });
  await t.test('banner uses drama name, feed is exact ordered union, blocked drama remains searchable',async()=>{
   const home=await publicGet('/home');assert.equal(home.statusCode,200,home.body);assert.deepEqual(home.json().banners.map((v:{dramaId:string;title:string})=>[v.dramaId,v.title]),[[a,'Drama 0']]);
   const feed=await publicGet('/feed');assert.deepEqual(feed.json().items.map((v:{id:string})=>v.id),[a,b,c]);
   const discovery=await publicGet('/dramas?q=Drama');assert.ok(discovery.json().items.some((v:{id:string})=>v.id===blocked));
  });
  await t.test('retired fields, types and endpoint are removed; duplicate and bypass are rejected',async()=>{
   for(const [resource,removed]of [['home-config',['title','rank_action']],['site-dramas',[]]]as const){const r=await admin(`/resources/${resource}/schema`);assert.equal(r.statusCode,200,r.body);for(const key of removed)assert.ok(!r.json().fields.some((f:{key:string})=>f.key===key));}
   const base={site_id:sid,kind:'banner',drama_id:a,image_url:'',weight:1,status:'active'};
   for(const extra of [{title:'retired'},{rank_action:'exclude'},{kind:'feed'},{kind:'hot_word'}]){const r=await admin('/resources/home-config',{...base,...extra});assert.equal(r.statusCode,400,r.body);}
   assert.equal((await publicGet('/search/hot-words')).statusCode,404);
   assert.equal((await admin('/resources/home-config',base)).statusCode,409);
   const bypass=await admin('/resources/home-config',{...base,kind:'must',drama_id:inactive});assert.equal(bypass.statusCode,400,bypass.body);
  });
  await t.test('eligibility toggle immediately removes every recommendation but preserves discovery',async()=>{
   const pool=(await one(db,'SELECT * FROM site_drama WHERE site_id=? AND drama_id=?',[sid,a]))!;
   await save([{action:'update',resource:'site-dramas',id:String(pool.id),version:Number(pool.version),values:{recommend_enabled:false}}]);
   assert.deepEqual(await rankIds('hot'),[b,c]);const home=await publicGet('/home');assert.deepEqual(home.json().banners,[]);const feed=await publicGet('/feed');assert.deepEqual(feed.json().items.map((v:{id:string})=>v.id),[b,c]);
   assert.ok((await publicGet('/dramas')).json().items.some((v:{id:string})=>v.id===a));
   const next=(await one(db,'SELECT * FROM site_drama WHERE id=?',[pool.id]))!;await save([{action:'update',resource:'site-dramas',id:String(next.id),version:Number(next.version),values:{recommend_enabled:true}}]);assert.deepEqual(await rankIds('hot'),[b,a,c]);
  });
  await t.test('manual disable and removal preserve automatic eligibility; archived row is deleted',async()=>{
   const manual=(await one(db,"SELECT * FROM home_config WHERE site_id=? AND kind='hot' AND drama_id=?",[sid,b]))!;
   await save([{action:'update',resource:'home-config',id:String(manual.id),version:Number(manual.version),values:{status:'inactive'}}]);assert.deepEqual(await rankIds('hot'),[a,c,b]);
   const next=(await one(db,'SELECT * FROM home_config WHERE id=?',[manual.id]))!;
   await save([{action:'archive',resource:'home-config',id:String(next.id),version:Number(next.version)}]);assert.equal(await one(db,'SELECT id FROM home_config WHERE id=?',[manual.id]),undefined);assert.equal(await one(db,'SELECT id FROM published_home_config WHERE id=?',[manual.id]),undefined);assert.deepEqual(await rankIds('hot'),[a,c,b]);
   const workspace=await admin(`/sites/${sid}/workspace`);assert.equal(workspace.json().current.site_drama.find((row:{drama_id:string})=>row.drama_id===a).drama_name,'Drama 0');
  });
 }finally{if(redisKeys.length)await ctx.redis.del(redisKeys);await app.close();await cleanup();}
});

test('045 migrates legacy exclusions, removes retired data and preserves existing configuration',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {readFile,readdir}=await import('node:fs/promises');const {createPool}=await import('../src/core.js');
 const maintenance=createPool(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:13306/mysql');const name=`recommendation_migration_${Date.now()}`;
 await exec(maintenance,`CREATE DATABASE ${name}`);const url=new URL(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:13306/mysql');url.pathname='/'+name;const db=createPool(url.toString());
 try{
  const root=new URL('../migrations/',import.meta.url);const apply=async(file:string)=>{for(const statement of (await readFile(new URL(file,root),'utf8')).split(';').map(s=>s.trim()).filter(Boolean))await exec(db,statement);};
  for(const file of (await readdir(root)).filter(f=>f.endsWith('.sql')&&f<'045').sort())await apply(file);
  await exec(db,"INSERT INTO agent(id,name,status) VALUES(1,'Migration','active')");await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,status,config,published_config,published_version) VALUES(1,1,'migration.local','wx-migration','Migration','','active','{}','{}',1)");
  for(const did of [1,2]){await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,total_episodes,free_episodes,unit_price_coin) VALUES(?,'Migration','','','[]','[]',1,1,10)",[did]);await exec(db,"INSERT INTO site_drama(id,site_id,drama_id,status) VALUES(?,1,?,'active')",[did,did]);}
  await exec(db,"INSERT INTO home_config(id,site_id,kind,drama_id,title,image_url,weight,status,rank_action) VALUES(1,1,'hot',1,'retired','',3,'active','exclude'),(2,1,'new',2,'retired','',2,'inactive','exclude'),(3,1,'banner',2,'custom title','banner.png',1,'active','pin'),(4,1,'feed',2,'old feed','',0,'active','pin'),(5,1,'hot_word',NULL,'old search','',0,'active','pin')");
  await exec(db,'INSERT INTO published_site_drama SELECT * FROM site_drama');await exec(db,'INSERT INTO published_home_config SELECT * FROM home_config');await apply('045_site_recommendations.sql');
  for(const table of ['site_drama','published_site_drama'])assert.deepEqual((await rows(db,`SELECT recommend_enabled FROM ${table} ORDER BY id`)).map(row=>Number(row.recommend_enabled)),[0,1]);
  for(const table of ['home_config','published_home_config']){assert.deepEqual((await rows(db,`SELECT id,kind,image_url,weight FROM ${table}`)).map(row=>({...row})),[{id:'3',kind:'banner',image_url:'banner.png',weight:1}]);assert.equal((await rows(db,`SHOW COLUMNS FROM ${table} WHERE Field IN ('title','rank_action')`)).length,0);}
  assert.equal(Number((await one(db,'SELECT version FROM site WHERE id=1'))!.version),2);
 }finally{await db.end();await exec(maintenance,`DROP DATABASE ${name}`);await maintenance.end();}
});
