import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {bindPublicServices} from '../src/app.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {Fault,hash} from '../src/core.js';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec} from '../src/core.js';
import {productUsage} from '../src/modules/identity/product-selection.js';

test('product associations include only active selected sites and active selected or inherited channels',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Usage test')");
  for(const [id,status,ids] of [['1','active',['101']],['2','inactive',['101']],['3','draft',['101']],['4','active',[]],['5','active',['101']]] as const){
   const config=JSON.stringify({productIds:ids});
   await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,1,?,?,?,'',?,?,?)",[id,id+'.local','wx-usage-'+id,'Site '+id,config,config,status]);
  }
  for(const [id,site,status,ids] of [['11','1','active',null],['12','1','active',['101']],['13','1','inactive',null],['14','1','active',[]],['15','1','active',['102']],['21','2','active',null],['31','3','active',null],['41','4','active',['101']]] as const){
   await exec(db,'INSERT INTO channel(id,site_id,name,status,product_ids) VALUES(?,?,?,?,?)',[id,site,'Channel '+id,status,ids===null?null:JSON.stringify(ids)]);
  }
  assert.deepEqual(await productUsage(ctx,'101'),{sites:[{id:'1',name:'Site 1',channels:[{id:'11',name:'Channel 11',configuration:'inherited'},{id:'12',name:'Channel 12',configuration:'custom'}]},{id:'5',name:'Site 5',channels:[]}]});
  assert.deepEqual(await productUsage(ctx,'999'),{sites:[]});
  bindPublicServices(ctx);
  await seedRbacAccount(db,{id:'91',username:'usage-reader',permissions:['product.read'],allSites:true});
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,91,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('usage-reader')]);
  const app=Fastify();app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:500).send({message:error.message}));
  try{await registerAdmin(app,ctx);const response=await app.inject({url:'/admin/v1/products/101/usage',headers:{authorization:'Bearer usage-reader'}});assert.equal(response.statusCode,200,response.body);assert.deepEqual(response.json(),await productUsage(ctx,'101'));const denied=await app.inject({url:'/admin/v1/products/101/usage'});assert.equal(denied.statusCode,401);}finally{await app.close();}
  await exec(db,"UPDATE site SET status='inactive' WHERE id IN (1,5)");
  assert.deepEqual(await productUsage(ctx,'101'),{sites:[]});
 }finally{await cleanup();}
});
