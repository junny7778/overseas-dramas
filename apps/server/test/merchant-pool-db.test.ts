import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {authenticate,registerIdentity} from '../src/modules/identity/index.js';
import {registerAssets,applyPayment,checkOrder} from '../src/modules/assets/index.js';
import {merchantTotals,merchantDay,merchantSummary} from '../src/modules/assets/merchant-pool.js';
import {paymentAdapter} from '../src/platform/payment.js';
import {exec,one,rows,Fault,str,num,type Site} from '../src/core.js';

test('shared merchant pool: real API rotation, concurrent limits, idempotency, stop, late payment and creation-day totals',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 const config={requirePhone:false,productIds:['101'],recommendedProductId:'101',payChannel:'thirdparty_embed'};
 const site:Site={id:'1',agentId:'1',domain:'one.local',appId:'wx-development-one',brandName:'One',logoUrl:'',version:1,config};
 app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:500).send({code:e instanceof Fault?e.code:e.name,message:e.message}));
 app.addHook('onRequest',async req=>{if(req.url.startsWith('/api/')){const sid=req.headers.host==='two.local'?'2':'1';req.site={...site,id:sid,agentId:sid,appId:'wx-development-'+sid};req.principal=await authenticate(ctx,req);}});
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'one'),(2,'two')");
 for(const sid of ['1','2'])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status,published_version) VALUES(?,?,?,?,?,'',?,?,'active',1)",[sid,sid,sid+'.local','wx-development-'+sid,sid,JSON.stringify(config),JSON.stringify(config)]);
 await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base,coin_bonus,status) VALUES(101,'coins','coin',100,10,2,'active')");
 for(const mid of ['1','2'])await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config,daily_limit_fen) VALUES(?,1,?,'development',?,500)",[mid,'M'+mid,JSON.stringify({notifySecret:'x'.repeat(32)})]);
 await registerIdentity(app,ctx);await registerAssets(app,ctx);
 const tokens:string[]=[];
 for(let i=0;i<14;i++){const r=await app.inject({method:'POST',url:'/api/v1/auth/login',headers:{host:i%2?'two.local':'one.local'},payload:{code:'dev:pool-'+i}});assert.equal(r.statusCode,200,r.body);tokens.push(r.json().token);}
 const create=(i:number,key:string)=>app.inject({method:'POST',url:'/api/v1/orders',headers:{host:i%2?'two.local':'one.local',authorization:'Bearer '+tokens[i]},payload:{productId:'101',idempotencyKey:key,platform:'android',context:{source:'pool-test'}}});
 const first=await create(0,'pool-first');assert.equal(first.statusCode,200,first.body);
 const second=await create(1,'pool-second');assert.equal(second.statusCode,200,second.body);
 const firstRow=await one(db,'SELECT * FROM commerce_order WHERE order_no=?',[first.json().orderNo]);const secondRow=await one(db,'SELECT * FROM commerce_order WHERE order_no=?',[second.json().orderNo]);
 assert.equal(str(firstRow?.merchant_id),'1');assert.equal(str(secondRow?.merchant_id),'2');assert.equal(str(secondRow?.agent_id),'2');
 const retry=await create(0,'pool-first');assert.equal(retry.statusCode,200);assert.equal(retry.json().orderNo,first.json().orderNo);
 const all=await Promise.all(Array.from({length:10},(_,n)=>create(n+2,'pool-concurrent-'+n)));
 assert.equal(all.filter(r=>r.statusCode===200).length,8,all.map(r=>r.body).join('\n'));
 assert.equal(all.filter(r=>r.statusCode===503).length,2);
 const totals=await rows(db,'SELECT merchant_id,SUM(amount_fen) amount,COUNT(*) count FROM commerce_order GROUP BY merchant_id');assert.equal(totals.length,2);for(const r of totals){assert.equal(num(r.amount),500);assert.equal(num(r.count),5);}
 assert.equal(num((await one(db,'SELECT COUNT(*) count FROM merchant_allocation'))?.count),10);
 const result={orderNo:first.json().orderNo,merchantId:'1',amountFen:100,tradeNo:'trade-pool-first',status:'PAID' as const};
 await applyPayment(ctx,result);await applyPayment(ctx,result);
 assert.equal(num((await one(db,'SELECT balance FROM wallet WHERE person_id=?',[firstRow?.person_id]))?.balance),12);
 const day=merchantDay(new Date());assert.deepEqual(await merchantTotals(db,'1',day),{paidFen:100,reservedFen:400,refundedFen:0});
 await exec(db,"UPDATE commerce_order SET status='REFUNDED' WHERE order_no=?",[first.json().orderNo]);assert.equal((await merchantTotals(db,'1',day)).paidFen,100);
 await exec(db,"UPDATE pay_merchant SET status='inactive' WHERE id=1");
 // A confirmed close releases only the original merchant's reservation.
 await exec(db,'UPDATE commerce_order SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE order_no=?',[second.json().orderNo]);
 await checkOrder(ctx,second.json().orderNo);
 const next=await create(12,'pool-after-close');assert.equal(next.statusCode,200,next.body);assert.equal(str((await one(db,'SELECT merchant_id FROM commerce_order WHERE order_no=?',[next.json().orderNo]))?.merchant_id),'2');
 // Move an unpaid order into yesterday: late success belongs to its creation date.
 const old=await one(db,"SELECT * FROM commerce_order WHERE merchant_id=1 AND status='PAYING' LIMIT 1");assert.ok(old);
 const yesterday=new Date(Date.now()-86400000);await exec(db,'UPDATE commerce_order SET created_at=? WHERE id=?',[yesterday,old.id]);
 await applyPayment(ctx,{orderNo:str(old.order_no),merchantId:'1',amountFen:100,tradeNo:'late-trade',status:'PAID'});
 assert.equal((await merchantTotals(db,'1',merchantDay(yesterday))).paidFen,100);assert.equal((await merchantTotals(db,'1',day)).paidFen,100);
 // Removing the cap allows repeated new orders beyond the previous daily limit.
 await exec(db,'UPDATE pay_merchant SET daily_limit_fen=NULL WHERE id=2');
 const unlimited=await Promise.all(Array.from({length:8},(_,n)=>create(n,'pool-unlimited-'+n)));
 for(const response of unlimited){assert.equal(response.statusCode,200,response.body);assert.equal(str((await one(db,'SELECT merchant_id FROM commerce_order WHERE order_no=?',[response.json().orderNo]))?.merchant_id),'2');}
 const summary=await merchantSummary(ctx,(await one(db,'SELECT * FROM pay_merchant WHERE id=2'))!);assert.equal(summary.remainingFen,null);assert.equal(summary.issue,null);assert.ok(summary.paidFen+summary.reservedFen>500);
 await exec(db,'UPDATE pay_merchant SET daily_limit_fen=500 WHERE id=2');assert.equal((await create(0,'pool-capped-again')).statusCode,503);
 // Production must not honor a development adapter even if the configuration is forged.
 const unsafe={...ctx,config:{...ctx.config,NODE_ENV:'production' as const,DEV_ADAPTERS:'true' as const}};
 await assert.rejects(paymentAdapter(unsafe,{id:'1',provider:'development',config:{}}).create({order_no:'fake'}));
 }finally{await app.close();await cleanup();}
});
