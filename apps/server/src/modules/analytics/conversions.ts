import {z} from 'zod';
import {withAnalyticsPerson} from './privacy.js';
import {type Context,type Row,tx,one,exec,rows,id,str,object,required,enqueue,Fault} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
export const ConversionSchema=z.object({eventId:z.string().min(1).max(190),personId:z.string().regex(/^\d+$/),siteId:z.string().regex(/^\d+$/),agentId:z.string().regex(/^\d+$/),channelId:z.string().regex(/^\d+$/).nullable(),promoLinkId:z.string().regex(/^\d+$/).nullable(),clickId:z.string().min(1).max(512).nullable().default(null),occurredAt:z.iso.datetime(),orderNo:z.string().optional(),amountFen:z.number().int().positive().optional()}).strict();
export type Conversion=z.infer<typeof ConversionSchema>;
export interface ConversionAdapter{send(event:{id:string;type:'activation'|'payment';payload:Conversion}):Promise<{receipt:string}>}
export async function recordConversion(input:Context,type:'activation'|'payment',raw:unknown){
 const ctx=domain(input,'analytics'),payload=ConversionSchema.parse(raw);
 if(type==='payment'&&(!payload.orderNo||!payload.amountFen))throw new Fault(400,'CONVERSION_PAYMENT_INVALID','付费转化缺少冻结订单号或金额');
 return tx(ctx.db,async db=>{await exec(db,'INSERT INTO analytics_person_guard(person_id) VALUES(?) ON DUPLICATE KEY UPDATE person_id=VALUES(person_id)',[payload.personId]);const guard=await one(db,'SELECT erased FROM analytics_person_guard WHERE person_id=? FOR UPDATE',[payload.personId]);if(guard?.erased)return{id:null,status:'erased'};const eventId=id();await exec(db,'INSERT IGNORE INTO conversion_event(id,event_key,type,person_id,site_id,agent_id,channel_id,promo_link_id,occurred_at,payload,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[eventId,payload.eventId,type,payload.personId,payload.siteId,payload.agentId,payload.channelId,payload.promoLinkId,new Date(payload.occurredAt),JSON.stringify(payload),payload.channelId?'pending':'not_required']);const event=required(await one(db,'SELECT id,status,type,payload FROM conversion_event WHERE event_key=? FOR SHARE',[payload.eventId]));if(event.type!==type||JSON.stringify(ConversionSchema.parse(object(event.payload)))!==JSON.stringify(payload))throw new Fault(409,'CONVERSION_IDEMPOTENCY_CONFLICT','同一转化标识包含不同事件');if(event.status==='pending')await enqueue(db,'conversion.postback',`conversion:${str(event.id)}`,{conversionId:str(event.id)});return{id:str(event.id),status:str(event.status)};});
}
function adapter(ctx:Context):ConversionAdapter{
 if(ctx.config.NODE_ENV!=='production'&&ctx.config.DEV_ADAPTERS==='true')return{async send(event){return{receipt:`development:${event.id}`}}};
 throw new Fault(503,'CONVERSION_VENDOR_NOT_CONFIGURED','投放平台接口及验签协议尚未提供');
}
export async function deliverConversion(input:Context,conversionId:string,suppliedAdapter?:ConversionAdapter){
 const ctx=domain(input,'analytics');const event=required(await one(ctx.db,'SELECT * FROM conversion_event WHERE id=?',[conversionId]));if(['delivered','not_required'].includes(str(event.status)))return;
 let deliveryError:unknown,failed=false;await withAnalyticsPerson(ctx,str(event.person_id),async db=>{
 const claimed=await exec(db,"UPDATE conversion_event SET attempts=attempts+1,status='sending',last_error=NULL,lease_until=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 2 MINUTE) WHERE id=? AND status NOT IN ('delivered','not_required') AND (status<>'sending' OR lease_until<UTC_TIMESTAMP(3))",[conversionId]);if(!claimed)return;
 try{const provider=suppliedAdapter??adapter(ctx);const result=z.object({receipt:z.string().min(1).max(190)}).parse(await provider.send({id:conversionId,type:z.enum(['activation','payment']).parse(event.type),payload:ConversionSchema.parse(object(event.payload))}));await exec(db,"UPDATE conversion_event SET status='delivered',receipt=?,lease_until=NULL,last_error=NULL,delivered_at=UTC_TIMESTAMP(3) WHERE id=?",[result.receipt,conversionId]);}
 catch(error){await exec(db,"UPDATE conversion_event SET status=?,last_error=?,lease_until=NULL WHERE id=? AND status<>'delivered'",[error instanceof Fault&&error.code==='CONVERSION_VENDOR_NOT_CONFIGURED'?'blocked':'retrying',error instanceof Error?error.message:String(error),conversionId ]);deliveryError=error;failed=true;}
 });if(failed)throw deliveryError;
}
export async function conversionEvents(input:Context,siteIds:string[]){const ctx=domain(input,'analytics');if(!siteIds.length)return[];return rows(ctx.db,`SELECT id,event_key,type,site_id,channel_id,status,attempts,receipt,last_error,delivered_at,created_at FROM conversion_event WHERE site_id IN (${siteIds.map(()=>'?').join(',')}) ORDER BY created_at DESC LIMIT 100`,siteIds);}
