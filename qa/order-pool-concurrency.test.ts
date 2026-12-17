import test from 'node:test';
import mysql from 'mysql2/promise';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {isolatedRbacDatabase} from './rbac-harness.js';
import {merchantCandidates} from '../apps/server/src/modules/identity/index.js';
import {registerAssets} from '../apps/server/src/modules/assets/index.js';
import {exec,one,num,Fault,tx,required,type Site} from '../apps/server/src/core.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
for(const mode of ['shared','isolated'] as const)test(`concurrent order retries do not exhaust ${mode} identity connections`,async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 const url=new URL(ctx.config.MYSQL_URL);
 const sharedPool=mode==='shared'?mysql.createPool({host:url.hostname,port:Number(url.port),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:url.pathname.slice(1),connectionLimit:2,supportBigNumbers:true,bigNumberStrings:true,timezone:'Z'}):null;
 const input=sharedPool?{...ctx,db:sharedPool,domainPools:{},readPools:{}}:ctx;
 const site:Site={id:'1',agentId:'1',domain:'pool-qa.local',appId:'pool-qa',brandName:'QA',logoUrl:'',version:1,config:{requirePhone:false,payChannel:'thirdparty_embed',productIds:['1'],recommendedProductId:null}};
 input.config.DEV_ADAPTERS='true';
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'pool regression')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(1,1,'pool-qa.local','pool-qa','QA','','{}','{}','active')");
  await exec(db,"INSERT INTO person(id,public_id,agent_id,nickname) VALUES(1,9001,1,'QA')");
  await exec(db,"INSERT INTO site_user(id,person_id,site_id,openid) VALUES(1,1,1,'pool-qa')");
  await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base,coin_bonus) VALUES(1,'coins','coin',100,10,0)");
  await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'QA','development','{}')");
  app.setErrorHandler((error:Error,_req:unknown,reply:{code:(status:number)=>{send:(body:unknown)=>unknown}})=>reply.code(error instanceof Fault?error.status:500).send({message:error.message}));
  app.addHook('onRequest',async(req:{site:Site;principal:unknown})=>{req.site=site;req.principal={personId:'1',siteId:'1',openid:'pool-qa'};});
  await registerAssets(app,input);const address=await app.listen({host:'127.0.0.1',port:0});
  const results=await Promise.all(Array.from({length:30},async()=>{const response=await fetch(address+'/api/v1/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:'1',idempotencyKey:'pool-concurrent-retry',platform:'android',context:{source:'pool-regression'}}),signal:AbortSignal.timeout(5000)});assert.equal(response.status,200,await response.clone().text());return response.json();}));
  assert.equal(new Set(results.map(result=>result.orderNo)).size,1);
  assert.equal(num((await one(db,'SELECT COUNT(*) n FROM commerce_order'))?.n),1);
  assert.equal(num((await one(db,'SELECT COUNT(*) n FROM merchant_allocation'))?.n),1);
  await tx(required(ctx.domainPools.identity),async connection=>{
   await one(connection,'SELECT id FROM pay_merchant WHERE id=1');
   await exec(db,"UPDATE pay_merchant SET status='inactive' WHERE id=1");
   const candidates=await merchantCandidates(ctx,'thirdparty_embed',connection);
   assert.equal(candidates[0]?.status,'inactive','selection must see committed merchant changes despite an earlier identity snapshot');
  });
 }finally{await app.close();if(sharedPool)await sharedPool.end();await cleanup();}
});
