import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,rows,one,hash,Fault} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {aggregateOperationReports,operationsOverview,scheduleOperationReportRepairs,reportDays,operationsCsv} from '../src/modules/analytics/operations-reports.js';
import {appendEvents} from '../src/modules/analytics/index.js';
import {runJobOnce,scheduleRecurring} from '../src/jobs.js';
import {OperationsOverviewSchema} from '@drama/contracts';

test('operations report aggregation, repair, full-range overview and site permissions',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((e,_r,reply)=>reply.code(e instanceof Fault?e.status:400).send({message:e.message}));
 const at=new Date('2026-10-27T04:00:00Z');
 // Isolate only the ClickHouse transport; financial SQL executes under actual domain permissions.
 const originalQuery=ctx.clickhouse.query.bind(ctx.clickhouse);let eventCount=3,failEvents=false;
 ctx.clickhouse.query=(async()=>{if(failEvents)throw new Error('event store unavailable');return {json:async()=>[{name:'video_start',events:eventCount,people:2}]};}) as typeof ctx.clickhouse.query;
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Reports')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status,created_at) VALUES(1,1,'one.local','one','One','','{}','{}','active','2026-10-14'),(2,1,'two.local','two','Two','','{}','{}','archived','2026-10-14'),(3,1,'new.local','new','New','','{}','{}','active','2026-10-25')");
  async function order(n:number,site:number,person:number,when:string,amount:number,status='CREDITED',provider='development'){
   await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,context,expires_at,credited_at,status) VALUES(?,?,?,?,?,1,1,1,'{}',?,?,'android','wxpay_miniapp','{}','2099-01-01',?,?)",[n,`D${n}`,`I${n}`,person,site,JSON.stringify({provider}),amount,new Date(when),status]);
  }
  await order(1,1,1,'2026-10-15T15:59:59.999Z',1000);
  await order(2,1,1,'2026-10-15T16:00:00.000Z',2000,'REFUNDED');
  await order(3,1,1,'2026-10-16T01:00:00.000Z',3000,'CREDITED','wxpay_miniapp');
  await order(4,1,2,'2026-10-16T02:00:00.000Z',4000,'PAYING');
  await order(5,2,2,'2026-10-16T03:00:00.000Z',5000);
  await exec(db,"INSERT INTO refund(id,order_id,status,reason,completed_at) VALUES(1,2,'completed','test','2026-10-16 16:00:00'),(2,3,'pending','test',NULL)");
  await t.test('Beijing boundaries, payer deduplication, completed cross-day refunds, archived sites and test sources',async()=>{
   for(const day of ['2026-10-15','2026-10-16','2026-10-17'])await aggregateOperationReports(ctx,day,at);
   const data=OperationsOverviewSchema.parse(await operationsOverview(ctx,['1','2'],{from:'2026-10-15',to:'2026-10-17'},at));
   assert.equal(data.summary.paid,11000);assert.equal(data.summary.refund,2000);assert.equal(data.summary.orders,4);assert.equal(data.summary.testPaid,8000);assert.equal(data.summary.testOrders,3);
   const day=data.items.find(r=>r.site_id==='1'&&r.day==='2026-10-16')!;assert.equal(day.metrics.paid_orders,2);assert.equal(day.metrics.paying_people,1);assert.equal(day.metrics.refunded_fen,0);
   assert.equal(data.daily.find(r=>r.day==='2026-10-17')!.value,-2000);assert.deepEqual(data.missingDays,[]);
   await aggregateOperationReports(ctx,'2026-10-16',at);assert.equal((await rows(db,"SELECT id FROM report_daily WHERE day='2026-10-16'")).length,2);
   await assert.rejects(()=>aggregateOperationReports(ctx,'2026-10-27',at),/已结束/);
  });
  await t.test('missing is not zero; new sites do not invent pre-creation gaps; planner repairs gaps and historical changes idempotently',async()=>{
   await exec(db,"DELETE FROM report_daily WHERE day='2026-10-16'");
   let data=await operationsOverview(ctx,['1','3'],{from:'2026-10-15',to:'2026-10-17'},at);
   assert.deepEqual(data.missingDays,['2026-10-16']);assert.equal(data.daily[1]!.value,null);assert.equal(data.bySite.find(s=>s.siteId==='3')!.missingDays,0);
   const days=await scheduleOperationReportRepairs(ctx,at);assert.ok(days.includes('2026-10-16'));assert.ok(days.includes('2026-10-26'));
   const before=(await rows(db,"SELECT id FROM job WHERE type='report.daily'")).length;await scheduleOperationReportRepairs(ctx,at);assert.equal((await rows(db,"SELECT id FROM job WHERE type='report.daily'")).length,before);
   for(const day of days)await aggregateOperationReports(ctx,day,at);
   await exec(db,'UPDATE commerce_order SET amount_fen=1500 WHERE id=1');
   assert.ok((await scheduleOperationReportRepairs(ctx,at)).includes('2026-10-15'),'old financial changes detected beyond seven-day window');
   await aggregateOperationReports(ctx,'2026-10-15',at);data=await operationsOverview(ctx,['1'],{from:'2026-10-14',to:'2026-10-26'},at);assert.deepEqual(data.missingDays,[]);assert.equal(data.summary.paid,6500);
  });
  await t.test('late events refresh, event failures preserve previous report, expired history preserves snapshots',async()=>{
   eventCount=8;await aggregateOperationReports(ctx,'2026-10-15',at);let record=(await one(db,"SELECT metrics FROM report_daily WHERE site_id=1 AND day='2026-10-15'"))!;const old=JSON.stringify(record.metrics);
   failEvents=true;await assert.rejects(()=>aggregateOperationReports(ctx,'2026-10-15',at),/unavailable/);assert.equal(JSON.stringify((await one(db,"SELECT metrics FROM report_daily WHERE site_id=1 AND day='2026-10-15'"))!.metrics),old);failEvents=false;
   await aggregateOperationReports(ctx,'2026-10-15',new Date('2027-03-01T00:00:00Z'));
   const data=OperationsOverviewSchema.parse(await operationsOverview(ctx,['1'],{from:'2026-10-15',to:'2026-10-15'},at));const archived=(await one(db,"SELECT metrics FROM report_daily WHERE site_id=1 AND day='2026-10-15'"))!.metrics as {events:Array<{events:number}>};assert.equal(archived.events[0]!.events,8);assert.equal(data.items[0]!.metrics.eventsArchived,true);
  });
  await t.test('more than 100 records are included in one consistent overview; invalid ranges rejected',async()=>{
   await exec(db,"UPDATE site SET created_at='2026-01-01' WHERE id=1");
   for(const [i,day]of reportDays('2026-01-01','2026-04-20').entries())await exec(db,'INSERT INTO report_daily(id,site_id,agent_id,day,metrics) VALUES(?,1,1,?,?)',[1000+i,day,JSON.stringify({paid_orders:1,paid_fen:100,refunded_fen:0,paying_people:1,events:[],generatedAt:at.toISOString(),definitionVersion:2})]);
   const data=OperationsOverviewSchema.parse(await operationsOverview(ctx,['1'],{from:'2026-01-01',to:'2026-04-20'},at));assert.equal(data.items.length,50);assert.equal(data.total,110);const second=await operationsOverview(ctx,['1'],{from:'2026-01-01',to:'2026-04-20',page:'2'},at);assert.equal(second.items.length,50);assert.equal(second.summary.paid,11000);assert.equal(data.summary.paid,11000);assert.equal(data.summary.orders,110);assert.equal(data.completeThrough,'2026-04-20');
   await assert.rejects(()=>operationsOverview(ctx,['1'],{from:'2026-10-17',to:'2026-10-15'},at));await assert.rejects(()=>operationsOverview(ctx,['1'],{from:'2026-10-15',to:'2026-10-28'},at));await assert.rejects(()=>operationsOverview(ctx,['1'],{from:'2024-01-01',to:'2026-10-15'},at));
  });
  await t.test('today uses live financial facts, all bypasses custom limit, exports every record including gaps',async()=>{
   await order(10,1,3,'2026-10-26T16:00:00.000Z',700);
   await order(11,1,3,'2026-10-27T03:59:59.999Z',800);
   await order(12,1,4,'2026-10-27T04:00:00.000Z',900);
   await exec(db,"UPDATE refund SET completed_at='2026-10-26 16:00:00' WHERE id=1");
   const today=OperationsOverviewSchema.parse(await operationsOverview(ctx,['1'],{from:'2026-10-27',to:'2026-10-27'},at));assert.equal(today.summary.paid,1500);assert.equal(today.summary.refund,2000);assert.equal(today.summary.orders,2);assert.equal(today.items[0]!.metrics.paying_people,1);assert.equal(today.items[0]!.state,'live');assert.equal(today.daily[0]!.value,-500);assert.equal(today.includesToday,true);
   await exec(db,"UPDATE site SET created_at='2024-01-01' WHERE id=1");
   const all=await operationsOverview(ctx,['1'],{all:'true'},at,true);assert.equal(all.from,'2024-01-01');assert.equal(all.to,'2026-10-27');assert.ok(all.total>366);assert.equal(all.items.length,all.total);
   const lines=[...operationsCsv(all)];assert.equal(lines.length,all.total+1);assert.ok(lines.some(l=>l.includes('数据待补齐')));assert.ok(lines.some(l=>l.includes('今日截至')));assert.ok(lines[0]!.startsWith('\ufeff'));assert.ok(lines.some(l=>l.includes('"-5.00"')));assert.ok(!lines.some(l=>l.includes("'-5.00")));
   await operationsOverview(ctx,['1'],{from:'2025-10-27',to:'2026-10-27'},at);await assert.rejects(()=>operationsOverview(ctx,['1'],{from:'2025-10-26',to:'2026-10-27'},at));
  });
  await t.test('worker executes repair jobs; daily scheduling respects 02:00 and late events request recomputation',async()=>{
   const next=await one(db,"SELECT id FROM job WHERE type='report.daily' AND status='pending' ORDER BY run_at,id LIMIT 1");assert.ok(next);
   await runJobOnce(ctx,'report-test');assert.equal((await one(db,'SELECT status FROM job WHERE id=?',[next.id]))!.status,'done');
   await scheduleRecurring(ctx,new Date('2026-10-26T17:59:00Z'));assert.equal((await rows(db,"SELECT id FROM job WHERE type='report.repair'")).length,0);
   await scheduleRecurring(ctx,new Date('2026-10-26T18:00:00Z'));await scheduleRecurring(ctx,new Date('2026-10-26T18:01:00Z'));assert.equal((await rows(db,"SELECT id FROM job WHERE type='report.repair'")).length,1);
   const originalInsert=ctx.clickhouse.insert.bind(ctx.clickhouse);ctx.clickhouse.insert=(async()=>({})) as typeof ctx.clickhouse.insert;
   try{await appendEvents(ctx,{personId:'1',siteId:'1',agentId:'1',events:[{name:'page_view',at:'2026-10-15T01:00:00Z',attribution:{channelId:null,promoLinkId:null,clickId:null,touchedAt:null}}]},'report-late-event');
    const job=await one(db,"SELECT payload FROM job WHERE dedupe_key LIKE 'report-events:2026-10-15:%'");assert.ok(job);
   }finally{ctx.clickhouse.insert=originalInsert;}
  });
  await t.test('report-only readers get site names but cannot read other sites; unauthenticated requests rejected',async()=>{
   await seedRbacAccount(db,{id:'1',username:'report-reader',permissions:['report.read'],siteIds:['1']});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('report-reader')]);await registerAdmin(app,ctx);
   const get=(q:string)=>app.inject({url:'/admin/v1/reports/overview'+q,headers:{authorization:'Bearer report-reader'}});
   const res=await get('?from=2026-10-15&to=2026-10-17');assert.equal(res.statusCode,200,res.body);const data=OperationsOverviewSchema.parse(res.json());assert.deepEqual(data.bySite.map(s=>s.name),['One']);assert.ok(data.items.every(r=>r.site_id==='1'));
   assert.equal((await get('?siteId=2')).statusCode,403);const exported=await app.inject({url:'/admin/v1/reports/export?from=2026-01-01&to=2026-04-20',headers:{authorization:'Bearer report-reader'}});assert.equal(exported.statusCode,200,exported.body);assert.equal(exported.body.trim().split('\r\n').length,111);assert.equal((await app.inject({url:'/admin/v1/reports/export?siteId=2',headers:{authorization:'Bearer report-reader'}})).statusCode,403);assert.equal((await app.inject({url:'/admin/v1/reports/overview'})).statusCode,401);
  });
 }finally{ctx.clickhouse.query=originalQuery;await app.close();await cleanup();}
});
