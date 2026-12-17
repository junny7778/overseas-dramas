import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows,required,num} from '../src/core.js';
import {prepareRefund,requestRefund,refundPreview} from '../src/modules/assets/refunds.js';
import {expire} from '../src/modules/assets/wallet.js';
import type {paymentAdapter} from '../src/platform/payment.js';
test('refund approval, uncertain results, failure restoration and retry through MySQL',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 const adapter=(status:'success'|'processing'|'failed'|'error'):typeof paymentAdapter=>()=>({refund:async()=>{if(status==='error')throw Error('network');return {refundNo:'provider',status};}} as ReturnType<typeof paymentAdapter>);
 try{
 for(const [n,balance,days]of [[1,200,50],[2,80,10],[3,0,0]]){
 await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,?)',[n,balance]);
 await exec(db,"INSERT INTO coin_lot(id,person_id,kind,amount,remaining,source_type,source_id,site_id,agent_id) VALUES(?,?,'paid',?,?,'order',?,1,1)",[n,n,balance,balance,100+n]);
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(?,?,?, ?,1,1,1,1,?,'{}',100,'web','thirdparty','CREDITED','{}',UTC_TIMESTAMP())",[n,'O'+n,'K'+n,n,JSON.stringify({coinBase:100,coinBonus:20,memberDays:30})]);
 await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? DAY))',[n,days]);
 const preview=await refundPreview(ctx,required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[n])));assert.equal(preview.coinToDeduct,Math.min(balance,120));assert.equal(preview.used,'unknown');
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at) VALUES(?,?,?,30,DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 5 DAY),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? DAY))',[n,n,n,days]);
 await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) SELECT ?,?,person_id,1,1,'member_grant',1,'test',1,1,expires_at,expires_at FROM member_entitlement WHERE person_id=?",[n,n,n]);
 const originalCompensation=required(await one(db,'SELECT * FROM asset_compensation WHERE id=?',[n]));
 const originalPeriod=required(await one(db,'SELECT * FROM member_period WHERE id=?',[n]));
 if(n>1)await assert.rejects(prepareRefund(ctx,String(n),'11','wrong order'),/退款请求与订单不匹配/);
 const rid=String(n+10);await prepareRefund(ctx,String(n),rid,'test');await prepareRefund(ctx,String(n),rid,'test');
 assert.equal(num(required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[n])).balance),Math.max(0,balance-120));
 assert.equal(num(required(await one(db,'SELECT debt FROM wallet WHERE person_id=?',[n])).debt),0);
 for(const state of ['processing','error'] as const)await assert.rejects(requestRefund(ctx,String(n),rid,'test',adapter(state)));
 assert.equal(num(required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[n])).balance),Math.max(0,balance-120));
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at) SELECT ?,person_id,?,5,expires_at,DATE_ADD(expires_at,INTERVAL 5 DAY) FROM member_entitlement WHERE person_id=?',[n+100,n+100,n]);
 await exec(db,'UPDATE member_entitlement SET expires_at=DATE_ADD(expires_at,INTERVAL 5 DAY) WHERE person_id=?',[n]);
 await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) SELECT ?,?,person_id,1,1,'member_grant',1,'later',1,1,expires_at,DATE_ADD(expires_at,INTERVAL 1 DAY) FROM member_entitlement WHERE person_id=?",[n+100,n+100,n]);
 await exec(db,'UPDATE member_entitlement SET expires_at=DATE_ADD(expires_at,INTERVAL 1 DAY) WHERE person_id=?',[n]);
 const laterCompensation=required(await one(db,'SELECT * FROM asset_compensation WHERE id=?',[n+100]));
 const purchase=required(await one(db,'SELECT * FROM member_period WHERE id=?',[n+100]));
 if(n===2)await exec(db,'UPDATE coin_lot SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY) WHERE person_id=?',[n]);
 assert.equal((await requestRefund(ctx,String(n),rid,'test',adapter('failed'))).status,'failed');assert.equal((await requestRefund(ctx,String(n),rid,'test',adapter('failed'))).status,'failed');
 await expire(db,String(n),{id:'1',agentId:'1'});assert.equal(num(required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[n])).balance),balance);
 assert.equal(num(required(await one(db,'SELECT SUM(remaining) total FROM coin_lot WHERE person_id=? AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())',[n])).total),balance);
 const layout=await rows(db,'SELECT starts_at,ends_at FROM member_period WHERE person_id=? AND refunded=0 AND ends_at>UTC_TIMESTAMP(3) UNION ALL SELECT starts_at,ends_at FROM asset_compensation WHERE person_id=? AND ends_at>starts_at AND ends_at>UTC_TIMESTAMP(3) ORDER BY starts_at',[n,n]);for(let i=1;i<layout.length;i++)assert.ok(new Date(String(layout[i].starts_at)).getTime()>=new Date(String(layout[i-1].ends_at)).getTime());
 const second=String(n+20);await requestRefund(ctx,String(n),second,'retry',adapter('success'));await requestRefund(ctx,String(n),second,'retry',adapter('success'));
 assert.equal((await one(db,'SELECT status FROM commerce_order WHERE id=?',[n]))?.status,'REFUNDED');
 assert.equal(num(required(await one(db,'SELECT SUM(remaining) total FROM coin_lot WHERE person_id=?',[n])).total),Math.max(0,balance-120));
 assert.equal(num(required(await one(db,'SELECT SUM(delta) total FROM coin_ledger WHERE person_id=?',[n])).total),0-Math.min(balance,120));
 const remaining=num(required(await one(db,'SELECT TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),expires_at) seconds FROM member_entitlement WHERE person_id=?',[n])).seconds);assert.ok(remaining<=Math.max(0,days+6-30)*86400+2&&remaining>=Math.max(0,days+6-30)*86400-5);
 }
 }finally{await cleanup();}
});
