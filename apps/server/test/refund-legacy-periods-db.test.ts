import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows,required,str,num} from '../src/core.js';
import {requestRefund} from '../src/modules/assets/refunds.js';
import {paymentAdapter} from '../src/platform/payment.js';
const day=86400000;
test('legacy refund snapshots retain elapsed non-deducted membership and new periods on failed refund',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();ctx.config.DEV_ADAPTERS='true';
 const failed:typeof paymentAdapter=(...args)=>({...paymentAdapter(...args),refund:async()=>({refundNo:'failed-provider',status:'failed'})});
 try{
 for(const [pid,originalDays,usedDays,newDays] of [[1,30,0,0],[2,60,0,0],[3,60,0,7],[4,40,20,7]]){
 const now=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime(),at=now-2*day;
 const deducted=Math.min(30,originalDays-usedDays)*day,cutoff=at+(originalDays-usedDays)*day-deducted;
 await exec(db,'INSERT INTO wallet(person_id) VALUES(?)',[pid]);
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(?,?,?,?,1,1,1,1,?,'{\"provider\":\"development\",\"config\":{}}',100,'android','development','REFUNDING','{\"source\":\"qa\"}',UTC_TIMESTAMP())",[pid,'legacy-'+pid,'legacy-'+pid,pid,JSON.stringify({coinBase:0,coinBonus:0,memberDays:30})]);
 const first={id:String(pid),starts_at:new Date(at-usedDays*day).toISOString(),ends_at:new Date(at+(30-usedDays)*day).toISOString(),refunded:0};
 await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at,refunded) VALUES(?,?,?,30,?,?,1)',[pid,pid,pid,new Date(first.starts_at),new Date(first.ends_at)]);
 const snapshots:{periods:unknown[];compensations:unknown[]}={periods:[first],compensations:[]};
 if(originalDays>30){const grant={id:String(pid+10),starts_at:first.ends_at,ends_at:new Date(at+(40-usedDays)*day).toISOString()};snapshots.compensations.push(grant);await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) VALUES(?,?,?,1,1,'member_grant',10,'old',1,2,?,?)",[pid+10,pid+10,pid,new Date(Math.min(new Date(grant.starts_at).getTime(),cutoff)),new Date(Math.min(new Date(grant.ends_at).getTime(),cutoff))]);}
 if(originalDays===60){const other={id:String(pid+20),starts_at:new Date(at+(40-usedDays)*day).toISOString(),ends_at:new Date(at+(60-usedDays)*day).toISOString(),refunded:0};snapshots.periods.push(other);await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at) VALUES(?,?,?,20,?,?)',[pid+20,pid,pid+20,new Date(Math.min(new Date(other.starts_at).getTime(),cutoff)),new Date(Math.min(new Date(other.ends_at).getTime(),cutoff))]);}
 if(newDays){await exec(db,'INSERT INTO member_period(id,person_id,order_id,days,starts_at,ends_at) VALUES(?,?,?,5,?,?)',[pid+30,pid,pid+30,new Date(cutoff),new Date(cutoff+5*day)]);await exec(db,"INSERT INTO asset_compensation(id,approval_id,person_id,site_id,agent_id,kind,quantity,reason,requester_id,decider_id,starts_at,ends_at) VALUES(?,?,?,1,1,'member_grant',2,'new',1,2,?,?)",[pid+40,pid+40,pid,new Date(cutoff+5*day),new Date(cutoff+7*day)]);}
 await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(?,?)',[pid,new Date(cutoff+newDays*day)]);
 await exec(db,"INSERT INTO refund(id,order_id,status,reason,created_at) VALUES(?,?,'pending','legacy pending',?)",[pid,pid,new Date(at)]);
 await exec(db,'INSERT INTO refund_entitlement_adjustment(id,order_id,coin_amount,member_millis,period_snapshot) VALUES(?,?,0,?,?)',[pid,pid,deducted,JSON.stringify(snapshots)]);
 const expected=Math.max(0,(cutoff+newDays*day-now)/day)+deducted/day;
 await requestRefund(ctx,String(pid),String(pid),'failed',failed);await requestRefund(ctx,String(pid),String(pid),'failed',failed);
 const clock=new Date(str(required(await one(db,'SELECT UTC_TIMESTAMP(3) now')).now)).getTime();const total=Math.max(0,new Date(str(required(await one(db,'SELECT expires_at FROM member_entitlement WHERE person_id=?',[pid])).expires_at)).getTime()-clock);
 const layout=await rows(db,"SELECT starts_at,ends_at FROM member_period WHERE person_id=? AND refunded=0 UNION ALL SELECT starts_at,ends_at FROM asset_compensation WHERE person_id=? ORDER BY starts_at",[pid,pid]);let sum=0,previous=clock;
 for(const period of layout){const start=Math.max(clock,new Date(str(period.starts_at)).getTime()),end=new Date(str(period.ends_at)).getTime();if(end<=start)continue;assert.ok(start>=previous);sum+=end-start;previous=end;}
 assert.ok(Math.abs(total-expected*day)<1000,`case ${pid}: total ${total/day} expected ${expected}`);assert.ok(Math.abs(sum-total)<100,`case ${pid}: sum ${sum/day} total ${total/day}`);assert.equal(num(required(await one(db,'SELECT restored FROM refund_entitlement_adjustment WHERE id=?',[pid])).restored),1);
 }
 }finally{await cleanup();}
});
