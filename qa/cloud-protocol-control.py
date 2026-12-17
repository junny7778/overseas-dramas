#!/usr/bin/env python3
import base64,datetime,hashlib,hmac,http.server,json,os,stat,subprocess,sys,tempfile,threading,time,urllib.parse
from pathlib import Path
work=Path(tempfile.mkdtemp(prefix='qa-cloud-',dir='/tmp'));calls=[];mode='ok';signature_errors=[];complete_count=0;bound={};ciphertexts={};scenario=sys.argv[1]
secret_id='QA-TEMP-ID';secret_key='QA-TEMP-KEY-NEVER-LOG';sts='QA-STS-TOKEN-NEVER-LOG';marker='QA-PLAINTEXT-NEVER-LOG'
image='registry.invalid/drama@sha256:'+'a'*64
runtime_values={'NODE_ENV':'production','DEV_ADAPTERS':'false','ENFORCE_DOMAIN_DB':'true','MYSQL_URL':'mysql://job:fixture@mysql.invalid/drama','REDIS_URL':'redis://redis.invalid:6379','CLICKHOUSE_URL':'https://ch.invalid','PUBLIC_API_URL':'https://api.invalid','ADMIN_ORIGINS':'https://admin.invalid','PHONE_KEY':'a'*64,'PHONE_HASH_KEY':marker+'-hash-secret-123456','CDN_SIGNING_KEY':marker+'-cdn-secret-123456','TRUSTED_PROXY_CIDRS':'10.1.0.0/16'}
for domain in ['identity','assets','catalog','engagement','admin','job','analytics']:runtime_values['MYSQL_'+domain.upper()+'_URL']='mysql://'+domain+':fixture@mysql.invalid/drama'
runtime=('\n'.join(k+'='+v for k,v in runtime_values.items())+'\n').encode()
plain={'runtime.env':runtime,'desired-release.json':json.dumps({'image':image}).encode(),'clb.json':json.dumps({'region':'ap-guangzhou','loadBalancerId':'lb-fixture','instanceId':'ins-untrusted','credentialsFile':'/untrusted','drainSeconds':30,'targets':[{'listenerId':'lbl-api','locationId':'loc-api','port':8080,'weight':10},{'listenerId':'lbl-ingest','locationId':'loc-ingest','port':8081,'weight':10}]}).encode()}
def hashed(x):return hashlib.sha256(x).hexdigest()
def sign(key,value):return hmac.new(key,value.encode(),hashlib.sha256).digest()
def verify(headers,raw):
 host=headers['Host'];service=host.split('.')[0];stamp=headers['X-TC-Timestamp'];date=datetime.datetime.fromtimestamp(int(stamp),datetime.timezone.utc).strftime('%Y-%m-%d');scope=f'{date}/{service}/tc3_request'
 canonical='POST\n/\n\ncontent-type:application/json; charset=utf-8\nhost:'+host+'\n\ncontent-type;host\n'+hashed(raw)
 key=sign(sign(sign(('TC3'+secret_key).encode(),date),service),'tc3_request');signature=hmac.new(key,('TC3-HMAC-SHA256\n'+stamp+'\n'+scope+'\n'+hashed(canonical.encode())).encode(),hashlib.sha256).hexdigest()
 assert headers['Authorization']==f'TC3-HMAC-SHA256 Credential={secret_id}/{scope}, SignedHeaders=content-type;host, Signature={signature}'
 assert headers['X-TC-Token']==sts;assert headers['X-TC-Region']=='ap-guangzhou';assert abs(int(stamp)-time.time())<300
 return service
class Handler(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def answer(self,body,status=200):
  data=body.encode()if isinstance(body,str)else json.dumps(body).encode();self.send_response(status);self.end_headers();self.wfile.write(data)
 def do_GET(self):
  calls.append({'method':'GET','path':self.path})
  if self.path.endswith('instance-id'):return self.answer('ins-fixture')
  if self.path.endswith('placement/region'):return self.answer('ap-guangzhou')
  if self.path.endswith('as-group-id'):return self.answer('asg-fixture')
  if self.path.endswith('cam/security-credentials/drama-fixture'):
   return self.answer({'Code':'Success','TmpSecretId':secret_id,'TmpSecretKey':secret_key,'Token':sts,'ExpiredTime':int(time.time())+(10 if mode=='expired-credentials'else 3600)})
  self.answer('not found',404)
 def do_POST(self):
  global complete_count
  raw=self.rfile.read(int(self.headers['Content-Length']))
  if self.path.startswith('/v2/index.php'):
   params={k:v[0]for k,v in urllib.parse.parse_qs(raw.decode()).items()};signature=params.pop('Signature');canonical='POST'+self.headers['Host']+'/v2/index.php?'+'&'.join(k.replace('_','.')+'='+params[k]for k in sorted(params));assert signature==base64.b64encode(hmac.new(secret_key.encode(),canonical.encode(),hashlib.sha256).digest()).decode();assert params['Token']==sts;calls.append({'method':'POST','action':params['Action'],'payload':params})
   if params['Action']=='ReceiveMessage':return self.answer({'code':0,'msgBody':json.dumps(bridge_event,separators=(',',':')),'receiptHandle':'latest-private-handle'})
   assert params['Action']=='DeleteMessage'and params['receiptHandle']=='latest-private-handle';return self.answer({'code':0})
  payload=json.loads(raw);action=self.headers.get('X-TC-Action');
  try:service=verify(self.headers,raw)
  except Exception as e:signature_errors.append(type(e).__name__);return self.answer({'Response':{'Error':{'Code':'AuthFailure'}}},403)
  calls.append({'method':'POST','service':service,'action':action,'payload':payload})
  response={'RequestId':'qa-request'}
  if action=='DescribeTopics':
   response['Topics']=[{'TopicId':'00000000-0000-0000-0000-000000000002','LogsetId':'00000000-0000-0000-0000-000000000099'if mode=='cls-topic-mismatch'else'00000000-0000-0000-0000-000000000001','Status':True}]
  elif action=='DescribeMachineGroups':response['MachineGroups']=[{'GroupId':'00000000-0000-0000-0000-000000000003'}]
  elif action=='CreateConfig':response['ConfigId']='00000000-0000-0000-0000-000000000004'
  elif action=='ModifyIndex':
   if mode in ['cls-index-fail','cls-new-index']:response['Error']={'Code':'AuthFailure'if mode=='cls-index-fail'else'ResourceNotFound.IndexNotExist'}
  elif action in ['CreateIndex','ApplyConfigToMachineGroup']:pass
  elif action=='DescribeAutoScalingInstances':
   cycle=len([c for c in calls if c.get('action')==action]);ids=['ins-peer1','ins-peer2']+(['ins-new']if cycle>1 else[]);response['AutoScalingInstanceSet']=[{'InstanceId':i,'AutoScalingGroupId':'asg-fixture','LifeCycleState':'IN_SERVICE','HealthStatus':'HEALTHY'}for i in ids];response['TotalCount']=len(ids)
  elif action=='RunCommand':
   assert payload['InstanceIds']==['ins-fixture'];assert payload['EnableParameter']and not payload['SaveCommand'];content=base64.b64decode(payload['Content']).decode();assert '{{tat-hidden:event}}'in content;assert 'qa-secret-token'not in content;assert json.loads(base64.b64decode(json.loads(payload['Parameters'])['event']))==bridge_event;response['InvocationId']='inv-fixture'
  elif action=='DescribeInvocationTasks':
   response['InvocationTaskSet']=[{'InvocationId':'inv-other','InstanceId':'ins-other','TaskStatus':'SUCCESS','TaskResult':{'ExitCode':0}},{'InvocationId':'inv-fixture','InstanceId':'ins-fixture','TaskStatus':'FAILED'if mode=='bridge-failure'else'SUCCESS','TaskResult':{'ExitCode':1 if mode=='bridge-failure'else 0}}]
  elif action=='GetMonitorData':
   now=int(time.time());end=now-now%3600
   if payload['Period']==3600:
    stamps=[end-3600]+[end-3600-i*86400 for i in range(1,8)];values=[70]+[10*i for i in range(1,8)]
    if mode=='monitor-incomplete':stamps.pop();values.pop()
   else:stamps=[now-30];values=[42]
   response['DataPoints']=[{'Timestamps':stamps,'Values':values}]
  elif action=='Encrypt':
   if mode=='kms-fail':return self.answer({'Response':{'RequestId':'qa-request','Error':{'Code':'AuthFailure'}}})
   assert payload['KeyId']=='key-fixture';value=base64.b64decode(payload['Plaintext']);assert len(value)<=4096;aad=json.loads(payload['EncryptionContext']);name='cipher-'+str(len(ciphertexts));ciphertexts[name]=(value,aad);response.update({'CiphertextBlob':name,'KeyId':'key-fixture'})
  elif action=='Decrypt':
   if mode=='kms-fail':response['Error']={'Code':'AuthFailure','Message':marker}
   else:
    name=payload['CiphertextBlob']
    if name in ciphertexts:value,aad=ciphertexts[name];assert json.loads(payload['EncryptionContext'])==aad
    else:value=plain[name];assert json.loads(payload['EncryptionContext'])=={'file':name,'scope':'qa'}
    response.update({'Plaintext':base64.b64encode(value).decode(),'KeyId':'key-fixture'})
  elif action=='CompleteLifecycleAction':
   complete_count+=1
   if mode in ['completion-unproven','completion-proven']:response['Error']={'Code':'ResourceUnavailable.LifecycleActionResultHasSet'}
  elif action=='DescribeAutoScalingActivities':
   response['ActivitySet']=[]if mode=='completion-unproven'else[{'ActivityId':'asa-terminate','AutoScalingGroupId':'asg-fixture','LifecycleActionResultSet':[{'LifecycleHookId':'ash-terminate','InstanceId':'ins-fixture','LifecycleActionResult':'CONTINUE','ResultReason':'CALL_INTERFACE'}]}]
  elif action in ['DisableAutoScalingGroup','DescribeTaskStatus']:response.update({'Status':0})
  elif action=='DescribeTargets':
   loc=payload['Filters'][0]['Values'][0];port=8080 if loc=='loc-api'else 8081
   response['Listeners']=[{'ListenerId':payload['ListenerIds'][0],'Rules':[{'LocationId':loc,'Targets':[{'InstanceId':'ins-fixture','Port':port,'Weight':10}]if bound.get(loc)else[]}]}]
  elif action=='DescribeTargetHealth':
   loc=payload['LocationIds'][0];port=8080 if loc=='loc-api'else 8081;targets=[{'TargetId':'ins-peer','Port':port,'HealthStatus':True,'Weight':10}]
   if scenario.startswith('asg-'):
    cycle=len([c for c in calls if c.get('action')=='DescribeAutoScalingInstances']);targets=[{'TargetId':i,'Port':port,'HealthStatus':True,'Weight':10}for i in ['ins-peer1','ins-peer2']];targets.append({'TargetId':'ins-new','Port':port,'HealthStatus':True,'Weight':10 if cycle>=3 and scenario=='asg-ready'else 0})
   elif bound.get(loc):targets.append({'TargetId':'ins-fixture','Port':port,'HealthStatus':True,'Weight':10})
   response['LoadBalancers']=[{'LoadBalancerId':'lb-fixture','Listeners':[{'ListenerId':payload['ListenerIds'][0],'Rules':[{'LocationId':loc,'Targets':targets}]}]}]
  elif action in ['RegisterTargets','ModifyTargetWeight','DeregisterTargets']:bound[payload['LocationId']]=action!='DeregisterTargets'
  else:raise AssertionError(action)
  self.answer({'Response':response})
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
env={**os.environ,'DRAMA_METADATA_ENDPOINT':base+'/latest/meta-data/','DRAMA_KMS_ENDPOINT':base+'/','DRAMA_AS_ENDPOINT':base+'/','DRAMA_CLB_ENDPOINT':base+'/','DRAMA_TAT_ENDPOINT':base+'/','DRAMA_CMQ_ENDPOINT':base+'/v2/index.php','DRAMA_MONITOR_ENDPOINT':base+'/','DRAMA_CLS_ENDPOINT':base+'/','QA_CLOUD_WORK':str(work),'PYTHONDONTWRITEBYTECODE':'1'}
def private(name,data):
 p=work/name;p.write_text(json.dumps(data)if isinstance(data,dict)else data);p.chmod(0o600);return p
def manifest():return {'role':'app','region':'ap-guangzhou','camRole':'drama-fixture','files':[{'name':name,'sha256':hashed(data),'chunks':[{'ciphertextBlob':name,'keyId':'key-fixture','encryptionContext':{'file':name,'scope':'qa'}}]}for name,data in plain.items()]}
config=private('provision.json',manifest());output=work/'provided'
def run(script,*args,override=None,stdin=None):
 r=subprocess.run([sys.executable,'-B','/deployment/'+script,*map(str,args)],env={**env,**(override or{})},capture_output=True,text=True,input=stdin,timeout=90)
 for value in [secret_key,sts,marker]:assert value not in r.stdout+r.stderr,'sensitive value reached CLI output'
 return r

def provision():
 r=run('provision.py','--config',config,'--output-dir',output)
 if r.returncode: print('provision diagnostic: '+r.stderr,file=sys.stderr)
 return r
def current():return(output/'current').resolve()
def verified_generation():
 assert(output/'current').is_symlink();g=current();assert stat.S_IMODE(g.stat().st_mode)==0o700
 for p in g.iterdir():assert p.stat().st_uid==0 and stat.S_IMODE(p.stat().st_mode)==0o600
 clb=json.loads((g/'clb.json').read_text());assert clb['instanceId']=='ins-fixture'and clb['camRole']=='drama-fixture';assert clb['credentialsFile']==str(g/'tencentcloud.json');assert(g/'runtime.env').read_bytes()==plain['runtime.env'];return g
# Workload substitutes retain the production Python orchestration and actual cloud protocol adapters.
fake=r'''import json,os,sys
from pathlib import Path
w=Path(os.environ['QA_CLOUD_WORK']);kind=Path(sys.argv[0]).name;args=sys.argv[1:]
with(w/'workload').open('a')as f:f.write(json.dumps({'kind':kind,'args':args})+'\n')
'''
for name in ['docker','clb','health']:
 p=work/name;p.write_text('#!'+sys.executable+'\n'+fake);p.chmod(0o700)
env.update({'DRAMA_DOCKER_BIN':str(work/'docker'),'DRAMA_CLB_HOOK':str(work/'clb'),'DRAMA_HEALTH_HOOK':str(work/'health')})
lifecycle_config=private('lifecycle.json',{'region':'ap-guangzhou','camRole':'drama-fixture','autoScalingGroupId':'asg-fixture','launchHookId':'ash-launch','terminateHookId':'ash-terminate','heartbeatTimeout':300,'provisionConfig':str(config),'provisionDir':str(output),'releaseState':str(work/'release')});life_state=work/'life'
def event(transition='INSTANCE_LAUNCHING',**overrides):
 launch=transition=='INSTANCE_LAUNCHING';return {'Service':'Tencent Cloud Auto Scaling','Time':datetime.datetime.now(datetime.timezone.utc).isoformat(),'ActivityId':'asa-launch'if launch else'asa-terminate','AutoScalingGroupId':'asg-fixture','LifecycleHookId':'ash-launch'if launch else'ash-terminate','InstanceId':'ins-fixture','LifecycleActionToken':'qa-secret-token-launch'if launch else'qa-secret-token-terminate','LifecycleTransition':transition,**overrides}
def lifecycle(data):return run('lifecycle.py','--config',lifecycle_config,'--event',private('event.json',data),'--state-dir',life_state)
def workload():return[json.loads(l)for l in(work/'workload').read_text().splitlines()]if(work/'workload').exists()else[]
def lifecycle_records():return[json.loads(p.read_text())for p in life_state.glob('*.json')]
try:
 if scenario=='provision':
  r=provision();assert r.returncode==0,r.stderr;g=verified_generation();assert any(c.get('action')=='Decrypt'for c in calls)
  assert all(c['payload']['EncryptionContext']for c in calls if c.get('action')=='Decrypt')
 elif scenario=='rotation-failure':
  assert provision().returncode==0;before=current();before_bytes=(before/'runtime.env').read_bytes();mode='kms-fail';assert provision().returncode!=0;assert current()==before;mode='ok'
  m=manifest();m['files'][0]['sha256']='0'*64;private('provision.json',m);assert provision().returncode!=0;assert current()==before;assert(before/'runtime.env').read_bytes()==before_bytes
 elif scenario=='rotation-and-expiry':
  assert provision().returncode==0;old=current();plain['runtime.env']+=b'ROTATION=2\n';private('provision.json',manifest());assert provision().returncode==0;new=verified_generation();assert new!=old;assert(old/'runtime.env').read_bytes()!=plain['runtime.env'];before_calls=len([c for c in calls if c['method']=='POST']);mode='expired-credentials';assert provision().returncode!=0;assert current()==new;assert len([c for c in calls if c['method']=='POST'])==before_calls
 elif scenario=='launch-idempotent':
  data=event();r=lifecycle(data);assert r.returncode==0,r.stderr;before_work=workload();before_complete=complete_count;assert lifecycle(data).returncode==0;assert workload()==before_work;assert complete_count==before_complete==1;records=lifecycle_records();assert len(records)==1 and records[0]['phase']=='completed'and records[0]['lastHeartbeat']>0
 elif scenario=='termination-recovery':
  assert lifecycle(event()).returncode==0;(work/'workload').write_text('');data=event('INSTANCE_TERMINATING');mode='completion-unproven';r=lifecycle(data);assert r.returncode!=0;before=workload();names=[(e['kind'],e['args'][0])for e in before];assert names[0:2]==[('clb','check-capacity'),('clb','detach')];assert len([e for e in before if e['kind']=='docker'and'stop'in e['args']])==1
  assert any(c.get('action')=='DisableAutoScalingGroup'for c in calls);mode='completion-proven';r=lifecycle(data);assert r.returncode==0,r.stderr;assert workload()==before;assert any(r['phase']=='completed'and r.get('result')=='CONTINUE'for r in lifecycle_records())
 elif scenario=='identity-and-deadline':
  assert lifecycle(event(InstanceId='ins-other')).returncode!=0;assert not workload();assert not[c for c in calls if c.get('action')=='CompleteLifecycleAction'];past=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=600)).isoformat();r=lifecycle(event(Time=past));assert r.returncode!=0;assert not workload();assert not[c for c in calls if c.get('action')=='CompleteLifecycleAction'];assert[c for c in calls if c.get('action')=='DisableAutoScalingGroup']
 elif scenario=='endpoint-failclosed':
  assert provision().returncode==0;before=current();r=run('provision.py','--config',config,'--output-dir',output,override={'DRAMA_KMS_ENDPOINT':'http://192.0.2.10/'});assert r.returncode!=0;assert current()==before
 elif scenario=='clb-protocol':
  assert provision().returncode==0;clb=current()/'clb.json'
  for action in ['check-capacity','attach','verify']:
   r=run('clb-hook.py',action,clb);assert r.returncode==0,r.stderr
  assert set(bound)=={'loc-api','loc-ingest'}and all(bound.values());assert[c for c in calls if c.get('action')=='DescribeTaskStatus']
 elif scenario.startswith('cls-'):
  if scenario=='cls-collector':
   original=json.loads(Path('/actual-pino.jsonl').read_text().splitlines()[0]);record=json.loads(original['log']);record['msg']='QA-SECRET-NOT-FORWARD';record['req']={'headers':{'authorization':'Bearer PRIVATE'}};source=work/'docker.log';source.write_text(json.dumps({**original,'log':json.dumps(record)+'\n'})+'\n');dest=work/'normalized.jsonl';checkpoint=work/'offsets.json';conf=private('collector.json',{'sourcePaths':[str(work/'docker.log*')],'output':str(dest),'checkpoint':str(checkpoint)})
   def collect():return run('../observability/logging/collector.py','run',conf,'--once')
   r=collect();assert r.returncode==0,r.stderr;assert json.loads(r.stdout)['written']==1;assert json.loads(collect().stdout)['written']==0;source.rename(work/'docker.log.1');record['request_id']='next-record';source.write_text(json.dumps({'log':json.dumps(record)+'\n','stream':'stdout'})+'\n');assert json.loads(collect().stdout)['written']==1;assert json.loads(collect().stdout)['written']==0;lines=[json.loads(l)for l in dest.read_text().splitlines()];assert len(lines)==2;assert lines[0]['request_id']==json.loads(original['log'])['request_id'];assert lines[1]['request_id']=='next-record';assert lines[0]['person_id']==str(json.loads(original['log'])['person_id']);assert all(key in lines[0]for key in ['request_id','site_id','person_id','client_ip']);assert 'QA-SECRET'not in dest.read_text()and'Bearer'not in dest.read_text();assert stat.S_IMODE(dest.stat().st_mode)==0o600 and stat.S_IMODE(checkpoint.stat().st_mode)==0o600
   target=private('do-not-touch','unchanged');link=work/'output-link';link.symlink_to(target);private('collector.json',{'sourcePaths':[str(source)],'output':str(link),'checkpoint':str(checkpoint)});assert collect().returncode!=0;assert target.read_text()=='unchanged'
  else:
   cfg=json.loads(Path('/observability/logging/config.example.json').read_text());cfg['camRole']='drama-fixture';conf=private('cls.json',cfg);journal=work/'cls-journal.json';prepare=run('../observability/logging/cls-config.py','prepare',conf,'--output',journal);assert prepare.returncode==0,prepare.stderr;plan=json.loads(journal.read_text());assert plan['CreateConfig']['LogType']=='json_log'and plan['CreateConfig']['Output']==cfg['topicId'];assert {i['Key']for i in plan['ModifyIndex']['Rule']['KeyValue']['KeyValues']}>=set(['request_id','site_id','person_id']);assert plan['deliveryVerification']=='not_verified';assert stat.S_IMODE(journal.stat().st_mode)==0o600;journal.unlink()
   def apply(confirm=True):return run('../observability/logging/cls-config.py','apply',conf,'--output',journal,*(['--confirm','BIND_CLS_RESOURCES']if confirm else[]))
   assert apply(False).returncode!=0;assert not[c for c in calls if c.get('action')=='CreateConfig']
   if scenario=='cls-topic-mismatch':
    mode='cls-topic-mismatch';assert apply().returncode!=0;assert not[c for c in calls if c.get('action')in['CreateConfig','ModifyIndex','ApplyConfigToMachineGroup']]
   else:
    if scenario=='cls-apply-retry':mode='cls-index-fail';assert apply().returncode!=0;assert json.loads(journal.read_text())['stage']=='created';mode='ok'
    if scenario=='cls-new-index':mode='cls-new-index'
    r=apply();assert r.returncode==0,r.stderr;assert json.loads(r.stdout)['deliveryVerification']=='not_verified';assert json.loads(journal.read_text())['stage']=='bound';assert len([c for c in calls if c.get('action')=='CreateConfig'])==1
    if scenario=='cls-new-index':assert len([c for c in calls if c.get('action')=='CreateIndex'])==1
 elif scenario.startswith('asg-'):
  config=private('asg.json',{'region':'ap-guangzhou','camRole':'drama-fixture','groupId':'asg-fixture','loadBalancerId':'lb-fixture','maxSeconds':1,'pollSeconds':0.05,'targets':[{'listenerId':'lbl-api','locationId':'loc-api','port':8080},{'listenerId':'lbl-ingest','locationId':'loc-ingest','port':8081}]});r=run('../loadtest/watch-asg.py',config,stdin='START\n');records=[json.loads(l)for l in r.stdout.splitlines()];assert records[0]['event']=='baseline_ready';assert records[1]['event']=='pressure_started';assert any(x['event']=='new_instance'for x in records)
  if scenario=='asg-ready':
   assert r.returncode==0,r.stdout+r.stderr;last=records[-1];assert last['event']=='expansion_ready'and last['servingBefore']==2 and last['servingAfter']==3;assert last['firstSeenSeconds']<last['readySeconds']<=1
  else:assert r.returncode!=0 and records[-1]['event']=='observation_failed';assert not[x for x in records if x.get('status')=='PASS']
 elif scenario=='persistent-key-guard':
  assert provision().returncode==0;old=current();original=plain['runtime.env']
  for key in ['PHONE_KEY','PHONE_HASH_KEY']:
   changed=original.decode().splitlines();changed=[line.split('=')[0]+'='+('b'*64)if line.startswith(key+'=')else line for line in changed];plain['runtime.env']=('\n'.join(changed)+'\n').encode();private('provision.json',manifest());r=provision();assert r.returncode!=0 and 'persistent_data_key_change_requires_migration'in r.stderr;assert current()==old
  plain['runtime.env']=original.replace(b'PHONE_KEY=',b'PHONE_ENCRYPTION_KEY=');private('provision.json',manifest());r=provision();assert r.returncode==0,r.stderr
 elif scenario=='pack-roundtrip':
  plain['runtime.env']+=b'#'+b'long-configuration-comment'*250+b'\n';files={name:str(private('input-'+name,data.decode()))for name,data in plain.items()};pack_config=private('pack.json',{'role':'app','region':'ap-guangzhou','camRole':'drama-fixture','hostCamRole':'drama-fixture','keyId':'key-fixture','encryptionContext':{'scope':'qa-pack'},'files':files});r=run('config-pack.py','--config',pack_config,'--output',config);assert r.returncode==0,r.stderr;packed=json.loads(config.read_text());assert len(packed['files'][0]['chunks'])>=2;assert marker not in config.read_text();r=provision();assert r.returncode==0,r.stderr;verified_generation();before=config.read_bytes();mode='kms-fail';r=run('config-pack.py','--config',pack_config,'--output',config);assert r.returncode!=0;assert config.read_bytes()==before
 elif scenario.startswith('bridge-'):
  bridge_event=event();bridge_config=private('bridge.json',{'region':'ap-guangzhou','camRole':'drama-fixture','autoScalingGroupId':'asg-fixture','hookIds':['ash-launch','ash-terminate'],'queueEndpoint':'https://cmq-fixture.tencenttdmq.com','queueName':'drama-lifecycle','commandTimeout':60});bridge_state=work/'bridge-state'
  def bridge():return run('notification-bridge.py','--config',bridge_config,'--state-dir',bridge_state,'--once')
  if scenario=='bridge-untrusted':
   bridge_event['InstanceId']='bad-instance';assert bridge().returncode!=0;assert not[c for c in calls if c.get('action')in['RunCommand','DeleteMessage']]
  elif scenario=='bridge-retry':
   mode='bridge-failure';assert bridge().returncode!=0;assert not[c for c in calls if c.get('action')=='DeleteMessage'];mode='ok';r=bridge();assert r.returncode==0,r.stderr;assert len([c for c in calls if c.get('action')=='RunCommand'])==2;assert len([c for c in calls if c.get('action')=='DeleteMessage'])==1
  else:
   r=bridge();assert r.returncode==0,r.stderr;r=bridge();assert r.returncode==0,r.stderr;assert len([c for c in calls if c.get('action')=='RunCommand'])==1;assert len([c for c in calls if c.get('action')=='DeleteMessage'])==2
  for record in bridge_state.glob('*.json'):
   assert stat.S_IMODE(record.stat().st_mode)==0o600;assert 'qa-secret-token'not in record.read_text()
 elif scenario=='monitor-atomic':
  cfg=json.loads(Path('/observability/cloud-series.example.json').read_text());cfg['camRole']='drama-fixture';cfg['output']=str(work/'cloud.prom');conf=private('monitor.json',cfg)
  r=run('../observability/cloud-metrics.py',conf);assert r.returncode==0,r.stderr;original=(work/'cloud.prom').read_bytes();text=original.decode();assert 'drama_cloud_mysql_cpu_percent{instance="mysql-main"} 42.0'in text;assert 'drama_cloud_mysql_slow_queries_baseline{instance="mysql-main"} 40.0'in text;assert 'drama_cdn_hour_bytes{instance="cdn-main"} 73400320.0'in text;mode='monitor-incomplete';r=run('../observability/cloud-metrics.py',conf);assert r.returncode!=0;assert(work/'cloud.prom').read_bytes()==original
 else:raise AssertionError(scenario)
 assert not signature_errors,signature_errors
 # Only action names are reported; raw credentials and lifecycle tokens remain private fixtures.
 print(json.dumps({'scenario':scenario,'result':'PASS','actions':[c.get('action')or c['path']for c in calls],'signatureErrors':signature_errors,'workloadCommands':len(workload()),'scope':'Linux-root actual CAM/KMS/AS/CLB protocol implementations over real loopback HTTP; workload executors controlled; no real Tencent resources'}))
finally:server.shutdown()
