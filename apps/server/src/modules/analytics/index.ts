export {behaviorEvents} from './behavior.js';
import {z} from 'zod';
import {reportDay} from './operations-reports.js';
import {eventAttributions} from '../identity/index.js';
import {withAnalyticsPerson} from './privacy.js';
import {domain} from '../../platform/domain-db.js';
import {type Context,type Sql,rows,one,tx,exec,id,str,num,object,iso,fail,hash,enqueue} from '../../core.js';
const identity=z.object({personId:z.string(),siteId:z.string(),agentId:z.string()});
const timestamp=(value:unknown)=>z.coerce.date().parse(value).toISOString().replace('T',' ').replace('Z','');
export async function appendEntry(ctx:Context,payload:unknown,eventId:string){
 ctx=domain(ctx,'analytics');
 const p=identity.extend({personId:z.string().regex(/^\d+$/),face:z.enum(['A','B']),reason:z.string(),at:z.string(),body:z.unknown()}).parse(payload);
 return withAnalyticsPerson(ctx,p.personId,async db=>{
 const existing=await ctx.clickhouse.query({query:'SELECT id FROM entry_logs WHERE site_id={site:String} AND id={id:String} LIMIT 1',query_params:{site:p.siteId,id:eventId},format:'JSONEachRow'});
 if((await existing.json()).length)return;
 await ctx.clickhouse.insert({table:'entry_logs',values:[{id:eventId,person_id:p.personId,site_id:p.siteId,agent_id:p.agentId,at:timestamp(p.at),face:p.face,reason:p.reason,raw:JSON.stringify(p.body)}],format:'JSONEachRow'});
 });
}
export async function appendEvents(ctx:Context,payload:unknown,eventId:string){
 ctx=domain(ctx,'analytics');
 const attributionSchema=z.object({channelId:z.string().nullable(),promoLinkId:z.string().nullable(),clickId:z.string().nullable(),touchedAt:z.string().nullable()});
 const p=identity.extend({events:z.array(z.object({eventId:z.string().optional(),name:z.string(),at:z.string(),attribution:attributionSchema.optional(),properties:z.record(z.string(),z.unknown()).default({})})).max(100)}).parse(payload);
 if(!p.events.length)return;
 const historical=/^\d+$/.test(p.personId)&&p.events.some(event=>!event.attribution)?await eventAttributions(ctx,p.personId,p.siteId,p.events.map(event=>event.at)):[];
 const enriched=p.events.map((event,index)=>{const frozen=event.attribution??historical[index];return{...event,properties:{...event.properties,channelId:frozen?.channelId??'',promoLinkId:frozen?.promoLinkId??'',clickId:frozen?.clickId??'',attributionTouchedAt:frozen?.touchedAt??null}};});
 return withAnalyticsPerson(ctx,p.personId,async db=>{
 await ctx.clickhouse.insert({table:'events',format:'JSONEachRow',values:enriched.map((e,index)=>({event_id:e.eventId?`client:${hash(`${p.siteId}:${p.personId}:${e.eventId}`)}`:`${eventId}:${index}`,person_id:p.personId,site_id:p.siteId,agent_id:p.agentId,name:e.name,at:timestamp(e.at),properties:JSON.stringify(e.properties)}))});
 const receivedAt=new Date(),today=reportDay(receivedAt);
 for(const day of new Set(p.events.map(event=>reportDay(new Date(event.at))).filter(day=>day<today)))await enqueue(db,'report.daily',`report-events:${day}:${Math.floor(receivedAt.getTime()/60000)}`,{day},60);
 for(const e of p.events){if(e.name==='video_start'&&typeof e.properties.dramaId==='string'){const day=new Date(z.coerce.date().parse(e.at).getTime()+8*3600000).toISOString().slice(0,10);const key=`pf:drama:${p.siteId}:${e.properties.dramaId}:${day}`;await ctx.redis.pfAdd(key,p.personId);await ctx.redis.expire(key,10*86400);}}
 });
}
export async function appendBusiness(ctx:Context,payload:unknown,eventId:string,name:string){
 ctx=domain(ctx,'analytics');
 const p=object(payload);await appendEvents(ctx,{personId:typeof p.personId==='string'?p.personId:'system',siteId:typeof p.siteId==='string'?p.siteId:'system',agentId:typeof p.agentId==='string'?p.agentId:'system',events:[{name,at:typeof p.occurredAt==='string'?p.occurredAt:typeof p.creditedAt==='string'?p.creditedAt:new Date().toISOString(),...(p.attribution?{attribution:p.attribution}:{}),properties:p}]},eventId);
}
// Analytics owns these read models; cross-domain reads are read-only and documented in ADR-001.
export {aggregateOperationReports as aggregateReports,operationsOverview,operationsCsv,scheduleOperationReportRepairs} from './operations-reports.js';
export async function computeRanks(ctx:Context,day:string){
 ctx=domain(ctx,'analytics');
 z.iso.date().parse(day);const dates=Array.from({length:7},(_,i)=>new Date(new Date(`${day}T00:00:00Z`).getTime()-i*86400000).toISOString().slice(0,10));
 const sites=await rows(ctx.db,"SELECT id FROM v_analytics_site WHERE status='active'");
 for(const site of sites){const pool=await rows(ctx.db,"SELECT d.id,d.published_at FROM v_analytics_drama d JOIN v_analytics_published_site_drama sd ON sd.drama_id=d.id WHERE sd.site_id=? AND sd.status='active' AND sd.recommend_enabled=1 AND d.status='published' AND d.license_until>UTC_TIMESTAMP() AND d.filing_no<>'' AND EXISTS(SELECT 1 FROM v_analytics_episode e JOIN v_analytics_media_asset m ON m.id=e.media_asset_id WHERE e.drama_id=d.id AND e.status='published' AND m.status='ready')",[site.id]);
 const counts=[];for(const drama of pool){const keys=dates.map(d=>`pf:drama:${str(site.id)}:${str(drama.id)}:${d}`);counts.push({id:str(drama.id),count:await ctx.redis.pfCount(keys),isNew:drama.published_at!=null&&new Date(str(drama.published_at)).getTime()>Date.now()-30*86400000});}
 counts.sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
 await ctx.redis.set(`rank:hot:${str(site.id)}`,JSON.stringify(counts.slice(0,50).map(x=>x.id)),{EX:2*86400});
 await ctx.redis.set(`rank:new:${str(site.id)}`,JSON.stringify(counts.filter(x=>x.isNew).slice(0,50).map(x=>x.id)),{EX:2*86400});
 }
}
export async function reconcileWallets(ctx:Context){
 ctx=domain(ctx,'analytics');
 const differences=await rows(ctx.db,"SELECT w.person_id,w.balance,COALESCE(l.amount,0) lot_balance,COALESCE(g.delta,0) ledger_balance FROM v_analytics_wallet w LEFT JOIN(SELECT person_id,SUM(remaining) amount FROM v_analytics_coin_lot GROUP BY person_id) l ON l.person_id=w.person_id LEFT JOIN(SELECT person_id,SUM(delta) delta FROM v_analytics_coin_ledger GROUP BY person_id) g ON g.person_id=w.person_id WHERE w.balance<>COALESCE(l.amount,0) OR w.balance<>COALESCE(g.delta,0)");
 if(differences.length){await appendBusiness(ctx,{differences},`wallet-audit:${Date.now()}`,'wallet.reconciliation_failed');return fail(500,'WALLET_RECONCILIATION_FAILED',`发现${differences.length}个钱包余额差异，需人工核查`);}
}

export async function registerObservability(app:import('fastify').FastifyInstance,ctx:Context){
 ctx=domain(ctx,'analytics');
 let callbackFailures=0,firstFrameSuccess=0,firstFrameFailure=0;
 const starts=new WeakMap<object,bigint>();const counters=new Map<string,{count:number;sum:number;buckets:number[]}>();
 const boundaries=[0.005,0.01,0.025,0.05,0.1,0.2,0.5,1,2.5,5,10];
 app.addHook('onRequest',async request=>{starts.set(request,process.hrtime.bigint());});
 app.addHook('onResponse',async(request,reply)=>{
 request.log.info({request_id:request.id,site_id:request.site?.id??null,person_id:request.principal?.personId??null,client_ip:request.clientIp||request.ip,status:reply.statusCode},'request_completed');
 if(request.url.startsWith('/pay/notify/')&&reply.statusCode>=400)callbackFailures++;
 if(request.url.split('?')[0]==='/api/v1/ingest/events'&&reply.statusCode<300){const body=object(request.body);if(Array.isArray(body.events))for(const raw of body.events){const event=object(raw);const properties=event.properties&&typeof event.properties==='object'?object(event.properties):{};if(event.name==='video_first_frame')firstFrameSuccess++;if(event.name==='video_error'&&properties.errorCode!=='HEVC_FALLBACK'&&Number(properties.firstFrameMs??0)===0)firstFrameFailure++;}}
 if(request.url==='/metrics')return;const start=starts.get(request);if(!start)return;const seconds=Number(process.hrtime.bigint()-start)/1e9;const route=request.routeOptions.url||'unmatched';const key=JSON.stringify({method:request.method,route,status:String(reply.statusCode)});const counter=counters.get(key)??{count:0,sum:0,buckets:boundaries.map(()=>0)};counter.count++;counter.sum+=seconds;for(const[index,boundary]of boundaries.entries())if(seconds<=boundary)counter.buckets[index]=(counter.buckets[index]??0)+1;counters.set(key,counter);});
 let gaugeAt=0,gauges:Record<string,number>={};
 app.get('/metrics',async(_request,reply)=>{
 if(Date.now()-gaugeAt>10000){const jobs=await rows(ctx.db,"SELECT status,COUNT(*) amount FROM v_analytics_job WHERE status IN ('pending','failed') GROUP BY status");const delayed=await rows(ctx.db,"SELECT COUNT(*) amount FROM v_analytics_commerce_order WHERE status IN ('PAID','CREDIT_FAILED') AND paid_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 MINUTE)");gauges={drama_jobs_pending:num(jobs.find(j=>j.status==='pending')?.amount??0),drama_jobs_failed:num(jobs.find(j=>j.status==='failed')?.amount??0),drama_orders_paid_uncredited_over_5m:num(delayed[0]?.amount??0)};gaugeAt=Date.now();}
 const lines=['# TYPE drama_payment_callback_failures_total counter',`drama_payment_callback_failures_total ${callbackFailures}`,'# TYPE drama_video_first_frames_total counter',`drama_video_first_frames_total{outcome="success"} ${firstFrameSuccess}`,`drama_video_first_frames_total{outcome="failure"} ${firstFrameFailure}`,'# TYPE drama_http_requests_total counter','# TYPE drama_http_duration_seconds histogram'];
 for(const[key,counter]of counters){const labels=object(JSON.parse(key));const encoded=Object.entries(labels).map(([name,value])=>`${name}=${JSON.stringify(String(value))}`).join(',');lines.push(`drama_http_requests_total{${encoded}} ${counter.count}`,`drama_http_duration_seconds_sum{${encoded}} ${counter.sum}`,`drama_http_duration_seconds_count{${encoded}} ${counter.count}`);for(const[index,boundary]of boundaries.entries())lines.push(`drama_http_duration_seconds_bucket{${encoded},le="${boundary}"} ${counter.buckets[index]??0}`);lines.push(`drama_http_duration_seconds_bucket{${encoded},le="+Inf"} ${counter.count}`);}
 for(const[name,value]of Object.entries(gauges))lines.push(`# TYPE ${name} gauge`,`${name} ${value}`);
 lines.push('# TYPE drama_process_memory_bytes gauge',`drama_process_memory_bytes ${process.memoryUsage().rss}`);
 return reply.type('text/plain; version=0.0.4; charset=utf-8').send(lines.join('\n')+'\n');
 });
}

export async function aggregateChannels(ctx:Context,day:string){
 ctx=domain(ctx,'analytics');z.iso.date().parse(day);
 const start=new Date(`${day}T00:00:00+08:00`),end=new Date(start.getTime()+86400000),asOf=new Date();
 const channels=await rows(ctx.db,'SELECT c.id,c.site_id,s.agent_id FROM v_analytics_channel c JOIN v_analytics_site s ON s.id=c.site_id');
 for(const channel of channels){
 const args=[channel.site_id,channel.id];
 const spend=await one(ctx.db,'SELECT amount_fen FROM channel_spend WHERE site_id=? AND channel_id=? AND day=?',[...args,day]);const spendFen=spend?num(spend.amount_fen):null;
 const sourceJoin="JOIN v_analytics_acquisition a ON a.person_id=o.person_id AND a.site_id=o.site_id AND a.source_kind='promotion'";
 const sales=await one(ctx.db,`SELECT COALESCE(SUM(o.amount_fen),0) revenue,COUNT(*) orders,COUNT(DISTINCT o.person_id) payers,SUM(JSON_UNQUOTE(JSON_EXTRACT(o.product_snapshot,'$.kind'))='member') member_orders FROM v_analytics_commerce_order o ${sourceJoin} WHERE a.site_id=? AND a.channel_id=? AND o.credited_at>=a.acquired_at AND o.credited_at>=? AND o.credited_at<?`,[...args,start,end]);
 const refunds=await one(ctx.db,`SELECT COALESCE(SUM(o.amount_fen),0) refunded FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id ${sourceJoin} WHERE a.site_id=? AND a.channel_id=? AND o.credited_at>=a.acquired_at AND r.status='completed' AND r.completed_at>=? AND r.completed_at<?`,[...args,start,end]);
 const cohort=await rows(ctx.db,"SELECT person_id FROM v_analytics_acquisition WHERE site_id=? AND channel_id=? AND source_kind='promotion' AND acquired_at>=? AND acquired_at<?",[...args,start,end]);
 const legacy=await one(ctx.db,"SELECT COUNT(*) users FROM v_analytics_acquisition WHERE site_id=? AND channel_id=? AND source_kind='legacy_promotion' AND acquired_at>=? AND acquired_at<?",[...args,start,end]);
 const cohortRevenue:Record<string,{revenueFen:number;roi:number|null;mature:boolean}>={};
 async function cumulative(until:Date,kind:'promotion'|'legacy_promotion'='promotion'){return await one(ctx.db,`SELECT COUNT(*) orders,COUNT(DISTINCT o.person_id) payers,COALESCE(SUM(o.amount_fen),0) gross,COALESCE(SUM(IF(EXISTS(SELECT 1 FROM v_analytics_refund r WHERE r.order_id=o.id AND r.status='completed' AND r.completed_at<?),o.amount_fen,0)),0) refunded FROM v_analytics_commerce_order o ${sourceJoin.replace("'promotion'",'?')} WHERE a.site_id=? AND a.channel_id=? AND a.acquired_at>=? AND a.acquired_at<? AND o.credited_at>=a.acquired_at AND o.credited_at<?`,[until,kind,...args,start,end,until]);}
 for(const n of [1,3,7,30]){const windowEnd=new Date(start.getTime()+n*86400000),measuredEnd=new Date(Math.min(windowEnd.getTime(),asOf.getTime()));const revenue=await cumulative(measuredEnd);const net=num(revenue?.gross??0)-num(revenue?.refunded??0);cohortRevenue[String(n)]={revenueFen:net,roi:!num(legacy?.users??0)&&spendFen!==null&&spendFen>0?net/spendFen:null,mature:windowEnd<=asOf};}
 const legacyLifetime=num(legacy?.users??0)?await cumulative(asOf,'legacy_promotion'):null;
 const lifetime=await cumulative(asOf),lifetimeNet=num(lifetime?.gross??0)-num(lifetime?.refunded??0);
 const people=cohort.map(row=>str(row.person_id));
 const aliases=people.length?await rows(ctx.db,`WITH RECURSIVE ancestry(person_id,canonical_id) AS (SELECT m.source_id,m.target_id FROM v_analytics_identity_merge m JOIN v_analytics_acquisition a ON a.person_id=m.target_id WHERE a.site_id=? AND a.channel_id=? AND a.source_kind='promotion' AND a.acquired_at>=? AND a.acquired_at<? UNION DISTINCT SELECT m.source_id,a.canonical_id FROM v_analytics_identity_merge m JOIN ancestry a ON m.target_id=a.person_id) SELECT person_id,canonical_id FROM ancestry`,[...args,start,end]):[];
 const eventPeople=[...people,...aliases.map(row=>str(row.person_id))],aliasPeople=aliases.map(row=>str(row.person_id)),canonicalPeople=aliases.map(row=>str(row.canonical_id));
 const eventCohortSignature=hash(JSON.stringify({people:[...people].sort(),aliases:aliases.map(row=>[str(row.person_id),str(row.canonical_id)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))}));
 const saved=object((await one(ctx.db,'SELECT metrics FROM channel_report WHERE site_id=? AND channel_id=? AND day=?',[...args,day]))?.metrics??{});
 const sameCohort=saved.definitionVersion===2&&saved.eventCohortSignature===eventCohortSignature,eventFloor=new Date(asOf.getTime()-90*86400000);
 let day1:number|null=null,day7:number|null=null,behaviorDataLimited=false;
 for(const offset of [1,7]){const from=new Date(start.getTime()+offset*86400000),to=new Date(from.getTime()+86400000);let returning:number|null=to<=asOf?0:null;
 if(returning!==null&&people.length&&from<eventFloor){const stored=saved[offset===1?'day1Returning':'day7Returning'];returning=sameCohort&&typeof stored==='number'?stored:null;if(returning===null)behaviorDataLimited=true;}
 else if(returning!==null&&people.length){const result=await ctx.clickhouse.query({query:"SELECT uniqExact(transform(person_id,{aliases:Array(String)},{canonical:Array(String)},person_id)) people FROM events WHERE site_id={site:String} AND person_id IN {people:Array(String)} AND at>={start:DateTime64(3)} AND at<{end:DateTime64(3)} AND name IN ('video_start','page_view')",query_params:{site:str(channel.site_id),people:eventPeople,aliases:aliasPeople,canonical:canonicalPeople,start:timestamp(from),end:timestamp(to)},format:'JSONEachRow'});const data=z.array(z.object({people:z.coerce.number()})).parse(await result.json());returning=data[0]?.people??0;}
 if(offset===1)day1=returning;else day7=returning;}
 // Funnel is scoped to this acquisition cohort, not the most recent advertisement.
 const funnelAvailable=!people.length||start>=eventFloor||sameCohort&&saved.funnelAvailable===true;
 const funnel=people.length&&start>=eventFloor?await ctx.clickhouse.query({query:"SELECT name,uniqExact(transform(person_id,{aliases:Array(String)},{canonical:Array(String)},person_id)) people FROM events WHERE site_id={site:String} AND person_id IN {people:Array(String)} AND at>={start:DateTime64(3)} AND at<{end:DateTime64(3)} GROUP BY name",query_params:{site:str(channel.site_id),people:eventPeople,aliases:aliasPeople,canonical:canonicalPeople,start:timestamp(start),end:timestamp(end)},format:'JSONEachRow'}):null;
 const funnelSchema=z.array(z.object({name:z.string(),people:z.coerce.number()}));
 const events=funnel?funnelSchema.parse(await funnel.json()):people.length&&funnelAvailable?funnelSchema.parse(saved.funnel):[];if(!funnelAvailable)behaviorDataLimited=true;
 const metrics={definitionVersion:2,spendFen,grossRevenueFen:num(sales?.revenue??0),currentRevenueFen:num(sales?.revenue??0)-num(refunds?.refunded??0),refundedFen:num(refunds?.refunded??0),paidOrders:num(sales?.orders??0),payingPeople:num(sales?.payers??0),memberOrders:num(sales?.member_orders??0),cohortUsers:people.length,legacySourceUsers:num(legacy?.users??0),legacyLifetimeNetRevenueFen:legacyLifetime?num(legacyLifetime.gross)-num(legacyLifetime.refunded):null,cohortRevenue,lifetime:{grossRevenueFen:num(lifetime?.gross??0),refundedFen:num(lifetime?.refunded??0),netRevenueFen:lifetimeNet,paidOrders:num(lifetime?.orders??0),payingPeople:num(lifetime?.payers??0),revenuePerUserFen:people.length?lifetimeNet/people.length:null,roi:!num(legacy?.users??0)&&spendFen!==null&&spendFen>0?lifetimeNet/spendFen:null},day1Returning:day1,day7Returning:day7,day1Retention:day1===null||!people.length?null:day1/people.length,day7Retention:day7===null||!people.length?null:day7/people.length,funnel:events,eventCohortSignature,funnelAvailable,behaviorDataLimited,attributionDefinition:'v2：用户×站点首次有效进入确认为推广获客；消费日收入按首次获客渠道；D1/3/7/30按北京时间获客自然日分组；累计值截至生成时间。自然及历史未确认来源不算新客；历史推广来源另列。ROI为同批用户净收入÷获客日消耗，不代表利润。',generatedAt:asOf.toISOString()};
 await exec(ctx.db,'INSERT INTO channel_report(id,site_id,agent_id,channel_id,day,metrics) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE metrics=VALUES(metrics)',[id(),channel.site_id,channel.agent_id,channel.id,day,JSON.stringify(metrics)]);
 }
}

export async function refreshSourceReports(input:Context,days:string[],personIds:string[]=[]){
 const ctx=domain(input,'analytics'),affected=new Set(days.map(day=>z.iso.date().parse(day)));
 if(!personIds.length&&affected.size){const dates=[...affected];const people=await rows(ctx.db,`SELECT DISTINCT person_id FROM v_analytics_acquisition WHERE DATE_FORMAT(CONVERT_TZ(acquired_at,'+00:00','+08:00'),'%Y-%m-%d') IN (${dates.map(()=>'?').join(',')})`,dates);personIds=people.map(row=>str(row.person_id));}
 if(personIds.length){
  const slots=personIds.map(()=>'?').join(',');
  const activity=await rows(ctx.db,`SELECT DATE_FORMAT(CONVERT_TZ(credited_at,'+00:00','+08:00'),'%Y-%m-%d') day FROM v_analytics_commerce_order WHERE person_id IN (${slots}) AND credited_at IS NOT NULL UNION SELECT DATE_FORMAT(CONVERT_TZ(r.completed_at,'+00:00','+08:00'),'%Y-%m-%d') day FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id WHERE o.person_id IN (${slots}) AND r.status='completed'`,[...personIds,...personIds]);
  for(const row of activity)affected.add(str(row.day));
 }
 for(const day of affected)await aggregateChannels(ctx,day);
}

export async function refreshChannelQuality(ctx:Context,day:string){
 const db=domain(ctx,'analytics').db;z.iso.date().parse(day);const start=new Date(`${day}T00:00:00+08:00`),end=new Date(start.getTime()+86400000);
 const changed=await rows(db,`SELECT DATE_FORMAT(CONVERT_TZ(a.acquired_at,'+00:00','+08:00'),'%Y-%m-%d') day FROM v_analytics_commerce_order o JOIN v_analytics_acquisition a ON a.person_id=o.person_id AND a.site_id=o.site_id WHERE o.credited_at>=? AND o.credited_at<? UNION SELECT DATE_FORMAT(CONVERT_TZ(a.acquired_at,'+00:00','+08:00'),'%Y-%m-%d') day FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id JOIN v_analytics_acquisition a ON a.person_id=o.person_id AND a.site_id=o.site_id WHERE r.status='completed' AND r.completed_at>=? AND r.completed_at<? UNION SELECT DATE_FORMAT(CONVERT_TZ(acquired_at,'+00:00','+08:00'),'%Y-%m-%d') day FROM v_analytics_acquisition WHERE updated_at>=? AND updated_at<?`,[start,end,start,end,start,end]);
 const days=new Set<string>(changed.map(row=>str(row.day)));for(let offset=0;offset<31;offset++)days.add(new Date(new Date(`${day}T00:00:00Z`).getTime()-offset*86400000).toISOString().slice(0,10));
 for(const date of days)await aggregateChannels(ctx,date);
}

export {recordConversion,deliverConversion,conversionEvents} from './conversions.js';

export {eraseAnalyticsPerson} from './privacy.js';

export async function aggregateDramaReports(input:Context,day:string){
 const ctx=domain(input,'analytics');z.iso.date().parse(day);const start=new Date(`${day}T00:00:00+08:00`),end=new Date(start.getTime()+86400000);
 const sites=await rows(ctx.db,"SELECT id FROM v_analytics_site WHERE status='active'");
 for(const site of sites){
  const result=await ctx.clickhouse.query({query:"SELECT JSONExtractString(properties,'dramaId') drama_id,name,uniqExact(person_id) people,uniqExact(event_id) events FROM events WHERE site_id={site:String} AND at>={start:DateTime64(3)} AND at<{end:DateTime64(3)} AND match(JSONExtractString(properties,'dramaId'),'^[0-9]+$') AND name IN ('video_start','paywall_show','product_select','episode_unlock') GROUP BY drama_id,name",query_params:{site:str(site.id),start:timestamp(start),end:timestamp(end)},format:'JSONEachRow'});
  const events=z.array(z.object({drama_id:z.string().regex(/^\d+$/),name:z.string(),people:z.coerce.number(),events:z.coerce.number()})).parse(await result.json());
  const gatesResult=await ctx.clickhouse.query({query:"SELECT DISTINCT person_id,JSONExtractString(properties,'dramaId') drama_id,toUnixTimestamp64Milli(at) gate_ms FROM events WHERE site_id={site:String} AND at>={start:DateTime64(3)} AND at<{end:DateTime64(3)} AND name='paywall_show' AND match(JSONExtractString(properties,'dramaId'),'^[0-9]+$')",query_params:{site:str(site.id),start:timestamp(start),end:timestamp(end)},format:'JSONEachRow'});
  const gates=z.array(z.object({person_id:z.string(),drama_id:z.string(),gate_ms:z.coerce.number()})).parse(await gatesResult.json());
  const paymentWindow=await rows(ctx.db,"SELECT person_id,JSON_UNQUOTE(JSON_EXTRACT(context,'$.dramaId')) drama_id,paid_at FROM v_analytics_commerce_order WHERE site_id=? AND paid_at>=? AND paid_at<? AND credited_at IS NOT NULL AND JSON_EXTRACT(context,'$.dramaId') IS NOT NULL",[site.id,start,new Date(end.getTime()+30*60000)]);
  const gateTimes=new Map<string,number[]>();for(const gate of gates){const key=`${gate.drama_id}:${gate.person_id}`;const times=gateTimes.get(key)??[];times.push(gate.gate_ms);gateTimes.set(key,times);}
  const converted=new Map<string,Set<string>>();for(const payment of paymentWindow){const dramaId=str(payment.drama_id),personId=str(payment.person_id),paidAt=new Date(str(payment.paid_at)).getTime();if((gateTimes.get(`${dramaId}:${personId}`)??[]).some(gate=>paidAt>=gate&&paidAt<=gate+30*60000)){const people=converted.get(dramaId)??new Set<string>();people.add(personId);converted.set(dramaId,people);}}
  const sales=await rows(ctx.db,"SELECT JSON_UNQUOTE(JSON_EXTRACT(context,'$.dramaId')) drama_id,COUNT(*) orders,COUNT(DISTINCT person_id) people,COALESCE(SUM(amount_fen),0) amount FROM v_analytics_commerce_order WHERE site_id=? AND credited_at>=? AND credited_at<? AND JSON_EXTRACT(context,'$.dramaId') IS NOT NULL GROUP BY drama_id",[site.id,start,end]);
  const refunds=await rows(ctx.db,"SELECT JSON_UNQUOTE(JSON_EXTRACT(o.context,'$.dramaId')) drama_id,COALESCE(SUM(o.amount_fen),0) amount FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id WHERE o.site_id=? AND r.status='completed' AND r.completed_at>=? AND r.completed_at<? GROUP BY drama_id",[site.id,start,end]);
  const dramaIds=new Set([...events.map(row=>row.drama_id),...sales.filter(row=>row.drama_id!==null).map(row=>str(row.drama_id)),...refunds.filter(row=>row.drama_id!==null).map(row=>str(row.drama_id))]);
  for(const dramaId of dramaIds){if(!/^\d+$/.test(dramaId))continue;const counts=(name:string)=>events.find(row=>row.drama_id===dramaId&&row.name===name)?.people??0;const sale=sales.find(row=>str(row.drama_id)===dramaId);const refunded=refunds.find(row=>row.drama_id!==null&&str(row.drama_id)===dramaId);const plays=counts('video_start'),paywalls=counts('paywall_show'),payers=num(sale?.people??0);const convertedPeople30m=converted.get(dramaId)?.size??0;const metrics={plays,paywalls,convertedPeople30m,conversionWindowMinutes:30,conversionWindowMature:end.getTime()+30*60000<=Date.now(),productSelectors:counts('product_select'),unlockedPeople:counts('episode_unlock'),payingPeople:payers,paidOrders:num(sale?.orders??0),paidFen:num(sale?.amount??0),refundedFen:num(refunded?.amount??0),netRevenueFen:num(sale?.amount??0)-num(refunded?.amount??0),playToPaywall:plays?paywalls/plays:null,paywallToPayment:paywalls?convertedPeople30m/paywalls:null,definition:'卡点转化按卡点自然日去重Person：同人同剧卡点后含30分钟内成功支付且已到账，跨日窗口归卡点日；付费人数和净收入另按到账日统计',generatedAt:new Date().toISOString()};
   await exec(ctx.db,'INSERT INTO drama_report(id,site_id,drama_id,day,metrics) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE metrics=VALUES(metrics)',[id(),site.id,dramaId,day,JSON.stringify(metrics)]);
  }
 }
}
