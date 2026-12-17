import type {PoolConnection} from 'mysql2/promise';
import {insertWithGeneratedIds} from '../../platform/generated-identifiers.js';
import {type Context,type Sql,type Row,rows,one,exec,num,str,object,required,fail} from '../../core.js';
import {paymentAdapter} from '../../platform/payment.js';
import {domain} from '../../platform/domain-db.js';
import {merchantCandidates} from '../identity/index.js';

export function merchantDay(at:Date){return new Date(at.getTime()+8*3600000).toISOString().slice(0,10);}
export function merchantDayBounds(day:string){const start=new Date(`${day}T00:00:00+08:00`);return {start,end:new Date(start.getTime()+86400000)};}
export function merchantIssue(ctx:Context,merchant:Row):string|null{
 if(merchant.status!=='active')return '商户已停用';
 if(merchant.daily_limit_fen!=null&&num(merchant.daily_limit_fen)<=0)return '每日收款上限必须大于 0';
 if(merchant.provider==='development')return ctx.config.NODE_ENV!=='production'&&ctx.config.DEV_ADAPTERS==='true'?null:'支付服务尚未接入';
 if(!str(merchant.merchant_no))return '请补充商户号';
 if(merchant.provider==='thirdparty_embed')return '支付服务尚未接入，请联系支付接入负责人';
 const config=object(merchant.config);
 if(merchant.provider==='wxpay_miniapp'){try{paymentAdapter(ctx,{...merchant,config});return null;}catch{return '支付服务配置不完整，请联系支付接入负责人';}}
 return '支付服务配置不完整，请联系支付接入负责人';
}
export async function merchantTotals(db:Sql,merchantId:string,day:string,lock=false){
 const {start,end}=merchantDayBounds(day);
 const orders=await rows(db,`SELECT id,amount_fen,status,paid_at FROM commerce_order WHERE merchant_id=? AND created_at>=? AND created_at<?${lock?' FOR UPDATE':''}`,[merchantId,start,end]);
 let paidFen=0,reservedFen=0,refundedFen=0;
 for(const order of orders){const amount=num(order.amount_fen);if(order.paid_at||['PAID','CREDITED','CREDIT_FAILED','REFUNDING','REFUNDED'].includes(str(order.status)))paidFen+=amount;else if(['CREATED','PAYING'].includes(str(order.status)))reservedFen+=amount;if(order.status==='REFUNDED')refundedFen+=amount;}
 return {paidFen,reservedFen,refundedFen};
}
export async function selectMerchant(ctx:Context,db:Sql,args:{channel:string;amountFen:number;orderId:string;createdAt:Date;identityConnection:PoolConnection}){
 await exec(db,"INSERT IGNORE INTO merchant_rotation(channel) VALUES('global')");
 await one(db,"SELECT channel FROM merchant_rotation WHERE channel='global' FOR UPDATE");
 await exec(db,'INSERT IGNORE INTO merchant_rotation(channel) VALUES(?)',[args.channel]);
 const cursor=required(await one(db,'SELECT last_merchant_id FROM merchant_rotation WHERE channel=? FOR UPDATE',[args.channel]));
 const candidates=await merchantCandidates(ctx,args.channel,args.identityConnection);
 const last=cursor.last_merchant_id?BigInt(str(cursor.last_merchant_id)):0n;
 const sorted=[...candidates.filter(m=>BigInt(str(m.id))>last),...candidates.filter(m=>BigInt(str(m.id))<=last)];
 const day=merchantDay(args.createdAt),excluded:Array<{merchantId:string;reason:string}>=[];
 for(const merchant of sorted){
  let reason=merchantIssue(ctx,merchant);
  if(!reason&&merchant.daily_limit_fen!=null){const totals=await merchantTotals(db,str(merchant.id),day,true);if(totals.paidFen+totals.reservedFen+args.amountFen>num(merchant.daily_limit_fen))reason='今日剩余额度不足';}
  if(reason){excluded.push({merchantId:str(merchant.id),reason});continue;}
  await exec(db,'UPDATE merchant_rotation SET last_merchant_id=? WHERE channel=?',[merchant.id,args.channel]);
  await insertWithGeneratedIds(db,'INSERT INTO merchant_allocation(order_id,merchant_id,day,amount_fen,decision) VALUES(?,?,?,?,?)',[args.orderId,merchant.id,day,args.amountFen,JSON.stringify({reason:'round_robin',excluded})],['PRIMARY']);
  return {id:str(merchant.id),provider:str(merchant.provider),config:object(merchant.config)};
 }
 fail(503,'PAYMENT_UNAVAILABLE','暂时无法支付，请稍后再试');
}
export async function merchantSummary(ctx:Context,merchant:Row){const totals=await merchantTotals(domain(ctx,'assets').db,str(merchant.id),merchantDay(new Date()));const remainingFen=merchant.daily_limit_fen===null?null:Math.max(0,num(merchant.daily_limit_fen)-totals.paidFen-totals.reservedFen);return {...totals,remainingFen,issue:merchantIssue(ctx,merchant)??(remainingFen===0?'今日额度已用完':null)};}
