import {domain} from '../../platform/domain-db.js';
import {type Context,type Row,type Sql,rows,one,exec,tx,id,str,num,object,required,fail,enqueue} from '../../core.js';
import {walletLock,expire} from './wallet.js';
import {paymentAdapter} from '../../platform/payment.js';
export function refundableMemberMillis(expiresAt:number,now:number,days:number){return Math.min(Math.max(0,expiresAt-now),Math.max(0,days)*86400000);}
export async function prepareRefund(ctx:Context,orderId:string,refundId:string,reason:string) {
 ctx=domain(ctx,'assets');await tx(ctx.db,async db=>{
 const initial=required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[orderId]));await walletLock(db,str(initial.person_id));
 const order=required(await one(db,'SELECT * FROM commerce_order WHERE id=? FOR UPDATE',[orderId]));
 const existing=await one(db,'SELECT order_id FROM refund_entitlement_adjustment WHERE id=?',[refundId]);if(existing){if(str(existing.order_id)!==orderId)fail(409,'REFUND_MISMATCH','退款请求与订单不匹配');return;}
 const active=await one(db,'SELECT id FROM refund_entitlement_adjustment WHERE order_id=? AND restored=0',[orderId]);if(active)fail(409,'REFUND_IN_PROGRESS','订单退款处理中');
 if(await one(db,"SELECT id FROM commerce_order WHERE person_id=? AND status='REFUNDING' AND id<>? LIMIT 1",[order.person_id,orderId]))fail(409,'REFUND_IN_PROGRESS','该用户已有退款处理中，请处理完成后再审批');
 if(order.status!=='CREDITED')fail(409,'REFUND_STATUS','订单尚未到账或不能退款');
 await expire(db,str(order.person_id),{id:str(order.site_id),agentId:str(order.agent_id)});
 const periodSnapshot:{periods:Row[];compensations:Row[];memberDeductions?:MemberDeduction[]}={periods:await rows(db,'SELECT id,starts_at,ends_at,refunded FROM member_period WHERE person_id=? FOR UPDATE',[order.person_id]),compensations:await rows(db,"SELECT id,starts_at,ends_at FROM asset_compensation WHERE person_id=? AND kind='member_grant' FOR UPDATE",[order.person_id])};
 const product=object(order.product_snapshot);let remaining=num(product.coinBase)+num(product.coinBonus),deducted=0;
 const lots=await rows(db,'SELECT * FROM coin_lot WHERE person_id=? AND remaining>0 ORDER BY created_at,id FOR UPDATE',[order.person_id]);
 for(const lot of lots){const amount=Math.min(remaining,num(lot.remaining));if(!amount)break;await exec(db,'UPDATE coin_lot SET remaining=remaining-? WHERE id=?',[amount,lot.id]);await exec(db,'INSERT INTO refund_coin_deduction(refund_id,lot_id,amount) VALUES(?,?,?)',[refundId,lot.id,amount]);remaining-=amount;deducted+=amount;}
 const current=await one(db,'SELECT expires_at FROM member_entitlement WHERE person_id=? FOR UPDATE',[order.person_id]);const now=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime();const available=current?Math.max(0,new Date(str(current.expires_at)).getTime()-now):0;const millis=refundableMemberMillis(now+available,now,num(product.memberDays));
 if(millis)await exec(db,'UPDATE member_entitlement SET expires_at=? WHERE person_id=?',[new Date(now+available-millis),order.person_id]);
 periodSnapshot.memberDeductions=await deductMemberPeriods(db,str(order.person_id),orderId,now,millis);
 await exec(db,'UPDATE member_period SET refunded=1 WHERE order_id=?',[orderId]);
 await exec(db,'UPDATE wallet SET balance=balance-?,version=version+1 WHERE person_id=?',[deducted,order.person_id]);
 const wallet=required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[order.person_id]));
 await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,?,?,?,'refund_clawback','refund',?,?,?)",[id(),order.person_id,-deducted,wallet.balance,refundId,order.site_id,order.agent_id]);
 await exec(db,"INSERT INTO refund(id,order_id,status,reason) VALUES(?,?,'pending',?) ON DUPLICATE KEY UPDATE id=VALUES(id),status='pending',reason=VALUES(reason),provider_refund_no=NULL,completed_at=NULL",[refundId,orderId,reason]);
 await exec(db,'INSERT INTO refund_entitlement_adjustment(id,order_id,coin_amount,member_millis,period_snapshot) VALUES(?,?,?,?,?)',[refundId,orderId,deducted,millis,JSON.stringify(periodSnapshot)]);
 await exec(db,"UPDATE commerce_order SET status='REFUNDING' WHERE id=?",[orderId]);
 });
}
export async function requestRefund(ctx:Context,orderId:string,refundId:string,reason:string,adapterFactory:typeof paymentAdapter=paymentAdapter) {
 await prepareRefund(ctx,orderId,refundId,reason);ctx=domain(ctx,'assets');const order=required(await one(ctx.db,'SELECT * FROM commerce_order WHERE id=?',[orderId]));
 const adjustment=required(await one(ctx.db,'SELECT * FROM refund_entitlement_adjustment WHERE id=?',[refundId]));if(num(adjustment.restored))return {status:'failed' as const};if(order.status==='REFUNDED')return {status:'completed' as const};
 refundId=str(adjustment.id);const merchant={id:order.merchant_id,...object(order.merchant_snapshot)};
 const result=await adapterFactory(ctx,merchant).refund(order,refundId);
 if(result.status==='processing')fail(503,'REFUND_PROCESSING','退款处理中，等待确认');
 await tx(ctx.db,async db=>{await walletLock(db,str(order.person_id));const locked=required(await one(db,'SELECT * FROM refund_entitlement_adjustment WHERE id=? FOR UPDATE',[refundId]));if(num(locked.restored))return;
 const latest=required(await one(db,'SELECT status FROM commerce_order WHERE id=? FOR UPDATE',[orderId]));if(latest.status==='REFUNDED')return;
 if(result.status==='failed'){
 if(num(locked.coin_amount)>0)await exec(db,"INSERT INTO coin_lot(id,person_id,kind,amount,remaining,source_type,source_id,site_id,agent_id) VALUES(?,?,'adjust',?,?,'refund_restore',?,?,?)",[id(),order.person_id,locked.coin_amount,locked.coin_amount,refundId,order.site_id,order.agent_id]);
 await exec(db,'UPDATE wallet SET balance=balance+?,version=version+1 WHERE person_id=?',[locked.coin_amount,order.person_id]);
 const wallet=required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[order.person_id]));
 await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,?,?,?,'refund_restore','refund',?,?,?)",[id(),order.person_id,locked.coin_amount,wallet.balance,refundId,order.site_id,order.agent_id]);
 await exec(db,'UPDATE member_entitlement SET expires_at=DATE_ADD(GREATEST(expires_at,UTC_TIMESTAMP(3)),INTERVAL ? MICROSECOND) WHERE person_id=?',[num(locked.member_millis)*1000,order.person_id]);
 const snapshot=object(locked.period_snapshot);
 if(Array.isArray(snapshot.memberDeductions)){
  const clock=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime();
  const periods=await memberPeriods(db,str(order.person_id),clock);
  for(const value of snapshot.memberDeductions){const deduction=object(value);const period=periods.find(p=>p.id===str(deduction.id)&&p.table===deduction.table);if(period){period.duration+=num(deduction.millis);period.changed=true;}}
  for(const value of (Array.isArray(snapshot.periods)?snapshot.periods:[])){const period=object(value);await exec(db,'UPDATE member_period SET refunded=? WHERE id=?',[period.refunded,period.id]);}
  await writeMemberPeriods(db,periods,clock);
 }else{
  await restoreLegacyMemberPeriods(db,str(order.person_id),orderId,refundId,snapshot,num(locked.member_millis));
 }

 await exec(db,'UPDATE refund_entitlement_adjustment SET restored=1 WHERE id=?',[refundId]);await exec(db,"UPDATE refund SET status='failed' WHERE id=?",[refundId]);await exec(db,"UPDATE commerce_order SET status='CREDITED' WHERE id=?",[orderId]);return;
 }
 await exec(db,"UPDATE refund SET status='completed',provider_refund_no=?,completed_at=UTC_TIMESTAMP(3) WHERE id=?",[result.refundNo,refundId]);await exec(db,"UPDATE commerce_order SET status='REFUNDED' WHERE id=?",[orderId]);await enqueue(db,'order.refunded',`refunded:${orderId}`,{orderId});});
 const final=required(await one(ctx.db,'SELECT restored FROM refund_entitlement_adjustment WHERE id=?',[refundId]));return {status:num(final.restored)?'failed' as const:'completed' as const};
}

export async function refundPreview(input:Context,order:Row){
 const ctx=domain(input,'assets');const product=object(order.product_snapshot);
 const wallet=await one(ctx.db,'SELECT COALESCE(SUM(remaining),0) balance FROM coin_lot WHERE person_id=? AND remaining>0 AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3))',[order.person_id]);
 const member=await one(ctx.db,'SELECT expires_at FROM member_entitlement WHERE person_id=?',[order.person_id]);
 const consumed=await one(ctx.db,`SELECT COALESCE(SUM(GREATEST(0,(SELECT COALESCE(SUM(amount),0) FROM coin_consumption WHERE lot_id=l.id)-(SELECT COALESCE(SUM(amount),0) FROM coin_consumption_reversal WHERE lot_id=l.id))),0) amount FROM coin_lot l WHERE person_id=? AND source_type='order' AND source_id=?`,[order.person_id,order.id]);
 const used:boolean|'unknown'=num(product.memberDays)>0?'unknown':num(consumed?.amount)>0;
 return {coinToDeduct:Math.min(num(wallet?.balance),num(product.coinBase)+num(product.coinBonus)),memberDaysToDeduct:refundableMemberMillis(member?new Date(str(member.expires_at)).getTime():0,Date.now(),num(product.memberDays))/86400000,used};
}

type MemberDeduction={id:string;table:'member_period'|'asset_compensation';millis:number};
type MemberPeriod={id:string;table:MemberDeduction['table'];orderId:string|null;start:number;end:number;duration:number;changed:boolean};
async function memberPeriods(db:Sql,personId:string,now:number):Promise<MemberPeriod[]>{
 const purchases=await rows(db,'SELECT id,order_id,starts_at,ends_at,refunded FROM member_period WHERE person_id=? ORDER BY starts_at,id FOR UPDATE',[personId]);
 const grants=await rows(db,"SELECT id,starts_at,ends_at FROM asset_compensation WHERE person_id=? AND kind='member_grant' ORDER BY starts_at,id FOR UPDATE",[personId]);
 const result:MemberPeriod[]=[];
 for(const [table,records] of [['member_period',purchases],['asset_compensation',grants]] as const)for(const row of records){if(row.starts_at==null||row.ends_at==null)continue;const start=new Date(str(row.starts_at)).getTime(),end=new Date(str(row.ends_at)).getTime();result.push({id:str(row.id),table,orderId:row.order_id==null?null:str(row.order_id),start,end,duration:num(row.refunded??0)?0:Math.max(0,end-Math.max(start,now)),changed:false});}
 return result.sort((a,b)=>a.start-b.start||(BigInt(a.id)<BigInt(b.id)?-1:1));
}
async function writeMemberPeriods(db:Sql,periods:MemberPeriod[],now:number){
 let cursor=now;
 for(const period of periods){if(!period.duration&&!period.changed)continue;await exec(db,`UPDATE ${period.table} SET starts_at=?,ends_at=? WHERE id=?`,[new Date(cursor),new Date(cursor+period.duration),period.id]);cursor+=period.duration;}
}
async function deductMemberPeriods(db:Sql,personId:string,orderId:string,now:number,millis:number){
 if(!millis)return [];
 const periods=await memberPeriods(db,personId,now),deductions:MemberDeduction[]=[];let remaining=millis;
 for(const period of [...periods.filter(p=>p.orderId===orderId),...periods.filter(p=>p.orderId!==orderId)]){const removed=Math.min(remaining,period.duration);if(!removed)continue;period.duration-=removed;period.changed=true;remaining-=removed;deductions.push({id:period.id,table:period.table,millis:removed});}
 await writeMemberPeriods(db,periods,now);return deductions;
}

async function restoreLegacyMemberPeriods(db:Sql,personId:string,orderId:string,refundId:string,snapshot:Row,millis:number){
 const now=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime();
 const current=await memberPeriods(db,personId,now),originals:MemberPeriod[]=[];
 for(const [table,values] of [['member_period',snapshot.periods],['asset_compensation',snapshot.compensations]] as const){
  for(const value of (Array.isArray(values)?values:[])){const saved=object(value);const existing=current.find(p=>p.table===table&&p.id===str(saved.id));if(!existing||saved.starts_at==null||saved.ends_at==null||num(saved.refunded??0))continue;
   originals.push({...existing,start:new Date(str(saved.starts_at)).getTime(),end:new Date(str(saved.ends_at)).getTime(),duration:0,changed:true});
  }
 }
 originals.sort((a,b)=>a.start-b.start||(BigInt(a.id)<BigInt(b.id)?-1:1));
 const refund=await one(db,'SELECT created_at FROM refund WHERE id=?',[refundId]);
 // Legacy snapshots contain absolute periods, not deductions. Rebuild the retained
 // timeline first; elapsed time consumes only that timeline, never withheld days.
 const cutoff=originals.length?Math.max(...originals.map(p=>p.end))-millis:now;
 const preparedAt=Math.min(refund?.created_at?new Date(str(refund.created_at)).getTime():now,cutoff);
 for(const period of originals)period.duration=Math.max(0,period.end-Math.max(period.start,preparedAt));
 const removed=new Map<MemberPeriod,number>();let remaining=millis;
 for(const period of [...originals.filter(p=>p.orderId===orderId),...originals.filter(p=>p.orderId!==orderId)]){const amount=Math.min(remaining,period.duration);period.duration-=amount;remaining-=amount;removed.set(period,amount);}
 let cursor=preparedAt;
 for(const period of originals){const end=cursor+period.duration;period.duration=Math.max(0,end-Math.max(cursor,now))+(removed.get(period)??0);cursor=end;}
 for(const value of (Array.isArray(snapshot.periods)?snapshot.periods:[])){const saved=object(value);await exec(db,'UPDATE member_period SET refunded=? WHERE id=?',[saved.refunded,saved.id]);}
 const later=current.filter(p=>!originals.some(original=>original.table===p.table&&original.id===p.id));
 await writeMemberPeriods(db,[...originals,...later],now);
}
