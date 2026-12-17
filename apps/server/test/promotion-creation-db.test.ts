import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,hash,Fault} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';

test('promotion creation fails without publishing, retries once, and replays successful requests',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase(),app=Fastify(),originalFetch=globalThis.fetch;
 const appid='wx-create-'+randomUUID(),secretKey='WECHAT_APP_SECRET_'+appid;
 let calls=0,failWechat=false;
 app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:400).send({code:e instanceof Fault?e.code:'ERROR',message:e.message}));
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Test')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(1,1,'creation.local',?,'Test','','{}','{}','active')",[appid]);
  await exec(db,"INSERT INTO channel(id,site_id,name,status) VALUES(2,1,'Test','active')");
  await seedRbacAccount(db,{id:'1',username:'creator',permissions:['promotion.write','promotion.read'],siteIds:['1']});
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('creator')]);
  await registerAdmin(app,ctx);
  const payload={site_id:'1',channel_id:'2',name:'Test',type:'miniapp',status:'active',expires_at:null,idempotencyKey:randomUUID()};
  const create=(body=payload)=>app.inject({method:'POST',url:'/admin/v1/resources/promo-links',headers:{authorization:'Bearer creator'},payload:body});
  const first=await create();assert.equal(first.statusCode,503,first.body);
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promo_link'))!.n),0);
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM published_promo_link'))!.n),0);
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promotion_creation_request'))!.n),1);
  const list=await app.inject({url:'/admin/v1/resources/promo-links',headers:{authorization:'Bearer creator'}});assert.equal(list.statusCode,200,list.body);assert.equal(list.json().items.length,0);
  process.env[secretKey]='test-only';
  globalThis.fetch=async(url,options)=>{
   const target=String(url);if(target.includes('/cgi-bin/stable_token'))return new Response(JSON.stringify({access_token:'test-token',expires_in:7200}));
   if(target.includes('/wxa/generate_urllink')){calls++;return new Response(JSON.stringify(failWechat?{errcode:40013,errmsg:'invalid appid'}:{url_link:'https://wxaurl.cn/test-created'}));}
   throw new Error('Unexpected external request: '+new URL(target).pathname);
  };
  failWechat=true;const failed=await create();assert.equal(failed.statusCode,502,failed.body);assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promo_link'))!.n),0);
  failWechat=false;
  const results=await Promise.all([create(),create()]);for(const r of results)assert.equal(r.statusCode,200,r.body);
  assert.equal(results[0]!.json().id,results[1]!.json().id);assert.equal(calls,2);
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promo_link'))!.n),1);
  assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promotion_creation_request'))!.n),1);
  const replay=await create();assert.equal(replay.statusCode,200,replay.body);assert.equal(calls,2);
  assert.equal((await create({...payload,name:'Changed'})).statusCode,409);
  const face={title:'Page',backgroundType:'image',backgroundUrl:'https://example.com/a.png',posterUrl:'',buttonText:'Go',targetType:'url',targetUrl:'https://example.com',dramaId:null};
  const web=await create({...payload,type:'h5',idempotencyKey:randomUUID(),h5_config:{A:face,B:face}} as typeof payload);assert.equal(web.statusCode,200,web.body);assert.equal(calls,2);
  const miniFace={...face,targetType:'miniapp',targetUrl:null};failWechat=true;
  const h5Failed=await create({...payload,type:'h5',idempotencyKey:randomUUID(),h5_config:{A:face,B:miniFace}} as typeof payload);assert.equal(h5Failed.statusCode,502,h5Failed.body);assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM promo_link'))!.n),2);
  failWechat=false;const inactive=await create({...payload,status:'inactive',idempotencyKey:randomUUID()});assert.equal(inactive.statusCode,200,inactive.body);assert.equal(inactive.json().status,'inactive');
  const material=await app.inject({url:`/admin/v1/promo-links/${results[0]!.json().id}/material`,headers:{authorization:'Bearer creator'}});assert.equal(material.json().urlLink,'https://wxaurl.cn/test-created');

  const retryKey=randomUUID();failWechat=true;
  assert.equal((await create({...payload,idempotencyKey:retryKey})).statusCode,502);
  const switched=await create({...payload,type:'h5',idempotencyKey:retryKey,h5_config:{A:face,B:face}} as typeof payload);
  assert.equal(switched.statusCode,200,switched.body);
  const switchedId=switched.json().id;
  assert.equal(await one(db,'SELECT * FROM promotion_material WHERE promo_link_id=?',[switchedId]),undefined);
  for(const h5Id of [web.json().id,switchedId]){
   const result=await app.inject({url:`/admin/v1/promo-links/${h5Id}/material`,headers:{authorization:'Bearer creator'}});
   assert.equal(result.statusCode,200,result.body);assert.equal(result.json().materialStatus,'ready');assert.equal(result.json().error,null);assert.equal(result.json().opensMiniapp,false);
   const listed=(await app.inject({url:'/admin/v1/resources/promo-links',headers:{authorization:'Bearer creator'}})).json().items.find((item:{id:string})=>item.id===h5Id);
   assert.equal(listed.material_status,'ready');
  }
 }finally{globalThis.fetch=originalFetch;delete process.env[secretKey];await app.close();await cleanup();}
});
