import {readFileSync,writeFileSync} from 'node:fs';
import {buildApp} from '../apps/server/src/app.js';
import {configuration,resources,exec,hash,token,closeResources} from '../apps/server/src/core.js';
const example=Object.fromEntries(readFileSync('.env.example','utf8').split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>{const at=line.indexOf('=');return[line.slice(0,at),line.slice(at+1)];}));
// This harness can only target the disposable promotion QA database.
for(const key of Object.keys(process.env))if(key.startsWith('MYSQL_')||key==='ENFORCE_DOMAIN_DB')delete process.env[key];
const env={...example,NODE_ENV:'test',MYSQL_URL:'mysql://root:drama_local_root@127.0.0.1:23306/promotion_flow_qa',REDIS_URL:'redis://127.0.0.1:16379/14',PORT:'3300',HOST:'127.0.0.1',PUBLIC_API_URL:'http://127.0.0.1:3300',DEV_ADAPTERS:'true'};
const ctx=resources(configuration(env));await ctx.redis.connect();
const adminToken=token();await exec(ctx.db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5001,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR))',[hash(adminToken)]);
writeFileSync('/tmp/drama-promotion-qa/admin-token',adminToken,{mode:0o600});
const app=await buildApp(ctx);await app.listen({host:'127.0.0.1',port:3300});
process.stdout.write('Promotion isolated QA API ready on 3300\n');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{void app.close().then(()=>closeResources(ctx)).finally(()=>process.exit(0));});
