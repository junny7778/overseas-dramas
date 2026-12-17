import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from './rbac-harness.js';
import {exec,one,rows,required,str,num} from '../apps/server/src/core.js';
import {requestRefund} from '../apps/server/src/modules/assets/refunds.js';
import {paymentAdapter} from '../apps/server/src/platform/payment.js';
for(const elapsed of [2,40])test(`legacy failure after ${elapsed} days preserves old remainder and new purchase/grant`,async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();ctx.config.DEV_ADAPTERS='true';
 const failed:typeof paymentAdapter=(...args)=>({...paymentAdapter(...args),refund:async()=>({refundNo:'legacy-mixed-failed',status:'failed'})});
 try{
 const now=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime(),day=86400000,origin=now-elapsed*day;
 const initialEnd=origin+60*day,cutoff=initialEnd-30*day;const currentEnd=Math.max(now,cutoff)+7*day;
 await exec(db,'INSERT INTO wallet(person_id) VALUES(1)');
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(1,'legacy-mix','legacy-mix',1,1,1,1,1,?,'{\"provider\":\"development\",\"config\":{}}',100,'android','development','REFUNDING','{\"source\":\"qa\"}',UTC_TIMESTAMP())",[JSON.stringify({coinBase:0,coinBonus:0,memberDays:30})]);
 await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(1,?)',[new Date(currentEnd)]);
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at,refunded) VALUES(1,1,1,30,?,?,1),(3,1,3,20,?,?,0),(4,1,4,5,?,?,0)',[new Date(origin),new Date(origin+30*day),new Date(cutoff),new Date(cutoff),new Date(currentEnd-7*day),new Date(currentEnd-2*day)]);
 await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) VALUES(2,2,1,1,1,'member_grant',10,'old',1,2,?,?),(5,5,1,1,1,'member_grant',2,'new',1,2,?,?)",[new Date(cutoff),new Date(cutoff),new Date(currentEnd-2*day),new Date(currentEnd)]);
 await exec(db,"INSERT INTO refund(id,order_id,status,reason,created_at) VALUES(1,1,'pending','legacy pending',?)",[new Date(origin)]);
 const snapshot={periods:[{id:'1',starts_at:new Date(origin).toISOString(),ends_at:new Date(origin+30*day).toISOString(),refunded:0},{id:'3',starts_at:new Date(origin+40*day).toISOString(),ends_at:new Date(initialEnd).toISOString(),refunded:0}],compensations:[{id:'2',starts_at:new Date(origin+30*day).toISOString(),ends_at:new Date(origin+40*day).toISOString()}]};
 await exec(db,'INSERT INTO refund_entitlement_adjustment(id,order_id,coin_amount,member_millis,period_snapshot) VALUES(1,1,0,?,?)',[30*day,JSON.stringify(snapshot)]);
 await requestRefund(ctx,'1','1','legacy failed',failed);await requestRefund(ctx,'1','1','legacy failed',failed);
 const total=required(await one(db,'SELECT TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(3),expires_at)/1000 millis FROM member_entitlement WHERE person_id=1'));
 const periods=await rows(db,"SELECT starts_at,ends_at FROM member_period WHERE person_id=1 AND refunded=0 UNION ALL SELECT starts_at,ends_at FROM asset_compensation WHERE person_id=1 ORDER BY starts_at,ends_at");
 let sum=0,previous=now;for(const p of periods){const start=Math.max(now,new Date(str(p.starts_at)).getTime()),end=new Date(str(p.ends_at)).getTime();if(end<=start)continue;assert.ok(start>=previous);sum+=end-start;previous=end;}
 const expected=Math.max(0,30-elapsed)+7+30;
 console.log('LEGACY_MIXED',{elapsed,totalDays:num(total.millis)/day,periodDays:sum/day,expected});
 assert.ok(Math.abs(num(total.millis)-expected*day)<1000);assert.ok(Math.abs(num(total.millis)-sum)<100,'legacy mixed total/period sum mismatch');
 const added=required(await one(db,'SELECT TIMESTAMPDIFF(SECOND,starts_at,ends_at) seconds FROM asset_compensation WHERE id=5'));assert.equal(num(added.seconds),2*86400);
 }finally{await cleanup();}
});
