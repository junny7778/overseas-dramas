import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows,required,str,num} from '../src/core.js';
import {prepareRefund,requestRefund} from '../src/modules/assets/refunds.js';
import {paymentAdapter} from '../src/platform/payment.js';

const day=86400000;
test('refund periods reconcile to membership totals across success, partial use and failure restoration',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();ctx.config.DEV_ADAPTERS='true';
 const failed:typeof paymentAdapter=(...args)=>({...paymentAdapter(...args),refund:async()=>({refundNo:'failed-provider',status:'failed'})});
 let seq=100;
 const append=async(pid:number,kind:'order'|'grant',days:number)=>{const id=++seq;const current=await one(db,'SELECT expires_at FROM member_entitlement WHERE person_id=?',[pid]);const clock=required(await one(db,'SELECT UTC_TIMESTAMP(3) now'));const start=new Date(Math.max(new Date(str(clock.now)).getTime(),current?new Date(str(current.expires_at)).getTime():0)),end=new Date(start.getTime()+days*day);
 if(kind==='order'){
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(?,?,?,?,1,1,1,1,?,'{\"provider\":\"development\",\"config\":{}}',100,'android','development','CREDITED','{\"source\":\"test\"}',UTC_TIMESTAMP())",[id,'period-'+id,'period-'+id,pid,JSON.stringify({coinBase:0,coinBonus:0,memberDays:days})]);
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at) VALUES(?,?,?,?,?,?)',[id,pid,id,days,start,end]);
 }else await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) VALUES(?,?,?,1,1,'member_grant',?,'test',1,2,?,?)",[id,id,pid,days,start,end]);
 await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(?,?) ON DUPLICATE KEY UPDATE expires_at=VALUES(expires_at)',[pid,end]);return String(id);
 };
 const check=async(pid:number,expectedDays:number)=>{const clock=required(await one(db,'SELECT UTC_TIMESTAMP(3) now'));const now=new Date(str(clock.now)).getTime();const total=Math.max(0,new Date(str(required(await one(db,'SELECT expires_at FROM member_entitlement WHERE person_id=?',[pid])).expires_at)).getTime()-now);assert.ok(Math.abs(total-expectedDays*day)<2000,`member total ${total/day} != ${expectedDays}`);
 const periods=await rows(db,"SELECT starts_at,ends_at FROM member_period WHERE person_id=? AND refunded=0 UNION ALL SELECT starts_at,ends_at FROM asset_compensation WHERE person_id=? AND kind='member_grant' ORDER BY starts_at,ends_at",[pid,pid]);let sum=0,previousEnd=now;
 for(const p of periods){const start=Math.max(now,new Date(str(p.starts_at)).getTime()),end=new Date(str(p.ends_at)).getTime();if(end<=start)continue;assert.ok(start>=previousEnd,`overlapping period ${start} < ${previousEnd}`);sum+=end-start;previousEnd=end;}
 assert.ok(Math.abs(sum-total)<10,`period sum ${sum/day} != total ${total/day}`);
 };
 try{
 for(const pid of [1,2,3,4,5])await exec(db,'INSERT INTO wallet(person_id) VALUES(?)',[pid]);
 for(const [pid,reverse] of [[1,false],[2,true]] as const){const first=await append(pid,'order',30);await append(pid,'grant',10);const second=await append(pid,'order',20);const ids=reverse?[second,first]:[first,second];let remaining=60;for(const oid of ids){const refund=String(++seq);remaining-=oid===first?30:20;await requestRefund(ctx,oid,refund,'test');await requestRefund(ctx,oid,refund,'test');await check(pid,remaining);}const grant=required(await one(db,"SELECT starts_at,ends_at FROM asset_compensation WHERE person_id=?",[pid]));assert.ok(Math.abs(new Date(str(grant.ends_at)).getTime()-new Date(str(grant.starts_at)).getTime()-10*day)<1000);}
 const partial=await append(3,'order',30);await append(3,'grant',10);for(const table of ['member_period','asset_compensation'])await exec(db,`UPDATE ${table} SET starts_at=DATE_SUB(starts_at,INTERVAL 20 DAY),ends_at=DATE_SUB(ends_at,INTERVAL 20 DAY) WHERE person_id=3`);await exec(db,'UPDATE member_entitlement SET expires_at=DATE_SUB(expires_at,INTERVAL 20 DAY) WHERE person_id=3');await requestRefund(ctx,partial,String(++seq),'partially used');await check(3,0);
 for(const pid of [4,5]){const order=await append(pid,'order',30);await append(pid,'grant',10);await append(pid,'order',20);const rid=String(++seq);await prepareRefund(ctx,order,rid,'pending');await check(pid,30);await append(pid,'order',5);await append(pid,'grant',2);await check(pid,37);if(pid===5){for(const table of ['member_period','asset_compensation'])await exec(db,`UPDATE ${table} SET starts_at=DATE_SUB(starts_at,INTERVAL 2 DAY),ends_at=DATE_SUB(ends_at,INTERVAL 2 DAY) WHERE person_id=?`,[pid]);await exec(db,'UPDATE member_entitlement SET expires_at=DATE_SUB(expires_at,INTERVAL 2 DAY) WHERE person_id=?',[pid]);}
 await requestRefund(ctx,order,rid,'failure',failed);await requestRefund(ctx,order,rid,'failure',failed);await check(pid,pid===4?67:65);assert.equal(num(required(await one(db,'SELECT refunded FROM member_period WHERE order_id=?',[order])).refunded),0);
 }
 }finally{await cleanup();}
});
