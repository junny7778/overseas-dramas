import test from 'node:test';import assert from 'node:assert/strict';import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,object,hash,Fault} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {bootstrapForSite,authenticate,registerIdentity} from '../src/modules/identity/index.js';
import {registerAssets} from '../src/modules/assets/index.js';
import {bindPublicServices} from '../src/app.js';
import {backfillSiteConfigurations} from '../src/site-configuration-backfill.js';

test('new sites persist full configuration; legacy backfill preserves current/live choices and is idempotent',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:400).send({message:e.message}));
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'QA')");
  await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base,member_days) VALUES(101,'K币','coin',100,10,0),(102,'会员','member',200,0,30)");
  const legacy={productIds:['102','101'],requirePhone:false,recommendedProductId:'102',copy:{paymentNotice:'原付费说明'},checkinRewards:[1,2,3,4,5,6,7]};
  const live={...legacy,productIds:['101'],recommendedProductId:'101'};
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(1,1,'old.local','wx-old','Old','',?,?,'active')",[JSON.stringify(legacy),JSON.stringify(live)]);
  await seedRbacAccount(db,{id:'1',username:'config-test',permissions:['site.create','site.read','site.update','site.config.read','site.config.edit','site.config.publish','product.read'],allSites:true});
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('config-test')]);await registerAdmin(app,ctx);
  const headers={authorization:'Bearer config-test'};
  const created=await app.inject({method:'POST',url:'/admin/v1/resources/sites',headers,payload:{agent_id:'1',domain:'new.local',appid:'wx-new',brand_name:'New',logo_url:'',config:{productIds:['101','102'],requirePhone:false}}});assert.equal(created.statusCode,200,created.body);
  const id=created.json().id;const stored=object((await one(db,'SELECT config FROM site WHERE id=?',[id]))?.config);
  assert.ok(stored.appearance);assert.ok(stored.support);assert.ok(stored.theme);assert.deepEqual(object(stored.productPages).member,{order:['102'],defaultProductId:null});
  assert.equal(await backfillSiteConfigurations(db),1);
  const old=await one(db,'SELECT config,published_config FROM site WHERE id=1');const config=object(old?.config),published=object(old?.published_config);
  assert.deepEqual(config.productIds,legacy.productIds);assert.equal(config.requirePhone,false);assert.equal(object(config.copy).paymentNotice,'原付费说明');assert.deepEqual(config.checkinRewards,legacy.checkinRewards);
  assert.deepEqual(published.productIds,['101']);assert.deepEqual(object(published.productPages).member,{order:[],defaultProductId:null});assert.deepEqual(object(config.productPages).member,{order:['102'],defaultProductId:'102'});
  assert.equal(await backfillSiteConfigurations(db),0);
  const workspace=await app.inject({url:'/admin/v1/sites/'+id+'/workspace',headers});assert.equal(workspace.statusCode,200,workspace.body);assert.deepEqual(workspace.json().current.config.productPages,stored.productPages);
  const bootstrap=bootstrapForSite({id,agentId:'1',appId:'wx-new',domain:'new.local',brandName:'New',logoUrl:'',version:1,config:stored});assert.equal(bootstrap.flags.requirePhone,stored.requirePhone);assert.equal(bootstrap.defaultBTab,stored.defaultBTab);assert.deepEqual(bootstrap.support,stored.support);assert.deepEqual(bootstrap.theme,stored.theme);
  const version=Number((await one(db,'SELECT version FROM site WHERE id=?',[id]))?.version);
  const changed=await app.inject({method:'PATCH',url:'/admin/v1/resources/sites/'+id,headers,payload:{version,config:{...stored,defaultBTab:'my',productPages:{all:{order:['102','101'],defaultProductId:'102'},member:{order:['102'],defaultProductId:null}}}}});assert.equal(changed.statusCode,200,changed.body);
  const publishedResponse=await app.inject({method:'POST',url:'/admin/v1/sites/'+id+'/publish',headers,payload:{version:version+1}});assert.equal(publishedResponse.statusCode,200,publishedResponse.body);
  const savedRow=await one(db,'SELECT config,published_config FROM site WHERE id=?',[id]);const updated=object(savedRow?.config);assert.deepEqual(object(savedRow?.published_config).productPages,updated.productPages);assert.equal(updated.defaultBTab,'my');assert.deepEqual(object(updated.productPages).all,{order:['102','101'],defaultProductId:'102'});
  bindPublicServices(ctx);const client=Fastify();
  client.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:400).send({message:e.message}));
  client.addHook('onRequest',async req=>{req.site={id,agentId:'1',appId:'wx-new',domain:'new.local',brandName:'New',logoUrl:'',version:1,config:object(savedRow?.published_config)};req.principal=await authenticate(ctx,req);});
  try{await registerIdentity(client,ctx);await registerAssets(client,ctx);
   const login=await client.inject({method:'POST',url:'/api/v1/auth/login',payload:{code:'dev:site-config'}});assert.equal(login.statusCode,200,login.body);
   const offers=await client.inject({url:'/api/v1/products',headers:{authorization:'Bearer '+login.json().token}});assert.equal(offers.statusCode,200,offers.body);
   assert.deepEqual(offers.json().pages.all.order,['102','101']);assert.equal(offers.json().pages.all.defaultProductId,'102');assert.deepEqual(offers.json().pages.member.order,['102']);assert.equal(offers.json().pages.member.defaultProductId,'102');
  }finally{await client.close();}

 }finally{await app.close();await cleanup();}
});
