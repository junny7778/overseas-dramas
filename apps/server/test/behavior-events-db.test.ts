import test from 'node:test';import assert from 'node:assert/strict';import Fastify from 'fastify';import {createClient} from '@clickhouse/client';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,hash,Fault} from '../src/core.js';import {appendEvents} from '../src/modules/analytics/index.js';import {behaviorEvents} from '../src/modules/analytics/behavior.js';import {registerAdmin} from '../src/modules/admin/index.js';import {BehaviorSchema} from '@drama/contracts';import {reportDay,shiftReportDay} from '../src/modules/analytics/operations-reports.js';

test('real ClickHouse behavior statistics, deduplication, filters, cursors and authorization',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,name,cleanup}=await isolatedRbacDatabase();const original=ctx.clickhouse;const app=Fastify();
 app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({message:e.message}));
 await original.command({query:`CREATE DATABASE ${name}`});ctx.clickhouse=createClient({url:ctx.config.CLICKHOUSE_URL,database:name,username:ctx.config.CLICKHOUSE_USERNAME,password:ctx.config.CLICKHOUSE_PASSWORD});
 const at=new Date(),eventAt=new Date(at.getTime()-60000).toISOString(),day=reportDay(at),query={from:shiftReportDay(day,-1),to:day};
 const attribution={channelId:null,promoLinkId:null,clickId:null,touchedAt:null};
 try{
  await ctx.clickhouse.command({query:"CREATE TABLE events(event_id String,person_id String,site_id String,agent_id String,name String,at DateTime64(3,'UTC'),properties String) ENGINE=MergeTree ORDER BY (site_id,at,event_id)"});
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Behavior QA')");await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'behavior-one.local','behavior-one','One','','{}','{}'),(2,1,'behavior-two.local','behavior-two','Two','','{}','{}')");
  const events=Array.from({length:61},(_,i)=>({eventId:`test_event_stable_${String(i).padStart(4,'0')}`,name:'page_view',at:eventAt,attribution,properties:{page:'player',dramaId:'1001',orderNo:'D-QA',clientType:'development_h5'}}));
  await appendEvents(ctx,{personId:'1',siteId:'1',agentId:'1',events},'delivery-one');await appendEvents(ctx,{personId:'1',siteId:'1',agentId:'1',events},'delivery-retry');
  await appendEvents(ctx,{personId:'1',siteId:'2',agentId:'1',events:[events[0]]},'other-site');
  await appendEvents(ctx,{personId:'2',siteId:'1',agentId:'1',events:[{...events[0],name:'client_error',properties:{page:'account',message:'test',clientType:'miniapp'}}]},'other-person');
  await t.test('retry IDs deduplicate, site and user namespaces do not collide, cursor ties are stable',async()=>{
   const first=BehaviorSchema.parse(await behaviorEvents(ctx,['1'],query,at));assert.equal(first.totals.events,62);assert.equal(first.totals.people,2);assert.equal(first.items.length,50);assert.ok(first.nextCursor);assert.equal(first.summary.find(r=>r.name==='page_view')!.events,61);
   const second=await behaviorEvents(ctx,['1'],{...query,cursor:first.nextCursor!},at);assert.equal(second.items.length,12);assert.equal(second.nextCursor,null);assert.equal(new Set([...first.items,...second.items].map(r=>r.id)).size,62);assert.equal(second.totals.events,62);
   assert.equal((await behaviorEvents(ctx,['1','2'],query,at)).totals.events,63);
  });
  await t.test('filters match name, person, source, page, drama and order; limited history is explicit',async()=>{
   for(const filter of [{name:'page_view'},{personId:'1'},{clientType:'development_h5'},{pageName:'player'},{dramaId:'1001'},{orderNo:'D-QA'}])assert.equal((await behaviorEvents(ctx,['1'],{...query,...filter},at)).totals.events,61);
   assert.equal((await behaviorEvents(ctx,['1'],{...query,clientType:'miniapp'},at)).totals.events,1);
   assert.equal((await behaviorEvents(ctx,['1'],{...query,orderNo:'missing'},at)).totals.events,0);
   assert.equal((await behaviorEvents(ctx,['1'],{from:shiftReportDay(day,-120),to:day},at)).limited,true);
   await assert.rejects(()=>behaviorEvents(ctx,['1'],{...query,cursor:'broken'},at));await assert.rejects(()=>behaviorEvents(ctx,['1'],{from:day,to:shiftReportDay(day,1)},at));
  });
  await t.test('phone authorization outcomes and first frame average use deduplicated valid events',async()=>{
   const diagnostics=[...['success','denied','failed','closed'].map(result=>({name:'phone_auth_result',properties:{result,clientType:'miniapp'}})),...[-1,0,100,300].map(firstFrameMs=>({name:'video_first_frame',properties:{firstFrameMs,clientType:'miniapp'}}))].map((event,i)=>({...event,eventId:`diagnostic_stable_${i}`,at:eventAt,attribution}));
   await appendEvents(ctx,{personId:'3',siteId:'1',agentId:'1',events:diagnostics},'diagnostic');await appendEvents(ctx,{personId:'3',siteId:'1',agentId:'1',events:diagnostics},'diagnostic-retry');
   const report=BehaviorSchema.parse(await behaviorEvents(ctx,['1'],{...query,personId:'3'},at));assert.equal(report.totals.events,8);assert.equal(report.totals.firstFrameMs,200);assert.equal(report.outcomes.length,4);assert.ok(report.outcomes.every(r=>r.events===1&&r.people===1));
  });
  await t.test('HTTP site authorization and user-only deep links retain authorized scopes',async()=>{
   await seedRbacAccount(db,{id:'1',username:'reader',permissions:['report.read'],siteIds:['1']});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('behavior-reader')]);await registerAdmin(app,ctx);
   const get=(q:string)=>app.inject({url:'/admin/v1/analytics/events?'+new URLSearchParams(query)+'&'+q,headers:{authorization:'Bearer behavior-reader'}});
   const res=await get('personId=1');assert.equal(res.statusCode,200,res.body);const data=BehaviorSchema.parse(res.json());assert.equal(data.totals.events,61);assert.ok(data.items.every(r=>r.siteId==='1'));assert.deepEqual(data.sites.map(s=>s.id),['1']);
   assert.equal((await get('siteId=2')).statusCode,403);assert.equal((await app.inject({url:'/admin/v1/analytics/events'})).statusCode,401);
  });
 }finally{await app.close();await original.command({query:`DROP DATABASE ${name}`});await original.close();await cleanup();}
});
