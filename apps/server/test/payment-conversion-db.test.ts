import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,rows,object,iso} from '../src/core.js';
import {runJobOnce} from '../src/jobs.js';
import {applyPayment,checkOrder,fulfillOrder} from '../src/modules/assets/index.js';
import {recordConversion,deliverConversion} from '../src/modules/analytics/conversions.js';

test('verified payment conversion is independent from fulfillment',{skip:process.env.STUDIO_DB_TEST!=='true'},async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 const product={id:'1',title:'Coins',kind:'coin',priceFen:100,coinBase:10,coinBonus:2,memberDays:0,firstCharge:false,tag:null};
 const payment=(n:number)=>({orderNo:`paid-${n}`,merchantId:'1',amountFen:100,tradeNo:`trade-${n}`,status:'PAID' as const});
 async function seed(n:number,channel=true,kind='coin'){
  await exec(db,"INSERT INTO person(id,public_id,agent_id,nickname) VALUES(?,?,1,'QA')",[n,n]);
  const snapshot=channel?{version:2,paymentTemplate:{channelId:'8'},visit:{channelId:'8',linkId:'9',clickId:'click-qa'}}:{};
  await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,context,attribution_snapshot,expires_at) VALUES(?,?,?,?,1,1,1,1,?,'{}',100,'android','development',JSON_OBJECT('source','qa'),?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))",[n,`paid-${n}`,`key-${n}`,n,JSON.stringify({...product,kind,memberDays:kind==='member'?7:0}),JSON.stringify(snapshot)]);
 }
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'QA')");
  await seed(10);await seed(11);await seed(12,false);await seed(13,true,'member');await seed(14);
  await t.test('rejects mismatches and unpaid results without recording conversions',async()=>{
   await assert.rejects(()=>applyPayment(ctx,{...payment(11),amountFen:101}));
   await assert.rejects(()=>applyPayment(ctx,{...payment(11),merchantId:'2'}));
   await applyPayment(ctx,{...payment(11),status:'UNPAID'});
   assert.equal((await one(db,'SELECT paid_at FROM commerce_order WHERE id=11'))!.paid_at,null);
   assert.equal((await rows(db,"SELECT id FROM job WHERE type='conversion.payment'")).length,0);
  });
  await t.test('payment fact and conversion task commit together',async()=>{
   await exec(db,"CREATE TRIGGER fail_conversion BEFORE INSERT ON job FOR EACH ROW BEGIN IF NEW.dedupe_key='payment:paid-14' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced outbox failure'; END IF; END");
   await assert.rejects(()=>applyPayment(ctx,payment(14)),/forced outbox failure/);
   assert.equal((await one(db,'SELECT paid_at FROM commerce_order WHERE id=14'))!.paid_at,null);
   assert.equal((await rows(db,'SELECT id FROM coin_lot WHERE person_id=14')).length,0);
   await exec(db,'DROP TRIGGER fail_conversion');await applyPayment(ctx,payment(14));
   assert.equal((await rows(db,"SELECT id FROM job WHERE dedupe_key='payment:paid-14'")).length,1);
  });
  await t.test('fulfillment outbox failure rolls back payment and conversion together',async()=>{
   await seed(16);
   await exec(db,"CREATE TRIGGER fail_fulfillment BEFORE INSERT ON job FOR EACH ROW BEGIN IF NEW.dedupe_key='fulfill:16' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced fulfillment outbox failure'; END IF; END");
   await assert.rejects(()=>applyPayment(ctx,payment(16)),/forced fulfillment outbox failure/);
   assert.equal((await one(db,'SELECT paid_at FROM commerce_order WHERE id=16'))!.paid_at,null);
   assert.equal((await rows(db,"SELECT id FROM job WHERE dedupe_key='payment:paid-16'")).length,0);
   assert.equal((await rows(db,'SELECT id FROM payment_attempt WHERE order_id=16')).length,0);
   await exec(db,'DROP TRIGGER fail_fulfillment');
   assert.equal((await applyPayment(ctx,payment(16))).status,'CREDITED');
  });
  await t.test('fulfillment rollback preserves payment and one durable conversion; retry does not double-credit',async()=>{
   await exec(db,"CREATE TRIGGER fail_bonus BEFORE INSERT ON coin_lot FOR EACH ROW BEGIN IF NEW.person_id=10 AND NEW.kind='bonus' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced bonus failure'; END IF; END");
   assert.equal((await applyPayment(ctx,payment(10))).status,'PAID');
   const paid=(await one(db,'SELECT * FROM commerce_order WHERE id=10'))!;
   assert.equal(paid.status,'PAID');assert.ok(paid.paid_at);assert.equal(paid.credited_at,null);
   assert.equal((await rows(db,'SELECT id FROM coin_lot WHERE person_id=10')).length,0);
   const job=(await one(db,"SELECT * FROM job WHERE dedupe_key='payment:paid-10'"))!;const payload=object(job.payload);
   assert.equal(payload.occurredAt,iso(paid.paid_at));assert.equal(payload.channelId,'8');assert.equal(payload.amountFen,100);
   const conversion=await recordConversion(ctx,'payment',payload);await recordConversion(ctx,'payment',payload);
   assert.equal((await rows(db,"SELECT id FROM conversion_event WHERE event_key='payment:paid-10'")).length,1);
   await deliverConversion(ctx,conversion.id!);assert.equal((await one(db,'SELECT status FROM conversion_event WHERE id=?',[conversion.id]))!.status,'delivered');
   const fulfillment=(await one(db,"SELECT * FROM job WHERE dedupe_key='fulfill:10'"))!;
   assert.ok(fulfillment);
   await exec(db,"UPDATE job SET run_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY)");
   await exec(db,"UPDATE job SET run_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE id=?",[fulfillment.id]);
   await runJobOnce(ctx,'failure-worker');
   const retry=(await one(db,'SELECT status,attempts,last_error FROM job WHERE id=?',[fulfillment.id]))!;
   assert.equal(retry.status,'pending');assert.equal(Number(retry.attempts),1);assert.match(String(retry.last_error),/forced bonus failure/);
   await exec(db,'DROP TRIGGER fail_bonus');
   // Simulate a crashed worker's expired lease. No merchant/provider is configured for this order.
   await exec(db,"UPDATE job SET status='running',locked_by='crashed',locked_until=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE),run_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE id=?",[fulfillment.id]);
   await runJobOnce(ctx,'recovery-worker');
   assert.equal((await one(db,'SELECT status FROM job WHERE id=?',[fulfillment.id]))!.status,'done');

   await Promise.all([applyPayment(ctx,payment(10)),applyPayment(ctx,payment(10))]);
   assert.equal((await one(db,'SELECT status FROM commerce_order WHERE id=10'))!.status,'CREDITED');
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=10'))!.balance),12);
   assert.equal((await rows(db,"SELECT id FROM job WHERE dedupe_key='payment:paid-10'")).length,1);
   assert.equal((await rows(db,'SELECT id FROM payment_attempt WHERE order_id=10')).length,1);
   assert.deepEqual(object((await one(db,"SELECT payload FROM job WHERE dedupe_key='payment:paid-10'"))!.payload),payload);
   await assert.rejects(()=>applyPayment(ctx,{...payment(10),tradeNo:'different'}));
  });
  await t.test('paid checks bypass providers and delayed notifications cannot regrant refunded orders',async()=>{
   await seed(15);
   await exec(db,"UPDATE commerce_order SET status='PAID',paid_at=UTC_TIMESTAMP(),channel_trade_no='trade-15' WHERE id=15");
   assert.equal((await checkOrder(ctx,'paid-15')).status,'CREDITED');
   await exec(db,"UPDATE commerce_order SET status='REFUNDED' WHERE id=15");
   assert.equal((await applyPayment(ctx,payment(15))).status,'REFUNDED');
   assert.equal((await applyPayment(ctx,{...payment(15),status:'UNPAID'})).status,'REFUNDED');
   await fulfillOrder(ctx,'paid-15');
   assert.equal(Number((await one(db,'SELECT balance FROM wallet WHERE person_id=15'))!.balance),12);
  });
  await t.test('unattributed payments need no postback; membership and activation remain supported',async()=>{
   await applyPayment(ctx,payment(12));const payload=object((await one(db,"SELECT payload FROM job WHERE dedupe_key='payment:paid-12'"))!.payload);
   assert.equal((await recordConversion(ctx,'payment',payload)).status,'not_required');
   await Promise.all([applyPayment(ctx,payment(13)),applyPayment(ctx,payment(13))]);
   assert.equal((await rows(db,'SELECT id FROM member_period WHERE order_id=13')).length,1);
   const activation={...payload,eventId:'activation:12:1',channelId:'8',promoLinkId:'9'};delete activation.orderNo;delete activation.amountFen;
   await recordConversion(ctx,'activation',activation);await recordConversion(ctx,'activation',activation);
   assert.equal((await rows(db,"SELECT id FROM conversion_event WHERE type='activation'")).length,1);
  });
 }finally{await cleanup();}
});
