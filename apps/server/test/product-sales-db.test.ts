import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';import {exec,one,object,Fault,hash} from '../src/core.js';import {registerAdmin} from '../src/modules/admin/index.js';
test('product selection migration, scoped catalog access and cross-domain validation',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:error instanceof Error&&error.name==='ZodError'?400:500).send({code:error instanceof Fault?error.code:'VALIDATION_ERROR',message:error instanceof Error?error.message:''}));
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'QA')");
  for(const [id,config]of [['1',{}],['2',{productIds:['102','103','101','103']}],['3',{productIds:[]}]]as const)await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'',?,?)",[id,'qa'+id+'.localhost','wxqa'+id,'site '+id,JSON.stringify(config),JSON.stringify(config)]);
  for(const [id,site,sort,status]of [['101',null,0,'active'],['102','1',1,'active'],['103','2',2,'active'],['104',null,3,'inactive']]as const)await exec(db,"INSERT INTO product(id,site_id,title,kind,price_fen,coin_base,sort,status) VALUES(?,?,?,'coin',100,10,?,?)",[id,site,id,sort,status]);
  await exec(db,"INSERT INTO channel(id,site_id,name,product_ids) VALUES(1,2,'custom','[\"102\",\"103\"]')");await exec(db,'INSERT INTO published_channel SELECT * FROM channel');
  await exec(db,'ALTER TABLE channel DROP COLUMN recommended_product_id');await exec(db,'ALTER TABLE published_channel DROP COLUMN recommended_product_id');
  const connection=await db.getConnection();try{for(const statement of (await readFile(new URL('../migrations/046_product_catalog_selection.sql',import.meta.url),'utf8')).split(';').map(s=>s.trim()).filter(Boolean))await exec(connection,statement);}finally{connection.release();}
  assert.deepEqual(object((await one(db,'SELECT config FROM site WHERE id=1'))?.config).productIds,['101','102']);assert.deepEqual(object((await one(db,'SELECT config FROM site WHERE id=2'))?.config).productIds,['103','101']);assert.deepEqual(object((await one(db,'SELECT config FROM site WHERE id=3'))?.config).productIds,[]);
  const channel=await one(db,'SELECT product_ids FROM channel WHERE id=1');assert.deepEqual(typeof channel?.product_ids==='string'?JSON.parse(channel.product_ids):channel?.product_ids,['103']);assert.equal(Number((await one(db,'SELECT COUNT(*) n FROM product WHERE site_id IS NOT NULL'))?.n),0);
  await seedRbacAccount(db,{id:'1',username:'site-manager',permissions:['product.read','product.write','site.read','site.config.read','site.config.edit','channel.read','channel.write'],siteIds:['1']});await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=1 AND scope='platform'");await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('site-manager')]);
  await registerAdmin(app,ctx);const headers={authorization:'Bearer site-manager'};
  const catalog=await app.inject({method:'GET',url:'/admin/v1/resources/products',headers});assert.equal(catalog.statusCode,200,catalog.body);assert.equal(catalog.json().items.length,4);assert(catalog.json().items.every((row:Record<string,unknown>)=>!('site_id'in row)));
  const schema=await app.inject({method:'GET',url:'/admin/v1/resources/products/schema',headers});assert.equal(schema.json().permissions.create,false);
  assert.equal((await app.inject({method:'PATCH',url:'/admin/v1/resources/products/101',headers,payload:{version:1,price_fen:200}})).statusCode,403);
  assert.equal((await app.inject({method:'GET',url:'/admin/v1/products/101/usage',headers})).statusCode,403);
  assert.equal((await app.inject({method:'GET',url:'/admin/v1/sites/2/sales-options',headers})).statusCode,403);
  const options=await app.inject({method:'GET',url:'/admin/v1/sites/1/sales-options',headers});assert.equal(options.statusCode,200,options.body);assert.deepEqual(options.json().productIds,['101','102']);
  for(const body of [{site_id:'1',name:'inherit',status:'active',product_ids:null},{site_id:'1',name:'valid',status:'active',product_ids:['102','101']},{site_id:'1',name:'invalid',status:'active',product_ids:['103']}]){const res=await app.inject({method:'POST',url:'/admin/v1/resources/channels',headers,payload:body});assert.equal(res.statusCode,body.name==='invalid'?400:200,res.body);}
 }finally{await app.close();await cleanup();}
});
