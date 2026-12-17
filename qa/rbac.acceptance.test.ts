import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {HTTPMethods} from '../apps/server/node_modules/fastify/fastify.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify') as typeof import('../apps/server/node_modules/fastify/fastify.js').default;
import {mkdir,writeFile} from 'node:fs/promises';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
import {Fault,exec,hash,passwordHash,one,rows,json} from '../apps/server/src/core.js';
import {registerMedia} from '../apps/server/src/modules/catalog/index.js';
import {initializeRbac} from '../apps/server/src/modules/admin/rbac.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {registerFinanceReport} from '../apps/server/src/modules/finance-report/index.js';
import {isolatedRbacDatabase} from './rbac-harness.js';

test('RBAC acceptance against real isolated MySQL and restricted domain accounts',async t=>{
 const {ctx,db,cleanup,name}=await isolatedRbacDatabase();
 const app=Fastify();const results:Array<{name:string;status:string}>=[];
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:error.name==='ZodError'?400:500).send({code:error instanceof Fault?error.code:'UNEXPECTED',message:error.message}));
 const request=(method:HTTPMethods,url:string,token='qa-root',payload?:unknown)=>app.inject({method,url,headers:{authorization:`Bearer ${token}`},...(payload===undefined?{}:{payload:payload as never})});
 const success=async(method:HTTPMethods,url:string,token='qa-root',payload?:unknown)=>{const r=await request(method,url,token,payload);assert.equal(r.statusCode,200,`${method} ${url}: ${r.body}`);return r.json();};
 const denied=async(method:HTTPMethods,url:string,token:string,payload?:unknown)=>{const r=await request(method,url,token,payload);assert.equal(r.statusCode,403,`${method} ${url}: ${r.body}`);};
 const check=async(label:string,fn:()=>Promise<void>)=>t.test(label,async()=>{try{await fn();results.push({name:label,status:'PASS'});}catch(e){results.push({name:label,status:'FAIL'});throw e;}});
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'QA agent')");
  for(const id of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[id,`qa-${id}.local`,`qa-${id}`,`QA site ${id}`]);
  for(const p of permissionCatalog)await exec(db,'INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES(?,?,?)',[p.key,p.label,JSON.stringify(p.scopes)]);
  await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids,rbac_migrated) VALUES(1,'qa-root',?,'rbac','[]',1)",[passwordHash('QaPassword!123456789')]);
  await exec(db,"INSERT INTO admin_role(id,name,protected) VALUES(1,'QA protected administrator',true)");
  for(const p of permissionCatalog)await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(1,?)',[p.key]);
  await exec(db,"INSERT INTO admin_role_binding(id,admin_id,role_id,scope) VALUES(1,1,1,'platform'),(2,1,1,'all_sites')");
  await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('qa-root')]);
  await registerAdmin(app,ctx);await registerFinanceReport(app,ctx);await registerMedia(app,ctx);await app.ready();
  const role=async(name:string,permissions:string[])=>success('POST','/admin/v1/rbac/roles','qa-root',{name,permissions});
  const account=async(username:string,bindings:unknown[])=>success('POST','/admin/v1/rbac/accounts','qa-root',{username,password:'QaPassword!123456789',bindings});
  const session=async(id:string,label:string)=>{await exec(db,'UPDATE admin_user SET must_change_password=false WHERE id=?',[id]);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(label),id]);return label;};
  const operations=await role('QA site editor',['site.read','site.update','site.config.read','site.config.edit']);
  const finance=await role('QA finance reader',['finance.read']);
  const reader=await role('QA site viewer',['site.read']);
  const scoped=await account('qa-scoped',[{roleId:operations.id,scope:'sites',siteIds:['1']},{roleId:finance.id,scope:'sites',siteIds:['2']}]);
  const scopedToken=await session(scoped.id,'qa-scoped-token');
  const all=await account('qa-all-sites',[{roleId:reader.id,scope:'all_sites',siteIds:[]}]);const allToken=await session(all.id,'qa-all-token');
  await check('different roles retain distinct site scopes without Cartesian privilege expansion',async()=>{
   const visible=await success('GET','/admin/v1/resources/sites',scopedToken);assert.deepEqual(visible.items.map((x:{id:string})=>x.id),['1']);
   await success('GET','/admin/v1/channel-spend?siteId=2',scopedToken);
   await denied('GET','/admin/v1/channel-spend?siteId=1',scopedToken);
   await denied('PATCH','/admin/v1/resources/sites/2',scopedToken,{brand_name:'Unauthorized',version:1});
   await success('PATCH','/admin/v1/resources/sites/1',scopedToken,{brand_name:'Authorized',version:1});
  });
  await check('all_sites includes newly created sites but explicit current site selections do not',async()=>{
   await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(3,1,'qa-3.local','qa-3','QA new site','','{}','{}')");
   assert.deepEqual((await success('GET','/admin/v1/resources/sites',allToken)).items.map((x:{id:string})=>x.id).sort(),['1','2','3']);
   assert.deepEqual((await success('GET','/admin/v1/resources/sites',scopedToken)).items.map((x:{id:string})=>x.id),['1']);
   await denied('PATCH','/admin/v1/resources/sites/3',allToken,{brand_name:'Viewer cannot edit',version:1});
  });
  await check('direct APIs reject ordinary users changing roles, accounts or legacy account resources',async()=>{
   await denied('GET','/admin/v1/rbac/accounts',scopedToken);
   await denied('POST','/admin/v1/rbac/roles',scopedToken,{name:'Escalation',permissions:['rbac.assign']});
   const legacy=await request('PATCH','/admin/v1/resources/admins/1',scopedToken,{role:'admin',version:1});assert.ok([400,403,404,410].includes(legacy.statusCode),legacy.body);
  });
  await check('order lists and CSV exports follow their own role scopes; refund requests use stored order ownership',async()=>{
   for(const siteId of [1,2])await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at) VALUES(?,?,?,10,?,1,1,1,'{}','{}',100,'android','wechat','CREDITED','{}',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))",[siteId,`QA-ORDER-${siteId}`,`qa-order-${siteId}`,siteId]);
   const orderRead=await role('QA order read',['order.read','order.refund.request']);
   const orderExport=await role('QA order export',['order.read','order.export']);
   const ordersUser=await account('qa-orders',[{roleId:orderRead.id,scope:'sites',siteIds:['1']},{roleId:orderExport.id,scope:'sites',siteIds:['2']}]);const token=await session(ordersUser.id,'qa-orders-token');
   assert.deepEqual((await success('GET','/admin/v1/orders',token)).items.map((x:{order_no:string})=>x.order_no).sort(),['QA-ORDER-1','QA-ORDER-2']);
   const exported=await request('GET','/admin/v1/exports/orders',token);assert.equal(exported.statusCode,200,exported.body);assert.ok(exported.body.includes('QA-ORDER-2'));assert.equal(exported.body.includes('QA-ORDER-1'),false);
   await denied('GET','/admin/v1/orders?siteId=3',token);await denied('GET','/admin/v1/exports/orders?siteId=1',token);
   await denied('POST','/admin/v1/orders/2/refund-request',token,{reason:'QA deny foreign order'});
   const own=await success('POST','/admin/v1/orders/1/refund-request',token,{reason:'QA own order refund'});assert.equal(own.approvalRequired,true);
  });
  await check('approval requires matching type and scope, and rejects the requester deciding own request',async()=>{
   const deciderRole=await role('QA refund approver',['approval.read','approval.refund.decide']);
   const decider=await account('qa-decider',[{roleId:deciderRole.id,scope:'sites',siteIds:['1']}]);const token=await session(decider.id,'qa-decider-token');
   const fixtures=[['101',1,'refund',1],['102',2,'refund',1],['103',1,'adjust',1],['104',1,'refund',decider.id]];
   for(const [id,site,kind,requester]of fixtures)await exec(db,"INSERT INTO approval(id,site_id,kind,target_id,payload,requester_id,reason) VALUES(?,?,?,'1','{}',?,'QA approval fixture')",[id,site,kind,requester]);
   await denied('POST','/admin/v1/approvals/102/decide',token,{decision:'reject',reason:'Foreign site'});
   await denied('POST','/admin/v1/approvals/103/decide',token,{decision:'reject',reason:'Wrong approval type'});
   const self=await request('POST','/admin/v1/approvals/104/decide',token,{decision:'reject',reason:'Self approval'});assert.ok([403,409].includes(self.statusCode),self.body);
   await success('POST','/admin/v1/approvals/101/decide',token,{decision:'reject',reason:'Authorized rejection'});
  });
  await check('person detail hides global assets and intersects nested order and ticket site permissions',async()=>{
   await exec(db,"INSERT INTO person(id,public_id,nickname) VALUES(10,10010,'QA shared person'),(11,10011,'QA foreign person')");
   await exec(db,"INSERT INTO site_user(id,site_id,person_id,openid) VALUES(10,1,10,'qa-person-a'),(11,2,10,'qa-person-b'),(12,2,11,'qa-foreign')");
   const pRole=await role('QA person A',['person.read']);const oRole=await role('QA order B',['order.read']);
   const personUser=await account('qa-person',[{roleId:pRole.id,scope:'sites',siteIds:['1']},{roleId:oRole.id,scope:'sites',siteIds:['2']}]);const token=await session(personUser.id,'qa-person-token');
   const detail=await success('GET','/admin/v1/people/10',token);assert.equal(detail.assetsVisible,false);assert.equal(detail.balance,null);assert.deepEqual(detail.entitlements,[]);assert.deepEqual(detail.orders,[]);assert.deepEqual(detail.tickets,[]);assert.deepEqual(detail.anchors.map((a:{siteId:string})=>a.siteId),['1']);
   await denied('GET','/admin/v1/people/11',token);
  });
  await check('configuration editing, publishing, rollback and copy enforce separate permissions and both copy endpoints',async()=>{
   const configRole=await role('QA config editor',['site.config.read','site.config.edit','site.config.copy']);
   const configUser=await account('qa-config',[{roleId:configRole.id,scope:'sites',siteIds:['1']}]);const token=await session(configUser.id,'qa-config-token');
   const version=()=>one(db,'SELECT version FROM site WHERE id=1').then(r=>Number(r!.version));
   await success('PATCH','/admin/v1/resources/sites/1',token,{version:await version(),config:{theme:{primary:'#246bce'}}});
   await denied('PATCH','/admin/v1/resources/sites/1',token,{version:await version(),brand_name:'Cannot change basic metadata'});
   await denied('POST','/admin/v1/sites/1/publish',token,{version:await version()});
   await denied('POST','/admin/v1/sites/1/rollback',token,{version:1,expectedVersion:await version(),reason:'No rollback grant'});
   await denied('POST','/admin/v1/sites/1/copy',token,{sourceSiteId:'2'});
   await denied('POST','/admin/v1/sites/2/copy',token,{sourceSiteId:'1'});
   const publisher=await role('QA publisher',['site.config.read','site.config.publish','site.config.rollback']);
   const publisherUser=await account('qa-publisher',[{roleId:publisher.id,scope:'sites',siteIds:['1']}]);const pubToken=await session(publisherUser.id,'qa-publisher-token');
   const published=await version();await success('POST','/admin/v1/sites/1/publish',pubToken,{version:published});
   await denied('POST','/admin/v1/sites/2/publish',pubToken,{version:1});
   await success('PATCH','/admin/v1/resources/sites/1',token,{version:await version(),config:{theme:{primary:'#123456'}}});
   await success('POST','/admin/v1/sites/1/rollback',pubToken,{version:published,expectedVersion:await version(),reason:'QA authorized rollback'});
   const combined=await account('qa-copy',[{roleId:configRole.id,scope:'sites',siteIds:['1','2']}]);const copyToken=await session(combined.id,'qa-copy-token');await success('POST','/admin/v1/sites/2/copy',copyToken,{sourceSiteId:'1'});
  });
  await check('mixed-site batch rejects atomically and media upload is forbidden for read-only catalog roles',async()=>{
   await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,total_episodes,free_episodes,unit_price_coin,license_until,filing_no) VALUES(1,'QA drama','','','[]','[]',1,0,1,'2030-01-01','QA')");
   await exec(db,"INSERT INTO site_drama(id,site_id,drama_id,status) VALUES(1,1,1,'active'),(2,2,1,'active')");
   const r=await role('QA distribution',['site.drama.read','site.drama.write']);const u=await account('qa-distribution',[{roleId:r.id,scope:'sites',siteIds:['1']}]);const token=await session(u.id,'qa-distribution-token');
   await denied('POST','/admin/v1/site-dramas/batch',token,{ids:['1','2'],status:'inactive'});assert.deepEqual((await rows(db,'SELECT status FROM site_drama ORDER BY id')).map(r=>r.status),['active','active']);
   await success('POST','/admin/v1/site-dramas/batch',token,{ids:['1'],status:'inactive'});
   const read=await role('QA catalog readonly',['catalog.read']);const reader=await account('qa-catalog',[{roleId:read.id,scope:'platform',siteIds:[]}]);const readerToken=await session(reader.id,'qa-catalog-token');await denied('POST','/admin/v1/media/uploads',readerToken,{});
  });
  await check('disabled role and changed permissions immediately affect an already issued session',async()=>{
   const inactiveBound=await account('qa-inactive-binding',[{roleId:reader.id,scope:'sites',siteIds:['1']}]);
   let current=(await success('GET','/admin/v1/rbac/roles')).items.find((x:{id:string})=>x.id===reader.id);
   await success('PATCH',`/admin/v1/rbac/roles/${reader.id}`,'qa-root',{version:current.version,name:current.name,status:'inactive',permissions:[]});
   await denied('GET','/admin/v1/resources/sites',allToken);
   const widening=await request('PATCH',`/admin/v1/rbac/accounts/${inactiveBound.id}`,'qa-root',{version:1,status:'active',bindings:[{roleId:reader.id,scope:'all_sites',siteIds:[]}]});assert.equal(widening.statusCode,400,widening.body);
   const newInactive=await request('POST','/admin/v1/rbac/accounts','qa-root',{username:'qa-inactive-new',password:'QaPassword!123456789',bindings:[{roleId:reader.id,scope:'sites',siteIds:['1']}]});assert.equal(newInactive.statusCode,400,newInactive.body);
   await success('PATCH',`/admin/v1/rbac/accounts/${inactiveBound.id}`,'qa-root',{version:1,status:'inactive',bindings:[{roleId:reader.id,scope:'sites',siteIds:['1']}]});
   current=(await success('GET','/admin/v1/rbac/roles')).items.find((x:{id:string})=>x.id===reader.id);
   await success('PATCH',`/admin/v1/rbac/roles/${reader.id}`,'qa-root',{version:current.version,name:current.name,status:'active',permissions:[]});
   await denied('GET','/admin/v1/resources/sites',allToken);
  });
  await check('RBAC initialization is idempotent and does not restore revoked migrated grants',async()=>{
   const before=await rows(db,'SELECT * FROM admin_role_permission WHERE role_id=?',[reader.id]);await initializeRbac(ctx);assert.deepEqual(await rows(db,'SELECT * FROM admin_role_permission WHERE role_id=?',[reader.id]),before);await denied('GET','/admin/v1/resources/sites',allToken);
  });
  await check('legacy migration preserves explicit site scope and does not grant operations new platform publication privileges',async()=>{
   await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids) VALUES(9001,'qa-legacy-admin','unused','admin','[\"1\"]'),(9002,'qa-legacy-ops','unused','operations','[\"1\"]')");await initializeRbac(ctx);
   const adminToken=await session('9001','qa-legacy-admin-token'),opsToken=await session('9002','qa-legacy-ops-token');
   assert.deepEqual((await success('GET','/admin/v1/resources/sites',adminToken)).items.map((x:{id:string})=>x.id),['1']);
   const grants=(await success('GET','/admin/v1/me',opsToken)).grants;assert.ok(grants.some((g:{scope:string;permissions:string[]})=>g.scope==='platform'&&g.permissions.includes('catalog.read')));assert.equal(grants.some((g:{scope:string;permissions:string[]})=>g.scope==='platform'&&g.permissions.includes('catalog.publish')),false);
   await exec(db,'DELETE FROM admin_role_binding_site WHERE binding_id IN (SELECT id FROM admin_role_binding WHERE admin_id=9001)');await exec(db,'DELETE FROM admin_role_binding WHERE admin_id=9001');await initializeRbac(ctx);await denied('GET','/admin/v1/resources/sites',adminToken);
  });
  await check('forced sign-out invalidates all sessions and does not alter account password',async()=>{
   await session(scoped.id,'qa-second-token');await success('POST',`/admin/v1/rbac/accounts/${scoped.id}/revoke-sessions`,'qa-root',{});
   for(const token of [scopedToken,'qa-second-token'])assert.equal((await request('GET','/admin/v1/me',token)).statusCode,401);
   await success('POST','/admin/v1/auth/login','',{username:'qa-scoped',password:'QaPassword!123456789'});
  });
  await check('password reset rejects old password, revokes existing sessions and gates privileged APIs until own password changed',async()=>{
   const oldLogin=await success('POST','/admin/v1/auth/login','',{username:'qa-scoped',password:'QaPassword!123456789'});
   await success('POST',`/admin/v1/rbac/accounts/${scoped.id}/reset-password`,'qa-root',{password:'NewQaPassword!456'});
   assert.equal((await request('GET','/admin/v1/me',oldLogin.token)).statusCode,401);
   assert.equal((await request('POST','/admin/v1/auth/login','',{username:'qa-scoped',password:'QaPassword!123456789'})).statusCode,401);
   const login=await success('POST','/admin/v1/auth/login','',{username:'qa-scoped',password:'NewQaPassword!456'});assert.equal(login.mustChangePassword,true);
   await denied('GET','/admin/v1/resources/sites',login.token);
   await success('POST','/admin/v1/auth/change-password',login.token,{currentPassword:'NewQaPassword!456',newPassword:'FinalQaPassword!789'});
   assert.equal((await request('GET','/admin/v1/me',login.token)).statusCode,401);
   const fresh=await success('POST','/admin/v1/auth/login','',{username:'qa-scoped',password:'FinalQaPassword!789'});await success('GET','/admin/v1/resources/sites',fresh.token);
  });
  await check('protected administrator cannot remove own bindings or disable last protected administrator',async()=>{
   const me=await one(db,'SELECT version FROM admin_user WHERE id=1');
   const response=await request('PATCH','/admin/v1/rbac/accounts/1','qa-root',{version:Number(me!.version),status:'inactive',bindings:[]});assert.ok([400,403,409].includes(response.statusCode),response.body);
   await success('GET','/admin/v1/rbac/accounts');
  });
  await check('unknown permission, invalid site, platform-only misuse and stale versions are rejected',async()=>{
   const unknown=await request('POST','/admin/v1/rbac/roles','qa-root',{name:'Invalid permission',permissions:['made.up.permission']});assert.equal(unknown.statusCode,400,unknown.body);
   const badSite=await request('POST','/admin/v1/rbac/accounts','qa-root',{username:'qa-bad-site',password:'QaPassword!123456789',bindings:[{roleId:reader.id,scope:'sites',siteIds:['999999']}]});assert.equal(badSite.statusCode,400,badSite.body);
   const platformRole=await role('QA platform catalog',['catalog.read']);
   const badScope=await request('POST','/admin/v1/rbac/accounts','qa-root',{username:'qa-bad-scope',password:'QaPassword!123456789',bindings:[{roleId:platformRole.id,scope:'all_sites',siteIds:[]}]});assert.equal(badScope.statusCode,400,badScope.body);
   const stale=await request('PATCH',`/admin/v1/rbac/roles/${reader.id}`,'qa-root',{version:1,name:'Stale overwrite',status:'active',permissions:['site.read']});assert.equal(stale.statusCode,409,stale.body);
  });
  await check('account scope replacement affects existing session and records removed site grants',async()=>{
   const u=await account('qa-rebound',[{roleId:operations.id,scope:'sites',siteIds:['1']}]);const token=await session(u.id,'qa-rebound-token');
   const version=Number((await one(db,'SELECT version FROM admin_user WHERE id=?',[u.id]))!.version);
   await success('PATCH',`/admin/v1/rbac/accounts/${u.id}`,'qa-root',{version,status:'active',bindings:[{roleId:operations.id,scope:'sites',siteIds:['2']}]});
   assert.deepEqual((await success('GET','/admin/v1/resources/sites',token)).items.map((x:{id:string})=>x.id),['2']);
   const audit=await one(db,"SELECT details FROM audit_log WHERE action='rbac.account.update' AND target_id=?",[u.id]);const detail=json(audit!.details) as {before:{bindings:Array<{siteIds:string[]}>};after:{bindings:Array<{siteIds:string[]}>}};assert.deepEqual(detail.before.bindings[0].siteIds,['1']);assert.deepEqual(detail.after.bindings[0].siteIds,['2']);
   const missingDependency=await request('POST','/admin/v1/rbac/roles','qa-root',{name:'Missing dependency',permissions:['order.export']});assert.equal(missingDependency.statusCode,400,missingDependency.body);assert.equal(missingDependency.json().code,'PERMISSION_DEPENDENCY');
  });
  await check('authorization audit records persist without passwords or bearer tokens',async()=>{
   const audit=await rows(db,"SELECT action,details FROM audit_log WHERE action LIKE 'rbac.%'");assert.ok(audit.length>=5);
   const roleChanges=audit.filter(r=>r.action==='rbac.role.update');assert.ok(roleChanges.some(r=>(json(r.details) as {before:{permissions:string[]}}).before.permissions.includes('site.read')),'audit retains permissions removed from a role');
   const serialized=JSON.stringify(audit);for(const secret of ['QaPassword!123456789','NewQaPassword!456','FinalQaPassword!789','qa-scoped-token'])assert.equal(serialized.includes(secret),false);
  });
  await check('concurrent administrators cannot disable each other and leave zero active protected administrators',async()=>{
   const second=await account('qa-second-manager',[{roleId:'1',scope:'platform',siteIds:[]}]);const secondToken=await session(second.id,'qa-second-manager-token');
   const firstVersion=Number((await one(db,'SELECT version FROM admin_user WHERE id=1'))!.version),secondVersion=Number((await one(db,'SELECT version FROM admin_user WHERE id=?',[second.id]))!.version);
   const attempts=await Promise.all([request('PATCH',`/admin/v1/rbac/accounts/${second.id}`,'qa-root',{version:secondVersion,status:'inactive',bindings:[]}),request('PATCH','/admin/v1/rbac/accounts/1',secondToken,{version:firstVersion,status:'inactive',bindings:[]})]);
   assert.equal(attempts.filter(r=>r.statusCode===200).length,1,attempts.map(r=>r.body).join(' | '));assert.ok(attempts.some(r=>[401,403,409].includes(r.statusCode)),attempts.map(r=>r.body).join(' | '));
   const active=await rows(db,"SELECT DISTINCT u.id FROM admin_user u JOIN admin_role_binding b ON b.admin_id=u.id JOIN admin_role r ON r.id=b.role_id WHERE u.status='active' AND r.protected=1 AND r.status='active' AND b.scope='platform'");assert.equal(active.length,1);
   await success('GET','/admin/v1/rbac/accounts',String(active[0].id)==='1'?'qa-root':secondToken);
  });
 }finally{
  await mkdir('qa/evidence/rbac',{recursive:true});await writeFile('qa/evidence/rbac/acceptance.json',JSON.stringify({database:name,restrictedDomainAccounts:true,results},null,2));
  await app.close();await cleanup();
 }
});

test('global approval with zero sites remains durable across reviewer revocation and worker retry',async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();
 app.setErrorHandler((error,_req,reply)=>reply.code(error instanceof Fault?error.status:error.name==='ZodError'?400:500).send({code:error instanceof Fault?error.code:'UNEXPECTED',message:error.message}));
 const {seedRbacAccount}=await import('./rbac-harness.js');const {createPool}=await import('../apps/server/src/core.js');const {executeManagementDecision}=await import('../apps/server/src/management-workflow.js');
 let broken:ReturnType<typeof createPool>|undefined;
 try{
  await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Global merchant owner')");await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'Before approval','development','{}')");
  for(const [id,username]of [['1','qa-global-requester'],['2','qa-global-approver']]){await seedRbacAccount(db,{id,username,permissions:permissionCatalog.map(p=>p.key),protected:true});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(username),id]);}
  await registerAdmin(app,ctx);await app.ready();
  const call=(method:HTTPMethods,url:string,token:string,payload:unknown)=>app.inject({method,url,headers:{authorization:`Bearer ${token}`},payload:payload as never});
  const request=await call('PATCH','/admin/v1/resources/merchants/1','qa-global-requester',{version:1,name:'Approved merchant name'});assert.equal(request.statusCode,200,request.body);const approvalId=request.json().id;
  assert.equal((await rows(db,'SELECT id FROM site')).length,0,'global approval has no arbitrary site fixture');
  const identityPool=ctx.domainPools.identity;broken=createPool('mysql://unavailable:unavailable@127.0.0.1:1/unavailable');ctx.domainPools.identity=broken;
  const decision=await call('POST',`/admin/v1/approvals/${approvalId}/decide`,'qa-global-approver',{decision:'approve',reason:'Approve global resource without a site'});assert.equal(decision.statusCode,200,decision.body);assert.equal(decision.json().status,'approved');assert.equal(decision.json().executionStatus,'retrying');
  ctx.domainPools.identity=identityPool;await broken.end();broken=undefined;
  const approved=await one(db,'SELECT execution_context FROM approval WHERE id=?',[approvalId]);const context=json(approved!.execution_context) as {siteId:unknown;agentId:unknown};assert.equal(context.siteId,null);assert.equal(context.agentId,null);
  const revoked=await call('PATCH','/admin/v1/rbac/accounts/2','qa-global-requester',{version:1,status:'inactive',bindings:[]});assert.equal(revoked.statusCode,200,revoked.body);
  await executeManagementDecision(ctx,approvalId);await executeManagementDecision(ctx,approvalId);
  const merchant=await one(db,'SELECT name,version FROM pay_merchant WHERE id=1');assert.equal(merchant!.name,'Approved merchant name');assert.equal(Number(merchant!.version),2,'replay does not apply approved mutation twice');
  assert.equal((await one(db,'SELECT execution_status FROM approval WHERE id=?',[approvalId]))!.execution_status,'completed');assert.equal((await rows(db,'SELECT command_id FROM identity_management_receipt WHERE command_id=?',[approvalId])).length,1);
 }finally{await app.close();if(broken)await broken.end();await cleanup();}
});
