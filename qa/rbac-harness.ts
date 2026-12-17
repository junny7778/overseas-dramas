import {readFile,readdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {configuration,resources,createPool,exec,rows,closeResources,type Context} from '../apps/server/src/core.js';
import {domainTables,type DomainName} from '../apps/server/src/platform/domain-db.js';

/** Creates and destroys only uniquely named QA resources, never the development database/users. */
export async function isolatedRbacDatabase(){
 const defaults=parseEnv(await readFile(new URL('../.env.example',import.meta.url),'utf8'));
 const name=`rbac_qa_${Date.now()}_${randomBytes(3).toString('hex')}`;
 const adminUrl=new URL(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:13306/mysql');
 const maintenance=createPool(adminUrl.toString());
 const users:string[]=[];
 let ctx:Context|undefined;
 await exec(maintenance,`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
 const databaseUrl=new URL(adminUrl);databaseUrl.pathname='/'+name;
 const db=createPool(databaseUrl.toString());
 async function cleanup(){
  if(ctx)await closeResources(ctx);else await db.end();
  for(const user of users)await exec(maintenance,'DROP USER IF EXISTS ?@?', [user,'%']);
  await exec(maintenance,`DROP DATABASE \`${name}\``);await maintenance.end();
 }
 try{
  const root=new URL('../apps/server/migrations/',import.meta.url);
  for(const migration of (await readdir(root)).filter(x=>x.endsWith('.sql')).sort()){
   const source=await readFile(new URL(migration,root),'utf8');
   for(const statement of source.split(';').map(x=>x.trim()).filter(Boolean))await exec(db,statement);
  }
  const config=configuration({...defaults,NODE_ENV:'test',MYSQL_URL:databaseUrl.toString(),REDIS_URL:process.env.RBAC_QA_REDIS_URL??'redis://127.0.0.1:16379/14'});
  const base=resources(config);
  // resources() may discover environment-owned pools. Close them before using isolated pools.
  await Promise.all([...new Set([base.db,...Object.values(base.domainPools),...Object.values(base.readPools),...(base.maintenanceDb?[base.maintenanceDb]:[])])].map(p=>p.end()));
  ctx={...base,db,domainPools:{},readPools:{},maintenanceDb:undefined};
  const prefix=`rq${randomBytes(5).toString('hex')}_`,password=randomBytes(24).toString('hex');
  const views=await rows(db,"SELECT TABLE_NAME name FROM information_schema.VIEWS WHERE TABLE_SCHEMA=? AND TABLE_NAME LIKE 'v_analytics_%'",[name]);
  for(const [domain,tables]of Object.entries(domainTables)){
   const user=prefix+domain;await exec(maintenance,'CREATE USER ?@? IDENTIFIED BY ?',[user,'%',password]);users.push(user);
   for(const table of tables)await exec(maintenance,`GRANT SELECT,INSERT,UPDATE,DELETE ON \`${name}\`.\`${table}\` TO ?@?`,[user,'%']);
   if(domain!=='job')await exec(maintenance,`GRANT INSERT ON \`${name}\`.job TO ?@?`,[user,'%']);
   if(domain!=='admin')await exec(maintenance,`GRANT INSERT ON \`${name}\`.audit_log TO ?@?`,[user,'%']);
   if(domain==='analytics')for(const view of views)await exec(maintenance,`GRANT SELECT ON \`${name}\`.\`${view.name}\` TO ?@?`,[user,'%']);
   const url=new URL(databaseUrl);url.username=user;url.password=password;
   ctx.domainPools[domain as DomainName]=createPool(url.toString());
  }
  await ctx.redis.connect();
  return {ctx,db,name,cleanup};
 }catch(error){await cleanup();throw error;}
}

export async function seedRbacAccount(db:import('../apps/server/src/core.js').Sql,args:{id:string;username:string;permissions:string[];siteIds?:string[];allSites?:boolean;protected?:boolean}){
 const {permissionCatalog}=await import('../packages/contracts/src/rbac.js');
 for(const p of permissionCatalog)await exec(db,'INSERT IGNORE INTO admin_permission(permission_key,label,scopes) VALUES(?,?,?)',[p.key,p.label,JSON.stringify(p.scopes)]);
 await exec(db,"INSERT INTO admin_user(id,username,password_hash,role,site_ids,rbac_migrated) VALUES(?,?,'unused','rbac','[]',1)",[args.id,args.username]);
 await exec(db,'INSERT INTO admin_role(id,name,protected) VALUES(?,?,?)',[args.id,'QA '+args.username,!!args.protected]);
 for(const permission of args.permissions)await exec(db,'INSERT INTO admin_role_permission(role_id,permission_key) VALUES(?,?)',[args.id,permission]);
 let n=0;
 for(const scope of ['platform',args.allSites?'all_sites':'sites']as const){
  if(!args.permissions.some(key=>permissionCatalog.some(p=>p.key===key&&p.scopes.includes(scope))))continue;
  if(scope==='sites'&&!args.siteIds?.length)continue;
  const binding=String(BigInt(args.id)*10n+BigInt(++n));await exec(db,'INSERT INTO admin_role_binding(id,admin_id,role_id,scope) VALUES(?,?,?,?)',[binding,args.id,args.id,scope]);
  if(scope==='sites')for(const sid of args.siteIds??[])await exec(db,'INSERT INTO admin_role_binding_site(binding_id,site_id) VALUES(?,?)',[binding,sid]);
 }
}
