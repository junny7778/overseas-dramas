import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {bindPublicServices} from '../apps/server/src/app.js';
import {Fault,exec,hash} from '../apps/server/src/core.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
test('order detail includes refund history only for the authorized order and site',async()=>{
 const {ctx,db,cleanup,name}=await isolatedRbacDatabase();const app=Fastify();bindPublicServices(ctx);ctx.config.DEV_ADAPTERS='true';const paymentKey=`dev:pay:1:${name}`;
 app.setErrorHandler((e:Error & {status?:number},_r:unknown,reply:{code:(n:number)=>{send:(o:unknown)=>unknown}})=>reply.code(e instanceof Fault?e.status:500).send({message:e.message}));
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'测试代理')");
 for(const id of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[id,`order-${id}.local`,`wx-${id}`,`站点${id}`]);
 await seedRbacAccount(db,{id:'100',username:'order-reader',permissions:['order.read','order.check','finance.read'],siteIds:['1']});
 await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=100 AND scope='platform'");
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,100,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('order-test')]);
 await exec(db,"INSERT INTO person(id,public_id,nickname) VALUES(1001,9001,'订单用户')");
 for(const id of [1,2])await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(?,?,?,1001,?,1,1,1,'{\"title\":\"月卡\",\"memberDays\":30}','{}',9900,'ios','wxpay_miniapp','REFUNDED','{}',UTC_TIMESTAMP())",[id,`ORDER-${id}`,`key-${id}`,id]);
 await exec(db,"INSERT INTO refund(id,order_id,status,reason,provider_refund_no,completed_at) VALUES(1,1,'completed','重复购买','WX-REFUND',UTC_TIMESTAMP()),(2,2,'failed','其他站点退款',NULL,NULL)");
 await exec(db,"INSERT INTO approval(id,site_id,kind,target_id,payload,requester_id,status,reason,execution_status) VALUES(1,1,'refund','1','{}',100,'approved','整单退款','completed'),(2,2,'refund','1','{}',100,'pending','其他站点申请','pending'),(3,1,'refund','2','{}',100,'pending','其他订单申请','pending')");
 await registerAdmin(app,ctx);const get=(id:string)=>app.inject({method:'GET',url:`/admin/v1/orders/${id}`,headers:{authorization:'Bearer order-test'}});
 const response=await get('1');assert.equal(response.statusCode,200,response.body);const result=response.json();assert.equal(result.order_no,'ORDER-1');assert.equal(result.person_name,'订单用户');assert.equal(result.refunds.length,1);assert.equal(result.refunds[0].provider_refund_no,'WX-REFUND');assert.match(result.refunds[0].completed_at,/^\d{4}-/);assert.equal(result.refund_applications.length,1);assert.equal(result.refund_applications[0].reason,'整单退款');assert.equal(result.refund_applications[0].execution_status,'completed');assert.equal(result.merchant_snapshot,undefined);
 assert.equal((await get('2')).statusCode,403);
 await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(10,1001,-10,0,'refund_clawback','refund','1',1,1),(11,1001,-10,0,'refund_clawback','refund','2',2,1),(12,1001,-10,0,'refund_clawback','refund','2',1,1)");
 const ledger=async(id:string)=>app.inject({method:'GET',url:`/admin/v1/ledger/${id}`,headers:{authorization:'Bearer order-test'}});
 const ledgerResponse=await ledger('10');assert.equal(ledgerResponse.statusCode,200,ledgerResponse.body);assert.equal(ledgerResponse.json().related_order_id,'1');assert.equal((await ledger('11')).statusCode,404);assert.equal((await ledger('12')).json().related_order_id,undefined);

 await exec(db,'DELETE FROM refund WHERE order_id=1');await exec(db,'DELETE FROM approval WHERE id=1');const empty=(await get('1')).json();assert.deepEqual(empty.refunds,[]);assert.deepEqual(empty.refund_applications,[]);
 const product={id:'1',title:'K币套餐',kind:'coin',priceFen:9900,coinBase:1000,coinBonus:200,memberDays:0,firstCharge:false,tag:null};
 await exec(db,"UPDATE commerce_order SET order_no=?,status='PAYING',product_snapshot=?,merchant_snapshot=?,context=JSON_OBJECT('source','qa'),expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE) WHERE id=1",[name,JSON.stringify(product),JSON.stringify({provider:'development',config:{}})]);
 const check=()=>app.inject({method:'POST',url:'/admin/v1/orders/1/check',headers:{authorization:'Bearer order-test'},payload:{}});
 let checked=await check();assert.equal(checked.statusCode,200,checked.body);assert.equal(checked.json().status,'PAYING');
 await exec(db,"UPDATE commerce_order SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE id=1");checked=await check();assert.equal(checked.statusCode,200,checked.body);assert.equal(checked.json().status,'CLOSED');assert.equal((await check()).json().status,'CLOSED');
 await exec(db,"UPDATE commerce_order SET status='PAYING' WHERE id=1");await exec(db,'INSERT INTO wallet(person_id) VALUES(1001)');
 await ctx.redis.set(paymentKey,JSON.stringify({orderNo:name,merchantId:'1',amountFen:9900,tradeNo:'TRADE-'+name,status:'PAID'}));
 checked=await check();assert.equal(checked.statusCode,200,checked.body);assert.equal(checked.json().status,'CREDITED');assert.equal((await check()).json().status,'CREDITED');
 const updated=(await get('1')).json();assert.equal(updated.channel_trade_no,'TRADE-'+name);assert.equal(updated.person_name,'订单用户');assert.ok(updated.credited_at);
 
 }finally{await app.close();await ctx.redis.del(paymentKey);await cleanup();}
});
