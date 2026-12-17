import {recordRefundOutcome} from './modules/support/index.js';
import {prunePromotionMedia} from './modules/identity/promotion-media-lifecycle.js';
import {domain} from './platform/domain-db.js';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {type Context,type Row,rows,one,exec,tx,str,num,object,enqueue,Fault} from './core.js';
import {fulfillOrder,pruneDeviceRisk,reconcileExpiredOrders,checkOrder,requestRefund,expireDueCoins,orderAnalytics,refundAnalytics,closeAccountAssets} from './modules/assets/index.js';
import {flushProgress,pruneHistory} from './modules/engagement/index.js';
import {executeManagementDecision} from './management-workflow.js';
import {runMerge} from './merge-workflow.js';
import {eraseAccount} from './modules/identity/index.js';
import {pollVodEvents,runPreheat,publishDueEpisodes} from './modules/catalog/index.js';
import {appendEntry,appendEvents,appendBusiness,aggregateReports,scheduleOperationReportRepairs,computeRanks,reconcileWallets,refreshChannelQuality,refreshSourceReports,aggregateDramaReports,recordConversion,deliverConversion} from './modules/analytics/index.js';
const JobSchema=z.object({id:z.string(),type:z.string(),payload:z.unknown(),attempts:z.number().int()});
export async function claimJob(ctx:Context,owner:string){ctx=domain(ctx,'job');return tx(ctx.db,async db=>{const job=await one(db,"SELECT * FROM job WHERE run_at<=UTC_TIMESTAMP(3) AND (status='pending' OR (status='running' AND locked_until<UTC_TIMESTAMP(3))) ORDER BY run_at,id LIMIT 1 FOR UPDATE SKIP LOCKED");if(!job)return null;await exec(db,"UPDATE job SET status='running',locked_by=?,locked_until=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE),attempts=attempts+1 WHERE id=?",[owner,job.id]);return JobSchema.parse({...job,id:str(job.id),attempts:num(job.attempts)+1});});}
const ReconcileSchema=z.object({orderNo:z.string()});
async function execute(ctx:Context,job:Row){const payload=object(job.payload);const key=str(job.id);switch(job.type){
 case 'conversion.activation':return recordConversion(ctx,'activation',payload);
 case 'conversion.payment':return recordConversion(ctx,'payment',payload);
 case 'conversion.postback':return deliverConversion(ctx,z.string().parse(payload.conversionId));
 case 'domain.management':return executeManagementDecision(ctx,z.string().parse(payload.approvalId));
 case 'analytics.entry':return appendEntry(ctx,payload,key);
 case 'analytics.events':return appendEvents(ctx,payload,key);
 case 'analytics.error':return appendBusiness(ctx,payload,key,'client_error');
 case 'order.fulfill':return fulfillOrder(ctx,ReconcileSchema.parse(payload).orderNo);
 case 'order.expire':return reconcileExpiredOrders(ctx);
 case 'order.reconcile':{const p=ReconcileSchema.parse(payload);const order=await checkOrder(ctx,p.orderNo);if(['CREDITED','REFUNDED','CLOSED'].includes(order.status))return;throw new Fault(503,'PAYMENT_NOT_FINAL','支付渠道尚未返回终态');}
 case 'refund.execute':{const p=z.object({orderId:z.string(),refundId:z.string(),reason:z.string()}).parse(payload);return requestRefund(ctx,p.orderId,p.refundId,p.reason);}
 // Retired manual episode refunds must never execute from historical queue entries.
 case 'episode.refund':return;
 case 'playback.check':return;
 case 'promotion.media.prune':return prunePromotionMedia(ctx);
 case 'history.prune':return pruneHistory(ctx);
 case 'assets.account.close':{const args=z.object({deletionId:z.string(),personId:z.string(),siteId:z.string(),agentId:z.string()}).parse(payload);return closeAccountAssets(ctx,args);}
 case 'identity.erase':return eraseAccount(ctx,z.string().parse(payload.deletionId));
 case 'identity.merge':return runMerge(ctx,z.string().parse(payload.mergeId));
 case 'progress.flush':{for await(const batch of ctx.redis.scanIterator({MATCH:'progress:*:*',COUNT:500}))for(const item of batch)await flushProgress(ctx,item);return;}
 case 'analytics.sources.changed':{const days=z.array(z.iso.date()).max(10000).parse(payload.days),personIds=z.array(z.string().regex(/^\d+$/)).max(2).default([]).parse(payload.personIds);return refreshSourceReports(ctx,days,personIds);}
 case 'report.repair':return scheduleOperationReportRepairs(ctx);
 case 'report.daily':return aggregateReports(ctx,z.string().parse(payload.day));
 case 'report.aggregate':{const day=z.string().parse(payload.day);await aggregateReports(ctx,day);await aggregateDramaReports(ctx,day);await refreshChannelQuality(ctx,day);return;}
 case 'rank.compute':return computeRanks(ctx,z.string().parse(payload.day));
 case 'cdn.preheat':return runPreheat(ctx,z.string().parse(payload.preheatId));
 case 'episode.publish.due':return publishDueEpisodes(ctx);
 case 'vod.poll':return pollVodEvents(ctx);
 // Retired jobs are acknowledged so previously queued notifications cannot be sent.
 case 'subscription.send':case 'notification.schedule':return;
 case 'risk.prune':return pruneDeviceRisk(ctx);
 case 'coin.expire':return expireDueCoins(ctx);
 case 'wallet.reconcile':return reconcileWallets(ctx);
 case 'order.credited':{const order=await orderAnalytics(ctx,z.string().parse(payload.orderNo));return appendBusiness(ctx,{...payload,...order},key,'order_credited');}
 case 'order.refunded':await recordRefundOutcome(ctx,z.string().parse(payload.orderId));return appendBusiness(ctx,await refundAnalytics(ctx,z.string().parse(payload.orderId)),key,str(job.type));
 case 'episode.unlocked':case 'identity.merged':case 'merge.assets.applied':case 'merge.engagement.applied':case 'merge.identity.applied':case 'merge.assets.released':case 'episode.refunded':return appendBusiness(ctx,payload,key,str(job.type));
 default:throw new Fault(500,'JOB_HANDLER_MISSING',`未注册任务类型：${str(job.type)}`);
}}
export async function runJobOnce(ctx:Context,owner=randomUUID()){
 ctx=domain(ctx,'job');const job=await claimJob(ctx,owner);if(!job)return false;
 const lease=setInterval(()=>{void exec(ctx.db,"UPDATE job SET locked_until=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE) WHERE id=? AND status='running' AND locked_by=?",[job.id,owner]).catch(error=>process.stderr.write(`job lease error: ${String(error)}\n`));},60000);lease.unref();
 try{await execute(ctx,job);await exec(ctx.db,"UPDATE job SET status='done',locked_by=NULL,locked_until=NULL,last_error=NULL WHERE id=? AND status='running' AND locked_by=?",[job.id,owner]);}
 catch(error){const attempt=num(job.attempts);const recon=error instanceof Fault&&error.code==='PAYMENT_NOT_FINAL';const terminal=error instanceof Fault&&['JOB_HANDLER_MISSING','REFUND_FAILED','PAYMENT_MISMATCH','REFUND_MISMATCH','PREHEAT_PLAN_STALE','PREHEAT_CONTENT_UNAVAILABLE','PREHEAT_URL_NOT_ALLOWED'].includes(error.code);const max=recon?4:8;const retry=!terminal&&attempt<max;const delay=recon?([60,240,1500,5400][attempt]??5400):Math.min(3600,5*2**attempt);
 await exec(ctx.db,"UPDATE job SET status=?,last_error=?,run_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? SECOND),locked_by=NULL,locked_until=NULL WHERE id=? AND status='running' AND locked_by=?",[retry?'pending':'failed',error instanceof Error?`${error.name}: ${error.message}`:'Unknown job error',delay,job.id,owner]);
 process.stderr.write(JSON.stringify({event:'job_failed',jobId:str(job.id),type:job.type,attempt,retry,message:error instanceof Error?error.message:String(error)})+'\n');}
 finally{clearInterval(lease);}return true;
}
export async function scheduleRecurring(ctx:Context,at=new Date()){
 ctx=domain(ctx,'job');const china=new Date(at.getTime()+8*3600000);const day=china.toISOString().slice(0,10);const minute=Math.floor(at.getTime()/60000);
 await enqueue(ctx.db,'order.expire',`order-expire:${minute}`,{});
 await enqueue(ctx.db,'progress.flush',`progress:${minute}`,{});
 await enqueue(ctx.db,'episode.publish.due',`episode-publication:${minute}`,{});
 await enqueue(ctx.db,'vod.poll',`vod:${minute}`,{});
 await enqueue(ctx.db,'risk.prune',`risk-prune:${at.toISOString().slice(0,10)}`,{});
 await enqueue(ctx.db,'promotion.media.prune',`promotion-media-prune:${day}`,{});
 await enqueue(ctx.db,'history.prune',`history-prune:${day}`,{});
 await enqueue(ctx.db,'rank.compute',`rank:${day}`,{day});
 await enqueue(ctx.db,'coin.expire',`expire:${day}`,{});
 if(china.getUTCHours()>=2){await enqueue(ctx.db,'report.repair',`report-repair:${day}`,{});const yesterday=new Date(china.getTime()-86400000).toISOString().slice(0,10);await enqueue(ctx.db,'report.aggregate',`report:${yesterday}`,{day:yesterday});await enqueue(ctx.db,'wallet.reconcile',`wallet-audit:${day}`,{});}
}
export async function consumeAnalytics(ctx:Context,owner:string){
 try{await ctx.redis.xGroupCreate('analytics:ingest','analytics-worker','0',{MKSTREAM:true});}catch(error){if(!(error instanceof Error)||!error.message.includes('BUSYGROUP'))throw error;}
 const reclaimed=await ctx.redis.xAutoClaim('analytics:ingest','analytics-worker',owner,60000,'0-0',{COUNT:100});
 const fresh=await ctx.redis.xReadGroup('analytics-worker',owner,{key:'analytics:ingest',id:'>'},{COUNT:100});
 const messages=[...reclaimed.messages,...(fresh??[]).flatMap(batch=>batch.messages)];
 for(const message of messages){if(!message)continue;const eventId=`stream:${message.id}`;
 try{const payload=JSON.parse(z.string().parse(message.message.payload));const type=z.enum(['analytics.events','analytics.error']).parse(message.message.type);if(type==='analytics.events')await appendEvents(ctx,payload,eventId);else await appendBusiness(ctx,payload,eventId,'client_error');await ctx.redis.xAck('analytics:ingest','analytics-worker',message.id);await ctx.redis.hDel('analytics:retries',message.id);}
 catch(error){const attempts=await ctx.redis.hIncrBy('analytics:retries',message.id,1);if(attempts>=8){await ctx.redis.xAdd('analytics:dead-letter','*',{sourceId:message.id,payload:JSON.stringify(message.message),error:error instanceof Error?error.message:'unknown'});await ctx.redis.xAck('analytics:ingest','analytics-worker',message.id);await ctx.redis.hDel('analytics:retries',message.id);}process.stderr.write(JSON.stringify({event:'analytics_delivery_failed',messageId:message.id,attempts,error:String(error)})+'\n');}}
 return messages.length;
}
export function startWorker(ctx:Context){
 let stopped=false,running=false,lastScheduled=-1;const owner=randomUUID();
 const timer=setInterval(()=>{if(running||stopped)return;running=true;void(async()=>{await consumeAnalytics(ctx,owner);const minute=Math.floor(Date.now()/60000);if(minute!==lastScheduled){await scheduleRecurring(ctx);lastScheduled=minute;}for(let i=0;i<20&&!stopped;i++)if(!await runJobOnce(ctx,owner))break;})().catch(error=>process.stderr.write(`worker error: ${String(error)}\n`)).finally(()=>{running=false;});},250);timer.unref();
 return async()=>{stopped=true;clearInterval(timer);while(running)await new Promise(resolve=>setTimeout(resolve,50));};
}
