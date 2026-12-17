import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {bindPublicServices} from '../apps/server/src/app.js';
import {exec,hash} from '../apps/server/src/core.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
test('person detail returns overview metadata with and without asset access, retaining site boundaries',async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();bindPublicServices(ctx);
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'用户详情测试代理')");
 for(const id of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[id,`person-${id}.local`,`wx-${id}`,`站点${id}`]);
 await exec(db,"INSERT INTO person(id,public_id,nickname,agent_id,status) VALUES(1001,9001,'详情用户',1,'active'),(1002,9002,'其他站点用户',1,'active')");
 await exec(db,"INSERT INTO site_user(id,site_id,person_id,openid) VALUES(1,1,1001,'test-one'),(2,2,1002,'test-two')");
 for(const [id,permissions] of [['100',['person.read']],['101',['person.read','person.assets.read']]] as const){await seedRbacAccount(db,{id,username:'person-reader-'+id,permissions:[...permissions],siteIds:['1']});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('person-'+id),id]);}
 await registerAdmin(app,ctx);
 for(const admin of ['100','101']){const response=await app.inject({method:'GET',url:'/admin/v1/people/1001',headers:{authorization:'Bearer person-'+admin}});assert.equal(response.statusCode,200,response.body);const result=response.json();assert.equal(result.status,'active');assert.equal(result.agent_name,'用户详情测试代理');assert.equal(result.agent_id,'1');assert.match(result.created_at,/^\d{4}-/);assert.equal(result.anchors.length,1);assert.equal(result.anchors[0].siteId,'1');assert.equal(result.assetsVisible,admin==='101');if(admin==='100')assert.equal(result.balance,null);}
 await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=100 AND scope='platform'");
 const denied=await app.inject({method:'GET',url:'/admin/v1/people/1002',headers:{authorization:'Bearer person-100'}});assert.equal(denied.statusCode,403);
 }finally{await app.close();await cleanup();}
});
