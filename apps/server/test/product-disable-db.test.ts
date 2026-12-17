import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {bindPublicServices} from '../src/app.js';
import {authenticate,registerIdentity} from '../src/modules/identity/index.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {registerAssets} from '../src/modules/assets/index.js';
import {exec,one,hash,Fault,type Site} from '../src/core.js';

test('disabling a published product hides it globally but retains site selections and existing orders',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);const app=Fastify();
 const config={requirePhone:false,productIds:['101','102'],recommendedProductId:'101',payChannel:'thirdparty_embed'};
 const site:Site={id:'1',agentId:'1',domain:'one.local',appId:'wx-development-one',brandName:'One',logoUrl:'',version:1,config};
 app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:500).send({code:e instanceof Fault?e.code:e.name,message:e.message}));
 app.addHook('onRequest',async req=>{if(req.url.startsWith('/api/')){const sid=req.headers.host==='two.local'?'2':'1';req.site={...site,id:sid,appId:'wx-development-'+sid};req.principal=await authenticate(ctx,req);}});
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Test')");
  for(const id of ['1','2'])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status,published_version) VALUES(?,1,?,?,?,'',?,?,'active',1)",[id,id+'.local','wx-development-'+id,'Site '+id,JSON.stringify(config),JSON.stringify(config)]);
  for(const id of ['101','102'])await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base,status) VALUES(?,?,'coin',100,10,'active')",[id,id]);
  await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'Development','development','{\"notifySecret\":\"test-only\"}')");
  await exec(db,"UPDATE pay_merchant SET daily_limit_fen=10000000 WHERE provider='development'");
  await seedRbacAccount(db,{id:'1',username:'qa-product',permissions:['product.read','product.write'],allSites:true});
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('qa-product')]);
  await registerIdentity(app,ctx);await registerAssets(app,ctx);await registerAdmin(app,ctx);
  const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{code:'dev:product-disable'}});assert.equal(login.statusCode,200,login.body);
  const headers={authorization:'Bearer '+login.json().token};
  const loginTwo=await app.inject({method:'POST',url:'/api/v1/auth/login',headers:{host:'two.local'},payload:{code:'dev:product-disable-two'}});assert.equal(loginTwo.statusCode,200,loginTwo.body);
  const catalog=async(host='one.local')=>{const r=await app.inject({url:'/api/v1/products',headers:{authorization:host==='two.local'?'Bearer '+loginTwo.json().token:headers.authorization,host}});assert.equal(r.statusCode,200,r.body);return r.json();};
  assert.deepEqual((await catalog()).items.map((p:{id:string})=>p.id),['101','102']);
  const payload={productId:'101',idempotencyKey:'before-disable',platform:'android',context:{source:'product-disable-test'}};
  const order=await app.inject({method:'POST',url:'/api/v1/orders',headers,payload});assert.equal(order.statusCode,200,order.body);
  const before=await one(db,'SELECT config,published_config,published_version FROM site WHERE id=1');
  const disabled=await app.inject({method:'DELETE',url:'/admin/v1/resources/products/101',headers:{authorization:'Bearer qa-product'}});assert.equal(disabled.statusCode,200,disabled.body);
  assert.equal((await one(db,'SELECT status FROM product WHERE id=101'))?.status,'inactive');
  assert.deepEqual(await one(db,'SELECT config,published_config,published_version FROM site WHERE id=1'),before);
  for(const host of ['one.local','two.local']){const result=await catalog(host);assert.deepEqual(result.items.map((p:{id:string})=>p.id),['102']);assert.equal(result.pages.all.defaultProductId,'102');}
  const blocked=await app.inject({method:'POST',url:'/api/v1/orders',headers,payload:{...payload,idempotencyKey:'after-disable'}});assert.notEqual(blocked.statusCode,200);assert.equal(blocked.json().code,'NOT_FOUND');
  const retry=await app.inject({method:'POST',url:'/api/v1/orders',headers,payload});assert.equal(retry.statusCode,200,retry.body);assert.equal(retry.json().orderNo,order.json().orderNo);
  const enabled=await app.inject({method:'PATCH',url:'/admin/v1/resources/products/101',headers:{authorization:'Bearer qa-product'},payload:{version:2,status:'active'}});assert.equal(enabled.statusCode,200,enabled.body);
  assert.deepEqual((await catalog()).items.map((p:{id:string})=>p.id),['101','102']);
 }finally{await app.close();await cleanup();}
});
