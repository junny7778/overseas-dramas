import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from './rbac-harness.js';
import {exec,one,required,str,num} from '../apps/server/src/core.js';
import {requestRefund} from '../apps/server/src/modules/assets/refunds.js';
import {paymentAdapter} from '../apps/server/src/platform/payment.js';
test('in-flight legacy refund failure restores all deducted days into valid periods after elapsed time',async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();ctx.config.DEV_ADAPTERS='true';
 const failed:typeof paymentAdapter=(...args)=>({...paymentAdapter(...args),refund:async()=>({refundNo:'legacy-failed',status:'failed'})});
 try{
 const clock=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime();const day=86400000;
 await exec(db,'INSERT INTO wallet(person_id) VALUES(1)');
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(1,'legacy-one','legacy-one',1,1,1,1,1,?,'{\"provider\":\"development\",\"config\":{}}',100,'android','development','REFUNDING','{\"source\":\"qa\"}',UTC_TIMESTAMP())",[JSON.stringify({coinBase:0,coinBonus:0,memberDays:30})]);
 await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(1,?)',[new Date(clock-2*day)]);
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at,refunded) VALUES(1,1,1,30,?,?,1)',[new Date(clock-2*day),new Date(clock+28*day)]);
 await exec(db,"INSERT INTO refund(id,order_id,status,reason,created_at) VALUES(1,1,'pending','legacy pending',?)",[new Date(clock-2*day)]);
 const snapshot={periods:[{id:'1',starts_at:new Date(clock-2*day).toISOString(),ends_at:new Date(clock+28*day).toISOString(),refunded:0}],compensations:[]};
 await exec(db,'INSERT INTO refund_entitlement_adjustment(id,order_id,coin_amount,member_millis,period_snapshot) VALUES(1,1,0,?,?)',[30*day,JSON.stringify(snapshot)]);
 assert.equal((await requestRefund(ctx,'1','1','legacy failed',failed)).status,'failed');
 const total=required(await one(db,'SELECT TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(3),expires_at)/1000 millis FROM member_entitlement WHERE person_id=1'));
 const sum=required(await one(db,'SELECT SUM(GREATEST(0,TIMESTAMPDIFF(MICROSECOND,GREATEST(starts_at,UTC_TIMESTAMP(3)),ends_at)))/1000 millis FROM member_period WHERE person_id=1 AND refunded=0'));
 console.log('LEGACY_RESTORE',{totalDays:num(total.millis)/day,periodDays:num(sum.millis)/day});
 assert.ok(Math.abs(num(total.millis)-num(sum.millis))<100,'legacy refund total and periods must agree after failure');
 }finally{await cleanup();}
});
