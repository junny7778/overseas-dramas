import {spawn} from 'node:child_process';
import {readFile,open,mkdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
if(process.env.NODE_ENV==='production')throw new Error('Local verification cannot run in production');
const defaults=parseEnv(await readFile(new URL('../.env.example',import.meta.url),'utf8'));
const port=process.env.IDENTITY_QA_PORT??'3301';
if(!/^\d+$/.test(port)||Number(port)<1024||Number(port)>65535)throw new Error('Invalid local QA port');
const env={...defaults,...process.env,NODE_ENV:'test',DEV_ADAPTERS:'true',ROLE:'api',HOST:'127.0.0.1',PORT:port,MYSQL_URL:process.env.IDENTITY_QA_MYSQL_URL??'mysql://root:drama_local_root@127.0.0.1:23306/drama',REDIS_URL:process.env.IDENTITY_QA_REDIS_URL??'redis://127.0.0.1:16379',QA_SECRET:randomBytes(32).toString('hex'),QA_BASE_URL:`http://127.0.0.1:${port}`,QA_FIXTURE_FILE:process.env.QA_FIXTURE_FILE??'qa/fixture.local.json'};
await mkdir('qa/evidence/agent-isolation',{recursive:true});
const log=await open('qa/evidence/agent-isolation/service.log','w');
const server=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{env,stdio:['ignore',log.fd,log.fd]});
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('QA service exited; see service.log');if(await fetch(`${env.QA_BASE_URL}/healthz`).then(r=>r.ok,()=>false)){ready=true;break}await new Promise(r=>setTimeout(r,100))}if(!ready)throw Error('QA service startup timed out');
 const result=await new Promise(resolve=>{const child=spawn(process.execPath,(process.argv.includes('--assets-edge')?['--import','tsx','--test','qa/assets-edge.acceptance.test.ts']:['--test','--test-name-pattern=ID0|ENT|SITE03|ORD03|ACC02|MEM01|WAL01|LEG01','qa/api.acceptance.test.mjs']),{env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>process.stdout.write(d));child.stderr.on('data',d=>process.stderr.write(d));child.once('exit',resolve)});process.exitCode=result??1;
}finally{server.kill('SIGTERM');await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once('exit',resolve)});await log.close()}
