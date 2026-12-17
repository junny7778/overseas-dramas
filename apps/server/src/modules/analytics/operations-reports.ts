import {z} from 'zod';
import {domain} from '../../platform/domain-db.js';
import {type Context,rows,exec,tx,id,str,num,object,enqueue,fail} from '../../core.js';

const DAY=86400000;
export const reportDay=(at:Date)=>new Date(at.getTime()+8*3600000).toISOString().slice(0,10);
export const shiftReportDay=(day:string,offset:number)=>new Date(new Date(`${day}T00:00:00Z`).getTime()+offset*DAY).toISOString().slice(0,10);
export function reportDays(from:string,to:string){const days:string[]=[];for(let day=from;day<=to;day=shiftReportDay(day,1))days.push(day);return days;}
const dateOnly=(value:unknown)=>str(value).slice(0,10);

export async function operationReportSites(input:Context){
 const ctx=domain(input,'analytics');
 return rows(ctx.db,`SELECT s.id,s.agent_id,s.brand_name,LEAST(DATE(DATE_ADD(s.created_at,INTERVAL 8 HOUR)),COALESCE(p.first_day,'9999-12-31'),COALESCE(r.first_day,'9999-12-31')) first_day
 FROM v_analytics_site s
 LEFT JOIN (SELECT site_id,MIN(DATE(DATE_ADD(credited_at,INTERVAL 8 HOUR))) first_day FROM v_analytics_commerce_order WHERE credited_at IS NOT NULL GROUP BY site_id) p ON p.site_id=s.id
 LEFT JOIN (SELECT site_id,MIN(day) first_day FROM report_daily GROUP BY site_id) r ON r.site_id=s.id`);
}

export async function aggregateOperationReports(input:Context,day:string,at=new Date()){
 const ctx=domain(input,'analytics');z.iso.date().parse(day);
 if(day>=reportDay(at))fail(400,'REPORT_DAY_NOT_CLOSED','只能汇总已结束的自然日');
 const start=new Date(`${day}T00:00:00+08:00`),end=new Date(start.getTime()+DAY);
 const sites=(await operationReportSites(ctx)).filter(s=>dateOnly(s.first_day)<=day);
 const old=new Map((await rows(ctx.db,'SELECT site_id,metrics FROM report_daily WHERE day=?',[day])).map(r=>[str(r.site_id),object(r.metrics)]));
 const eventsAvailable=start.getTime()>=at.getTime()-90*DAY;
 // One financial snapshot per day; event failures leave the previous complete daily batch intact.
 await tx(ctx.db,async db=>{
  for(const site of sites){
   const [payments]=await rows(db,`SELECT COUNT(*) paid_orders,COALESCE(SUM(amount_fen),0) paid_fen,COUNT(DISTINCT person_id) paying_people,
   COALESCE(SUM(payment_provider='development'),0) test_paid_orders,COALESCE(SUM(IF(payment_provider='development',amount_fen,0)),0) test_paid_fen,
   COALESCE(SUM(payment_provider IS NULL OR payment_provider NOT IN ('development','wxpay_miniapp','thirdparty_embed')),0) unknown_paid_orders
   FROM v_analytics_commerce_order WHERE site_id=? AND credited_at>=? AND credited_at<? AND status IN ('CREDITED','REFUNDING','REFUNDED')`,[site.id,start,end]);
   const [refunds]=await rows(db,`SELECT COUNT(*) refunded_orders,COALESCE(SUM(o.amount_fen),0) refunded_fen,
   COALESCE(SUM(IF(o.payment_provider='development',o.amount_fen,0)),0) test_refunded_fen
   FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id WHERE o.site_id=? AND r.status='completed' AND r.completed_at>=? AND r.completed_at<?`,[site.id,start,end]);
   const previous=old.get(str(site.id));let events=previous?.events??[];
   if(eventsAvailable){const result=await ctx.clickhouse.query({query:'SELECT name,uniqExact(event_id) events,uniqExact(person_id) people FROM events WHERE site_id={site:String} AND at >= {start:DateTime64(3)} AND at < {end:DateTime64(3)} GROUP BY name',query_params:{site:str(site.id),start:start.toISOString().replace('T',' ').replace('Z',''),end:end.toISOString().replace('T',' ').replace('Z','')},format:'JSONEachRow'});events=await result.json();}
   const metrics={...payments,...refunds,events,definitionVersion:2,generatedAt:at.toISOString(),eventsGeneratedAt:eventsAvailable?at.toISOString():previous?.eventsAvailable===false?null:previous?.eventsGeneratedAt??previous?.generatedAt??null,eventsAvailable:eventsAvailable||Boolean(previous&&previous.eventsAvailable!==false),eventsArchived:!eventsAvailable};
   await exec(db,'INSERT INTO report_daily(id,site_id,agent_id,day,metrics) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE metrics=VALUES(metrics)',[id(),site.id,site.agent_id,day,JSON.stringify(metrics)]);
  }
 });
}

// Missing dates, changed financial facts and the recent seven event days are repaired independently of other reports.
export async function scheduleOperationReportRepairs(input:Context,at=new Date()){
 const ctx=domain(input,'analytics'),today=reportDay(at),until=shiftReportDay(today,-1);
 const sites=await operationReportSites(ctx),reports=await rows(ctx.db,'SELECT site_id,day,metrics FROM report_daily');
 const existing=new Map(reports.map(r=>[`${str(r.site_id)}:${dateOnly(r.day)}`,object(r.metrics)]));
 const changed=await rows(ctx.db,`SELECT site_id,day,SUM(paid_fen) paid_fen,SUM(paid_orders) paid_orders,SUM(paying_people) paying_people,SUM(refunded_fen) refunded_fen FROM (
 SELECT site_id,DATE(DATE_ADD(credited_at,INTERVAL 8 HOUR)) day,SUM(amount_fen) paid_fen,COUNT(*) paid_orders,COUNT(DISTINCT person_id) paying_people,0 refunded_fen FROM v_analytics_commerce_order WHERE credited_at IS NOT NULL AND status IN ('CREDITED','REFUNDING','REFUNDED') GROUP BY site_id,day
 UNION ALL SELECT o.site_id,DATE(DATE_ADD(r.completed_at,INTERVAL 8 HOUR)) day,0,0,0,SUM(o.amount_fen) FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id WHERE r.status='completed' AND r.completed_at IS NOT NULL GROUP BY o.site_id,day) facts GROUP BY site_id,day`);
 const facts=new Map(changed.map(r=>[`${str(r.site_id)}:${dateOnly(r.day)}`,r]));
 const days=new Set<string>();
 for(const site of sites)for(const day of reportDays(dateOnly(site.first_day),until)){
  const key=`${str(site.id)}:${day}`,report=existing.get(key),fact=facts.get(key);
  if(!report||report.definitionVersion!==2||day>=shiftReportDay(today,-7)||['paid_fen','paid_orders','paying_people','refunded_fen'].some(k=>num(report[k]??0)!==num(fact?.[k]??0)))days.add(day);
 }
 for(const day of [...days].sort())await enqueue(domain(input,'job').db,'report.daily',`report-daily:${today}:${day}`,{day});
 return [...days].sort();
}

type ReportQuery={from?:string;to?:string;all?:string;page?:string;pageSize?:string};
export async function operationsOverview(input:Context,siteIds:string[],raw:ReportQuery,at=new Date(),exportAll=false){
 const ctx=domain(input,'analytics'),today=reportDay(at);
 const sites=(await operationReportSites(ctx)).filter(s=>siteIds.includes(str(s.id)));
 const all=z.enum(['true','false']).optional().parse(raw.all)==='true';
 const to=all?today:z.iso.date().parse(raw.to||today);
 const from=all?(sites.map(s=>dateOnly(s.first_day)).sort()[0]??today):z.iso.date().parse(raw.from||shiftReportDay(to,-29));
 if(from>to||to>today)fail(400,'DATE_RANGE_INVALID','请选择有效日期范围，结束日期不能晚于今天');
 if(!all&&new Date(`${to}T00:00:00Z`).getTime()-new Date(`${from}T00:00:00Z`).getTime()>365*DAY)fail(400,'DATE_RANGE_INVALID','单次自定义日期最多366天，累计请使用全部');
 const page=z.coerce.number().int().min(1).max(1000000).default(1).parse(raw.page),pageSize=z.coerce.number().int().min(1).max(200).default(50).parse(raw.pageSize);
 const ids=sites.map(s=>s.id),slots=sites.map(()=>'?').join(',')||'NULL';
 const records=await tx(ctx.db,async db=>{
  const history:import('../../core.js').Row[]=[];
  for(let offset=0;;offset+=1000){const batch=await rows(db,`SELECT id,site_id,day,JSON_REMOVE(metrics,'$.events') metrics FROM report_daily WHERE site_id IN (${slots}) AND day>=? AND day<=? AND day<? ORDER BY day DESC,site_id LIMIT 1000 OFFSET ?`,[...ids,from,to,today,offset]);history.push(...batch);if(batch.length<1000)break;}
  if(to===today){
   const start=new Date(`${today}T00:00:00+08:00`);
   const payments=await rows(db,`SELECT site_id,COUNT(*) paid_orders,COALESCE(SUM(amount_fen),0) paid_fen,COUNT(DISTINCT person_id) paying_people,COALESCE(SUM(payment_provider='development'),0) test_paid_orders,COALESCE(SUM(IF(payment_provider='development',amount_fen,0)),0) test_paid_fen,COALESCE(SUM(payment_provider IS NULL OR payment_provider NOT IN ('development','wxpay_miniapp','thirdparty_embed')),0) unknown_paid_orders FROM v_analytics_commerce_order WHERE site_id IN (${slots}) AND credited_at>=? AND credited_at<? AND status IN ('CREDITED','REFUNDING','REFUNDED') GROUP BY site_id`,[...ids,start,at]);
   const refunds=await rows(db,`SELECT o.site_id,COALESCE(SUM(o.amount_fen),0) refunded_fen,COALESCE(SUM(IF(o.payment_provider='development',o.amount_fen,0)),0) test_refunded_fen FROM v_analytics_refund r JOIN v_analytics_commerce_order o ON o.id=r.order_id WHERE o.site_id IN (${slots}) AND r.status='completed' AND r.completed_at>=? AND r.completed_at<? GROUP BY o.site_id`,[...ids,start,at]);
   for(const site of sites.filter(s=>dateOnly(s.first_day)<=today))history.push({id:`live:${str(site.id)}`,site_id:site.id,day:today,metrics:{paid_orders:0,paid_fen:0,paying_people:0,refunded_fen:0,test_paid_orders:0,test_paid_fen:0,test_refunded_fen:0,unknown_paid_orders:0,...payments.find(p=>str(p.site_id)===str(site.id)),...refunds.find(r=>str(r.site_id)===str(site.id)),definitionVersion:2,generatedAt:at.toISOString()}});
  }
  return history;
 });
 const lookup=new Map(records.map(r=>[`${str(r.site_id)}:${dateOnly(r.day)}`,r]));
 const empty=()=>({paid:0,refund:0,orders:0,testPaid:0,testRefund:0,testOrders:0,unknownOrders:0});
 const summary=empty(),bySite=sites.map(s=>({siteId:str(s.id),name:str(s.brand_name),...empty(),missingDays:0}));
 const siteMap=new Map(bySite.map(s=>[s.siteId,s]));
 const items:Array<{id:string;site_id:string;day:string;state:'daily'|'live'|'missing';metrics:Record<string,unknown>}> = [];
 const daily=reportDays(from,to).map(day=>{
  const expected=sites.filter(s=>dateOnly(s.first_day)<=day),missingSites:string[]=[];let paid=0,refund=0,orders=0;
  for(const site of expected){const sid=str(site.id),record=lookup.get(`${sid}:${day}`),m=record?object(record.metrics):{paid_fen:0,refunded_fen:0,paid_orders:0,paying_people:0,generatedAt:at.toISOString()};
   items.push({id:record?str(record.id):`missing:${sid}:${day}`,site_id:sid,day,state:!record?'missing':day===today?'live':'daily',metrics:{...m,events:[]}});
   if(!record){missingSites.push(sid);siteMap.get(sid)!.missingDays++;continue;}
   const totals={paid:num(m.paid_fen),refund:num(m.refunded_fen),orders:num(m.paid_orders),testPaid:num(m.test_paid_fen??0),testRefund:num(m.test_refunded_fen??0),testOrders:num(m.test_paid_orders??0),unknownOrders:num(m.unknown_paid_orders??(m.definitionVersion===2?0:m.paid_orders))};
   for(const key of Object.keys(totals) as Array<keyof typeof totals>){summary[key]+=totals[key];siteMap.get(sid)![key]+=totals[key];}
   paid+=totals.paid;refund+=totals.refund;orders+=totals.orders;
  }
  return {day,value:missingSites.length?null:paid-refund,paid:missingSites.length?null:paid,refund:missingSites.length?null:refund,orders:missingSites.length?null:orders,live:day===today,missingSites};
 });
 items.sort((a,b)=>b.day.localeCompare(a.day)||a.site_id.localeCompare(b.site_id));
 bySite.sort((a,b)=>(b.paid-b.refund)-(a.paid-a.refund));
 const missingDays=daily.filter(d=>d.missingSites.length).map(d=>d.day);
 const timestamps=records.filter(r=>dateOnly(r.day)!==today).map(r=>str(object(r.metrics).generatedAt??'')).filter(Boolean).sort();
 return {from,to,all,summary,bySite,items:exportAll?items:items.slice((page-1)*pageSize,page*pageSize),total:items.length,page,pageSize,daily,missingDays,completeThrough:missingDays.length?null:(to===today?shiftReportDay(today,-1):to),oldestUpdatedAt:timestamps[0]??null,latestUpdatedAt:timestamps.at(-1)??null,queriedAt:at.toISOString(),includesToday:to===today};
}

export function* operationsCsv(report:Awaited<ReturnType<typeof operationsOverview>>){
 const names=new Map(report.bySite.map(s=>[s.siteId,s.name]));
 const cell=(value:unknown)=>{let text=String(value??'');if(!/^-?\d+(\.\d+)?$/.test(text)&&/^\s*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
 yield '\ufeff'+['日期','站点','说明','到账金额（元）','退款金额（元）','净收入（元）','付费订单数','当日付费人数','测试到账（元）','测试退款（元）'].map(cell).join(',')+'\r\n';
 for(const r of report.items){const m=r.metrics,missing=r.state==='missing';yield [r.day,names.get(r.site_id),missing?'数据待补齐':r.state==='live'?`今日截至 ${report.queriedAt}`:'已汇总',...(['paid_fen','refunded_fen'] as const).map(k=>missing?'':(num(m[k])/100).toFixed(2)),missing?'':((num(m.paid_fen)-num(m.refunded_fen))/100).toFixed(2),missing?'':m.paid_orders,missing?'':m.paying_people,...['test_paid_fen','test_refunded_fen'].map(k=>missing?'':m[k]===undefined?'未知':(num(m[k])/100).toFixed(2))].map(cell).join(',')+'\r\n';}
}
