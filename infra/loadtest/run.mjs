import{spawn,execFileSync}from'node:child_process';
import{readFile,writeFile,mkdir}from'node:fs/promises';
import{resolve,dirname,isAbsolute}from'node:path';
import{fileURLToPath}from'node:url';
import{randomUUID}from'node:crypto';
import{createInterface}from'node:readline';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),profile=process.argv[2]||'smoke',env=process.env;
if(!['smoke','acceptance5000','survival10000'].includes(profile))throw Error('Invalid profile');
if(!env.LOAD_USERS_FILE||!isAbsolute(env.LOAD_USERS_FILE))throw Error('LOAD_USERS_FILE absolute identity fixture required');
const users=JSON.parse(await readFile(env.LOAD_USERS_FILE));if(!Array.isArray(users)||!users.length)throw Error('Nonempty identity array required');
if(profile!=='smoke'&&(!env.LOAD_ASG_CONFIG||!isAbsolute(env.LOAD_ASG_CONFIG)||env.LOAD_CONFIRM_CAPACITY!=='I_OWN_THIS_TEST_ENVIRONMENT'))throw Error('Capacity runs require explicit authorization and private LOAD_ASG_CONFIG for real serving-capacity observation');
const output=resolve(env.LOAD_OUTPUT_DIR||'qa/evidence/loadtest');await mkdir(output,{recursive:true});
const container=`drama-k6-${randomUUID()}`,args=['run','--rm','--name',container,'--user',`${process.getuid()}:${process.getgid()}`,'--network',env.LOAD_DOCKER_NETWORK||'host','-v',`${root}/infra:/scripts:ro`,'-v',`${env.LOAD_USERS_FILE}:/fixtures/users.json:ro`,'-v',`${output}:/output`];
for(const key of ['API_BASE','SITE_HOST','APP_ID','DRAMA_ID','FREE_EPISODE_ID','PRODUCT_ID','LOAD_SOURCE_IPS','LOAD_CONFIRM_CAPACITY'])if(env[key])args.push('-e',key);
args.push('-e',`LOAD_PROFILE=${profile}`,'-e','LOAD_USERS_FILE=/fixtures/users.json','-e',`LOAD_RUN_ID=${randomUUID()}`,'-e','LOAD_SUMMARY_FILE=/output/summary.json',env.LOAD_K6_IMAGE||'grafana/k6:1.3.0','run','/scripts/loadtest.js');
let observer,load;const events=[];let timer;
try{
 let observed=Promise.resolve();
 if(profile!=='smoke'){
  observer=spawn('python3',[resolve(root,'infra/loadtest/watch-asg.py'),env.LOAD_ASG_CONFIG],{env,stdio:['pipe','pipe','inherit']});
  let baselineReady,baselineFailed;const ready=new Promise((ok,no)=>{baselineReady=ok;baselineFailed=no;timer=setTimeout(()=>no(Error('ASG baseline readiness timeout')),60000)});
  observed=new Promise((ok,no)=>{observer.once('error',no);observer.once('exit',code=>code===0?ok():no(Error(`Real ASG capacity observation failed (${code})`)))});observed.catch(baselineFailed);
  const lines=createInterface({input:observer.stdout});lines.on('line',line=>{try{const event=JSON.parse(line);events.push(event);process.stdout.write(`[asg] ${line}\n`);if(event.event==='baseline_ready'){clearTimeout(timer);baselineReady();}if(event.event==='observation_failed')baselineFailed(Error(event.reason));}catch{baselineFailed(Error('Invalid ASG observer response'))}});
  await ready;observer.stdin.end('START\n');
 }
 const loaded=new Promise((ok,no)=>{load=spawn('docker',args,{env,stdio:'inherit'});load.once('error',no);load.once('exit',code=>code===0?ok():no(Error(`Real k6 failed (${code})`)))});
 await Promise.all([loaded,observed]);
}finally{
 clearTimeout(timer);if(load&&load.exitCode===null)load.kill('SIGTERM');if(observer&&observer.exitCode===null)observer.kill('SIGTERM');
 try{execFileSync('docker',['rm','-f',container],{stdio:'ignore'})}catch{}
 if(events.length)await writeFile(resolve(output,'asg-events.json'),JSON.stringify(events,null,2)+'\n');
}
