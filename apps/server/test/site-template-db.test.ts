import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {permissionCatalog} from '@drama/contracts';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify,{type FastifyRequest} from 'fastify';
import {resolveSite} from '../src/modules/identity/index.js';
import {one,exec,Fault,hash,json} from '../src/core.js';
import {registerAdmin} from '../src/modules/admin/index.js';

import {resolveAppearance,instance} from '@drama/contracts';
test('site lifecycle, saved template, creator authorization and isolation through HTTP/MySQL',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db:pool,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:400).send({code:error instanceof Fault?error.code:'VALIDATION_ERROR'}));

 try {
  await exec(pool,"INSERT INTO agent(id,name,status) VALUES(1,'Template fixture','active')");
  await exec(pool,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'template-one.local','wx-template-one','Original','','{}','{}'),(2,1,'template-two.local','wx-template-two','Other','','{}','{}')");
  await seedRbacAccount(pool,{id:'1',username:'manager',permissions:permissionCatalog.map(p=>p.key),allSites:true,protected:true});await seedRbacAccount(pool,{id:'2',username:'outsider',permissions:['site.config.read','site.config.preview'],siteIds:['2']});
  for(const [id,token]of [[1,'manager-token'],[2,'outsider-token']]as const)await exec(pool,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(token),id]);
  await registerAdmin(app,ctx);
  const headers={authorization:'Bearer manager-token'};
  const preview=()=>app.inject({method:'GET',url:'/admin/v1/sites/1/preview',headers});
  const update=(payload:Record<string,unknown>)=>app.inject({method:'PATCH',url:'/admin/v1/resources/sites/1',headers,payload});
  const publish=(version:number)=>app.inject({method:'POST',url:'/admin/v1/sites/1/publish',headers,payload:{version}});
  const appearance=resolveAppearance({});appearance.layouts.home=[instance('new'),instance('banner')];
  const saved=await update({version:1,brand_name:'Draft brand',config:{appearance,theme:{primary:'#246bce'}}});assert.equal(saved.statusCode,200,saved.body);
  const frozen=json((await one(pool,'SELECT published_config FROM site WHERE id=1'))?.published_config) as Record<string,any>;assert.equal(frozen.brand.name,'Draft brand');assert.equal(frozen.appearance.layouts.home[0].type,'new');
  assert.equal((await preview()).json().draft.config.brand.name,'Draft brand');
  const foreign=await app.inject({method:'GET',url:'/admin/v1/sites/1/preview',headers:{authorization:'Bearer outsider-token'}});assert.equal(foreign.statusCode,403);
  assert.equal((await publish(1)).statusCode,409);assert.equal((await publish(2)).statusCode,200);assert.equal((await publish(2)).statusCode,409,'old version cannot mutate a changed site');
  const online=json((await one(pool,'SELECT published_config FROM site WHERE id=1'))?.published_config) as Record<string,any>;assert.equal(online.brand.name,'Draft brand');assert.equal(online.appearance.layouts.home[0].type,'new');
  assert.equal((await update({version:3,config:{appearance:{...appearance,templateId:'missing'}}})).statusCode,400);
  assert.equal((await update({version:3,brand_name:'Next brand',config:{appearance:resolveAppearance({homeSections:[]})}})).statusCode,200);assert.equal((await publish(4)).statusCode,409);
  const rollback=await app.inject({method:'POST',url:'/admin/v1/sites/1/rollback',headers,payload:{version:2,expectedVersion:3,reason:'test restore'}});assert.equal(rollback.statusCode,410,rollback.body);
  const restored=await one(pool,'SELECT * FROM site WHERE id=1');assert.equal(restored?.brand_name,'Next brand');assert.equal(Number(restored?.published_version),4);
  const untouched=await one(pool,'SELECT * FROM site WHERE id=2');assert.equal(untouched?.brand_name,'Other');assert.deepEqual(json(untouched?.published_config),{});
  const created=await app.inject({method:'POST',url:'/admin/v1/resources/sites',headers,payload:{agent_id:'1',domain:'template-created.local',appid:'wx-created',brand_name:'Created',logo_url:'',status:'active',config:{appearance}}});assert.equal(created.statusCode,200,created.body);const siteId=created.json().id;
  const owned=await app.inject({method:'GET',url:`/admin/v1/sites/${siteId}/preview`,headers});assert.equal(owned.statusCode,200,owned.body);assert.equal(owned.json().publishedVersion,0);
  await assert.rejects(()=>resolveSite(ctx,{hostname:'template-created.local',headers:{}} as FastifyRequest),e=>e instanceof Fault&&e.code==='SITE_NOT_FOUND');
  const noAccess=await app.inject({method:'GET',url:`/admin/v1/sites/${siteId}/preview`,headers:{authorization:'Bearer outsider-token'}});assert.equal(noAccess.statusCode,403);
 }finally{await app.close();await cleanup();}
});
