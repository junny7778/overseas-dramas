import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {isolatedRbacDatabase,seedRbacAccount} from '../../../qa/rbac-harness.js';
import {exec,one,Fault,hash} from '../src/core.js';
import {promotionStats,registerPromotionPages} from '../src/modules/identity/promotion.js';
import {registerAdmin} from '../src/modules/admin/index.js';
import {createVisit,mergeSources} from '../src/modules/identity/sources.js';
import {revokePersonSessions,eraseAccount} from '../src/modules/identity/accounts.js';

test('promotion statistics preserve visits, deduplicate merged users, separate event dates and count failed jumps',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((e,_req,reply)=>reply.code(e instanceof Fault?e.status:500).send({message:e.message}));
 const from=new Date('2026-10-23T16:00:00Z'),to=new Date('2026-10-24T16:00:00Z');
 const allFrom=new Date('2020-01-01'),allTo=new Date('2099-01-01');
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Test')");
  await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(1,1,'stats.local','wx-statistics-test','Test','','{}','{}','active')");
  await exec(db,"INSERT INTO channel(id,site_id,name,status) VALUES(2,1,'Test','active')");await exec(db,'INSERT INTO published_channel SELECT * FROM channel');
  const face={title:'Page',backgroundType:'image',backgroundUrl:'https://example.com/a.png',posterUrl:'',buttonText:'Open',targetType:'miniapp',targetUrl:null,dramaId:null};
  await exec(db,"INSERT INTO promo_link(id,site_id,channel_id,type,status,public_code,h5_config) VALUES(10,1,2,'miniapp','active',NULL,NULL),(11,1,2,'h5','active',?,?)",['a'.repeat(32),JSON.stringify({A:face,B:face})]);await exec(db,'INSERT INTO published_promo_link SELECT * FROM promo_link');
  await createVisit(ctx,'101','1',{channelId:'2',linkId:'10',clickId:null});await createVisit(ctx,'101','1',{channelId:'2',linkId:'10',clickId:null});await createVisit(ctx,'102','1',{channelId:'2',linkId:'10',clickId:null});
  assert.equal((await promotionStats(ctx,'10',allFrom,allTo)).items[0]!.arrivals,2);
  await exec(db,"UPDATE promotion_arrival SET arrived_at='2020-01-01' WHERE person_id=101");
  await seedRbacAccount(db,{id:'1',username:'stats-reader',permissions:['promotion.read'],siteIds:['1']});
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('stats-reader')]);
  await registerAdmin(app,ctx);await registerPromotionPages(app,ctx);
  const get=async(query:string)=>app.inject({url:'/admin/v1/promo-links/10/stats'+query,headers:{authorization:'Bearer stats-reader'}});
  const cumulative=await get('');assert.equal(cumulative.statusCode,200,cumulative.body);assert.equal(cumulative.json().items[0].arrivals,2);
  const filtered=await get('?from=2021-01-01&to=2099-01-01');assert.equal(filtered.statusCode,200,filtered.body);assert.equal(filtered.json().items[0].arrivals,1);

  await revokePersonSessions(ctx,'101');assert.equal((await promotionStats(ctx,'10',allFrom,allTo)).items[0]!.arrivals,2);
  await exec(db,'DELETE FROM site_visit');assert.equal((await promotionStats(ctx,'10',allFrom,allTo)).items[0]!.arrivals,2);
  await mergeSources(db,'101','102');assert.equal((await promotionStats(ctx,'10',allFrom,allTo)).items[0]!.arrivals,1);
  await exec(db,"INSERT INTO promotion_visit(id,site_id,promo_link_id,face,revision,person_id,created_at,clicked_at,arrived_at,expires_at) VALUES(?,1,11,'A',1,101,'2026-10-23 15:59:00','2026-10-23 16:01:00','2026-10-23 16:02:00','2099-01-01'),(?,1,11,'B',1,101,'2026-10-24 01:00:00',NULL,NULL,'2099-01-01')",['1'.repeat(64),'2'.repeat(64)]);
  let stats=await promotionStats(ctx,'11',from,to);assert.deepEqual(stats.items,[{face:'A',views:0,clicks:1,arrivals:1},{face:'B',views:1,clicks:0,arrivals:0}]);
  assert.deepEqual((await promotionStats(ctx,'11',new Date('2090-01-01'),allTo)).items,[{face:'A',views:0,clicks:0,arrivals:0},{face:'B',views:0,clicks:0,arrivals:0}]);
  const urlFace={...face,targetType:'url',targetUrl:'https://example.com'};await exec(db,'UPDATE promo_link SET h5_config=? WHERE id=11',[JSON.stringify({A:urlFace,B:urlFace})]);assert.equal((await promotionStats(ctx,'11',from,to)).showArrivals,true);
  await exec(db,'UPDATE promotion_visit SET arrived_at=NULL,person_id=NULL WHERE promo_link_id=11');assert.equal((await promotionStats(ctx,'11',from,to)).showArrivals,false);
  const click=()=>app.inject({method:'POST',url:'/p/'+ 'a'.repeat(32)+'/open',headers:{host:'stats.local'},payload:{revision:1,face:'A',visitId:'1'.repeat(64)}});
  await exec(db,'UPDATE promotion_visit SET clicked_at=NULL WHERE id=?',['1'.repeat(64)]);
  assert.equal((await click()).statusCode,503);const clicked=(await one(db,'SELECT clicked_at FROM promotion_visit WHERE id=?',['1'.repeat(64)]))!.clicked_at;assert.ok(clicked);
  assert.equal((await click()).statusCode,503);assert.equal(String((await one(db,'SELECT clicked_at FROM promotion_visit WHERE id=?',['1'.repeat(64)]))!.clicked_at),String(clicked));
  assert.equal((await promotionStats(ctx,'11',allFrom,allTo)).items[0]!.clicks,1);
  await exec(db,"INSERT INTO person(id,public_id) VALUES(102,102)");await exec(db,"INSERT INTO account_deletion(id,person_id,site_id,reason) VALUES(1,102,1,'test')");
  await exec(db,"UPDATE promotion_visit SET person_id=102,arrived_at=UTC_TIMESTAMP(3) WHERE id=?",['1'.repeat(64)]);
  ctx.queries.accountClosed=async()=>true;await eraseAccount(ctx,'1');
  assert.equal((await promotionStats(ctx,'10',allFrom,allTo)).items[0]!.arrivals,0);assert.equal((await one(db,'SELECT person_id FROM promotion_visit WHERE id=?',['1'.repeat(64)]))!.person_id,null);

 }finally{await app.close();await cleanup();}
});
