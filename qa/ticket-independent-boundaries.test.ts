import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
import {exec,one,hash,Fault} from '../apps/server/src/core.js';
import {listUserTickets,ticketView,appendUserMessage,messageSchema} from '../apps/server/src/modules/support/tickets.js';
import Fastify from '../apps/server/node_modules/fastify/fastify.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {registerAdminRoutePolicies} from '../apps/server/src/platform/admin-route-policy.js';
test('independent ticket pagination, message boundaries, race, legacy compatibility',async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'independent QA')");
 await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(1,1,'independent.test','wxqa','QA','','{}','{}','active')");
 await exec(db,'INSERT INTO person(id,public_id,agent_id) VALUES(10,10010,1)');
 for(let i=1;i<=61;i++) await exec(db,"INSERT INTO ticket(id,ticket_no,site_id,person_id,type,description,image_urls,status,agreement_version,history,created_at,updated_at) VALUES(?,?,1,10,'content','QA feedback','[]','open','qa','[]','2026-10-26 01:00:00','2026-10-26 01:00:00')",[i,'QA'+i]);
 await t.test('pagination tie breaks without skips or repeats and rejects malformed cursor',async()=>{const ids:string[]=[];let cursor:undefined|string;do{const page=await listUserTickets(ctx,'10','1',cursor);ids.push(...page.items.map(x=>x.id));cursor=page.nextCursor??undefined;}while(cursor);assert.equal(ids.length,61);assert.equal(new Set(ids).size,61);assert.equal((await listUserTickets(ctx,'11','1')).items.length,0);assert.equal((await listUserTickets(ctx,'10','2')).items.length,0);await assert.rejects(listUserTickets(ctx,'10','1','invalid'));});
 await t.test('200 characters and 3 images accepted; 201 and 4 rejected',()=>{const base={requestId:randomUUID(),text:'字'.repeat(200),imageUrls:Array(3).fill('https://example.com/a.png')};assert.ok(messageSchema.safeParse(base).success);assert.ok(!messageSchema.safeParse({...base,text:'字'.repeat(201)}).success);assert.ok(!messageSchema.safeParse({...base,imageUrls:Array(4).fill('https://example.com/a.png')}).success);assert.ok(!messageSchema.safeParse({...base,text:'  '}).success);});
 await t.test('concurrent distinct supplements retained; wrong site/person cannot append',async()=>{await Promise.all(Array.from({length:8},(_,i)=>appendUserMessage(ctx,'10','1','1',{requestId:randomUUID(),text:'Concurrent '+i,imageUrls:[]})));const view=await ticketView(ctx,(await one(db,'SELECT * FROM ticket WHERE id=1'))!,true);assert.equal(view.messages.length,8);assert.equal(view.version,9);await assert.rejects(appendUserMessage(ctx,'11','1','1',{requestId:randomUUID(),text:'intruder',imageUrls:[]}));await assert.rejects(appendUserMessage(ctx,'10','2','1',{requestId:randomUUID(),text:'cross site',imageUrls:[]}));});
 await t.test('legacy standalone reply survives unrelated historical metadata',async()=>{await exec(db,"UPDATE ticket SET reply='Historical support reply',history=?,status='closed' WHERE id=2",[JSON.stringify([{action:'assignment',actorName:'Internal Admin',at:'2026-10-25T00:00:00Z'}])]);const view=await ticketView(ctx,(await one(db,'SELECT * FROM ticket WHERE id=2'))!,true);assert.equal(view.status,'resolved');assert.ok(view.messages.some((m:any)=>m.text==='Historical support reply'),'legacy reply is missing');assert.ok(!JSON.stringify(view).includes('Internal Admin'));await appendUserMessage(ctx,'10','1','2',{requestId:randomUUID(),text:'Legacy follow up',imageUrls:[]});const after=await ticketView(ctx,(await one(db,'SELECT * FROM ticket WHERE id=2'))!,true);assert.ok(after.messages.some((m:any)=>m.text==='Historical support reply'),'legacy reply lost after first user supplement');});
 await t.test('old linked refundable order remains selectable beyond recent ineligible orders',async()=>{
 await seedRbacAccount(db,{id:'99',username:'independent',permissions:['ticket.read','ticket.write','order.refund.request'],siteIds:['1']});await exec(db,"INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,99,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))",[hash('independent')]);
 await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'qa','development','{}')");
 for(let i=100;i<203;i++)await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at,created_at) VALUES(?,?,?,10,1,1,1,1,'{}','{}',990,'android','thirdparty_embed',?,'{}',UTC_TIMESTAMP(),?)",[i,'QAO'+i,'QAK'+i,i===100?'CREDITED':'CLOSED',i===100?'2026-01-01':'2026-10-26']);
 await exec(db,"UPDATE ticket SET order_no='QAO100' WHERE id=3");
 const app=Fastify();app.setErrorHandler((e,_r,r)=>r.code(e instanceof Fault?e.status:500).send({message:e.message}));registerAdminRoutePolicies(app);await registerAdmin(app,ctx);try{const response=await app.inject({method:'GET',url:'/admin/v1/tickets/3/refundable-orders',headers:{authorization:'Bearer independent'}});assert.equal(response.statusCode,200,response.body);assert.ok(response.json().items.some((x:any)=>x.id==='100'),'old eligible linked order missing behind 102 newer closed orders');
 const reply=await app.inject({method:'PATCH',url:'/admin/v1/tickets/2',headers:{authorization:'Bearer independent'},payload:{version:2,requestId:randomUUID(),reply:'New support reply',status:'processing'}});assert.equal(reply.statusCode,200,reply.body);const view=await ticketView(ctx,(await one(db,'SELECT * FROM ticket WHERE id=2'))!,true);assert.ok(view.messages.some((m:any)=>m.text==='Historical support reply'),'legacy lost after subsequent support reply');assert.equal(view.messages.length,3);
 }finally{await app.close();}
 });
 }finally{await cleanup();}
});
