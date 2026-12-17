import {discardPendingUpload} from '../src/modules/catalog/media.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import mysql from 'mysql2/promise';
import {configuration,resources,one,exec,rows,Fault} from '../src/core.js';
import {startStudioDraft,readDraft} from '../src/modules/catalog/drafts.js';
import {studioCatalogSnapshot,studioUpdateDraft,studioGlobalCommand,studioCatalogList,studioCreateDraft} from '../src/modules/catalog/studio.js';
import {StudioCreate} from '../src/platform/studio-contract.js';
import {catalogManagement} from '../src/modules/catalog/management.js';
function studioTestConfig(environment:NodeJS.ProcessEnv,defaults:Record<string,string>){
 const env={...defaults,...environment};
 if(env.NODE_ENV==='production')throw new Error('Studio database regression cannot run in production');
 const explicit=environment.MYSQL_MAINTENANCE_URL??environment.DATABASE_URL??environment.MYSQL_URL;
 if(environment.CI&&!explicit)throw new Error('CI must provide an explicit isolated studio database URL');
 const database=explicit??defaults.MYSQL_MAINTENANCE_URL??defaults.DATABASE_URL??defaults.MYSQL_URL;
 return configuration({...env,NODE_ENV:'test',MYSQL_URL:database});
}
test('studio database regression honors isolated maintenance/database URLs and rejects production',async()=>{
 const defaults=parseEnv(await readFile(new URL('../../../.env.example',import.meta.url),'utf8'));
 const maintenance='mysql://fixture:fixture@127.0.0.1:23306/isolated',database='mysql://fixture:fixture@127.0.0.1:23307/isolated';
 assert.equal(studioTestConfig({MYSQL_MAINTENANCE_URL:maintenance,DATABASE_URL:database,MYSQL_URL:defaults.DATABASE_URL,CI:'true'},defaults).MYSQL_URL,maintenance);
 assert.equal(studioTestConfig({DATABASE_URL:database,MYSQL_URL:defaults.DATABASE_URL,CI:'true'},defaults).MYSQL_URL,database);
 assert.throws(()=>studioTestConfig({NODE_ENV:'production',MYSQL_MAINTENANCE_URL:maintenance},defaults),/cannot run in production/);
 assert.throws(()=>studioTestConfig({CI:'true'},defaults),/explicit isolated/);
});
// Temporary tables shadow the shared schema on this single private connection;
// no live rows or shared service ports are modified.
test('real MySQL: published edit remains isolated until explicit CAS publish, and list is server paginated',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const defaults=parseEnv(await readFile(new URL('../../../.env.example',import.meta.url),'utf8')),config=studioTestConfig(process.env,defaults),url=new URL(config.MYSQL_URL);
 const pool=mysql.createPool({host:url.hostname,port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:url.pathname.slice(1),connectionLimit:1,supportBigNumbers:true,bigNumberStrings:true,timezone:'Z'});
 const base=resources(config);await base.db.end();const ctx={...base,db:pool,domainPools:{catalog:pool}};
 try{
  for(const name of ['drama','episode','media_asset','media_upload','studio_operation','studio_cover','audit_log','catalog_cache_revision','episode_entitlement']){const source=await one(pool,`SHOW CREATE TABLE ${name}`);const ddl=String(source?.['Create Table']).replace('CREATE TABLE','CREATE TEMPORARY TABLE').replace(/^\s*CONSTRAINT[^\n]*\n/gm,'').replace(/,\n\)/g,'\n)');await exec(pool,ddl);}
  const migration=await readFile(new URL('../migrations/032_studio_edit_drafts.sql',import.meta.url),'utf8');for(const statement of migration.split(';').map(s=>s.trim()).filter(s=>s.startsWith('CREATE TABLE')))await exec(pool,statement.replace('CREATE TABLE','CREATE TEMPORARY TABLE'));
  const columns=await rows(pool,'SHOW COLUMNS FROM media_upload');if(!columns.some(c=>c.Field==='draft_id'))await exec(pool,'ALTER TABLE media_upload ADD COLUMN draft_id BIGINT NULL');
  await exec(pool,'INSERT INTO catalog_cache_revision(id,revision) VALUES(1,1)');
  const legacyId='8999';await exec(pool,"INSERT INTO drama(id,title,intro,cover_url,tags,actors,total_episodes,free_episodes,unit_price_coin,status) VALUES(8999,'Legacy empty cover','','','[]','[]',1,0,10,'draft')");
  const legacy=await studioCatalogSnapshot(ctx,legacyId);assert.equal(legacy.drama.studio_updated_at,null);assert.equal(legacy.drama.cover_url,'');assert.ok(legacy.issues.some(i=>i.code==='COVER_REQUIRED'));
  const coverFault=(e:unknown)=>e instanceof Fault&&e.status===400&&e.code==='COVER_REQUIRED'&&e.message.includes('封面');
  await assert.rejects(studioUpdateDraft(ctx,legacyId,'1',1,{title:'Must fix cover'}),coverFault);
  const requiredBody=StudioCreate.parse({idempotencyKey:'cover-create-fixture',title:'Cover fixture',coverUrl:'https://fixture.invalid/cover.png'});
  await assert.rejects(studioCreateDraft(ctx,'1',{...requiredBody,coverUrl:''}),coverFault);
  const gatewayCover=catalogManagement(ctx,async(table,target)=>one(pool,`SELECT * FROM ${table} WHERE id=?`,[target]));
  await assert.rejects(gatewayCover.command({action:'update',resource:'dramas',target:legacyId,values:{title:'Generic must fix cover'},version:1,adminId:'1'}),coverFault);
  const genericValues={title:'Generic cover',intro:'',cover_url:'',tags:[],actors:[],status:'draft',total_episodes:1,free_episodes:0,unit_price_coin:10,member_allowed:true,completed:true,license_until:null,filing_no:''};await assert.rejects(gatewayCover.command({action:'create',resource:'dramas',target:'8998',values:genericValues,adminId:'1'}),coverFault);
  for(const coverUrl of ['  ','bad-cover','javascript:alert(1)'])await assert.rejects(studioUpdateDraft(ctx,legacyId,'1',1,{coverUrl}),e=>e instanceof Fault&&e.status===400&&e.message.includes('封面'));
  const coverKey='1_'+('a'.repeat(64))+'.png',coverUrl=new URL('/media/covers/'+coverKey,config.PUBLIC_API_URL).toString();await exec(pool,"INSERT INTO studio_cover(object_key,content_hash,status) VALUES(?,?,'pending')",[coverKey,'a'.repeat(64)]);await assert.rejects(studioCreateDraft(ctx,'1',{...requiredBody,coverUrl}),e=>e instanceof Fault&&e.code==='COVER_NOT_READY');await assert.rejects(gatewayCover.command({action:'update',resource:'dramas',target:legacyId,values:{cover_url:coverUrl},version:1,adminId:'1'}),e=>e instanceof Fault&&e.code==='COVER_NOT_READY');
  await exec(pool,"UPDATE studio_cover SET status='ready' WHERE object_key=?",[coverKey]);const createdCoverId=await studioCreateDraft(ctx,'1',{...requiredBody,coverUrl});assert.equal((await one(pool,'SELECT cover_url FROM drama WHERE id=?',[createdCoverId]))?.cover_url,coverUrl);
  await assert.rejects(studioGlobalCommand(ctx,'1',legacyId,{expectedDramaVersion:1,expectedContentVersion:legacy.contentVersion,idempotencyKey:'cover-publish-invalid'},'published'),e=>e instanceof Fault&&e.code==='PUBLISH_INCOMPLETE'&&e.message.includes('封面'));
  await studioUpdateDraft(ctx,legacyId,'1',1,{coverUrl});assert.equal((await one(pool,'SELECT cover_url FROM drama WHERE id=?',[legacyId]))?.cover_url,coverUrl);

  await exec(pool,"INSERT INTO drama(id,title,intro,cover_url,tags,actors,total_episodes,free_episodes,unit_price_coin,member_allowed,completed,license_until,filing_no,status,version) VALUES(9001,'Live title','','https://fixture.invalid/cover.png','[]','[]',2,0,10,1,1,'2035-01-01','QA','published',5)");
  for(const n of [1,2]){await exec(pool,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec) VALUES(?,?,?,'https://fixture.invalid/cover.png',10)",[9100+n,`old-${n}`,`https://fixture.invalid/old-${n}.mp4`]);await exec(pool,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,9001,?,?,10,'published')",[9200+n,n,9100+n]);}
  await exec(pool,"INSERT INTO episode_entitlement(person_id,episode_id,drama_id,source,site_id,price_coin) VALUES(1,9201,9001,'coin',1,10)");
  const original=await one(pool,'SELECT * FROM drama WHERE id=9001'),episodes=await rows(pool,'SELECT * FROM episode ORDER BY id'),draftId=await startStudioDraft(ctx,'9001','1',5);
  await assert.rejects(studioUpdateDraft(ctx,'9001','1',5,{coverUrl:''},draftId,1),coverFault);
  await studioUpdateDraft(ctx,'9001','1',5,{title:'Edited title',freeEpisodes:1,freeEpisodeNumbers:[2],unitPriceCoin:25},draftId,1);
  assert.deepEqual(await one(pool,'SELECT * FROM drama WHERE id=9001'),original);assert.deepEqual(await rows(pool,'SELECT * FROM episode ORDER BY id'),episodes);assert.equal(Number((await one(pool,'SELECT revision FROM catalog_cache_revision WHERE id=1'))?.revision),3);
  // Metadata drafts must not publish or replace episode media. A legacy draft-media update remains inert.
  await exec(pool,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec) VALUES(9301,'new','https://fixture.invalid/new.mp4','https://fixture.invalid/cover.png',12)");await exec(pool,'UPDATE studio_draft_episode SET media_asset_id=9301,duration_sec=12,version=version+1 WHERE draft_id=? AND episode_no=1',[draftId]);await exec(pool,'UPDATE studio_drama_draft SET version=version+1 WHERE id=?',[draftId]);
  await exec(pool,"UPDATE episode SET created_at='2026-01-01 00:00:00.000' WHERE drama_id=9001");
  await exec(pool,"UPDATE media_asset SET created_at='2026-01-02 00:00:00.000' WHERE id IN (SELECT media_asset_id FROM episode WHERE drama_id=9001)");
  await exec(pool,"UPDATE media_asset SET created_at='2026-01-03 00:00:00.000' WHERE id=9301");
  const beforePublish=await studioCatalogSnapshot(ctx,'9001');
  assert.equal(new Date(String(beforePublish.drama.studio_updated_at)).toISOString(),'2026-01-02T00:00:00.000Z');
  const beforeList=await studioCatalogList(ctx,{q:'9001',page:1,pageSize:20});
  assert.equal(beforeList.items[0]?.updatedAt,'2026-01-02T00:00:00.000Z');
  const snapshot=await studioCatalogSnapshot(ctx,'9001',pool,false,true);assert.deepEqual(snapshot.issues,[]);assert.equal(snapshot.drama.title,'Edited title');assert.deepEqual(snapshot.drama.free_episode_numbers,[2]);assert.equal(original?.free_episode_numbers,null);assert.equal(snapshot.episodes[0]?.id,'9201');
  const body={expectedDramaVersion:5,expectedContentVersion:snapshot.contentVersion,draftId,expectedDraftVersion:3,idempotencyKey:'fixture-explicit-publish'};
  await assert.rejects(studioGlobalCommand(ctx,'1','9001',{...body,expectedDraftVersion:2},'published'),e=>e instanceof Fault&&e.status===409);assert.deepEqual(await one(pool,'SELECT * FROM drama WHERE id=9001'),original);
  const result=await studioGlobalCommand(ctx,'1','9001',body,'published');assert.equal(result.version,6);assert.equal((await one(pool,'SELECT title FROM drama WHERE id=9001'))?.title,'Edited title');assert.equal((await one(pool,'SELECT media_asset_id FROM episode WHERE id=9201'))?.media_asset_id,'9101');assert.equal(Number((await one(pool,'SELECT COUNT(*) n FROM episode_entitlement WHERE episode_id=9201'))?.n),1);assert.equal(await readDraft(ctx,'9001'),null);assert.deepEqual(await studioGlobalCommand(ctx,'1','9001',body,'published'),result);
  const afterPublish=await studioCatalogSnapshot(ctx,'9001');assert.deepEqual(afterPublish.drama.free_episode_numbers,[2]);assert.equal(Number(afterPublish.drama.free_episodes),1);
  assert.equal(new Date(String(afterPublish.drama.studio_updated_at)).toISOString(),'2026-01-02T00:00:00.000Z');
  const afterList=await studioCatalogList(ctx,{q:'9001',page:1,pageSize:20});
  assert.equal(afterList.items[0]?.updatedAt,'2026-01-02T00:00:00.000Z');
  const gateway=catalogManagement(ctx,async(table,target)=>one(pool,`SELECT * FROM ${table} WHERE id=?`,[target]));await assert.rejects(gateway.command({action:'update',resource:'dramas',target:'9001',values:{title:'Bypass'},version:6,adminId:'1'}),e=>e instanceof Fault&&e.code==='EDIT_DRAFT_REQUIRED');
  for(let n=0;n<125;n++)await exec(pool,"INSERT INTO drama(id,title,intro,cover_url,tags,actors,total_episodes,free_episodes,unit_price_coin,license_until,filing_no,status) VALUES(?,?,'','','[]','[]',1,0,10,NULL,'',?)",[10000+n,`page-fixture-${n}`,n%2?'published':'draft']);
  const pages=await Promise.all([1,2,3].map(page=>studioCatalogList(ctx,{q:'page-fixture',page,pageSize:50})));assert.deepEqual(pages.map(p=>p.items.length),[50,50,25]);assert.ok(pages.every(p=>p.total===125));assert.equal(new Set(pages.flatMap(p=>p.items.map(d=>d.id))).size,125);assert.equal((await studioCatalogList(ctx,{q:'page-fixture',status:'draft',page:1,pageSize:100})).total,63);assert.equal((await studioCatalogList(ctx,{q:'%',page:1,pageSize:100})).total,0);
  for(const [uploadId,status,fileId] of [['9501','pending',null],['9502','processing',null],['9503','ready',null],['9504','pending','accepted-file']])await exec(pool,'INSERT INTO media_upload(id,admin_id,drama_id,episode_no,filename,provider,context_token,status,file_id) VALUES(?,1,8999,1,?,?,?,?,?)',[uploadId,'fixture.mp4','local','cleanup-'+uploadId,status,fileId]);
  await assert.rejects(discardPendingUpload(ctx,'9501','2'),e=>e instanceof Fault&&e.status===403);
  assert.equal((await one(pool,'SELECT status FROM media_upload WHERE id=9501'))?.status,'pending');
  assert.equal((await discardPendingUpload(ctx,'9501','1')).status,'superseded');
  assert.equal((await discardPendingUpload(ctx,'9501','1')).status,'superseded');
  for(const [uploadId,status] of [['9502','processing'],['9503','ready'],['9504','pending']])assert.equal((await discardPendingUpload(ctx,uploadId!,'1')).status,status);
 }finally{await pool.end();await base.clickhouse.close();for(const p of Object.values(base.domainPools))await p.end();for(const p of Object.values(base.readPools))await p.end();if(base.maintenanceDb)await base.maintenanceDb.end();}
});
