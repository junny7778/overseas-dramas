import {writeFile,unlink} from 'node:fs/promises';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
import {exec,passwordHash} from '../apps/server/src/core.js';
import {buildApp} from '../apps/server/src/app.js';
import {isolatedRbacDatabase} from './rbac-harness.js';
const {ctx,db,cleanup}=await isolatedRbacDatabase();
const fixture=new URL('./rbac-browser-fixture.json',import.meta.url);
try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'验收代理商')");
 for(const sid of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[sid,`rbac-ui-${sid}.local`,`rbac-ui-${sid}`,`验收站点 ${sid}`]);
 for(const p of permissionCatalog)await exec(db,'INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES(?,?,?)',[p.key,p.label,JSON.stringify(p.scopes)]);
 await exec(db,"INSERT INTO admin_role(id,name,protected) VALUES(1,'验收系统管理员',1),(2,'全部站点只读',0),(3,'A 站运营',0),(4,'B 站财务',0)");
 for(const p of permissionCatalog)await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(1,?)',[p.key]);
 for(const [rid,keys]of [[2,['site.read']],[3,['site.read','site.config.read','site.config.edit']],[4,['finance.read']]]as const)for(const key of keys)await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(?,?)',[rid,key]);
 const password='RbacAcceptance!123456';
 for(const [id,name]of [[1,'rbac-manager'],[2,'rbac-viewer'],[3,'rbac-mixed']]as const)await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids,rbac_migrated) VALUES(?,?,?,'rbac','[]',1)",[id,name,passwordHash(password)]);
 await exec(db,"INSERT INTO admin_role_binding(id,admin_id,role_id,scope) VALUES(1,1,1,'platform'),(2,1,1,'all_sites'),(3,2,2,'all_sites'),(4,3,3,'sites'),(5,3,4,'sites')");
 await exec(db,'INSERT INTO admin_role_binding_site(binding_id,site_id) VALUES(4,1),(5,2)');
 const app=await buildApp(ctx);await app.listen({host:'127.0.0.1',port:3301});
 await writeFile(fixture,JSON.stringify({api:'http://127.0.0.1:3301',password,manager:'rbac-manager',viewer:'rbac-viewer',mixed:'rbac-mixed'}),{mode:0o600});
 await writeFile('qa/evidence/system-management-2026-10-28/host.pid',String(process.pid));
 process.stdout.write('Isolated RBAC browser API listening on 3301; credentials in qa/rbac-browser-fixture.json\n');
 await new Promise<void>(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});await app.close();
}finally{await unlink(fixture).catch(()=>{});await cleanup();}
