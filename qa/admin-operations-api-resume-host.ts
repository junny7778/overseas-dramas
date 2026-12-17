import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {configuration,resources,createPool,exec,rows,closeResources,type Context} from '../apps/server/src/core.js';
import {domainTables,type DomainName} from '../apps/server/src/platform/domain-db.js';
import {buildApp} from '../apps/server/src/app.js';
const fixture=JSON.parse(await readFile(new URL('./admin-operations-api-fixture.json',import.meta.url),'utf8'));
const name=fixture.database;if(!/^rbac_qa_\d+_[a-f0-9]+$/.test(name))throw new Error('Only isolated QA databases may be resumed');
const defaults=parseEnv(await readFile(new URL('../.env.example',import.meta.url),'utf8'));
const adminUrl=new URL(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:23306/mysql');const maintenance=createPool(adminUrl.toString());
const databaseUrl=new URL(adminUrl);databaseUrl.pathname='/'+name;
const prior=await rows(maintenance,'SELECT DISTINCT User name FROM mysql.tables_priv WHERE Db=?',[name]);
const users=prior.map(r=>String(r.name)).filter(n=>/^rq[a-f0-9]+_\w+$/.test(n));
const config=configuration({...defaults,NODE_ENV:'test',MYSQL_URL:databaseUrl.toString(),REDIS_URL:'redis://127.0.0.1:16379/14',CLICKHOUSE_DATABASE:name,ADMIN_ORIGINS:'http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5176,http://localhost:5176'});
const base=resources(config);await Promise.all([...new Set([base.db,...Object.values(base.domainPools),...Object.values(base.readPools),...(base.maintenanceDb?[base.maintenanceDb]:[])])].map(p=>p.end()));
const db=createPool(databaseUrl.toString());const ctx:Context={...base,db,domainPools:{},readPools:{},maintenanceDb:undefined};
try{
 const prefix=`rq${randomBytes(5).toString('hex')}_`,password=randomBytes(24).toString('hex');
 const views=await rows(db,"SELECT TABLE_NAME name FROM information_schema.VIEWS WHERE TABLE_SCHEMA=? AND TABLE_NAME LIKE 'v_analytics_%'",[name]);
 for(const [domain,tables]of Object.entries(domainTables)){
  const user=prefix+domain;await exec(maintenance,'CREATE USER ?@? IDENTIFIED BY ?',[user,'%',password]);users.push(user);
  for(const table of tables)await exec(maintenance,`GRANT SELECT,INSERT,UPDATE,DELETE ON \`${name}\`.\`${table}\` TO ?@?`,[user,'%']);
  if(domain!=='job')await exec(maintenance,`GRANT INSERT ON \`${name}\`.job TO ?@?`,[user,'%']);
  if(domain!=='admin')await exec(maintenance,`GRANT INSERT ON \`${name}\`.audit_log TO ?@?`,[user,'%']);
  if(domain==='analytics')for(const view of views)await exec(maintenance,`GRANT SELECT ON \`${name}\`.\`${view.name}\` TO ?@?`,[user,'%']);
  const url=new URL(databaseUrl);url.username=user;url.password=password;ctx.domainPools[domain as DomainName]=createPool(url.toString());
 }
 await ctx.redis.connect();const app=await buildApp(ctx);await app.listen({host:'127.0.0.1',port:3305});console.log('Resumed isolated operations API on 3305, existing business records retained');
 await new Promise<void>(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});await app.close();
 await ctx.clickhouse.command({query:`DROP DATABASE ${name}`});
}finally{await closeResources(ctx);for(const user of users)await exec(maintenance,'DROP USER IF EXISTS ?@?',[user,'%']);await exec(maintenance,`DROP DATABASE \`${name}\``);await maintenance.end();}
