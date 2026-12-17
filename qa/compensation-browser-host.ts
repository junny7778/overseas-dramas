import {writeFile,unlink} from 'node:fs/promises';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
import {exec,passwordHash,hash,rows} from '../apps/server/src/core.js';
import {buildApp} from '../apps/server/src/app.js';
import {executeManagementDecision} from '../apps/server/src/management-workflow.js';
import {isolatedRbacDatabase} from './rbac-harness.js';
const {ctx,db,cleanup}=await isolatedRbacDatabase();const fixture=new URL('./compensation-browser-fixture.json',import.meta.url);
let timer:ReturnType<typeof setInterval>|undefined;let running=false;
try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'补偿验收代理商'),(2,'独立代理商')");
 for(const sid of [1,2,3])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,published_version,status) VALUES(?,?,?,?,?,'','{}','{}',1,'active')",[sid,sid===3?2:1,`comp-ui-${sid}.local`,`comp-ui-${sid}`,`补偿验收站点 ${sid}`]);
 for(const pid of [1,2]){await exec(db,"INSERT INTO person(id,public_id,nickname,agent_id) VALUES(?,?,?,?)",[pid,pid+1000,`补偿用户 ${pid}`,pid]);await exec(db,'INSERT INTO wallet(person_id,balance) VALUES(?,?)',[pid,pid===1?20:0]);}
 await exec(db,"INSERT INTO coin_lot(id,person_id,kind,amount,remaining,source_type,source_id,site_id,agent_id) VALUES(1,1,'paid',20,20,'qa_fixture','initial-balance',1,1)");
 for(const [sid,pid]of [[1,1],[2,1],[3,2]])await exec(db,'INSERT INTO site_user(id,site_id,person_id,openid) VALUES(?,?,?,?)',[sid,sid,pid,'comp-open-'+sid]);
 for(const p of permissionCatalog)await exec(db,'INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES(?,?,?)',[p.key,p.label,JSON.stringify(p.scopes)]);
 await exec(db,"INSERT INTO admin_role(id,name,protected) VALUES(1,'申请岗位',0),(2,'审批岗位',0),(3,'只读岗位',0)");
 for(const [rid,keys]of [[1,['person.read','person.assets.read','person.coin-grant.request','person.member-grant.request','person.adjust.request','site.read','approval.read']],[2,['person.read','person.assets.read','site.read','approval.read','approval.coin_grant.decide','approval.member_grant.decide']],[3,['person.read','site.read']]]as const)for(const key of keys)await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(?,?)',[rid,key]);
 const password='CompensationQA!123456';
 for(const [id,name]of [[1,'comp-requester'],[2,'comp-reviewer'],[3,'comp-reader']]as const){await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids,rbac_migrated) VALUES(?,?,?,'rbac','[]',1)",[id,name,passwordHash(password)]);await exec(db,"INSERT INTO admin_role_binding(id,admin_id,role_id,scope) VALUES(?,?,?,'sites'),(?,?,?,'platform')",[id,id,id,id+10,id,id]);await exec(db,'INSERT INTO admin_role_binding_site(binding_id,site_id) VALUES(?,1),(?,2)',[id,id]);}
 const userToken='compensation-qa-user-session';await ctx.redis.set('session:'+hash(userToken),JSON.stringify({personId:'1',siteId:'1',openid:'comp-open-1'}),{EX:86400});await exec(db,'INSERT INTO session(token_hash,person_id,site_id,openid,expires_at) VALUES(?,1,1,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))',[hash(userToken),'comp-open-1']);
 const app=await buildApp(ctx);await app.listen({host:'127.0.0.1',port:3302});
 timer=setInterval(()=>{if(running)return;running=true;void(async()=>{for(const row of await rows(db,"SELECT id FROM approval WHERE status='approved' AND execution_status IN ('pending','retrying')"))await executeManagementDecision(ctx,String(row.id));})().catch(error=>process.stderr.write(String(error)+'\n')).finally(()=>{running=false;});},300);
 await writeFile(fixture,JSON.stringify({api:'http://127.0.0.1:3302',password,requester:'comp-requester',reviewer:'comp-reviewer',reader:'comp-reader',personId:'1',userToken}),{mode:0o600});process.stdout.write('Compensation isolated browser API 3302 ready\n');await new Promise<void>(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});if(timer)clearInterval(timer);while(running)await new Promise(resolve=>setTimeout(resolve,50));await app.close();
}finally{await ctx.redis.del('session:'+hash('compensation-qa-user-session')).catch(()=>{});if(timer)clearInterval(timer);await unlink(fixture).catch(()=>{});await cleanup();}
